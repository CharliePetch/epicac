"use client";

// The workbench: grid on the left, model/results/insights panel on the right.

import React, { useEffect, useRef, useState } from "react";
import Grid from "@/components/Grid";
import ModelPanel from "@/components/ModelPanel";
import RunPanel from "@/components/RunPanel";
import InsightsPanel from "@/components/InsightsPanel";
import TourCard from "@/components/TourCard";
import Welcome, { shouldShowWelcome } from "@/components/Welcome";
import { useApp } from "@/lib/store";
import { solverClient } from "@/lib/solverClient";
import { exportSheetXlsx, exportSolverJson, importSpreadsheet } from "@/lib/importExport";

type Tab = "model" | "results" | "insights";

export default function Workbench() {
  const [tab, setTab] = useState<Tab>("model");
  const runPhase = useApp((s) => s.runPhase);
  const cells = useApp((s) => s.cells);
  const config = useApp((s) => s.config);
  const formats = useApp((s) => s.formats);
  const colWidths = useApp((s) => s.colWidths);
  const loadSheet = useApp((s) => s.loadSheet);
  const clearSheet = useApp((s) => s.clearSheet);
  const undo = useApp((s) => s.undo);
  const redo = useApp((s) => s.redo);
  const canUndo = useApp((s) => s.past.length > 0);
  const canRedo = useApp((s) => s.future.length > 0);
  const tour = useApp((s) => s.tour);
  const tourOpen = useApp((s) => s.tourOpen);
  const openTour = useApp((s) => s.openTour);
  const fileRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [welcome, setWelcome] = useState(false);
  const [panelW, setPanelW] = useState(430);
  const [panelOpen, setPanelOpen] = useState(true);
  const prevPhase = useRef(runPhase);

  const togglePanel = (open: boolean) => {
    setPanelOpen(open);
    try {
      localStorage.setItem("epicac-panel-open", open ? "1" : "0");
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    solverClient.prewarm();
    if (shouldShowWelcome(Object.keys(useApp.getState().cells).length)) {
      setWelcome(true);
    }
    try {
      const w = parseInt(localStorage.getItem("epicac-panel-w") ?? "", 10);
      if (!isNaN(w)) setPanelW(Math.max(340, Math.min(760, w)));
      if (localStorage.getItem("epicac-panel-open") === "0") setPanelOpen(false);
    } catch {
      // ignore
    }
  }, []);

  // Solving always reveals the panel — results have to land somewhere visible.
  useEffect(() => {
    if (runPhase === "running") setPanelOpen(true);
  }, [runPhase]);

  const startPanelResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelW;
    const onMove = (ev: MouseEvent) => {
      // dragging left grows the panel
      const w = Math.max(340, Math.min(760, startW + (startX - ev.clientX)));
      setPanelW(w);
      try {
        localStorage.setItem("epicac-panel-w", String(w));
      } catch {
        // ignore
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Global undo/redo shortcuts (Cmd/Ctrl+Z, Shift+Z or Ctrl+Y) — skipped while
  // typing in an input so native text-field undo still works there.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const meta = e.metaKey || e.ctrlKey;
      if (meta && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (meta && e.key === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  // Jump to results when a run starts.
  useEffect(() => {
    if (runPhase === "running" && prevPhase.current !== "running") setTab("results");
    prevPhase.current = runPhase;
  }, [runPhase]);

  const onImport = async (file: File) => {
    try {
      setImportError(null);
      const res = await importSpreadsheet(file);
      loadSheet(res.cells, res.config, { formats: res.formats, colWidths: res.colWidths });
      setTab("model");
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e));
    }
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: "model", label: "Model" },
    { id: "results", label: "Results" },
    { id: "insights", label: "Insights" },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* toolbar */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-hair bg-surface shrink-0 text-xs">
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,.csv,.tsv,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onImport(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          title="Undo (Cmd/Ctrl+Z)"
          className="px-2 py-1 rounded-md border border-hair text-ink-2 hover:text-ink hover:border-baseline disabled:opacity-35 disabled:hover:border-hair disabled:hover:text-ink-2"
        >
          ↺ Undo
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          title="Redo (Cmd/Ctrl+Shift+Z or Ctrl+Y)"
          className="px-2 py-1 rounded-md border border-hair text-ink-2 hover:text-ink hover:border-baseline disabled:opacity-35 disabled:hover:border-hair disabled:hover:text-ink-2"
        >
          ↻ Redo
        </button>
        <span className="w-px h-4 bg-[var(--grid-hair)] mx-1" />
        <ToolbarBtn onClick={() => fileRef.current?.click()}>Import .xlsx / .csv</ToolbarBtn>
        <ToolbarBtn onClick={() => exportSheetXlsx(cells)}>Export .xlsx</ToolbarBtn>
        <ToolbarBtn onClick={() => exportSolverJson(cells, config, { formats, colWidths })}>
          Save model
        </ToolbarBtn>
        <ToolbarBtn
          onClick={() => {
            if (Object.keys(cells).length === 0 || confirm("Clear the sheet and model?")) {
              clearSheet();
            }
          }}
        >
          Clear
        </ToolbarBtn>
        {importError && <span className="text-[var(--err-text)] ml-2">{importError}</span>}
        {tour && !tourOpen && (
          <button
            type="button"
            onClick={openTour}
            className="px-2.5 py-1 rounded-md border text-accent hover:bg-[var(--accent-soft)]"
            style={{ borderColor: "var(--accent)" }}
          >
            ⓘ Guide
          </button>
        )}
        <span className="ml-auto text-muted hidden md:inline">
          Everything runs locally — your data never leaves the browser.
        </span>
      </div>

      <div className="flex-1 min-h-0 flex relative">
        <div className="flex-1 min-w-0 relative">
          <Grid />
          <TourCard />
        </div>
        {panelOpen ? (
          <>
            {/* draggable divider */}
            <div
              role="separator"
              aria-orientation="vertical"
              title="Drag to resize the panel"
              onMouseDown={startPanelResize}
              className="w-[5px] shrink-0 cursor-col-resize bg-[var(--grid-hair)] hover:bg-[var(--accent)] transition-colors"
            />
            <div style={{ width: panelW }} className="shrink-0 flex flex-col min-h-0 bg-page">
              <div className="flex items-center border-b border-hair shrink-0">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`px-4 py-2 text-sm border-b-2 -mb-px transition-colors ${
                      tab === t.id
                        ? "border-[var(--accent)] text-ink font-medium"
                        : "border-transparent text-muted hover:text-ink-2"
                    }`}
                  >
                    {t.label}
                    {t.id === "results" && runPhase === "running" && (
                      <span
                        className="inline-block size-1.5 rounded-full ml-1.5 animate-pulse align-middle"
                        style={{ background: "var(--series-4)" }}
                      />
                    )}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => togglePanel(false)}
                  title="Hide panel"
                  aria-label="Hide the solver panel"
                  className="ml-auto mr-2 h-7 w-7 flex items-center justify-center rounded-md border border-hair text-muted hover:text-ink hover:border-baseline transition-colors"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <polyline points="9 6 15 12 9 18" />
                  </svg>
                </button>
              </div>
              <div className="flex-1 min-h-0">
                {tab === "model" && <ModelPanel />}
                {tab === "results" && <RunPanel />}
                {tab === "insights" && <InsightsPanel />}
              </div>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => togglePanel(true)}
            title="Show the solver panel"
            className="w-8 shrink-0 border-l border-hair bg-surface flex flex-col items-center gap-3 pt-3 text-muted hover:text-ink transition-colors"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <polyline points="15 6 9 12 15 18" />
            </svg>
            <span className="[writing-mode:vertical-rl] text-[10px] font-medium uppercase tracking-[0.14em]">
              Solver panel
            </span>
          </button>
        )}
        {welcome && <Welcome onDismiss={() => setWelcome(false)} />}
      </div>
    </div>
  );
}

function ToolbarBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="px-2.5 py-1 rounded-md border border-hair text-ink-2 hover:text-ink hover:border-baseline"
    >
      {children}
    </button>
  );
}
