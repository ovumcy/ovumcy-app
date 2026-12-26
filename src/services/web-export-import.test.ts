import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord } from "../models/profile";
import { MAX_SYMPTOM_CATALOG_SIZE } from "../models/symptom";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { hasUnrecognizedDayLogData } from "./day-log-unrecognized-data";
import {
  importBackupEnvelope,
  MAX_IMPORT_DAY_LOGS,
  MAX_IMPORT_SYMPTOMS,
  parseImportEnvelope,
  previewImportBackupEnvelope,
} from "./import-service";

const NOW = new Date(2026, 4, 20, 12);

const NO_SYMPTOMS = {
  cramps: false,
  headache: false,
  acne: false,
  mood: false,
  bloating: false,
  fatigue: false,
  breast_tenderness: false,
  back_pain: false,
  nausea: false,
  spotting: false,
  irritability: false,
  insomnia: false,
  food_cravings: false,
  diarrhea: false,
  constipation: false,
  swelling: false,
};

// A day as the site writes it: every key but `bbt` is always there.
function webEntry(date: string, overrides: Record<string, unknown> = {}) {
  return {
    date,
    period: false,
    cycle_start: false,
    is_uncertain: false,
    flow: "none",
    mood_rating: 0,
    sex_activity: "none",
    bbt_excluded: false,
    bbt_time: "",
    bbt_site: "",
    new_thermometer: false,
    cervical_mucus: "none",
    mucus_sensation: "none",
    mucus_appearance: "none",
    pregnancy_test: "none",
    lh_test: "none",
    cycle_factors: [],
    symptoms: NO_SYMPTOMS,
    other_symptoms: [],
    notes: "",
    ...overrides,
  };
}

function webFile(entries: unknown[], overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({ exported_at: "2026-05-17T14:32:01+03:00", entries, ...overrides });
}

function parse(json: string) {
  const parsed = parseImportEnvelope(json, NOW);
  if (!parsed.ok) {
    throw new Error(`expected the file to parse: ${parsed.errorCode}`);
  }
  return parsed.envelope;
}

async function importFile(json: string, storage = createVolatileWebAppStorage()) {
  const envelope = parse(json);
  const preview = await previewImportBackupEnvelope(storage, envelope);
  const outcome = await importBackupEnvelope(storage, envelope);
  expect(preview).toEqual(outcome);
  return { outcome, storage };
}

describe("import of an ovumcy-web export", () => {
  it("restores a full day of the site field by field", async () => {
    const { outcome, storage } = await importFile(
      webFile([
        webEntry("2026-05-17", {
          period: true,
          cycle_start: true,
          is_uncertain: true,
          flow: "medium",
          mood_rating: 3,
          sex_activity: "protected",
          bbt: 36.7,
          bbt_excluded: true,
          bbt_time: "06:45",
          bbt_site: "oral",
          new_thermometer: true,
          cervical_mucus: "creamy",
          mucus_sensation: "moist",
          mucus_appearance: "creamy",
          pregnancy_test: "negative",
          lh_test: "positive",
          cycle_factors: ["stress", "travel"],
          symptoms: { ...NO_SYMPTOMS, cramps: true, mood: true },
          other_symptoms: ["Jaw pain"],
          notes: "felt tired all afternoon",
          cycle_number: 4,
          cycle_day: 1,
        }),
      ]),
    );

    expect(outcome).toMatchObject({
      dayLogsAdded: 1,
      dayLogsRejected: 0,
      dayLogsUnrecognized: 0,
      symptomsAdded: 1,
      profileRestored: false,
    });
    const jawPain = (await storage.listSymptomRecords()).find(
      ({ label }) => label === "Jaw pain",
    );
    expect(await storage.readDayLogRecord("2026-05-17")).toEqual({
      ...createEmptyDayLogRecord("2026-05-17"),
      isPeriod: true,
      cycleStart: true,
      isUncertain: true,
      flow: "medium",
      mood: 3,
      sexActivity: "protected",
      bbt: 36.7,
      bbtExcluded: true,
      bbtTime: "06:45",
      bbtSite: "oral",
      newThermometer: true,
      cervicalMucus: "creamy",
      mucusSensation: "moist",
      mucusAppearance: "creamy",
      pregnancyTest: "negative",
      // The site's one positive result is the surge.
      lhTest: "peak",
      cycleFactorKeys: ["stress", "travel"],
      symptomIDs: ["cramps", "mood_swings", jawPain?.id],
      notes: "felt tired all afternoon",
    });
  });

  it("reads a day that carries only its date and an older file's own fields", async () => {
    const { outcome, storage } = await importFile(
      webFile([
        { date: "2026-05-01" },
        { date: "2026-05-02", cervical_mucus: "eggwhite", bbt: null },
        { date: "2026-05-03", bbt: 0, notes: "no reading" },
      ]),
    );

    expect(outcome).toMatchObject({
      dayLogsAdded: 2,
      dayLogsSkipped: 1,
      dayLogsUnrecognized: 0,
    });
    expect((await storage.readDayLogRecord("2026-05-02")).cervicalMucus).toBe("eggwhite");
    expect((await storage.readDayLogRecord("2026-05-03")).bbt).toBe(0);
  });

  it("puts one symptom behind every spelling, a listed one and a built-in's name included", async () => {
    const { outcome, storage } = await importFile(
      webFile([
        webEntry("2026-05-01", { other_symptoms: ["Jaw  pain", "Тошнота"] }),
        webEntry("2026-05-02", { other_symptoms: ["JAW PAIN"] }),
      ]),
    );

    expect(outcome).toMatchObject({ dayLogsUnrecognized: 0, symptomsAdded: 1 });
    const custom = (await storage.listSymptomRecords()).filter(({ isDefault }) => !isDefault);
    expect(custom.map(({ label }) => label)).toEqual(["Jaw pain"]);
    expect((await storage.readDayLogRecord("2026-05-01")).symptomIDs).toEqual([
      custom[0]?.id,
      "nausea",
    ]);
    expect((await storage.readDayLogRecord("2026-05-02")).symptomIDs).toEqual([custom[0]?.id]);
  });

  it("keeps a day without the values it does not recognise and counts it", async () => {
    const { outcome, storage } = await importFile(
      webFile([
        webEntry("2026-05-01", { period: true, flow: "torrential" }),
        webEntry("2026-05-02", { mood_rating: 4, symptoms: { ...NO_SYMPTOMS, migraine: true } }),
        webEntry("2026-05-03", { mood_rating: 4, other_symptoms: ["x".repeat(41)] }),
        webEntry("2026-05-04", { mood_rating: 4, other_symptoms: [7] }),
        webEntry("2026-05-05", { mood_rating: 4, other_symptoms: "Jaw pain" }),
        webEntry("2026-05-06", { mood_rating: 4, symptoms: ["cramps"] }),
        webEntry("2026-05-07", { mood_rating: 4, symptoms: { cramps: "yes" } }),
        // Nothing but the unknown value: no day is added, and it is still counted.
        webEntry("2026-05-08", { sex_activity: "other" }),
        webEntry("2026-05-09", { mood_rating: 4 }),
      ]),
    );

    expect(outcome).toMatchObject({
      dayLogsAdded: 8,
      dayLogsSkipped: 1,
      dayLogsRejected: 0,
      dayLogsUnrecognized: 8,
      symptomsAdded: 0,
    });
    expect(await storage.readDayLogRecord("2026-05-01")).toMatchObject({
      isPeriod: true,
      flow: "none",
    });
    expect((await storage.readDayLogRecord("2026-05-07")).symptomIDs).toEqual([]);
  });

  it("rejects an entry it cannot place and the repeat of a date", async () => {
    const { outcome } = await importFile(
      webFile([
        null,
        "2026-05-01",
        { mood_rating: 3 },
        { date: 20260501, symptoms: "none" },
        webEntry("2026-13-40", { mood_rating: 3 }),
        webEntry("2026-05-02", { mood_rating: 3 }),
        webEntry("2026-05-02", { mood_rating: 1, symptoms: { migraine: true } }),
      ]),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsRejected: 6, dayLogsUnrecognized: 0 });
  });

  it("leaves the days and the settings of the device alone", async () => {
    const storage = createVolatileWebAppStorage();
    const profile = { ...createDefaultProfileRecord(), lastPeriodStart: "2026-05-10" };
    await storage.writeProfileRecord(profile);
    const kept: DayLogRecord = { ...createEmptyDayLogRecord("2026-05-10"), notes: "mine" };
    await storage.writeDayLogRecord(kept);

    const { outcome } = await importFile(
      webFile([webEntry("2026-05-10", { notes: "theirs" })], { last_period_start: "2026-04-12" }),
      storage,
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 1 });
    expect(await storage.readDayLogRecord("2026-05-10")).toEqual(kept);
    expect(await storage.readProfileRecord()).toEqual(expect.objectContaining(profile));
  });

  describe("the cycle start kept beside the days", () => {
    async function dayOnStart(entries: unknown[], start: unknown, date = "2026-04-12") {
      const { storage } = await importFile(webFile(entries, { last_period_start: start }));
      const [row] = await storage.listDayLogRecordsInRange(date, date);
      return row ? { cycleStart: row.cycleStart, isPeriod: row.isPeriod } : null;
    }

    it("becomes a marked start on a date no day records", async () => {
      expect(await dayOnStart([], "2026-04-12")).toEqual({ cycleStart: true, isPeriod: true });
    });

    it("marks the period day already recorded on its date", async () => {
      const entries = [
        webEntry("2026-04-11", { mood_rating: 2 }),
        webEntry("2026-04-12", { period: true, flow: "light" }),
      ];
      expect(await dayOnStart(entries, "2026-04-12")).toEqual({ cycleStart: true, isPeriod: true });
      expect(await dayOnStart(entries, "2026-04-12", "2026-04-11")).toEqual({
        cycleStart: false,
        isPeriod: false,
      });
    });

    it.each([
      ["a day without a period", { mood_rating: 2 }, { cycleStart: false, isPeriod: false }],
      ["a spotting day", { period: true, flow: "spotting" }, { cycleStart: false, isPeriod: true }],
      [
        "an uncertain day",
        { period: true, is_uncertain: true },
        { cycleStart: false, isPeriod: true },
      ],
    ])("leaves %s as the file records it", async (_name, overrides, expected) => {
      expect(await dayOnStart([webEntry("2026-04-12", overrides)], "2026-04-12")).toEqual(expected);
    });

    it("is left out when it is in the future or not a date", async () => {
      expect(await dayOnStart([], "2026-05-21", "2026-05-21")).toBeNull();
      expect(await dayOnStart([], "2026-02-30", "2026-03-02")).toBeNull();
      expect(await dayOnStart([], 20260412)).toBeNull();
    });
  });

  it("refuses more days or symptom names than an import takes", () => {
    const days = new Array(MAX_IMPORT_DAY_LOGS + 1).fill({});
    expect(parseImportEnvelope(webFile(days), NOW)).toEqual({ ok: false, errorCode: "too_large" });
    const names = Array.from({ length: MAX_IMPORT_SYMPTOMS + 1 }, (_, index) => `s${index}`);
    expect(
      parseImportEnvelope(webFile([webEntry("2026-05-01", { other_symptoms: names })]), NOW),
    ).toEqual({ ok: false, errorCode: "too_large" });
  });

  it("does not count a symptom left out by the list's limit as unrecognised", async () => {
    const names = Array.from({ length: MAX_SYMPTOM_CATALOG_SIZE }, (_, index) => `s${index}`);
    const { outcome } = await importFile(
      webFile([webEntry("2026-05-01", { other_symptoms: names })]),
    );
    expect(outcome.symptomsOverLimit).toBeGreaterThan(0);
    expect(outcome.dayLogsUnrecognized).toBe(0);
  });

  it("still refuses a file of neither product", () => {
    for (const file of [
      { entries: "none" },
      { app: "other", entries: [] },
      { formatVersion: 9, entries: [] },
      {},
    ]) {
      expect(parseImportEnvelope(JSON.stringify(file), NOW)).toEqual({
        ok: false,
        errorCode: "unrecognized_format",
      });
    }
  });

  it("takes the converter's list of days from no file", () => {
    const envelope = parse(
      JSON.stringify({ app: "ovumcy", formatVersion: 4, unrecognizedDayDates: ["2026-05-01"] }),
    );
    expect(envelope.unrecognizedDayDates).toEqual(new Set());
  });
});

describe("hasUnrecognizedDayLogData", () => {
  const isKnownSymptomID = (id: string) => id === "cramps";
  const check = (record: Record<string, unknown>) =>
    hasUnrecognizedDayLogData(record as Partial<DayLogRecord>, isKnownSymptomID);

  it("accepts what a save writes, an absent value and a value dropped by rule", () => {
    expect(check({})).toBe(false);
    expect(check({ ...createEmptyDayLogRecord("2026-05-01") })).toBe(false);
    expect(
      check({
        bbt: 36.55,
        bbtExcluded: true,
        bbtSite: " Oral ",
        bbtTime: "23:59",
        bpDiastolic: 80,
        bpSystolic: 120,
        cycleFactorKeys: ["alcohol"],
        lhTest: "PEAK",
        mood: 5,
        notes: "n".repeat(2000),
        symptomIDs: [" cramps ", ""],
        weightKg: 60,
      }),
    ).toBe(false);
    // A flow is known on any day; a day without a period keeps none.
    expect(check({ flow: "heavy", isPeriod: false })).toBe(false);
  });

  it.each([
    ["a word outside the list", { pregnancyTest: "maybe" }],
    ["a word of another type", { flow: 3 }],
    ["a flag that is no boolean", { isPeriod: "yes" }],
    ["a mood past the scale", { mood: 9 }],
    ["a mood in words", { mood: "good" }],
    ["a temperature out of range", { bbt: 99 }],
    ["a temperature in words", { bbt: "36.6" }],
    ["a malformed time", { bbtTime: "25:00" }],
    ["an unknown site", { bbtSite: "ear" }],
    ["a weight out of range", { weightKg: 5 }],
    ["a blood pressure out of range", { bpSystolic: 20, bpDiastolic: 80 }],
    ["an unknown cycle factor", { cycleFactorKeys: ["stress", "moon"] }],
    ["a list that is not a list", { symptomIDs: "cramps" }],
    ["a symptom missing from the list", { symptomIDs: ["cramps", "gone"] }],
    ["notes cut at the limit", { notes: "n".repeat(2001) }],
    ["notes of another type", { notes: 7 }],
  ])("reports %s", (_name, record) => {
    expect(check(record)).toBe(true);
  });
});
