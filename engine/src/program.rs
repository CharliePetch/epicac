//! Compiles a cell map (constants + formulas) into a slot-indexed, topologically
//! sorted evaluation program. Evaluation is a straight-line pass over `steps`,
//! so the optimizer hot loop never touches strings or hash maps.

use crate::parser::{expand_range, Ast, Op, ParseError, Parser};
use serde::Deserialize;
use std::collections::HashMap;

#[derive(Debug, Clone)]
pub enum Expr {
    Num(f64),
    Slot(usize),
    Bin(Op, Box<Expr>, Box<Expr>),
    Neg(Box<Expr>),
    Call(Func, Vec<Arg>),
}

#[derive(Debug, Clone)]
pub enum Arg {
    One(Expr),
    Many(Vec<usize>), // expanded range -> slot list
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Func {
    Sum,
    SumProduct,
    Average,
    Min,
    Max,
    Abs,
    Sqrt,
    Exp,
    Ln,
    Log,
    Log10,
    Power,
    If,
    And,
    Or,
    Not,
    Round,
    RoundUp,
    RoundDown,
    Mod,
    Count,
    Pi,
    SumSq,
    Sin,
    Cos,
    Tan,
    Atan,
}

fn func_from_name(name: &str) -> Option<Func> {
    Some(match name {
        "SUM" => Func::Sum,
        "SUMPRODUCT" => Func::SumProduct,
        "AVERAGE" => Func::Average,
        "MIN" => Func::Min,
        "MAX" => Func::Max,
        "ABS" => Func::Abs,
        "SQRT" => Func::Sqrt,
        "EXP" => Func::Exp,
        "LN" => Func::Ln,
        "LOG" => Func::Log,
        "LOG10" => Func::Log10,
        "POWER" => Func::Power,
        "IF" => Func::If,
        "AND" => Func::And,
        "OR" => Func::Or,
        "NOT" => Func::Not,
        "ROUND" => Func::Round,
        "ROUNDUP" => Func::RoundUp,
        "ROUNDDOWN" => Func::RoundDown,
        "MOD" => Func::Mod,
        "COUNT" => Func::Count,
        "PI" => Func::Pi,
        "SUMSQ" => Func::SumSq,
        "SIN" => Func::Sin,
        "COS" => Func::Cos,
        "TAN" => Func::Tan,
        "ATAN" => Func::Atan,
        _ => return None,
    })
}

#[derive(Deserialize)]
pub struct CellInput {
    #[serde(default)]
    pub v: Option<f64>,
    #[serde(default)]
    pub f: Option<String>,
}

#[derive(Deserialize)]
pub struct ModelInput {
    pub cells: HashMap<String, CellInput>,
    pub variables: Vec<String>,
    pub outputs: Vec<String>,
}

pub struct Program {
    pub base: Vec<f64>,            // initial slot values (constants filled in)
    pub steps: Vec<(usize, Expr)>, // topo-sorted formula evaluations
    pub var_slots: Vec<usize>,
    pub out_slots: Vec<usize>,
    pub slot_names: Vec<String>,
}

impl Program {
    pub fn compile(model: &ModelInput) -> Result<Program, ParseError> {
        // Parse all formulas first.
        let mut asts: HashMap<String, Ast> = HashMap::new();
        for (addr, cell) in &model.cells {
            if let Some(f) = &cell.f {
                let ast = Parser::parse(f)
                    .map_err(|e| ParseError(format!("{}: {}", addr, e.0)))?;
                asts.insert(addr.to_ascii_uppercase(), ast);
            }
        }

        // Assign slots: every cell mentioned anywhere gets one.
        let mut slot_of: HashMap<String, usize> = HashMap::new();
        let mut slot_names: Vec<String> = Vec::new();
        let mut intern = |addr: &str, slot_of: &mut HashMap<String, usize>, names: &mut Vec<String>| {
            let key = addr.to_ascii_uppercase();
            *slot_of.entry(key.clone()).or_insert_with(|| {
                names.push(key);
                names.len() - 1
            })
        };

        for addr in model.cells.keys() {
            intern(addr, &mut slot_of, &mut slot_names);
        }
        for addr in model.variables.iter().chain(model.outputs.iter()) {
            intern(addr, &mut slot_of, &mut slot_names);
        }
        // Collect refs inside formulas (including expanded ranges).
        let mut ref_addrs: Vec<String> = Vec::new();
        for ast in asts.values() {
            collect_refs(ast, &mut ref_addrs)?;
        }
        for addr in &ref_addrs {
            intern(addr, &mut slot_of, &mut slot_names);
        }

        let n = slot_names.len();
        let mut base = vec![0.0; n];
        for (addr, cell) in &model.cells {
            if let (Some(v), None) = (cell.v, &cell.f) {
                base[slot_of[&addr.to_ascii_uppercase()]] = v;
            }
        }

        // Lower ASTs to slot-based exprs and record dependencies.
        let mut exprs: HashMap<usize, (Expr, Vec<usize>)> = HashMap::new();
        for (addr, ast) in &asts {
            let slot = slot_of[addr];
            let mut deps = Vec::new();
            let expr = lower(ast, &slot_of, &mut deps)?;
            exprs.insert(slot, (expr, deps));
        }

        // Topological sort (Kahn) over formula slots only.
        let mut indegree: HashMap<usize, usize> = HashMap::new();
        let mut dependents: HashMap<usize, Vec<usize>> = HashMap::new();
        for (&slot, (_, deps)) in &exprs {
            let formula_deps: Vec<usize> =
                deps.iter().copied().filter(|d| exprs.contains_key(d)).collect();
            indegree.insert(slot, formula_deps.len());
            for d in formula_deps {
                dependents.entry(d).or_default().push(slot);
            }
        }
        let mut queue: Vec<usize> = indegree
            .iter()
            .filter(|(_, &d)| d == 0)
            .map(|(&s, _)| s)
            .collect();
        queue.sort_unstable(); // determinism
        let mut order: Vec<usize> = Vec::with_capacity(exprs.len());
        let mut qi = 0;
        while qi < queue.len() {
            let s = queue[qi];
            qi += 1;
            order.push(s);
            if let Some(ds) = dependents.get(&s) {
                for &d in ds {
                    let e = indegree.get_mut(&d).unwrap();
                    *e -= 1;
                    if *e == 0 {
                        queue.push(d);
                    }
                }
            }
        }
        if order.len() != exprs.len() {
            let cyclic: Vec<&str> = exprs
                .keys()
                .filter(|s| !order.contains(s))
                .map(|&s| slot_names[s].as_str())
                .collect();
            return Err(ParseError(format!(
                "circular reference involving: {}",
                cyclic.join(", ")
            )));
        }

        let steps: Vec<(usize, Expr)> = order
            .into_iter()
            .map(|s| (s, exprs[&s].0.clone()))
            .collect();

        let var_slots: Vec<usize> = model
            .variables
            .iter()
            .map(|a| slot_of[&a.to_ascii_uppercase()])
            .collect();
        // A variable cell must not also be a formula cell.
        for (i, &vs) in var_slots.iter().enumerate() {
            if exprs.contains_key(&vs) {
                return Err(ParseError(format!(
                    "variable cell {} contains a formula — variables must be plain values",
                    model.variables[i]
                )));
            }
        }
        let out_slots: Vec<usize> = model
            .outputs
            .iter()
            .map(|a| slot_of[&a.to_ascii_uppercase()])
            .collect();

        Ok(Program {
            base,
            steps,
            var_slots,
            out_slots,
            slot_names,
        })
    }

    pub fn n_vars(&self) -> usize {
        self.var_slots.len()
    }

    /// Evaluate with the given variable values; writes outputs into `outputs`
    /// (must be len out_slots). `slots` is scratch space of len base.
    pub fn eval_into(&self, vars: &[f64], slots: &mut [f64], outputs: &mut [f64]) {
        slots.copy_from_slice(&self.base);
        for (i, &s) in self.var_slots.iter().enumerate() {
            slots[s] = vars[i];
        }
        for (slot, expr) in &self.steps {
            slots[*slot] = eval_expr(expr, slots);
        }
        for (i, &s) in self.out_slots.iter().enumerate() {
            outputs[i] = slots[s];
        }
    }

    pub fn eval(&self, vars: &[f64]) -> Vec<f64> {
        let mut slots = vec![0.0; self.base.len()];
        let mut out = vec![0.0; self.out_slots.len()];
        self.eval_into(vars, &mut slots, &mut out);
        out
    }
}

fn collect_refs(ast: &Ast, out: &mut Vec<String>) -> Result<(), ParseError> {
    match ast {
        Ast::Num(_) => {}
        Ast::Ref(a) => out.push(a.clone()),
        Ast::Range(a, b) => out.extend(expand_range(a, b)?),
        Ast::Bin(_, l, r) => {
            collect_refs(l, out)?;
            collect_refs(r, out)?;
        }
        Ast::Neg(e) => collect_refs(e, out)?,
        Ast::Call(_, args) => {
            for a in args {
                collect_refs(a, out)?;
            }
        }
    }
    Ok(())
}

fn lower(
    ast: &Ast,
    slot_of: &HashMap<String, usize>,
    deps: &mut Vec<usize>,
) -> Result<Expr, ParseError> {
    Ok(match ast {
        Ast::Num(n) => Expr::Num(*n),
        Ast::Ref(a) => {
            let s = slot_of[a];
            deps.push(s);
            Expr::Slot(s)
        }
        Ast::Range(a, b) => {
            return Err(ParseError(format!(
                "range {}:{} used outside a function like SUM(...)",
                a, b
            )))
        }
        Ast::Bin(op, l, r) => Expr::Bin(
            *op,
            Box::new(lower(l, slot_of, deps)?),
            Box::new(lower(r, slot_of, deps)?),
        ),
        Ast::Neg(e) => Expr::Neg(Box::new(lower(e, slot_of, deps)?)),
        Ast::Call(name, args) => {
            let func = func_from_name(name).ok_or_else(|| {
                ParseError(format!(
                    "function {} is not supported by the solver engine",
                    name
                ))
            })?;
            let mut largs = Vec::with_capacity(args.len());
            for a in args {
                match a {
                    Ast::Range(x, y) => {
                        let addrs = expand_range(x, y)?;
                        let slots: Vec<usize> = addrs.iter().map(|r| slot_of[r]).collect();
                        deps.extend(slots.iter().copied());
                        largs.push(Arg::Many(slots));
                    }
                    other => largs.push(Arg::One(lower(other, slot_of, deps)?)),
                }
            }
            Expr::Call(func, largs)
        }
    })
}

fn eval_expr(e: &Expr, slots: &[f64]) -> f64 {
    match e {
        Expr::Num(n) => *n,
        Expr::Slot(s) => slots[*s],
        Expr::Neg(x) => -eval_expr(x, slots),
        Expr::Bin(op, l, r) => {
            let a = eval_expr(l, slots);
            let b = eval_expr(r, slots);
            match op {
                Op::Add => a + b,
                Op::Sub => a - b,
                Op::Mul => a * b,
                Op::Div => a / b,
                Op::Pow => a.powf(b),
                Op::Eq => ((a - b).abs() < 1e-12) as i32 as f64,
                Op::Ne => ((a - b).abs() >= 1e-12) as i32 as f64,
                Op::Lt => (a < b) as i32 as f64,
                Op::Le => (a <= b) as i32 as f64,
                Op::Gt => (a > b) as i32 as f64,
                Op::Ge => (a >= b) as i32 as f64,
            }
        }
        Expr::Call(func, args) => eval_call(*func, args, slots),
    }
}

fn for_each_value<F: FnMut(f64)>(args: &[Arg], slots: &[f64], mut f: F) {
    for a in args {
        match a {
            Arg::One(e) => f(eval_expr(e, slots)),
            Arg::Many(ss) => {
                for &s in ss {
                    f(slots[s]);
                }
            }
        }
    }
}

fn arg_scalar(a: &Arg, slots: &[f64]) -> f64 {
    match a {
        Arg::One(e) => eval_expr(e, slots),
        Arg::Many(ss) => ss.first().map(|&s| slots[s]).unwrap_or(0.0),
    }
}

fn eval_call(func: Func, args: &[Arg], slots: &[f64]) -> f64 {
    match func {
        Func::Sum => {
            let mut acc = 0.0;
            for_each_value(args, slots, |v| acc += v);
            acc
        }
        Func::SumSq => {
            let mut acc = 0.0;
            for_each_value(args, slots, |v| acc += v * v);
            acc
        }
        Func::SumProduct => {
            // All args must be equal-length vectors (scalars broadcast).
            let vecs: Vec<Vec<f64>> = args
                .iter()
                .map(|a| match a {
                    Arg::One(e) => vec![eval_expr(e, slots)],
                    Arg::Many(ss) => ss.iter().map(|&s| slots[s]).collect(),
                })
                .collect();
            let len = vecs.iter().map(|v| v.len()).max().unwrap_or(0);
            let mut acc = 0.0;
            for i in 0..len {
                let mut prod = 1.0;
                for v in &vecs {
                    prod *= if v.len() == 1 { v[0] } else { *v.get(i).unwrap_or(&0.0) };
                }
                acc += prod;
            }
            acc
        }
        Func::Average => {
            let mut acc = 0.0;
            let mut n = 0usize;
            for_each_value(args, slots, |v| {
                acc += v;
                n += 1;
            });
            if n == 0 {
                0.0
            } else {
                acc / n as f64
            }
        }
        Func::Count => {
            let mut n = 0usize;
            for_each_value(args, slots, |_| n += 1);
            n as f64
        }
        Func::Min => {
            let mut m = f64::INFINITY;
            for_each_value(args, slots, |v| m = m.min(v));
            if m.is_infinite() {
                0.0
            } else {
                m
            }
        }
        Func::Max => {
            let mut m = f64::NEG_INFINITY;
            for_each_value(args, slots, |v| m = m.max(v));
            if m.is_infinite() {
                0.0
            } else {
                m
            }
        }
        Func::Abs => arg_scalar(&args[0], slots).abs(),
        Func::Sqrt => arg_scalar(&args[0], slots).max(0.0).sqrt(),
        Func::Exp => arg_scalar(&args[0], slots).exp(),
        Func::Ln => arg_scalar(&args[0], slots).max(f64::MIN_POSITIVE).ln(),
        Func::Log => {
            let x = arg_scalar(&args[0], slots).max(f64::MIN_POSITIVE);
            let b = if args.len() > 1 {
                arg_scalar(&args[1], slots)
            } else {
                10.0
            };
            x.log(b)
        }
        Func::Log10 => arg_scalar(&args[0], slots).max(f64::MIN_POSITIVE).log10(),
        Func::Power => arg_scalar(&args[0], slots).powf(arg_scalar(&args[1], slots)),
        Func::If => {
            let c = arg_scalar(&args[0], slots);
            if c != 0.0 {
                if args.len() > 1 {
                    arg_scalar(&args[1], slots)
                } else {
                    1.0
                }
            } else if args.len() > 2 {
                arg_scalar(&args[2], slots)
            } else {
                0.0
            }
        }
        Func::And => {
            let mut all = true;
            for_each_value(args, slots, |v| all = all && v != 0.0);
            all as i32 as f64
        }
        Func::Or => {
            let mut any = false;
            for_each_value(args, slots, |v| any = any || v != 0.0);
            any as i32 as f64
        }
        Func::Not => (arg_scalar(&args[0], slots) == 0.0) as i32 as f64,
        Func::Round => {
            let x = arg_scalar(&args[0], slots);
            let d = if args.len() > 1 {
                arg_scalar(&args[1], slots)
            } else {
                0.0
            };
            let p = 10f64.powf(d);
            (x * p).round() / p
        }
        Func::RoundUp => {
            let x = arg_scalar(&args[0], slots);
            let d = if args.len() > 1 {
                arg_scalar(&args[1], slots)
            } else {
                0.0
            };
            let p = 10f64.powf(d);
            (x * p).abs().ceil() / p * x.signum()
        }
        Func::RoundDown => {
            let x = arg_scalar(&args[0], slots);
            let d = if args.len() > 1 {
                arg_scalar(&args[1], slots)
            } else {
                0.0
            };
            let p = 10f64.powf(d);
            (x * p).abs().floor() / p * x.signum()
        }
        Func::Mod => {
            let a = arg_scalar(&args[0], slots);
            let b = arg_scalar(&args[1], slots);
            a - b * (a / b).floor()
        }
        Func::Pi => std::f64::consts::PI,
        Func::Sin => arg_scalar(&args[0], slots).sin(),
        Func::Cos => arg_scalar(&args[0], slots).cos(),
        Func::Tan => arg_scalar(&args[0], slots).tan(),
        Func::Atan => arg_scalar(&args[0], slots).atan(),
    }
}
