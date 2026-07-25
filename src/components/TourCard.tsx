"use client";

// Floating guided-tour card shown over the grid when a template with a tour
// is loaded. Steps can highlight cell ranges (via the store's selection
// request, consumed by the Grid).

import React from "react";
import { useApp } from "@/lib/store";

export default function TourCard() {
  const tour = useApp((s) => s.tour);
  const open = useApp((s) => s.tourOpen);
  const step = useApp((s) => s.tourStep);
  const setTourStep = useApp((s) => s.setTourStep);
  const closeTour = useApp((s) => s.closeTour);

  if (!tour || !open || tour.length === 0) return null;
  const s = tour[step];
  const last = step === tour.length - 1;

  return (
    <div className="absolute bottom-12 left-4 z-40 w-[360px] max-w-[calc(100%-2rem)] rounded-xl border border-hair bg-surface-2 shadow-2xl">
      <div className="flex items-center justify-between px-4 pt-3">
        <div className="flex items-center gap-2">
          <span
            className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded"
            style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
          >
            Guide
          </span>
          <span className="text-[11px] text-muted">
            {step + 1} / {tour.length}
          </span>
        </div>
        <button
          type="button"
          onClick={closeTour}
          className="text-muted hover:text-ink text-base leading-none px-1"
          aria-label="Close guide"
        >
          ×
        </button>
      </div>
      <div className="px-4 pt-2 pb-1">
        <div className="text-sm font-semibold text-ink">{s.title}</div>
        <p className="text-[13px] leading-relaxed text-ink-2 mt-1">{s.body}</p>
        {s.range && (
          <div className="text-[11px] text-muted mt-1.5 font-mono">
            highlighted: {s.range}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between px-4 py-3">
        <button
          type="button"
          onClick={() => setTourStep(step - 1)}
          disabled={step === 0}
          className="text-xs px-3 py-1.5 rounded-md border border-hair text-ink-2 hover:text-ink hover:border-baseline disabled:opacity-35"
        >
          Back
        </button>
        {/* step dots */}
        <div className="flex gap-1.5" aria-hidden>
          {tour.map((_, i) => (
            <span
              key={i}
              className="size-1.5 rounded-full"
              style={{
                background: i === step ? "var(--accent)" : "var(--baseline)",
              }}
            />
          ))}
        </div>
        {last ? (
          <button
            type="button"
            onClick={closeTour}
            className="text-xs px-3 py-1.5 rounded-md font-medium"
            style={{ background: "var(--accent)", color: "var(--background)" }}
          >
            Done — let&apos;s solve
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setTourStep(step + 1)}
            className="text-xs px-3 py-1.5 rounded-md font-medium"
            style={{ background: "var(--accent)", color: "var(--background)" }}
          >
            Next
          </button>
        )}
      </div>
    </div>
  );
}
