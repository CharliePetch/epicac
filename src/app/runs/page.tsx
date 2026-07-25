"use client";

// Run history: every solve is persisted locally (IndexedDB). Select runs to
// overlay their convergence and compare configurations side by side.

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { deleteRun, listRuns } from "@/lib/db";
import { GaGenEvent, GrgIterEvent, RunRecord } from "@/lib/types";
import { fmt, useChartTheme } from "@/components/charts";
import InsightsPanel from "@/components/InsightsPanel";
import { exportRunJson, exportTraceCsv } from "@/lib/exportRun";
import { useApp } from "@/lib/store";
import { useRouter } from "next/navigation";

export default function RunsPage() {
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [inspecting, setInspecting] = useState<RunRecord | null>(null);
  const loadSheet = useApp((s) => s.loadSheet);
  const router = useRouter();
  const chartT = useChartTheme();
  const SERIES = chartT.series;

  const refresh = () => {
    void listRuns().then(setRuns);
  };
  useEffect(refresh, []);

  const toggle = (id: number) => {
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? s : [...s, id]
    );
  };

  const selectedRuns = useMemo(
    () => selected.map((id) => runs.find((r) => r.id === id)).filter(Boolean) as RunRecord[],
    [selected, runs]
  );

  const overlaySeries = useMemo(
    () =>
      selectedRuns.map((r, i) => ({
        run: r,
        color: SERIES[i % SERIES.length],
        label: `#${r.id} ${r.engine.toUpperCase()}`,
        data: convergence(r),
      })),
    [selectedRuns]
  );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="max-w-6xl mx-auto p-6 flex flex-col gap-5">
        <div>
          <h1 className="text-xl font-semibold">Runs</h1>
          <p className="text-sm text-muted mt-1">
            Every solve is stored locally in your browser. Select up to four to overlay their
            convergence — same model, different configs, one picture.
          </p>
        </div>

        {runs.length === 0 && (
          <div className="text-sm text-muted border border-hair rounded-lg p-8 text-center bg-surface">
            No runs yet — <Link href="/" className="text-accent underline">solve something</Link> first.
          </div>
        )}

        {overlaySeries.length > 0 && (
          <div className="rounded-lg border border-hair bg-surface p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-medium text-ink-2">
                Convergence overlay — best objective vs. time
              </div>
              <div className="flex gap-3">
                {overlaySeries.map((s) => (
                  <span key={s.label} className="flex items-center gap-1.5 text-[11px] text-ink-2">
                    <span className="inline-block w-3 h-0.5 rounded" style={{ background: s.color }} />
                    {s.label}
                  </span>
                ))}
              </div>
            </div>
            <div style={{ height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart margin={{ top: 6, right: 12, bottom: 4, left: 0 }}>
                  <CartesianGrid stroke={chartT.grid} vertical={false} />
                  <XAxis
                    dataKey="t"
                    type="number"
                    domain={[0, "auto"]}
                    stroke={chartT.baseline}
                    tick={{ fill: chartT.axis, fontSize: 10 }}
                    tickLine={false}
                    tickFormatter={(v: number) => `${(v / 1000).toFixed(1)}s`}
                    label={{ value: "elapsed", position: "insideBottomRight", fill: chartT.axis, fontSize: 10, dy: 8 }}
                  />
                  <YAxis
                    stroke={chartT.baseline}
                    tick={{ fill: chartT.axis, fontSize: 10 }}
                    tickLine={false}
                    width={60}
                    domain={["auto", "auto"]}
                    tickFormatter={(v: number) => fmt(v)}
                  />
                  <Tooltip
                    isAnimationActive={false}
                    cursor={{ stroke: chartT.cursor, strokeWidth: 1, strokeDasharray: "3 3" }}
                    contentStyle={{
                      background: chartT.tooltipBg,
                      border: `1px solid ${chartT.tooltipBorder}`,
                      borderRadius: 6,
                      fontSize: 11,
                    }}
                    labelFormatter={(v) => `${(Number(v) / 1000).toFixed(2)}s`}
                    formatter={(value) => fmt(Number(value))}
                  />
                  {overlaySeries.map((s) => (
                    <Line
                      key={s.label}
                      data={s.data}
                      dataKey="best"
                      name={s.label}
                      stroke={s.color}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {selectedRuns.length > 1 && <ConfigComparison runs={selectedRuns} />}

        {runs.length > 0 && (
          <div className="rounded-lg border border-hair bg-surface overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-muted text-left border-b border-hair">
                  <th className="px-3 py-2 font-medium w-8"></th>
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">when</th>
                  <th className="px-3 py-2 font-medium">engine</th>
                  <th className="px-3 py-2 font-medium">objective</th>
                  <th className="px-3 py-2 font-medium text-right">result</th>
                  <th className="px-3 py-2 font-medium">status</th>
                  <th className="px-3 py-2 font-medium text-right">time</th>
                  <th className="px-3 py-2 font-medium text-right">actions</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b border-hair last:border-0 hover:bg-surface-2">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selected.includes(r.id!)}
                        onChange={() => toggle(r.id!)}
                      />
                    </td>
                    <td className="px-3 py-2 text-muted font-mono">{r.id}</td>
                    <td className="px-3 py-2 text-ink-2 whitespace-nowrap">
                      {new Date(r.startedAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-surface-2 border border-hair text-ink-2">
                        {r.engine.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-ink-2 font-mono">
                      {r.model.direction} {r.model.objectiveCell}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-ink">
                      {fmt(r.result.objective)}
                    </td>
                    <td className="px-3 py-2">
                      <span style={{ color: r.result.feasible ? "var(--good)" : "var(--critical)" }}>
                        {r.result.status}
                      </span>
                      <span className="text-muted"> · {r.result.reason.replaceAll("_", " ")}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-ink-2">
                      {(r.result.elapsedMs / 1000).toFixed(2)}s
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <RowBtn onClick={() => setInspecting(inspecting?.id === r.id ? null : r)}>
                        {inspecting?.id === r.id ? "close" : "insights"}
                      </RowBtn>
                      <RowBtn
                        onClick={() => {
                          loadSheet(r.cells, r.model);
                          router.push("/");
                        }}
                      >
                        reopen
                      </RowBtn>
                      <RowBtn onClick={() => exportRunJson(r)}>json</RowBtn>
                      <RowBtn onClick={() => exportTraceCsv(r)}>csv</RowBtn>
                      <RowBtn
                        danger
                        onClick={() => {
                          void deleteRun(r.id!).then(refresh);
                          setSelected((s) => s.filter((x) => x !== r.id));
                          if (inspecting?.id === r.id) setInspecting(null);
                        }}
                      >
                        delete
                      </RowBtn>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {inspecting && (
          <div className="rounded-lg border border-hair bg-page">
            <div className="px-4 pt-3 text-sm font-medium text-ink">
              Insights — run #{inspecting.id}
            </div>
            <InsightsPanel runOverride={inspecting} />
          </div>
        )}
      </div>
    </div>
  );
}

function RowBtn({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`ml-1 px-1.5 py-0.5 rounded border border-hair text-[11px] ${
        danger ? "text-muted hover:text-[var(--err-text)] hover:border-[var(--err-border)]" : "text-ink-2 hover:text-ink hover:border-baseline"
      }`}
    >
      {children}
    </button>
  );
}

function ConfigComparison({ runs }: { runs: RunRecord[] }) {
  const SERIES = useChartTheme().series;
  const rows: { label: string; get: (r: RunRecord) => string }[] = [
    { label: "engine", get: (r) => r.engine.toUpperCase() },
    { label: "objective", get: (r) => `${r.model.direction} ${r.model.objectiveCell}` },
    { label: "variables", get: (r) => String(r.variableCells.length) },
    { label: "constraints", get: (r) => String(r.model.constraints.length) },
    { label: "seed", get: (r) => String(r.model.options.seed) },
    { label: "population", get: (r) => (r.engine === "ga" ? String(r.model.options.popSize) : "—") },
    { label: "mutation", get: (r) => (r.engine === "ga" ? String(r.model.options.mutationRate) : "—") },
    { label: "crossover", get: (r) => (r.engine === "ga" ? String(r.model.options.crossoverRate) : "—") },
    { label: "multistart", get: (r) => (r.engine === "grg" ? String(r.model.options.multistart) : "—") },
    { label: "final objective", get: (r) => fmt(r.result.objective) },
    { label: "termination", get: (r) => r.result.reason.replaceAll("_", " ") },
    { label: "same data?", get: (r) => r.dataHash },
  ];
  return (
    <div className="rounded-lg border border-hair bg-surface p-4 overflow-x-auto">
      <div className="text-sm font-medium text-ink-2 mb-2">Config comparison</div>
      <table className="text-xs w-full">
        <thead>
          <tr className="text-muted text-left">
            <th className="pr-4 pb-1 font-medium"></th>
            {runs.map((r, i) => (
              <th key={r.id} className="pr-4 pb-1 font-medium" style={{ color: SERIES[i % SERIES.length] }}>
                #{r.id}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono">
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-hair">
              <td className="pr-4 py-1 text-muted font-sans">{row.label}</td>
              {runs.map((r) => (
                <td key={r.id} className="pr-4 py-1 text-ink-2">
                  {row.get(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function convergence(r: RunRecord): { t: number; best: number }[] {
  if (r.engine === "ga") {
    return r.events
      .filter((e): e is GaGenEvent => e.type === "gen")
      .map((e) => ({ t: e.elapsedMs, best: e.best }));
  }
  if (r.engine === "grg") {
    return r.events
      .filter((e): e is GrgIterEvent => e.type === "iter")
      .map((e) => ({ t: e.elapsedMs, best: e.f }));
  }
  // LP: single point at completion
  return [
    { t: 0, best: r.result.objective },
    { t: r.result.elapsedMs, best: r.result.objective },
  ];
}
