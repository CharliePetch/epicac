"use client";

// Template gallery: one-click example models, openable in the workbench or
// downloadable as .xlsx to study the expected file structure.

import React from "react";
import { useRouter } from "next/navigation";
import { templates } from "@/lib/templates";
import { useApp } from "@/lib/store";
import { exportSheetXlsx } from "@/lib/importExport";
import SiteFooter from "@/components/SiteFooter";

const engineNames: Record<string, string> = {
  lp: "Simplex LP",
  grg: "GRG Nonlinear",
  ga: "Evolutionary",
};

const engineColor: Record<string, string> = {
  lp: "var(--series-1)",
  grg: "var(--series-4)",
  ga: "var(--series-3)",
};

export default function TemplatesPage() {
  const loadSheet = useApp((s) => s.loadSheet);
  const startTour = useApp((s) => s.startTour);
  const router = useRouter();

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="max-w-5xl mx-auto p-6">
        <h1 className="text-xl font-semibold">Templates</h1>
        <p className="text-sm text-muted mt-1 mb-6 max-w-2xl">
          Ready-to-solve models, pre-wired with objective, variables, and constraints. Open one
          and hit Solve — or download the .xlsx to see exactly how to structure your own files
          (the <a href="/faq" className="text-accent underline">FAQ</a> walks through
          the conventions).
        </p>
        <div className="grid sm:grid-cols-2 gap-4">
          {templates.map((t) => (
            <div
              key={t.id}
              className="rounded-lg border border-hair bg-surface p-4 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between">
                <div className="font-medium text-ink">{t.name}</div>
                <span
                  className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border"
                  style={{ color: engineColor[t.engine], borderColor: engineColor[t.engine] }}
                >
                  {engineNames[t.engine]}
                </span>
              </div>
              <div className="text-sm text-ink-2">{t.tagline}</div>
              <div className="text-xs text-muted flex-1">{t.description}</div>
              <div className="flex gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => {
                    loadSheet(t.cells, t.config, {
                      formats: t.formats,
                      colWidths: t.colWidths,
                    });
                    startTour(t.tour);
                    router.push("/");
                  }}
                  className="text-xs px-3 py-1.5 rounded-md font-medium"
                  style={{ background: "var(--accent)", color: "var(--background)" }}
                >
                  Open with guide
                </button>
                <button
                  type="button"
                  onClick={() => exportSheetXlsx(t.cells, `${t.id}.xlsx`)}
                  className="text-xs px-3 py-1.5 rounded-md border border-hair text-ink-2 hover:text-ink hover:border-baseline"
                >
                  Download .xlsx
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}
