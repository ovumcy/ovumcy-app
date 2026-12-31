import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type {
  ContractionSession,
  KickCountSession,
  PregnancyRecord,
} from "../models/pregnancy";
import type { PostpartumRecord } from "../models/postpartum";
import type { ScreeningResponse } from "../models/screening";
import {
  createDefaultProfileRecord,
  type ProfileRecord,
} from "../models/profile";
import {
  createDefaultSymptomRecords,
  countCustomSymptoms,
  MAX_CUSTOM_SYMPTOMS,
  MAX_SYMPTOM_ID_LENGTH,
  type SymptomRecord,
} from "../models/symptom";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import type { ExportBackupEnvelope } from "../models/export";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  importBackupEnvelope,
  MAX_IMPORT_SYMPTOMS,
  parseImportEnvelope,
  previewImportBackupEnvelope,
  restoreFromJSONBackup,
} from "./import-service";
import { formatLocalDate } from "./profile-settings-policy";
import { createCustomSymptomRecord, filterKnownSymptomIDs } from "./symptom-policy";

// A stateful in-memory storage so writes are observable through reads, letting
// the merge/skip semantics be asserted round-trip.
function createStatefulStorage(
  initialProfile: ProfileRecord = createDefaultProfileRecord(),
): {
  storage: LocalAppStorage;
  dayLogs: Map<string, DayLogRecord>;
  symptoms: SymptomRecord[];
  pregnancies: Map<string, PregnancyRecord>;
  kickSessions: Map<string, KickCountSession>;
  contractionSessions: Map<string, ContractionSession>;
  postpartumRecords: Map<string, PostpartumRecord>;
  screeningResponses: Map<string, ScreeningResponse>;
  getProfile: () => ProfileRecord;
} {
  const dayLogs = new Map<string, DayLogRecord>();
  const symptoms: SymptomRecord[] = createDefaultSymptomRecords();
  const pregnancies = new Map<string, PregnancyRecord>();
  const kickSessions = new Map<string, KickCountSession>();
  const contractionSessions = new Map<string, ContractionSession>();
  const postpartumRecords = new Map<string, PostpartumRecord>();
  const screeningResponses = new Map<string, ScreeningResponse>();
  let profile: ProfileRecord = initialProfile;

  const storage = createLocalAppStorageMock({
    readDayLogRecord: jest.fn(async (date: string) =>
      dayLogs.get(date) ?? createEmptyDayLogRecord(date),
    ),
    readStoredDayLogRecord: jest.fn(async (date: string) => dayLogs.get(date) ?? null),
    writeDayLogRecord: jest.fn(async (record: DayLogRecord) => {
      dayLogs.set(record.date, record);
    }),
    readDayLogSummary: jest.fn(async () => ({
      totalEntries: dayLogs.size,
      hasData: dayLogs.size > 0,
      dateFrom: null,
      dateTo: null,
    })),
    listSymptomRecords: jest.fn(async () => symptoms),
    writeSymptomRecord: jest.fn(async (record: SymptomRecord) => {
      symptoms.push(record);
    }),
    readProfileRecord: jest.fn(async () => profile),
    writeProfileRecord: jest.fn(async (record: ProfileRecord) => {
      profile = record;
    }),
    listPregnancyRecords: jest.fn(async () => [...pregnancies.values()]),
    writePregnancyRecord: jest.fn(async (record: PregnancyRecord) => {
      pregnancies.set(record.id, record);
    }),
    listKickSessions: jest.fn(async () => [...kickSessions.values()]),
    writeKickSession: jest.fn(async (session: KickCountSession) => {
      kickSessions.set(session.id, session);
    }),
    listContractionSessions: jest.fn(async () => [...contractionSessions.values()]),
    writeContractionSession: jest.fn(async (session: ContractionSession) => {
      contractionSessions.set(session.id, session);
    }),
    listPostpartumRecords: jest.fn(async () => [...postpartumRecords.values()]),
    writePostpartumRecord: jest.fn(async (record: PostpartumRecord) => {
      postpartumRecords.set(record.id, record);
    }),
    listScreeningResponses: jest.fn(async () => [...screeningResponses.values()]),
    writeScreeningResponse: jest.fn(async (response: ScreeningResponse) => {
      screeningResponses.set(response.id, response);
    }),
  });

  return {
    storage,
    dayLogs,
    symptoms,
    pregnancies,
    kickSessions,
    contractionSessions,
    postpartumRecords,
    screeningResponses,
    getProfile: () => profile,
  };
}

function envelope(
  overrides: Partial<ExportBackupEnvelope> = {},
): ExportBackupEnvelope {
  return {
    app: "ovumcy",
    formatVersion: 1,
    exportedAt: "2026-03-18T10:00:00.000Z",
    preset: "all",
    range: { fromDate: null, toDate: null },
    summary: { totalEntries: 0, hasData: false, dateFrom: null, dateTo: null },
    profile: createDefaultProfileRecord(),
    symptoms: [],
    dayLogs: [],
    ...overrides,
  } as ExportBackupEnvelope;
}

function dayLog(date: string, overrides: Partial<DayLogRecord> = {}): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), ...overrides, date };
}

function pregnancyRecord(
  overrides: Partial<PregnancyRecord> = {},
): PregnancyRecord {
  return {
    id: "pregnancy_test",
    status: "active",
    edd: "2026-10-01",
    eddBasis: "lmp",
    lmpDate: "2026-01-01",
    schedulePreset: "who2016",
    startedAt: "2026-01-01",
    endedAt: null,
    endReason: null,
    modeOfDelivery: null,
    ...overrides,
  };
}

function kickSession(overrides: Partial<KickCountSession> = {}): KickCountSession {
  return {
    id: "kick_test",
    date: "2026-03-10",
    durationMinutes: 15,
    kickCount: 10,
    ...overrides,
  };
}

function contractionSession(
  overrides: Partial<ContractionSession> = {},
): ContractionSession {
  return {
    id: "contraction_test",
    date: "2026-03-10",
    startedAt: "2026-03-10T10:00:00.000Z",
    contractions: [
      { startedAt: overrides.startedAt ?? "2026-03-10T10:00:00.000Z", durationSeconds: 60 },
    ],
    ...overrides,
  };
}

function postpartumRecord(
  overrides: Partial<PostpartumRecord> = {},
): PostpartumRecord {
  return {
    id: "postpartum_test",
    status: "active",
    startedAt: "2026-03-01",
    modeOfDelivery: "vaginal",
    endedAt: null,
    endReason: null,
    ...overrides,
  };
}

function screeningResponse(
  overrides: Partial<ScreeningResponse> = {},
): ScreeningResponse {
  return {
    id: "screening_test",
    date: "2026-03-05",
    instrument: "epds",
    answers: [1, 0, 2, 1, 0, 1, 0, 2, 1, 0],
    score: 8,
    selfHarmFlag: false,
    ...overrides,
  };
}

describe("import-service parse", () => {
  it("rejects non-JSON as malformed", () => {
    expect(parseImportEnvelope("{not json")).toEqual({
      ok: false,
      errorCode: "malformed",
    });
  });

  it("rejects a JSON payload that is not an object", () => {
    expect(parseImportEnvelope("[]")).toEqual({
      ok: false,
      errorCode: "malformed",
    });
    expect(parseImportEnvelope("42")).toEqual({
      ok: false,
      errorCode: "malformed",
    });
  });

  it("rejects a foreign app or an unknown format version (5)", () => {
    expect(
      parseImportEnvelope(JSON.stringify({ app: "other", formatVersion: 1 })),
    ).toEqual({ ok: false, errorCode: "unrecognized_format" });
    // 5 is one past the highest known version — still fail-closed.
    expect(
      parseImportEnvelope(JSON.stringify({ app: "ovumcy", formatVersion: 5 })),
    ).toEqual({ ok: false, errorCode: "newer_version" });
  });

  it("accepts formatVersion 4", () => {
    expect(
      parseImportEnvelope(JSON.stringify({ app: "ovumcy", formatVersion: 4 })),
    ).toMatchObject({ ok: true });
  });

  it("accepts formatVersion 2 and defaults missing pregnancy-mode collections", () => {
    const result = parseImportEnvelope(
      JSON.stringify({ app: "ovumcy", formatVersion: 2 }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.envelope.dayLogs).toEqual([]);
      expect(result.envelope.symptoms).toEqual([]);
      expect(result.envelope.pregnancies).toEqual([]);
      expect(result.envelope.kickSessions).toEqual([]);
      expect(result.envelope.contractionSessions).toEqual([]);
    }
  });

  it("accepts formatVersion 3 and defaults missing postpartum + screening collections", () => {
    const result = parseImportEnvelope(
      JSON.stringify({ app: "ovumcy", formatVersion: 3 }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.envelope.postpartumRecords).toEqual([]);
      expect(result.envelope.screeningResponses).toEqual([]);
    }
  });

  it("rejects an oversized postpartum or screening collection", () => {
    const hugePostpartum = {
      app: "ovumcy",
      formatVersion: 3,
      postpartumRecords: new Array(201).fill({ id: "p", status: "active" }),
    };
    expect(parseImportEnvelope(JSON.stringify(hugePostpartum))).toEqual({
      ok: false,
      errorCode: "too_large",
    });

    const hugeScreening = {
      app: "ovumcy",
      formatVersion: 3,
      screeningResponses: new Array(20001).fill({ id: "s" }),
    };
    expect(parseImportEnvelope(JSON.stringify(hugeScreening))).toEqual({
      ok: false,
      errorCode: "too_large",
    });
  });

  it("rejects an oversized payload", () => {
    const huge = {
      app: "ovumcy",
      formatVersion: 1,
      dayLogs: new Array(20001).fill({ date: "2026-01-01" }),
    };
    expect(parseImportEnvelope(JSON.stringify(huge))).toEqual({
      ok: false,
      errorCode: "too_large",
    });
  });

  it("accepts a well-formed envelope and defaults missing collections", () => {
    const result = parseImportEnvelope(
      JSON.stringify({ app: "ovumcy", formatVersion: 1 }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.envelope.dayLogs).toEqual([]);
      expect(result.envelope.symptoms).toEqual([]);
    }
  });
});

describe("import-service apply (additive merge)", () => {
  it("imports day logs onto dates that were never stored", async () => {
    const { storage, dayLogs } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        dayLogs: [
          dayLog("2026-03-10", { isPeriod: true, flow: "medium" }),
          dayLog("2026-03-12", { mood: 4, notes: "ok" }),
        ],
      }),
    );

    expect(outcome).toMatchObject({
      dayLogsAdded: 2,
      dayLogsSkipped: 0,
      dayLogsRejected: 0,
    });
    expect(dayLogs.get("2026-03-10")).toMatchObject({
      isPeriod: true,
      flow: "medium",
    });
    expect(dayLogs.get("2026-03-12")).toMatchObject({ mood: 4, notes: "ok" });
  });

  it("restores an export's day logs without storing their cycle placement", async () => {
    const { storage, dayLogs } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        dayLogs: [
          { ...dayLog("2026-03-10", { mood: 3 }), cycleNumber: 2, cycleDay: 9 },
        ],
      }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsRejected: 0 });
    expect(dayLogs.get("2026-03-10")).toMatchObject({ mood: 3 });
    expect(dayLogs.get("2026-03-10")).not.toHaveProperty("cycleNumber");
    expect(dayLogs.get("2026-03-10")).not.toHaveProperty("cycleDay");
  });

  it("restores a file carrying the opt-in cycle summaries as one without them", async () => {
    const summary = {
      cycle: 1,
      start: "2026-02-01",
      length: 28,
      shift: "confirmed",
      shiftRule: "standard",
      firstHighCycleDay: 15,
      excludedReadings: 0,
      newThermometerCycleDay: 0,
      lastPeakMucusCycleDay: 13,
    };
    const file = envelope({ dayLogs: [dayLog("2026-03-10", { mood: 3 })] });
    const parsed = parseImportEnvelope(JSON.stringify({ ...file, cycles: [summary] }));
    if (!parsed.ok) {
      throw new Error("expected the file to parse");
    }

    const withCycles = createStatefulStorage();
    const without = createStatefulStorage();
    const outcome = await importBackupEnvelope(withCycles.storage, parsed.envelope);

    expect(outcome).toEqual(await importBackupEnvelope(without.storage, file));
    expect([...withCycles.dayLogs.entries()]).toEqual([...without.dayLogs.entries()]);
  });

  it("never overwrites a date that already has data", async () => {
    const { storage, dayLogs } = createStatefulStorage();
    dayLogs.set(
      "2026-03-10",
      dayLog("2026-03-10", { notes: "original, keep me" }),
    );

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        dayLogs: [dayLog("2026-03-10", { notes: "incoming, drop me" })],
      }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 1 });
    expect(dayLogs.get("2026-03-10")?.notes).toBe("original, keep me");
  });

  it("leaves a cleared day empty, in the preview and in the import", async () => {
    const storage = createVolatileWebAppStorage();
    await storage.writeDayLogRecord(createEmptyDayLogRecord("2026-03-10"));
    const file = envelope({
      dayLogs: [
        dayLog("2026-03-10", { notes: "cleared since the backup" }),
        dayLog("2026-03-11", { notes: "never stored here" }),
      ],
    });

    const preview = await previewImportBackupEnvelope(storage, file);
    const outcome = await importBackupEnvelope(storage, file);

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 1, dayLogsRejected: 0 });
    expect(preview).toEqual(outcome);
    expect(await storage.readDayLogRecord("2026-03-10")).toEqual(
      createEmptyDayLogRecord("2026-03-10"),
    );
    expect((await storage.readDayLogRecord("2026-03-11")).notes).toBe("never stored here");
  });

  it("rejects records with an unparseable date and keeps going", async () => {
    const { storage, dayLogs } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        dayLogs: [
          dayLog("not-a-date", { notes: "bad" }),
          dayLog("2026-13-40", { notes: "also bad" }),
          dayLog("2026-03-15", { mood: 2 }),
        ],
      }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsRejected: 2 });
    expect(dayLogs.has("2026-03-15")).toBe(true);
  });

  it("collapses unknown enum values to neutral defaults rather than failing", async () => {
    const { storage, dayLogs } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        dayLogs: [
          dayLog("2026-03-16", {
            // Deliberately invalid enum values.
            flow: "torrential" as never,
            cervicalMucus: "unknown" as never,
            mood: 3,
          }),
        ],
      }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1 });
    const stored = dayLogs.get("2026-03-16");
    expect(stored?.cervicalMucus).toBe("none");
    // flow is only kept when isPeriod; here it stays neutral.
    expect(stored?.flow).toBe("none");
    expect(stored?.mood).toBe(3);
  });

  it("imports new custom symptoms and skips ones that already exist", async () => {
    const { storage, symptoms } = createStatefulStorage();
    const before = symptoms.length;

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        symptoms: [
          {
            id: "custom_a",
            slug: "jaw-pain",
            label: "Jaw pain",
            icon: "🔥",
            color: "#E8799F",
            isArchived: false,
            sortOrder: 900,
            isDefault: false,
          },
          {
            // Built-in: must not be duplicated.
            id: "cramps",
            slug: "cramps",
            label: "Cramps",
            icon: "🩸",
            color: "#E8799F",
            isArchived: false,
            sortOrder: 0,
            isDefault: true,
          },
        ],
        dayLogs: [dayLog("2026-03-10", { symptomIDs: ["custom_a"] })],
      }),
    );

    expect(outcome.symptomsAdded).toBe(1);
    expect(symptoms.length).toBe(before + 1);
    expect(symptoms.some((record) => record.label === "Jaw pain")).toBe(true);
  });
});

describe("import-service unrecognised data", () => {
  it("keeps a day without the value it does not know and counts the day once", async () => {
    const { storage, dayLogs } = createStatefulStorage();
    dayLogs.set("2026-03-13", dayLog("2026-03-13", { mood: 4 }));
    const unknown = { flow: "torrential", mucusSensation: "sticky" } as unknown as Partial<DayLogRecord>;
    const file = envelope({
      dayLogs: [
        dayLog("2026-03-10", { ...unknown, notes: "kept" }),
        dayLog("2026-03-11", { notes: "plain" }),
        dayLog("2026-03-12", { notes: "a symptom gone from the file", symptomIDs: ["custom_gone"] }),
        // Skipped, so nothing of it was left out by the import.
        dayLog("2026-03-13", unknown),
      ],
    });

    const preview = await previewImportBackupEnvelope(storage, file);
    const outcome = await importBackupEnvelope(storage, file);

    expect(preview).toEqual(outcome);
    expect(outcome).toMatchObject({
      dayLogsAdded: 3,
      dayLogsSkipped: 1,
      dayLogsRejected: 0,
      dayLogsUnrecognized: 2,
    });
    expect(dayLogs.get("2026-03-10")).toMatchObject({ flow: "none", notes: "kept" });
  });
});

describe("import-service symptom ids that name nothing on the device or in the file", () => {
  it("leaves out an id longer than any the app gives, keeps the rest of the day and counts it", async () => {
    const storage = createVolatileWebAppStorage();
    const file = envelope({
      dayLogs: [
        dayLog("2026-03-10", {
          notes: "kept",
          mood: 4,
          symptomIDs: ["cramps", "x".repeat(1_000_000), "custom_gone"],
        }),
        // Nothing is left of this one.
        dayLog("2026-03-11", { symptomIDs: ["y".repeat(MAX_SYMPTOM_ID_LENGTH + 1)] }),
        dayLog("2026-03-12", { symptomIDs: [`  ${"z".repeat(MAX_SYMPTOM_ID_LENGTH)}  `] }),
      ],
    });

    const preview = await previewImportBackupEnvelope(storage, file);
    const result = await restoreFromJSONBackup(storage, JSON.stringify(file));

    expect(result).toEqual({ ok: true, outcome: preview });
    expect(preview).toMatchObject({
      dayLogsAdded: 2,
      dayLogsSkipped: 1,
      dayLogsRejected: 0,
      dayLogsUnrecognized: 3,
    });
    expect(await storage.readStoredDayLogRecord("2026-03-10")).toMatchObject({
      notes: "kept",
      mood: 4,
      symptomIDs: ["cramps", "custom_gone"],
    });
    expect(await storage.readStoredDayLogRecord("2026-03-11")).toBeNull();
    expect((await storage.readStoredDayLogRecord("2026-03-12"))?.symptomIDs).toEqual([
      "z".repeat(MAX_SYMPTOM_ID_LENGTH),
    ]);
  });

  it("keeps no more of them on a day than a symptom list holds, and every known one", async () => {
    const storage = createVolatileWebAppStorage();
    const unknown = Array.from({ length: 5000 }, (_, index) => `gone_${index}`);

    await importBackupEnvelope(
      storage,
      envelope({
        dayLogs: [dayLog("2026-03-10", { symptomIDs: ["gone_0", ...unknown, "cramps"] })],
      }),
    );

    expect((await storage.readStoredDayLogRecord("2026-03-10"))?.symptomIDs).toEqual([
      ...unknown.slice(0, MAX_CUSTOM_SYMPTOMS),
      "cramps",
    ]);
  });

  it("restores a symptom of the file whatever the length of its id there", async () => {
    const { storage, symptoms, dayLogs } = createStatefulStorage();
    const longID = "custom_".repeat(100);

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        symptoms: [
          {
            id: longID,
            slug: "jaw-pain",
            label: "Jaw pain",
            icon: "🔥",
            color: "#E8799F",
            isArchived: false,
            sortOrder: 900,
            isDefault: false,
          },
        ],
        dayLogs: [dayLog("2026-03-10", { symptomIDs: [longID] })],
      }),
    );

    const added = symptoms.find((record) => record.label === "Jaw pain");
    expect(outcome).toMatchObject({ symptomsAdded: 1, dayLogsUnrecognized: 0 });
    expect(dayLogs.get("2026-03-10")?.symptomIDs).toEqual([added?.id]);
  });

  it("gives no id longer than the limit itself", () => {
    const custom = createCustomSymptomRecord([], {
      label: "Jaw pain",
      icon: "🔥",
      color: "#E8799F",
    });
    const ids = createDefaultSymptomRecords().map((record) => record.id);
    if (custom.ok) {
      ids.push(custom.record.id);
    }

    expect(custom.ok).toBe(true);
    expect(Math.max(...ids.map((id) => id.length))).toBeLessThanOrEqual(MAX_SYMPTOM_ID_LENGTH);
  });
});

describe("import-service custom symptoms follow written days", () => {
  const jawPain = {
    id: "custom_a",
    slug: "jaw-pain",
    label: "Jaw pain",
    icon: "🔥",
    color: "#E8799F",
    isArchived: false,
    sortOrder: 900,
    isDefault: false,
  };

  it("creates no symptom when every referencing day is skipped", async () => {
    const { storage, symptoms, dayLogs } = createStatefulStorage();
    dayLogs.set("2026-03-10", dayLog("2026-03-10", { mood: 4 }));
    const before = symptoms.length;
    const file = envelope({
      symptoms: [jawPain],
      dayLogs: [dayLog("2026-03-10", { symptomIDs: ["custom_a"] })],
    });

    const preview = await previewImportBackupEnvelope(storage, file);
    const outcome = await importBackupEnvelope(storage, file);

    expect(outcome.dayLogsSkipped).toBe(1);
    expect(outcome.symptomsAdded).toBe(0);
    expect(preview.symptomsAdded).toBe(0);
    expect(symptoms).toHaveLength(before);
    expect(storage.writeSymptomRecord).not.toHaveBeenCalled();
  });

  it("creates a symptom referenced by one written and one skipped day", async () => {
    const { storage, symptoms, dayLogs } = createStatefulStorage();
    dayLogs.set("2026-03-10", dayLog("2026-03-10", { mood: 4 }));
    const before = symptoms.length;
    const file = envelope({
      symptoms: [jawPain],
      dayLogs: [
        dayLog("2026-03-10", { symptomIDs: ["custom_a"] }),
        dayLog("2026-03-11", { symptomIDs: ["custom_a"] }),
        dayLog("2026-03-12", { symptomIDs: ["custom_a"] }),
      ],
    });

    const preview = await previewImportBackupEnvelope(storage, file);
    expect(storage.writeSymptomRecord).not.toHaveBeenCalled();
    const outcome = await importBackupEnvelope(storage, file);

    expect(outcome.dayLogsAdded).toBe(2);
    expect(outcome.symptomsAdded).toBe(1);
    expect(preview.symptomsAdded).toBe(1);
    expect(symptoms).toHaveLength(before + 1);
    expect(storage.writeSymptomRecord).toHaveBeenCalledTimes(1);
    const minted = symptoms.find((record) => record.label === "Jaw pain");
    expect(dayLogs.get("2026-03-11")?.symptomIDs).toEqual([minted?.id]);
  });

  it("creates no symptom that no day references", async () => {
    const { storage, symptoms } = createStatefulStorage();
    const before = symptoms.length;

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ symptoms: [jawPain], dayLogs: [dayLog("2026-03-10")] }),
    );

    expect(outcome.symptomsAdded).toBe(0);
    expect(symptoms).toHaveLength(before);
  });
});

describe("import-service custom symptom id remap", () => {
  it("remaps a day log's symptomIDs from the backup file's custom-symptom id to the newly minted local id", async () => {
    const { storage, dayLogs, symptoms } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        symptoms: [
          {
            // The id the backup file carries for this symptom. It must be
            // discarded on import (createCustomSymptomRecord always mints a
            // fresh one), so this exact string must never appear anywhere in
            // the stored day log below.
            id: "custom_file_jaw_pain",
            slug: "jaw-pain",
            label: "Jaw pain",
            icon: "🔥",
            color: "#E8799F",
            isArchived: false,
            sortOrder: 900,
            isDefault: false,
          },
        ],
        dayLogs: [
          dayLog("2026-03-10", { symptomIDs: ["custom_file_jaw_pain"] }),
        ],
      }),
    );

    expect(outcome.symptomsAdded).toBe(1);
    expect(outcome.dayLogsAdded).toBe(1);

    const mintedRecord = symptoms.find((record) => record.label === "Jaw pain");
    expect(mintedRecord).toBeDefined();
    expect(mintedRecord?.id).not.toBe("custom_file_jaw_pain");

    const storedDayLog = dayLogs.get("2026-03-10");
    expect(storedDayLog?.symptomIDs).toEqual([mintedRecord?.id]);
    expect(storedDayLog?.symptomIDs).not.toContain("custom_file_jaw_pain");

    // This is the exact check every read path (dashboard/calendar/stats) runs
    // against stored day logs -- before the fix, the stale file id failed it
    // and the mark silently disappeared everywhere.
    expect(
      filterKnownSymptomIDs(symptoms, storedDayLog?.symptomIDs ?? []),
    ).toEqual([mintedRecord?.id]);
  });

  it("maps the file's id onto the EXISTING local record's id when the label already exists on-device", async () => {
    const { storage, dayLogs, symptoms } = createStatefulStorage();
    const preExisting = createCustomSymptomRecord(symptoms, {
      label: "Jaw pain",
      icon: "🔥",
    });
    if (!preExisting.ok) {
      throw new Error("Expected the pre-existing custom symptom to be created");
    }
    symptoms.push(preExisting.record);

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        symptoms: [
          {
            // Same label, a DIFFERENT id from the pre-existing local record --
            // this is what a second device's export of the "same" custom
            // symptom looks like.
            id: "custom_file_jaw_pain_2",
            slug: "jaw-pain",
            label: "Jaw pain",
            icon: "🔥",
            color: "#E8799F",
            isArchived: false,
            sortOrder: 900,
            isDefault: false,
          },
        ],
        dayLogs: [
          dayLog("2026-03-11", { symptomIDs: ["custom_file_jaw_pain_2"] }),
        ],
      }),
    );

    // Additive-merge semantics for the symptom itself are unchanged: a
    // duplicate label is skipped, never added or overwritten.
    expect(outcome.symptomsAdded).toBe(0);
    expect(outcome.dayLogsAdded).toBe(1);

    const storedDayLog = dayLogs.get("2026-03-11");
    expect(storedDayLog?.symptomIDs).toEqual([preExisting.record.id]);
    expect(
      filterKnownSymptomIDs(symptoms, storedDayLog?.symptomIDs ?? []),
    ).toEqual([preExisting.record.id]);
  });

  // A day log carrying no symptomIDs at all -- every entry written before
  // custom symptoms existed looks like this. The remap must decline to
  // override rather than substitute an array, leaving the record on exactly
  // the sanitize path it took before this feature.
  it("imports a day log that carries no symptomIDs field at all", async () => {
    const { storage, dayLogs } = createStatefulStorage();
    const { symptomIDs: _omitted, ...withoutSymptomIDs } = dayLog(
      "2026-03-12",
      { isPeriod: true },
    );

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ dayLogs: [withoutSymptomIDs as DayLogRecord] }),
    );

    expect(outcome.dayLogsAdded).toBe(1);
    expect(outcome.dayLogsRejected).toBe(0);

    const storedDayLog = dayLogs.get("2026-03-12");
    expect(storedDayLog?.isPeriod).toBe(true);
    expect(storedDayLog?.symptomIDs).toEqual([]);
  });

  // Web TestBBTExclusionNeedsAReadingOnEveryWritePath, import side: a file
  // carrying the exclusion restores it beside a reading, drops it beside none,
  // and a file written before it existed imports with every reading counted.
  // Web TestImportReadsTheDetailsAndAPre050FileWithout: a file carrying the
  // details restores them beside a reading, drops them beside none or when
  // malformed, and a file written before them imports without any.
  it("restores the BBT measurement details only beside a reading", async () => {
    const { storage, dayLogs } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        dayLogs: [
          dayLog("2026-03-12", { bbt: 36.5, bbtTime: "06:45", bbtSite: "vaginal", newThermometer: true }),
          dayLog("2026-03-13", { isPeriod: true, bbtTime: "06:45", bbtSite: "oral", newThermometer: true }),
          dayLog("2026-03-14", { bbt: 36.6, bbtTime: "6:45", bbtSite: "ear" as "oral" }),
          dayLog("2026-03-15", { bbt: 36.6 }),
        ],
      }),
    );

    expect(outcome.dayLogsAdded).toBe(4);
    expect(dayLogs.get("2026-03-12")).toMatchObject({
      bbtTime: "06:45",
      bbtSite: "vaginal",
      newThermometer: true,
    });
    for (const date of ["2026-03-13", "2026-03-14", "2026-03-15"]) {
      expect(dayLogs.get(date)).not.toHaveProperty("bbtTime");
      expect(dayLogs.get(date)).not.toHaveProperty("bbtSite");
      expect(dayLogs.get(date)).not.toHaveProperty("newThermometer");
    }
  });

  it("restores the BBT exclusion only beside a reading", async () => {
    const { storage, dayLogs } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        dayLogs: [
          dayLog("2026-03-12", { bbt: 36.5, bbtExcluded: true }),
          dayLog("2026-03-13", { isPeriod: true, bbtExcluded: true }),
          dayLog("2026-03-14", { bbt: 36.6 }),
        ],
      }),
    );

    expect(outcome.dayLogsAdded).toBe(3);
    expect(dayLogs.get("2026-03-12")?.bbtExcluded).toBe(true);
    expect(dayLogs.get("2026-03-13")).not.toHaveProperty("bbtExcluded");
    expect(dayLogs.get("2026-03-14")).not.toHaveProperty("bbtExcluded");
  });

  it("drops non-string symptom ids on their own and keeps preview and apply in agreement", async () => {
    const malformed = {
      ...dayLog("2026-03-12", { isPeriod: true }),
      symptomIDs: [5, null, { id: "x" }, "  cramps  ", "cramps"],
    } as unknown as DayLogRecord;
    const file = envelope({ dayLogs: [malformed] });

    const preview = await previewImportBackupEnvelope(
      createStatefulStorage().storage,
      file,
    );
    const { storage, dayLogs } = createStatefulStorage();
    const outcome = await importBackupEnvelope(storage, file);

    expect(outcome.dayLogsAdded).toBe(1);
    expect(outcome.dayLogsRejected).toBe(0);
    expect(outcome).toEqual(preview);
    expect(dayLogs.get("2026-03-12")?.symptomIDs).toEqual(["cramps"]);
  });

  // Ids the map has nothing to say about pass through untouched: a built-in
  // id is a stable constant every install shares, so it already resolves.
  // Only the file's own custom ids are rewritten.
  it("leaves a built-in symptom id untouched when the file's custom symptom carries no id", async () => {
    const { storage, dayLogs, symptoms } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        symptoms: [
          {
            // No id at all -- an older export, or a hand-edited file.
            slug: "jaw-pain",
            label: "Jaw pain",
            icon: "🔥",
            color: "#E8799F",
            isArchived: false,
            sortOrder: 900,
            isDefault: false,
          } as unknown as SymptomRecord,
        ],
        dayLogs: [
          dayLog("2026-03-13", { symptomIDs: ["cramps"] }),
        ],
      }),
    );

    expect(outcome.dayLogsAdded).toBe(1);

    // The file never gave the symptom an id, so no day can reference it and
    // it is not created.
    expect(outcome.symptomsAdded).toBe(0);
    expect(symptoms.some((record) => record.label === "Jaw pain")).toBe(false);

    const storedDayLog = dayLogs.get("2026-03-13");
    expect(storedDayLog?.symptomIDs).toEqual(["cramps"]);
  });

  it("drops a symptom that fails validation for a reason other than a duplicate label", async () => {
    const { storage, symptoms } = createStatefulStorage();
    const before = symptoms.length;

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        symptoms: [
          {
            id: "custom_file_blank",
            slug: "blank",
            label: "   ",
            icon: "🔥",
            color: "#E8799F",
            isArchived: false,
            sortOrder: 900,
            isDefault: false,
          },
        ],
      }),
    );

    expect(outcome.symptomsAdded).toBe(0);
    expect(symptoms.length).toBe(before);
  });

  // Built-in labels are reserved in EVERY locale, while the seeded records
  // carry the English ones. A backup from a Russian-locale device therefore
  // collides with a built-in without any local record matching by label --
  // the symptom is skipped and, having nothing to point at, its id is left
  // unmapped rather than guessed.
  it("skips a symptom colliding with a built-in label from another locale without mapping its id", async () => {
    const { storage, dayLogs, symptoms } = createStatefulStorage();
    const before = symptoms.length;

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        symptoms: [
          {
            id: "custom_file_headache_ru",
            slug: "golovnaya-bol",
            label: "Головная боль",
            icon: "🤕",
            color: "#E8799F",
            isArchived: false,
            sortOrder: 900,
            isDefault: false,
          },
        ],
        dayLogs: [
          dayLog("2026-03-14", { symptomIDs: ["custom_file_headache_ru"] }),
        ],
      }),
    );

    expect(outcome.symptomsAdded).toBe(0);
    expect(symptoms.length).toBe(before);

    const storedDayLog = dayLogs.get("2026-03-14");
    expect(storedDayLog?.symptomIDs).toEqual(["custom_file_headache_ru"]);
    // Unmapped and unknown, so it is hidden on read exactly as it always was.
    expect(
      filterKnownSymptomIDs(symptoms, storedDayLog?.symptomIDs ?? []),
    ).toEqual([]);
  });
});

describe("import-service profile restore (pristine-only)", () => {
  function backupProfile(overrides: Partial<ProfileRecord> = {}): ProfileRecord {
    return {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-01",
      cycleLength: 31,
      periodLength: 6,
      trackBBT: true,
      ...overrides,
    };
  }

  it("restores the backup profile on a fresh install (pristine defaults)", async () => {
    const { storage, getProfile } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ profile: backupProfile() }),
    );

    expect(outcome.profileRestored).toBe(true);
    expect(getProfile()).toMatchObject({
      lastPeriodStart: "2026-03-01",
      cycleLength: 31,
      periodLength: 6,
      trackBBT: true,
    });
  });

  it("keeps a default profile that already sits under local day logs, and still adds the rows", async () => {
    const { storage, dayLogs, getProfile } = createStatefulStorage();
    dayLogs.set("2026-02-01", { ...createEmptyDayLogRecord("2026-02-01"), notes: "local" });
    const file = envelope({
      profile: backupProfile(),
      dayLogs: [{ ...createEmptyDayLogRecord("2026-03-02"), mood: 3 }],
    });

    const preview = await previewImportBackupEnvelope(storage, file);
    const outcome = await importBackupEnvelope(storage, file);

    expect(preview.profileRestored).toBe(false);
    expect(outcome.profileRestored).toBe(false);
    // The recorded day, and the start only the file's settings hold.
    expect(outcome.dayLogsAdded).toBe(2);
    expect(dayLogs.has("2026-03-02")).toBe(true);
    expect(dayLogs.get("2026-03-01")).toMatchObject({ isPeriod: true, cycleStart: true });
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(getProfile()).toEqual(createDefaultProfileRecord());
  });

  it("restores the profile on a truly empty device and the preview says so", async () => {
    const { storage, getProfile } = createStatefulStorage();
    const file = envelope({ profile: backupProfile() });

    expect((await previewImportBackupEnvelope(storage, file)).profileRestored).toBe(true);
    expect((await importBackupEnvelope(storage, file)).profileRestored).toBe(true);
    expect(getProfile().lastPeriodStart).toBe("2026-03-01");
  });

  it("never touches the profile on a configured device", async () => {
    const configured = {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-02-14",
      cycleLength: 27,
    };
    const { storage, getProfile } = createStatefulStorage(configured);

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ profile: backupProfile() }),
    );

    expect(outcome.profileRestored).toBe(false);
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(getProfile()).toEqual(configured);
  });

  it("treats any single non-default field — even a language override — as configured", async () => {
    const { storage } = createStatefulStorage({
      ...createDefaultProfileRecord(),
      languageOverride: "it",
    });

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ profile: backupProfile() }),
    );

    expect(outcome.profileRestored).toBe(false);
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("round-trips the crisis-support contact, trimming + capping it via the profile policy", async () => {
    const { storage, getProfile } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        profile: backupProfile({
          crisisContactName: "  Mum  ",
          crisisContactPhone: "07700 900000",
        }),
      }),
    );

    expect(outcome.profileRestored).toBe(true);
    expect(getProfile()).toMatchObject({
      // Trimmed by normalizeCrisisContactName in the policy layer.
      crisisContactName: "Mum",
      crisisContactPhone: "07700 900000",
    });
  });

  it("tolerates a backup that predates the crisis fields (absent → \"\")", async () => {
    const { storage, getProfile } = createStatefulStorage();
    // A v1 backup with no crisis keys at all still restores; the fields land on
    // the "" default via the normalizer's non-string guard.
    const legacy = envelope({ profile: backupProfile() });
    delete (legacy.profile as Record<string, unknown>).crisisContactName;
    delete (legacy.profile as Record<string, unknown>).crisisContactPhone;

    const outcome = await importBackupEnvelope(storage, legacy);

    expect(outcome.profileRestored).toBe(true);
    expect(getProfile()).toMatchObject({
      crisisContactName: "",
      crisisContactPhone: "",
    });
  });

  it("restores valid cycle-day reminders and drops invalid, duplicate and surplus rules", async () => {
    const { storage, getProfile } = createStatefulStorage();
    const valid = {
      id: "cdr_valid",
      cycleDay: 14,
      remindAtHour: 7,
      label: "  vitamins  ",
      showLabel: true,
    };
    const surplus = Array.from({ length: 12 }, (_, index) => ({
      id: `extra_${index}`,
      cycleDay: 20,
      remindAtHour: 9,
      label: "",
      showLabel: false,
    }));
    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        profile: backupProfile({
          cycleDayReminders: [
            valid,
            { ...valid },
            { id: "bad day", cycleDay: 14, remindAtHour: 9, label: "", showLabel: false },
            { id: "day91", cycleDay: 91, remindAtHour: 9, label: "", showLabel: false },
            { id: "hour24", cycleDay: 5, remindAtHour: 24, label: "", showLabel: false },
            { id: "bidi", cycleDay: 5, remindAtHour: 9, label: "a‮b", showLabel: true },
            { id: "long", cycleDay: 5, remindAtHour: 9, label: "x".repeat(65), showLabel: false },
            ...surplus,
          ],
        } as never),
      }),
      { restoreReminders: true },
    );

    expect(outcome.profileRestored).toBe(true);
    const restored = getProfile().cycleDayReminders ?? [];
    expect(restored).toHaveLength(10);
    // The label is kept, but showing it on this device's lock screen is an
    // opt-in a backup file cannot carry over.
    expect(restored[0]).toEqual({ ...valid, label: "vitamins", showLabel: false });
    expect(restored.some((rule) => rule.showLabel)).toBe(false);
    expect(restored.map((rule) => rule.id)).not.toContain("bidi");
    expect(restored.map((rule) => rule.id)).not.toContain("long");
    expect(restored.map((rule) => rule.id)).not.toContain("day91");
    expect(restored.map((rule) => rule.id)).not.toContain("hour24");
    expect(restored.map((rule) => rule.id)).not.toContain("bad day");
  });

  it("does not overwrite a device that already holds cycle-day reminders", async () => {
    const { storage, getProfile } = createStatefulStorage();
    const existing = {
      id: "cdr_existing",
      cycleDay: 3,
      remindAtHour: 9,
      label: "",
      showLabel: false,
    };
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      cycleDayReminders: [existing],
    });

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ profile: backupProfile() }),
    );

    expect(outcome.profileRestored).toBe(false);
    expect(getProfile().cycleDayReminders).toEqual([existing]);
  });

  it("drops a managed reminder-email preference an older backup still carries", async () => {
    // Transition tolerance: reminder emails were a managed-cloud delivery
    // channel and the profile flag went with them. A backup written before the
    // removal still carries `managedReminderEmailsEnabled`; it must restore
    // like any other legacy backup, with the unknown field simply dropped
    // rather than smuggled back into the stored profile.
    const { storage, getProfile } = createStatefulStorage();
    const legacy = envelope({ profile: backupProfile() });
    (legacy.profile as unknown as Record<string, unknown>).managedReminderEmailsEnabled =
      true;

    const outcome = await importBackupEnvelope(storage, legacy);

    expect(outcome.profileRestored).toBe(true);
    expect(getProfile()).toMatchObject({
      lastPeriodStart: "2026-03-01",
      cycleLength: 31,
    });
    expect(getProfile()).not.toHaveProperty("managedReminderEmailsEnabled");
  });

  it("counts a crisis-contact-only backup as non-default, and never clobbers a device that already has one", async () => {
    // A crisis contact alone is a non-default field (it is enumerated by the
    // pristine comparison), so it restores onto a fresh device.
    const fresh = createStatefulStorage();
    const restored = await importBackupEnvelope(
      fresh.storage,
      envelope({
        profile: {
          ...createDefaultProfileRecord(),
          crisisContactName: "Mum",
          crisisContactPhone: "0123",
        },
      }),
    );
    expect(restored.profileRestored).toBe(true);
    expect(fresh.getProfile()).toMatchObject({
      crisisContactName: "Mum",
      crisisContactPhone: "0123",
    });

    // Conversely, a device that already has a crisis contact set is "configured"
    // — an import must never overwrite the owner's safety data.
    const configured = createStatefulStorage({
      ...createDefaultProfileRecord(),
      crisisContactName: "My person",
      crisisContactPhone: "0999",
    });
    const blocked = await importBackupEnvelope(
      configured.storage,
      envelope({ profile: backupProfile() }),
    );
    expect(blocked.profileRestored).toBe(false);
    expect(configured.storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("collapses invalid backup profile values to safe defaults instead of failing", async () => {
    const { storage, getProfile } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        profile: {
          ...backupProfile(),
          cycleLength: 9000,
          periodLength: -3,
          lastPeriodStart: "not-a-date",
          temperatureUnit: "kelvin",
          languageOverride: "xx",
          reminderTime: "99:99",
        } as unknown as ProfileRecord,
      }),
    );

    expect(outcome.profileRestored).toBe(true);
    expect(getProfile()).toMatchObject({
      cycleLength: 90,
      periodLength: 1,
      lastPeriodStart: null,
      temperatureUnit: "c",
      languageOverride: null,
      reminderTime: "20:00",
    });
  });

  it("drops a backup cycle start that lies after today and keeps one up to today", async () => {
    const future = createStatefulStorage();
    // two days ahead, so a run that crosses midnight still imports a future date
    const ahead = new Date();
    ahead.setDate(ahead.getDate() + 2);
    const aheadValue = formatLocalDate(ahead);

    const futureOutcome = await importBackupEnvelope(
      future.storage,
      envelope({
        profile: { ...backupProfile(), lastPeriodStart: aheadValue },
      }),
    );

    expect(futureOutcome.profileRestored).toBe(true);
    expect(future.getProfile().lastPeriodStart).toBeNull();
    expect(future.getProfile().cycleLength).toBe(backupProfile().cycleLength);

    const today = createStatefulStorage();
    const todayValue = formatLocalDate(new Date());
    await importBackupEnvelope(
      today.storage,
      envelope({
        profile: { ...backupProfile(), lastPeriodStart: ` ${todayValue} ` },
      }),
    );

    expect(today.getProfile().lastPeriodStart).toBe(todayValue);
  });

  it("does not report a restore when the backup profile is missing or not an object", async () => {
    const { storage } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ profile: undefined as unknown as ProfileRecord }),
    );

    expect(outcome.profileRestored).toBe(false);
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("does not report a restore when the backup profile only carries defaults", async () => {
    const { storage } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ profile: createDefaultProfileRecord() }),
    );

    expect(outcome.profileRestored).toBe(false);
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });
});

describe("previewImportBackupEnvelope (dry-run)", () => {
  it("computes the same counts as the apply without writing anything", async () => {
    const seededEnvelope = envelope({
      profile: {
        ...createDefaultProfileRecord(),
        lastPeriodStart: "2026-03-01",
      },
      dayLogs: [
        dayLog("2026-03-10", {
          isPeriod: true,
          flow: "medium",
          symptomIDs: ["custom_a"],
        }),
        dayLog("2026-03-11", { mood: 3 }),
        dayLog("not-a-date", { notes: "bad" }),
      ],
      symptoms: [
        {
          id: "custom_a",
          slug: "jaw-pain",
          label: "Jaw pain",
          icon: "🔥",
          color: "#E8799F",
          isArchived: false,
          sortOrder: 900,
          isDefault: false,
        },
      ],
    });

    const previewSide = createStatefulStorage();
    previewSide.dayLogs.set(
      "2026-03-11",
      dayLog("2026-03-11", { notes: "already here" }),
    );
    const preview = await previewImportBackupEnvelope(
      previewSide.storage,
      seededEnvelope,
    );

    expect(previewSide.storage.writeDayLogRecord).not.toHaveBeenCalled();
    expect(previewSide.storage.writeSymptomRecord).not.toHaveBeenCalled();
    expect(previewSide.storage.writeProfileRecord).not.toHaveBeenCalled();
    expect(previewSide.dayLogs.has("2026-03-10")).toBe(false);

    const applySide = createStatefulStorage();
    applySide.dayLogs.set(
      "2026-03-11",
      dayLog("2026-03-11", { notes: "already here" }),
    );
    const applied = await importBackupEnvelope(applySide.storage, seededEnvelope);

    expect(preview).toEqual(applied);
    expect(preview).toEqual({
      // One is the start only the file's settings hold.
      dayLogsAdded: 2,
      dayLogsSkipped: 1,
      dayLogsRejected: 1,
      dayLogsUnrecognized: 0,
      symptomsAdded: 1,
      // The device already holds a day log, so it is not pristine.
      profileRestored: false,
      pregnanciesAdded: 0,
      pregnanciesSkipped: 0,
      kickSessionsAdded: 0,
      kickSessionsSkipped: 0,
      contractionSessionsAdded: 0,
      contractionSessionsSkipped: 0,
      postpartumRecordsAdded: 0,
      postpartumRecordsSkipped: 0,
      screeningResponsesAdded: 0,
      screeningResponsesSkipped: 0,
      recordsLeftOut: 0,
      screeningResponsesUnreadable: 0,
      cycleStartsLeftOut: 0,
      symptomsOverLimit: 0,
      reminderSettingsAvailable: false,
      deviceHasSettings: true,
      settingsOnOffer: false,
      settingsTaken: false,
      crisisContact: "",
    });
  });
});

describe("import-service v1 compatibility", () => {
  it("imports a v1 file exactly as before: no pregnancy-mode keys touched, all new counts stay zero", async () => {
    const { storage, dayLogs } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 1,
        dayLogs: [dayLog("2026-03-10", { mood: 3 })],
      }),
    );

    expect(outcome).toEqual({
      dayLogsAdded: 1,
      dayLogsSkipped: 0,
      dayLogsRejected: 0,
      dayLogsUnrecognized: 0,
      symptomsAdded: 0,
      profileRestored: false,
      pregnanciesAdded: 0,
      pregnanciesSkipped: 0,
      kickSessionsAdded: 0,
      kickSessionsSkipped: 0,
      contractionSessionsAdded: 0,
      contractionSessionsSkipped: 0,
      postpartumRecordsAdded: 0,
      postpartumRecordsSkipped: 0,
      screeningResponsesAdded: 0,
      screeningResponsesSkipped: 0,
      recordsLeftOut: 0,
      screeningResponsesUnreadable: 0,
      cycleStartsLeftOut: 0,
      symptomsOverLimit: 0,
      reminderSettingsAvailable: false,
      deviceHasSettings: false,
      settingsOnOffer: false,
      settingsTaken: false,
      crisisContact: "",
    });
    expect(dayLogs.has("2026-03-10")).toBe(true);
    // A v1 file never carries pregnancy-mode keys, so the pregnancy repos are
    // not read or written at all -- not just "read and found empty".
    expect(storage.listPregnancyRecords).not.toHaveBeenCalled();
    expect(storage.listKickSessions).not.toHaveBeenCalled();
    expect(storage.listContractionSessions).not.toHaveBeenCalled();
    expect(storage.writePregnancyRecord).not.toHaveBeenCalled();
    expect(storage.writeKickSession).not.toHaveBeenCalled();
    expect(storage.writeContractionSession).not.toHaveBeenCalled();
    // Likewise the postpartum/screening repos are untouched by a v1 file.
    expect(storage.listPostpartumRecords).not.toHaveBeenCalled();
    expect(storage.listScreeningResponses).not.toHaveBeenCalled();
    expect(storage.writePostpartumRecord).not.toHaveBeenCalled();
    expect(storage.writeScreeningResponse).not.toHaveBeenCalled();
  });
});

// Every imported record is stored under a freshly minted id, never the file's.
function storedOnly<T>(records: Map<string, T>): T {
  const values = [...records.values()];
  expect(values).toHaveLength(1);
  return values[0] as T;
}

function expectMintedID(id: string, prefix: string, fileID: string) {
  expect(id).not.toBe(fileID);
  expect(id).toMatch(new RegExp(`^${prefix}_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`));
}

describe("import-service apply (pregnancy-mode collections, v2)", () => {
  it("imports pregnancy records, kick sessions, and contraction sessions additively onto a fresh install under fresh ids", async () => {
    const { storage, pregnancies, kickSessions, contractionSessions } =
      createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 2,
        pregnancies: [pregnancyRecord({ id: "p1", status: "active" })],
        kickSessions: [kickSession({ id: "k1", kickCount: 7 })],
        contractionSessions: [contractionSession({ id: "c1" })],
      }),
    );

    expect(outcome).toMatchObject({
      pregnanciesAdded: 1,
      pregnanciesSkipped: 0,
      kickSessionsAdded: 1,
      kickSessionsSkipped: 0,
      contractionSessionsAdded: 1,
      contractionSessionsSkipped: 0,
    });
    const pregnancy = storedOnly(pregnancies);
    expect(pregnancy).toMatchObject({ status: "active" });
    expectMintedID(pregnancy.id, "pregnancy", "p1");
    const kick = storedOnly(kickSessions);
    expect(kick).toMatchObject({ kickCount: 7 });
    expectMintedID(kick.id, "kick", "k1");
    expectMintedID(storedOnly(contractionSessions).id, "contraction", "c1");
  });

  it("never stores a file-chosen id as a key, however long or odd it is", async () => {
    const { storage, pregnancies } = createStatefulStorage();
    const hostileID = `../${"x".repeat(5000)}`;

    await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 2,
        pregnancies: [pregnancyRecord({ id: hostileID, status: "ended", endedAt: "2025-06-01" })],
      }),
    );

    expectMintedID(storedOnly(pregnancies).id, "pregnancy", hostileID);
  });

  it("skips a pregnancy record, kick session, or contraction session whose content already exists on-device, whatever its id", async () => {
    const { storage, pregnancies, kickSessions, contractionSessions } =
      createStatefulStorage();
    pregnancies.set(
      "p1",
      pregnancyRecord({ id: "p1", status: "ended", endedAt: "2025-06-01" }),
    );
    kickSessions.set("k1", kickSession({ id: "k1", kickCount: 5 }));
    contractionSessions.set("c1", contractionSession({ id: "c1" }));

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 2,
        pregnancies: [
          pregnancyRecord({ id: "other-id", status: "ended", endedAt: "2025-06-01" }),
        ],
        kickSessions: [kickSession({ id: "k1", kickCount: 5 })],
        contractionSessions: [contractionSession({ id: "c-other" })],
      }),
    );

    expect(outcome).toMatchObject({
      pregnanciesAdded: 0,
      pregnanciesSkipped: 1,
      kickSessionsAdded: 0,
      kickSessionsSkipped: 1,
      contractionSessionsAdded: 0,
      contractionSessionsSkipped: 1,
    });
    expect(storage.writePregnancyRecord).not.toHaveBeenCalled();
    expect(storage.writeKickSession).not.toHaveBeenCalled();
    expect(storage.writeContractionSession).not.toHaveBeenCalled();
  });

  it("recognises a record edited since the backup by its start, so an ended record never returns as active", async () => {
    const { storage, pregnancies, contractionSessions, postpartumRecords } =
      createStatefulStorage();
    pregnancies.set(
      "p1",
      pregnancyRecord({ id: "p1", status: "ended", endedAt: "2026-09-20", endReason: "birth" }),
    );
    contractionSessions.set("c1", contractionSession({ id: "c1" }));
    postpartumRecords.set(
      "pp1",
      postpartumRecord({ id: "pp1", status: "ended", endedAt: "2026-05-01", endReason: "manual" }),
    );

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        pregnancies: [pregnancyRecord({ id: "p1", status: "active" })],
        contractionSessions: [
          contractionSession({
            id: "c1",
            contractions: [{ startedAt: "2026-03-10T10:05:00.000Z", durationSeconds: 45 }],
          }),
        ],
        postpartumRecords: [postpartumRecord({ id: "pp1", status: "active" })],
      }),
    );

    expect(outcome).toMatchObject({
      pregnanciesAdded: 0,
      pregnanciesSkipped: 1,
      contractionSessionsAdded: 0,
      contractionSessionsSkipped: 1,
      postpartumRecordsAdded: 0,
      postpartumRecordsSkipped: 1,
    });
    expect([...pregnancies.values()].map((record) => record.status)).toEqual(["ended"]);
    expect([...postpartumRecords.values()].map((record) => record.status)).toEqual([
      "ended",
    ]);
    expect(contractionSessions.size).toBe(1);
  });

  it("never overwrites a pregnancy record, kick session, or contraction session whose id already exists on-device", async () => {
    const { storage, pregnancies, kickSessions, contractionSessions } =
      createStatefulStorage();
    pregnancies.set(
      "p1",
      pregnancyRecord({ id: "p1", status: "ended", endedAt: "2025-06-01" }),
    );
    kickSessions.set("k1", kickSession({ id: "k1", kickCount: 5 }));
    contractionSessions.set("c1", contractionSession({ id: "c1" }));

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 2,
        pregnancies: [pregnancyRecord({ id: "p1", status: "active", startedAt: "2026-01-15" })],
        kickSessions: [kickSession({ id: "k1", kickCount: 99 })],
        contractionSessions: [contractionSession({ id: "c1", startedAt: "2026-03-10T23:00:00.000Z" })],
      }),
    );

    expect(outcome).toMatchObject({
      pregnanciesAdded: 1,
      kickSessionsAdded: 1,
      contractionSessionsAdded: 1,
    });
    expect(pregnancies.get("p1")?.status).toBe("ended");
    expect(kickSessions.get("k1")?.kickCount).toBe(5);
    expect(contractionSessions.get("c1")?.startedAt).toBe("2026-03-10T10:00:00.000Z");
    expect(pregnancies.size).toBe(2);
    expect(kickSessions.size).toBe(2);
    expect(contractionSessions.size).toBe(2);
  });

  it("adds nothing when the same backup is imported twice", async () => {
    const { storage, pregnancies, kickSessions, contractionSessions } =
      createStatefulStorage();
    const backup = envelope({
      formatVersion: 2,
      pregnancies: [pregnancyRecord({ id: "p1", status: "ended", endedAt: "2025-06-01" })],
      kickSessions: [kickSession({ id: "k1", kickCount: 7 })],
      contractionSessions: [contractionSession({ id: "c1" })],
    });

    await importBackupEnvelope(storage, backup);
    const second = await importBackupEnvelope(storage, backup);

    expect(second).toMatchObject({
      pregnanciesAdded: 0,
      pregnanciesSkipped: 1,
      kickSessionsAdded: 0,
      kickSessionsSkipped: 1,
      contractionSessionsAdded: 0,
      contractionSessionsSkipped: 1,
    });
    expect(pregnancies.size).toBe(1);
    expect(kickSessions.size).toBe(1);
    expect(contractionSessions.size).toBe(1);
  });

  it("skips an imported active pregnancy record when the device already has a DIFFERENT active record (never overwrites, never ends, never throws)", async () => {
    const { storage, pregnancies } = createStatefulStorage();
    pregnancies.set(
      "device-active",
      pregnancyRecord({ id: "device-active", status: "active", edd: "2026-11-01" }),
    );

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 2,
        pregnancies: [pregnancyRecord({ id: "incoming-active", status: "active", startedAt: "2026-01-15" })],
      }),
    );

    expect(outcome).toMatchObject({ pregnanciesAdded: 0, pregnanciesSkipped: 1 });
    expect(pregnancies.size).toBe(1);
    expect(pregnancies.get("device-active")).toMatchObject({
      id: "device-active",
      status: "active",
    });
  });

  it("orders pregnancy-record imports ended-before-active so an ended+active pair from the same file both apply deterministically", async () => {
    const { storage, pregnancies } = createStatefulStorage();

    // Active listed first in the file; the ended record must still apply
    // (it never conflicts) and the active one must still win (nothing else
    // is active yet, on-device or earlier in this batch).
    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 2,
        pregnancies: [
          pregnancyRecord({ id: "new-active", status: "active", startedAt: "2026-01-15" }),
          pregnancyRecord({ id: "old-ended", status: "ended", endedAt: "2025-06-01" }),
        ],
      }),
    );

    expect(outcome).toMatchObject({ pregnanciesAdded: 2, pregnanciesSkipped: 0 });
    expect([...pregnancies.values()].map((record) => record.status).sort()).toEqual([
      "active",
      "ended",
    ]);
  });

  it("skips the second of two active pregnancy records in the same file, keeping the first", async () => {
    const { storage, pregnancies } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 2,
        pregnancies: [
          pregnancyRecord({ id: "first-active", status: "active", edd: "2026-09-01" }),
          pregnancyRecord({ id: "second-active", status: "active", edd: "2026-10-01", startedAt: "2026-01-15" }),
        ],
      }),
    );

    expect(outcome).toMatchObject({ pregnanciesAdded: 1, pregnanciesSkipped: 1 });
    expect(storedOnly(pregnancies).edd).toBe("2026-09-01");
  });

  it("counts a malformed pregnancy record, kick session, and contraction session as skipped without aborting the rest of the import", async () => {
    const { storage, pregnancies, kickSessions, contractionSessions } =
      createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 2,
        pregnancies: [
          { status: "active" } as unknown as PregnancyRecord, // missing id
          pregnancyRecord({ id: "valid-pregnancy" }),
        ],
        kickSessions: [
          { id: "bad-kick", date: "not-a-date" } as unknown as KickCountSession,
          kickSession({ id: "valid-kick" }),
        ],
        contractionSessions: [
          { id: "bad-contraction" } as unknown as ContractionSession, // missing date/startedAt
          contractionSession({ id: "valid-contraction" }),
        ],
      }),
    );

    expect(outcome).toMatchObject({
      pregnanciesAdded: 1,
      pregnanciesSkipped: 1,
      kickSessionsAdded: 1,
      kickSessionsSkipped: 1,
      contractionSessionsAdded: 1,
      contractionSessionsSkipped: 1,
    });
    expect(pregnancies.size).toBe(1);
    expect(kickSessions.size).toBe(1);
    expect(contractionSessions.size).toBe(1);
  });

  it("restores pregnancies, kick sessions, and contraction sessions from a v2 JSON backup string on a fresh install (export -> import round trip)", async () => {
    const { storage, pregnancies, kickSessions, contractionSessions } =
      createStatefulStorage();

    const rawJson = JSON.stringify(
      envelope({
        formatVersion: 2,
        pregnancies: [
          pregnancyRecord({ id: "p1", status: "ended", endedAt: "2025-06-01", endReason: "birth" }),
        ],
        kickSessions: [kickSession({ id: "k1", date: "2026-03-05", kickCount: 12 })],
        contractionSessions: [
          contractionSession({
            id: "c1",
            date: "2026-01-01",
            // The entry's startedAt must fall within [session startedAt,
            // +24h) or sanitizeContractionSession's bounds check drops it.
            startedAt: "2026-01-01T10:00:00.000Z",
            contractions: [{ startedAt: "2026-01-01T10:05:00.000Z", durationSeconds: 45 }],
          }),
        ],
      }),
    );

    const result = await restoreFromJSONBackup(storage, rawJson);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.outcome).toMatchObject({
        pregnanciesAdded: 1,
        kickSessionsAdded: 1,
        contractionSessionsAdded: 1,
      });
    }
    expect(storedOnly(pregnancies)).toMatchObject({
      status: "ended",
      endReason: "birth",
    });
    expect(storedOnly(kickSessions)).toMatchObject({ kickCount: 12 });
    expect(storedOnly(contractionSessions).contractions).toEqual([
      { startedAt: "2026-01-01T10:05:00.000Z", durationSeconds: 45 },
    ]);
  });
});

describe("import-service apply (postpartum restarted for the same birth)", () => {
  // Ending postpartum and starting it again for the same birth leaves two
  // records sharing startedAt (the birth date): one ended, one active.
  const endedSibling = postpartumRecord({
    id: "pp-ended",
    status: "ended",
    endedAt: "2026-04-01",
    endReason: "manual",
  });
  const activeSibling = postpartumRecord({ id: "pp-active", status: "active" });

  it("keeps a valid feeding status and drops invalid entries on import", async () => {
    const { storage, postpartumRecords } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 4,
        postpartumRecords: [
          postpartumRecord({
            feedingStatus: [
              { since: "2026-02-20", status: "exclusive" },
              { since: "2026-03-01", status: "exclusive" },
              { since: "2026-04-02", status: "mixed" },
              { since: "2026-04-10", status: "none" },
            ],
          } as unknown as Partial<PostpartumRecord>),
        ],
      }),
    );

    expect(outcome).toMatchObject({ postpartumRecordsAdded: 1 });
    expect(storedOnly(postpartumRecords).feedingStatus).toEqual([
      { since: "2026-03-01", status: "exclusive" },
      { since: "2026-04-10", status: "none" },
    ]);
  });

  it("restores both the ended and the active record onto a fresh install", async () => {
    const { storage, postpartumRecords } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [activeSibling, endedSibling],
      }),
    );

    expect(outcome).toMatchObject({
      postpartumRecordsAdded: 2,
      postpartumRecordsSkipped: 0,
    });
    expect(
      [...postpartumRecords.values()].map((record) => record.status).sort(),
    ).toEqual(["active", "ended"]);
  });

  it("still keeps one active record when the file holds two for the same birth", async () => {
    const { storage, postpartumRecords } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [
          activeSibling,
          postpartumRecord({ id: "pp-active-2", status: "active", modeOfDelivery: "cesarean" }),
        ],
      }),
    );

    expect(outcome).toMatchObject({
      postpartumRecordsAdded: 1,
      postpartumRecordsSkipped: 1,
    });
    expect(
      [...postpartumRecords.values()].filter((record) => record.status === "active"),
    ).toHaveLength(1);
  });

  it("never brings an on-device ended record back as active, even alongside its ended sibling", async () => {
    const { storage, postpartumRecords } = createStatefulStorage();
    postpartumRecords.set("pp-device", { ...endedSibling, id: "pp-device" });

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [activeSibling, endedSibling],
      }),
    );

    expect(outcome).toMatchObject({
      postpartumRecordsAdded: 0,
      postpartumRecordsSkipped: 2,
    });
    expect([...postpartumRecords.values()].map((record) => record.status)).toEqual([
      "ended",
    ]);
  });
});

describe("import-service apply (pregnancy restarted the same day)", () => {
  // Ending a pregnancy and starting tracking again on the same day leaves two
  // records sharing startedAt (the day tracking started): one ended, one active.
  const endedSibling = pregnancyRecord({
    id: "p-ended",
    status: "ended",
    endedAt: "2026-01-01",
    endReason: "other",
  });
  const activeSibling = pregnancyRecord({ id: "p-active", status: "active", edd: "2026-10-05" });

  it("restores both the ended and the active pregnancy record onto a fresh install", async () => {
    const { storage, pregnancies } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ formatVersion: 3, pregnancies: [activeSibling, endedSibling] }),
    );

    expect(outcome).toMatchObject({ pregnanciesAdded: 2, pregnanciesSkipped: 0 });
    expect([...pregnancies.values()].map((record) => record.status).sort()).toEqual([
      "active",
      "ended",
    ]);
  });

  it("still keeps one active pregnancy record when the file holds two started the same day", async () => {
    const { storage, pregnancies } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        pregnancies: [activeSibling, pregnancyRecord({ id: "p-active-2", status: "active" })],
      }),
    );

    expect(outcome).toMatchObject({ pregnanciesAdded: 1, pregnanciesSkipped: 1 });
    expect(
      [...pregnancies.values()].filter((record) => record.status === "active"),
    ).toHaveLength(1);
  });

  it("never brings an on-device ended pregnancy record back as active, even alongside its ended sibling", async () => {
    const { storage, pregnancies } = createStatefulStorage();
    pregnancies.set("p-device", { ...endedSibling, id: "p-device" });

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ formatVersion: 3, pregnancies: [activeSibling, endedSibling] }),
    );

    expect(outcome).toMatchObject({ pregnanciesAdded: 0, pregnanciesSkipped: 2 });
    expect([...pregnancies.values()].map((record) => record.status)).toEqual(["ended"]);
  });
});

describe("import-service apply (postpartum + screening collections, v3)", () => {
  it("imports postpartum records and screening responses additively onto a fresh install under fresh ids", async () => {
    const { storage, postpartumRecords, screeningResponses } =
      createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [postpartumRecord({ id: "pp1", status: "active" })],
        screeningResponses: [screeningResponse({ id: "sc1" })],
      }),
    );

    expect(outcome).toMatchObject({
      postpartumRecordsAdded: 1,
      postpartumRecordsSkipped: 0,
      screeningResponsesAdded: 1,
      screeningResponsesSkipped: 0,
    });
    const postpartum = storedOnly(postpartumRecords);
    expect(postpartum).toMatchObject({ status: "active" });
    expectMintedID(postpartum.id, "postpartum", "pp1");
    const screening = storedOnly(screeningResponses);
    expect(screening).toMatchObject({ score: 8 });
    expectMintedID(screening.id, "screening", "sc1");
  });

  it("never overwrites a postpartum record or screening response whose id already exists on-device", async () => {
    const { storage, postpartumRecords, screeningResponses } =
      createStatefulStorage();
    postpartumRecords.set(
      "pp1",
      postpartumRecord({ id: "pp1", status: "ended", endedAt: "2025-06-01", endReason: "manual" }),
    );
    screeningResponses.set("sc1", screeningResponse({ id: "sc1", answers: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], score: 0 }));

    const duplicate = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [
          postpartumRecord({ id: "pp-other", status: "ended", endedAt: "2025-06-01", endReason: "manual" }),
        ],
        screeningResponses: [
          screeningResponse({ id: "sc-other", answers: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], score: 0 }),
        ],
      }),
    );
    expect(duplicate).toMatchObject({
      postpartumRecordsAdded: 0,
      postpartumRecordsSkipped: 1,
      screeningResponsesAdded: 0,
      screeningResponsesSkipped: 1,
    });

    await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [postpartumRecord({ id: "pp1", status: "active", startedAt: "2026-04-01" })],
        screeningResponses: [screeningResponse({ id: "sc1" })],
      }),
    );
    expect(postpartumRecords.get("pp1")?.status).toBe("ended");
    expect(screeningResponses.get("sc1")?.score).toBe(0);
    expect(postpartumRecords.size).toBe(2);
    expect(screeningResponses.size).toBe(2);
  });

  it("skips an imported active postpartum record when the device already has a DIFFERENT active record (never overwrites, never ends, never throws)", async () => {
    const { storage, postpartumRecords } = createStatefulStorage();
    postpartumRecords.set(
      "device-active",
      postpartumRecord({ id: "device-active", status: "active", startedAt: "2026-02-01" }),
    );

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [postpartumRecord({ id: "incoming-active", status: "active" })],
      }),
    );

    expect(outcome).toMatchObject({
      postpartumRecordsAdded: 0,
      postpartumRecordsSkipped: 1,
    });
    expect(postpartumRecords.size).toBe(1);
    expect(postpartumRecords.get("device-active")).toMatchObject({
      id: "device-active",
      status: "active",
    });
  });

  it("orders postpartum imports ended-before-active so an ended+active pair from the same file both apply deterministically", async () => {
    const { storage, postpartumRecords } = createStatefulStorage();

    // Active listed first in the file; the ended record must still apply and
    // the active one must still win (nothing else is active yet).
    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [
          postpartumRecord({ id: "new-active", status: "active", startedAt: "2026-04-01" }),
          postpartumRecord({ id: "old-ended", status: "ended", endedAt: "2025-06-01", endReason: "cycle_returned" }),
        ],
      }),
    );

    expect(outcome).toMatchObject({
      postpartumRecordsAdded: 2,
      postpartumRecordsSkipped: 0,
    });
    expect([...postpartumRecords.values()].map((record) => record.status).sort()).toEqual([
      "active",
      "ended",
    ]);
  });

  it("skips the second of two active postpartum records in the same file, keeping the first", async () => {
    const { storage, postpartumRecords } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [
          postpartumRecord({ id: "first-active", status: "active", startedAt: "2026-02-01" }),
          postpartumRecord({ id: "second-active", status: "active", startedAt: "2026-02-02" }),
        ],
      }),
    );

    expect(outcome).toMatchObject({
      postpartumRecordsAdded: 1,
      postpartumRecordsSkipped: 1,
    });
    expect(storedOnly(postpartumRecords).startedAt).toBe("2026-02-01");
  });

  it("recomputes an imported screening's score + selfHarmFlag from its answers (a drifted stored score is corrected, never trusted)", async () => {
    const { storage, screeningResponses } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        screeningResponses: [
          screeningResponse({
            id: "drifted",
            // Item 10 (self-harm) is non-zero, and the true sum is 4, but the
            // stored score/flag disagree -- the sanitizer must correct both.
            answers: [1, 0, 0, 0, 0, 0, 0, 0, 0, 3],
            score: 99,
            selfHarmFlag: false,
          }),
        ],
      }),
    );

    expect(outcome).toMatchObject({ screeningResponsesAdded: 1 });
    expect(storedOnly(screeningResponses)).toMatchObject({
      score: 4,
      selfHarmFlag: true,
    });
  });

  it("counts a malformed postpartum record and screening response as skipped without aborting the rest", async () => {
    const { storage, postpartumRecords, screeningResponses } =
      createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        postpartumRecords: [
          { status: "active" } as unknown as PostpartumRecord, // missing id
          postpartumRecord({ id: "valid-postpartum" }),
        ],
        screeningResponses: [
          // Wrong answer-vector length → rejected by sanitizeScreeningResponse.
          { id: "bad-screening", date: "2026-03-05", instrument: "epds", answers: [1, 2, 3] } as unknown as ScreeningResponse,
          screeningResponse({ id: "valid-screening" }),
        ],
      }),
    );

    expect(outcome).toMatchObject({
      postpartumRecordsAdded: 1,
      postpartumRecordsSkipped: 1,
      screeningResponsesAdded: 1,
      screeningResponsesSkipped: 1,
    });
    expect(postpartumRecords.size).toBe(1);
    expect(screeningResponses.size).toBe(1);
  });

  it("restores postpartum records and screening responses from a v3 JSON backup string on a fresh install (export -> import round trip)", async () => {
    const { storage, postpartumRecords, screeningResponses } =
      createStatefulStorage();

    const rawJson = JSON.stringify(
      envelope({
        formatVersion: 3,
        postpartumRecords: [
          postpartumRecord({ id: "pp1", status: "ended", endedAt: "2025-06-01", endReason: "manual" }),
        ],
        screeningResponses: [screeningResponse({ id: "sc1", date: "2026-02-20" })],
      }),
    );

    const result = await restoreFromJSONBackup(storage, rawJson);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.outcome).toMatchObject({
        postpartumRecordsAdded: 1,
        screeningResponsesAdded: 1,
      });
    }
    expect(storedOnly(postpartumRecords)).toMatchObject({
      status: "ended",
      endReason: "manual",
    });
    expect(storedOnly(screeningResponses)).toMatchObject({ score: 8 });
  });
});

describe("restoreFromJSONBackup orchestration", () => {
  it("parses then applies in one call", async () => {
    const { storage, dayLogs } = createStatefulStorage();
    const raw = JSON.stringify(
      envelope({ dayLogs: [dayLog("2026-03-20", { mood: 5 })] }),
    );

    const result = await restoreFromJSONBackup(storage, raw);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.outcome.dayLogsAdded).toBe(1);
    }
    expect(dayLogs.has("2026-03-20")).toBe(true);
  });

  it("surfaces a parse error without touching storage", async () => {
    const { storage, dayLogs } = createStatefulStorage();

    const result = await restoreFromJSONBackup(storage, "{broken");

    expect(result).toEqual({ ok: false, errorCode: "malformed" });
    expect(dayLogs.size).toBe(0);
  });
});

describe("previewImportBackupEnvelope (dry-run, v3 collections)", () => {
  it("counts every new collection without writing any of them", async () => {
    const { storage } = createStatefulStorage();

    const preview = await previewImportBackupEnvelope(
      storage,
      envelope({
        formatVersion: 3,
        pregnancies: [
          pregnancyRecord({
            id: "p_dry",
            status: "ended",
            endedAt: "2026-05-01",
            endReason: "birth",
          }),
        ],
        kickSessions: [kickSession({ id: "k_dry" })],
        contractionSessions: [contractionSession({ id: "c_dry" })],
        postpartumRecords: [
          postpartumRecord({
            id: "pp_dry",
            status: "ended",
            endedAt: "2026-06-15",
            endReason: "cycle_returned",
          }),
        ],
        screeningResponses: [screeningResponse({ id: "s_dry" })],
      }),
    );

    expect(preview.pregnanciesAdded).toBe(1);
    expect(preview.kickSessionsAdded).toBe(1);
    expect(preview.contractionSessionsAdded).toBe(1);
    expect(preview.postpartumRecordsAdded).toBe(1);
    expect(preview.screeningResponsesAdded).toBe(1);
    expect(storage.writePregnancyRecord).not.toHaveBeenCalled();
    expect(storage.writeKickSession).not.toHaveBeenCalled();
    expect(storage.writeContractionSession).not.toHaveBeenCalled();
    expect(storage.writePostpartumRecord).not.toHaveBeenCalled();
    expect(storage.writeScreeningResponse).not.toHaveBeenCalled();
  });
});

describe("preview and apply agree on a file repeating a date", () => {
  it("keeps the first record for a repeated date and rejects the repeat in both modes", async () => {
    const file = envelope({
      dayLogs: [
        dayLog("2026-03-10", { mood: 4 }),
        dayLog("2026-03-10", { mood: 1 }),
        dayLog("2026-03-11", { mood: 2 }),
      ],
    });

    const previewSide = createStatefulStorage();
    const preview = await previewImportBackupEnvelope(previewSide.storage, file);
    const applySide = createStatefulStorage();
    const applied = await importBackupEnvelope(applySide.storage, file);

    expect(preview).toEqual(applied);
    expect(applied.dayLogsAdded).toBe(2);
    expect(applied.dayLogsRejected).toBe(1);
    expect(applied.dayLogsSkipped).toBe(0);
    expect(applySide.dayLogs.get("2026-03-10")?.mood).toBe(4);
    expect(previewSide.dayLogs.size).toBe(0);
  });

  it("rejects a repeat of a date whose first record was skipped", async () => {
    const file = envelope({
      dayLogs: [
        dayLog("2026-03-10", { mood: 4 }),
        dayLog("2026-03-10", { mood: 1 }),
      ],
    });
    const make = () => {
      const side = createStatefulStorage();
      side.dayLogs.set("2026-03-10", dayLog("2026-03-10", { notes: "kept" }));
      return side;
    };

    const preview = await previewImportBackupEnvelope(make().storage, file);
    const applySide = make();
    const applied = await importBackupEnvelope(applySide.storage, file);

    expect(preview).toEqual(applied);
    expect(applied.dayLogsSkipped).toBe(1);
    expect(applied.dayLogsRejected).toBe(1);
    expect(applySide.dayLogs.get("2026-03-10")?.notes).toBe("kept");
  });

  it("rejects a record whose date is not a string", async () => {
    const side = createStatefulStorage();
    const outcome = await importBackupEnvelope(
      side.storage,
      envelope({
        dayLogs: [
          { ...dayLog("2026-03-20", { mood: 2 }), date: 20260320 },
        ] as unknown as DayLogRecord[],
      }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsRejected: 1 });
    expect(side.dayLogs.size).toBe(0);
  });

  it("treats a whitespace-padded date as the day it names", async () => {
    const make = () => {
      const side = createStatefulStorage();
      side.dayLogs.set("2026-03-10", dayLog("2026-03-10", { notes: "kept" }));
      return side;
    };
    const file = envelope({
      dayLogs: [
        dayLog("2026-03-10 ", { notes: "padded duplicate" }),
        dayLog("  2026-03-11\n", { mood: 3 }),
        dayLog("2026-03-11", { mood: 1 }),
      ],
    });

    const preview = await previewImportBackupEnvelope(make().storage, file);
    const applySide = make();
    const applied = await importBackupEnvelope(applySide.storage, file);

    expect(preview).toEqual(applied);
    expect(applied).toMatchObject({
      dayLogsAdded: 1,
      dayLogsSkipped: 1,
      dayLogsRejected: 1,
    });
    expect([...applySide.dayLogs.keys()].sort()).toEqual([
      "2026-03-10",
      "2026-03-11",
    ]);
    expect(applySide.dayLogs.get("2026-03-10")?.notes).toBe("kept");
    expect(applySide.dayLogs.get("2026-03-11")?.mood).toBe(3);
  });

  it("remaps a custom symptom whose file id is padded differently from its day reference", async () => {
    const side = createStatefulStorage();
    const outcome = await importBackupEnvelope(
      side.storage,
      envelope({
        symptoms: [
          {
            id: " custom-1 ",
            slug: "jaw pain",
            label: "Jaw pain",
            icon: "🔥",
            color: "#E8799F",
            isArchived: false,
            sortOrder: 900,
            isDefault: false,
          },
        ],
        dayLogs: [dayLog("2026-03-12", { symptomIDs: ["custom-1"] })],
      }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1, symptomsAdded: 1 });
    expect(side.dayLogs.get("2026-03-12")?.symptomIDs).not.toContain(
      "custom-1",
    );
  });

  it("returns identical counts from preview and apply over mixed files", async () => {
    const symptom = (id: string, label: string) => ({
      id,
      slug: label.toLowerCase(),
      label,
      icon: "🔥",
      color: "#E8799F",
      isArchived: false,
      sortOrder: 900,
      isDefault: false,
    });
    const files: ExportBackupEnvelope[] = [
      envelope({ dayLogs: [] }),
      envelope({
        dayLogs: [
          dayLog("2026-04-01", { mood: 3 }),
          dayLog("2026-04-01", { mood: 5 }),
          dayLog("2026-04-01", { notes: "third" }),
          dayLog("bad"),
          dayLog("2026-04-02"),
        ],
        symptoms: [symptom("a", "Jaw pain"), symptom("b", "Jaw pain")],
      }),
      envelope({
        formatVersion: 3,
        dayLogs: [
          dayLog("2026-05-01", { mood: 2 }),
          dayLog("2026-05-01", { mood: 2 }),
        ],
        pregnancies: [
          pregnancyRecord({ id: "p1" }),
          pregnancyRecord({ id: "p1" }),
          pregnancyRecord({ id: "p2" }),
        ],
        kickSessions: [kickSession({ id: "k1" }), kickSession({ id: "k1" })],
        contractionSessions: [
          contractionSession({ id: "c1" }),
          contractionSession({ id: "c1" }),
        ],
        postpartumRecords: [
          postpartumRecord({ id: "pp1" }),
          postpartumRecord({ id: "pp1" }),
        ],
        screeningResponses: [
          screeningResponse({ id: "s1" }),
          screeningResponse({ id: "s1" }),
        ],
      } as Partial<ExportBackupEnvelope>),
    ];

    for (const file of files) {
      const preview = await previewImportBackupEnvelope(
        createStatefulStorage().storage,
        file,
      );
      const applied = await importBackupEnvelope(
        createStatefulStorage().storage,
        file,
      );
      expect(preview).toEqual(applied);
    }
  });
});

describe("import-service profile with untrusted field types", () => {
  // An object whose toString and valueOf are not callable has no primitive
  // value: Number() and String() throw on it. JSON can carry one.
  const unconvertible = { toString: 1, valueOf: 1 };
  const coercedFields = [
    "cycleLength",
    "periodLength",
    "ageGroup",
    "usageGoal",
    "temperatureUnit",
    "reminderTime",
    "reminderLeadDays",
  ] as const;

  it.each(coercedFields)(
    "previews and restores a backup whose %s has no primitive value, defaulting only that field",
    async (field) => {
      const parsed = parseImportEnvelope(
        JSON.stringify({
          app: "ovumcy",
          formatVersion: 3,
          profile: {
            ...createDefaultProfileRecord(),
            hideNotes: true,
            [field]: unconvertible,
          },
        }),
      );
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) {
        return;
      }

      const preview = await previewImportBackupEnvelope(
        createStatefulStorage().storage,
        parsed.envelope,
      );
      expect(preview.profileRestored).toBe(true);

      const { storage, getProfile } = createStatefulStorage();
      await importBackupEnvelope(storage, parsed.envelope);
      expect(getProfile()).toMatchObject({
        hideNotes: true,
        [field]: createDefaultProfileRecord()[field],
      });
    },
  );

  it.each([
    [true, true],
    ["yes", false],
    [1, false],
  ] as const)(
    "restores the LH test setting %p as %p",
    async (imported, restored) => {
      const parsed = parseImportEnvelope(
        JSON.stringify({
          app: "ovumcy",
          formatVersion: 3,
          profile: { ...createDefaultProfileRecord(), trackLHTest: imported },
        }),
      );
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) {
        return;
      }

      const { storage, getProfile } = createStatefulStorage();
      await importBackupEnvelope(storage, parsed.envelope);
      expect(getProfile()).toMatchObject({ trackLHTest: restored });
    },
  );

  it("previews a backup where every profile field but one has no primitive value", async () => {
    const profile: Record<string, unknown> = Object.fromEntries(
      Object.keys(createDefaultProfileRecord()).map((key) => [key, unconvertible]),
    );
    profile.hideNotes = true;
    const parsed = parseImportEnvelope(
      JSON.stringify({ app: "ovumcy", formatVersion: 3, profile }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const preview = await previewImportBackupEnvelope(
      createStatefulStorage().storage,
      parsed.envelope,
    );
    expect(preview.profileRestored).toBe(true);
  });
});

describe("import-service day logs with untrusted field types", () => {
  it("imports a day whose flags, notes and lists have the wrong types without aborting later days", async () => {
    const { storage, dayLogs } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        dayLogs: [
          {
            ...createEmptyDayLogRecord("2026-03-10"),
            isPeriod: "yes",
            cycleStart: 1,
            notes: 42,
            symptomIDs: "cramps",
            cycleFactorKeys: 7,
            mood: 3,
          } as unknown as DayLogRecord,
          dayLog("2026-03-11", { mood: 2 }),
        ],
      }),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 2, dayLogsRejected: 0 });
    expect(dayLogs.get("2026-03-10")).toMatchObject({
      isPeriod: false,
      cycleStart: false,
      notes: "",
      symptomIDs: [],
      cycleFactorKeys: [],
      mood: 3,
    });
    expect(dayLogs.get("2026-03-11")).toMatchObject({ mood: 2 });
  });
});

describe("import-service device settings on a pristine device", () => {
  function settingsProfile(overrides: Partial<ProfileRecord>): ProfileRecord {
    return {
      ...createDefaultProfileRecord(),
      lastPeriodStart: "2026-03-01",
      cycleLength: 31,
      ...overrides,
    };
  }

  it("never turns screen-capture protection off", async () => {
    const { storage, getProfile } = createStatefulStorage();

    const outcome = await importBackupEnvelope(
      storage,
      envelope({ profile: settingsProfile({ screenCaptureProtectionEnabled: false }) }),
    );

    expect(outcome.profileRestored).toBe(true);
    expect(getProfile().screenCaptureProtectionEnabled).toBe(true);
    expect(getProfile().cycleLength).toBe(31);
  });

  it("leaves reminders off unless the preview opt-in is taken, and reports that the backup has some", async () => {
    const backup = envelope({
      profile: settingsProfile({
        dailyLogReminderEnabled: true,
        fertileWindowReminderEnabled: true,
      }),
    });

    const preview = await previewImportBackupEnvelope(createStatefulStorage().storage, backup);
    expect(preview).toMatchObject({ profileRestored: true, reminderSettingsAvailable: true });

    const withoutOptIn = createStatefulStorage();
    await importBackupEnvelope(withoutOptIn.storage, backup);
    expect(withoutOptIn.getProfile()).toMatchObject({
      cycleLength: 31,
      dailyLogReminderEnabled: false,
      fertileWindowReminderEnabled: false,
    });

    const withOptIn = createStatefulStorage();
    await importBackupEnvelope(withOptIn.storage, backup, { restoreReminders: true });
    expect(withOptIn.getProfile()).toMatchObject({
      dailyLogReminderEnabled: true,
      fertileWindowReminderEnabled: true,
    });
  });

  it("restores a profile whose only non-default settings are reminders only on the opt-in", async () => {
    const backup = envelope({
      profile: { ...createDefaultProfileRecord(), dailyLogReminderEnabled: true },
    });

    const preview = await previewImportBackupEnvelope(createStatefulStorage().storage, backup);
    expect(preview).toMatchObject({ profileRestored: false, reminderSettingsAvailable: true });

    const withOptIn = createStatefulStorage();
    const outcome = await importBackupEnvelope(withOptIn.storage, backup, {
      restoreReminders: true,
    });
    expect(outcome.profileRestored).toBe(true);
    expect(withOptIn.getProfile().dailyLogReminderEnabled).toBe(true);
  });

  it("reports no reminder settings when the backup turns none on", async () => {
    const preview = await previewImportBackupEnvelope(
      createStatefulStorage().storage,
      envelope({ profile: settingsProfile({}) }),
    );

    expect(preview.reminderSettingsAvailable).toBe(false);
  });
});

describe("import-service symptom catalog limit", () => {
  function fillCatalog(symptoms: SymptomRecord[], size: number) {
    // The built-in symptoms do not count.
    while (countCustomSymptoms(symptoms) < size) {
      const index = symptoms.length;
      symptoms.push({
        id: `filler_${index}`,
        slug: `filler-${index}`,
        label: `Filler ${index}`,
        icon: "✨",
        color: "#E8799F",
        isArchived: false,
        sortOrder: index,
        isDefault: false,
      });
    }
  }

  function portableSymptom(id: string, label: string): SymptomRecord {
    return {
      id,
      slug: label.toLowerCase(),
      label,
      icon: "✨",
      color: "#E8799F",
      isArchived: false,
      sortOrder: 0,
      isDefault: false,
    };
  }

  it("parses a backup whose catalog exceeds the limit instead of refusing it", () => {
    const symptoms = Array.from({ length: MAX_CUSTOM_SYMPTOMS + 5 }, (_, index) =>
      portableSymptom(`s${index}`, `Symptom ${index}`),
    );

    expect(
      parseImportEnvelope(JSON.stringify({ app: "ovumcy", formatVersion: 3, symptoms })).ok,
    ).toBe(true);
  });

  it("adds new symptoms only while the catalog has room and drops the marks of the rest", async () => {
    const { storage, symptoms, dayLogs } = createStatefulStorage();
    fillCatalog(symptoms, MAX_CUSTOM_SYMPTOMS - 1);

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        symptoms: [portableSymptom("file_a", "Glow"), portableSymptom("file_b", "Spark")],
        dayLogs: [
          dayLog("2026-03-10", { mood: 2, symptomIDs: ["file_a"] }),
          dayLog("2026-03-11", { mood: 3, symptomIDs: ["file_b"] }),
          dayLog("2026-03-12", { mood: 4, symptomIDs: ["file_b"] }),
        ],
      }),
    );

    expect(outcome).toMatchObject({ symptomsAdded: 1, symptomsOverLimit: 1, dayLogsAdded: 3 });
    expect(countCustomSymptoms(symptoms)).toBe(MAX_CUSTOM_SYMPTOMS);
    const glow = symptoms.find((symptom) => symptom.label === "Glow");
    expect(dayLogs.get("2026-03-10")?.symptomIDs).toEqual([glow?.id]);
    expect(dayLogs.get("2026-03-11")?.symptomIDs).toEqual([]);
    expect(dayLogs.get("2026-03-12")?.symptomIDs).toEqual([]);
  });

  it("keeps the new symptoms of one day within the room left in the catalog", async () => {
    const { storage, symptoms, dayLogs } = createStatefulStorage();
    fillCatalog(symptoms, MAX_CUSTOM_SYMPTOMS - 1);

    const outcome = await importBackupEnvelope(
      storage,
      envelope({
        symptoms: [portableSymptom("file_a", "Glow"), portableSymptom("file_b", "Spark")],
        dayLogs: [dayLog("2026-03-10", { mood: 2, symptomIDs: ["file_a", "file_b"] })],
      }),
    );

    expect(outcome).toMatchObject({ symptomsAdded: 1, symptomsOverLimit: 1 });
    expect(countCustomSymptoms(symptoms)).toBe(MAX_CUSTOM_SYMPTOMS);
    expect(dayLogs.get("2026-03-10")?.symptomIDs).toHaveLength(1);
  });

  it("refuses a backup whose symptom list is past the import guardrail", () => {
    const symptoms = new Array(MAX_IMPORT_SYMPTOMS + 1).fill(portableSymptom("s", "Symptom"));

    expect(
      parseImportEnvelope(JSON.stringify({ app: "ovumcy", formatVersion: 3, symptoms })),
    ).toEqual({ ok: false, errorCode: "too_large" });
  });

  it("previews the same over-limit count the apply produces", async () => {
    const backup = envelope({
      symptoms: [portableSymptom("file_a", "Glow"), portableSymptom("file_b", "Spark")],
      dayLogs: [dayLog("2026-03-10", { mood: 2, symptomIDs: ["file_a", "file_b"] })],
    });
    const previewed = createStatefulStorage();
    fillCatalog(previewed.symptoms, MAX_CUSTOM_SYMPTOMS);
    const applied = createStatefulStorage();
    fillCatalog(applied.symptoms, MAX_CUSTOM_SYMPTOMS);

    const preview = await previewImportBackupEnvelope(previewed.storage, backup);
    const outcome = await importBackupEnvelope(applied.storage, backup);

    expect(preview).toEqual(outcome);
    expect(outcome).toMatchObject({ symptomsAdded: 0, symptomsOverLimit: 2 });
  });
});

describe("a cycle start of the file in a period that has a start on this device", () => {
  const period = (date: string, overrides: Partial<DayLogRecord> = {}) =>
    dayLog(date, { isPeriod: true, ...overrides });

  async function restoreInto(
    stored: DayLogRecord[],
    file: DayLogRecord[],
    profile: Partial<ProfileRecord> = {},
  ) {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      cycleLength: 31,
      ...profile,
    });
    for (const record of stored) {
      await storage.writeDayLogRecord(record);
    }
    const preview = await previewImportBackupEnvelope(storage, envelope({ dayLogs: file }));
    const outcome = await importBackupEnvelope(storage, envelope({ dayLogs: file }));
    expect(preview).toEqual(outcome);
    const days = await storage.listDayLogRecordsInRange("2026-01-01", "2026-12-31");
    return { days, marks: days.filter((day) => day.cycleStart).map((day) => day.date), outcome };
  }

  it("keeps the device's start and restores the day without its mark", async () => {
    const { days, marks, outcome } = await restoreInto(
      [period("2026-03-12", { cycleStart: true })],
      [
        period("2026-03-10", { cycleStart: true, isUncertain: true, flow: "light" }),
        period("2026-03-11"),
      ],
    );

    expect(marks).toEqual(["2026-03-12"]);
    expect(days[0]).toMatchObject({ date: "2026-03-10", flow: "light", isUncertain: false });
    expect(outcome).toMatchObject({ dayLogsAdded: 2, dayLogsUnrecognized: 1 });
  });

  it("counts a start given at setup, which has no day of its own", async () => {
    const { marks } = await restoreInto(
      [],
      [period("2026-03-10", { cycleStart: true }), period("2026-03-11")],
      { lastPeriodStart: "2026-03-12" },
    );

    expect(marks).toEqual([]);
  });

  it("restores both starts of one period of the file, and one in another period", async () => {
    const { marks, outcome } = await restoreInto(
      [period("2026-01-05", { cycleStart: true })],
      [
        period("2026-03-10", { cycleStart: true }),
        period("2026-03-12", { cycleStart: true, isUncertain: true }),
      ],
    );

    expect(marks).toEqual(["2026-01-05", "2026-03-10", "2026-03-12"]);
    expect(outcome.dayLogsUnrecognized).toBe(0);
  });
});

it("never overwrites a day saved while the import runs", async () => {
  const storage = createVolatileWebAppStorage();
  const readStored = storage.readStoredDayLogRecord.bind(storage);
  storage.readStoredDayLogRecord = async (date) => {
    const found = await readStored(date);
    await storage.writeDayLogRecord(dayLog(date, { notes: "typed by hand" }));
    return found;
  };

  const outcome = await importBackupEnvelope(
    storage,
    envelope({ dayLogs: [dayLog("2026-03-10", { mood: 2 })] }),
  );

  expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 1 });
  expect((await storage.readDayLogRecord("2026-03-10")).notes).toBe("typed by hand");
});

describe("a file day that withdraws the stored start, while the import runs", () => {
  const spottingDay = dayLog("2026-03-10", { isPeriod: true, flow: "spotting" });

  async function restoreWhile(change: (storage: LocalAppStorage) => Promise<unknown>) {
    const storage = createVolatileWebAppStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      cycleLength: 31,
      lastPeriodStart: "2026-03-10",
    });
    const readStored = storage.readStoredDayLogRecord.bind(storage);
    storage.readStoredDayLogRecord = async (date) => {
      const found = await readStored(date);
      await change(storage);
      return found;
    };
    const outcome = await importBackupEnvelope(storage, envelope({ dayLogs: [spottingDay] }));
    return {
      day: await storage.readDayLogRecord("2026-03-10"),
      outcome,
      start: (await storage.readProfileRecord()).lastPeriodStart,
    };
  }

  it("leaves a day saved meanwhile and the start as they are", async () => {
    const { day, outcome, start } = await restoreWhile((storage) =>
      storage.writeDayLogRecord(dayLog("2026-03-10", { isPeriod: true, flow: "medium" })),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 0, dayLogsSkipped: 1 });
    expect(day.flow).toBe("medium");
    expect(start).toBe("2026-03-10");
  });

  it("adds the day and keeps a start moved meanwhile", async () => {
    const { day, outcome, start } = await restoreWhile((storage) =>
      storage.updateProfileRecord((profile) => ({ ...profile, lastPeriodStart: "2026-03-20" })),
    );

    expect(outcome).toMatchObject({ dayLogsAdded: 1, dayLogsSkipped: 0 });
    expect(day.flow).toBe("spotting");
    expect(start).toBe("2026-03-20");
  });
});
