/* Solver worker: hosts the Rust engine (GA + GRG) and HiGHS (LP/MIP), both
 * WASM. Classic worker so importScripts can load both glue scripts.
 *
 * Protocol: receives {type:'solve', job}, emits {type:'ready'|'event'|'result'|'error'}.
 * Cancellation is handled by the main thread terminating the worker.
 */

importScripts("/engine/solver_engine_nomod.js"); // exposes global wasm_bindgen
importScripts("/highs/highs.js"); // exposes global Module (emscripten factory)

let highs = null;
let currentLogEmit = null;
const INF = 1e30;

const ready = (async () => {
  await wasm_bindgen({ module_or_path: "/engine/solver_engine_nomod_bg.wasm" });
  highs = await Module({
    locateFile: (f) => "/highs/" + f,
    print: (line) => {
      if (currentLogEmit) currentLogEmit(line);
    },
    printErr: (line) => {
      if (currentLogEmit) currentLogEmit(line);
    },
  });
  postMessage({ type: "ready" });
})();

self.onmessage = async (e) => {
  const msg = e.data;
  if (msg.type !== "solve") return;
  await ready;
  const job = msg.job;
  try {
    const result = job.engine === "lp" ? solveLp(job) : solveRust(job);
    postMessage({ type: "result", id: job.id, result });
  } catch (err) {
    postMessage({
      type: "error",
      id: job.id,
      message: err && err.message ? err.message : String(err),
    });
  }
};

function makeEngine(job) {
  return new wasm_bindgen.Engine(
    JSON.stringify({
      cells: job.cells,
      variables: job.variables,
      outputs: job.outputs,
    })
  );
}

// Post-solve constraint/variable reports shared by all engines.
function buildReports(job, engine, x, lpExtras) {
  const outputs = engine.evaluate(new Float64Array(x));
  const constraints = job.problem.constraints.map((c, i) => {
    const lhs = outputs[c.lhs_out];
    const rhs = c.rhs_out !== undefined && c.rhs_out !== null ? outputs[c.rhs_out] : c.rhs_val;
    const slack = c.rel === ">=" ? lhs - rhs : rhs - lhs;
    const binding = Math.abs(slack) <= 1e-6 * (1 + Math.abs(rhs)) || c.rel === "=";
    const rep = {
      label: job.constraintLabels[i] || `c${i + 1}`,
      lhs,
      rhs,
      rel: c.rel,
      slack: c.rel === "=" ? 0 : slack,
      binding,
    };
    if (lpExtras && lpExtras.shadow && lpExtras.shadow[i] !== undefined) {
      rep.shadowPrice = lpExtras.shadow[i];
    }
    return rep;
  });
  const variables = job.variables.map((cell, i) => {
    const lo = job.problem.bounds[i] ? job.problem.bounds[i][0] : null;
    const hi = job.problem.bounds[i] ? job.problem.bounds[i][1] : null;
    const v = x[i];
    const atBound =
      (lo !== null && Math.abs(v - lo) < 1e-9) || (hi !== null && Math.abs(v - hi) < 1e-9);
    const rep = { cell, value: v, atBound };
    if (lpExtras && lpExtras.reduced && lpExtras.reduced[i] !== undefined) {
      rep.reducedCost = lpExtras.reduced[i];
    }
    return rep;
  });
  return { constraints, variables, objective: outputs[job.problem.objective_out] };
}

// ---------- GA / GRG via Rust engine ----------

function solveRust(job) {
  const engine = makeEngine(job);
  const o = job.options;
  const isGa = job.engine === "ga";
  const reportEvery = isGa ? Math.max(1, Math.ceil(o.maxGens / 800)) : 1;
  const request = {
    engine: job.engine,
    x0: job.x0,
    problem: job.problem,
    ga: {
      pop_size: o.popSize,
      max_gens: o.maxGens,
      time_limit_ms: o.timeLimitSec * 1000,
      mutation_rate: o.mutationRate,
      crossover_rate: o.crossoverRate,
      seed: o.seed,
      stagnation_limit: o.stagnationLimit,
      tolerance: o.tolerance,
      report_every: reportEvery,
      keep_top: o.keepTop,
      feasibility_tol: o.feasibilityTol,
    },
    grg: {
      max_iters: o.maxIters,
      time_limit_ms: o.timeLimitSec * 1000,
      tolerance: o.tolerance,
      multistart: o.multistart,
      seed: o.seed,
      report_every: 1,
      feasibility_tol: o.feasibilityTol,
    },
  };
  const raw = engine.solve(JSON.stringify(request), (evJson) => {
    postMessage({ type: "event", id: job.id, event: JSON.parse(evJson) });
    return true;
  });
  const r = JSON.parse(raw);
  const reports = buildReports(job, engine, r.x, null);
  return {
    status: r.status,
    reason: r.reason,
    feasible: r.feasible,
    objective: r.objective,
    variables: reports.variables,
    constraints: reports.constraints,
    iterations: r.iterations,
    elapsedMs: r.elapsed_ms,
    population: r.population || undefined,
  };
}

// ---------- LP / MIP via linear extraction + HiGHS ----------

function solveLp(job) {
  const t0 = Date.now();
  const engine = makeEngine(job);
  const n = job.variables.length;
  const nOut = job.outputs.length;

  // Probe for linear coefficients: f(x) = base + A x  (columnwise probes).
  const zero = new Float64Array(n);
  const base = engine.evaluate(zero);
  const cols = [];
  for (let i = 0; i < n; i++) {
    const e = new Float64Array(n);
    e[i] = 1;
    const out = engine.evaluate(e);
    const col = new Float64Array(nOut);
    for (let k = 0; k < nOut; k++) col[k] = out[k] - base[k];
    cols.push(col);
  }
  // Linearity check at two pseudo-random points.
  const rand = mulberry32(12345);
  for (let probe = 0; probe < 2; probe++) {
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = (rand() - 0.3) * 7;
    const actual = engine.evaluate(x);
    for (let k = 0; k < nOut; k++) {
      let pred = base[k];
      for (let i = 0; i < n; i++) pred += cols[i][k] * x[i];
      const scale = Math.max(1, Math.abs(actual[k]), Math.abs(pred));
      if (Math.abs(actual[k] - pred) / scale > 1e-6) {
        throw new Error(
          `Model is not linear (cell ${job.outputs[k]} deviates from a linear fit). ` +
            `Use the GRG Nonlinear or Evolutionary engine instead.`
        );
      }
    }
  }

  const p = job.problem;
  const isTarget = p.direction === "target";
  const objRow = p.objective_out;
  const objConst = base[objRow];
  const objCoef = (i) => cols[i][objRow];

  const num = (v) => {
    if (!isFinite(v)) return v > 0 ? "1e30" : "-1e30";
    return String(v);
  };
  const terms = (coefFn) => {
    const parts = [];
    for (let i = 0; i < n; i++) {
      const c = coefFn(i);
      if (c === 0) continue;
      parts.push(`${c >= 0 ? "+" : "-"} ${num(Math.abs(c))} v${i}`);
    }
    return parts.length ? parts.join(" ") : "0 v0";
  };

  const lines = [];
  lines.push(isTarget || p.direction === "min" ? "Minimize" : "Maximize");
  lines.push(` obj: ${isTarget ? "0 v0" : terms(objCoef)}`);
  lines.push("Subject To");
  const rowNames = [];
  p.constraints.forEach((c, k) => {
    const coefFn = (i) =>
      cols[i][c.lhs_out] - (c.rhs_out !== undefined && c.rhs_out !== null ? cols[i][c.rhs_out] : 0);
    const rhsBase = c.rhs_out !== undefined && c.rhs_out !== null ? base[c.rhs_out] : c.rhs_val;
    const rhsConst = rhsBase - base[c.lhs_out];
    const relTxt = c.rel === "=" ? "=" : c.rel;
    lines.push(` c${k}: ${terms(coefFn)} ${relTxt} ${num(rhsConst)}`);
    rowNames.push(`c${k}`);
  });
  if (isTarget) {
    lines.push(` tgt: ${terms(objCoef)} = ${num(p.target_value - objConst)}`);
  }
  const ints = p.int_vars.filter((i) => i < n);
  const bins = p.bin_vars.filter((i) => i < n);
  const binSet = new Set(bins);
  lines.push("Bounds");
  for (let i = 0; i < n; i++) {
    if (binSet.has(i)) {
      // Explicit 0/1 — infinite bounds here would override the Binary section.
      lines.push(` 0 <= v${i} <= 1`);
      continue;
    }
    const lo = p.bounds[i] ? p.bounds[i][0] : null;
    const hi = p.bounds[i] ? p.bounds[i][1] : null;
    const l = lo === null || lo === undefined ? -INF : lo;
    const h = hi === null || hi === undefined ? INF : hi;
    lines.push(` ${num(l)} <= v${i} <= ${num(h)}`);
  }
  if (ints.length) {
    lines.push("General");
    lines.push(" " + ints.map((i) => `v${i}`).join(" "));
  }
  if (bins.length) {
    lines.push("Binary");
    lines.push(" " + bins.map((i) => `v${i}`).join(" "));
  }
  lines.push("End");
  const lpText = lines.join("\n");

  currentLogEmit = (line) => {
    postMessage({
      type: "event",
      id: job.id,
      event: { type: "log", line, elapsedMs: Date.now() - t0 },
    });
  };
  let sol;
  try {
    sol = highs.solve(lpText, {
      time_limit: job.options.timeLimitSec,
      mip_rel_gap: job.options.mipGap,
      output_flag: true,
      log_to_console: true,
    });
  } finally {
    currentLogEmit = null;
  }

  const status = sol.Status; // 'Optimal' | 'Infeasible' | 'Unbounded' | ...
  const x = new Array(n).fill(0);
  Object.values(sol.Columns).forEach((col, idx) => {
    const name = col.Name || `v${idx}`;
    const i = parseInt(name.slice(1), 10);
    if (!isNaN(i) && i < n) x[i] = col.Primal !== undefined ? col.Primal : 0;
  });
  // Snap integer/binary solutions: MIP solvers return float noise like 1e-14.
  const intLike = new Set([...ints, ...bins]);
  for (const i of intLike) {
    if (Math.abs(x[i] - Math.round(x[i])) < 1e-6) x[i] = Math.round(x[i]);
  }

  const isMip = ints.length > 0 || bins.length > 0;
  let lpExtras = null;
  if (status === "Optimal" && !isMip) {
    const shadow = {};
    const reduced = {};
    sol.Rows.forEach((row) => {
      const k = parseInt((row.Name || "").slice(1), 10);
      if (!isNaN(k) && row.Dual !== undefined) shadow[k] = row.Dual;
    });
    Object.values(sol.Columns).forEach((col) => {
      const i = parseInt((col.Name || "").slice(1), 10);
      if (!isNaN(i) && col.Dual !== undefined) reduced[i] = col.Dual;
    });
    lpExtras = { shadow, reduced };
  }

  const feasible = status === "Optimal";
  const reports = feasible
    ? buildReports(job, engine, x, lpExtras)
    : { constraints: [], variables: [], objective: NaN };
  return {
    status: status === "Optimal" ? "optimal" : status.toLowerCase(),
    reason: status === "Optimal" ? "proven_optimal" : status.toLowerCase(),
    feasible,
    objective: feasible ? reports.objective : NaN,
    variables: reports.variables,
    constraints: reports.constraints,
    iterations: 0,
    elapsedMs: Date.now() - t0,
  };
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
