import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { createInMemoryLocalDataKeyStore } from "../security/local-data-key-store";
import {
  createSQLiteAppStorage,
  type LocalAppDatabase,
} from "../storage/local/sqlite-app-storage";
import type { LocalAppStorage } from "../storage/local/storage-contract";

// The app's SQLite storage over a real SQLite engine in memory, so a rollback
// in a test is the engine's own. `failOn` makes every statement holding the
// text throw, as a full disk would; null clears it.
export function createNodeSqliteStorage(): {
  storage: LocalAppStorage;
  reopen: () => LocalAppStorage;
  failOn: (text: string | null) => void;
} {
  const engine = new DatabaseSync(":memory:");
  const localDataKeyStore = createInMemoryLocalDataKeyStore();
  let failing: string | null = null;
  // The engine's errors come from outside the test realm, where the storage's
  // `instanceof Error` does not hold; they are rethrown as this realm's.
  const run = <T>(source: string, task: () => T): T => {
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
  };
}
