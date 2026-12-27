import { copyFileSync, existsSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { createInMemoryLocalDataKeyStore } from "../security/local-data-key-store";
import {
  createSQLiteAppStorage,
  type LocalAppDatabase,
} from "../storage/local/sqlite-app-storage";
import type { LocalAppStorage } from "../storage/local/storage-contract";

// The app's SQLite storage over a real SQLite engine, so a rollback in a test is
// the engine's own. `failOn` makes every statement holding the text throw, as a
// full disk would; null clears it. With a file path, `killOn` copies the
// database files right before the statement runs: what a kill at that instant
// leaves on disk, opened by `reopenKilled`.
export function createNodeSqliteStorage(
  path = ":memory:",
  localDataKeyStore = createInMemoryLocalDataKeyStore(),
): {
  storage: LocalAppStorage;
  reopen: () => LocalAppStorage;
  failOn: (text: string | null) => void;
  killOn: (text: string) => void;
  reopenKilled: () => ReturnType<typeof createNodeSqliteStorage>;
  // Past the storage: what a damaged or foreign file holds.
  exec: (statement: string) => void;
  rows: (table: string) => Record<string, unknown>[];
  close: () => void;
} {
  const engine = new DatabaseSync(path);
  // A small cache spills an open transaction to the file, as a large one does.
  engine.exec("PRAGMA cache_size = 2;");
  const killedPath = `${path}.killed`;
  let failing: string | null = null;
  let killing: string | null = null;
  // The engine's errors come from outside the test realm, where the storage's
  // `instanceof Error` does not hold; they are rethrown as this realm's.
  const run = <T>(source: string, task: () => T): T => {
    if (killing !== null && source.includes(killing)) {
      killing = null;
      for (const suffix of ["", "-journal", "-wal"]) {
        if (existsSync(path + suffix)) {
          copyFileSync(path + suffix, killedPath + suffix);
        }
      }
    }
    if (failing !== null && source.includes(failing)) {
      throw new Error("disk full");
    }
    try {
      return task();
    } catch (error) {
      throw new Error(String((error as { message?: unknown }).message));
    }
  };
  const database: LocalAppDatabase = {
    async execAsync(source) {
      run(source, () => engine.exec(source));
    },
    async getFirstAsync<T>(source: string, ...params: unknown[]) {
      return run(
        source,
        () => (engine.prepare(source).get(...(params as SQLInputValue[])) ?? null) as T | null,
      );
    },
    async getAllAsync<T>(source: string, ...params: unknown[]) {
      return run(source, () => engine.prepare(source).all(...(params as SQLInputValue[])) as T[]);
    },
    async runAsync(source, ...params) {
      return run(source, () => engine.prepare(source).run(...(params as SQLInputValue[])));
    },
  };
  const open = () =>
    createSQLiteAppStorage({
      localDataKeyStore,
      openDatabase: async () => database,
    });
  return {
    storage: open(),
    reopen: open,
    failOn(text) {
      failing = text;
    },
    killOn(text) {
      killing = text;
    },
    reopenKilled: () => createNodeSqliteStorage(killedPath, localDataKeyStore),
    exec: (statement) => engine.exec(statement),
    rows: (table) => engine.prepare(`SELECT * FROM ${table}`).all(),
    close: () => engine.close(),
  };
}
