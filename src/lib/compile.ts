// Compiles the sheet + model config into a worker job, with lint diagnostics.

import {
  CellMap,
  CompiledJob,
  ModelConfig,
  RustCellInput,
} from "./types";
import { expandRange, expandRefList, isCellRef, normalizeRef } from "./refs";
import { evaluateSheet } from "./sheet";

export interface Lint {
  level: "error" | "warning";
  message: string;
}

export interface CompileOutcome {
  job?: CompiledJob;
  lints: Lint[];
}

let nextJobId = 1;

export function compileJob(cells: CellMap, config: ModelConfig): CompileOutcome {
  const lints: Lint[] = [];
  const err = (message: string) => lints.push({ level: "error", message });
  const warn = (message: string) => lints.push({ level: "warning", message });

  const sheet = evaluateSheet(cells);
  const norm: CellMap = {};
  for (const [addr, content] of Object.entries(cells)) {
    if (content !== "") norm[normalizeRef(addr)] = content;
  }

  // --- objective ---
  const objective = normalizeRef(config.objectiveCell || "");
  if (!objective || !isCellRef(objective)) {
    err("Set an objective cell (e.g. B10).");
  } else if (!norm[objective]) {
    err(`Objective cell ${objective} is empty.`);
  }

  // --- variables ---
  const variables = expandRefList(config.variableCells || "");
  if (variables.length === 0) {
    err("Set at least one variable cell (e.g. B2:B7).");
  }
  if (variables.length > 1000) {
    err(`${variables.length} variables is beyond the 1000-variable limit.`);
  }
  const varIndex = new Map<string, number>();
  variables.forEach((v, i) => varIndex.set(v, i));
  for (const v of variables) {
    const content = norm[v];
    if (content && content.startsWith("=")) {
      err(`Variable cell ${v} contains a formula — variables must be plain numbers.`);
    }
  }
  if (objective && varIndex.has(objective)) {
    err("The objective cell cannot also be a variable cell.");
  }

  // --- build Rust cell inputs (numbers and formulas; text labels are skipped) ---
  const rustCells: Record<string, RustCellInput> = {};
  for (const [addr, content] of Object.entries(norm)) {
    if (content.startsWith("=")) {
      rustCells[addr] = { f: content };
    } else {
      const n = Number(content);
      if (!isNaN(n) && isFinite(n) && content.trim() !== "") {
        rustCells[addr] = { v: n };
      }
      // text labels: intentionally omitted (referenced labels evaluate as 0)
    }
  }

  // --- outputs: objective + constraint cell refs ---
  const outIndex = new Map<string, number>();
  const outputs: string[] = [];
  const outOf = (addr: string): number => {
    const a = normalizeRef(addr);
    let i = outIndex.get(a);
    if (i === undefined) {
      i = outputs.length;
      outputs.push(a);
      outIndex.set(a, i);
    }
    return i;
  };
  const objectiveOut = objective && isCellRef(objective) ? outOf(objective) : 0;

  // --- constraints ---
  const bounds: [number | null, number | null][] = variables.map(() => [null, null]);
  const intVars = new Set<number>();
  const binVars = new Set<number>();
  const alldiffGroups: number[][] = [];
  const problemConstraints: CompiledJob["problem"]["constraints"] = [];
  const constraintLabels: string[] = [];

  for (const c of config.constraints) {
    const lhsCells = expandRefList(c.lhs || "");
    if (lhsCells.length === 0) {
      err(`Constraint "${c.lhs || "?"} ${c.rel} ${c.rhs}": left side is not a valid cell or range.`);
      continue;
    }

    if (c.rel === "int" || c.rel === "bin" || c.rel === "dif") {
      const idxs: number[] = [];
      for (const cell of lhsCells) {
        const i = varIndex.get(cell);
        if (i === undefined) {
          err(`"${cell} ${c.rel}": integer/binary/alldifferent constraints must apply to variable cells.`);
        } else {
          idxs.push(i);
        }
      }
      if (c.rel === "int") idxs.forEach((i) => intVars.add(i));
      if (c.rel === "bin") idxs.forEach((i) => binVars.add(i));
      if (c.rel === "dif") {
        if (idxs.length >= 2) {
          alldiffGroups.push(idxs);
          idxs.forEach((i) => intVars.add(i));
        } else {
          err(`AllDifferent needs at least 2 variable cells.`);
        }
      }
      continue;
    }

    // relational constraint; rhs is a cell/range or a number
    const rhsRaw = (c.rhs || "").trim();
    const rhsIsNumber = rhsRaw !== "" && !isNaN(Number(rhsRaw));
    let rhsCells: string[] = [];
    if (!rhsIsNumber) {
      rhsCells = expandRefList(rhsRaw);
      if (rhsCells.length === 0) {
        err(`Constraint "${c.lhs} ${c.rel} ${rhsRaw || "?"}": right side must be a number or cell/range.`);
        continue;
      }
      if (rhsCells.length !== 1 && rhsCells.length !== lhsCells.length) {
        err(
          `Constraint "${c.lhs} ${c.rel} ${rhsRaw}": sides have mismatched sizes (${lhsCells.length} vs ${rhsCells.length}).`
        );
        continue;
      }
    }

    lhsCells.forEach((lhsCell, k) => {
      const rel = c.rel as "<=" | ">=" | "=";
      const rhsCell = rhsIsNumber ? null : rhsCells.length === 1 ? rhsCells[0] : rhsCells[k];
      const rhsVal = rhsIsNumber ? Number(rhsRaw) : undefined;
      const label = `${lhsCell} ${rel} ${rhsCell ?? rhsVal}`;

      // Simple bound (variable vs constant): also fold into bounds for
      // sampling and LP tightness.
      const vi = varIndex.get(lhsCell);
      const rhsConstVal = rhsCell === null ? rhsVal! : undefined;
      const rhsFromSheet =
        rhsCell !== null && !norm[rhsCell]?.startsWith("=")
          ? sheet.numbers.get(rhsCell)
          : undefined;
      const boundVal = rhsConstVal !== undefined ? rhsConstVal : rhsFromSheet;
      if (vi !== undefined && boundVal !== undefined) {
        if (rel === "<=") bounds[vi][1] = min2(bounds[vi][1], boundVal, Math.min);
        if (rel === ">=") bounds[vi][0] = min2(bounds[vi][0], boundVal, Math.max);
        if (rel === "=") {
          bounds[vi][0] = boundVal;
          bounds[vi][1] = boundVal;
        }
      }

      problemConstraints.push({
        lhs_out: outOf(lhsCell),
        rel,
        ...(rhsCell !== null ? { rhs_out: outOf(rhsCell) } : { rhs_val: rhsVal }),
        label,
      });
      constraintLabels.push(label);
    });
  }

  // Non-negativity default (Excel's "Make Unconstrained Variables Non-Negative")
  if (config.assumeNonNegative) {
    for (let i = 0; i < variables.length; i++) {
      if (bounds[i][0] === null && !binVars.has(i)) bounds[i][0] = 0;
    }
  }
  // Binary variables are hard-bounded to [0,1] — engines must never receive
  // open bounds for them (HiGHS lets explicit infinite bounds override the
  // Binary section, which made bin models unbounded).
  for (const i of binVars) {
    const [lo, hi] = bounds[i];
    bounds[i] = [Math.max(0, lo ?? 0), Math.min(1, hi ?? 1)];
  }

  // --- engine-specific lint ---
  if (config.engine === "lp" && alldiffGroups.length > 0) {
    err("AllDifferent constraints are not supported by the Simplex LP engine — use Evolutionary.");
  }
  if (config.engine === "grg" && (intVars.size > 0 || binVars.size > 0)) {
    warn(
      "GRG Nonlinear treats integer constraints by rounding the relaxed solution — results may be suboptimal. Consider Evolutionary (or Simplex LP if the model is linear)."
    );
  }
  if (config.engine === "ga") {
    // bin vars are implicitly bounded 0..1 — don't flag them
    const unbounded = variables.filter(
      (_, i) => !binVars.has(i) && (bounds[i][0] === null || bounds[i][1] === null)
    );
    if (unbounded.length > 0) {
      warn(
        `${unbounded.length} variable(s) have no upper/lower bound (e.g. ${unbounded[0]}). The Evolutionary engine samples a heuristic range around current values — add bound constraints for better results.`
      );
    }
  }
  if (objective && isCellRef(objective) && norm[objective] && !norm[objective].startsWith("=")) {
    warn(`Objective cell ${objective} is a constant — it does not depend on any variables.`);
  }
  if (config.direction === "target" && config.engine === "ga") {
    warn("'Value of' target with Evolutionary minimizes |objective − target|.");
  }

  if (lints.some((l) => l.level === "error")) {
    return { lints };
  }

  // --- x0 from current sheet values ---
  const x0 = variables.map((v) => sheet.numbers.get(v) ?? 0);

  const job: CompiledJob = {
    id: nextJobId++,
    engine: config.engine,
    cells: rustCells,
    variables,
    outputs,
    problem: {
      direction: config.direction,
      target_value: config.targetValue,
      objective_out: objectiveOut,
      constraints: problemConstraints,
      bounds,
      int_vars: [...intVars].sort((a, b) => a - b),
      bin_vars: [...binVars].sort((a, b) => a - b),
      alldiff_groups: alldiffGroups,
    },
    constraintLabels,
    x0,
    options: config.options,
  };
  return { job, lints };
}

function min2(
  cur: number | null,
  v: number,
  pick: (a: number, b: number) => number
): number {
  return cur === null ? v : pick(cur, v);
}

/** Stable FNV-1a hash of sheet + config for run reproducibility tracking. */
export function dataHash(cells: CellMap, config: ModelConfig): string {
  const s = JSON.stringify([cells, config]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export { expandRange };
