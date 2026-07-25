// IndexedDB persistence for runs and saved sheets, via Dexie.

import Dexie, { Table } from "dexie";
import { CellMap, ModelConfig, RunRecord } from "./types";

export interface SavedSheet {
  id?: number;
  name: string;
  savedAt: number;
  cells: CellMap;
  config: ModelConfig;
}

class SolverDB extends Dexie {
  runs!: Table<RunRecord, number>;
  sheets!: Table<SavedSheet, number>;

  constructor() {
    super("solver-online");
    this.version(1).stores({
      runs: "++id, startedAt, engine, name, dataHash",
      sheets: "++id, name, savedAt",
    });
  }
}

export const db = new SolverDB();

export async function saveRun(record: RunRecord): Promise<number> {
  return db.runs.add(record);
}

export async function listRuns(): Promise<RunRecord[]> {
  return db.runs.orderBy("startedAt").reverse().toArray();
}

export async function deleteRun(id: number): Promise<void> {
  return db.runs.delete(id);
}

export async function getRun(id: number): Promise<RunRecord | undefined> {
  return db.runs.get(id);
}
