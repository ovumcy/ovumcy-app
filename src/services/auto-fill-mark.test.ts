import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import {
  buildSyncSnapshot,
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  restoreSyncSnapshot,
} from "../sync/sync-snapshot-service";
import { buildDayLogEdit } from "./day-log-edit-service";
import { clearDayLogEditorRecord, saveDayLogEdit } from "./day-log-editor-service";
import { buildLocalExportArtifact, loadLocalExportState } from "./export-service";
import { restoreFromJSONBackup } from "./import-service";
import { applyManualCycleStart } from "./manual-cycle-start-service";
import { planPeriodStartMove } from "./period-start-move-service";

// A day the auto-fill wrote names the ticked day it came from, and an un-tick
// takes back only the days that name it.

const NOW = new Date(2026, 2, 30, 12);

type Storage = ReturnType<typeof createVolatileWebAppStorage>;

const day = (date: string, fields: Partial<DayLogRecord> = {}): DayLogRecord => ({
  ...createEmptyDayLogRecord(date),
  ...fields,
});

const ticked = (date: string, fields: Partial<DayLogRecord> = {}) =>
  day(date, { isPeriod: true, ...fields });

const march = (dayOfMonth: number) => `2026-03-${String(dayOfMonth).padStart(2, "0")}`;

async function createStorage(profile: Partial<ProfileRecord> = {}): Promise<Storage> {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({
    ...createDefaultProfileRecord(),
    autoPeriodFill: true,
    periodLength: 5,
    ...profile,
  });
  return storage;
}

async function edit(storage: Storage, dayOfMonth: number, patch: Partial<DayLogRecord>) {
  const shown = await storage.readDayLogRecord(march(dayOfMonth));
  const result = await saveDayLogEdit(
    storage,
    buildDayLogEdit(shown, patch, storage.readLocalDataEpoch()),
    NOW,
  );
  expect(result.ok).toBe(true);
}

const tick = (storage: Storage, dayOfMonth: number) => edit(storage, dayOfMonth, { isPeriod: true });
const untick = (storage: Storage, dayOfMonth: number) =>
  edit(storage, dayOfMonth, { isPeriod: false });

async function rows(storage: Storage): Promise<DayLogRecord[]> {
  return storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31");
}

// The day of the month of every period day, with the day its mark names.
async function periodDays(storage: Storage): Promise<[number, number | null][]> {
  return (await rows(storage))
    .filter((record) => record.isPeriod)
    .map((record) => [
      Number(record.date.slice(-2)),
      record.autoFilledFrom ? Number(record.autoFilledFrom.slice(-2)) : null,
    ]);
}

async function exportJSON(storage: Storage): Promise<string> {
  const { state } = await loadLocalExportState(storage, NOW);
  const built = await buildLocalExportArtifact(storage, state, "json", NOW);
  if (!built.ok) {
    throw new Error("export failed");
  }
  return String(built.artifact.content);
}

async function throughBackup(source: Storage): Promise<Storage> {
  const target = createVolatileWebAppStorage();
  const result = await restoreFromJSONBackup(target, await exportJSON(source));
  expect(result).toMatchObject({ ok: true, outcome: { dayLogsUnrecognized: 0 } });
  return target;
}

async function throughSync(source: Storage): Promise<Storage> {
  const target = await createStorage();
  await restoreSyncSnapshot(
    target,
    decodeSyncSnapshot(encodeSyncSnapshot(await buildSyncSnapshot(source, NOW))),
    createDefaultSyncPreferencesRecord(),
    { sync: jest.fn().mockResolvedValue("scheduled") },
  );
  return target;
}

const stayingPut = async (source: Storage) => source;

describe.each([
  ["on the device that filled them", stayingPut],
  ["after a backup round trip", throughBackup],
  ["after a sync round trip", throughSync],
])("the days a tick filled, %s", (_name, carry) => {
  it("name the ticked day and go with its un-tick", async () => {
    const source = await createStorage();
    await tick(source, 10);

    const storage = await carry(source);
    expect(await periodDays(storage)).toEqual([[10, null], [11, 10], [12, 10], [13, 10], [14, 10]]);

    await untick(storage, 10);

    expect((await rows(storage)).map(({ date }) => date)).toEqual([march(10)]);
  });

  it("leave a day ticked by hand after them", async () => {
    const source = await createStorage({ periodLength: 3 });
    await tick(source, 10);
    await tick(source, 13);
    await tick(source, 14);

    const storage = await carry(source);
    await storage.writeProfileRecord({ ...(await storage.readProfileRecord()), periodLength: 7 });
    await untick(storage, 10);

    expect(await periodDays(storage)).toEqual([[13, null], [14, null]]);
  });

  it("leave a day ticked by hand between them, and stop there", async () => {
    const source = await createStorage();
    await tick(source, 10);
    await untick(source, 12);
    await tick(source, 12);

    const storage = await carry(source);
    await untick(storage, 10);

    expect(await periodDays(storage)).toEqual([[12, null], [13, 10], [14, 10]]);
  });

  it("keep a day edited since, and stop there", async () => {
    const source = await createStorage();
    await tick(source, 10);
    await edit(source, 12, { flow: "heavy" });

    const storage = await carry(source);
    await untick(storage, 10);

    expect(await periodDays(storage)).toEqual([[12, null], [13, 10], [14, 10]]);
    expect((await storage.readDayLogRecord(march(12))).flow).toBe("heavy");
  });

  it("belong each to its own tick where two fills touch", async () => {
    const source = await createStorage({ periodLength: 3 });
    await tick(source, 14);
    await tick(source, 12);
    const storage = await carry(source);
    expect(await periodDays(storage)).toEqual([
      [12, null],
      [13, 12],
      [14, null],
      [15, 14],
      [16, 14],
    ]);

    await untick(storage, 12);

    expect(await periodDays(storage)).toEqual([[14, null], [15, 14], [16, 14]]);

    await untick(storage, 14);

    expect(await periodDays(storage)).toEqual([]);
  });

  it("stay with their mark when the ticked day is cleared, and go once it is ticked and un-ticked again", async () => {
    const source = await createStorage();
    await tick(source, 10);
    await clearDayLogEditorRecord(source, march(10), NOW);

    const storage = await carry(source);
    await storage.writeProfileRecord({
      ...(await storage.readProfileRecord()),
      autoPeriodFill: true,
      periodLength: 5,
    });
    expect(await periodDays(storage)).toEqual([[11, 10], [12, 10], [13, 10], [14, 10]]);

    await tick(storage, 10);
    expect(await periodDays(storage)).toEqual([[10, null], [11, 10], [12, 10], [13, 10], [14, 10]]);

    await untick(storage, 10);
    expect(await periodDays(storage)).toEqual([]);
  });

  it("leave a day without the mark alone when the cleared day is ticked and un-ticked again", async () => {
    const source = await createStorage();
    await tick(source, 10);
    await edit(source, 13, { flow: "heavy" });
    await edit(source, 13, { flow: "none" });
    await clearDayLogEditorRecord(source, march(10), NOW);

    const storage = await carry(source);
    await storage.writeProfileRecord({
      ...(await storage.readProfileRecord()),
      autoPeriodFill: true,
      periodLength: 5,
    });
    await tick(storage, 10);
    await untick(storage, 10);

    expect(await periodDays(storage)).toEqual([[13, null], [14, 10]]);
  });
});

describe("a day the person made their own", () => {
  it.each([
    ["an entry taken off again", { flow: "heavy" as const }, { flow: "none" as const }],
    ["a tick taken off and put back", { isPeriod: false }, { isPeriod: true }],
    ["a note taken off again", { notes: "n" }, { notes: "" }],
  ])("stays after %s, bare as it is", async (_name, first, second) => {
    const storage = await createStorage();
    await tick(storage, 10);
    await edit(storage, 11, first);
    await edit(storage, 11, second);
    expect(await storage.readDayLogRecord(march(11))).toEqual(ticked(march(11)));

    await untick(storage, 10);

    expect((await storage.readDayLogRecord(march(11))).isPeriod).toBe(true);
  });

  it("stays when the edit and its reversal reach the row in one save", async () => {
    const storage = await createStorage();
    await tick(storage, 10);
    const shown = await storage.readDayLogRecord(march(11));

    const saved = await saveDayLogEdit(
      storage,
      {
        ...buildDayLogEdit(shown, { flow: "heavy" }, storage.readLocalDataEpoch()),
        scalars: { flow: "none" },
      },
      NOW,
    );

    expect(saved).toEqual({ ok: true, record: ticked(march(11)) });
  });

  it("stays when it was ticked before the fill reached it", async () => {
    const storage = await createStorage({ autoPeriodFill: false });
    await tick(storage, 12);
    await storage.writeProfileRecord({
      ...(await storage.readProfileRecord()),
      autoPeriodFill: true,
    });
    await tick(storage, 10);
    expect(await periodDays(storage)).toEqual([[10, null], [11, 10], [12, null], [13, 10], [14, 10]]);

    await untick(storage, 10);

    expect(await periodDays(storage)).toEqual([[12, null], [13, 10], [14, 10]]);
  });
});

describe("days without the mark", () => {
  it("stay after the un-tick of the day before them, as entered by hand", async () => {
    const storage = await createStorage();
    for (const date of [10, 11, 12]) {
      await storage.writeDayLogRecord(ticked(march(date)));
    }

    await untick(storage, 10);

    expect(await periodDays(storage)).toEqual([[11, null], [12, null]]);
  });

  it("stay after the restore of a file written before the mark", async () => {
    const source = await createStorage();
    await tick(source, 10);
    const file = JSON.parse(await exportJSON(source)) as { dayLogs: Partial<DayLogRecord>[] };
    file.dayLogs.forEach((record) => delete record.autoFilledFrom);
    const storage = createVolatileWebAppStorage();
    await restoreFromJSONBackup(storage, JSON.stringify(file));

    await untick(storage, 10);

    expect(await periodDays(storage)).toEqual([[11, null], [12, null], [13, null], [14, null]]);
  });

  it("stay after the restore of a version 4 sync snapshot", async () => {
    const source = await createStorage();
    await tick(source, 10);
    const snapshot = JSON.parse(
      new TextDecoder().decode(encodeSyncSnapshot(await buildSyncSnapshot(source, NOW))),
    ) as { schemaVersion: number; dayLogs: Partial<DayLogRecord>[] };
    snapshot.schemaVersion = 4;
    snapshot.dayLogs.forEach((record) => delete record.autoFilledFrom);
    const storage = await createStorage();
    await restoreSyncSnapshot(
      storage,
      decodeSyncSnapshot(new TextEncoder().encode(JSON.stringify(snapshot))),
      createDefaultSyncPreferencesRecord(),
      { sync: jest.fn().mockResolvedValue("scheduled") },
    );

    await untick(storage, 10);

    expect(await periodDays(storage)).toEqual([[11, null], [12, null], [13, null], [14, null]]);
  });
});

describe("a file whose mark cannot be true", () => {
  it.each([
    ["no date", "yesterday", 1],
    ["not text", 20260310, 1],
    ["the day itself", march(11), 0],
    ["a later day", march(12), 0],
    ["a later day behind a space", ` ${march(12)}`, 1],
    ["an earlier day with a space after it", `${march(10)} `, 1],
  ])("keeps the day without the mark: %s", async (_name, autoFilledFrom, unrecognized) => {
    const storage = await createStorage();

    const result = await restoreFromJSONBackup(
      storage,
      JSON.stringify({
        app: "ovumcy",
        formatVersion: 4,
        dayLogs: [{ ...ticked(march(11)), autoFilledFrom }],
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      outcome: { dayLogsAdded: 1, dayLogsRejected: 0, dayLogsUnrecognized: unrecognized },
    });
    expect(await rows(storage)).toEqual([ticked(march(11))]);
  });

  it("keeps a day that holds more than the period, without the mark", async () => {
    const storage = await createStorage();
    const noted = ticked(march(11), { notes: "kept" });

    await restoreFromJSONBackup(
      storage,
      JSON.stringify({
        app: "ovumcy",
        formatVersion: 4,
        dayLogs: [{ ...noted, autoFilledFrom: march(10) }],
      }),
    );

    expect(await rows(storage)).toEqual([noted]);
  });
});

describe("the other writers of a period run", () => {
  it("clearing the ticked day leaves the days it filled", async () => {
    const storage = await createStorage();
    await tick(storage, 10);

    await clearDayLogEditorRecord(storage, march(10), NOW);

    expect(await periodDays(storage)).toEqual([[11, 10], [12, 10], [13, 10], [14, 10]]);
  });

  async function markStart(storage: Storage, dayOfMonth: number) {
    const result = await applyManualCycleStart(storage, march(dayOfMonth), NOW, "en", {
      markUncertain: false,
      replaces: [],
    });
    expect(result.ok).toBe(true);
  }

  it("a manual cycle start marks the days it fills", async () => {
    const storage = await createStorage();
    await markStart(storage, 10);
    expect(await periodDays(storage)).toEqual([[10, null], [11, 10], [12, 10], [13, 10], [14, 10]]);
  });

  describe("a start moved in Settings", () => {
    async function moveStart(storage: Storage, from: number, to: number) {
      const profile = { ...(await storage.readProfileRecord()), lastPeriodStart: march(from) };
      await storage.commitDayLogChanges(
        planPeriodStartMove(
          profile,
          { ...profile, lastPeriodStart: march(to) },
          await rows(storage),
          NOW,
          march(from),
        ),
      );
    }

    it("fills the days both periods share again, from the new start", async () => {
      const storage = await createStorage();
      await markStart(storage, 10);

      await moveStart(storage, 10, 12);
      expect(await periodDays(storage)).toEqual([[12, null], [13, 12], [14, 12], [15, 12], [16, 12]]);

      await untick(storage, 12);
      expect(await periodDays(storage)).toEqual([]);
    });

    it("leaves one whole run behind each of two moves to an earlier date", async () => {
      const storage = await createStorage();
      await markStart(storage, 12);

      await moveStart(storage, 12, 10);
      expect(await periodDays(storage)).toEqual([[10, null], [11, 10], [12, 10], [13, 10], [14, 10]]);

      await moveStart(storage, 10, 3);
      expect(await periodDays(storage)).toEqual([[3, null], [4, 3], [5, 3], [6, 3], [7, 3]]);
      expect((await storage.readProfileRecord()).lastPeriodStart).toBe(march(3));
    });

    it("leaves one whole run behind when the first start is a plain tick", async () => {
      const storage = await createStorage();
      await tick(storage, 12);

      await moveStart(storage, 12, 10);
      expect(await periodDays(storage)).toEqual([[10, null], [11, 10], [12, 10], [13, 10], [14, 10]]);

      await moveStart(storage, 10, 3);
      expect(await periodDays(storage)).toEqual([[3, null], [4, 3], [5, 3], [6, 3], [7, 3]]);
      expect((await storage.readProfileRecord()).lastPeriodStart).toBe(march(3));
    });

    it("keeps a plain ticked start the new period does not reach", async () => {
      const storage = await createStorage({ periodLength: 3 });
      await tick(storage, 12);

      await moveStart(storage, 12, 3);

      expect(await periodDays(storage)).toEqual([[3, null], [4, 3], [5, 3], [12, null]]);
    });

    it("keeps bare days the person ticked after the old start", async () => {
      const storage = await createStorage({ periodLength: 3 });
      await markStart(storage, 10);
      await tick(storage, 13);
      await storage.writeProfileRecord({ ...(await storage.readProfileRecord()), periodLength: 5 });

      await moveStart(storage, 10, 20);

      expect(await periodDays(storage)).toEqual([
        [13, null],
        [20, null],
        [21, 20],
        [22, 20],
        [23, 20],
        [24, 20],
      ]);
    });

    it("keeps the days after the old start that carry no mark", async () => {
      const storage = await createStorage();
      await storage.writeDayLogRecord(ticked(march(10), { cycleStart: true }));
      await storage.writeDayLogRecord(ticked(march(11)));

      await moveStart(storage, 10, 20);

      expect((await periodDays(storage))[0]).toEqual([11, null]);
    });
  });
});

describe("the exported files", () => {
  it("name no ticked day before the range of the JSON file", async () => {
    const storage = await createStorage();
    await tick(storage, 10);
    await tick(storage, 20);
    const { state } = await loadLocalExportState(storage, NOW);
    const built = await buildLocalExportArtifact(
      storage,
      { ...state, values: { preset: "custom", fromDate: march(12), toDate: march(30) } },
      "json",
      NOW,
    );
    const { dayLogs } = JSON.parse(built.ok ? String(built.artifact.content) : "{}") as {
      dayLogs: DayLogRecord[];
    };

    expect(dayLogs.map(({ date, autoFilledFrom }) => [date, autoFilledFrom])).toEqual([
      [march(12), undefined],
      [march(13), undefined],
      [march(14), undefined],
      [march(20), undefined],
      ...[21, 22, 23, 24].map((date) => [march(date), march(20)]),
    ]);
  });

  it("carry the mark in the JSON backup only", async () => {
    const storage = await createStorage();
    await tick(storage, 10);
    const { state } = await loadLocalExportState(storage, NOW);
    const csv = await buildLocalExportArtifact(storage, state, "csv", NOW);

    expect(await exportJSON(storage)).toContain('"autoFilledFrom": "2026-03-10"');
    expect(csv.ok && String(csv.artifact.content)).not.toMatch(/fill/i);
  });
});

it("an un-tick clears the whole fill after the period length was shortened", async () => {
  const storage = await createStorage({ periodLength: 7 });
  await tick(storage, 10);
  await storage.updateProfileRecord((profile) => ({ ...profile, periodLength: 4 }));

  await untick(storage, 10);

  expect((await rows(storage)).filter((row) => row.isPeriod)).toEqual([]);
});
