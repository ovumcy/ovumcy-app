import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { collectCycleStartDates } from "./cycle-history-service";
import { buildDayLogEdit } from "./day-log-edit-service";
import { clearDayLogEditorRecord, saveDayLogEdit } from "./day-log-editor-service";
import {
  importBackupEnvelope,
  parseImportEnvelope,
  previewImportBackupEnvelope,
  type ImportOutcome,
} from "./import-service";
import { finishOnboarding, loadOnboardingScreenState } from "./onboarding-screen-service";

// A new phone is set up before a file can be restored, and the setup writes the
// days of the last period. They give their place to the days of the file.

const NOW = new Date(2026, 2, 20, 12);

beforeAll(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
});

afterAll(() => {
  jest.useRealTimers();
});

type Storage = ReturnType<typeof createVolatileWebAppStorage>;

const march = (dayOfMonth: number) => `2026-03-${String(dayOfMonth).padStart(2, "0")}`;

const day = (dayOfMonth: number, fields: Partial<DayLogRecord> = {}): DayLogRecord => ({
  ...createEmptyDayLogRecord(march(dayOfMonth)),
  ...fields,
});

const period = (dayOfMonth: number, fields: Partial<DayLogRecord> = {}) =>
  day(dayOfMonth, { isPeriod: true, ...fields });

// The days the setup below leaves: 10 March is the answer, the rest is filled.
const SETUP_DAYS = [
  period(10),
  ...[11, 12, 13, 14].map((date) => period(date, { autoFilledFrom: march(10) })),
];

async function setUpDevice({ autoPeriodFill = true, now = NOW } = {}): Promise<Storage> {
  const storage = createVolatileWebAppStorage();
  const loaded = await loadOnboardingScreenState(storage);
  if (loaded.kind !== "ready") {
    throw new Error("the device is set up already");
  }
  const finished = await finishOnboarding(
    storage,
    {
      ...loaded.state,
      selectedDate: march(10),
      stepTwoValues: { ...loaded.state.stepTwoValues, periodLength: 5, autoPeriodFill },
    },
    now,
  );
  expect(finished.ok).toBe(true);
  return storage;
}

// A phone on which the setup's question for the last period was skipped.
async function createUnansweredDevice(): Promise<Storage> {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({
    ...createDefaultProfileRecord(),
    autoPeriodFill: true,
    periodLength: 5,
    lastPeriodStart: null,
  });
  return storage;
}

async function edit(storage: Storage, dayOfMonth: number, patch: Partial<DayLogRecord>) {
  const shown = await storage.readDayLogRecord(march(dayOfMonth));
  const saved = await saveDayLogEdit(
    storage,
    buildDayLogEdit(shown, patch, storage.readLocalDataEpoch()),
    NOW,
  );
  expect(saved.ok).toBe(true);
}

const rows = (storage: Storage) => storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31");

const appFile = (dayLogs: readonly unknown[], profile: Partial<ProfileRecord> = {}) =>
  JSON.stringify({
    app: "ovumcy",
    formatVersion: 4,
    exportedAt: "2026-03-19T10:00:00.000Z",
    symptoms: [],
    dayLogs,
    profile: { ...createDefaultProfileRecord(), ...profile },
  });

// Every restore here checks that the preview named the same numbers.
async function restore(storage: Storage, rawFile: string): Promise<ImportOutcome> {
  const parsed = parseImportEnvelope(rawFile, NOW);
  if (!parsed.ok) {
    throw new Error(parsed.errorCode);
  }
  const before = await rows(storage);
  const preview = await previewImportBackupEnvelope(storage, parsed.envelope);
  expect(await rows(storage)).toEqual(before);
  const outcome = await importBackupEnvelope(storage, parsed.envelope);
  expect(outcome).toEqual(preview);
  return outcome;
}

const FULL_PERIOD = [
  period(10, { cycleStart: true, flow: "medium", symptomIDs: ["cramps"], notes: "first day" }),
  period(11, { flow: "heavy", mood: 2 }),
  period(12, { flow: "medium", bbt: 36.5 }),
  period(13, { flow: "light", notes: "nearly over" }),
  day(14, { mood: 4 }),
];

describe("the days the setup wrote, when a file is restored", () => {
  it("are what the setup leaves", async () => {
    expect(await rows(await setUpDevice())).toEqual(SETUP_DAYS);
  });

  it("take the details of the file, and a second restore changes nothing", async () => {
    const storage = await setUpDevice();

    const outcome = await restore(storage, appFile(FULL_PERIOD));

    expect(await rows(storage)).toEqual(FULL_PERIOD);
    expect(outcome).toMatchObject({ dayLogsAdded: 5, dayLogsSkipped: 0, dayLogsUnrecognized: 0 });
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(march(10));

    const again = await restore(storage, appFile(FULL_PERIOD));
    expect(again).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 5 });
    expect(await rows(storage)).toEqual(FULL_PERIOD);
  });

  it("take the details of a file of the web version", async () => {
    const storage = await setUpDevice();

    const outcome = await restore(
      storage,
      JSON.stringify({
        exported_at: "2026-03-19T10:00:00Z",
        last_period_start: march(10),
        entries: [
          { date: march(10), period: true, cycle_start: true, flow: "medium", notes: "web" },
          { date: march(11), period: true, flow: "heavy", other_symptoms: ["Ear ache"] },
          { date: march(12), period: true, flow: "none" },
        ],
      }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 2, dayLogsSkipped: 1, symptomsAdded: 1 });
    const [first, second, ...others] = await rows(storage);
    expect(first).toEqual(period(10, { cycleStart: true, flow: "medium", notes: "web" }));
    expect(second).toMatchObject({ date: march(11), flow: "heavy" });
    expect(second?.symptomIDs).toHaveLength(1);
    expect(others).toEqual(SETUP_DAYS.slice(2));
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(march(10));
  });

  it("stay where the file says no more, and still go with an un-tick of the start", async () => {
    const storage = await setUpDevice();

    const outcome = await restore(
      storage,
      appFile([period(10, { cycleStart: true }), period(11), period(12), day(13)]),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 4 });
    expect(await rows(storage)).toEqual(SETUP_DAYS);

    await edit(storage, 10, { isPeriod: false });
    expect(await rows(storage)).toEqual([day(10)]);
  });

  it("take the first record of a date the file repeats", async () => {
    const storage = await setUpDevice();

    const outcome = await restore(
      storage,
      appFile([period(11), period(11, { flow: "heavy" }), period(12, { flow: "light" }), day(12)]),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 1, dayLogsRejected: 2 });
    expect((await rows(storage)).slice(1, 3)).toEqual([
      SETUP_DAYS[1],
      period(12, { flow: "light" }),
    ]);
  });

  it("count a value the app does not recognise only on a day that is taken", async () => {
    const storage = await setUpDevice();

    const outcome = await restore(
      storage,
      appFile([
        period(11, { flow: "gushing" as never }),
        period(12, { flow: "gushing" as never, notes: "kept" }),
      ]),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 1, dayLogsUnrecognized: 1 });
    expect((await rows(storage))[1]).toEqual(SETUP_DAYS[1]);
  });

  it("keep the start of the setup against a start mark of the file in the same period", async () => {
    const storage = await setUpDevice();

    const outcome = await restore(
      storage,
      appFile([
        period(11, { cycleStart: true, flow: "heavy" }),
        period(12, { cycleStart: true }),
      ]),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 1, dayLogsUnrecognized: 1 });
    expect((await rows(storage)).slice(0, 3)).toEqual([
      SETUP_DAYS[0],
      period(11, { flow: "heavy" }),
      SETUP_DAYS[2],
    ]);
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(march(10));
  });

  it.each([
    ["no period", day(10, { mood: 3, notes: "no bleeding" })],
    ["spotting", period(10, { flow: "spotting" })],
    ["an uncertain start", period(10, { cycleStart: true, isUncertain: true, flow: "light" })],
  ])("keep the first day where the file has %s on it", async (_, fileDay) => {
    const storage = await setUpDevice();

    const outcome = await restore(storage, appFile([fileDay]));

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 1 });
    expect(await rows(storage)).toEqual(SETUP_DAYS);
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(march(10));
  });

  it("keep a filled day that became the start against a file without a period on it", async () => {
    const storage = await setUpDevice();
    await edit(storage, 10, { flow: "spotting" });
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(march(11));
    const before = await rows(storage);

    const outcome = await restore(storage, appFile([day(11, { mood: 3 })]));

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 1 });
    expect(await rows(storage)).toEqual(before);
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(march(11));
  });

  it("are known where the setup was finished on the first day, with nothing filled yet", async () => {
    const storage = await setUpDevice({ now: new Date(2026, 2, 10, 12) });
    expect(await rows(storage)).toEqual([period(10)]);

    const outcome = await restore(storage, appFile(FULL_PERIOD.slice(0, 1)));

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 0 });
    expect(await rows(storage)).toEqual(FULL_PERIOD.slice(0, 1));
  });

  it("are still known once automatic fill is switched off", async () => {
    const storage = await setUpDevice();
    await storage.updateProfileRecord((profile) => ({ ...profile, autoPeriodFill: false }));

    await restore(storage, appFile(FULL_PERIOD));

    expect(await rows(storage)).toEqual(FULL_PERIOD);
  });
});

describe("a day the person saved, when a file is restored", () => {
  it("is never touched, whatever it holds", async () => {
    const storage = await setUpDevice();
    await edit(storage, 10, { mood: 3 });
    await edit(storage, 11, { flow: "light" });
    // Put back to what the fill had written: saved by hand all the same.
    await edit(storage, 12, { flow: "heavy" });
    await edit(storage, 12, { flow: "none" });
    await edit(storage, 13, { isPeriod: false });
    await clearDayLogEditorRecord(storage, march(14), NOW);
    const saved = await rows(storage);
    expect(saved).toEqual([
      period(10, { mood: 3 }),
      period(11, { flow: "light" }),
      period(12),
      day(13),
      day(14),
    ]);

    const outcome = await restore(storage, appFile(FULL_PERIOD));

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 5 });
    expect(await rows(storage)).toEqual(saved);
  });

  it("is not taken for the setup's: a first day ticked by hand without automatic fill", async () => {
    const storage = await setUpDevice({ autoPeriodFill: false });
    expect(await rows(storage)).toEqual([]);
    await edit(storage, 10, { isPeriod: true });
    await edit(storage, 11, { isPeriod: true });

    const outcome = await restore(storage, appFile(FULL_PERIOD));

    expect(outcome).toMatchObject({ dayLogsAdded: 3, dayLogsSkipped: 2 });
    expect((await rows(storage)).slice(0, 2)).toEqual([period(10), period(11)]);
  });

  it.each([
    ["no period", day(11, { mood: 3 })],
    ["spotting", period(11, { flow: "spotting" })],
    ["a start mark", period(11, { cycleStart: true, flow: "heavy" })],
  ])("stays the start it was ticked as, where the file has %s on the next day", async (_, next) => {
    const storage = await createUnansweredDevice();
    await edit(storage, 10, { isPeriod: true });
    expect(await rows(storage)).toEqual(SETUP_DAYS);

    const outcome = await restore(storage, appFile([next, period(12, { flow: "light" })]));

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 1 });
    const after = await rows(storage);
    expect(after[1]).toEqual(SETUP_DAYS[1]);
    expect(after[2]).toEqual(period(12, { flow: "light" }));
    expect(
      collectCycleStartDates(await storage.readProfileRecord(), after, march(20)),
    ).toEqual([march(10)]);
  });

  it("is not taken for the setup's: a bare day of another period", async () => {
    const storage = await setUpDevice();
    await storage.writeDayLogRecord(period(1));

    const outcome = await restore(storage, appFile([period(1, { flow: "heavy" })]));

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 1 });
    expect((await rows(storage))[0]).toEqual(period(1));
  });

  it("is not taken for the setup's: a first day with a start mark", async () => {
    const storage = await setUpDevice();
    await edit(storage, 10, { cycleStart: true });

    const outcome = await restore(storage, appFile([FULL_PERIOD[0]]));

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 1 });
    expect((await rows(storage))[0]).toEqual(period(10, { cycleStart: true }));
  });

  it("is not taken for the setup's: days ticked by hand before automatic fill was switched on", async () => {
    const storage = await setUpDevice({ autoPeriodFill: false });
    await edit(storage, 10, { isPeriod: true });
    await edit(storage, 11, { isPeriod: true });
    await storage.updateProfileRecord((profile) => ({ ...profile, autoPeriodFill: true }));

    const outcome = await restore(storage, appFile(FULL_PERIOD.slice(0, 2)));

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 2 });
    expect(await rows(storage)).toEqual([period(10), period(11)]);
  });

  // `change` runs after the days of the device were read and before any is written.
  async function restoreWhile(storage: Storage, rawFile: string, change: () => Promise<void>) {
    const parsed = parseImportEnvelope(rawFile, NOW);
    if (!parsed.ok) {
      throw new Error(parsed.errorCode);
    }
    const listSymptoms = storage.listSymptomRecords.bind(storage);
    let changed = false;
    storage.listSymptomRecords = async () => {
      if (!changed) {
        changed = true;
        await change();
      }
      return listSymptoms();
    };
    return importBackupEnvelope(storage, parsed.envelope);
  }

  it("stays when it is saved while the restore runs", async () => {
    const storage = await setUpDevice();

    const outcome = await restoreWhile(
      storage,
      appFile([...FULL_PERIOD, day(15, { mood: 2 })]),
      () => edit(storage, 11, { notes: "typed just now" }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 5, dayLogsSkipped: 1 });
    expect((await rows(storage))[1]).toEqual(period(11, { notes: "typed just now" }));
  });

  it("keeps the start that an edit moves while the restore runs", async () => {
    const storage = await setUpDevice();

    const outcome = await restoreWhile(storage, appFile([day(11, { mood: 3 })]), () =>
      edit(storage, 10, { flow: "spotting" }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 1 });
    expect((await rows(storage))[1]).toEqual(SETUP_DAYS[1]);
    expect((await storage.readProfileRecord()).lastPeriodStart).toBe(march(11));
  });
});

it("a restore that stopped between two days is finished by the next one", async () => {
  const storage = await setUpDevice();
  const update = storage.updateDayLogs.bind(storage);
  let writes = 0;
  storage.updateDayLogs = async (change) => {
    writes += 1;
    if (writes === 3) {
      throw new Error("the phone ran out of room");
    }
    return update(change);
  };
  const parsed = parseImportEnvelope(appFile(FULL_PERIOD), NOW);
  if (!parsed.ok) {
    throw new Error(parsed.errorCode);
  }
  await expect(importBackupEnvelope(storage, parsed.envelope)).rejects.toThrow("out of room");
  expect(await rows(storage)).toEqual([...FULL_PERIOD.slice(0, 2), ...SETUP_DAYS.slice(2)]);

  storage.updateDayLogs = update;
  const outcome = await restore(storage, appFile(FULL_PERIOD));

  expect(outcome).toMatchObject({ dayLogsAdded: 3, dayLogsSkipped: 2 });
  expect(await rows(storage)).toEqual(FULL_PERIOD);
});
