"use client";

// Ensemble insights: what does the final population say about the solution
// space? Inclusion frequency for binary variables, value distributions for
// continuous ones, and a top-solutions table.

import React, { useMemo, useState } from "react";
import { useApp } from "@/lib/store";
import { PopMember, RunRecord } from "@/lib/types";
import { ChartCard, FrequencyBarChart, HistogramChart, SERIES, fmt } from "./charts";

export default function InsightsPanel({ runOverride }: { runOverride?: RunRecord }) {
  const lastRunRecord = useApp((s) => s.lastRunRecord);
  const run = runOverride ?? lastRunRecord;

  if (!run || !run.result) {
    return (
      <div className="p-6 text-sm text-muted">
        Run a solve first. The Evolutionary engine produces the richest insights — its final
        population is hundreds of good solutions, not just one winner.
      </div>
    );
  }
  return <Insights run={run} />;
}

function Insights({ run }: { run: RunRecord }) {
  const pop = run.result.population;
  const vars = run.variableCells;
  const [selectedVar, setSelectedVar] = useState(0);

  // top decile (at least 10) feasible-first members
  const top: PopMember[] = useMemo(() => {
    if (!pop || pop.length === 0) return [];
    const n = Math.max(10, Math.floor(pop.length / 10));
    return pop.slice(0, Math.min(n, pop.length));
  }, [pop]);

  const binaryVars = useMemo(() => {
    const idx: number[] = [];
    if (!top.length) return idx;
    vars.forEach((_, i) => {
      if (top.every((m) => m.x[i] === 0 || m.x[i] === 1)) idx.push(i);
    });
    return idx;
  }, [top, vars]);

  const continuousVars = useMemo(
    () => vars.map((_, i) => i).filter((i) => !binaryVars.includes(i)),
    [vars, binaryVars]
  );

  const inclusion = useMemo(
    () =>
      binaryVars
        .map((i) => ({
          name: vars[i],
          freq: top.reduce((acc, m) => acc + (m.x[i] > 0.5 ? 1 : 0), 0) / top.length,
        }))
        .sort((a, b) => b.freq - a.freq),
    [binaryVars, top, vars]
  );

  const stability = useMemo(() => {
    if (top.length < 3) return [];
    return vars.map((cell, i) => {
      const vals = top.map((m) => m.x[i]);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
      const rel = Math.abs(mean) > 1e-9 ? sd / Math.abs(mean) : sd;
      return { cell, mean, sd, rel };
    });
  }, [top, vars]);

  const hist = useMemo(() => {
    if (!top.length || continuousVars.length === 0) return [];
    const i = continuousVars[Math.min(selectedVar, continuousVars.length - 1)];
    const vals = top.map((m) => m.x[i]);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const nb = 14;
    const w = (hi - lo) / nb || 1;
    const bins = Array.from({ length: nb }, (_, k) => ({
      bin: fmt(lo + (k + 0.5) * w),
      count: 0,
    }));
    for (const v of vals) {
      const k = Math.min(nb - 1, Math.max(0, Math.floor((v - lo) / w)));
      bins[k].count++;
    }
    return bins;
  }, [top, continuousVars, selectedVar]);

  if (!pop || pop.length === 0) {
    return (
      <div className="p-6 text-sm text-muted flex flex-col gap-3">
        <p>
          This run ({run.engine.toUpperCase()}) produced a single solution, so there&apos;s no
          population to analyze.
        </p>
        {run.engine === "lp" && (
          <p>
            For LP runs the analogous question — <em>what&apos;s driving this solution?</em> — is
            answered by the constraint report: binding constraints and their shadow prices show
            exactly which limits are pinning the optimum, and reduced costs show why zero-valued
            variables stayed at zero.
          </p>
        )}
        {run.engine === "grg" && (
          <p>
            Tip: raise <span className="text-ink">Multistart points</span> in the engine options
            and compare runs on the Runs page to gauge how much the answer depends on the
            starting point.
          </p>
        )}
      </div>
    );
  }

  const feasibleTop = top.filter((m) => m.violation <= 1e-6).length;

  return (
    <div className="flex flex-col gap-3 p-4 overflow-y-auto h-full">
      <div className="text-xs text-muted">
        Analyzing the top {top.length} of {pop.length} kept solutions ({feasibleTop} feasible).
        The question: <span className="text-ink-2">how much should you trust this answer?</span>
      </div>

      {inclusion.length > 0 && (
        <ChartCard
          title="Inclusion frequency — how often each item appears in top solutions"
          height={Math.max(120, inclusion.length * 26)}
        >
          <FrequencyBarChart data={inclusion} />
        </ChartCard>
      )}

      {continuousVars.length > 0 && (
        <div className="rounded-lg border border-hair bg-surface p-3">
          <div className="flex items-center justify-between mb-1">
            <div className="text-xs font-medium text-ink-2">
              Value distribution across top solutions
            </div>
            <select
              className="bg-surface-2 border border-hair rounded px-2 py-0.5 text-xs font-mono text-ink outline-none"
              value={selectedVar}
              onChange={(e) => setSelectedVar(Number(e.target.value))}
            >
              {continuousVars.map((i, k) => (
                <option key={i} value={k}>
                  {run.variableCells[i]}
                </option>
              ))}
            </select>
          </div>
          <div style={{ height: 150 }}>
            <HistogramChart data={hist} color={SERIES[0]} xLabel="value ≈" />
          </div>
        </div>
      )}

      {stability.length > 0 && (
        <div className="rounded-lg border border-hair bg-surface p-3 overflow-x-auto">
          <div className="text-xs font-medium text-ink-2 mb-2">
            Stability — does the ensemble agree on each variable?
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-muted text-left">
                <th className="pr-3 pb-1 font-medium">cell</th>
                <th className="pr-3 pb-1 font-medium text-right">ensemble mean</th>
                <th className="pr-3 pb-1 font-medium text-right">std dev</th>
                <th className="pb-1 font-medium">verdict</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {stability.map((s) => (
                <tr key={s.cell} className="border-t border-hair">
                  <td className="pr-3 py-1 text-ink-2">{s.cell}</td>
                  <td className="pr-3 py-1 text-right text-ink">{fmt(s.mean)}</td>
                  <td className="pr-3 py-1 text-right text-ink">{fmt(s.sd)}</td>
                  <td className="py-1 font-sans text-[10px] uppercase font-semibold">
                    {s.rel < 0.05 ? (
                      <span style={{ color: "var(--good)" }}>stable</span>
                    ) : s.rel < 0.25 ? (
                      <span style={{ color: "var(--series-4)" }}>moderate</span>
                    ) : (
                      <span style={{ color: "var(--series-3)" }}>volatile</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-[11px] text-muted mt-2">
            Stable variables land in the same place across good solutions — trust them. Volatile
            ones have many near-equivalent alternatives — the objective barely cares.
          </div>
        </div>
      )}

      <div className="rounded-lg border border-hair bg-surface p-3 overflow-x-auto">
        <div className="text-xs font-medium text-ink-2 mb-2">Top 10 solutions</div>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-muted text-left">
              <th className="pr-3 pb-1 font-medium">#</th>
              <th className="pr-3 pb-1 font-medium text-right">objective</th>
              <th className="pr-3 pb-1 font-medium text-right">violation</th>
              <th className="pb-1 font-medium">x</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {pop.slice(0, 10).map((m, i) => (
              <tr key={i} className="border-t border-hair">
                <td className="pr-3 py-1 text-muted">{i + 1}</td>
                <td className="pr-3 py-1 text-right text-ink">{fmt(m.objective)}</td>
                <td className="pr-3 py-1 text-right text-ink">{fmt(m.violation)}</td>
                <td className="py-1 text-ink-2 whitespace-nowrap overflow-hidden text-ellipsis max-w-[260px]">
                  [{m.x.map((v) => fmt(v)).join(", ")}]
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
