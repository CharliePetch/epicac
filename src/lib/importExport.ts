// XLSX/CSV import and export via SheetJS, plus .solver.json model files.

import * as XLSX from "xlsx";
import { CellMap, ColWidthMap, FormatMap, ModelConfig } from "./types";
import { colName } from "./refs";
import { SHEET_COLS, SHEET_ROWS } from "./sheet";

export interface ImportResult {
  cells: CellMap;
  sheetName: string;
  config?: Partial<ModelConfig>;
  formats?: FormatMap;
  colWidths?: ColWidthMap;
}

const MAX_ROWS = SHEET_ROWS;
const MAX_COLS = SHEET_COLS;

export async function importSpreadsheet(file: File): Promise<ImportResult> {
  if (file.name.endsWith(".json")) {
    const text = await file.text();
    const parsed = JSON.parse(text) as {
      cells: CellMap;
      config?: Partial<ModelConfig>;
      formats?: FormatMap;
      colWidths?: ColWidthMap;
    };
    if (!parsed.cells || typeof parsed.cells !== "object") {
      throw new Error("Not a valid solver file (missing 'cells').");
    }
    return {
      cells: parsed.cells,
      sheetName: file.name,
      config: parsed.config,
      formats: parsed.formats,
      colWidths: parsed.colWidths,
    };
  }

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellFormula: true });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error("The file has no sheets.");

  const cells: CellMap = {};
  const range = XLSX.utils.decode_range(ws["!ref"] ?? "A1:A1");
  let clipped = false;
  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      if (r >= MAX_ROWS || c >= MAX_COLS) {
        clipped = true;
        continue;
      }
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr] as XLSX.CellObject | undefined;
      if (!cell) continue;
      const a1 = `${colName(c + 1)}${r + 1}`;
      if (cell.f) {
        cells[a1] = `=${cell.f}`;
      } else if (cell.v !== undefined && cell.v !== null) {
        cells[a1] = String(cell.v);
      }
    }
  }
  if (clipped) {
    console.warn(`Import clipped to ${MAX_COLS} cols × ${MAX_ROWS} rows.`);
  }
  return { cells, sheetName };
}

export function exportSheetXlsx(cells: CellMap, filename = "solver-model.xlsx") {
  const ws: XLSX.WorkSheet = {};
  let maxR = 0;
  let maxC = 0;
  for (const [addr, content] of Object.entries(cells)) {
    const dec = XLSX.utils.decode_cell(addr);
    maxR = Math.max(maxR, dec.r);
    maxC = Math.max(maxC, dec.c);
    if (content.startsWith("=")) {
      ws[addr] = { t: "n", f: content.slice(1) };
    } else {
      const n = Number(content);
      if (!isNaN(n) && content.trim() !== "") ws[addr] = { t: "n", v: n };
      else ws[addr] = { t: "s", v: content };
    }
  }
  ws["!ref"] = `A1:${XLSX.utils.encode_cell({ r: maxR, c: maxC })}`;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Model");
  XLSX.writeFile(wb, filename);
}

export function exportSolverJson(
  cells: CellMap,
  config: ModelConfig,
  extras?: { formats?: FormatMap; colWidths?: ColWidthMap },
  filename = "model.solver.json"
) {
  const blob = new Blob(
    [
      JSON.stringify(
        { version: 2, cells, config, formats: extras?.formats, colWidths: extras?.colWidths },
        null,
        2
      ),
    ],
    { type: "application/json" }
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
