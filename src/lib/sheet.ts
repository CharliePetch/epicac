// HyperFormula wrapper: evaluates the raw cell map so the grid can show
// computed values and the compiler can read numeric cell values.

import { HyperFormula } from "hyperformula";
import { CellMap } from "./types";
import { parseRef, colName } from "./refs";

export const SHEET_ROWS = 250;
export const SHEET_COLS = 26;

export interface EvaluatedSheet {
  /** display string per cell addr (empty cells absent) */
  values: Map<string, string>;
  /** numeric value per addr where the cell evaluates to a number */
  numbers: Map<string, number>;
  errors: Map<string, string>;
}

let cache: { cells: CellMap; result: EvaluatedSheet } | null = null;

export function evaluateSheet(cells: CellMap): EvaluatedSheet {
  if (cache && cache.cells === cells) return cache.result;

  let maxRow = 1;
  let maxCol = 1;
  for (const addr of Object.keys(cells)) {
    const c = parseRef(addr);
    if (!c) continue;
    maxRow = Math.max(maxRow, c.row);
    maxCol = Math.max(maxCol, c.col);
  }
  const grid: (string | null)[][] = Array.from({ length: maxRow }, () =>
    Array.from({ length: maxCol }, () => null)
  );
  for (const [addr, content] of Object.entries(cells)) {
    const c = parseRef(addr);
    if (!c) continue;
    grid[c.row - 1][c.col - 1] = content;
  }

  const values = new Map<string, string>();
  const numbers = new Map<string, number>();
  const errors = new Map<string, string>();
  try {
    const hf = HyperFormula.buildFromArray(grid, {
      licenseKey: "gpl-v3",
      useColumnIndex: false,
      smartRounding: true,
    });
    for (let r = 0; r < maxRow; r++) {
      for (let cIdx = 0; cIdx < maxCol; cIdx++) {
        if (grid[r][cIdx] === null || grid[r][cIdx] === "") continue;
        const addr = `${colName(cIdx + 1)}${r + 1}`;
        const v = hf.getCellValue({ sheet: 0, col: cIdx, row: r });
        if (v === null || v === undefined) continue;
        if (typeof v === "number") {
          numbers.set(addr, v);
          values.set(addr, formatNumber(v));
        } else if (typeof v === "boolean") {
          numbers.set(addr, v ? 1 : 0);
          values.set(addr, v ? "TRUE" : "FALSE");
        } else if (typeof v === "object" && v !== null && "value" in v) {
          // DetailedCellError
          const err = v as { value: string };
          errors.set(addr, String(err.value));
          values.set(addr, String(err.value));
        } else {
          values.set(addr, String(v));
        }
      }
    }
    hf.destroy();
  } catch {
    // fall back to raw contents on engine failure
    for (const [addr, content] of Object.entries(cells)) {
      values.set(addr, content);
      const n = parseFloat(content);
      if (!isNaN(n) && isFinite(n) && String(n) === content.trim()) numbers.set(addr, n);
    }
  }

  const result = { values, numbers, errors };
  cache = { cells, result };
  return result;
}

import type { NumFormat } from "./types";

/** Apply a cell's number format to a numeric value for display. */
export function formatWithNum(v: number, num: NumFormat | undefined): string {
  switch (num) {
    case "int":
      return Math.round(v).toLocaleString("en-US");
    case "2dp":
      return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case "usd":
      return v.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    case "pct":
      return (
        (v * 100).toLocaleString("en-US", { maximumFractionDigits: 1 }) + "%"
      );
    default:
      return formatNumber(v);
  }
}

export function formatNumber(v: number): string {
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
  if (Math.abs(v) >= 1e9 || (Math.abs(v) < 1e-4 && v !== 0)) return v.toExponential(4);
  const s = v.toFixed(6);
  return s.replace(/\.?0+$/, "");
}
