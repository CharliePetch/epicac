use solver_engine::program::{ModelInput, Program};
use solver_engine::{run_solve, SolveRequest};
use std::collections::HashMap;

fn main() {
    let cells = [
        ("C4", "9.5"), ("C5", "8"), ("C6", "4.5"), ("C7", "6"),
        ("D4", "16"), ("D5", "18"), ("D6", "6"), ("D7", "14"),
        ("E4", "=(B4*D4)^2"), ("E5", "=(B5*D5)^2"), ("E6", "=(B6*D6)^2"), ("E7", "=(B7*D7)^2"),
        ("C9", "=SUM(E4:E7)"),
        ("C10", "=SUMPRODUCT(B4:B7,C4:C7)"),
        ("C11", "=SUM(B4:B7)"),
    ];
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
        variables: vec!["B4".into(), "B5".into(), "B6".into(), "B7".into()],
        outputs: vec!["C9".into(), "C10".into(), "C11".into()],
    };
    let p = Program::compile(&input).unwrap();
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
        "grg": { "max_iters": 600, "multistart": 1, "seed": 5, "time_limit_ms": 30000.0, "report_every": 200 }
    })).unwrap();
    let r = run_solve(&p, &req, &mut |ev| { println!("{}", ev); true }).unwrap();
    println!("RESULT viol={} obj={} x={:?} reason={}", r.violation, r.objective, r.x, r.reason);
}
