"use client";

// First-visit landing overlay: orient, then either tour the examples or get
// out of the way.

import React from "react";
import { useRouter } from "next/navigation";

const WELCOME_KEY = "epicac-welcomed";

export function shouldShowWelcome(cellCount: number): boolean {
  try {
    return cellCount === 0 && !localStorage.getItem(WELCOME_KEY);
  } catch {
    return false;
  }
}

export function markWelcomed() {
  try {
    localStorage.setItem(WELCOME_KEY, "1");
  } catch {
    // private browsing — fine, they'll just see it again
  }
}

export default function Welcome({ onDismiss }: { onDismiss: () => void }) {
  const router = useRouter();

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center backdrop-blur-sm" style={{ background: "var(--overlay)" }}>
      <div className="max-w-xl mx-4 rounded-2xl border border-hair bg-surface shadow-2xl p-8">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="inline-block size-3 rounded-full"
            style={{ background: "var(--accent)" }}
          />
          <h1 className="font-mono font-bold tracking-[0.16em] text-2xl text-ink">EPICAC</h1>
        </div>
        <p className="text-sm text-ink-2 mt-3 leading-relaxed">
          A free online solver — <em>Every Problem Is Constraints And Cells</em>. Set up a
          spreadsheet, point at an objective, add constraints, and one of three engines finds
          the best possible answer: <span className="text-ink">Simplex LP</span> for linear
          models (exact, with sensitivity analysis),{" "}
          <span className="text-ink">GRG Nonlinear</span> for smooth curves, and{" "}
          <span className="text-ink">Evolutionary</span> for everything else. Live telemetry
          shows the solve happening; nothing ever leaves your browser.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 mt-6">
          <button
            type="button"
            onClick={() => {
              markWelcomed();
              router.push("/templates");
            }}
            className="flex-1 py-3 rounded-lg font-semibold text-sm"
            style={{ background: "var(--accent)", color: "var(--background)" }}
          >
            See examples
            <span className="block text-[11px] font-normal opacity-80 mt-0.5">
              seven guided scenarios, each with a walkthrough
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              markWelcomed();
              onDismiss();
            }}
            className="flex-1 py-3 rounded-lg font-semibold text-sm border border-hair text-ink hover:border-baseline"
          >
            I know what I&apos;m doing
            <span className="block text-[11px] font-normal text-muted mt-0.5">
              blank sheet, no hand-holding
            </span>
          </button>
        </div>
        <p className="text-[11px] text-muted mt-4">
          Import .xlsx/.csv from the toolbar, or paste cells straight from Excel/Google Sheets.
          The FAQ covers file conventions and engine choice.
        </p>
      </div>
    </div>
  );
}
