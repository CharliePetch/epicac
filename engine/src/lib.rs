//! solver-engine: compiles a spreadsheet formula graph to a slot program and
//! runs GA / gradient optimization over it entirely inside WASM.

pub mod ga;
pub mod grg;
pub mod parser;
pub mod problem;
pub mod program;
pub mod rng;

use ga::{GaOptions, SolveResult};
use grg::GrgOptions;
use problem::{Problem, ProblemSpec};
use program::{ModelInput, Program};
use serde::Deserialize;
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
pub struct SolveRequest {
    pub engine: String, // "ga" | "grg"
    pub problem: ProblemSpec,
    #[serde(default)]
    pub x0: Vec<f64>,
    #[serde(default)]
    pub ga: Option<GaOptions>,
    #[serde(default)]
    pub grg: Option<GrgOptions>,
}

#[cfg(target_arch = "wasm32")]
fn now_ms() -> f64 {
    js_sys::Date::now()
}

#[cfg(not(target_arch = "wasm32"))]
fn now_ms() -> f64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs_f64()
        * 1000.0
}

/// Core entry point shared by the WASM binding and native tests.
pub fn run_solve(
    program: &Program,
    req: &SolveRequest,
    emit: &mut dyn FnMut(&str) -> bool,
) -> Result<SolveResult, String> {
    let problem = Problem::new(program, req.problem.clone());
    if problem.spec.objective_out >= program.out_slots.len() {
        return Err("objective output index out of range".into());
    }
    for c in &problem.spec.constraints {
        if c.lhs_out >= program.out_slots.len() {
            return Err("constraint lhs output index out of range".into());
        }
        if let Some(r) = c.rhs_out {
            if r >= program.out_slots.len() {
                return Err("constraint rhs output index out of range".into());
            }
        }
    }
    let now: &dyn Fn() -> f64 = &now_ms;
    match req.engine.as_str() {
        "ga" => {
            let opts = req.ga.clone().unwrap_or_else(default_ga);
            Ok(ga::solve_ga(&problem, &opts, &req.x0, now, emit))
        }
        "grg" => {
            let opts = req.grg.clone().unwrap_or_else(default_grg);
            Ok(grg::solve_grg(&problem, &opts, &req.x0, now, emit))
        }
        other => Err(format!("unknown engine '{}'", other)),
    }
}

fn default_ga() -> GaOptions {
    serde_json::from_str("{}").unwrap()
}

fn default_grg() -> GrgOptions {
    serde_json::from_str("{}").unwrap()
}

#[wasm_bindgen]
pub struct Engine {
    program: Program,
}

#[wasm_bindgen]
impl Engine {
    /// model_json: { cells: {A1: {v} | {f}}, variables: [..], outputs: [..] }
    #[wasm_bindgen(constructor)]
    pub fn new(model_json: &str) -> Result<Engine, JsValue> {
        let model: ModelInput = serde_json::from_str(model_json)
            .map_err(|e| JsValue::from_str(&format!("bad model json: {}", e)))?;
        let program = Program::compile(&model)
            .map_err(|e| JsValue::from_str(&e.0))?;
        Ok(Engine { program })
    }

    pub fn n_vars(&self) -> usize {
        self.program.n_vars()
    }

    /// Evaluate outputs at the given variable values.
    pub fn evaluate(&self, vars: &[f64]) -> Result<Vec<f64>, JsValue> {
        if vars.len() != self.program.n_vars() {
            return Err(JsValue::from_str(&format!(
                "expected {} variable values, got {}",
                self.program.n_vars(),
                vars.len()
            )));
        }
        Ok(self.program.eval(vars))
    }

    /// Run a solve. `on_event` receives JSON telemetry strings; returning
    /// `false` cancels the run. Returns the result as a JSON string.
    pub fn solve(&self, request_json: &str, on_event: &js_sys::Function) -> Result<String, JsValue> {
        let req: SolveRequest = serde_json::from_str(request_json)
            .map_err(|e| JsValue::from_str(&format!("bad solve request: {}", e)))?;
        let mut emit = |ev: &str| -> bool {
            match on_event.call1(&JsValue::NULL, &JsValue::from_str(ev)) {
                Ok(v) => v.as_bool().unwrap_or(true),
                Err(_) => true,
            }
        };
        let result = run_solve(&self.program, &req, &mut emit)
            .map_err(|e| JsValue::from_str(&e))?;
        serde_json::to_string(&result).map_err(|e| JsValue::from_str(&e.to_string()))
    }
}
