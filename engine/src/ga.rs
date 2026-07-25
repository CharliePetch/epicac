//! Evolutionary engine: real-coded genetic algorithm with tournament
//! selection, blend crossover, gaussian mutation, elitism, and
//! feasibility-lexicographic ranking (Deb's rules).

use crate::problem::{better, Problem};
use crate::rng::Rng;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
pub struct GaOptions {
    #[serde(default = "d_pop")]
    pub pop_size: usize,
    #[serde(default = "d_gens")]
    pub max_gens: u32,
    #[serde(default = "d_time")]
    pub time_limit_ms: f64,
    #[serde(default = "d_mut")]
    pub mutation_rate: f64,
    #[serde(default = "d_cross")]
    pub crossover_rate: f64,
    #[serde(default = "d_seed")]
    pub seed: u64,
    #[serde(default = "d_stag")]
    pub stagnation_limit: u32,
    #[serde(default = "d_tol")]
    pub tolerance: f64,
    #[serde(default = "d_report")]
    pub report_every: u32,
    #[serde(default = "d_keep")]
    pub keep_top: usize,
    #[serde(default = "d_feas")]
    pub feasibility_tol: f64,
}

fn d_pop() -> usize { 120 }
fn d_gens() -> u32 { 500 }
fn d_time() -> f64 { 30_000.0 }
fn d_mut() -> f64 { 0.08 }
fn d_cross() -> f64 { 0.9 }
fn d_seed() -> u64 { 42 }
fn d_stag() -> u32 { 80 }
fn d_tol() -> f64 { 1e-7 }
fn d_report() -> u32 { 1 }
fn d_keep() -> usize { 100 }
fn d_feas() -> f64 { 1e-6 }

#[derive(Serialize)]
pub struct PopMember {
    pub x: Vec<f64>,
    pub objective: f64,
    pub violation: f64,
}

#[derive(Serialize)]
pub struct SolveResult {
    pub status: String,
    pub reason: String,
    pub feasible: bool,
    pub x: Vec<f64>,
    pub objective: f64,
    pub violation: f64,
    pub iterations: u32,
    pub elapsed_ms: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub population: Option<Vec<PopMember>>,
}

struct Individual {
    x: Vec<f64>,
    score: f64,
    objective: f64,
    violation: f64,
}

pub fn solve_ga(
    problem: &Problem,
    opts: &GaOptions,
    x0: &[f64],
    now: &dyn Fn() -> f64,
    emit: &mut dyn FnMut(&str) -> bool,
) -> SolveResult {
    let n = problem.n_vars();
    let mut rng = Rng::new(opts.seed);
    let (slo, shi) = problem.sampling_bounds(x0);
    let mut slots = vec![0.0; problem.program.base.len()];
    let mut outputs = vec![0.0; problem.program.out_slots.len()];
    let start = now();
    let pop_size = opts.pop_size.max(8);

    let mut evaluate = |x: &[f64], slots: &mut [f64], outputs: &mut [f64]| {
        let e = problem.evaluate(x, slots, outputs);
        (e.score, e.objective, e.total_violation)
    };

    // Init population: x0 first, rest random.
    let mut pop: Vec<Individual> = Vec::with_capacity(pop_size);
    {
        let mut seed_x = x0.to_vec();
        seed_x.resize(n, 0.0);
        problem.repair(&mut seed_x);
        let (s, o, v) = evaluate(&seed_x, &mut slots, &mut outputs);
        pop.push(Individual { x: seed_x, score: s, objective: o, violation: v });
    }
    while pop.len() < pop_size {
        let mut x: Vec<f64> = (0..n).map(|i| rng.range(slo[i], shi[i])).collect();
        problem.repair(&mut x);
        let (s, o, v) = evaluate(&x, &mut slots, &mut outputs);
        pop.push(Individual { x, score: s, objective: o, violation: v });
    }

    let cmp = |a: &Individual, b: &Individual| {
        better(a.violation, a.score, b.violation, b.score, opts.feasibility_tol)
    };
    let best_idx = |pop: &[Individual]| {
        let mut bi = 0;
        for i in 1..pop.len() {
            if cmp(&pop[i], &pop[bi]) {
                bi = i;
            }
        }
        bi
    };

    let mut bi = best_idx(&pop);
    let mut best_x = pop[bi].x.clone();
    let mut best_score = pop[bi].score;
    let mut best_obj = pop[bi].objective;
    let mut best_viol = pop[bi].violation;
    let mut stagnation: u32 = 0;
    let mut gen: u32 = 0;
    let mut reason = "iteration_limit".to_string();
    let elite = (pop_size / 10).max(2);

    while gen < opts.max_gens {
        gen += 1;
        let elapsed = now() - start;
        if elapsed > opts.time_limit_ms {
            reason = "time_limit".into();
            break;
        }

        // Sort current population: best first (feasibility-lexicographic).
        pop.sort_by(|a, b| {
            if cmp(a, b) {
                std::cmp::Ordering::Less
            } else if cmp(b, a) {
                std::cmp::Ordering::Greater
            } else {
                std::cmp::Ordering::Equal
            }
        });

        let mut next: Vec<Individual> = Vec::with_capacity(pop_size);
        for ind in pop.iter().take(elite) {
            next.push(Individual {
                x: ind.x.clone(),
                score: ind.score,
                objective: ind.objective,
                violation: ind.violation,
            });
        }

        // Adaptive mutation scale: shrink as the run matures.
        let progress = gen as f64 / opts.max_gens as f64;
        let sigma_scale = (1.0 - 0.9 * progress).max(0.1);

        while next.len() < pop_size {
            // Tournament selection, size 3.
            let mut pick = |rng: &mut Rng| {
                let mut w = rng.below(pop.len());
                for _ in 0..2 {
                    let c = rng.below(pop.len());
                    if cmp(&pop[c], &pop[w]) {
                        w = c;
                    }
                }
                w
            };
            let p1 = pick(&mut rng);
            let p2 = pick(&mut rng);
            let (a, b) = (&pop[p1].x, &pop[p2].x);

            let mut child = vec![0.0; n];
            if rng.f64() < opts.crossover_rate {
                // BLX-0.4 blend crossover.
                for i in 0..n {
                    let lo = a[i].min(b[i]);
                    let hi = a[i].max(b[i]);
                    let d = (hi - lo).max(1e-12);
                    child[i] = rng.range(lo - 0.4 * d, hi + 0.4 * d);
                }
            } else {
                child.copy_from_slice(if cmp(&pop[p1], &pop[p2]) { a } else { b });
            }
            for i in 0..n {
                if rng.f64() < opts.mutation_rate {
                    if problem.is_int[i] && (shi[i] - slo[i]) <= 1.5 {
                        // binary flip
                        child[i] = 1.0 - child[i].round().clamp(0.0, 1.0);
                    } else {
                        let span = (shi[i] - slo[i]).max(1e-9);
                        child[i] += rng.normal() * span * 0.1 * sigma_scale;
                    }
                }
            }
            problem.repair(&mut child);
            let (s, o, v) = evaluate(&child, &mut slots, &mut outputs);
            next.push(Individual { x: child, score: s, objective: o, violation: v });
        }
        pop = next;

        bi = best_idx(&pop);
        let improved = better(
            pop[bi].violation,
            pop[bi].score,
            best_viol,
            best_score - opts.tolerance.abs(),
            opts.feasibility_tol,
        );
        if improved {
            best_x = pop[bi].x.clone();
            best_score = pop[bi].score;
            best_obj = pop[bi].objective;
            best_viol = pop[bi].violation;
            stagnation = 0;
        } else {
            stagnation += 1;
        }

        if gen % opts.report_every.max(1) == 0 {
            let mean = pop.iter().map(|i| i.objective).sum::<f64>() / pop.len() as f64;
            let worst = pop
                .iter()
                .map(|i| i.objective)
                .fold(f64::INFINITY, |acc, v| acc.min(v))
                .min(pop.iter().map(|i| i.objective).fold(f64::NEG_INFINITY, f64::max));
            // Diversity: mean per-dimension std, normalized by sampling span.
            let mut div = 0.0;
            for d in 0..n {
                let m = pop.iter().map(|i| i.x[d]).sum::<f64>() / pop.len() as f64;
                let var =
                    pop.iter().map(|i| (i.x[d] - m).powi(2)).sum::<f64>() / pop.len() as f64;
                div += var.sqrt() / (shi[d] - slo[d]).max(1e-9);
            }
            div /= n.max(1) as f64;
            let feas =
                pop.iter().filter(|i| i.violation <= opts.feasibility_tol).count() as f64
                    / pop.len() as f64;
            let ev = format!(
                r#"{{"type":"gen","gen":{},"best":{},"mean":{},"worst":{},"diversity":{},"feasibleFrac":{},"bestViolation":{},"stagnation":{},"elapsedMs":{}}}"#,
                gen,
                json_num(best_obj),
                json_num(mean),
                json_num(worst),
                json_num(div),
                json_num(feas),
                json_num(best_viol),
                stagnation,
                json_num(now() - start),
            );
            if !emit(&ev) {
                reason = "cancelled".into();
                break;
            }
        }

        if stagnation >= opts.stagnation_limit {
            reason = "stagnation".into();
            break;
        }
    }
    if gen >= opts.max_gens {
        reason = "iteration_limit".into();
    }

    // Final population snapshot for ensemble insights, best-first.
    pop.sort_by(|a, b| {
        if cmp(a, b) {
            std::cmp::Ordering::Less
        } else if cmp(b, a) {
            std::cmp::Ordering::Greater
        } else {
            std::cmp::Ordering::Equal
        }
    });
    let population: Vec<PopMember> = pop
        .iter()
        .take(opts.keep_top)
        .map(|i| PopMember {
            x: i.x.clone(),
            objective: i.objective,
            violation: i.violation,
        })
        .collect();

    let feasible = best_viol <= opts.feasibility_tol;
    SolveResult {
        status: if feasible { "solution".into() } else { "infeasible".into() },
        reason,
        feasible,
        x: best_x,
        objective: best_obj,
        violation: best_viol,
        iterations: gen,
        elapsed_ms: now() - start,
        population: Some(population),
    }
}

pub fn json_num(v: f64) -> String {
    if v.is_finite() {
        format!("{}", v)
    } else if v.is_nan() {
        "null".into()
    } else if v > 0.0 {
        "1e308".into()
    } else {
        "-1e308".into()
    }
}
