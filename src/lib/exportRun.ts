// Run export: full-fidelity JSON, per-iteration CSV, and solution CSV.

import { GaGenEvent, GrgIterEvent, RunRecord } from "./types";

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function slug(r: RunRecord): string {
  return `${r.engine}-run-${new Date(r.startedAt).toISOString().replace(/[:.]/g, "-")}`;
}

export function exportRunJson(r: RunRecord) {
  download(`${slug(r)}.json`, JSON.stringify(r, null, 2), "application/json");
}

export function exportTraceCsv(r: RunRecord) {
  const rows: string[] = [];
  if (r.engine === "ga") {
    rows.push("gen,best,mean,worst,diversity,feasibleFrac,bestViolation,stagnation,elapsedMs");
    for (const e of r.events) {
      if (e.type !== "gen") continue;
      const g = e as GaGenEvent;
      rows.push(
        [g.gen, g.best, g.mean, g.worst, g.diversity, g.feasibleFrac, g.bestViolation, g.stagnation, g.elapsedMs].join(",")
      );
    }
  } else if (r.engine === "grg") {
    rows.push("iter,restart,mu,f,violation,gradNorm,step,evals,elapsedMs");
    for (const e of r.events) {
      if (e.type !== "iter") continue;
      const g = e as GrgIterEvent;
      rows.push([g.iter, g.restart, g.mu, g.f, g.violation, g.gradNorm, g.step, g.evals, g.elapsedMs].join(","));
    }
  } else {
    rows.push("elapsedMs,line");
    for (const e of r.events) {
      if (e.type === "log") rows.push(`${e.elapsedMs},"${e.line.replace(/"/g, '""')}"`);
    }
  }
  download(`${slug(r)}-trace.csv`, rows.join("\n"), "text/csv");
}

export function exportSolutionCsv(r: RunRecord) {
  const rows: string[] = ["cell,value,reducedCost,atBound"];
  for (const v of r.result.variables) {
    rows.push([v.cell, v.value, v.reducedCost ?? "", v.atBound ? 1 : 0].join(","));
  }
  rows.push("");
  rows.push("constraint,lhs,rel,rhs,slack,binding,shadowPrice");
  for (const c of r.result.constraints) {
    rows.push([`"${c.label}"`, c.lhs, `"${c.rel}"`, c.rhs, c.slack, c.binding ? 1 : 0, c.shadowPrice ?? ""].join(","));
  }
  download(`${slug(r)}-solution.csv`, rows.join("\n"), "text/csv");
}
