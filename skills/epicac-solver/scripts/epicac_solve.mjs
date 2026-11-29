// EPICAC headless runner: drives the real EPICAC WASM engines (Rust GA + HiGHS) from Node.
// Usage: node epicac_solve.mjs <problem.json> [--epicac <repo root>] [--seed N] [--out result.json]
// The repo root defaults to three levels up from this file (skills/epicac-solver/scripts -> repo).
// problem.json (knapsack mode): {"title","budget":60,"items":[{"name","cost","score"}]}
//   -> maximize sum(score*take) s.t. sum(cost*take) <= budget, take binary.
// Prints: GA improvement log (each strict improvement: gen, inputs, score, cost) then the exact HiGHS optimum.
import { createRequire } from "node:module"; import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import os from "node:os";
const a = process.argv.slice(2);
const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const file = a.find((x) => !x.startsWith("--") && a[a.indexOf(x) - 1]?.startsWith("--") === false || a.indexOf(x) === 0);
const root = (arg("--epicac", path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../.."))).replace(/^~/, os.homedir());
const seed = Number(arg("--seed", 7)), outPath = arg("--out", null);
const spec = JSON.parse(fs.readFileSync(a[0], "utf8"));
const P = (p) => path.join(root, "public", p);

// ---- load the same WASM the website ships ----
vm.runInThisContext(fs.readFileSync(P("engine/solver_engine_nomod.js"), "utf8") + "\n;globalThis.wasm_bindgen = wasm_bindgen;");
await globalThis.wasm_bindgen({ module_or_path: fs.readFileSync(P("engine/solver_engine_nomod_bg.wasm")) });
const hs = fs.readFileSync(P("highs/highs.js"), "utf8");
const highsFactory = new Function("require", "__dirname", "__filename", hs + "\n;return Module;")(createRequire(import.meta.url), P("highs"), P("highs/highs.js"));
const highs = await highsFactory({ locateFile: (f) => P("highs/" + f), print() {}, printErr() {} });

// ---- build the sheet (same layout as the website's Knapsack template) ----
const items = spec.items, n = items.length, r0 = 4, r1 = r0 + n - 1;
const cells = {};
items.forEach((it, i) => { const r = r0 + i; cells[`B${r}`] = { v: 0 }; cells[`C${r}`] = { v: it.score }; cells[`D${r}`] = { v: it.cost }; });
cells[`D${r1 + 2}`] = { f: `=SUMPRODUCT(B${r0}:B${r1},C${r0}:C${r1})` };
cells[`D${r1 + 3}`] = { f: `=SUMPRODUCT(B${r0}:B${r1},D${r0}:D${r1})` };
cells[`G${r1 + 3}`] = { v: spec.budget };
const variables = items.map((_, i) => `B${r0 + i}`);
const outputs = [`D${r1 + 2}`, `D${r1 + 3}`, `G${r1 + 3}`];
const problem = { direction: "max", objective_out: 0, constraints: [{ lhs_out: 1, rel: "<=", rhs_out: 2 }],
  bounds: variables.map(() => [0, 1]), int_vars: [], bin_vars: variables.map((_, i) => i), alldiff_groups: [] };
const engine = new globalThis.wasm_bindgen.Engine(JSON.stringify({ cells, variables, outputs }));
const show = (x) => items.filter((_, i) => Math.round(x[i]) === 1).map((it) => it.name);
const tot = (x) => { const o = engine.evaluate(new Float64Array(x.map(Math.round))); return { score: +o[0].toFixed(4), cost: +o[1].toFixed(4) }; };

// ---- GA: pass 1 records the best-so-far curve, pass 2 replays to a generation to recover the inputs ----
const gaReq = (maxGens) => JSON.stringify({ engine: "ga", problem, x0: [], ga: { pop_size: spec.popSize ?? 40, max_gens: maxGens,
  time_limit_ms: 600000, seed, stagnation_limit: 100000, report_every: 1, keep_top: 1, mutation_rate: 0.1, crossover_rate: 0.8, tolerance: 0, feasibility_tol: 1e-6 } });
const maxGens = spec.maxGens ?? 60;
const gens = [], t0 = performance.now();
engine.solve(gaReq(maxGens), (ev) => { const e = JSON.parse(ev); if (e.type === "gen") { e.t_ms = performance.now() - t0; gens.push(e); } return true; });
const gaMs = performance.now() - t0;
if (process.env.DEBUG_GEN) console.error(gens.slice(0,12).map((g)=>JSON.stringify(g)).join("\n"));
const log = []; let bestSeen = -Infinity;
for (const g of gens) {
  const feasible = g.bestViolation <= 1e-9, val = g.best; // event reports the objective in sheet units
  if (feasible && val > bestSeen + 1e-9) {
    bestSeen = val;
    const r = JSON.parse(engine.solve(gaReq(maxGens), (ev) => { const e = JSON.parse(ev); return !(e.type === "gen" && e.gen >= g.gen); })); /* same seed + same max_gens => same trajectory; cancel at gen g */
    const t = tot(r.x);
    log.push({ gen: g.gen, t_ms: +g.t_ms.toFixed(1), ...t, meal: show(r.x), x: r.x.map(Math.round) });
  }
}
// ---- exact: HiGHS MIP via the same linear extraction ----
const lp = ["Maximize", " obj: " + items.map((it, i) => `+ ${it.score} v${i}`).join(" "), "Subject To",
  " c0: " + items.map((it, i) => `+ ${it.cost} v${i}`).join(" ") + ` <= ${spec.budget}`, "Bounds",
  ...items.map((_, i) => ` 0 <= v${i} <= 1`), "Binary", " " + items.map((_, i) => `v${i}`).join(" "), "End"].join("\n");
const th = performance.now();
const sol = highs.solve(lp, { output_flag: false });
const xs = items.map((_, i) => Math.round(Object.values(sol.Columns).find((c) => c.Name === `v${i}`)?.Primal ?? 0));
const exact = { status: sol.Status, ms: +(performance.now() - th).toFixed(1), ...tot(xs), meal: show(xs), x: xs };
const res = { title: spec.title, budget: spec.budget, seed, ga: { generations: gens.length, total_ms: +gaMs.toFixed(1), pop_size: spec.popSize ?? 40, improvements: log }, exact };
if (outPath) fs.writeFileSync(outPath, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));
