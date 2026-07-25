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
  const prevPhase = useRef(runPhase);

  useEffect(() => {
    solverClient.prewarm();
    if (shouldShowWelcome(Object.keys(useApp.getState().cells).length)) {
      setWelcome(true);
    }
  }, []);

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
      loadSheet(res.cells, res.config);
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
        <ToolbarBtn onClick={() => exportSolverJson(cells, config)}>Save model</ToolbarBtn>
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
        <div className="flex-1 min-w-0 border-r border-hair relative">
          <Grid />
          <TourCard />
        </div>
        <div className="w-[430px] shrink-0 flex flex-col min-h-0 bg-page">
          <div className="flex border-b border-hair shrink-0">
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
          </div>
          <div className="flex-1 min-h-0">
            {tab === "model" && <ModelPanel />}
            {tab === "results" && <RunPanel />}
            {tab === "insights" && <InsightsPanel />}
          </div>
        </div>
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
