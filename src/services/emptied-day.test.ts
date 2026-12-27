import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { ExportBackupEnvelope } from "../models/export";
import { createDefaultProfileRecord } from "../models/profile";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  buildSyncSnapshot,
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  restoreSyncSnapshot,
} from "../sync/sync-snapshot-service";
import { buildNextDayLogRecordPatch, buildDayLogEdit } from "./day-log-edit-service";
import { clearDayLogEditorRecord, saveDayLogEdit } from "./day-log-editor-service";
import { buildLocalExportArtifact, loadLocalExportState } from "./export-service";
import { importBackupEnvelope } from "./import-service";

// A day the person emptied keeps an empty row, which an import leaves alone; a
// day the app filled and took back, or one that never held anything, keeps none.

const NOW = new Date(2026, 2, 30, 12);
const SECRET = "written before the day was cleared";

type Storage = ReturnType<typeof createVolatileWebAppStorage>;

const day = (date: string, fields: Partial<DayLogRecord> = {}): DayLogRecord => ({
  ...createEmptyDayLogRecord(date),
  ...fields,
});

async function createStorage(...records: DayLogRecord[]): Promise<Storage> {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({
    ...createDefaultProfileRecord(),
    autoPeriodFill: true,
    periodLength: 5,
  });
  for (const record of records) {
    await storage.writeDayLogRecord(record);
  }
  return storage;
}

async function edit(storage: Storage, date: string, patch: Partial<DayLogRecord>) {
  const shown = await storage.readDayLogRecord(date);
  const result = await saveDayLogEdit(
    storage,
    buildDayLogEdit(
      shown,
      buildNextDayLogRecordPatch(shown, patch),
      storage.readLocalDataEpoch(),
    ),
    NOW,
  );
  expect(result.ok).toBe(true);
}

async function storedDates(storage: Storage): Promise<string[]> {
  return (await storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31")).map(
    (record) => record.date,
  );
}

const copyOf = (...dayLogs: DayLogRecord[]) =>
  ({ dayLogs, symptoms: [] }) as unknown as ExportBackupEnvelope;

const FILLED = ["2026-03-10", "2026-03-11", "2026-03-12", "2026-03-13", "2026-03-14"];

describe("an un-ticked period start", () => {
  it("stays stored empty, while the days the app filled are as if never opened", async () => {
    const storage = await createStorage();
    await edit(storage, "2026-03-10", { isPeriod: true });
    expect(await storedDates(storage)).toEqual(FILLED);

    await edit(storage, "2026-03-10", { isPeriod: false });

    expect(await storedDates(storage)).toEqual(["2026-03-10"]);
    expect(await storage.readStoredDayLogRecord("2026-03-10")).toEqual(day("2026-03-10"));
  });

  it("keeps a filled day that holds anything else, and the days after it", async () => {
    const storage = await createStorage(
      day("2026-03-10", { isPeriod: true }),
      day("2026-03-11", { isPeriod: true, autoFilledFrom: "2026-03-10" }),
      day("2026-03-12", { isPeriod: true, mood: 3 }),
      day("2026-03-13", { isPeriod: true, autoFilledFrom: "2026-03-10" }),
    );

    await edit(storage, "2026-03-10", { isPeriod: false });

    expect(await storedDates(storage)).toEqual(["2026-03-10", "2026-03-12", "2026-03-13"]);
  });

  it("gets the filled days back from a copy, but not the day itself", async () => {
    const storage = await createStorage();
    await edit(storage, "2026-03-10", { isPeriod: true });
    await edit(storage, "2026-03-10", { isPeriod: false });

    const outcome = await importBackupEnvelope(
      storage,
      copyOf(...FILLED.map((date) => day(date, { isPeriod: true }))),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 4, dayLogsSkipped: 1 });
    expect((await storage.readDayLogRecord("2026-03-10")).isPeriod).toBe(false);
    expect((await storage.readDayLogRecord("2026-03-11")).isPeriod).toBe(true);
  });

  it("is filled again when the day before it is ticked", async () => {
    const storage = await createStorage();
    await edit(storage, "2026-03-10", { isPeriod: true });
    await edit(storage, "2026-03-10", { isPeriod: false });

    await edit(storage, "2026-03-09", { isPeriod: true });

    expect((await storage.readDayLogRecord("2026-03-10")).isPeriod).toBe(true);
  });
});

describe("a day that never held anything", () => {
  it("is not stored by an edit taken back before it was saved", async () => {
    const storage = await createStorage();

    const shown = day("2026-03-10");
    const result = await saveDayLogEdit(
      storage,
      {
        ...buildDayLogEdit(shown, { ...shown, mood: 2 }, storage.readLocalDataEpoch()),
        scalars: { mood: 0 },
      },
      NOW,
    );

    expect(result).toEqual({ ok: true, record: shown });
    expect(await storedDates(storage)).toEqual([]);
  });

  it("is not stored by clearing it", async () => {
    const storage = await createStorage();

    expect(await clearDayLogEditorRecord(storage, "2026-03-10", NOW)).toEqual({
      ok: true,
      record: day("2026-03-10"),
    });

    expect(await storedDates(storage)).toEqual([]);
  });

  it("is stored empty once something saved on it was taken off", async () => {
    const storage = await createStorage();
    await edit(storage, "2026-03-10", { notes: SECRET });
    await edit(storage, "2026-03-10", { notes: "" });

    expect(await storage.readStoredDayLogRecord("2026-03-10")).toEqual(day("2026-03-10"));
  });
});

describe("a cleared day", () => {
  const full = day("2026-03-10", {
    isPeriod: true,
    cycleStart: true,
    flow: "heavy",
    mood: 4,
    bbt: 36.6,
    bbtTime: "07:10",
    bbtSite: "oral",
    bbtExcluded: true,
    newThermometer: true,
    cervicalMucus: "creamy",
    lhTest: "peak",
    cycleFactorKeys: ["stress"],
    notes: SECRET,
    weightKg: 61,
    bpSystolic: 120,
    bpDiastolic: 80,
  });

  async function clearFullDay(...others: DayLogRecord[]) {
    const storage = await createStorage(full, ...others);
    await clearDayLogEditorRecord(storage, full.date, NOW);
    return storage;
  }

  it("keeps an empty row with nothing of the day in it", async () => {
    const storage = await clearFullDay();

    expect(await storage.readStoredDayLogRecord(full.date)).toEqual(day(full.date));
  });

  it("stays empty when an older copy is imported", async () => {
    const storage = await clearFullDay();

    const outcome = await importBackupEnvelope(storage, copyOf(full, day("2026-03-20", { mood: 2 })));

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 1 });
    expect(await storage.readDayLogRecord(full.date)).toEqual(day(full.date));
  });

  it("comes back from a copy after all data was cleared", async () => {
    const storage = await clearFullDay();
    await storage.clearAllLocalData();

    const outcome = await importBackupEnvelope(storage, copyOf(full));

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 0 });
  });

  it("is no recorded day in a summary or a file", async () => {
    const storage = await clearFullDay(day("2026-03-20", { mood: 2 }));
    const { state } = await loadLocalExportState(storage, NOW);

    expect(state.availableSummary).toEqual({
      totalEntries: 1,
      hasData: true,
      dateFrom: "2026-03-20",
      dateTo: "2026-03-20",
    });
    for (const format of ["json", "csv"] as const) {
      const built = await buildLocalExportArtifact(storage, state, format, NOW);
      const content = JSON.stringify(built.ok && built.artifact);
      expect(content).toContain("2026-03-20");
      expect(content).not.toContain(full.date);
      expect(content).not.toContain(SECRET);
    }
  });

  it("is left out of a file between two recorded days", async () => {
    const storage = await clearFullDay(
      day("2026-03-05", { mood: 1 }),
      day("2026-03-20", { mood: 2 }),
    );
    const { state } = await loadLocalExportState(storage, NOW);
    const built = await buildLocalExportArtifact(storage, state, "json", NOW);

    expect(state.summary.totalEntries).toBe(2);
    expect(JSON.stringify(built.ok && built.artifact)).not.toContain(full.date);
  });

  it("reaches a sync copy as an empty row and is restored as one", async () => {
    const storage = await clearFullDay();
    const encoded = encodeSyncSnapshot(await buildSyncSnapshot(storage, NOW));
    const snapshot = decodeSyncSnapshot(encoded);

    expect(snapshot.dayLogs).toEqual([day(full.date)]);
    expect(JSON.stringify(snapshot)).not.toContain(SECRET);

    // The other device still holds the day; the restore replaces its copy.
    const other = await createStorage(full, day("2026-03-11", { isPeriod: true }));
    await restoreSyncSnapshot(other, snapshot, createDefaultSyncPreferencesRecord(), {
      sync: jest.fn().mockResolvedValue("scheduled"),
    });
    expect(await storedDates(other)).toEqual([full.date]);
    expect(await other.readStoredDayLogRecord(full.date)).toEqual(day(full.date));
  });
});
