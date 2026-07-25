use solver_engine::program::{ModelInput, Program};
use solver_engine::{run_solve, SolveRequest};
use std::collections::HashMap;

fn model(cells: &[(&str, &str)], vars: &[&str], outputs: &[&str]) -> Program {
    let mut map = HashMap::new();
    for (addr, content) in cells {
        let cell = if let Ok(v) = content.parse::<f64>() {
            serde_json::from_value(serde_json::json!({ "v": v })).unwrap()
        } else {
            serde_json::from_value(serde_json::json!({ "f": content })).unwrap()
        };
        map.insert(addr.to_string(), cell);
    }
    let input = ModelInput {
        cells: map,
        variables: vars.iter().map(|s| s.to_string()).collect(),
        outputs: outputs.iter().map(|s| s.to_string()).collect(),
    };
    Program::compile(&input).unwrap()
}

#[test]
fn evaluates_formula_graph() {
    // A1,A2 vars; B1 = A1*2 + A2; B2 = SUM(A1:A2) * B1
    let p = model(
        &[("B1", "=A1*2+A2"), ("B2", "=SUM(A1:A2)*B1")],
        &["A1", "A2"],
        &["B1", "B2"],
    );
    let out = p.eval(&[3.0, 4.0]);
    assert_eq!(out[0], 10.0);
    assert_eq!(out[1], 70.0);
}

#[test]
fn excel_operator_semantics() {
    let p = model(
        &[
            ("B1", "=-2^2"),          // Excel: 4
            ("B2", "=2^3^2"),         // left-assoc: 64
            ("B3", "=50%"),           // 0.5
            ("B4", "=IF(A1>2, 10, 20)"),
            ("B5", "=MAX(A1, 0, -5)"),
            ("B6", "=SUMPRODUCT(A1:A2, A1:A2)"),
        ],
        &["A1", "A2"],
        &["B1", "B2", "B3", "B4", "B5", "B6"],
    );
    let out = p.eval(&[3.0, 4.0]);
    assert_eq!(out[0], 4.0);
    assert_eq!(out[1], 64.0);
    assert_eq!(out[2], 0.5);
    assert_eq!(out[3], 10.0);
    assert_eq!(out[4], 3.0);
    assert_eq!(out[5], 25.0);
}

#[test]
fn detects_cycles() {
    let mut map = HashMap::new();
    map.insert(
        "B1".to_string(),
        serde_json::from_value(serde_json::json!({ "f": "=B2+1" })).unwrap(),
    );
    map.insert(
        "B2".to_string(),
        serde_json::from_value(serde_json::json!({ "f": "=B1+1" })).unwrap(),
    );
    let input = ModelInput {
        cells: map,
        variables: vec![],
        outputs: vec!["B1".into()],
    };
    assert!(Program::compile(&input).is_err());
}

#[test]
fn ga_solves_binary_knapsack() {
    // 6 items, values B, weights C, capacity 10.
    // items: v=[10,13,7,8,6,4], w=[5,6,3,4,2,1]
    // optimum: items {2,3,4,5} -> value 7+8+6+4=25 at weight 3+4+2+1=10.
    let cells = [
        ("B1", "10"), ("B2", "13"), ("B3", "7"), ("B4", "8"), ("B5", "6"), ("B6", "4"),
        ("C1", "5"), ("C2", "6"), ("C3", "3"), ("C4", "4"), ("C5", "2"), ("C6", "1"),
        ("D1", "=SUMPRODUCT(A1:A6, B1:B6)"), // total value
        ("D2", "=SUMPRODUCT(A1:A6, C1:C6)"), // total weight
    ];
    let p = model(&cells, &["A1", "A2", "A3", "A4", "A5", "A6"], &["D1", "D2"]);
    let req: SolveRequest = serde_json::from_value(serde_json::json!({
        "engine": "ga",
        "x0": [0, 0, 0, 0, 0, 0],
        "problem": {
            "direction": "max",
            "objective_out": 0,
            "constraints": [{ "lhs_out": 1, "rel": "<=", "rhs_val": 10.0 }],
            "bounds": [[0.0, 1.0], [0.0, 1.0], [0.0, 1.0], [0.0, 1.0], [0.0, 1.0], [0.0, 1.0]],
            "bin_vars": [0, 1, 2, 3, 4, 5]
        },
        "ga": { "pop_size": 80, "max_gens": 200, "seed": 7 }
    }))
    .unwrap();
    let mut events = 0;
    let result = run_solve(&p, &req, &mut |_| {
        events += 1;
        true
    })
    .unwrap();
    assert!(result.feasible, "should find a feasible solution");
    assert_eq!(result.objective, 25.0, "should find the optimum, got {:?}", result.x);
    assert!(events > 0, "should emit telemetry");
    assert!(result.population.is_some());
}

#[test]
fn grg_solves_constrained_quadratic() {
    // minimize (A1-3)^2 + (A2-5)^2 subject to A1+A2 <= 6
    // unconstrained opt (3,5) infeasible; constrained opt at (2,4), f=2.
    let cells = [
        ("B1", "=(A1-3)^2 + (A2-5)^2"),
        ("B2", "=A1+A2"),
    ];
    let p = model(&cells, &["A1", "A2"], &["B1", "B2"]);
    let req: SolveRequest = serde_json::from_value(serde_json::json!({
        "engine": "grg",
        "x0": [0.0, 0.0],
        "problem": {
            "direction": "min",
            "objective_out": 0,
            "constraints": [{ "lhs_out": 1, "rel": "<=", "rhs_val": 6.0 }],
            "bounds": [[-100.0, 100.0], [-100.0, 100.0]]
        },
        "grg": { "max_iters": 500, "multistart": 2, "seed": 3 }
    }))
    .unwrap();
    let result = run_solve(&p, &req, &mut |_| true).unwrap();
    assert!(result.feasible, "violation was {}", result.violation);
    assert!(
        (result.x[0] - 2.0).abs() < 0.05 && (result.x[1] - 4.0).abs() < 0.05,
        "expected ~(2,4), got {:?}",
        result.x
    );
    assert!((result.objective - 2.0).abs() < 0.05);
}

#[test]
fn grg_reaches_tight_feasibility_on_portfolio() {
    // min risk proxy subject to return >= 7.5 and weights sum = 1.
    // The augmented Lagrangian must reach violation <= 1e-6 (a pure quadratic
    // penalty stalls around 1e-3 here).
    let cells = [
        ("C4", "9.5"), ("C5", "8"), ("C6", "4.5"), ("C7", "6"),
        ("D4", "16"), ("D5", "18"), ("D6", "6"), ("D7", "14"),
        ("E4", "=(B4*D4)^2"), ("E5", "=(B5*D5)^2"), ("E6", "=(B6*D6)^2"), ("E7", "=(B7*D7)^2"),
        ("C9", "=SUM(E4:E7)"),
        ("C10", "=SUMPRODUCT(B4:B7,C4:C7)"),
        ("C11", "=SUM(B4:B7)"),
    ];
    let p = model(&cells, &["B4", "B5", "B6", "B7"], &["C9", "C10", "C11"]);
    let req: SolveRequest = serde_json::from_value(serde_json::json!({
        "engine": "grg",
        "x0": [0.25, 0.25, 0.25, 0.25],
        "problem": {
            "direction": "min",
            "objective_out": 0,
            "constraints": [
                { "lhs_out": 1, "rel": ">=", "rhs_val": 7.5 },
                { "lhs_out": 2, "rel": "=", "rhs_val": 1.0 }
            ],
            "bounds": [[0.0, 1.0], [0.0, 1.0], [0.0, 1.0], [0.0, 1.0]]
        },
        "grg": { "max_iters": 600, "multistart": 3, "seed": 5, "time_limit_ms": 30000.0 }
    }))
    .unwrap();
    let result = run_solve(&p, &req, &mut |_| true).unwrap();
    assert!(
        result.feasible,
        "AL should reach tight feasibility, violation was {}",
        result.violation
    );
    // Return floor must be active (can't do better than binding it).
    let out = p.eval(&result.x);
    assert!((out[1] - 7.5).abs() < 1e-3, "return was {}", out[1]);
    assert!((out[2] - 1.0).abs() < 1e-5, "weights sum was {}", out[2]);
}

#[test]
fn ga_respects_seed_reproducibility() {
    let cells = [("B1", "=SUMSQ(A1:A3)")];
    let p = model(&cells, &["A1", "A2", "A3"], &["B1"]);
    let mk = || -> SolveRequest {
        serde_json::from_value(serde_json::json!({
            "engine": "ga",
            "x0": [5.0, 5.0, 5.0],
            "problem": {
                "direction": "min",
                "objective_out": 0,
                "constraints": [],
                "bounds": [[-10.0, 10.0], [-10.0, 10.0], [-10.0, 10.0]]
            },
            "ga": { "pop_size": 40, "max_gens": 60, "seed": 99, "time_limit_ms": 1e9 }
        }))
        .unwrap()
    };
    let r1 = run_solve(&p, &mk(), &mut |_| true).unwrap();
    let r2 = run_solve(&p, &mk(), &mut |_| true).unwrap();
    assert_eq!(r1.x, r2.x, "same seed must reproduce the same trajectory");
}
