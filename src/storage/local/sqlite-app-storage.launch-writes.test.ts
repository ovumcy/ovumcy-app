import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createEmptyDayLogRecord } from "../../models/day-log";
import { createNodeSqliteStorage } from "../../test/create-node-sqlite-storage";

const day = { ...createEmptyDayLogRecord("2026-12-20"), mood: 3 };

describe("a launch with full storage", () => {
  it("changes no byte of the database when there is nothing to repair", async () => {
    const directory = mkdtempSync(join(tmpdir(), "launch-writes-"));
    const path = join(directory, "diary.db");
    const phone = createNodeSqliteStorage(path);
    try {
      await phone.storage.writeDayLogRecord(day);
      const before = readFileSync(path);

      const reopened = phone.reopen();
      await expect(reopened.readDayLogRecord(day.date)).resolves.toMatchObject({ mood: 3 });
      await reopened.readBootstrapState();
      await reopened.readProfileRecord();
      await reopened.readSyncPreferencesRecord();

      expect(readFileSync(path).equals(before)).toBe(true);
    } finally {
      phone.close();
      rmSync(directory, { recursive: true });
    }
  });

  it.each(["INSERT ", "DELETE ", "PRAGMA user_version"])(
    "reads the diary while the database refuses %s",
    async (refused) => {
      const phone = createNodeSqliteStorage();
      await phone.storage.writeDayLogRecord(day);
      phone.failOn(refused === "INSERT " ? "INSERT INTO" : refused);

      await expect(phone.reopen().readDayLogRecord(day.date)).resolves.toMatchObject({ mood: 3 });
    },
  );

  it("keeps the key and the diary when a needed write is refused, and opens once there is room", async () => {
    const phone = createNodeSqliteStorage();
    await phone.storage.writeDayLogRecord(day);
    phone.failOn("CREATE TABLE IF NOT EXISTS day_logs");
    await expect(phone.reopen().readDayLogRecord(day.date)).rejects.toThrow("disk full");

    phone.failOn(null);
    await expect(phone.reopen().readDayLogRecord(day.date)).resolves.toMatchObject({ mood: 3 });
  });
});
