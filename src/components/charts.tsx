"use client";

// Shared chart components (recharts), styled to the validated dark palette:
// thin marks, hairline grid, muted ink, crosshair tooltips.

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/lib/theme";

// Recharts writes SVG presentation attributes, which can't resolve CSS
// variables — so charts take concrete per-mode colors from this hook.
// Series steps are the validated categorical palette for each surface.
export interface ChartTheme {
  series: string[];
  grid: string;
  axis: string;
  baseline: string;
  tooltipBg: string;
  tooltipBorder: string;
  cursor: string;
  label: string;
}

const DARK: ChartTheme = {
  series: ["#3987e5", "#008300", "#d55181", "#c98500", "#199e70", "#d95926"],
  grid: "#242928",
  axis: "#8f9894",
  baseline: "#313736",
  tooltipBg: "#1d2221",
  tooltipBorder: "#242928",
  cursor: "#9aa3a1",
  label: "#c2c8c6",
};

const LIGHT: ChartTheme = {
  series: ["#2a78d6", "#008300", "#e87ba4", "#eda100", "#1baf7a", "#eb6834"],
  grid: "#e1e0d9",
  axis: "#898781",
  baseline: "#c3c2b7",
  tooltipBg: "#ffffff",
  tooltipBorder: "#e7e5e0",
  cursor: "#6b7075",
  label: "#44494c",
};

export function useChartTheme(): ChartTheme {
  const resolved = useTheme((s) => s.resolved);
  return resolved === "dark" ? DARK : LIGHT;
}

export function ChartCard({
  title,
  children,
  height = 180,
  legend,
}: {
  title: string;
  children: React.ReactElement;
  height?: number;
  legend?: { label: string; color: string }[];
}) {
  return (
    <div className="rounded-lg border border-hair bg-surface p-3">
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs font-medium text-ink-2">{title}</div>
        {legend && legend.length > 1 && (
          <div className="flex gap-3">
            {legend.map((l) => (
              <span key={l.label} className="flex items-center gap-1.5 text-[11px] text-ink-2">
                <span className="inline-block w-3 h-0.5 rounded" style={{ background: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
        )}
      </div>
      <div style={{ height }}>{children}</div>
    </div>
  );
}

function ChartTooltip({
  active,
  payload,
  label,
  xLabel,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: number | string;
  xLabel?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-hair bg-surface-2 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="text-muted mb-0.5">
        {xLabel ?? "x"} {label}
      </div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-1.5 text-ink-2">
          <span className="inline-block w-2 h-2 rounded-full" style={{ background: p.color }} />
          <span>{p.name}:</span>
          <span className="text-ink font-mono">{fmt(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function fmt(v: number): string {
  if (v === null || v === undefined || isNaN(v)) return "—";
  if (v !== 0 && (Math.abs(v) >= 1e7 || Math.abs(v) < 1e-4)) return v.toExponential(3);
  if (Number.isInteger(v)) return String(v);
  return v.toPrecision(6).replace(/\.?0+$/, "");
}

const axisProps = (t: ChartTheme) => ({
  stroke: t.baseline,
  tick: { fill: t.axis, fontSize: 10 },
  tickLine: false as const,
});

export function TelemetryLineChart({
  data,
  xKey,
  series,
  xLabel,
  logY,
}: {
  data: Record<string, number>[];
  xKey: string;
  series: { key: string; label: string; color: string }[];
  xLabel: string;
  logY?: boolean;
}) {
  const t = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={t.grid} strokeWidth={1} vertical={false} />
        <XAxis dataKey={xKey} {...axisProps(t)} minTickGap={40} />
        <YAxis
          {...axisProps(t)}
          width={54}
          scale={logY ? "log" : "auto"}
          domain={logY ? ["auto", "auto"] : undefined}
          allowDataOverflow={logY}
          tickFormatter={(v: number) => compact(v)}
        />
        <Tooltip
          content={<ChartTooltip xLabel={xLabel} />}
          cursor={{ stroke: t.cursor, strokeWidth: 1, strokeDasharray: "3 3" }}
          isAnimationActive={false}
        />
        {series.map((s) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label}
            stroke={s.color}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function HistogramChart({
  data,
  color,
  xLabel,
}: {
  data: { bin: string; count: number }[];
  color?: string;
  xLabel?: string;
}) {
  const t = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
        <CartesianGrid stroke={t.grid} strokeWidth={1} vertical={false} />
        <XAxis dataKey="bin" {...axisProps(t)} interval="preserveStartEnd" minTickGap={30} />
        <YAxis {...axisProps(t)} width={40} allowDecimals={false} tickFormatter={(v: number) => compact(v)} />
        <Tooltip
          content={<ChartTooltip xLabel={xLabel ?? "bin"} />}
          cursor={{ fill: "rgba(127,127,127,0.06)" }}
          isAnimationActive={false}
        />
        <Bar
          dataKey="count"
          name="count"
          fill={color ?? t.series[0]}
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function FrequencyBarChart({
  data,
  color,
}: {
  data: { name: string; freq: number }[];
  color?: string;
}) {
  const t = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 36, bottom: 0, left: 8 }}
        barCategoryGap={2}
      >
        <CartesianGrid stroke={t.grid} strokeWidth={1} horizontal={false} />
        <XAxis type="number" domain={[0, 1]} {...axisProps(t)} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} />
        <YAxis type="category" dataKey="name" {...axisProps(t)} width={52} />
        <Tooltip
          content={<ChartTooltip xLabel="cell" />}
          cursor={{ fill: "rgba(127,127,127,0.06)" }}
          isAnimationActive={false}
        />
        <Bar
          dataKey="freq"
          name="in top solutions"
          fill={color ?? t.series[0]}
          radius={[0, 4, 4, 0]}
          isAnimationActive={false}
          label={{
            position: "right",
            fill: t.label,
            fontSize: 10,
            formatter: (v: React.ReactNode) => `${Math.round(Number(v) * 100)}%`,
          }}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

function compact(v: number): string {
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toPrecision(3) + "B";
  if (a >= 1e6) return (v / 1e6).toPrecision(3) + "M";
  if (a >= 1e4) return (v / 1e3).toPrecision(3) + "k";
  if (a < 1e-3) return v.toExponential(1);
  return String(Math.round(v * 1000) / 1000);
}
