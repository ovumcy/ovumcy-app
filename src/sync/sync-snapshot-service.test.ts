import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord } from "../models/profile";
import { sanitizeDayLogRecord } from "../services/day-log-policy";
import { normalizeAgeGroup, normalizeUsageGoal } from "../services/profile-settings-policy";
import { sanitizePostpartumRecord } from "../models/postpartum";
import { sanitizeScreeningResponse } from "../models/screening";
import {
  createPregnancyRecord,
  sanitizeContractionSession,
  sanitizeKickCountSession,
  sanitizePregnancyRecord,
  type ContractionSession,
  type KickCountSession,
  type PregnancyRecord,
} from "../models/pregnancy";
import type { PostpartumRecord } from "../models/postpartum";
import type { ScreeningResponse } from "../models/screening";
import { createDefaultSyncPreferencesRecord } from "./sync-contract";
import { createDefaultSymptomRecords } from "../models/symptom";
import { createDefaultBootstrapState } from "../storage/local/storage-contract";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  buildSyncSnapshot,
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  restoreSyncSnapshot,
  snapshotNeedsNewerApp,
  SyncSnapshotFromNewerAppError,
  SYNC_SNAPSHOT_SCHEMA_VERSION,
  SYNC_SNAPSHOT_SHAPE,
  type SyncSnapshotV5,
} from "./sync-snapshot-service";

const sampleKickSession: KickCountSession = {
  id: "kick-1",
  date: "2026-05-01",
  durationMinutes: 30,
  kickCount: 10,
};

const sampleContractionSession: ContractionSession = {
  id: "contraction-1",
  date: "2026-05-10",
  startedAt: "2026-05-10T20:00:00.000Z",
  contractions: [
    { startedAt: "2026-05-10T20:00:00.000Z", durationSeconds: 45 },
    { startedAt: "2026-05-10T20:05:00.000Z", durationSeconds: 50 },
  ],
};

const sampleScreeningResponse: ScreeningResponse = {
  id: "screening-1",
  date: "2026-05-05",
  instrument: "epds",
  answers: [1, 0, 2, 1, 0, 1, 0, 2, 1, 0],
  score: 8,
  selfHarmFlag: false,
};

function sampleActivePostpartum(): PostpartumRecord {
  return {
    id: "postpartum-active-1",
    status: "active",
    startedAt: "2026-05-01",
    modeOfDelivery: "vaginal",
    endedAt: null,
    endReason: null,
  };
}

function sampleEndedPostpartum(id: string): PostpartumRecord {
  return {
    id,
    status: "ended",
    startedAt: "2025-01-10",
    modeOfDelivery: "cesarean",
    endedAt: "2025-03-01",
    endReason: "cycle_returned",
  };
}

function sampleActivePregnancy(): PregnancyRecord {
  return {
    ...createPregnancyRecord({
      edd: "2026-12-01",
      eddBasis: "lmp",
      startedAt: "2026-03-01",
      lmpDate: "2026-02-24",
    }),
    id: "pregnancy-active-1",
  };
}

function sampleEndedPregnancy(id: string): PregnancyRecord {
  return {
    id,
    status: "ended",
    edd: "2025-06-01",
    eddBasis: "ultrasound",
    lmpDate: "2024-08-25",
    schedulePreset: "who2016",
    startedAt: "2024-09-01",
    endedAt: "2025-05-20",
    endReason: "birth",
    modeOfDelivery: "vaginal",
  };
}

function baseSnapshot(overrides: Partial<SyncSnapshotV5> = {}): SyncSnapshotV5 {
  return {
    schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
    createdAt: "2026-05-20T08:00:00.000Z",
    bootstrapState: createDefaultBootstrapState(),
    profile: createDefaultProfileRecord(),
    symptomRecords: [],
    dayLogs: [],
    pregnancies: [],
    kickSessions: [],
    contractionSessions: [],
    postpartumRecords: [],
    screeningResponses: [],
    ...overrides,
  };
}

describe("sync-snapshot-service", () => {
  it("builds a canonical snapshot including the pregnancy collections", async () => {
    const dayLog = {
      ...createEmptyDayLogRecord("2026-03-10"),
      isPeriod: true,
      notes: "Cycle start",
    };
    const symptomRecords = createDefaultSymptomRecords();
    const pregnancy = sampleActivePregnancy();
    const postpartum = sampleActivePostpartum();
    const storage = createLocalAppStorageMock({
      readBootstrapState: jest.fn().mockResolvedValue({
        ...createDefaultBootstrapState(),
        hasCompletedOnboarding: true,
        profileVersion: 2,
        incompleteOnboardingStep: null,
      }),
      readDayLogSummary: jest.fn().mockResolvedValue({
        totalEntries: 1,
        hasData: true,
        dateFrom: "2026-03-10",
        dateTo: "2026-03-10",
      }),
      listDayLogRecordsInRange: jest.fn().mockResolvedValue([dayLog]),
      listSymptomRecords: jest.fn().mockResolvedValue(symptomRecords),
      listPregnancyRecords: jest.fn().mockResolvedValue([pregnancy]),
      listKickSessions: jest.fn().mockResolvedValue([sampleKickSession]),
      listContractionSessions: jest
        .fn()
        .mockResolvedValue([sampleContractionSession]),
      listPostpartumRecords: jest.fn().mockResolvedValue([postpartum]),
      listScreeningResponses: jest
        .fn()
        .mockResolvedValue([sampleScreeningResponse]),
    });

    const snapshot = await buildSyncSnapshot(storage, new Date("2026-03-20T08:00:00.000Z"));
    const decodedSnapshot = decodeSyncSnapshot(encodeSyncSnapshot(snapshot));

    expect(snapshot).toEqual({
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: "2026-03-20T08:00:00.000Z",
      bootstrapState: expect.objectContaining({
        hasCompletedOnboarding: true,
        profileVersion: 2,
        incompleteOnboardingStep: null,
      }),
      profile: expect.objectContaining({
        cycleLength: 28,
      }),
      symptomRecords,
      dayLogs: [dayLog],
      pregnancies: [pregnancy],
      kickSessions: [sampleKickSession],
      contractionSessions: [sampleContractionSession],
      postpartumRecords: [postpartum],
      screeningResponses: [sampleScreeningResponse],
    });
    expect(decodedSnapshot).toEqual(snapshot);
  });

  it("restores a snapshot by clearing local data and rewriting canonical records", async () => {
    const dayLog = {
      ...createEmptyDayLogRecord("2026-03-12"),
      mood: 4,
    };
    const symptomRecords = createDefaultSymptomRecords();
    const bootstrapState = {
      ...createDefaultBootstrapState(),
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    };
    const storage = createLocalAppStorageMock();
    const syncPreferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      endpointInput: "192.168.1.20:8080",
      normalizedEndpoint: "http://192.168.1.20:8080",
      deviceLabel: "Pixel 7",
      setupStatus: "connected" as const,
      preparedAt: "2026-03-20T08:00:00.000Z",
      lastRemoteGeneration: 123,
      lastSyncedAt: "2026-03-20T08:00:00.000Z",
    };

    await restoreSyncSnapshot(
      storage,
      baseSnapshot({
        createdAt: "2026-03-20T08:00:00.000Z",
        bootstrapState,
        profile: await storage.readProfileRecord(),
        symptomRecords,
        dayLogs: [dayLog],
      }),
      syncPreferences,
    );

    expect(storage.clearAllLocalData).toHaveBeenCalledTimes(1);
    expect(storage.writeBootstrapState).toHaveBeenCalledWith(bootstrapState);
    expect(storage.writeProfileRecord).toHaveBeenCalledWith(
      expect.objectContaining({ cycleLength: 28 }),
    );
    expect(storage.writeSyncPreferencesRecord).toHaveBeenLastCalledWith(
      syncPreferences,
      { restoreInProgress: false, probeBeforeUpload: false },
    );
    expect(storage.writeDayLogRecord).toHaveBeenCalledWith(dayLog);
    expect(storage.writeSymptomRecord).toHaveBeenCalledTimes(symptomRecords.length);
  });

  it("preserves the pregnancyTest field through an encode/decode roundtrip", () => {
    const dayLog = {
      ...createEmptyDayLogRecord("2026-04-05"),
      pregnancyTest: "positive" as const,
    };
    const snapshot = baseSnapshot({
      createdAt: "2026-04-05T08:00:00.000Z",
      symptomRecords: createDefaultSymptomRecords(),
      dayLogs: [dayLog],
    });
    const decoded = decodeSyncSnapshot(encodeSyncSnapshot(snapshot));
    expect(decoded.dayLogs[0]?.pregnancyTest).toBe("positive");
  });

  it("repoints a stored cycle start withdrawn under the earlier rule after restore", async () => {
    const source = createVolatileWebAppStorage();
    await source.writeProfileRecord({
      ...(await source.readProfileRecord()),
      lastPeriodStart: "2026-04-12",
    });
    await source.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-01"),
      isPeriod: true,
      cycleStart: true,
    });
    await source.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-04-12"), mood: 3 });
    const snapshot = decodeSyncSnapshot(
      encodeSyncSnapshot(await buildSyncSnapshot(source, new Date("2026-05-20T08:00:00.000Z"))),
    );

    const target = createVolatileWebAppStorage();
    await restoreSyncSnapshot(target, snapshot, createDefaultSyncPreferencesRecord(), {
      sync: jest.fn().mockResolvedValue("scheduled"),
    });

    expect((await target.readProfileRecord()).lastPeriodStart).toBe("2026-03-01");
  });

  it("leaves the repoint state out of the snapshot, so every restore re-reads the stored start", async () => {
    const source = createVolatileWebAppStorage();
    await source.writeProfileRecord({
      ...(await source.readProfileRecord()),
      lastPeriodStart: "2026-04-12",
      storedCycleStartRepointVersion: 1,
    });
    await source.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-01"),
      isPeriod: true,
      cycleStart: true,
    });
    await source.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-04-12"), mood: 3 });
    const built = await buildSyncSnapshot(source, new Date("2026-05-20T08:00:00.000Z"));
    expect(built.profile).not.toHaveProperty("storedCycleStartRepointVersion");

    const target = createVolatileWebAppStorage();
    await restoreSyncSnapshot(
      target,
      decodeSyncSnapshot(encodeSyncSnapshot(built)),
      createDefaultSyncPreferencesRecord(),
      { sync: jest.fn().mockResolvedValue("scheduled") },
    );

    expect((await target.readProfileRecord()).lastPeriodStart).toBe("2026-03-01");
  });

  it("drops a snapshot cycle start dated after today on restore", async () => {
    const source = createVolatileWebAppStorage();
    const built = await buildSyncSnapshot(source, new Date("2026-05-20T08:00:00.000Z"));
    const snapshot = decodeSyncSnapshot(
      encodeSyncSnapshot({
        ...built,
        profile: { ...built.profile, lastPeriodStart: "2999-01-01" },
      }),
    );

    const target = createVolatileWebAppStorage();
    await restoreSyncSnapshot(target, snapshot, createDefaultSyncPreferencesRecord(), {
      sync: jest.fn().mockResolvedValue("scheduled"),
    });

    expect((await target.readProfileRecord()).lastPeriodStart).toBeNull();
  });

  it("re-validates cycle-day reminder rules from a snapshot before storing them", async () => {
    const source = createVolatileWebAppStorage();
    const kept = { id: "cdr_kept", cycleDay: 14, remindAtHour: 7, label: "pill", showLabel: true };
    const snapshot = decodeSyncSnapshot(
      encodeSyncSnapshot(await buildSyncSnapshot(source, new Date("2026-05-20T08:00:00.000Z"))),
    );
    const tampered = {
      ...snapshot,
      profile: {
        ...snapshot.profile,
        cycleDayReminders: [
          kept,
          { id: "cdr_bad", cycleDay: 400, remindAtHour: 9, label: "", showLabel: false },
          { id: "cdr_bidi", cycleDay: 3, remindAtHour: 9, label: "a‮b", showLabel: true },
        ],
      },
    };
    const target = createVolatileWebAppStorage();

    await restoreSyncSnapshot(target, tampered as never, createDefaultSyncPreferencesRecord(), {
      sync: jest.fn().mockResolvedValue("scheduled"),
    });

    expect((await target.readProfileRecord()).cycleDayReminders).toEqual([kept]);
  });

  it("finishes a restore and rebuilds reminders when the stored-start re-read fails", async () => {
    const source = createVolatileWebAppStorage();
    await source.writeProfileRecord({
      ...(await source.readProfileRecord()),
      lastPeriodStart: "2026-04-12",
    });
    const snapshot = decodeSyncSnapshot(
      encodeSyncSnapshot(await buildSyncSnapshot(source, new Date("2026-05-20T08:00:00.000Z"))),
    );
    const target = createVolatileWebAppStorage();
    const listDayLogs = target.listDayLogRecordsInRange.bind(target);
    jest
      .spyOn(target, "listDayLogRecordsInRange")
      .mockImplementation((from, to) =>
        from === "0001-01-01" ? Promise.reject(new Error("read failed")) : listDayLogs(from, to),
      );
    const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };

    await restoreSyncSnapshot(target, snapshot, createDefaultSyncPreferencesRecord(), scheduler);

    const profile = await target.readProfileRecord();
    expect(profile.lastPeriodStart).toBe("2026-04-12");
    expect(profile.storedCycleStartRepointVersion).toBeUndefined();
    expect(scheduler.sync).toHaveBeenCalled();
  });

  it("round-trips the pregnancy, postpartum, and screening collections through encode -> decode -> restore onto fresh storage", async () => {
    const source = createVolatileWebAppStorage();
    const active = sampleActivePregnancy();
    const ended = sampleEndedPregnancy("pregnancy-ended-1");
    const activePostpartum = sampleActivePostpartum();
    const endedPostpartum = sampleEndedPostpartum("postpartum-ended-1");
    await source.writePregnancyRecord(ended);
    await source.writePregnancyRecord(active);
    await source.writeKickSession(sampleKickSession);
    await source.writeContractionSession(sampleContractionSession);
    await source.writePostpartumRecord(endedPostpartum);
    await source.writePostpartumRecord(activePostpartum);
    await source.writeScreeningResponse(sampleScreeningResponse);

    const snapshot = await buildSyncSnapshot(source, new Date("2026-05-20T08:00:00.000Z"));
    expect(snapshot.schemaVersion).toBe(SYNC_SNAPSHOT_SCHEMA_VERSION);
    const decoded = decodeSyncSnapshot(encodeSyncSnapshot(snapshot));

    const target = createVolatileWebAppStorage();
    await restoreSyncSnapshot(target, decoded, createDefaultSyncPreferencesRecord());

    const restoredPregnancies = await target.listPregnancyRecords();
    expect(restoredPregnancies.map((record) => record.id).sort()).toEqual(
      [active.id, ended.id].sort(),
    );
    await expect(target.readActivePregnancy()).resolves.toEqual(
      expect.objectContaining({ id: active.id, status: "active" }),
    );
    await expect(target.listKickSessions()).resolves.toEqual([sampleKickSession]);
    const restoredContractions = await target.listContractionSessions();
    expect(restoredContractions).toHaveLength(1);
    expect(restoredContractions[0]?.contractions).toHaveLength(2);

    const restoredPostpartum = await target.listPostpartumRecords();
    expect(restoredPostpartum.map((record) => record.id).sort()).toEqual(
      [activePostpartum.id, endedPostpartum.id].sort(),
    );
    await expect(target.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ id: activePostpartum.id, status: "active" }),
    );
    await expect(target.listScreeningResponses()).resolves.toEqual([
      expect.objectContaining({ id: sampleScreeningResponse.id, score: 8 }),
    ]);
  });

  it("decodes a legacy v1 snapshot and defaults the pregnancy collections to empty", async () => {
    const legacyPayload = JSON.stringify({
      schemaVersion: 1,
      createdAt: "2026-04-05T08:00:00.000Z",
      bootstrapState: createDefaultBootstrapState(),
      profile: createDefaultProfileRecord(),
      symptomRecords: createDefaultSymptomRecords(),
      dayLogs: [
        {
          date: "2026-03-15",
          isPeriod: true,
          cycleStart: true,
          isUncertain: false,
          flow: "medium",
          mood: 3,
          sexActivity: "none",
          bbt: 0,
          cervicalMucus: "none",
          lhTest: "none",
          // pregnancyTest intentionally omitted (pre-v12 client snapshot)
          cycleFactorKeys: [],
          symptomIDs: [],
          notes: "legacy roundtrip",
        },
      ],
      // pregnancies / kickSessions / contractionSessions intentionally absent
    });
    const decoded = decodeSyncSnapshot(new TextEncoder().encode(legacyPayload));

    expect(decoded.schemaVersion).toBe(SYNC_SNAPSHOT_SCHEMA_VERSION);
    expect(decoded.dayLogs[0]?.date).toBe("2026-03-15");
    expect(decoded.pregnancies).toEqual([]);
    expect(decoded.kickSessions).toEqual([]);
    expect(decoded.contractionSessions).toEqual([]);
    // The postpartum + screening collections also default to empty for a v1 payload.
    expect(decoded.postpartumRecords).toEqual([]);
    expect(decoded.screeningResponses).toEqual([]);
    // The decoder does not transform day-log records — sanitize happens at the
    // storage boundary when restore calls writeDayLogRecord.
    expect(
      (decoded.dayLogs[0] as { pregnancyTest?: string }).pregnancyTest,
    ).toBeUndefined();
  });

  it("decodes a legacy v2 snapshot (pregnancy-mode) and defaults the postpartum + screening collections to empty", () => {
    const legacyV2Payload = JSON.stringify({
      schemaVersion: 2,
      createdAt: "2026-05-01T08:00:00.000Z",
      bootstrapState: createDefaultBootstrapState(),
      profile: createDefaultProfileRecord(),
      symptomRecords: createDefaultSymptomRecords(),
      dayLogs: [],
      pregnancies: [sampleActivePregnancy()],
      kickSessions: [sampleKickSession],
      contractionSessions: [sampleContractionSession],
      // postpartumRecords / screeningResponses intentionally absent (pre-v3).
    });
    const decoded = decodeSyncSnapshot(new TextEncoder().encode(legacyV2Payload));

    expect(decoded.schemaVersion).toBe(SYNC_SNAPSHOT_SCHEMA_VERSION);
    // The pregnancy collections survive the v2 → v3 upgrade untouched...
    expect(decoded.pregnancies).toHaveLength(1);
    expect(decoded.kickSessions).toEqual([sampleKickSession]);
    expect(decoded.contractionSessions).toEqual([sampleContractionSession]);
    // ...while the postpartum + screening collections default to empty.
    expect(decoded.postpartumRecords).toEqual([]);
    expect(decoded.screeningResponses).toEqual([]);
  });

  it("decodes a legacy v3 snapshot (no feeding status) into the current shape", async () => {
    const legacyV3Payload = JSON.stringify({
      schemaVersion: 3,
      createdAt: "2026-05-01T08:00:00.000Z",
      bootstrapState: createDefaultBootstrapState(),
      profile: createDefaultProfileRecord(),
      symptomRecords: createDefaultSymptomRecords(),
      dayLogs: [],
      pregnancies: [],
      kickSessions: [],
      contractionSessions: [],
      postpartumRecords: [sampleActivePostpartum()],
      screeningResponses: [sampleScreeningResponse],
    });
    const decoded = decodeSyncSnapshot(new TextEncoder().encode(legacyV3Payload));

    expect(decoded.schemaVersion).toBe(SYNC_SNAPSHOT_SCHEMA_VERSION);
    expect(snapshotNeedsNewerApp(decoded)).toBe(false);
    const target = createVolatileWebAppStorage();
    await restoreSyncSnapshot(target, decoded, createDefaultSyncPreferencesRecord());
    const restored = await target.readActivePostpartum();
    expect(restored?.id).toBe(sampleActivePostpartum().id);
    expect(restored).not.toHaveProperty("feedingStatus");
  });

  it("round-trips the postpartum feeding status through encode -> decode -> restore", async () => {
    const source = createVolatileWebAppStorage();
    const feedingStatus = [
      { since: "2026-05-01", status: "exclusive" as const },
      { since: "2026-06-12", status: "partial" as const },
    ];
    await source.writePostpartumRecord({ ...sampleActivePostpartum(), feedingStatus });

    const snapshot = await buildSyncSnapshot(source, new Date("2026-06-20T08:00:00.000Z"));
    expect(snapshot.schemaVersion).toBe(5);
    const decoded = decodeSyncSnapshot(encodeSyncSnapshot(snapshot));
    expect(snapshotNeedsNewerApp(decoded)).toBe(false);

    const target = createVolatileWebAppStorage();
    await restoreSyncSnapshot(target, decoded, createDefaultSyncPreferencesRecord());
    await expect(target.readActivePostpartum()).resolves.toEqual(
      expect.objectContaining({ feedingStatus }),
    );
  });

  it("rejects a legacy v2 snapshot missing the pregnancy collections (fail-closed)", () => {
    const missingV2Collections = JSON.stringify({
      schemaVersion: 2,
      createdAt: "2026-05-20T08:00:00.000Z",
      bootstrapState: createDefaultBootstrapState(),
      profile: createDefaultProfileRecord(),
      symptomRecords: [],
      dayLogs: [],
      // pregnancies / kickSessions / contractionSessions omitted → invalid for v2
    });
    expect(() =>
      decodeSyncSnapshot(new TextEncoder().encode(missingV2Collections)),
    ).toThrow("invalid_sync_snapshot");
  });

  it("rejects an unknown schema version (fail-closed)", () => {
    const unknownVersionPayload = JSON.stringify({
      ...baseSnapshot(),
      schemaVersion: 0,
    });
    expect(() =>
      decodeSyncSnapshot(new TextEncoder().encode(unknownVersionPayload)),
    ).toThrow("invalid_sync_snapshot");
  });

  it("rejects a v3 snapshot missing the pregnancy collections (fail-closed)", () => {
    const missingCollections = JSON.stringify({
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: "2026-05-20T08:00:00.000Z",
      bootstrapState: createDefaultBootstrapState(),
      profile: createDefaultProfileRecord(),
      symptomRecords: [],
      dayLogs: [],
      postpartumRecords: [],
      screeningResponses: [],
      // pregnancies / kickSessions / contractionSessions omitted → invalid for v3
    });
    expect(() =>
      decodeSyncSnapshot(new TextEncoder().encode(missingCollections)),
    ).toThrow("invalid_sync_snapshot");
  });

  it("rejects a v3 snapshot missing the postpartum + screening collections (fail-closed)", () => {
    const missingNewCollections = JSON.stringify({
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: "2026-05-20T08:00:00.000Z",
      bootstrapState: createDefaultBootstrapState(),
      profile: createDefaultProfileRecord(),
      symptomRecords: [],
      dayLogs: [],
      pregnancies: [],
      kickSessions: [],
      contractionSessions: [],
      // postpartumRecords / screeningResponses omitted → invalid for v3, the
      // full-shape validation mirroring the pregnancy checks.
    });
    expect(() =>
      decodeSyncSnapshot(new TextEncoder().encode(missingNewCollections)),
    ).toThrow("invalid_sync_snapshot");
  });

  it("skips a malformed pregnancy record inside a v2 snapshot while restoring the rest", async () => {
    const valid = sampleActivePregnancy();
    const malformed: PregnancyRecord = {
      id: "pregnancy-malformed",
      status: "ended",
      edd: "2026-13-40", // invalid calendar date → fails storage sanitize
      eddBasis: "lmp",
      lmpDate: null,
      schedulePreset: "who2016",
      startedAt: "2026-03-01",
      endedAt: "2026-05-01",
      endReason: "loss",
      modeOfDelivery: null,
    };
    const target = createVolatileWebAppStorage();

    await restoreSyncSnapshot(
      target,
      baseSnapshot({
        pregnancies: [malformed, valid],
        kickSessions: [sampleKickSession],
        contractionSessions: [sampleContractionSession],
      }),
      createDefaultSyncPreferencesRecord(),
    );

    const restored = await target.listPregnancyRecords();
    expect(restored.map((record) => record.id)).toEqual([valid.id]);
    await expect(target.listKickSessions()).resolves.toHaveLength(1);
    await expect(target.listContractionSessions()).resolves.toHaveLength(1);
  });

  it("restores ended pregnancy records before the active one (ordering)", async () => {
    const active = sampleActivePregnancy();
    const endedA = sampleEndedPregnancy("pregnancy-ended-a");
    const endedB = sampleEndedPregnancy("pregnancy-ended-b");
    const storage = createLocalAppStorageMock();

    await restoreSyncSnapshot(
      storage,
      // Active listed FIRST in the snapshot to prove restore reorders it last.
      baseSnapshot({ pregnancies: [active, endedA, endedB] }),
      createDefaultSyncPreferencesRecord(),
    );

    const writtenIDs = (storage.writePregnancyRecord as jest.Mock).mock.calls.map(
      (call) => (call[0] as PregnancyRecord).id,
    );
    expect(writtenIDs).toEqual([endedA.id, endedB.id, active.id]);
  });

  it("restores ended postpartum records before the active one (ordering)", async () => {
    const active = sampleActivePostpartum();
    const endedA = sampleEndedPostpartum("postpartum-ended-a");
    const endedB = sampleEndedPostpartum("postpartum-ended-b");
    const storage = createLocalAppStorageMock();

    await restoreSyncSnapshot(
      storage,
      // Active listed FIRST in the snapshot to prove restore reorders it last,
      // mirroring the pregnancy ordering guarantee.
      baseSnapshot({ postpartumRecords: [active, endedA, endedB] }),
      createDefaultSyncPreferencesRecord(),
    );

    const writtenIDs = (storage.writePostpartumRecord as jest.Mock).mock.calls.map(
      (call) => (call[0] as PostpartumRecord).id,
    );
    expect(writtenIDs).toEqual([endedA.id, endedB.id, active.id]);
  });

  it("skips a malformed postpartum record inside a v3 snapshot while restoring the rest", async () => {
    const valid = sampleActivePostpartum();
    const malformed: PostpartumRecord = {
      id: "postpartum-malformed",
      status: "ended",
      startedAt: "2026-13-40", // invalid calendar date → fails storage sanitize
      modeOfDelivery: null,
      endedAt: null,
      endReason: null,
    };
    const target = createVolatileWebAppStorage();

    await restoreSyncSnapshot(
      target,
      baseSnapshot({
        postpartumRecords: [malformed, valid],
        screeningResponses: [sampleScreeningResponse],
      }),
      createDefaultSyncPreferencesRecord(),
    );

    const restored = await target.listPostpartumRecords();
    expect(restored.map((record) => record.id)).toEqual([valid.id]);
    await expect(target.listScreeningResponses()).resolves.toHaveLength(1);
  });

  it("skips a malformed screening response while restoring the valid ones (never aborts)", async () => {
    const valid = sampleScreeningResponse;
    const malformed: ScreeningResponse = {
      id: "screening-malformed",
      date: "2026-05-06",
      instrument: "epds",
      answers: [1, 2, 3], // wrong length → fails storage sanitize
      score: 6,
      selfHarmFlag: false,
    };
    const target = createVolatileWebAppStorage();

    await restoreSyncSnapshot(
      target,
      baseSnapshot({ screeningResponses: [malformed, valid] }),
      createDefaultSyncPreferencesRecord(),
    );

    const restored = await target.listScreeningResponses();
    expect(restored.map((response) => response.id)).toEqual([valid.id]);
  });

  it("restores a PHQ-9 response alongside a stored EPDS one, each on its own shape", async () => {
    const phq9: ScreeningResponse = {
      id: "screening-phq9",
      date: "2026-05-20",
      instrument: "phq9",
      answers: [1, 0, 2, 1, 0, 1, 0, 2, 1],
      score: 0, // stale cache; recomputed from the answers
      selfHarmFlag: false,
    };
    const target = createVolatileWebAppStorage();

    await restoreSyncSnapshot(
      target,
      baseSnapshot({ screeningResponses: [sampleScreeningResponse, phq9] }),
      createDefaultSyncPreferencesRecord(),
    );

    const restored = await target.listScreeningResponses();
    expect(
      restored
        .map(({ id, instrument, score, selfHarmFlag }) => ({ id, instrument, score, selfHarmFlag }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    ).toEqual([
      { id: "screening-1", instrument: "epds", score: 8, selfHarmFlag: false },
      { id: "screening-phq9", instrument: "phq9", score: 8, selfHarmFlag: true },
    ]);
  });

  it("keeps only the first active pregnancy and postpartum record, without attempting the others", async () => {
    const firstActive = sampleActivePregnancy();
    const secondActive = { ...sampleActivePregnancy(), id: "pregnancy-active-2" };
    const ended = sampleEndedPregnancy("pregnancy-ended-a");
    const firstPostpartum = sampleActivePostpartum();
    const secondPostpartum = { ...sampleActivePostpartum(), id: "postpartum-active-2" };
    const storage = createLocalAppStorageMock();

    await restoreSyncSnapshot(
      storage,
      baseSnapshot({
        pregnancies: [firstActive, secondActive, firstActive, ended],
        postpartumRecords: [firstPostpartum, secondPostpartum],
      }),
      createDefaultSyncPreferencesRecord(),
    );

    expect(
      jest.mocked(storage.writePregnancyRecord).mock.calls.map((call) => call[0].id),
    ).toEqual([ended.id, firstActive.id, firstActive.id]);
    expect(
      jest.mocked(storage.writePostpartumRecord).mock.calls.map((call) => call[0].id),
    ).toEqual([firstPostpartum.id]);
  });

  it.each([
    "writePregnancyRecord",
    "writeKickSession",
    "writeContractionSession",
    "writePostpartumRecord",
    "writeScreeningResponse",
  ] as const)(
    "aborts with the old floor kept when %s fails in storage",
    async (method) => {
      const target = createVolatileWebAppStorage();
      const retained = {
        ...createDefaultSyncPreferencesRecord(),
        lastRemoteGeneration: 100,
      };
      const failing = {
        ...target,
        [method]: jest.fn().mockRejectedValue(new Error("disk full")),
      };

      await expect(
        restoreSyncSnapshot(
          failing,
          baseSnapshot({
            pregnancies: [sampleActivePregnancy()],
            kickSessions: [sampleKickSession],
            contractionSessions: [sampleContractionSession],
            postpartumRecords: [sampleActivePostpartum()],
            screeningResponses: [sampleScreeningResponse],
          }),
          { ...retained, lastRemoteGeneration: 200 },
          { sync: jest.fn().mockResolvedValue("scheduled") },
          retained,
        ),
      ).rejects.toThrow("disk full");
      await expect(target.readSyncPreferencesRecord()).resolves.toMatchObject({
        lastRemoteGeneration: 100,
        restoreInProgress: true,
      });
    },
  );
});

describe("restoreSyncSnapshot and the dates of its days", () => {
  const logged = (date: unknown, notes: string) =>
    ({ ...createEmptyDayLogRecord("2026-03-10"), date, notes }) as DayLogRecord;

  async function restoreDays(dayLogs: readonly unknown[]): Promise<DayLogRecord[]> {
    const storage = createVolatileWebAppStorage();
    await restoreSyncSnapshot(
      storage,
      decodeSyncSnapshot(
        encodeSyncSnapshot(baseSnapshot({ dayLogs: dayLogs as DayLogRecord[] })),
      ),
      createDefaultSyncPreferencesRecord(),
      { sync: jest.fn().mockResolvedValue("scheduled") },
    );
    // The full range by text: an impossible date would sort into it.
    return storage.listDayLogRecordsInRange("0000-00-00", "9999-99-99");
  }

  it("leaves out a day whose date is no calendar date and restores every other day", async () => {
    const restored = await restoreDays([
      logged("2026-03-10", "before"),
      logged("2026-02-30", "no such day"),
      logged("2026-13-01", "no such month"),
      logged("2026-3-9", "not the stored form"),
      logged("yesterday", "no date"),
      logged("", "empty"),
      logged(20260311, "a number"),
      logged(undefined, "none"),
      logged("2028-02-29", "leap day"),
    ]);

    expect(restored.map(({ date, notes }) => [date, notes])).toEqual([
      ["2026-03-10", "before"],
      ["2028-02-29", "leap day"],
    ]);
  });

  it("finishes the restore past an entry that is no day record", async () => {
    const restored = await restoreDays([null, "2026-03-12", logged("2026-03-10", "kept")]);

    expect(restored.map(({ date, notes }) => [date, notes])).toEqual([["2026-03-10", "kept"]]);
  });

  it("keeps a day the device's time zone skipped", async () => {
    expect((await restoreDays([logged("2011-12-30", "Samoa")])).map(({ date }) => date)).toEqual([
      "2011-12-30",
    ]);
  });

  it("restores a padded date under its own day, and the first record of a repeated one", async () => {
    const restored = await restoreDays([
      logged("2026-03-10", "first"),
      logged("2026-03-10 ", "repeat"),
      logged(" 2026-03-11 ", "padded"),
    ]);

    expect(restored.map(({ date, notes }) => [date, notes])).toEqual([
      ["2026-03-10", "first"],
      ["2026-03-11", "padded"],
    ]);
  });
});

describe("restoreSyncSnapshot reminder rebuild", () => {
  it("rebuilds the OS schedule once from the restored profile, after the data is applied", async () => {
    const target = createVolatileWebAppStorage();
    const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };
    const profile = {
      ...createDefaultProfileRecord(),
      dailyLogReminderEnabled: true,
    };

    await restoreSyncSnapshot(
      target,
      baseSnapshot({ profile }),
      createDefaultSyncPreferencesRecord(),
      scheduler,
    );

    expect(scheduler.sync).toHaveBeenCalledTimes(1);
    const plans = scheduler.sync.mock.calls[0]![0] as { kind: string }[];
    expect(plans.map((plan) => plan.kind)).toEqual(["daily_log"]);
  });

  it("clears the OS schedule when the restored profile has every reminder off", async () => {
    const target = createVolatileWebAppStorage();
    const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };

    await restoreSyncSnapshot(
      target,
      baseSnapshot(),
      createDefaultSyncPreferencesRecord(),
      scheduler,
    );

    expect(scheduler.sync).toHaveBeenCalledTimes(1);
    expect(scheduler.sync).toHaveBeenCalledWith([]);
  });

  it("does not rebuild when applying the snapshot fails", async () => {
    const storage = createLocalAppStorageMock();
    jest
      .mocked(storage.writeProfileRecord)
      .mockRejectedValue(new Error("disk full"));
    const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };

    await expect(
      restoreSyncSnapshot(
        storage,
        baseSnapshot(),
        createDefaultSyncPreferencesRecord(),
        scheduler,
      ),
    ).rejects.toThrow("disk full");

    expect(scheduler.sync).not.toHaveBeenCalled();
  });

  it("leaves the restore marked in progress when it stops partway, and clears the mark once a retry completes", async () => {
    const target = createVolatileWebAppStorage();
    const retained = {
      ...createDefaultSyncPreferencesRecord(),
      lastRemoteGeneration: 100,
    };
    const restored = { ...retained, lastRemoteGeneration: 200 };
    const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };
    const writeProfileRecord = target.writeProfileRecord.bind(target);
    const failing = {
      ...target,
      writeProfileRecord: jest.fn().mockRejectedValue(new Error("disk full")),
    };

    await expect(
      restoreSyncSnapshot(failing, baseSnapshot(), restored, scheduler, retained),
    ).rejects.toThrow("disk full");
    await expect(target.readSyncPreferencesRecord()).resolves.toMatchObject({
      lastRemoteGeneration: 100,
      restoreInProgress: true,
    });

    // An ordinary preferences write built from a copy without the mark keeps it.
    await target.writeSyncPreferencesRecord({ ...retained, restoreInProgress: false });
    await expect(target.readSyncPreferencesRecord()).resolves.toMatchObject({
      restoreInProgress: true,
    });

    await restoreSyncSnapshot(
      { ...target, writeProfileRecord },
      baseSnapshot(),
      restored,
      scheduler,
      { ...retained, restoreInProgress: true },
    );
    await expect(target.readSyncPreferencesRecord()).resolves.toMatchObject({
      lastRemoteGeneration: 200,
      restoreInProgress: false,
    });
  });

  it("marks the restore in progress even with no retained preferences", async () => {
    const storage = createLocalAppStorageMock();
    jest.mocked(storage.writeProfileRecord).mockRejectedValue(new Error("disk full"));

    await expect(
      restoreSyncSnapshot(storage, baseSnapshot(), createDefaultSyncPreferencesRecord(), {
        sync: jest.fn().mockResolvedValue("scheduled"),
      }),
    ).rejects.toThrow("disk full");

    // The mark rides the wipe itself, with the floor the device held.
    expect(jest.mocked(storage.clearAllLocalData).mock.calls).toEqual([
      [{ restoreSyncPreferences: createDefaultSyncPreferencesRecord() }],
    ]);
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("hands the retained floor to the wipe, never to a write after it", async () => {
    const storage = createLocalAppStorageMock();
    const retained = {
      ...createDefaultSyncPreferencesRecord(),
      lastRemoteGeneration: 100,
    };

    await restoreSyncSnapshot(
      storage,
      baseSnapshot(),
      { ...retained, lastRemoteGeneration: 200 },
      { sync: jest.fn().mockResolvedValue("scheduled") },
      retained,
    );

    expect(jest.mocked(storage.clearAllLocalData).mock.calls).toEqual([
      [{ restoreSyncPreferences: retained }],
    ]);
    expect(jest.mocked(storage.writeSyncPreferencesRecord).mock.calls).toEqual([
      [
        { ...retained, lastRemoteGeneration: 200 },
        { restoreInProgress: false, probeBeforeUpload: false },
      ],
    ]);
  });

  describe("a kill at any step of the restore", () => {
    const OLD_DAY = "2026-01-05";
    const retained = {
      ...createDefaultSyncPreferencesRecord(),
      lastRemoteGeneration: 100,
    };
    const restored = { ...retained, lastRemoteGeneration: 200 };

    async function seedDeviceWithData() {
      const target = createVolatileWebAppStorage();
      await target.writeSyncPreferencesRecord(retained);
      await target.writeDayLogRecord({
        ...createEmptyDayLogRecord(OLD_DAY),
        isPeriod: true,
      });
      return target;
    }

    // Every storage call is a step; the kill lands right before step `killAt`,
    // so nothing of that step reaches disk. Returns how many steps ran.
    async function restoreKilledBefore(
      target: Awaited<ReturnType<typeof seedDeviceWithData>>,
      killAt: number,
    ): Promise<{ steps: number; killed: boolean }> {
      let steps = 0;
      const killable = Object.fromEntries(
        Object.entries(target).map(([name, member]) => [
          name,
          typeof member === "function"
            ? (...args: unknown[]) => {
                if (steps === killAt) {
                  steps += 1;
                  throw new Error("process killed");
                }
                steps += 1;
                return (member as (...a: unknown[]) => unknown)(...args);
              }
            : member,
        ]),
      ) as typeof target;
      let killed = false;
      try {
        await restoreSyncSnapshot(
          killable,
          baseSnapshot({
            dayLogs: [{ ...createEmptyDayLogRecord("2026-02-02"), isPeriod: true }],
          }),
          restored,
          { sync: jest.fn().mockResolvedValue("scheduled") },
          retained,
        );
      } catch (error) {
        killed = (error as Error).message === "process killed";
        if (!killed) {
          throw error;
        }
      }
      return { steps, killed };
    }

    it("leaves the old data or the marked floor, never an empty device with no mark", async () => {
      const { steps } = await restoreKilledBefore(await seedDeviceWithData(), -1);
      expect(steps).toBeGreaterThan(4);

      let killedRuns = 0;
      for (let killAt = 0; killAt < steps; killAt += 1) {
        const target = await seedDeviceWithData();
        const { killed } = await restoreKilledBefore(target, killAt);
        killedRuns += killed ? 1 : 0;

        const preferences = await target.readSyncPreferencesRecord();
        const oldDataIntact =
          (await target.readDayLogRecord(OLD_DAY)).isPeriod === true;
        const marked = preferences.restoreInProgress === true;
        const label = `kill before step ${killAt}`;

        if (marked) {
          // The marked state keeps the floor the restore must not lower.
          expect([label, preferences.lastRemoteGeneration]).toEqual([label, 100]);
        } else if (oldDataIntact) {
          expect([label, preferences.lastRemoteGeneration]).toEqual([label, 100]);
        } else {
          // Neither: only a finished restore may look like this.
          expect([label, preferences.lastRemoteGeneration]).toEqual([label, 200]);
        }
      }
      expect(killedRuns).toBeGreaterThan(4);
    });

    it("marks the device when the kill lands right after the wipe", async () => {
      const target = await seedDeviceWithData();
      // Step 0 reads this device's app lock, step 1 is the wipe; step 2 is
      // whatever the restore does next.
      await restoreKilledBefore(target, 2);

      await expect(target.readSyncPreferencesRecord()).resolves.toMatchObject({
        lastRemoteGeneration: 100,
        restoreInProgress: true,
      });
      expect((await target.readDayLogRecord(OLD_DAY)).isPeriod).toBe(false);
    });

    it("keeps the mark through a kill after the wipe and clears it once a retry completes", async () => {
      const target = await seedDeviceWithData();
      await restoreKilledBefore(target, 3);

      await restoreSyncSnapshot(
        target,
        baseSnapshot(),
        restored,
        { sync: jest.fn().mockResolvedValue("scheduled") },
        { ...retained, restoreInProgress: true },
      );

      await expect(target.readSyncPreferencesRecord()).resolves.toMatchObject({
        lastRemoteGeneration: 200,
        restoreInProgress: false,
      });
    });
  });

  it("keeps a successful restore when the rebuild itself fails", async () => {
    const target = createVolatileWebAppStorage();
    const scheduler = { sync: jest.fn().mockRejectedValue(new Error("os refused")) };

    await expect(
      restoreSyncSnapshot(
        target,
        baseSnapshot(),
        createDefaultSyncPreferencesRecord(),
        scheduler,
      ),
    ).resolves.toBeUndefined();

    expect(scheduler.sync).toHaveBeenCalledTimes(1);
  });
});

describe("restoreSyncSnapshot and a backup from a newer app", () => {
  const futureResponse = {
    id: "screening-future",
    date: "2026-05-06",
    instrument: "gad7",
    answers: [0, 1, 2, 3, 0, 1, 2],
    score: 9,
    selfHarmFlag: false,
  } as unknown as ScreeningResponse;

  it("flags a check-in whose instrument this build does not know", () => {
    expect(snapshotNeedsNewerApp(baseSnapshot({ screeningResponses: [futureResponse] }))).toBe(true);
    expect(snapshotNeedsNewerApp(baseSnapshot({ screeningResponses: [sampleScreeningResponse] }))).toBe(
      false,
    );
    const nonObjects = [null, "gad7"] as unknown as ScreeningResponse[];
    expect(snapshotNeedsNewerApp(baseSnapshot({ screeningResponses: nonObjects }))).toBe(false);
  });

  it.each([
    ["status", "paused"],
    ["eddBasis", "ivf_transfer"],
    ["schedulePreset", "nice2021"],
    ["endReason", "ectopic"],
    ["modeOfDelivery", "assisted"],
    ["fetusCount", 4],
    ["chorionicity", "tcta"],
  ])("flags a pregnancy whose %s holds a value this build does not know", (field, value) => {
    const pregnancy = { ...sampleActivePregnancy(), [field]: value } as PregnancyRecord;
    expect(snapshotNeedsNewerApp(baseSnapshot({ pregnancies: [pregnancy] }))).toBe(true);
  });

  it.each([
    ["status", "paused"],
    ["endReason", "transferred"],
    ["modeOfDelivery", "assisted"],
  ])("flags a postpartum record whose %s holds a value this build does not know", (field, value) => {
    const postpartum = { ...sampleActivePostpartum(), [field]: value } as PostpartumRecord;
    expect(snapshotNeedsNewerApp(baseSnapshot({ postpartumRecords: [postpartum] }))).toBe(true);
  });

  it("leaves known values, corrupt types and non-records to the sanitizers", () => {
    const corrupt = [
      { ...sampleActivePregnancy(), status: 7, fetusCount: "4" },
      { ...sampleEndedPregnancy("pregnancy-ended"), fetusCount: 2.5 },
      { ...sampleEndedPregnancy("pregnancy-zero"), fetusCount: 0 },
      null,
    ] as unknown as PregnancyRecord[];
    const postpartum = [sampleActivePostpartum(), sampleEndedPostpartum("postpartum-ended")];

    expect(
      snapshotNeedsNewerApp(baseSnapshot({ pregnancies: corrupt, postpartumRecords: postpartum })),
    ).toBe(false);
    expect(
      snapshotNeedsNewerApp(baseSnapshot({ pregnancies: [sampleActivePregnancy()] })),
    ).toBe(false);
  });

  it("refuses to decode a snapshot of a newer schema version", () => {
    for (const schemaVersion of [SYNC_SNAPSHOT_SCHEMA_VERSION + 1, SYNC_SNAPSHOT_SCHEMA_VERSION + 0.5]) {
      const encoded = new TextEncoder().encode(JSON.stringify({ ...baseSnapshot(), schemaVersion }));
      expect(() => decodeSyncSnapshot(encoded)).toThrow(SyncSnapshotFromNewerAppError);
    }
  });

  it("refuses before the wipe a backup holding an active pregnancy of an unknown status", async () => {
    const storage = createLocalAppStorageMock();
    const pregnancy = { ...sampleActivePregnancy(), status: "paused" } as unknown as PregnancyRecord;

    await expect(
      restoreSyncSnapshot(
        storage,
        baseSnapshot({ pregnancies: [pregnancy] }),
        createDefaultSyncPreferencesRecord(),
      ),
    ).rejects.toBeInstanceOf(SyncSnapshotFromNewerAppError);
    expect(storage.clearAllLocalData).not.toHaveBeenCalled();
  });

  it("refuses before the wipe, leaving local data and the sync preferences untouched", async () => {
    const storage = createLocalAppStorageMock();

    await expect(
      restoreSyncSnapshot(
        storage,
        baseSnapshot({ screeningResponses: [sampleScreeningResponse, futureResponse] }),
        createDefaultSyncPreferencesRecord(),
      ),
    ).rejects.toBeInstanceOf(SyncSnapshotFromNewerAppError);

    expect(storage.clearAllLocalData).not.toHaveBeenCalled();
    expect(storage.writeScreeningResponse).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("still restores the rest when a check-in of a known instrument is malformed", async () => {
    const storage = createLocalAppStorageMock();
    const malformed = { ...sampleScreeningResponse, id: "screening-bad", answers: [1, 2] };

    await restoreSyncSnapshot(
      storage,
      baseSnapshot({ screeningResponses: [sampleScreeningResponse, malformed] }),
      createDefaultSyncPreferencesRecord(),
    );

    expect(storage.clearAllLocalData).toHaveBeenCalledTimes(1);
    expect(storage.writeScreeningResponse).toHaveBeenCalledTimes(1);
    expect(storage.writeScreeningResponse).toHaveBeenCalledWith(sampleScreeningResponse);
  });
});

const anyDay = { ...createEmptyDayLogRecord("2026-05-01") };

describe("restoreSyncSnapshot and content this build cannot keep", () => {
  const unknownContent: [string, Partial<SyncSnapshotV5>][] = [
    ["a pregnancy with an unknown key", { pregnancies: [{ ...sampleActivePregnancy(), trimester: 2 }] }],
    ["a kick session with an unknown key", { kickSessions: [{ ...sampleKickSession, note: "x" }] }],
    ["a contraction session with an unknown key", { contractionSessions: [{ ...sampleContractionSession, hospital: "x" }] }],
    [
      "a contraction entry with an unknown key",
      {
        contractionSessions: [
          {
            ...sampleContractionSession,
            contractions: [{ startedAt: "2026-05-10T20:00:00.000Z", durationSeconds: 45, pain: 3 }],
          },
        ],
      },
    ],
    ["a postpartum record with an unknown key", { postpartumRecords: [{ ...sampleActivePostpartum(), feeding: "x" }] }],
    [
      "a feeding status with an unknown value",
      { postpartumRecords: [{ ...sampleActivePostpartum(), feedingStatus: [{ since: "2026-05-10", status: "pumping" }] }] },
    ],
    [
      "a feeding status entry with an unknown key",
      {
        postpartumRecords: [
          { ...sampleActivePostpartum(), feedingStatus: [{ since: "2026-05-10", status: "partial", side: "left" }] },
        ],
      },
    ],
    ["a check-in with an unknown key", { screeningResponses: [{ ...sampleScreeningResponse, note: "x" }] }],
    ["a day log with an unknown key", { dayLogs: [{ ...anyDay, hydration: 3 }] }],
    ["a day log with an unknown flow", { dayLogs: [{ ...anyDay, flow: "flooding" }] }],
    ["a day log with an unknown sexActivity", { dayLogs: [{ ...anyDay, sexActivity: "withdrawal" }] }],
    ["a day log with an unknown lhTest", { dayLogs: [{ ...anyDay, lhTest: "faint" }] }],
    ["a day log with an unknown pregnancyTest", { dayLogs: [{ ...anyDay, pregnancyTest: "faint" }] }],
    ["a day log with an unknown bbtSite", { dayLogs: [{ ...anyDay, bbtSite: "ear" }] }],
    ["a day log with an unknown cervicalMucus", { dayLogs: [{ ...anyDay, cervicalMucus: "sticky" }] }],
    ["a day log with an unknown mucusSensation", { dayLogs: [{ ...anyDay, mucusSensation: "slick" }] }],
    ["a day log with an unknown mucusAppearance", { dayLogs: [{ ...anyDay, mucusAppearance: "clumpy" }] }],
    ["a day log with an unknown cycle factor", { dayLogs: [{ ...anyDay, cycleFactorKeys: ["stress", "hydration"] }] }],
    ["a profile with an unknown ageGroup", { profile: { ...createDefaultProfileRecord(), ageGroup: "age_70_plus" } }],
    ["a profile with an unknown usageGoal", { profile: { ...createDefaultProfileRecord(), usageGoal: "perimenopause" } }],
  ] as unknown as [string, Partial<SyncSnapshotV5>][];

  it.each(unknownContent)("refuses before the wipe %s", async (_name, overrides) => {
    const storage = createLocalAppStorageMock();
    const snapshot = baseSnapshot(overrides);

    expect(snapshotNeedsNewerApp(snapshot)).toBe(true);
    await expect(
      restoreSyncSnapshot(storage, snapshot, createDefaultSyncPreferencesRecord()),
    ).rejects.toBeInstanceOf(SyncSnapshotFromNewerAppError);
    expect(storage.clearAllLocalData).not.toHaveBeenCalled();
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
    expect(storage.writeProfileRecord).not.toHaveBeenCalled();
  });

  it("refuses to decode a snapshot holding an unknown top-level key", () => {
    const encoded = new TextEncoder().encode(
      JSON.stringify({ ...baseSnapshot(), weightLogs: [] }),
    );
    expect(() => decodeSyncSnapshot(encoded)).toThrow(SyncSnapshotFromNewerAppError);
  });

  it("keeps tolerating what the sanitizers normalize, and preference-only profile fields", () => {
    const tolerated = baseSnapshot({
      dayLogs: [
        { ...anyDay, pregnancyTest: " POSITIVE ", flow: "None", cycleFactorKeys: ["stress"] },
        { ...anyDay, cycleFactorKeys: "stress", flow: 7 },
        { ...anyDay, cycleFactorKeys: [3, null] },
        null,
        ["flow"],
      ] as unknown as SyncSnapshotV5["dayLogs"],
      profile: {
        ...createDefaultProfileRecord(),
        ageGroup: " Under_40 ",
        usageGoal: "health",
        languageOverride: "xx",
        themeOverride: "sepia",
        futurePreference: true,
      } as unknown as SyncSnapshotV5["profile"],
      contractionSessions: [
        { ...sampleContractionSession, contractions: "none" },
        { ...sampleContractionSession, contractions: [null, 3] },
        null,
      ] as unknown as SyncSnapshotV5["contractionSessions"],
    });
    expect(snapshotNeedsNewerApp(tolerated)).toBe(false);
    expect(
      snapshotNeedsNewerApp({ ...tolerated, profile: null } as unknown as SyncSnapshotV5),
    ).toBe(false);
  });

  it("still restores a malformed record of a known shape with the old drop and clamp", async () => {
    const storage = createLocalAppStorageMock();
    const clamped = { ...sampleKickSession, kickCount: 300 };
    const badDate = { ...sampleKickSession, id: "kick-2", date: "2026-02-30" };

    await restoreSyncSnapshot(
      storage,
      baseSnapshot({ kickSessions: [clamped, badDate] }),
      createDefaultSyncPreferencesRecord(),
      { sync: jest.fn().mockResolvedValue("scheduled") },
    );

    expect(storage.clearAllLocalData).toHaveBeenCalledTimes(1);
    expect(storage.writeKickSession).toHaveBeenCalledTimes(1);
    expect(storage.writeKickSession).toHaveBeenCalledWith(clamped);
  });

  it("passes a fully populated snapshot of this build through encode, decode and the net", async () => {
    const source = createVolatileWebAppStorage();
    await source.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-04-01"), cervicalMucus: "eggwhite" });
    await source.writeDayLogRecord(fullDayLog());
    await source.writeKickSession(sampleKickSession);
    await source.writeContractionSession(sampleContractionSession);
    await source.writeScreeningResponse(sampleScreeningResponse);
    await source.writePostpartumRecord({
      ...sampleActivePostpartum(),
      feedingStatus: [{ since: "2026-05-02", status: "exclusive" }],
    });
    await source.writePregnancyRecord({
      ...sampleEndedPregnancy("pregnancy-twins"),
      fetusCount: 2,
      chorionicity: "dcda",
    });
    const built = await buildSyncSnapshot(source, new Date("2026-05-20T08:00:00.000Z"));
    const decoded = decodeSyncSnapshot(encodeSyncSnapshot(built));

    expect(decoded.dayLogs).toHaveLength(2);
    expect(decoded.pregnancies).toHaveLength(1);
    expect(snapshotNeedsNewerApp(decoded)).toBe(false);
    expect(snapshotNeedsNewerApp(baseSnapshot({ dayLogs: [fullDayLog()] }))).toBe(false);
  });
});

function fullDayLog() {
  return sanitizeDayLogRecord({
    ...createEmptyDayLogRecord("2026-05-01"),
    isPeriod: true,
    cycleStart: true,
    isUncertain: true,
    flow: "heavy",
    mood: 3,
    sexActivity: "protected",
    bbt: 36.5,
    bbtExcluded: true,
    bbtTime: "06:30",
    bbtSite: "oral",
    newThermometer: true,
    mucusSensation: "wet",
    mucusAppearance: "stretchy",
    lhTest: "peak",
    pregnancyTest: "positive",
    cycleFactorKeys: ["stress"],
    notes: "n",
    weightKg: 60,
    bpSystolic: 120,
    bpDiastolic: 80,
  });
}

describe("the synced snapshot shape", () => {
  it("stays pinned to the schema version", () => {
    const pinned = {
      version: 5,
      shape: {
        topLevelKeys: [
          "schemaVersion", "createdAt", "bootstrapState", "profile", "symptomRecords", "dayLogs",
          "pregnancies", "kickSessions", "contractionSessions", "postpartumRecords", "screeningResponses",
        ],
        pregnancies: {
          keys: [
            "id", "status", "edd", "eddBasis", "lmpDate", "schedulePreset", "startedAt", "endedAt",
            "endReason", "modeOfDelivery", "fetusCount", "chorionicity",
          ],
          enums: [
            ["status", ["active", "ended"]],
            ["eddBasis", ["lmp", "ultrasound", "manual"]],
            ["schedulePreset", ["who2016"]],
            ["endReason", ["birth", "loss", "other"]],
            ["modeOfDelivery", ["vaginal", "cesarean"]],
            ["fetusCount", [1, 2, 3]],
            ["chorionicity", ["dcda", "mcda", "mcma", "unknown"]],
          ],
        },
        kickSessions: { keys: ["id", "date", "durationMinutes", "kickCount"], enums: [] },
        contractionSessions: { keys: ["id", "date", "startedAt", "contractions"], enums: [] },
        contractionEntries: { keys: ["startedAt", "durationSeconds"], enums: [] },
        postpartumRecords: {
          keys: ["id", "status", "startedAt", "modeOfDelivery", "endedAt", "endReason", "feedingStatus"],
          enums: [
            ["status", ["active", "ended"]],
            ["endReason", ["cycle_returned", "manual"]],
            ["modeOfDelivery", ["vaginal", "cesarean"]],
          ],
        },
        postpartumFeedingEntries: {
          keys: ["since", "status"],
          enums: [["status", ["exclusive", "partial", "none"]]],
        },
        screeningResponses: {
          keys: ["id", "date", "instrument", "answers", "score", "selfHarmFlag"],
          enums: [["instrument", ["epds", "phq9"]]],
        },
        dayLogs: {
          keys: [
            "date", "isPeriod", "cycleStart", "isUncertain", "flow", "mood", "sexActivity", "bbt",
            "bbtExcluded", "bbtTime", "bbtSite", "newThermometer", "cervicalMucus", "mucusSensation",
            "mucusAppearance", "lhTest", "pregnancyTest", "cycleFactorKeys", "symptomIDs", "notes",
            "weightKg", "bpSystolic", "bpDiastolic", "autoFilledFrom",
          ],
          enums: [
            ["flow", ["none", "spotting", "light", "medium", "heavy"]],
            ["sexActivity", ["none", "protected", "unprotected"]],
            ["bbtSite", ["none", "oral", "vaginal", "rectal", "axillary"]],
            ["cervicalMucus", ["none", "dry", "moist", "creamy", "eggwhite"]],
            ["mucusSensation", ["none", "dry", "moist", "wet"]],
            ["mucusAppearance", ["none", "creamy", "stretchy"]],
            ["lhTest", ["none", "negative", "high", "peak"]],
            ["pregnancyTest", ["none", "negative", "positive"]],
          ],
        },
        dayLogCycleFactorKeys: [
          "stress", "illness", "travel", "sleep_disruption", "medication_change", "alcohol",
        ],
        profile: {
          keys: [],
          enums: [
            ["ageGroup", ["", "under_40", "age_40_45", "age_45_plus"]],
            ["usageGoal", ["health", "avoid_pregnancy", "trying_to_conceive"]],
          ],
        },
      },
    };

    try {
      expect({
        version: SYNC_SNAPSHOT_SCHEMA_VERSION,
        shape: JSON.parse(JSON.stringify(SYNC_SNAPSHOT_SHAPE)),
      }).toEqual(pinned);
    } catch (error) {
      throw new Error(
        "The synced snapshot shape changed: bump SYNC_SNAPSHOT_SCHEMA_VERSION, add a decode " +
          `branch for the old version, then update this pin.\n${(error as Error).message}`,
      );
    }
  });

  it("lists exactly the keys the sanitizers keep", () => {
    const keysOf = (value: object | null) => Object.keys(value ?? {}).sort();
    const shape = SYNC_SNAPSHOT_SHAPE;
    const pregnancy = sanitizePregnancyRecord({
      ...sampleEndedPregnancy("p"),
      fetusCount: 2,
      chorionicity: "dcda",
    });
    const session = sanitizeContractionSession(sampleContractionSession);

    expect(keysOf(pregnancy)).toEqual([...shape.pregnancies.keys].sort());
    expect(keysOf(sanitizeKickCountSession(sampleKickSession))).toEqual([...shape.kickSessions.keys].sort());
    expect(keysOf(session)).toEqual([...shape.contractionSessions.keys].sort());
    expect(keysOf(session?.contractions[0] ?? null)).toEqual([...shape.contractionEntries.keys].sort());
    const postpartum = sanitizePostpartumRecord({
      ...sampleEndedPostpartum("pp"),
      feedingStatus: [{ since: "2026-05-10", status: "partial" }],
    });
    expect(keysOf(postpartum)).toEqual([...shape.postpartumRecords.keys].sort());
    expect(keysOf(postpartum?.feedingStatus?.[0] ?? null)).toEqual(
      [...shape.postpartumFeedingEntries.keys].sort(),
    );
    expect(keysOf(sanitizeScreeningResponse(sampleScreeningResponse))).toEqual(
      [...shape.screeningResponses.keys].sort(),
    );
    // The auto-fill mark sits on a bare period day only, so no one day holds
    // every key.
    const filledDayLog = sanitizeDayLogRecord({
      ...createEmptyDayLogRecord("2026-05-02"),
      isPeriod: true,
      autoFilledFrom: "2026-05-01",
    });
    expect([...new Set([...keysOf(fullDayLog()), ...keysOf(filledDayLog)])].sort()).toEqual(
      [...shape.dayLogs.keys].sort(),
    );
  });

  it("lists the profile health values the normalizers produce", () => {
    const [ageGroup, usageGoal] = SYNC_SNAPSHOT_SHAPE.profile.enums;
    const probes = ["", "under_40", "age_40_45", "age_45_plus", "health", "avoid_pregnancy", "trying_to_conceive", "zz"];

    expect([...new Set(probes.map(normalizeAgeGroup))].sort()).toEqual([...ageGroup[1]].sort());
    expect([...new Set(probes.map(normalizeUsageGoal))].sort()).toEqual([...usageGoal[1]].sort());
  });
});
