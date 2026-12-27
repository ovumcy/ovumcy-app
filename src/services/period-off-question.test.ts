import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { buildDayLogEdit } from "./day-log-edit-service";
import { readPeriodOffQuestion, saveDayLogEdit } from "./day-log-editor-service";

const NOW = new Date(2026, 2, 30, 12);

type Storage = ReturnType<typeof createVolatileWebAppStorage>;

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

async function store(storage: Storage, dayOfMonth: number, fields: Partial<DayLogRecord> = {}) {
  await storage.writeDayLogRecord({
    ...createEmptyDayLogRecord(march(dayOfMonth)),
    isPeriod: true,
    ...fields,
  });
}

const rows = (storage: Storage) =>
  storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31");

const periodDayCount = async (storage: Storage) =>
  (await rows(storage)).filter((record) => record.isPeriod).length;

const ask = (storage: Storage, dayOfMonth: number, locale = "en") =>
  readPeriodOffQuestion(storage, march(dayOfMonth), NOW, locale);

describe("readPeriodOffQuestion", () => {
  it("counts the other days the un-tick then clears, and writes nothing itself", async () => {
    const storage = await createStorage();
    await edit(storage, 10, { isPeriod: true });
    const before = await rows(storage);

    expect(await ask(storage, 10)).toEqual({
      acceptLabel: "Yes, un-mark",
      message:
        "Un-marking this day moves the start of your cycle and clears the period from 4 other days filled in with it. Your statistics will be recalculated.",
    });
    expect(await rows(storage)).toEqual(before);

    const counted = await periodDayCount(storage);
    await edit(storage, 10, { isPeriod: false });
    expect(counted - (await periodDayCount(storage))).toBe(5);
  });

  it("leaves out a filled day the person has edited since", async () => {
    const storage = await createStorage();
    await edit(storage, 10, { isPeriod: true });
    await edit(storage, 12, { mood: 3 });

    expect((await ask(storage, 10))?.message).toContain("from 1 other day filled in");
  });

  it("names only the cleared days when the start of the cycle stays", async () => {
    const storage = await createStorage({ lastPeriodStart: march(8) });
    await edit(storage, 10, { isPeriod: true });

    expect((await ask(storage, 10))?.message).toBe(
      "Un-marking this day also clears the period from 4 other days filled in with it. Your statistics will be recalculated.",
    );
  });

  it("names only the moved start when the tick filled nothing", async () => {
    const storage = await createStorage({ autoPeriodFill: false });
    await store(storage, 10);
    await store(storage, 11);
    await store(storage, 12);

    expect((await ask(storage, 10))?.message).toBe(
      "Un-marking this day moves the start of your cycle. Your statistics will be recalculated.",
    );
  });

  it("asks when the un-tick withdraws the stored start", async () => {
    const storage = await createStorage({
      autoPeriodFill: false,
      lastPeriodStart: march(10),
    });
    await store(storage, 10);

    expect((await ask(storage, 10))?.message).toContain("moves the start of your cycle");
  });

  it("asks nothing for a day whose un-tick stays within that day", async () => {
    const storage = await createStorage({ autoPeriodFill: false });
    await store(storage, 10);
    await store(storage, 11);
    await store(storage, 12, { flow: "heavy" });

    expect(await ask(storage, 12)).toBeNull();
  });

  it("asks nothing for a day that is not stored as a period day", async () => {
    const storage = await createStorage();
    expect(await ask(storage, 10)).toBeNull();
  });

  it.each([
    [1, "с 1 другого дня, заполненного"],
    [3, "с 3 других дней, заполненных"],
    [5, "с 5 других дней, заполненных"],
  ])("agrees the Russian count with %d", async (days, phrase) => {
    const storage = await createStorage({ periodLength: days + 1 });
    await edit(storage, 10, { isPeriod: true });
    expect((await ask(storage, 10, "ru"))?.message).toContain(phrase);
  });

  it.each(["en", "ru", "de", "fr", "es", "it", "da", "ms"])(
    "puts the number of days into both questions in %s",
    async (locale) => {
      for (const lastPeriodStart of [null, march(8)]) {
        const storage = await createStorage({ lastPeriodStart });
        await edit(storage, 10, { isPeriod: true });
        const many = await ask(storage, 10, locale);
        expect(many?.message).toContain("4");
        await edit(storage, 12, { mood: 3 });
        const one = await ask(storage, 10, locale);
        expect(one?.message).not.toBe(many?.message);
        expect(one?.message).not.toContain("4");
      }
    },
  );
});
