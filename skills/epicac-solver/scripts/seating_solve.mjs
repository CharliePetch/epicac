// (decision variable: the table number of each guest)
// Seating optimizer on EPICAC's real engines. Input: examples/seating/seating.json (LLM-extracted from brief.md).
// Usage: node seating_solve.mjs seating.json [--seed N] [--out result.json] [--no-exact]
// Runs: random baseline, greedy baseline, EPICAC GA (logs each improvement w/ inputs), HiGHS MIP (exact, linearized).
import { createRequire } from "node:module"; import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
const a = process.argv.slice(2); const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const P = (p) => path.join(root, "public", p);
const spec = JSON.parse(fs.readFileSync(a[0], "utf8")), seed = Number(arg("--seed", 7)), outPath = arg("--out", null);
const G = spec.guests, n = G.length, T = spec.tables, S = spec.table_size, idx = Object.fromEntries(G.map((g, i) => [g, i]));
const W = spec.pairs.map(([x, y, w]) => [idx[x], idx[y], w]);
const apart = spec.must_apart.map(([x, y]) => [idx[x], idx[y]]), together = spec.must_together.map(([x, y]) => [idx[x], idx[y]]);
// ground-truth scorer: tab[g] = table of guest g. Returns {score, violations}
const evalTab = (tab) => ({ score: W.reduce((s, [i, j, w]) => s + (tab[i] === tab[j] ? w : 0), 0),
  viol: apart.filter(([i, j]) => tab[i] === tab[j]).length + together.filter(([i, j]) => tab[i] !== tab[j]).length });
const seatsToTab = (x) => x.map((p) => Math.round(p));
const tables = (tab) => Array.from({ length: T }, (_, t) => G.filter((_, g) => tab[g] === t));

// ---- baselines ----
let rs = seed >>> 0; const rnd = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296);
const t0r = performance.now(); let randBest = -1e9, randSum = 0, randN = 200000, randOk = 0;
for (let k = 0; k < randN; k++) { const perm = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  const tab = new Array(n); perm.forEach((g, p) => (tab[g] = Math.floor(p / S))); const e = evalTab(tab);
  if (e.viol === 0) { randOk++; randSum += e.score; if (e.score > randBest) randBest = e.score; } }
const random = { samples: randN, feasible: randOk, mean: +(randSum / randOk).toFixed(1), best: randBest, ms: +(performance.now() - t0r).toFixed(0) };
// greedy: guests in order of total |affinity|; each goes to the open table with the best marginal score
const deg = G.map((_, g) => W.reduce((s, [i, j, w]) => s + (i === g || j === g ? Math.abs(w) : 0), 0));
const order = [...Array(n).keys()].sort((x, y) => deg[y] - deg[x]); const gt = new Array(n).fill(-1), cnt = new Array(T).fill(0);
for (const g of order) { let bt = -1, bs = -1e9; for (let t = 0; t < T; t++) { if (cnt[t] >= S) continue;
  const gain = W.reduce((s, [i, j, w]) => s + ((i === g && gt[j] === t) || (j === g && gt[i] === t) ? w : 0), 0)
   + 1000 * together.filter(([i, j]) => (i === g && gt[j] === t) || (j === g && gt[i] === t)).length - 1000 * together.filter(([i, j]) => (i === g && gt[j] >= 0 && gt[j] !== t) || (j === g && gt[i] >= 0 && gt[i] !== t)).length
   - 1000 * apart.filter(([i, j]) => (i === g && gt[j] === t) || (j === g && gt[i] === t)).length;
  if (gain > bs) { bs = gain; bt = t; } } gt[g] = bt; cnt[bt]++; }
const greedy = { ...evalTab(gt), tables: tables(gt) };

// ---- EPICAC engines ----
vm.runInThisContext(fs.readFileSync(P("engine/solver_engine_nomod.js"), "utf8") + "\n;globalThis.wasm_bindgen = wasm_bindgen;");
await globalThis.wasm_bindgen({ module_or_path: fs.readFileSync(P("engine/solver_engine_nomod_bg.wasm")) });
// sheet: B = table number of each guest (variable, integer 0..T-1); E = pair scores; capacity: count at each table <= size
const cells = {}; G.forEach((_, g) => { cells[`B${g + 1}`] = { v: g % T }; });
W.forEach(([i, j, w], k) => (cells[`E${k + 1}`] = { f: `=IF(B${i + 1}=B${j + 1},${w},0)` }));
cells.F1 = { f: `=SUM(E1:E${W.length})` };
cells.F2 = { f: "=" + (apart.map(([i, j]) => `IF(B${i + 1}=B${j + 1},1,0)`).join("+") || "0") };
cells.F3 = { f: "=" + (together.map(([i, j]) => `IF(B${i + 1}=B${j + 1},0,1)`).join("+") || "0") }; cells.F4 = { v: 0 }; cells.F5 = { v: S };
for (let t = 0; t < T; t++) cells[`H${t + 1}`] = { f: "=" + G.map((_, g) => `IF(B${g + 1}=${t},1,0)`).join("+") };
const variables = G.map((_, g) => `B${g + 1}`), outputs = ["F1", "F2", "F3", "F4", "F5", ...Array.from({ length: T }, (_, t) => `H${t + 1}`)];
const problem = { direction: "max", objective_out: 0,
  constraints: [{ lhs_out: 1, rel: "<=", rhs_out: 3 }, { lhs_out: 2, rel: "<=", rhs_out: 3 }, ...Array.from({ length: T }, (_, t) => ({ lhs_out: 5 + t, rel: "<=", rhs_out: 4 }))],
  bounds: variables.map(() => [0, T - 1]), int_vars: variables.map((_, i) => i), bin_vars: [], alldiff_groups: [] };
const engine = new globalThis.wasm_bindgen.Engine(JSON.stringify({ cells, variables, outputs }));
const gaReq = (maxGens) => JSON.stringify({ engine: "ga", problem, x0: [], ga: { pop_size: spec.ga?.popSize ?? 80, max_gens: maxGens, time_limit_ms: 900000, seed,
  stagnation_limit: 1e9, report_every: 1, keep_top: 1, mutation_rate: 0.1, crossover_rate: 0.8, tolerance: 0, feasibility_tol: 1e-6 } });
const maxGens = spec.ga?.maxGens ?? 1500, gens = [], t0 = performance.now();
engine.solve(gaReq(maxGens), (ev) => { const e = JSON.parse(ev); if (e.type === "gen") { e.t_ms = performance.now() - t0; gens.push(e); } return true; });
const gaMs = performance.now() - t0, imps = []; let bestSeen = -1e9;
for (const g of gens) { if (g.bestViolation <= 1e-9 && g.best > bestSeen + 1e-9) { bestSeen = g.best;
  const r = JSON.parse(engine.solve(gaReq(maxGens), (ev) => { const e = JSON.parse(ev); return !(e.type === "gen" && e.gen >= g.gen); })); /* same seed + same max_gens => same trajectory; cancel at gen g */ const tab = seatsToTab(r.x), e = evalTab(tab);
  imps.push({ evBest: g.best, evViol: g.bestViolation, gen: g.gen, t_ms: +g.t_ms.toFixed(1), score: e.score, viol: e.viol, tables: tables(tab) }); } }
const ga = { generations: gens.length, total_ms: +gaMs.toFixed(1), pop_size: spec.ga?.popSize ?? 80, improvements: imps };

// ---- exact: HiGHS MIP (x[g][t] binary; z linearizes "same table") ----
let exact = null;
if (!a.includes("--no-exact")) {
  const hs = fs.readFileSync(P("highs/highs.js"), "utf8");
  const highs = await (new Function("require", "__dirname", "__filename", hs + "\n;return Module;")(createRequire(import.meta.url), P("highs"), P("highs/highs.js")))({ locateFile: (f) => P("highs/" + f), print() {}, printErr() {} });
  const obj = [], cons = [], bnd = [], bin = [];
  for (let g = 0; g < n; g++) for (let t = 0; t < T; t++) bin.push(`x${g}_${t}`);
  W.forEach(([i, j, w], k) => { for (let t = 0; t < T; t++) { const z = `z${k}_${t}`; obj.push(`${w >= 0 ? "+" : "-"} ${Math.abs(w)} ${z}`); bnd.push(` 0 <= ${z} <= 1`);
    if (w >= 0) { cons.push(` ${z} - x${i}_${t} <= 0`, ` ${z} - x${j}_${t} <= 0`); } else cons.push(` ${z} - x${i}_${t} - x${j}_${t} >= -1`); } });
  for (let g = 0; g < n; g++) cons.push(" " + Array.from({ length: T }, (_, t) => `+ x${g}_${t}`).join(" ") + " = 1");
  for (let t = 0; t < T; t++) cons.push(" " + G.map((_, g) => `+ x${g}_${t}`).join(" ") + ` = ${S}`);
  apart.forEach(([i, j]) => { for (let t = 0; t < T; t++) cons.push(` x${i}_${t} + x${j}_${t} <= 1`); });
  together.forEach(([i, j]) => { for (let t = 0; t < T; t++) cons.push(` x${i}_${t} - x${j}_${t} = 0`); });
  cons.push(" x0_0 = 1"); // symmetry break: first guest at table 0
  const lp = ["Maximize", " obj: " + obj.join(" "), "Subject To", ...cons.map((c, i) => ` c${i}:` + c), "Bounds", ...bnd, "Binary", ...bin.map((b) => " " + b), "End"].join("\n");
  const th = performance.now(); const sol = highs.solve(lp, { output_flag: false, time_limit: Number(arg("--exact-limit", 600)) }); const ms = performance.now() - th;
  const tab = new Array(n).fill(0); for (const c of Object.values(sol.Columns)) { const m = /^x(\d+)_(\d+)$/.exec(c.Name); if (m && c.Primal > 0.5) tab[+m[1]] = +m[2]; }
  exact = { status: sol.Status, ms: +ms.toFixed(0), ...evalTab(tab), tables: tables(tab) };
}
const res = { title: spec.title, guests: n, tables: T, size: S, random, greedy, ga, exact, seed };
if (outPath) fs.writeFileSync(outPath, JSON.stringify(res, null, 1));
console.log(JSON.stringify({ random, greedy: { score: greedy.score, viol: greedy.viol }, ga: { ...ga, improvements: imps.map((i) => [i.gen, i.evBest, i.score, i.viol, i.tables.map((t) => t.length).join("/")]) }, exact: exact && { status: exact.status, ms: exact.ms, score: exact.score, viol: exact.viol } }));
