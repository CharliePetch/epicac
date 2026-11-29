# EPICAC

**E**very **P**roblem **I**s **C**onstraints **A**nd **C**ells.

**Excel Solver, rebuilt for the browser — with the telemetry Excel never gave you.**

The name honors Kurt Vonnegut's first published short story, "EPICAC" (1950) — about a
mainframe that people bring their hardest problems. This one only does optimization.

An optimization workbench that runs entirely client-side: a formula-grid spreadsheet, three
solver engines compiled to WebAssembly, live run telemetry, persistent run history, and
solution-ensemble insights. No backend, no uploads — deployable as a fully static site.

## Engines

| Engine | Implementation | Use for |
|---|---|---|
| **Simplex LP/MIP** | [HiGHS](https://highs.dev) (C++ → WASM) with automatic linear-coefficient extraction and linearity verification | Linear models — exact optimum, shadow prices, reduced costs, int/bin via branch & bound |
| **GRG Nonlinear** | Custom Rust: augmented Lagrangian + spectral projected gradient (Barzilai–Borwein), central-difference gradients, multistart | Smooth nonlinear models |
| **Evolutionary** | Custom Rust: real-coded GA, tournament selection, BLX crossover, feasibility-lexicographic ranking (Deb's rules) | Non-smooth/IF-laden models, AllDifferent; produces a solution population for ensemble insights |

The nonlinear engines never round-trip to JavaScript: an Excel-formula parser + bytecode
compiler in the Rust crate (`engine/`) turns the sheet's formula graph into a topologically
sorted slot program evaluated inside WASM — ~100k full-sheet evaluations/second.

## Features

- Spreadsheet grid (HyperFormula) with formula editing, range selection, TSV copy/paste from
  Excel/Google Sheets, undo/redo (⌘Z / ⌘⇧Z / Ctrl+Y)
- .xlsx/.csv import with formulas (SheetJS), .xlsx export, .solver.json model files
- Excel-Solver-parity model config: objective (max/min/value-of), variable cells, constraint
  relations `<= >= = int bin alldiff`, engine options, non-negativity toggle, model lint
- Live telemetry: convergence, population diversity/feasibility, gradient norms, HiGHS logs
- Constraint report (binding status, slack, shadow prices) and variable report (reduced costs)
- Insights: inclusion frequency, value distributions, stability scores across the top of the
  final population — "how much should you trust this answer?"
- Run history in IndexedDB with convergence overlays and config comparison; JSON/CSV export
- Template gallery (product mix, knapsack, sprint prioritization, portfolio, staffing, diet, multimodal demo) + FAQ

## Development

```bash
npm install
npm run dev            # Next.js dev server on :3000

# Rust engine (requires rustup target wasm32-unknown-unknown + wasm-pack)
cd engine
cargo test             # native tests for parser/evaluator/GA/GRG
wasm-pack build --target no-modules --release --out-dir pkg-nomod
cp pkg-nomod/solver_engine.js      ../public/engine/solver_engine_nomod.js
cp pkg-nomod/solver_engine_bg.wasm ../public/engine/solver_engine_nomod_bg.wasm
```

The solver worker (`public/workers/solver.worker.js`) is a classic worker that loads both the
Rust engine (no-modules WASM glue) and HiGHS via `importScripts`. HiGHS artifacts are copied
from `node_modules/highs/build/` into `public/highs/`.

## Headless solving (agent skill)

`skills/epicac-solver/` runs the same WASM engines from Node, with no browser. It solves a
knapsack/budget problem with the Evolutionary engine (logging every improvement: generation,
inputs, score, cost) and proves the optimum with HiGHS:

```bash
node skills/epicac-solver/scripts/epicac_solve.mjs skills/epicac-solver/scripts/example-thanksgiving.json
```

It also builds an HTML report (scatter, GA progression, brute-force timing comparison) and includes a C brute-force checker; see `SKILL.md`. The folder has a `SKILL.md`, so an AI agent can use it as a skill.

## Deploying to Vercel

`next build` produces a fully static site — no serverless functions, nothing to configure:

```bash
npx vercel
```

## License notes

HiGHS (MIT), highs-js (MIT), SheetJS (Apache-2.0), Recharts (MIT), Dexie (Apache-2.0),
Zustand (MIT), Next.js/React (MIT), HyperFormula (GPLv3 — this project uses the GPL license
key, so keep derived deployments open source).
