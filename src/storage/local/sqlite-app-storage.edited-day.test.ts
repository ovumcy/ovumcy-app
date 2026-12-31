import { createEmptyDayLogRecord, type DayLogRecord } from "../../models/day-log";
import { createNodeSqliteStorage } from "../../test/create-node-sqlite-storage";

// The engine itself resolves the conflict on the stored day here; a fake
// database that rebuilds the row from the parameters cannot show a column that
// the update leaves out.
describe("a stored day written again", () => {
  const first: DayLogRecord = {
    ...createEmptyDayLogRecord("2026-12-20"),
    isPeriod: true,
    flow: "medium",
    mood: 2,
    notes: "first",
  };
  const second: DayLogRecord = {
    ...createEmptyDayLogRecord("2026-12-20"),
    mood: 4,
    notes: "second",
    pregnancyTest: "positive",
  };

  it("holds the later values, also after a restart", async () => {
    const phone = createNodeSqliteStorage();
    try {
      await phone.storage.writeDayLogRecord(first);
      await expect(phone.storage.readDayLogRecord(first.date)).resolves.toEqual(first);

      await phone.storage.writeDayLogRecord(second);

      await expect(phone.storage.readDayLogRecord(first.date)).resolves.toEqual(second);
      await expect(phone.reopen().readDayLogRecord(first.date)).resolves.toEqual(second);
      expect(phone.rows("day_logs")).toHaveLength(1);
    } finally {
      phone.close();
    }
  });
});
