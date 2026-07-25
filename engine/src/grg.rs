//! Gradient engine ("GRG Nonlinear" equivalent): projected gradient descent
//! with finite-difference gradients, backtracking line search, an escalating
//! quadratic-penalty outer loop for constraints, and optional multistart.

use crate::ga::{json_num, SolveResult};
use crate::problem::{better, Problem};
use crate::rng::Rng;
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct GrgOptions {
    #[serde(default = "d_iters")]
    pub max_iters: u32,
    #[serde(default = "d_time")]
    pub time_limit_ms: f64,
    #[serde(default = "d_tol")]
    pub tolerance: f64,
    #[serde(default = "d_multi")]
    pub multistart: u32,
    #[serde(default = "d_seed")]
    pub seed: u64,
    #[serde(default = "d_report")]
    pub report_every: u32,
    #[serde(default = "d_feas")]
    pub feasibility_tol: f64,
}

fn d_iters() -> u32 { 400 }
fn d_time() -> f64 { 30_000.0 }
fn d_tol() -> f64 { 1e-7 }
fn d_multi() -> u32 { 1 }
fn d_seed() -> u64 { 42 }
fn d_report() -> u32 { 1 }
fn d_feas() -> f64 { 1e-6 }

struct Ctx<'a, 'b> {
    problem: &'a Problem<'b>,
    slots: Vec<f64>,
    outputs: Vec<f64>,
    evals: u64,
}

impl<'a, 'b> Ctx<'a, 'b> {
    /// Augmented-Lagrangian scalar objective:
    ///   L(x) = f(x) + Σ_eq [λ h + μ/2 h²] + Σ_ineq ψ(g; λ, μ)
    /// with ψ(g) = (max(0, λ + μ g)² − λ²) / (2μ).
    fn augmented(&mut self, x: &[f64], mu: f64, lambda: &[f64]) -> (f64, f64, f64) {
        let e = self.problem.evaluate(x, &mut self.slots, &mut self.outputs);
        self.evals += 1;
        let mut pen = 0.0;
        for i in 0..e.signed.len() {
            let g = e.signed[i];
            let l = lambda[i];
            if e.is_eq[i] {
                pen += l * g + 0.5 * mu * g * g;
            } else {
                let t = (l + mu * g).max(0.0);
                pen += (t * t - l * l) / (2.0 * mu);
            }
        }
        (e.score + pen, e.objective, e.total_violation)
    }

    /// Central-difference gradient (falls back to one-sided at active bounds).
    fn gradient(&mut self, x: &[f64], fx: f64, mu: f64, lambda: &[f64], grad: &mut [f64]) {
        let n = x.len();
        let mut xp = x.to_vec();
        for i in 0..n {
            let h = 1e-6 * (1.0 + x[i].abs());
            let can_up = x[i] + h <= self.problem.hi[i];
            let can_dn = x[i] - h >= self.problem.lo[i];
            grad[i] = match (can_up, can_dn) {
                (true, true) => {
                    xp[i] = x[i] + h;
                    let (fp, _, _) = self.augmented(&xp, mu, lambda);
                    xp[i] = x[i] - h;
                    let (fm, _, _) = self.augmented(&xp, mu, lambda);
                    (fp - fm) / (2.0 * h)
                }
                (true, false) => {
                    xp[i] = x[i] + h;
                    let (fp, _, _) = self.augmented(&xp, mu, lambda);
                    (fp - fx) / h
                }
                (false, true) => {
                    xp[i] = x[i] - h;
                    let (fm, _, _) = self.augmented(&xp, mu, lambda);
                    (fx - fm) / h
                }
                (false, false) => 0.0,
            };
            xp[i] = x[i];
        }
    }

    /// Signed constraint values at x (for multiplier updates).
    fn signed_at(&mut self, x: &[f64]) -> (Vec<f64>, Vec<bool>, f64) {
        let e = self.problem.evaluate(x, &mut self.slots, &mut self.outputs);
        self.evals += 1;
        (e.signed, e.is_eq, e.total_violation)
    }
}

pub fn solve_grg(
    problem: &Problem,
    opts: &GrgOptions,
    x0: &[f64],
    now: &dyn Fn() -> f64,
    emit: &mut dyn FnMut(&str) -> bool,
) -> SolveResult {
    let n = problem.n_vars();
    let start = now();
    let mut rng = Rng::new(opts.seed);
    let (slo, shi) = problem.sampling_bounds(x0);

    let mut ctx = Ctx {
        problem,
        slots: vec![0.0; problem.program.base.len()],
        outputs: vec![0.0; problem.program.out_slots.len()],
        evals: 0,
    };

    let mut best_x: Vec<f64> = Vec::new();
    let mut best_obj = f64::NAN;
    let mut best_viol = f64::INFINITY;
    let mut best_score = f64::INFINITY;
    let mut total_iters: u32 = 0;
    let mut reason = "converged".to_string();
    let mut cancelled = false;

    'starts: for restart in 0..opts.multistart.max(1) {
        let mut x: Vec<f64> = if restart == 0 {
            let mut v = x0.to_vec();
            v.resize(n, 0.0);
            v
        } else {
            (0..n).map(|i| rng.range(slo[i], shi[i])).collect()
        };
        // Continuous relaxation during descent; integers rounded at the end.
        for i in 0..n {
            x[i] = x[i].clamp(problem.lo[i].max(-1e12), problem.hi[i].min(1e12));
        }

        let m = problem.spec.constraints.len();
        let mut mu = 10.0;
        let mut lambda = vec![0.0; m];
        let mut grad = vec![0.0; n];
        let mut prev_outer_viol = f64::INFINITY;

        for _outer in 0..12 {
            let (mut fx, mut obj, mut viol) = ctx.augmented(&x, mu, &lambda);
            let mut iter: u32 = 0;
            let mut step_size = 0.0;
            // Spectral projected gradient (Barzilai–Borwein steps + non-monotone
            // Armijo) — handles the ill-conditioned AL valley that defeats
            // plain steepest descent.
            let mut prev_x: Option<Vec<f64>> = None;
            let mut prev_grad: Option<Vec<f64>> = None;
            let mut t_bb = 1.0;
            let mut f_hist: Vec<f64> = vec![fx];

            while iter < opts.max_iters {
                iter += 1;
                total_iters += 1;
                if now() - start > opts.time_limit_ms {
                    reason = "time_limit".into();
                    record_best(problem, &x, obj, viol, fx, &mut best_x, &mut best_obj, &mut best_viol, &mut best_score, opts.feasibility_tol);
                    break 'starts;
                }

                ctx.gradient(&x, fx, mu, &lambda, &mut grad);

                // BB step length from the last (s, y) pair.
                if let (Some(px), Some(pg)) = (&prev_x, &prev_grad) {
                    let mut ss = 0.0;
                    let mut sy = 0.0;
                    for i in 0..n {
                        let s = x[i] - px[i];
                        let y = grad[i] - pg[i];
                        ss += s * s;
                        sy += s * y;
                    }
                    t_bb = if sy > 1e-30 { (ss / sy).clamp(1e-10, 1e10) } else { 1.0 };
                }
                prev_x = Some(x.clone());
                prev_grad = Some(grad.clone());

                // Convergence: projected-gradient displacement.
                let mut pg_norm2 = 0.0;
                for i in 0..n {
                    let d = (x[i] - grad[i]).clamp(problem.lo[i], problem.hi[i]) - x[i];
                    pg_norm2 += d * d;
                }
                let gnorm = pg_norm2.sqrt();
                if gnorm < opts.tolerance {
                    break;
                }

                // Non-monotone Armijo backtracking on the projected BB step.
                let f_ref = f_hist.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
                let mut t = t_bb;
                let mut xn = vec![0.0; n];
                let mut accepted = false;
                for _ in 0..30 {
                    let mut dg = 0.0; // directional derivative surrogate
                    for i in 0..n {
                        xn[i] = (x[i] - t * grad[i]).clamp(problem.lo[i], problem.hi[i]);
                        dg += grad[i] * (xn[i] - x[i]);
                    }
                    let (fn_, obj_n, viol_n) = ctx.augmented(&xn, mu, &lambda);
                    if fn_ <= f_ref + 1e-4 * dg {
                        let mut disp = 0.0;
                        for i in 0..n {
                            disp += (xn[i] - x[i]).powi(2);
                        }
                        x.copy_from_slice(&xn);
                        step_size = disp.sqrt();
                        fx = fn_;
                        obj = obj_n;
                        viol = viol_n;
                        accepted = true;
                        f_hist.push(fx);
                        if f_hist.len() > 10 {
                            f_hist.remove(0);
                        }
                        break;
                    }
                    t *= 0.25;
                }

                if total_iters % opts.report_every.max(1) == 0 {
                    let ev = format!(
                        r#"{{"type":"iter","iter":{},"restart":{},"mu":{},"f":{},"violation":{},"gradNorm":{},"step":{},"evals":{},"elapsedMs":{}}}"#,
                        total_iters,
                        restart,
                        json_num(mu),
                        json_num(obj),
                        json_num(viol),
                        json_num(gnorm),
                        json_num(step_size),
                        ctx.evals,
                        json_num(now() - start),
                    );
                    if !emit(&ev) {
                        reason = "cancelled".into();
                        cancelled = true;
                        record_best(problem, &x, obj, viol, fx, &mut best_x, &mut best_obj, &mut best_viol, &mut best_score, opts.feasibility_tol);
                        break 'starts;
                    }
                }

                if !accepted {
                    break; // line search failed — local optimum at this mu
                }
            }

            record_best(problem, &x, obj, viol, fx, &mut best_x, &mut best_obj, &mut best_viol, &mut best_score, opts.feasibility_tol);
            if viol <= opts.feasibility_tol {
                break; // feasible at this multiplier estimate — done with outer loop
            }
            // Multiplier update (augmented Lagrangian), then raise μ only if
            // feasibility isn't improving fast enough.
            let (signed, is_eq, v_now) = ctx.signed_at(&x);
            for i in 0..m {
                if is_eq[i] {
                    lambda[i] += mu * signed[i];
                } else {
                    lambda[i] = (lambda[i] + mu * signed[i]).max(0.0);
                }
            }
            if v_now > 0.25 * prev_outer_viol {
                mu = (mu * 10.0).min(1e8);
            }
            prev_outer_viol = v_now;
        }
    }

    // Integer variables: round the relaxed solution, then repair + re-evaluate.
    if !best_x.is_empty() && problem.is_int.iter().any(|&b| b) {
        let mut xr = best_x.clone();
        problem.repair(&mut xr);
        let e = problem.evaluate(&xr, &mut ctx.slots, &mut ctx.outputs);
        best_x = xr;
        best_obj = e.objective;
        best_viol = e.total_violation;
    }

    let feasible = best_viol <= opts.feasibility_tol;
    SolveResult {
        status: if feasible { "solution".into() } else { "infeasible".into() },
        reason: if cancelled { "cancelled".into() } else { reason },
        feasible,
        x: best_x,
        objective: best_obj,
        violation: best_viol,
        iterations: total_iters,
        elapsed_ms: now() - start,
        population: None,
    }
}

#[allow(clippy::too_many_arguments)]
fn record_best(
    problem: &Problem,
    x: &[f64],
    obj: f64,
    viol: f64,
    _fx: f64,
    best_x: &mut Vec<f64>,
    best_obj: &mut f64,
    best_viol: &mut f64,
    best_score: &mut f64,
    feas_tol: f64,
) {
    let score = match problem.spec.direction {
        crate::problem::Direction::Min => obj,
        crate::problem::Direction::Max => -obj,
        crate::problem::Direction::Target => (obj - problem.spec.target_value).abs(),
    };
    if best_x.is_empty() || better(viol, score, *best_viol, *best_score, feas_tol) {
        *best_x = x.to_vec();
        *best_obj = obj;
        *best_viol = viol;
        *best_score = score;
    }
}
