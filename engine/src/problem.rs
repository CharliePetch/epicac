//! Optimization problem wrapper around a compiled `Program`: objective
//! direction, constraints, bounds, and integrality. Both engines consume this.

use crate::program::Program;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
pub enum Rel {
    #[serde(rename = "<=")]
    Le,
    #[serde(rename = ">=")]
    Ge,
    #[serde(rename = "=")]
    Eq,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ConstraintSpec {
    /// Index into the program's outputs for the LHS value.
    pub lhs_out: usize,
    pub rel: Rel,
    /// Either an output index (cell RHS) or a literal constant.
    #[serde(default)]
    pub rhs_out: Option<usize>,
    #[serde(default)]
    pub rhs_val: Option<f64>,
    #[serde(default)]
    pub label: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
pub enum Direction {
    #[serde(rename = "max")]
    Max,
    #[serde(rename = "min")]
    Min,
    #[serde(rename = "target")]
    Target,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ProblemSpec {
    pub direction: Direction,
    #[serde(default)]
    pub target_value: f64,
    /// Output index of the objective cell.
    pub objective_out: usize,
    pub constraints: Vec<ConstraintSpec>,
    /// Per-variable [lo, hi]; JSON null maps to unbounded side.
    pub bounds: Vec<(Option<f64>, Option<f64>)>,
    #[serde(default)]
    pub int_vars: Vec<usize>,
    #[serde(default)]
    pub bin_vars: Vec<usize>,
    /// AllDifferent groups: each is a list of variable indices.
    #[serde(default)]
    pub alldiff_groups: Vec<Vec<usize>>,
}

pub struct Problem<'a> {
    pub program: &'a Program,
    pub spec: ProblemSpec,
    pub lo: Vec<f64>,
    pub hi: Vec<f64>,
    pub is_int: Vec<bool>,
}

pub struct Eval {
    /// Internal minimization objective (sign-flipped for Max, |f-target| for Target).
    pub score: f64,
    /// Raw objective cell value.
    pub objective: f64,
    /// Per-constraint violation magnitudes (0 = satisfied).
    pub violations: Vec<f64>,
    pub total_violation: f64,
    /// Signed constraint values: g <= 0 feasible for inequalities, h = 0 for
    /// equalities (paired with `is_eq`). Used by the augmented Lagrangian.
    pub signed: Vec<f64>,
    pub is_eq: Vec<bool>,
}

impl<'a> Problem<'a> {
    pub fn new(program: &'a Program, spec: ProblemSpec) -> Problem<'a> {
        let n = program.n_vars();
        let mut lo = vec![f64::NEG_INFINITY; n];
        let mut hi = vec![f64::INFINITY; n];
        for (i, (l, h)) in spec.bounds.iter().enumerate().take(n) {
            if let Some(l) = l {
                lo[i] = *l;
            }
            if let Some(h) = h {
                hi[i] = *h;
            }
        }
        let mut is_int = vec![false; n];
        for &i in spec.int_vars.iter().chain(spec.bin_vars.iter()) {
            if i < n {
                is_int[i] = true;
            }
        }
        for &i in &spec.bin_vars {
            if i < n {
                lo[i] = 0.0;
                hi[i] = 1.0;
            }
        }
        Problem {
            program,
            spec,
            lo,
            hi,
            is_int,
        }
    }

    pub fn n_vars(&self) -> usize {
        self.program.n_vars()
    }

    /// Clamp to bounds and round integer variables.
    pub fn repair(&self, x: &mut [f64]) {
        for i in 0..x.len() {
            if self.is_int[i] {
                x[i] = x[i].round();
            }
            x[i] = x[i].clamp(self.lo[i], self.hi[i]);
            if self.is_int[i] {
                x[i] = x[i].round(); // re-round after clamp in case bounds are fractional
            }
        }
    }

    /// Finite sampling bounds for population init when the user left a side open.
    pub fn sampling_bounds(&self, x0: &[f64]) -> (Vec<f64>, Vec<f64>) {
        let n = self.n_vars();
        let mut lo = vec![0.0; n];
        let mut hi = vec![0.0; n];
        for i in 0..n {
            let center = if x0.get(i).copied().unwrap_or(0.0).is_finite() {
                x0.get(i).copied().unwrap_or(0.0)
            } else {
                0.0
            };
            let span = 1.0 + center.abs() * 2.0;
            lo[i] = if self.lo[i].is_finite() {
                self.lo[i]
            } else {
                center - span * 10.0
            };
            hi[i] = if self.hi[i].is_finite() {
                self.hi[i]
            } else {
                center + span * 10.0
            };
            if lo[i] >= hi[i] {
                hi[i] = lo[i] + 1.0;
            }
        }
        (lo, hi)
    }

    pub fn evaluate(&self, x: &[f64], slots: &mut [f64], outputs: &mut [f64]) -> Eval {
        self.program.eval_into(x, slots, outputs);
        let objective = outputs[self.spec.objective_out];
        let mut violations = Vec::with_capacity(self.spec.constraints.len());
        let mut signed = Vec::with_capacity(self.spec.constraints.len());
        let mut is_eq = Vec::with_capacity(self.spec.constraints.len());
        let mut total = 0.0;
        for c in &self.spec.constraints {
            let lhs = outputs[c.lhs_out];
            let rhs = match c.rhs_out {
                Some(i) => outputs[i],
                None => c.rhs_val.unwrap_or(0.0),
            };
            let (g, eq) = match c.rel {
                Rel::Le => (lhs - rhs, false),
                Rel::Ge => (rhs - lhs, false),
                Rel::Eq => (lhs - rhs, true),
            };
            let g = if g.is_finite() { g.clamp(-1e30, 1e30) } else { 1e30 };
            let v = if eq { g.abs() } else { g.max(0.0) };
            signed.push(g);
            is_eq.push(eq);
            violations.push(v);
            total += v;
        }
        // AllDifferent groups: penalize coincident values pairwise.
        for group in &self.spec.alldiff_groups {
            for (ai, &a) in group.iter().enumerate() {
                for &b in group.iter().skip(ai + 1) {
                    if (x[a] - x[b]).abs() < 0.5 {
                        total += 1.0 - (x[a] - x[b]).abs();
                    }
                }
            }
        }
        let score = match self.spec.direction {
            Direction::Min => objective,
            Direction::Max => -objective,
            Direction::Target => (objective - self.spec.target_value).abs(),
        };
        let score = if score.is_finite() { score } else { 1e30 };
        Eval {
            score,
            objective,
            violations,
            total_violation: total,
            signed,
            is_eq,
        }
    }
}

/// Lexicographic comparison used by both engines: feasibility first, then score.
/// Returns true if (va, sa) is better than (vb, sb).
pub fn better(va: f64, sa: f64, vb: f64, sb: f64, feas_tol: f64) -> bool {
    let fa = va <= feas_tol;
    let fb = vb <= feas_tol;
    match (fa, fb) {
        (true, false) => true,
        (false, true) => false,
        (true, true) => sa < sb,
        (false, false) => va < vb,
    }
}
