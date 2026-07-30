"use client";

// Central app store: sheet cells, model config, selection, and run lifecycle.

import { create } from "zustand";
import {
  CellFormat,
  CellMap,
  ColWidthMap,
  ConstraintDef,
  FormatMap,
  ModelConfig,
  RunRecord,
  SolveResult,
  TelemetryEvent,
  TourStep,
  defaultModelConfig,
} from "./types";
import { compileJob, dataHash, Lint } from "./compile";
import { solverClient } from "./solverClient";
import { saveRun } from "./db";
import { normalizeRef } from "./refs";
import { formatNumber } from "./sheet";

export type RunPhase = "idle" | "running" | "done" | "error";

interface Snapshot {
  cells: CellMap;
  config: ModelConfig;
  formats: FormatMap;
  colWidths: ColWidthMap;
}

interface AppState {
  cells: CellMap;
  config: ModelConfig;
  formats: FormatMap;
  colWidths: ColWidthMap;
  selection: string | null; // e.g. "A1" or "A1:B4"
  lints: Lint[];
  past: Snapshot[];
  future: Snapshot[];

  // Guided tour (attached to templates)
  tour: TourStep[] | null;
  tourOpen: boolean;
  tourStep: number;
  /** One-shot selection request the Grid consumes (e.g. tour highlighting) */
  requestedSelection: string | null;

  runPhase: RunPhase;
  liveEvents: TelemetryEvent[];
  result: SolveResult | null;
  runError: string | null;
  lastRunId: number | null;
  lastRunRecord: RunRecord | null;
  preRunValues: Record<string, string> | null;

  setCell: (addr: string, content: string) => void;
  setCells: (updates: CellMap) => void;
  loadSheet: (
    cells: CellMap,
    config?: Partial<ModelConfig>,
    extras?: { formats?: FormatMap; colWidths?: ColWidthMap }
  ) => void;
  clearSheet: () => void;
  applyFormat: (addrs: string[], patch: Partial<CellFormat>) => void;
  clearFormats: (addrs: string[]) => void;
  setColWidth: (col: string, width: number) => void;

  updateConfig: (patch: Partial<ModelConfig>) => void;
  updateOptions: (patch: Partial<ModelConfig["options"]>) => void;
  addConstraint: (c?: Partial<ConstraintDef>) => void;
  updateConstraint: (id: string, patch: Partial<ConstraintDef>) => void;
  removeConstraint: (id: string) => void;

  setSelection: (sel: string | null) => void;

  startRun: () => Promise<void>;
  cancelRun: () => void;
  restoreOriginalValues: () => void;
  refreshLints: () => void;

  undo: () => void;
  redo: () => void;

  startTour: (steps: TourStep[]) => void;
  setTourStep: (i: number) => void;
  closeTour: () => void;
  openTour: () => void;
  consumeRequestedSelection: () => void;
}

let cid = 1;
const newCid = () => `c${cid++}`;

// History coalescing: rapid same-tag mutations (typing in a config field)
// collapse into one undo step.
let lastPushTag = "";
let lastPushAt = 0;
const HISTORY_LIMIT = 100;

export const useApp = create<AppState>((set, get) => {
  const pushHistory = (tag: string) => {
    const now = Date.now();
    if (tag === lastPushTag && now - lastPushAt < 1000) {
      lastPushAt = now;
      return; // coalesce rapid same-source edits into one undo step
    }
    lastPushTag = tag;
    lastPushAt = now;
    const { cells, config, formats, colWidths, past } = get();
    const snap: Snapshot = {
      cells,
      config: structuredClone(config),
      formats,
      colWidths,
    };
    set({ past: [...past.slice(-HISTORY_LIMIT + 1), snap], future: [] });
  };

  return {
  cells: {},
  config: structuredClone(defaultModelConfig),
  formats: {},
  colWidths: {},
  selection: null,
  lints: [],
  past: [],
  future: [],
  tour: null,
  tourOpen: false,
  tourStep: 0,
  requestedSelection: null,

  runPhase: "idle",
  liveEvents: [],
  result: null,
  runError: null,
  lastRunId: null,
  lastRunRecord: null,
  preRunValues: null,

  setCell: (addr, content) => {
    const a = normalizeRef(addr);
    if ((get().cells[a] ?? "") === content) return;
    pushHistory(`cell:${a}`);
    const cells = { ...get().cells };
    if (content === "") delete cells[a];
    else cells[a] = content;
    set({ cells });
    get().refreshLints();
  },

  setCells: (updates) => {
    pushHistory("cells:bulk" + Date.now()); // bulk ops never coalesce
    const cells = { ...get().cells };
    for (const [addr, content] of Object.entries(updates)) {
      const a = normalizeRef(addr);
      if (content === "") delete cells[a];
      else cells[a] = content;
    }
    set({ cells });
    get().refreshLints();
  },

  loadSheet: (cells, config, extras) => {
    pushHistory("sheet:load" + Date.now());
    set({
      cells: { ...cells },
      config: { ...structuredClone(defaultModelConfig), ...structuredClone(config ?? {}) },
      formats: { ...(extras?.formats ?? {}) },
      colWidths: { ...(extras?.colWidths ?? {}) },
      result: null,
      liveEvents: [],
      runPhase: "idle",
      runError: null,
      preRunValues: null,
      selection: null,
      tour: null,
      tourOpen: false,
      tourStep: 0,
    });
    get().refreshLints();
  },

  clearSheet: () => {
    pushHistory("sheet:clear" + Date.now());
    set({
      cells: {},
      config: structuredClone(defaultModelConfig),
      formats: {},
      colWidths: {},
      result: null,
      liveEvents: [],
      runPhase: "idle",
      runError: null,
      preRunValues: null,
      lints: [],
      tour: null,
      tourOpen: false,
      tourStep: 0,
    });
  },

  updateConfig: (patch) => {
    pushHistory("config:" + Object.keys(patch).join(","));
    set({ config: { ...get().config, ...patch } });
    get().refreshLints();
  },

  updateOptions: (patch) => {
    const config = get().config;
    set({ config: { ...config, options: { ...config.options, ...patch } } });
  },

  addConstraint: (c) => {
    pushHistory("constraint:add" + Date.now());
    const config = get().config;
    const constraint: ConstraintDef = {
      id: newCid(),
      lhs: c?.lhs ?? "",
      rel: c?.rel ?? "<=",
      rhs: c?.rhs ?? "",
    };
    set({ config: { ...config, constraints: [...config.constraints, constraint] } });
    get().refreshLints();
  },

  updateConstraint: (id, patch) => {
    pushHistory(`constraint:${id}:${Object.keys(patch).join(",")}`);
    const config = get().config;
    set({
      config: {
        ...config,
        constraints: config.constraints.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      },
    });
    get().refreshLints();
  },

  removeConstraint: (id) => {
    pushHistory("constraint:remove" + Date.now());
    const config = get().config;
    set({
      config: { ...config, constraints: config.constraints.filter((c) => c.id !== id) },
    });
    get().refreshLints();
  },

  setSelection: (sel) => set({ selection: sel }),

  applyFormat: (addrs, patch) => {
    if (addrs.length === 0) return;
    pushHistory("format:" + Object.keys(patch).join(","));
    const formats = { ...get().formats };
    for (const addr of addrs) {
      const a = normalizeRef(addr);
      const merged: CellFormat = { ...formats[a], ...patch };
      // Toggling a boolean off / clearing a value removes the key.
      (Object.keys(merged) as (keyof CellFormat)[]).forEach((k) => {
        if (merged[k] === undefined || merged[k] === false) delete merged[k];
      });
      if (Object.keys(merged).length === 0) delete formats[a];
      else formats[a] = merged;
    }
    set({ formats });
  },

  clearFormats: (addrs) => {
    if (addrs.length === 0) return;
    pushHistory("format:clear" + Date.now());
    const formats = { ...get().formats };
    for (const addr of addrs) delete formats[normalizeRef(addr)];
    set({ formats });
  },

  setColWidth: (col, width) => {
    pushHistory(`colwidth:${col}`);
    set({
      colWidths: { ...get().colWidths, [col.toUpperCase()]: Math.round(Math.max(48, Math.min(420, width))) },
    });
  },

  refreshLints: () => {
    const { cells, config } = get();
    if (!config.objectiveCell && !config.variableCells && config.constraints.length === 0) {
      set({ lints: [] });
      return;
    }
    set({ lints: compileJob(cells, config).lints });
  },

  startRun: async () => {
    const { cells, config } = get();
    const { job, lints } = compileJob(cells, config);
    set({ lints });
    if (!job) {
      set({ runPhase: "error", runError: "Fix the model errors before solving." });
      return;
    }
    const startedAt = Date.now();
    const events: TelemetryEvent[] = [];
    const preRun: Record<string, string> = {};
    for (const v of job.variables) preRun[v] = cells[v] ?? "";

    set({
      runPhase: "running",
      liveEvents: [],
      result: null,
      runError: null,
      preRunValues: preRun,
    });

    let throttle: TelemetryEvent[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      if (throttle.length) {
        const batch = throttle;
        throttle = [];
        set({ liveEvents: [...get().liveEvents, ...batch] });
      }
      flushTimer = null;
    };

    try {
      const result = await solverClient.solve(job, (ev) => {
        events.push(ev);
        throttle.push(ev);
        if (!flushTimer) flushTimer = setTimeout(flush, 80);
      });
      if (flushTimer) clearTimeout(flushTimer);
      flush();

      // Write the solution into the variable cells (Excel's "Keep Solver Solution").
      if (result.feasible && result.variables.length) {
        const updates: CellMap = {};
        for (const v of result.variables) updates[v.cell] = formatNumber(v.value);
        get().setCells(updates);
      }

      const record: RunRecord = {
        name: `${config.engine.toUpperCase()} · ${config.direction} ${config.objectiveCell} · ${new Date(startedAt).toLocaleString()}`,
        startedAt,
        engine: config.engine,
        model: structuredClone(config),
        cells: { ...cells },
        variableCells: job.variables,
        dataHash: dataHash(cells, config),
        events,
        result,
      };
      let lastRunId: number | null = null;
      try {
        lastRunId = await saveRun(record);
      } catch {
        // persistence is best-effort (e.g. private browsing)
      }
      set({ runPhase: "done", result, lastRunId, lastRunRecord: { ...record, id: lastRunId ?? undefined } });
    } catch (e) {
      if (flushTimer) clearTimeout(flushTimer);
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "cancelled") {
        set({ runPhase: "idle", runError: null });
      } else {
        set({ runPhase: "error", runError: msg });
      }
    }
  },

  cancelRun: () => {
    solverClient.cancel();
    set({ runPhase: "idle" });
  },

  restoreOriginalValues: () => {
    const pre = get().preRunValues;
    if (pre) {
      get().setCells(pre);
      set({ preRunValues: null });
    }
  },

  undo: () => {
    const { past, future, cells, config, formats, colWidths } = get();
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    lastPushTag = ""; // an undo breaks any coalescing streak
    set({
      past: past.slice(0, -1),
      future: [...future, { cells, config: structuredClone(config), formats, colWidths }],
      cells: prev.cells,
      config: prev.config,
      formats: prev.formats ?? {},
      colWidths: prev.colWidths ?? {},
    });
    get().refreshLints();
  },

  redo: () => {
    const { past, future, cells, config, formats, colWidths } = get();
    if (future.length === 0) return;
    const next = future[future.length - 1];
    lastPushTag = "";
    set({
      future: future.slice(0, -1),
      past: [...past, { cells, config: structuredClone(config), formats, colWidths }],
      cells: next.cells,
      config: next.config,
      formats: next.formats ?? {},
      colWidths: next.colWidths ?? {},
    });
    get().refreshLints();
  },

  startTour: (steps) => {
    set({
      tour: steps,
      tourOpen: steps.length > 0,
      tourStep: 0,
      requestedSelection: steps[0]?.range ?? null,
    });
  },

  setTourStep: (i) => {
    const tour = get().tour;
    if (!tour) return;
    const step = Math.max(0, Math.min(tour.length - 1, i));
    set({ tourStep: step, requestedSelection: tour[step].range ?? null });
  },

  closeTour: () => set({ tourOpen: false }),

  openTour: () => {
    const { tour, tourStep } = get();
    if (!tour) return;
    set({ tourOpen: true, requestedSelection: tour[tourStep]?.range ?? null });
  },

  consumeRequestedSelection: () => set({ requestedSelection: null }),
  };
});
