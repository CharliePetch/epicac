"use client";

// Live run telemetry + results: hero objective, convergence charts, constraint
// and variable reports, trace export.

import React, { useMemo } from "react";
import { useApp } from "@/lib/store";
import { GaGenEvent, GrgIterEvent, LpLogEvent } from "@/lib/types";
import { ChartCard, TelemetryLineChart, fmt, useChartTheme } from "./charts";
import { exportRunJson, exportSolutionCsv, exportTraceCsv } from "@/lib/exportRun";

export default function RunPanel() {
  const runPhase = useApp((s) => s.runPhase);
  const liveEvents = useApp((s) => s.liveEvents);
  const result = useApp((s) => s.result);
  const runError = useApp((s) => s.runError);
  const config = useApp((s) => s.config);
  const lastRunRecord = useApp((s) => s.lastRunRecord);
  const restoreOriginalValues = useApp((s) => s.restoreOriginalValues);
  const preRunValues = useApp((s) => s.preRunValues);
  const SERIES = useChartTheme().series;

  const gaData = useMemo(
    () => liveEvents.filter((e): e is GaGenEvent => e.type === "gen"),
    [liveEvents]
  );
  const grgData = useMemo(
    () => liveEvents.filter((e): e is GrgIterEvent => e.type === "iter"),
    [liveEvents]
  );
  const lpLogs = useMemo(
    () => liveEvents.filter((e): e is LpLogEvent => e.type === "log"),
    [liveEvents]
  );

  if (runPhase === "idle" && !result && liveEvents.length === 0) {
    return (
      <div className="p-6 text-sm text-muted">
        Configure a model and hit <span className="text-ink">Solve</span> — live telemetry
        appears here while the engine runs: convergence, constraint pressure, population
        health, and a full trace you can export.
      </div>
    );
  }

  const statusColor =
    runPhase === "running"
      ? "var(--series-4)"
      : result?.feasible
        ? "var(--good)"
        : "var(--critical)";

  return (
    // Block layout, not flex-col: flex children with overflow-x-auto tables
    // were allowed to shrink to zero height, collapsing the report sections.
    <div className="p-4 overflow-y-auto h-full space-y-3">
      {/* status header */}
      <div className="flex items-baseline gap-3 flex-wrap">
        <span
          className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border"
          style={{ color: statusColor, borderColor: statusColor }}
        >
          {runPhase === "running"
            ? "solving…"
            : runPhase === "error"
              ? "error"
              : (result?.status ?? "idle")}
        </span>
        {result && (
          <span className="text-xs text-muted">
            {result.reason.replaceAll("_", " ")} · {result.iterations || "—"} iters ·{" "}
            {(result.elapsedMs / 1000).toFixed(2)}s
          </span>
        )}
      </div>

      {/* hero objective */}
      {(result || runPhase === "running") && (
        <div className="rounded-lg border border-hair bg-surface px-4 py-3">
          <div className="text-[11px] uppercase tracking-wide text-muted">
            {config.direction === "target"
              ? `objective (target ${config.targetValue})`
              : `${config.direction === "max" ? "maximized" : "minimized"} objective · ${config.objectiveCell}`}
          </div>
          <div className="text-3xl font-semibold tabular-nums text-ink mt-0.5">
            {runPhase === "running"
              ? fmt(
                  gaData.length
                    ? gaData[gaData.length - 1].best
                    : grgData.length
                      ? grgData[grgData.length - 1].f
                      : NaN
                )
              : fmt(result?.objective ?? NaN)}
          </div>
        </div>
      )}

      {runError && (
        <div className="text-xs px-3 py-2 rounded-md border border-[var(--err-border)] text-[var(--err-text)] bg-[var(--err-bg)]">
          {runError}
        </div>
      )}

      {/* GA charts */}
      {gaData.length > 0 && (
        <>
          <ChartCard
            title="Convergence — objective by generation"
            legend={[
              { label: "best", color: SERIES[0] },
              { label: "population mean", color: SERIES[2] },
            ]}
          >
            <TelemetryLineChart
              data={gaData as unknown as Record<string, number>[]}
              xKey="gen"
              xLabel="gen"
              series={[
                { key: "best", label: "best", color: SERIES[0] },
                { key: "mean", label: "population mean", color: SERIES[2] },
              ]}
            />
          </ChartCard>
          <ChartCard
            title="Population health"
            height={140}
            legend={[
              { label: "diversity", color: SERIES[3] },
              { label: "feasible share", color: SERIES[4] },
            ]}
          >
            <TelemetryLineChart
              data={gaData as unknown as Record<string, number>[]}
              xKey="gen"
              xLabel="gen"
              series={[
                { key: "diversity", label: "diversity", color: SERIES[3] },
                { key: "feasibleFrac", label: "feasible share", color: SERIES[4] },
              ]}
            />
          </ChartCard>
        </>
      )}

      {/* GRG charts */}
      {grgData.length > 0 && (
        <>
          <ChartCard title="Objective by iteration">
            <TelemetryLineChart
              data={grgData as unknown as Record<string, number>[]}
              xKey="iter"
              xLabel="iter"
              series={[{ key: "f", label: "objective", color: SERIES[0] }]}
            />
          </ChartCard>
          <ChartCard
            title="Convergence signals"
            height={140}
            legend={[
              { label: "‖gradient‖", color: SERIES[3] },
              { label: "constraint violation", color: SERIES[5] },
            ]}
          >
            <TelemetryLineChart
              data={
                grgData.map((d) => ({
                  ...d,
                  gradNorm: Math.max(d.gradNorm, 1e-12),
                  violation: Math.max(d.violation, 1e-12),
                })) as unknown as Record<string, number>[]
              }
              xKey="iter"
              xLabel="iter"
              logY
              series={[
                { key: "gradNorm", label: "‖gradient‖", color: SERIES[3] },
                { key: "violation", label: "constraint violation", color: SERIES[5] },
              ]}
            />
          </ChartCard>
        </>
      )}

      {/* LP solver log */}
      {lpLogs.length > 0 && (
        <div className="rounded-lg border border-hair bg-surface p-3">
          <div className="text-xs font-medium text-ink-2 mb-1.5">HiGHS solver log</div>
          <pre className="text-[10.5px] leading-4 font-mono text-muted max-h-48 overflow-auto whitespace-pre-wrap">
            {lpLogs.map((l) => l.line).join("\n")}
          </pre>
        </div>
      )}

      {/* reports */}
      {result && result.constraints.length > 0 && (
        <div className="rounded-lg border border-hair bg-surface p-3 overflow-x-auto">
          <div className="text-xs font-medium text-ink-2 mb-2">
            Constraint report{" "}
            <span className="text-muted font-normal">— what&apos;s pinning the solution</span>
          </div>
          <table className="w-full text-[11px] table-fixed">
            <thead>
              <tr className="text-muted text-left">
                <th className="pr-2 pb-1 font-medium">constraint</th>
                <th className="pr-2 pb-1 font-medium text-right w-[17%]">lhs</th>
                <th className="pr-2 pb-1 font-medium text-right w-[17%]">rhs</th>
                <th className="pr-2 pb-1 font-medium text-right w-[15%]">slack</th>
                {result.constraints.some((c) => c.shadowPrice !== undefined) && (
                  <th className="pr-2 pb-1 font-medium text-right w-[16%]">shadow</th>
                )}
                <th className="pb-1 font-medium w-[70px]">status</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {result.constraints.map((c, i) => (
                <tr key={i} className="border-t border-hair">
                  <td className="pr-2 py-1 text-ink-2 truncate" title={c.label}>
                    {c.label}
                  </td>
                  <td className="pr-2 py-1 text-right text-ink truncate" title={String(c.lhs)}>
                    {fmt(c.lhs)}
                  </td>
                  <td className="pr-2 py-1 text-right text-ink truncate" title={String(c.rhs)}>
                    {fmt(c.rhs)}
                  </td>
                  <td className="pr-2 py-1 text-right text-ink truncate">{fmt(c.slack)}</td>
                  {result.constraints.some((x) => x.shadowPrice !== undefined) && (
                    <td className="pr-2 py-1 text-right text-ink truncate">
                      {c.shadowPrice !== undefined ? fmt(c.shadowPrice) : "—"}
                    </td>
                  )}
                  <td className="py-1 whitespace-nowrap">
                    {c.binding ? (
                      <span className="text-[10px] font-sans font-semibold uppercase" style={{ color: "var(--series-3)" }}>
                        ● binding
                      </span>
                    ) : (
                      <span className="text-[10px] font-sans text-muted uppercase">○ slack</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result && result.variables.length > 0 && (
        <div className="rounded-lg border border-hair bg-surface p-3 overflow-x-auto">
          <div className="text-xs font-medium text-ink-2 mb-2">Variables</div>
          <table className="w-full text-[11px] table-fixed">
            <thead>
              <tr className="text-muted text-left">
                <th className="pr-2 pb-1 font-medium w-[70px]">cell</th>
                <th className="pr-2 pb-1 font-medium text-right">value</th>
                {result.variables.some((v) => v.reducedCost !== undefined) && (
                  <th className="pr-2 pb-1 font-medium text-right">reduced cost</th>
                )}
                <th className="pb-1 font-medium w-[64px]">at bound</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {result.variables.map((v) => (
                <tr key={v.cell} className="border-t border-hair">
                  <td className="pr-2 py-1 text-ink-2">{v.cell}</td>
                  <td className="pr-2 py-1 text-right text-ink truncate" title={String(v.value)}>
                    {fmt(v.value)}
                  </td>
                  {result.variables.some((x) => x.reducedCost !== undefined) && (
                    <td className="pr-2 py-1 text-right text-ink truncate">
                      {v.reducedCost !== undefined ? fmt(v.reducedCost) : "—"}
                    </td>
                  )}
                  <td className="py-1 text-muted font-sans">{v.atBound ? "yes" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* actions */}
      {result && lastRunRecord && (
        <div className="flex gap-2 flex-wrap">
          <ActionBtn onClick={() => exportRunJson(lastRunRecord)}>Export JSON</ActionBtn>
          <ActionBtn onClick={() => exportTraceCsv(lastRunRecord)}>Trace CSV</ActionBtn>
          <ActionBtn onClick={() => exportSolutionCsv(lastRunRecord)}>Solution CSV</ActionBtn>
          {preRunValues && (
            <ActionBtn onClick={restoreOriginalValues}>Restore original values</ActionBtn>
          )}
        </div>
      )}
    </div>
  );
}

function ActionBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-xs px-3 py-1.5 rounded-md border border-hair text-ink-2 hover:text-ink hover:border-baseline"
    >
      {children}
    </button>
  );
}
