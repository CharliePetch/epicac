// Shared types for the solver workbench: model definition, engine options,
// telemetry events, and persisted run records.

export type CellMap = Record<string, string>; // "A1" -> raw content: "12", "=SUM(A1:A3)", or a text label

// ---------- Cell formatting ----------
// Fills are semantic slots resolved through CSS variables so they stay
// readable in both light and dark mode — never raw hex.

export type CellFill = "accent" | "gray" | "green" | "amber" | "magenta";
export type NumFormat = "auto" | "int" | "2dp" | "usd" | "pct";

export interface CellFormat {
  bold?: boolean;
  italic?: boolean;
  align?: "left" | "center" | "right";
  fill?: CellFill;
  num?: NumFormat;
  /** Wrap text; the row auto-grows to fit. */
  wrap?: boolean;
}

export type FormatMap = Record<string, CellFormat>; // "A1" -> format
export type ColWidthMap = Record<string, number>; // "A" -> px

export type EngineType = "lp" | "grg" | "ga";

export type Direction = "max" | "min" | "target";

export type Relation = "<=" | ">=" | "=" | "int" | "bin" | "dif";

export interface ConstraintDef {
  id: string;
  /** Cell or range ref, e.g. "D2" or "D2:D8" */
  lhs: string;
  rel: Relation;
  /** Cell ref or numeric literal; empty for int/bin/dif */
  rhs: string;
}

export interface ModelConfig {
  objectiveCell: string;
  direction: Direction;
  targetValue: number;
  /** Cell/range refs, comma-separated entries expanded elsewhere */
  variableCells: string;
  constraints: ConstraintDef[];
  engine: EngineType;
  /** Assume unconstrained variables are >= 0 (Excel's checkbox) */
  assumeNonNegative: boolean;
  options: EngineOptions;
}

export interface EngineOptions {
  // shared
  timeLimitSec: number;
  seed: number;
  feasibilityTol: number;
  // GA
  popSize: number;
  maxGens: number;
  mutationRate: number;
  crossoverRate: number;
  stagnationLimit: number;
  keepTop: number;
  // GRG
  maxIters: number;
  tolerance: number;
  multistart: number;
  // LP/MIP
  mipGap: number;
}

export const defaultOptions: EngineOptions = {
  timeLimitSec: 30,
  seed: 42,
  feasibilityTol: 1e-6,
  popSize: 120,
  maxGens: 500,
  mutationRate: 0.08,
  crossoverRate: 0.9,
  stagnationLimit: 80,
  keepTop: 100,
  maxIters: 400,
  tolerance: 1e-7,
  multistart: 3,
  mipGap: 1e-4,
};

export const defaultModelConfig: ModelConfig = {
  objectiveCell: "",
  direction: "max",
  targetValue: 0,
  variableCells: "",
  constraints: [],
  engine: "lp",
  assumeNonNegative: true,
  options: { ...defaultOptions },
};

// ---------- Guided tours ----------

export interface TourStep {
  title: string;
  body: string;
  /** Cell range to highlight in the grid while this step is shown, e.g. "B4:D4" */
  range?: string;
}

// ---------- Telemetry ----------

export interface GaGenEvent {
  type: "gen";
  gen: number;
  best: number;
  mean: number;
  worst: number;
  diversity: number;
  feasibleFrac: number;
  bestViolation: number;
  stagnation: number;
  elapsedMs: number;
}

export interface GrgIterEvent {
  type: "iter";
  iter: number;
  restart: number;
  mu: number;
  f: number;
  violation: number;
  gradNorm: number;
  step: number;
  evals: number;
  elapsedMs: number;
}

export interface LpLogEvent {
  type: "log";
  line: string;
  elapsedMs: number;
}

export type TelemetryEvent = GaGenEvent | GrgIterEvent | LpLogEvent;

// ---------- Results ----------

export interface PopMember {
  x: number[];
  objective: number;
  violation: number;
}

export interface ConstraintReport {
  label: string;
  lhs: number;
  rhs: number;
  rel: string;
  slack: number;
  binding: boolean;
  /** LP only */
  shadowPrice?: number;
}

export interface VariableReport {
  cell: string;
  value: number;
  /** LP only */
  reducedCost?: number;
  atBound?: boolean;
}

export interface SolveResult {
  status: string; // "optimal" | "solution" | "infeasible" | "unbounded" | "error"
  reason: string; // termination reason
  feasible: boolean;
  objective: number;
  variables: VariableReport[];
  constraints: ConstraintReport[];
  iterations: number;
  elapsedMs: number;
  population?: PopMember[];
  errorMessage?: string;
}

// ---------- Persistence ----------

export interface RunRecord {
  id?: number;
  name: string;
  startedAt: number; // epoch ms
  engine: EngineType;
  model: ModelConfig;
  cells: CellMap;
  variableCells: string[]; // expanded
  dataHash: string;
  events: TelemetryEvent[];
  result: SolveResult;
}

// ---------- Worker protocol ----------

export interface RustCellInput {
  v?: number;
  f?: string;
}

export interface CompiledJob {
  id: number;
  engine: EngineType;
  cells: Record<string, RustCellInput>;
  variables: string[]; // expanded cell refs
  outputs: string[]; // objective + constraint lhs/rhs cells
  problem: {
    direction: Direction;
    target_value: number;
    objective_out: number;
    constraints: {
      lhs_out: number;
      rel: "<=" | ">=" | "=";
      rhs_out?: number;
      rhs_val?: number;
      label?: string;
    }[];
    bounds: [number | null, number | null][];
    int_vars: number[];
    bin_vars: number[];
    alldiff_groups: number[][];
  };
  constraintLabels: string[];
  x0: number[];
  options: EngineOptions;
}

export type WorkerRequest =
  | { type: "solve"; job: CompiledJob }
  | { type: "ping" };

export type WorkerResponse =
  | { type: "ready" }
  | { type: "event"; id: number; event: TelemetryEvent }
  | { type: "result"; id: number; result: SolveResult }
  | { type: "error"; id: number; message: string };
