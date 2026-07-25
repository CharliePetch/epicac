// Main-thread client for the solver worker. One job at a time; cancellation
// terminates the worker (WASM solves are synchronous inside it) and respawns
// on the next solve.

import { CompiledJob, SolveResult, TelemetryEvent, WorkerResponse } from "./types";

type Pending = {
  resolve: (r: SolveResult) => void;
  reject: (e: Error) => void;
  onEvent: (ev: TelemetryEvent) => void;
};

class SolverClient {
  private worker: Worker | null = null;
  private pending = new Map<number, Pending>();
  private readyPromise: Promise<void> | null = null;
  private readyResolve: (() => void) | null = null;

  private ensureWorker(): Promise<void> {
    if (this.worker && this.readyPromise) return this.readyPromise;
    this.worker = new Worker("/workers/solver.worker.js");
    this.readyPromise = new Promise((resolve) => {
      this.readyResolve = resolve;
    });
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      if (msg.type === "ready") {
        this.readyResolve?.();
        return;
      }
      const p = this.pending.get(msg.id);
      if (!p) return;
      if (msg.type === "event") {
        p.onEvent(msg.event);
      } else if (msg.type === "result") {
        this.pending.delete(msg.id);
        p.resolve(msg.result);
      } else if (msg.type === "error") {
        this.pending.delete(msg.id);
        p.reject(new Error(msg.message));
      }
    };
    this.worker.onerror = (e) => {
      const err = new Error(e.message || "solver worker crashed");
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
      this.worker?.terminate();
      this.worker = null;
      this.readyPromise = null;
    };
    return this.readyPromise;
  }

  async solve(job: CompiledJob, onEvent: (ev: TelemetryEvent) => void): Promise<SolveResult> {
    await this.ensureWorker();
    return new Promise<SolveResult>((resolve, reject) => {
      this.pending.set(job.id, { resolve, reject, onEvent });
      this.worker!.postMessage({ type: "solve", job });
    });
  }

  /** Hard-cancel the in-flight solve. */
  cancel() {
    const err = new Error("cancelled");
    for (const p of this.pending.values()) p.reject(err);
    this.pending.clear();
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
  }

  /** Warm the worker + WASM modules in the background. */
  prewarm() {
    void this.ensureWorker();
  }
}

export const solverClient = new SolverClient();
