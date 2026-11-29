---
name: epicac-solver
description: Use when solving a knapsack/budget optimization. Runs EPICAC's real WASM engines in Node.
---

# EPICAC solver (headless)

EPICAC (github.com/CharliePetch/epicac, live at epicac.app) is Charlie's browser spreadsheet solver: Rust GA + GRG engines and HiGHS (LP/MIP), all WASM. The repo ships the compiled WASM in `public/`, so Node can drive the same engines with no browser, cargo or npm install.

## Setup
- This folder lives inside the EPICAC repo, so the runner finds `public/` on its own (override with `--epicac <path>`). Node >= 20 is enough; no `npm install`, cargo or browser needed.
- Runner: `scripts/epicac_solve.mjs`. To use it as an agent skill, copy or symlink this folder into your agent's skills directory.

## Run
`node skills/epicac-solver/scripts/epicac_solve.mjs skills/epicac-solver/scripts/example-thanksgiving.json`

Options: `[--seed 7] [--out result.json] [--epicac <repo root>]`.

Knapsack-mode `problem.json`: `{"title","budget","items":[{"name","cost","score"}],"popSize":40,"maxGens":400}`. It maximizes sum(score*take) subject to sum(cost*take) <= budget, take binary.

Output JSON: `ga.improvements` (each strict improvement of the GA best: generation, score, cost, chosen items, 0/1 vector) and `exact` (HiGHS proven optimum).

## How it works / pitfalls
- GA `gen` events carry only the best objective, not the inputs. The runner replays the same seed with `max_gens=g` to recover x at each improving generation. This relies on the seed being deterministic and on `time_limit_ms` / `stagnation_limit` being set huge so the run is not cut short.
- GA events report `best` in sheet units (positive for Max), not sign-flipped. Feasible means `bestViolation <= 1e-9`.
- `highs.js` is CommonJS-flavoured: load it with `new Function('require','__dirname','__filename', src + ';return Module;')` and pass `createRequire(import.meta.url)`; a bare ESM import fails on `require`.
- The no-modules glue (`solver_engine_nomod.js`) defines a global `wasm_bindgen`; run it with `vm.runInThisContext`, then `await wasm_bindgen({module_or_path: <wasm bytes>})`.
- GA is a heuristic: on the 12-dish Thanksgiving example it stalled at 62.9 for 180 generations, then hit the 63.1 optimum at generation 192 (seed 7). Always report HiGHS as the exact answer and the GA curve as the iteration story.
- For non-knapsack models (raw cells/variables/outputs/problem), build the model JSON the way `public/workers/solver.worker.js` does (`makeEngine`, `solveRust`, `solveLp`) and extend the runner.

## Report UI + brute-force comparison
`example-thanksgiving-32.json` is a 32-dish, $100 version (4.29 billion possible meals). Each dish has a `cat` (Main/Side/Dessert/Drink) used for the report.

```bash
cd skills/epicac-solver/scripts
node epicac_solve.mjs example-thanksgiving-32.json --out result.json   # GA improvements with t_ms + HiGHS exact with ms
gcc -O3 -march=native -o brute brute.c && ./brute > brute.json          # Gray-code brute force over all 2^32 meals, timed
node build_report.mjs example-thanksgiving-32.json result.json brute.json ../report.html
```

`brute.c` has the dish costs and scores baked in (regenerate it for a different menu). `report.html` is self-contained: cost-vs-score scatter, a step-through of every GA improvement, the menu table, and a log-scale timing chart. On the i5-4570 homelab box: GA 109 ms for 600 generations (best 114.6 at 106 ms), HiGHS 73 ms proves 115.4, brute force 7.2 s (115.4, unique).

Pitfall: the GA is not guaranteed optimal. At 32 dishes it ended 0.7% under the exact answer, so always show HiGHS or brute force as ground truth.

## Second example: seating (LLM -> model -> solvers)
`examples/seating/` has `brief.md` (plain-English host notes), `seating.json` (what an LLM extracts from it: guests, scored pairs with reasons, `must_apart`, `must_together`), and the outputs. The LLM only translates text into the model; the engines decide.

```bash
cd skills/epicac-solver/examples/seating
node ../../scripts/seating_solve.mjs seating.json --out result.json   # random + greedy baselines, EPICAC GA, HiGHS exact
python3 ../../scripts/seating_brute.py seating.json brute.json         # C/OpenMP exhaustive check (~15 min on 4 cores for 24 guests)
node ../../scripts/seating_report.mjs seating.json result.json brute.json brief.md report.html
```
Notes: `brute.json` best includes a +10000 bonus per satisfied must-together pair; subtract it. GA decision variable is each guest's table number (0..T-1) with capacity outputs as constraints. On this instance the GA stalls at 182 versus the proven 222 (HiGHS 7.7 s, brute force 96.2 billion seatings in 15.2 min), so always report the exact solver as truth.
