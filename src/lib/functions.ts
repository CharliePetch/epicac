// The Excel-function subset the solver engines evaluate. Single source of
// truth for the workbench popover and the FAQ.

export interface FnDoc {
  name: string;
  sig: string;
  desc: string;
}

export const SOLVER_FUNCTIONS: FnDoc[] = [
  { name: "SUM", sig: "SUM(A1:A9, …)", desc: "Add numbers/ranges" },
  { name: "SUMPRODUCT", sig: "SUMPRODUCT(A1:A9, B1:B9)", desc: "Pairwise multiply then sum — the Solver workhorse" },
  { name: "SUMSQ", sig: "SUMSQ(A1:A9)", desc: "Sum of squares" },
  { name: "AVERAGE", sig: "AVERAGE(A1:A9)", desc: "Arithmetic mean" },
  { name: "COUNT", sig: "COUNT(A1:A9)", desc: "Count of values" },
  { name: "MIN", sig: "MIN(A1:A9, 0)", desc: "Smallest value" },
  { name: "MAX", sig: "MAX(A1:A9, 0)", desc: "Largest value" },
  { name: "ABS", sig: "ABS(A1)", desc: "Absolute value" },
  { name: "SQRT", sig: "SQRT(A1)", desc: "Square root" },
  { name: "POWER", sig: "POWER(A1, 3)", desc: "A1³ (same as A1^3)" },
  { name: "EXP", sig: "EXP(A1)", desc: "e^A1" },
  { name: "LN", sig: "LN(A1)", desc: "Natural log" },
  { name: "LOG", sig: "LOG(A1, base)", desc: "Log, base 10 default" },
  { name: "LOG10", sig: "LOG10(A1)", desc: "Log base 10" },
  { name: "IF", sig: "IF(A1>5, 10, 0)", desc: "Conditional (makes models non-smooth — use Evolutionary)" },
  { name: "AND", sig: "AND(A1>0, B1<5)", desc: "Logical and" },
  { name: "OR", sig: "OR(A1>0, B1<5)", desc: "Logical or" },
  { name: "NOT", sig: "NOT(A1>0)", desc: "Logical not" },
  { name: "ROUND", sig: "ROUND(A1, 2)", desc: "Round to digits" },
  { name: "ROUNDUP", sig: "ROUNDUP(A1, 0)", desc: "Round away from zero" },
  { name: "ROUNDDOWN", sig: "ROUNDDOWN(A1, 0)", desc: "Round toward zero" },
  { name: "MOD", sig: "MOD(A1, 3)", desc: "Remainder" },
  { name: "PI", sig: "PI()", desc: "π" },
  { name: "SIN", sig: "SIN(A1)", desc: "Sine (radians)" },
  { name: "COS", sig: "COS(A1)", desc: "Cosine (radians)" },
  { name: "TAN", sig: "TAN(A1)", desc: "Tangent (radians)" },
  { name: "ATAN", sig: "ATAN(A1)", desc: "Arctangent" },
];

export const OPERATOR_DOC =
  "+ − * / ^ % and comparisons (=, <>, <, <=, >, >=) — Excel semantics, including -2^2 = 4";
