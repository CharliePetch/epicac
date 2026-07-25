"use client";

// Model configuration panel: objective, variables, constraints, engine +
// options — the Excel Solver dialog, reimagined as a persistent sidebar.

import React, { useState } from "react";
import { useApp } from "@/lib/store";
import { EngineType, Relation } from "@/lib/types";

const inputCls =
  "bg-surface-2 border border-hair rounded-md px-2 py-1 text-sm font-mono outline-none focus:border-[var(--accent)] text-ink w-full";
const labelCls = "text-[11px] uppercase tracking-wide text-muted font-medium";

const engines: { id: EngineType; name: string; blurb: string }[] = [
  { id: "lp", name: "Simplex LP", blurb: "Exact optimum for linear models (HiGHS). Supports int/bin. Milliseconds." },
  { id: "grg", name: "GRG Nonlinear", blurb: "Gradient descent for smooth nonlinear models, with multistart." },
  { id: "ga", name: "Evolutionary", blurb: "Genetic algorithm for anything — non-smooth, IF-laden, AllDifferent." },
];

const relations: Relation[] = ["<=", ">=", "=", "int", "bin", "dif"];

export default function ModelPanel() {
  const config = useApp((s) => s.config);
  const updateConfig = useApp((s) => s.updateConfig);
  const updateOptions = useApp((s) => s.updateOptions);
  const addConstraint = useApp((s) => s.addConstraint);
  const updateConstraint = useApp((s) => s.updateConstraint);
  const removeConstraint = useApp((s) => s.removeConstraint);
  const selection = useApp((s) => s.selection);
  const lints = useApp((s) => s.lints);
  const runPhase = useApp((s) => s.runPhase);
  const startRun = useApp((s) => s.startRun);
  const cancelRun = useApp((s) => s.cancelRun);
  const [showOptions, setShowOptions] = useState(false);

  const o = config.options;
  const hasErrors = lints.some((l) => l.level === "error");

  const UseSel = ({ onUse }: { onUse: (sel: string) => void }) => (
    <button
      type="button"
      disabled={!selection}
      onClick={() => selection && onUse(selection)}
      className="text-[11px] px-1.5 py-0.5 rounded border border-hair text-ink-2 hover:text-ink hover:border-baseline disabled:opacity-40 shrink-0"
      title="Use current grid selection"
    >
      use&nbsp;selection
    </button>
  );

  return (
    <div className="flex flex-col gap-4 p-4 overflow-y-auto h-full text-sm">
      {/* Objective */}
      <section className="flex flex-col gap-1.5">
        <div className={labelCls}>Objective</div>
        <div className="flex gap-1.5 items-center">
          <input
            className={inputCls}
            style={{ width: 90 }}
            placeholder="B10"
            value={config.objectiveCell}
            onChange={(e) => updateConfig({ objectiveCell: e.target.value })}
          />
          <UseSel onUse={(s) => updateConfig({ objectiveCell: s.split(":")[0] })} />
          <select
            className={inputCls}
            style={{ width: "auto" }}
            value={config.direction}
            onChange={(e) =>
              updateConfig({ direction: e.target.value as "max" | "min" | "target" })
            }
          >
            <option value="max">Maximize</option>
            <option value="min">Minimize</option>
            <option value="target">Value of</option>
          </select>
          {config.direction === "target" && (
            <input
              type="number"
              className={inputCls}
              style={{ width: 80 }}
              value={config.targetValue}
              onChange={(e) => updateConfig({ targetValue: Number(e.target.value) })}
            />
          )}
        </div>
      </section>

      {/* Variables */}
      <section className="flex flex-col gap-1.5">
        <div className={labelCls}>By changing variable cells</div>
        <div className="flex gap-1.5 items-center">
          <input
            className={inputCls}
            placeholder="B2:B7, D4"
            value={config.variableCells}
            onChange={(e) => updateConfig({ variableCells: e.target.value })}
          />
          <UseSel onUse={(s) => updateConfig({ variableCells: s })} />
        </div>
      </section>

      {/* Constraints */}
      <section className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <div className={labelCls}>Subject to constraints</div>
          <button
            type="button"
            onClick={() => addConstraint(selection ? { lhs: selection } : undefined)}
            className="text-[11px] px-2 py-0.5 rounded border border-hair text-ink-2 hover:text-ink hover:border-baseline"
          >
            + add
          </button>
        </div>
        <div className="flex flex-col gap-1">
          {config.constraints.length === 0 && (
            <div className="text-xs text-muted py-1">
              No constraints yet — e.g. D2:D4 ≤ F2:F4, or B2:B7 bin.
            </div>
          )}
          {config.constraints.map((c) => (
            <div key={c.id} className="flex gap-1 items-center">
              <input
                className={inputCls}
                placeholder="D2:D4"
                value={c.lhs}
                onChange={(e) => updateConstraint(c.id, { lhs: e.target.value })}
              />
              <select
                className={inputCls}
                style={{ width: 62, flexShrink: 0 }}
                value={c.rel}
                onChange={(e) => updateConstraint(c.id, { rel: e.target.value as Relation })}
              >
                {relations.map((r) => (
                  <option key={r} value={r}>
                    {r === "dif" ? "alldiff" : r}
                  </option>
                ))}
              </select>
              {c.rel !== "int" && c.rel !== "bin" && c.rel !== "dif" ? (
                <input
                  className={inputCls}
                  placeholder="F2:F4 or 100"
                  value={c.rhs}
                  onChange={(e) => updateConstraint(c.id, { rhs: e.target.value })}
                />
              ) : (
                <div className="w-full" />
              )}
              <button
                type="button"
                onClick={() => removeConstraint(c.id)}
                className="text-muted hover:text-crit px-1 shrink-0"
                aria-label="remove constraint"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-2 mt-1">
          <input
            type="checkbox"
            checked={config.assumeNonNegative}
            onChange={(e) => updateConfig({ assumeNonNegative: e.target.checked })}
          />
          Make unconstrained variables non-negative
        </label>
      </section>

      {/* Engine */}
      <section className="flex flex-col gap-1.5">
        <div className={labelCls}>Solving method</div>
        <div className="flex flex-col gap-1">
          {engines.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => updateConfig({ engine: e.id })}
              className={`text-left px-3 py-2 rounded-md border transition-colors ${
                config.engine === e.id
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-hair bg-surface hover:border-baseline"
              }`}
            >
              <div className="font-medium text-ink text-sm">{e.name}</div>
              <div className="text-xs text-muted">{e.blurb}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Options */}
      <section className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => setShowOptions(!showOptions)}
          className="text-left text-xs text-ink-2 hover:text-ink"
        >
          {showOptions ? "▾" : "▸"} Engine options
        </button>
        {showOptions && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 p-3 rounded-md border border-hair bg-surface">
            <Opt label="Time limit (s)" value={o.timeLimitSec} onChange={(v) => updateOptions({ timeLimitSec: v })} />
            <Opt label="Random seed" value={o.seed} onChange={(v) => updateOptions({ seed: Math.round(v) })} />
            {config.engine === "ga" && (
              <>
                <Opt label="Population" value={o.popSize} onChange={(v) => updateOptions({ popSize: Math.round(v) })} />
                <Opt label="Max generations" value={o.maxGens} onChange={(v) => updateOptions({ maxGens: Math.round(v) })} />
                <Opt label="Mutation rate" value={o.mutationRate} step={0.01} onChange={(v) => updateOptions({ mutationRate: v })} />
                <Opt label="Crossover rate" value={o.crossoverRate} step={0.05} onChange={(v) => updateOptions({ crossoverRate: v })} />
                <Opt label="Stagnation limit" value={o.stagnationLimit} onChange={(v) => updateOptions({ stagnationLimit: Math.round(v) })} />
                <Opt label="Keep top N" value={o.keepTop} onChange={(v) => updateOptions({ keepTop: Math.round(v) })} />
              </>
            )}
            {config.engine === "grg" && (
              <>
                <Opt label="Max iterations" value={o.maxIters} onChange={(v) => updateOptions({ maxIters: Math.round(v) })} />
                <Opt label="Multistart points" value={o.multistart} onChange={(v) => updateOptions({ multistart: Math.round(v) })} />
                <Opt label="Convergence tol" value={o.tolerance} step={1e-8} onChange={(v) => updateOptions({ tolerance: v })} />
              </>
            )}
            {config.engine === "lp" && (
              <Opt label="MIP gap" value={o.mipGap} step={1e-5} onChange={(v) => updateOptions({ mipGap: v })} />
            )}
          </div>
        )}
      </section>

      {/* Lints */}
      {lints.length > 0 && (
        <section className="flex flex-col gap-1">
          {lints.map((l, i) => (
            <div
              key={i}
              className={`text-xs px-2.5 py-1.5 rounded-md border ${
                l.level === "error"
                  ? "border-[var(--err-border)] text-[var(--err-text)] bg-[var(--err-bg)]"
                  : "border-[var(--warn-border)] text-[var(--warn-text)] bg-[var(--warn-bg)]"
              }`}
            >
              {l.level === "error" ? "✕ " : "⚠ "}
              {l.message}
            </div>
          ))}
        </section>
      )}

      {/* Solve */}
      <div className="mt-auto sticky bottom-0 pt-2 pb-1 bg-gradient-to-t from-[var(--page)] via-[var(--page)]">
        {runPhase === "running" ? (
          <button
            type="button"
            onClick={cancelRun}
            className="w-full py-2.5 rounded-md font-semibold border border-[var(--err-border)] text-[var(--err-text)] hover:bg-[var(--err-bg)]"
          >
            Stop solving
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void startRun()}
            disabled={hasErrors}
            className="w-full py-2.5 rounded-md font-semibold disabled:opacity-40"
            style={{ background: "var(--accent)", color: "var(--background)" }}
          >
            Solve
          </button>
        )}
      </div>
    </div>
  );
}

function Opt({
  label,
  value,
  onChange,
  step,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
}) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[11px] text-muted">{label}</span>
      <input
        type="number"
        step={step ?? 1}
        className={inputCls}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (!isNaN(v)) onChange(v);
        }}
      />
    </label>
  );
}
