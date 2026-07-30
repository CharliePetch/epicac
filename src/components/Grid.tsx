"use client";

// Spreadsheet grid: renders the cell map through HyperFormula, supports
// click/drag selection, keyboard navigation, in-place editing, and TSV
// copy/paste. Model roles (objective / variables / constraints) are tinted.
//
// Rows are memoized: selection/editing state is passed to each row as
// primitives, so moving the selection re-renders only the affected rows —
// which is what makes a 250×26 grid navigable without virtualization.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useApp } from "@/lib/store";
import {
  EvaluatedSheet,
  SHEET_COLS,
  SHEET_ROWS,
  evaluateSheet,
  formatWithNum,
} from "@/lib/sheet";
import { colName, expandRefList, normalizeRef, parseRef, refToA1 } from "@/lib/refs";
import { OPERATOR_DOC, SOLVER_FUNCTIONS } from "@/lib/functions";
import { CellFill, CellMap, FormatMap, NumFormat } from "@/lib/types";

const ROWS = SHEET_ROWS;
const COLS = SHEET_COLS;
const CELL_W = 88;
const CELL_H = 26;

interface Sel {
  a: { col: number; row: number };
  b: { col: number; row: number };
}

function selToString(s: Sel): string {
  const a = refToA1(s.a);
  const b = refToA1(s.b);
  return a === b ? a : `${a}:${b}`;
}

interface Roles {
  vars: Set<string>;
  objective: string;
  cons: Set<string>;
}

interface RowApi {
  onCellMouseDown: (col: number, row: number, shiftKey: boolean) => void;
  onCellMouseEnter: (col: number, row: number) => void;
  onCellDoubleClick: (addr: string) => void;
  onEditChange: (addr: string, value: string) => void;
  onEditKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onEditBlur: (addr: string) => void;
  editRef: React.RefObject<HTMLInputElement | null>;
}

export default function Grid() {
  const cells = useApp((s) => s.cells);
  const setCell = useApp((s) => s.setCell);
  const setCells = useApp((s) => s.setCells);
  const config = useApp((s) => s.config);
  const setSelection = useApp((s) => s.setSelection);
  const undo = useApp((s) => s.undo);
  const redo = useApp((s) => s.redo);
  const formats = useApp((s) => s.formats);
  const colWidths = useApp((s) => s.colWidths);
  const setColWidth = useApp((s) => s.setColWidth);

  const [sel, setSel] = useState<Sel>({ a: { col: 1, row: 1 }, b: { col: 1, row: 1 } });
  const [editing, setEditing] = useState<{ addr: string; value: string } | null>(null);
  const dragging = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLInputElement>(null);
  // Mirrors for event handlers that fire during render/unmount (blur) or from
  // stable callbacks — committing from stale closures wiped formulas.
  const editingRef = useRef<typeof editing>(null);
  editingRef.current = editing;
  const selRef = useRef(sel);
  selRef.current = sel;

  const sheet = useMemo(() => evaluateSheet(cells), [cells]);

  const roles: Roles = useMemo(() => {
    const vars = new Set(expandRefList(config.variableCells || ""));
    const objective = config.objectiveCell ? normalizeRef(config.objectiveCell) : "";
    const cons = new Set<string>();
    for (const c of config.constraints) {
      for (const ref of expandRefList(c.lhs || "")) cons.add(ref);
      if (c.rhs && isNaN(Number(c.rhs))) {
        for (const ref of expandRefList(c.rhs)) cons.add(ref);
      }
    }
    return { vars, objective, cons };
  }, [config.variableCells, config.objectiveCell, config.constraints]);

  const active = refToA1(sel.a);

  const pushSelection = useCallback(
    (s: Sel) => {
      setSel(s);
      setSelection(selToString(s));
    },
    [setSelection]
  );

  const commitEdit = useCallback(
    (move: "down" | "right" | "none") => {
      const cur = editingRef.current;
      if (cur) {
        setCell(cur.addr, cur.value.trim());
        setEditing(null);
        editingRef.current = null;
      }
      if (move !== "none") {
        const n = { ...selRef.current.a };
        if (move === "down") n.row = Math.min(ROWS, n.row + 1);
        if (move === "right") n.col = Math.min(COLS, n.col + 1);
        const ns = { a: n, b: { ...n } };
        setSel(ns);
        setSelection(selToString(ns));
      }
      containerRef.current?.focus();
    },
    [setCell, setSelection]
  );

  const startEdit = useCallback((addr: string, initial?: string) => {
    const raw = useApp.getState().cells[addr] ?? "";
    setEditing({ addr, value: initial !== undefined ? initial : raw });
  }, []);

  // External selection requests (tour highlighting): apply and scroll to view.
  const requestedSelection = useApp((s) => s.requestedSelection);
  const consumeRequestedSelection = useApp((s) => s.consumeRequestedSelection);
  useEffect(() => {
    if (!requestedSelection) return;
    const first = requestedSelection.split(",")[0].trim();
    const [aRef, bRef] = first.split(":");
    const a = parseRef(aRef);
    const b = parseRef(bRef ?? aRef);
    if (a && b) {
      const ns = { a, b };
      setSel(ns);
      setSelection(selToString(ns));
      // Scroll the anchor row into view.
      const el = containerRef.current;
      if (el) {
        const targetY = 24 + (Math.min(a.row, b.row) - 1) * CELL_H;
        if (targetY < el.scrollTop || targetY > el.scrollTop + el.clientHeight - 60) {
          el.scrollTop = Math.max(0, targetY - el.clientHeight / 3);
        }
      }
    }
    consumeRequestedSelection();
  }, [requestedSelection, consumeRequestedSelection, setSelection]);

  const editingAddr = editing?.addr;
  useEffect(() => {
    // Focus once per edit session, cursor at the end — so double-clicking a
    // formula lets you edit it surgically instead of replacing it.
    if (editingAddr && editRef.current) {
      const el = editRef.current;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [editingAddr]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (editingRef.current) return;
      const meta = e.metaKey || e.ctrlKey;
      if (meta && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (meta && e.key === "y") {
        e.preventDefault();
        redo();
        return;
      }
      const move = (dc: number, dr: number, extend: boolean) => {
        e.preventDefault();
        const s = selRef.current;
        const target = extend ? { ...s.b } : { ...s.a };
        target.col = Math.max(1, Math.min(COLS, target.col + dc));
        target.row = Math.max(1, Math.min(ROWS, target.row + dr));
        const ns = extend ? { a: s.a, b: target } : { a: target, b: { ...target } };
        setSel(ns);
        setSelection(selToString(ns));
      };
      const activeAddr = refToA1(selRef.current.a);
      switch (e.key) {
        case "ArrowUp":
          return move(0, -1, e.shiftKey);
        case "ArrowDown":
          return move(0, 1, e.shiftKey);
        case "ArrowLeft":
          return move(-1, 0, e.shiftKey);
        case "ArrowRight":
          return move(1, 0, e.shiftKey);
        case "Enter":
          e.preventDefault();
          return startEdit(activeAddr);
        case "F2":
          e.preventDefault();
          return startEdit(activeAddr);
        case "Delete":
        case "Backspace": {
          e.preventDefault();
          const updates: Record<string, string> = {};
          forEachInSel(selRef.current, (addr) => {
            updates[addr] = "";
          });
          setCells(updates);
          return;
        }
        case "c":
          if (meta) {
            e.preventDefault();
            const tsv = selectionToTsv(selRef.current, useApp.getState().cells);
            void navigator.clipboard.writeText(tsv);
          }
          return;
        default:
          if (!meta && e.key.length === 1) {
            e.preventDefault();
            startEdit(activeAddr, e.key);
          }
      }
    },
    [setCells, setSelection, startEdit, undo, redo]
  );

  const onPaste = useCallback(
    (e: React.ClipboardEvent) => {
      if (editingRef.current) return;
      const text = e.clipboardData.getData("text/plain");
      if (!text) return;
      e.preventDefault();
      const rows = text.replace(/\r/g, "").split("\n");
      if (rows[rows.length - 1] === "") rows.pop();
      const updates: Record<string, string> = {};
      const anchor = selRef.current.a;
      rows.forEach((line, dr) => {
        line.split("\t").forEach((val, dc) => {
          const col = anchor.col + dc;
          const row = anchor.row + dr;
          if (col <= COLS && row <= ROWS) {
            updates[`${colName(col)}${row}`] = val.trim();
          }
        });
      });
      setCells(updates);
    },
    [setCells]
  );

  // Stable-per-edit handler bundle passed to memoized rows.
  const api: RowApi = useMemo(
    () => ({
      onCellMouseDown: (col, row, shiftKey) => {
        const addr = `${colName(col)}${row}`;
        if (editingRef.current && editingRef.current.addr !== addr) {
          commitEdit("none");
        }
        dragging.current = true;
        const p = { col, row };
        if (shiftKey) pushSelection({ a: selRef.current.a, b: p });
        else pushSelection({ a: p, b: p });
        containerRef.current?.focus();
      },
      onCellMouseEnter: (col, row) => {
        if (dragging.current) {
          pushSelection({ a: selRef.current.a, b: { col, row } });
        }
      },
      onCellDoubleClick: (addr) => startEdit(addr),
      onEditChange: (addr, value) => setEditing({ addr, value }),
      onEditKeyDown: (e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          commitEdit("down");
        } else if (e.key === "Tab") {
          e.preventDefault();
          commitEdit("right");
        } else if (e.key === "Escape") {
          setEditing(null);
          editingRef.current = null;
          containerRef.current?.focus();
        }
      },
      onEditBlur: (addr) => {
        // Defer: blur also fires when React swaps the input out mid-render;
        // committing synchronously there corrupted edits. Only commit if this
        // edit session is still live.
        setTimeout(() => {
          if (editingRef.current?.addr === addr) commitEdit("none");
        }, 0);
      },
      editRef,
    }),
    [commitEdit, pushSelection, startEdit]
  );

  const lo = {
    col: Math.min(sel.a.col, sel.b.col),
    row: Math.min(sel.a.row, sel.b.row),
  };
  const hi = {
    col: Math.max(sel.a.col, sel.b.col),
    row: Math.max(sel.a.row, sel.b.row),
  };
  const editingCoord = editing ? parseRef(editing.addr) : null;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* formula bar */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-hair bg-surface shrink-0">
        <span className="font-mono text-xs text-muted w-16 shrink-0">
          {selToString(sel)}
        </span>
        <span className="text-muted text-xs">fx</span>
        <input
          className="flex-1 bg-transparent font-mono text-sm outline-none text-ink placeholder:text-muted"
          placeholder="Cell content — a number, a label, or =FORMULA(...)"
          value={editing && editing.addr === active ? editing.value : cells[active] ?? ""}
          onFocus={() => {
            if (!editingRef.current) startEdit(active);
          }}
          onChange={(e) => setEditing({ addr: active, value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitEdit("down");
            } else if (e.key === "Escape") {
              setEditing(null);
              containerRef.current?.focus();
            }
          }}
        />
        <FunctionsPopover />
      </div>

      {/* format bar */}
      <FormatBar />

      {/* grid */}
      <div
        ref={containerRef}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        className="flex-1 overflow-auto outline-none bg-page min-h-0"
        onMouseUp={() => (dragging.current = false)}
      >
        <table className="border-collapse select-none" style={{ tableLayout: "fixed" }}>
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-30 bg-surface border-b border-r border-hair w-10 min-w-10 h-[24px]" />
              {Array.from({ length: COLS }, (_, c) => {
                const letter = colName(c + 1);
                const w = colWidths[letter] ?? CELL_W;
                // A drag on any column boundary must work from both sides of
                // the line. Sticky siblings paint over each other, so each th
                // owns a right-edge handle for itself plus a left-edge handle
                // that resizes the PREVIOUS column.
                const startDrag = (col: string) => (e: React.MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const startX = e.clientX;
                  const startW = colWidths[col] ?? CELL_W;
                  document.body.style.cursor = "col-resize";
                  const onMove = (ev: MouseEvent) => {
                    setColWidth(col, startW + (ev.clientX - startX));
                  };
                  const onUp = () => {
                    document.body.style.cursor = "";
                    window.removeEventListener("mousemove", onMove);
                    window.removeEventListener("mouseup", onUp);
                  };
                  window.addEventListener("mousemove", onMove);
                  window.addEventListener("mouseup", onUp);
                };
                const handleCls =
                  "absolute top-0 h-full w-[7px] cursor-col-resize z-30 hover:bg-[var(--accent)]/40";
                return (
                  <th
                    key={c}
                    className={`sticky top-0 z-20 bg-surface border-b border-r border-hair text-[11px] font-medium h-[24px] relative ${
                      c + 1 >= lo.col && c + 1 <= hi.col ? "text-ink" : "text-muted"
                    }`}
                    style={{ width: w, minWidth: w }}
                  >
                    {letter}
                    {c > 0 && (
                      <span
                        className={`${handleCls} left-0`}
                        onMouseDown={startDrag(colName(c))}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setColWidth(colName(c), CELL_W);
                        }}
                        title={`Resize column ${colName(c)} · double-click to reset`}
                      />
                    )}
                    <span
                      className={`${handleCls} right-0`}
                      onMouseDown={startDrag(letter)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setColWidth(letter, CELL_W);
                      }}
                      title={`Resize column ${letter} · double-click to reset`}
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: ROWS }, (_, i) => {
              const r = i + 1;
              const inSelRows = r >= lo.row && r <= hi.row;
              const isEditRow = editingCoord?.row === r;
              return (
                <GridRow
                  key={r}
                  r={r}
                  cells={cells}
                  sheet={sheet}
                  roles={roles}
                  formats={formats}
                  loC={inSelRows ? lo.col : -1}
                  hiC={inSelRows ? hi.col : -1}
                  activeCol={sel.a.row === r ? sel.a.col : -1}
                  editingCol={isEditRow ? editingCoord!.col : -1}
                  editingValue={isEditRow && editing ? editing.value : ""}
                  api={api}
                />
              );
            })}
          </tbody>
        </table>
      </div>

      {/* role legend */}
      <div className="flex items-center gap-4 px-3 py-1 border-t border-hair bg-surface text-[11px] text-muted shrink-0">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: "var(--role-obj-line)" }} />
          objective
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: "var(--accent)" }} />
          variables
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: "var(--series-3)" }} />
          constraints
        </span>
        <span className="ml-auto">
          paste from Excel/Sheets works · double-click or Enter to edit in place · ⌘Z undo
        </span>
      </div>
    </div>
  );
}

const GridRow = React.memo(function GridRow({
  r,
  cells,
  sheet,
  roles,
  loC,
  hiC,
  activeCol,
  editingCol,
  editingValue,
  api,
  formats,
}: {
  r: number;
  cells: CellMap;
  sheet: EvaluatedSheet;
  roles: Roles;
  formats: FormatMap;
  /** selection column bounds for this row, or -1 if the row isn't selected */
  loC: number;
  hiC: number;
  /** active-cell column in this row, or -1 */
  activeCol: number;
  /** column being edited in this row, or -1 */
  editingCol: number;
  editingValue: string;
  api: RowApi;
}) {
  const rowSelected = loC >= 0;
  return (
    <tr>
      <td
        className={`sticky left-0 z-10 bg-surface border-b border-r border-hair text-[11px] text-center font-medium ${
          rowSelected ? "text-ink" : "text-muted"
        }`}
        style={{ height: CELL_H }}
      >
        {r}
      </td>
      {Array.from({ length: COLS }, (_, c) => {
        const col = c + 1;
        const addr = `${colName(col)}${r}`;
        const raw = cells[addr];
        const f = formats[addr];
        const isNum = sheet.numbers.has(addr);
        const display =
          isNum && f?.num
            ? formatWithNum(sheet.numbers.get(addr)!, f.num)
            : (sheet.values.get(addr) ?? raw ?? "");
        const isErr = sheet.errors.has(addr);
        const inSel = rowSelected && col >= loC && col <= hiC;
        const isActive = col === activeCol;
        const isVar = roles.vars.has(addr);
        const isObj = roles.objective === addr;
        const isCon = roles.cons.has(addr);
        const isEditing = col === editingCol;

        // Layering: user fill < model-role tint < selection tint.
        let bg = f?.fill ? `var(--fill-${f.fill})` : "";
        if (isVar) bg = "var(--role-var-bg)";
        if (isObj) bg = "var(--role-obj-bg)";
        else if (isCon && !isVar) bg = "var(--role-con-bg)";
        if (inSel && !isActive) bg = "var(--sel-bg)";

        return (
          <td
            key={addr}
            className={`border-b border-r border-hair font-mono text-[12.5px] px-1.5 ${
              f?.wrap
                ? "whitespace-normal break-words leading-snug py-[3px] align-top"
                : "whitespace-nowrap overflow-hidden text-ellipsis"
            } ${isErr ? "text-crit" : isNum ? "text-right text-ink" : "text-left text-ink-2"}`}
            style={{
              // On table cells `height` acts as a minimum — wrapped content
              // grows the whole row automatically.
              height: CELL_H,
              background: bg || undefined,
              fontWeight: f?.bold ? 650 : undefined,
              fontStyle: f?.italic ? "italic" : undefined,
              textAlign: f?.align,
              boxShadow: isActive
                ? "inset 0 0 0 2px var(--accent)"
                : isObj
                  ? "inset 0 0 0 1px var(--role-obj-line)"
                  : undefined,
              cursor: "cell",
              padding: isEditing ? 0 : undefined,
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              api.onCellMouseDown(col, r, e.shiftKey);
            }}
            onMouseEnter={() => api.onCellMouseEnter(col, r)}
            onDoubleClick={() => api.onCellDoubleClick(addr)}
            title={raw?.startsWith("=") ? raw : undefined}
          >
            {isEditing ? (
              <input
                ref={api.editRef}
                className="w-full h-full bg-surface-2 px-1.5 font-mono text-[12.5px] outline-none border-0"
                style={{ boxShadow: "inset 0 0 0 2px var(--accent)" }}
                value={editingValue}
                onChange={(e) => api.onEditChange(addr, e.target.value)}
                onKeyDown={api.onEditKeyDown}
                onBlur={() => api.onEditBlur(addr)}
              />
            ) : (
              display
            )}
          </td>
        );
      })}
    </tr>
  );
});

const FILLS: { id: CellFill; label: string }[] = [
  { id: "accent", label: "Teal" },
  { id: "gray", label: "Gray" },
  { id: "green", label: "Green" },
  { id: "amber", label: "Amber" },
  { id: "magenta", label: "Magenta" },
];

const NUM_FORMATS: { id: NumFormat; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "int", label: "1,234" },
  { id: "2dp", label: "1,234.00" },
  { id: "usd", label: "$1,234.00" },
  { id: "pct", label: "12.3%" },
];

function FormatBar() {
  const selection = useApp((s) => s.selection);
  const formats = useApp((s) => s.formats);
  const applyFormat = useApp((s) => s.applyFormat);
  const clearFormats = useApp((s) => s.clearFormats);

  const addrs = useMemo(() => expandRefList(selection ?? ""), [selection]);
  const anchor = addrs[0];
  const af = anchor ? formats[anchor] : undefined;
  const disabled = addrs.length === 0;

  const btn = (activeState: boolean) =>
    `h-6 min-w-6 px-1.5 rounded border text-[12px] leading-none transition-colors disabled:opacity-35 ${
      activeState
        ? "border-[var(--accent)] text-accent bg-[var(--accent-soft)]"
        : "border-hair text-ink-2 hover:text-ink hover:border-baseline"
    }`;

  return (
    <div className="flex items-center gap-1.5 px-3 py-1 border-b border-hair bg-surface shrink-0 text-xs">
      <button
        type="button"
        disabled={disabled}
        onClick={() => applyFormat(addrs, { bold: !af?.bold })}
        className={btn(!!af?.bold)}
        title="Bold"
      >
        <span className="font-bold">B</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => applyFormat(addrs, { italic: !af?.italic })}
        className={btn(!!af?.italic)}
        title="Italic"
      >
        <span className="italic font-serif">I</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => applyFormat(addrs, { wrap: !af?.wrap })}
        className={btn(!!af?.wrap)}
        title="Wrap text (row grows to fit)"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 6h16" />
          <path d="M4 12h12a3 3 0 0 1 0 6h-7" />
          <polyline points="12 15 9 18 12 21" />
        </svg>
      </button>

      <span className="w-px h-4 bg-[var(--grid-hair)] mx-0.5" />

      {(["left", "center", "right"] as const).map((a) => (
        <button
          key={a}
          type="button"
          disabled={disabled}
          onClick={() => applyFormat(addrs, { align: af?.align === a ? undefined : a })}
          className={btn(af?.align === a)}
          title={`Align ${a}`}
        >
          {/* inline stroke icons per design system */}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            {a === "left" && <path d="M4 6h16M4 12h10M4 18h14" />}
            {a === "center" && <path d="M4 6h16M7 12h10M5 18h14" />}
            {a === "right" && <path d="M4 6h16M10 12h10M6 18h14" />}
          </svg>
        </button>
      ))}

      <span className="w-px h-4 bg-[var(--grid-hair)] mx-0.5" />

      <span className="text-muted text-[11px]">fill</span>
      {FILLS.map((fl) => (
        <button
          key={fl.id}
          type="button"
          disabled={disabled}
          onClick={() => applyFormat(addrs, { fill: af?.fill === fl.id ? undefined : fl.id })}
          className={`size-5 rounded border transition-colors disabled:opacity-35 ${
            af?.fill === fl.id ? "border-[var(--accent)]" : "border-hair hover:border-baseline"
          }`}
          style={{ background: `var(--fill-${fl.id})` }}
          title={`${fl.label} fill`}
        />
      ))}

      <span className="w-px h-4 bg-[var(--grid-hair)] mx-0.5" />

      <select
        disabled={disabled}
        value={af?.num ?? "auto"}
        onChange={(e) =>
          applyFormat(addrs, {
            num: e.target.value === "auto" ? undefined : (e.target.value as NumFormat),
          })
        }
        className="h-6 bg-surface-2 border border-hair rounded px-1 text-[11px] text-ink outline-none disabled:opacity-35"
        title="Number format"
      >
        {NUM_FORMATS.map((n) => (
          <option key={n.id} value={n.id}>
            {n.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        disabled={disabled}
        onClick={() => clearFormats(addrs)}
        className="h-6 px-1.5 rounded border border-hair text-[11px] text-muted hover:text-ink hover:border-baseline disabled:opacity-35"
        title="Clear formatting on selection"
      >
        clear
      </button>

      <span className="ml-auto text-[11px] text-muted hidden xl:inline">
        formatting applies to the selection · drag column edges to resize
      </span>
    </div>
  );
}

function FunctionsPopover() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={`text-[11px] px-2 py-0.5 rounded border ${
          open
            ? "border-[var(--accent)] text-ink"
            : "border-hair text-ink-2 hover:text-ink hover:border-baseline"
        }`}
        title="Excel functions the solver engines support"
      >
        ƒx functions
      </button>
      {open && (
        <div className="absolute right-0 top-7 z-50 w-[420px] max-h-[420px] overflow-y-auto rounded-lg border border-hair bg-surface-2 shadow-2xl p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-medium text-ink">
              Solver-supported Excel functions
            </div>
            <button
              type="button"
              className="text-muted hover:text-ink text-sm leading-none"
              onClick={() => setOpen(false)}
              aria-label="close"
            >
              ×
            </button>
          </div>
          <div className="text-[11px] text-muted mb-2">
            Operators: {OPERATOR_DOC}. Formulas using anything outside this list solve fine in
            the grid but fail at Solve time with a clear message.
          </div>
          <table className="w-full text-[11.5px]">
            <tbody>
              {SOLVER_FUNCTIONS.map((f) => (
                <tr key={f.name} className="border-t border-hair">
                  <td className="py-1 pr-2 font-mono text-accent whitespace-nowrap align-top">
                    {f.sig}
                  </td>
                  <td className="py-1 text-ink-2">{f.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function forEachInSel(sel: Sel, fn: (addr: string) => void) {
  const loC = Math.min(sel.a.col, sel.b.col);
  const hiC = Math.max(sel.a.col, sel.b.col);
  const loR = Math.min(sel.a.row, sel.b.row);
  const hiR = Math.max(sel.a.row, sel.b.row);
  for (let r = loR; r <= hiR; r++) {
    for (let c = loC; c <= hiC; c++) {
      fn(`${colName(c)}${r}`);
    }
  }
}

function selectionToTsv(sel: Sel, cells: Record<string, string>): string {
  const loC = Math.min(sel.a.col, sel.b.col);
  const hiC = Math.max(sel.a.col, sel.b.col);
  const loR = Math.min(sel.a.row, sel.b.row);
  const hiR = Math.max(sel.a.row, sel.b.row);
  const lines: string[] = [];
  for (let r = loR; r <= hiR; r++) {
    const row: string[] = [];
    for (let c = loC; c <= hiC; c++) {
      row.push(cells[`${colName(c)}${r}`] ?? "");
    }
    lines.push(row.join("\t"));
  }
  return lines.join("\n");
}

export { parseRef };
