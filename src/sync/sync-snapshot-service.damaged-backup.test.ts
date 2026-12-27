import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createEmptyDayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord } from "../models/profile";
import {
  createDefaultSymptomRecords,
  DEFAULT_CUSTOM_SYMPTOM_COLOR,
  DEFAULT_CUSTOM_SYMPTOM_ICON,
  MAX_CUSTOM_SYMPTOM_NAME_LENGTH,
  MAX_SYMPTOM_ID_LENGTH,
  type SymptomRecord,
} from "../models/symptom";
import { importBackupEnvelope, parseImportEnvelope } from "../services/import-service";
import {
  createDefaultBootstrapState,
  type LocalAppStorage,
} from "../storage/local/storage-contract";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { createNodeSqliteStorage } from "../test/create-node-sqlite-storage";
import { createDefaultSyncPreferencesRecord } from "./sync-contract";
import {
  buildSyncSnapshot,
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  restoreSyncSnapshot,
  SYNC_SNAPSHOT_SCHEMA_VERSION,
  type SyncSnapshotV5,
} from "./sync-snapshot-service";

const NOW = new Date("2026-05-20T08:00:00.000Z");
const aura: SymptomRecord = {
  id: "custom_aura",
  slug: "aura",
  label: "Aura",
  icon: "✨",
  color: "#112233",
  isArchived: false,
  sortOrder: 20,
  isDefault: false,
};
const pregnancy = {
  id: "pregnancy-1",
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
const kick = { id: "kick-1", date: "2026-05-01", durationMinutes: 30, kickCount: 10 };
const contraction = {
  id: "contraction-1",
  date: "2026-05-10",
  startedAt: "2026-05-10T20:00:00.000Z",
  contractions: [{ startedAt: "2026-05-10T20:00:00.000Z", durationSeconds: 45 }],
};
const postpartum = {
  id: "postpartum-1",
  status: "active",
  startedAt: "2026-05-01",
  modeOfDelivery: "vaginal",
  endedAt: null,
  endReason: null,
};
const screening = {
  id: "screening-1",
  date: "2026-05-05",
  instrument: "epds",
  answers: [1, 0, 2, 1, 0, 1, 0, 2, 1, 0],
  score: 8,
  selfHarmFlag: false,
};

// Loosely typed: what a damaged backup holds is not what the type says.
function backup(overrides: Record<string, unknown> = {}): SyncSnapshotV5 {
  return decodeSyncSnapshot(
    encodeSyncSnapshot({
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: NOW.toISOString(),
      bootstrapState: {
        ...createDefaultBootstrapState(),
        hasCompletedOnboarding: true,
        incompleteOnboardingStep: null,
      },
      profile: { ...createDefaultProfileRecord(), cycleLength: 31 },
      symptomRecords: [...createDefaultSymptomRecords(), aura],
      dayLogs: [
        {
          ...createEmptyDayLogRecord("2026-03-10"),
          notes: "from the backup",
          symptomIDs: [aura.id],
        },
      ],
      pregnancies: [pregnancy],
      kickSessions: [kick],
      contractionSessions: [contraction],
      postpartumRecords: [postpartum],
      screeningResponses: [screening],
      ...overrides,
    } as unknown as SyncSnapshotV5),
  );
}

const floor = (lastRemoteGeneration: number) => ({
  ...createDefaultSyncPreferencesRecord(),
  lastRemoteGeneration,
});

function restore(storage: LocalAppStorage, snapshot: SyncSnapshotV5): Promise<number> {
  return restoreSyncSnapshot(
    storage,
    snapshot,
    floor(200),
    { sync: jest.fn().mockResolvedValue("scheduled") },
    floor(100),
  );
}

async function seedPhone(storage: LocalAppStorage): Promise<void> {
  await storage.writeSyncPreferencesRecord(floor(100));
  await storage.writeProfileRecord({ ...createDefaultProfileRecord(), cycleLength: 26 });
  await storage.writeSymptomRecord({ ...aura, id: "custom_mine", label: "Mine" });
  await storage.writeDayLogRecord({
    ...createEmptyDayLogRecord("2026-01-05"),
    notes: "on the phone",
  });
}

const customSymptoms = async (storage: LocalAppStorage) =>
  (await storage.listSymptomRecords()).filter(({ isDefault }) => !isDefault);

const backends: readonly [string, () => LocalAppStorage][] = [
  ["SQLite", () => createNodeSqliteStorage().storage],
  ["web", createVolatileWebAppStorage],
];

describe.each(backends)("restoring a damaged backup on %s storage", (_name, create) => {
  it.each<[string, unknown]>([
    ["null", null],
    ["a text", "aura"],
    ["a list", [aura]],
    ["one with no id", { ...aura, id: undefined }],
    ["one with an id of another type", { ...aura, id: 7 }],
    ["one with a blank id", { ...aura, id: "  " }],
    ["one with an over-long id", { ...aura, id: "x".repeat(MAX_SYMPTOM_ID_LENGTH + 1) }],
    ["a custom one with no name", { ...aura, id: "custom_nameless", label: 7 }],
  ])("leaves out a symptom that is %s and restores the rest", async (_case, damaged) => {
    const storage = create();
    await seedPhone(storage);

    await restore(storage, backup({ symptomRecords: [damaged, aura] }));

    expect(await customSymptoms(storage)).toEqual([aura]);
    const [day, ...others] = await storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31");
    expect(others).toEqual([]);
    expect(day).toMatchObject({ notes: "from the backup", symptomIDs: [aura.id] });
    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      lastRemoteGeneration: 200,
      restoreInProgress: false,
    });
  });

  it("keeps the first symptom of a repeated id and cuts an over-long name", async () => {
    const storage = create();
    const long = { ...aura, id: "custom_long", label: "é".repeat(100_000) };

    await restore(
      storage,
      backup({ symptomRecords: [aura, { ...aura, label: "Second" }, long] }),
    );

    expect((await customSymptoms(storage)).map(({ id, label }) => [id, label])).toEqual([
      [aura.id, "Aura"],
      ["custom_long", "é".repeat(MAX_CUSTOM_SYMPTOM_NAME_LENGTH)],
    ]);
  });

  it("gives a custom symptom the default icon and color when its own are damaged", async () => {
    const storage = create();

    await restore(
      storage,
      backup({ symptomRecords: [{ ...aura, icon: {}, color: "red" }] }),
    );

    expect(await customSymptoms(storage)).toEqual([
      { ...aura, icon: DEFAULT_CUSTOM_SYMPTOM_ICON, color: DEFAULT_CUSTOM_SYMPTOM_COLOR },
    ]);
  });

  it("puts a built-in symptom back from the app's own catalog when its record is damaged", async () => {
    const storage = create();

    await restore(
      storage,
      backup({
        symptomRecords: [
          null,
          { id: "cramps", label: 5, icon: {}, color: "red", isDefault: "yes", isArchived: true },
        ],
      }),
    );

    const restored = await storage.listSymptomRecords();
    expect(restored).toHaveLength(createDefaultSymptomRecords().length);
    expect(restored.find(({ id }) => id === "cramps")).toMatchObject({
      label: "Cramps",
      icon: "🩸",
      color: "#FF4444",
      isDefault: true,
      isArchived: true,
    });
  });

  it.each<[string, unknown]>([
    ["a text", "profile"],
    ["a list", []],
    [
      "one whose every field has another type",
      Object.fromEntries(Object.keys(createDefaultProfileRecord()).map((key) => [key, {}])),
    ],
  ])("reads default settings back after a profile that is %s", async (_case, profile) => {
    const storage = create();
    await seedPhone(storage);

    await restore(storage, backup({ profile }));

    await expect(storage.readProfileRecord()).resolves.toMatchObject(
      createDefaultProfileRecord(),
    );
    await expect(storage.readDayLogSummary()).resolves.toMatchObject({ totalEntries: 1 });
  });

  it("defaults only the damaged settings, keeping the others and one this build does not know", async () => {
    const storage = create();

    await restore(
      storage,
      backup({
        profile: {
          ...createDefaultProfileRecord(),
          cycleLength: 31,
          temperatureUnit: 5,
          ageGroup: 5,
          fromANewerApp: "kept",
        },
      }),
    );

    await expect(storage.readProfileRecord()).resolves.toMatchObject({
      cycleLength: 31,
      temperatureUnit: "c",
      ageGroup: "",
      fromANewerApp: "kept",
    });
  });

  it.each<[string, unknown]>([
    ["a text", "done"],
    ["one with a flag of another type", { hasCompletedOnboarding: "yes", profileVersion: "2" }],
  ])("does not ask to set the app up again after a setup state that is %s", async (_case, bootstrapState) => {
    const storage = create();

    await restore(storage, backup({ bootstrapState }));

    await expect(storage.readBootstrapState()).resolves.toEqual({
      ...createDefaultBootstrapState(),
      hasCompletedOnboarding: true,
      incompleteOnboardingStep: null,
    });
  });

  it("leaves out damaged records of every other kind and restores the valid ones", async () => {
    const storage = create();
    const damaged = [null, "text", 5, [], {}, { id: 5 }];

    await restore(
      storage,
      backup({
        dayLogs: [null, "text", 5, [], {}, { ...createEmptyDayLogRecord("2026-03-10"), notes: "kept" }],
        pregnancies: [...damaged, pregnancy],
        kickSessions: [...damaged, kick],
        contractionSessions: [...damaged, contraction],
        postpartumRecords: [...damaged, postpartum],
        screeningResponses: [...damaged, screening],
      }),
    );

    const restored = await buildSyncSnapshot(storage, NOW);
    expect(restored.dayLogs.map(({ notes }) => notes)).toEqual(["kept"]);
    expect(restored.pregnancies.map(({ id }) => id)).toEqual([pregnancy.id]);
    expect(restored.kickSessions).toEqual([kick]);
    expect(restored.contractionSessions).toEqual([contraction]);
    expect(restored.postpartumRecords.map(({ id }) => id)).toEqual([postpartum.id]);
    expect(restored.screeningResponses).toEqual([screening]);
  });

  it("counts no entry of a sound backup, nor a setting returned to its default", async () => {
    await expect(restore(create(), backup())).resolves.toBe(0);
    await expect(restore(create(), backup({ profile: "text" }))).resolves.toBe(0);
  });

  it("counts every entry it leaves out, a repeated one and a second active record included", async () => {
    const storage = create();
    const day = createEmptyDayLogRecord("2026-03-10");
    const active = { ...pregnancy, status: "active", endedAt: null, endReason: null };
    const sent = {
      symptomRecords: [null, aura, { ...aura, label: "Second" }],
      dayLogs: [5, day, { ...day, date: " 2026-03-10 " }, { ...day, date: "2026-02-30" }],
      pregnancies: [
        {},
        pregnancy,
        pregnancy,
        { ...active, id: "pregnancy-2" },
        { ...active, id: "pregnancy-3" },
      ],
      kickSessions: [kick, { ...kick, id: " kick-1 " }],
      contractionSessions: [[], contraction],
      postpartumRecords: [postpartum, { ...postpartum, id: "postpartum-2" }],
      screeningResponses: ["text", screening],
    };

    await expect(restore(storage, backup(sent))).resolves.toBe(2 + 3 + 3 + 1 + 1 + 1 + 1);

    const stored = await buildSyncSnapshot(storage, NOW);
    expect(await customSymptoms(storage)).toHaveLength(1);
    expect(stored.dayLogs).toHaveLength(1);
    expect(stored.pregnancies).toHaveLength(2);
    expect(stored.kickSessions).toHaveLength(1);
    expect(stored.contractionSessions).toHaveLength(1);
    expect(stored.postpartumRecords).toHaveLength(1);
    expect(stored.screeningResponses).toHaveLength(1);
  });

  it("changes nothing when a record the storage refuses reaches it", async () => {
    const storage = create();
    await seedPhone(storage);
    const before = await buildSyncSnapshot(storage, NOW);
    const epoch = storage.readLocalDataEpoch();

    await expect(
      storage.replaceAllLocalData(({ profile, syncPreferences }) => ({
        ...backup(),
        profile,
        syncPreferences,
        screeningResponses: [{ ...screening, answers: [] }] as never,
      })),
    ).rejects.toThrow("failed sanitize");

    expect(await buildSyncSnapshot(storage, NOW)).toEqual(before);
    expect(storage.readLocalDataEpoch()).toBe(epoch);
  });

  it("keeps the rest of a day that names a symptom left out", async () => {
    const storage = create();
    const day = {
      ...createEmptyDayLogRecord("2026-03-10"),
      isPeriod: true,
      cycleStart: true,
      flow: "heavy" as const,
      mood: 4,
      bbt: 36.7,
      notes: "from the backup",
      symptomIDs: ["custom_nameless", aura.id],
    };

    await restore(
      storage,
      backup({
        symptomRecords: [{ ...aura, id: "custom_nameless", label: null }, aura],
        dayLogs: [day],
      }),
    );

    await expect(storage.readDayLogRecord("2026-03-10")).resolves.toEqual(day);
  });

  it("counts a finished restore, so an edit made to the old data is dropped", async () => {
    const storage = create();
    const epoch = storage.readLocalDataEpoch();

    await restore(storage, backup());

    expect(storage.readLocalDataEpoch()).toBe(epoch + 1);
  });

  it("adds a file's valid records past its damaged symptoms, leaving the phone's own", async () => {
    const storage = create();
    await seedPhone(storage);
    const parsed = parseImportEnvelope(
      JSON.stringify({
        app: "ovumcy",
        formatVersion: 3,
        symptoms: [null, "text", { ...aura, id: 7 }, { ...aura, label: "x".repeat(5000) }, aura],
        dayLogs: [
          {
            ...createEmptyDayLogRecord("2026-03-10"),
            notes: "from the file",
            symptomIDs: [aura.id],
          },
        ],
      }),
    );
    if (!parsed.ok) {
      throw new Error(parsed.errorCode);
    }

    await importBackupEnvelope(storage, parsed.envelope);

    expect(
      (await storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31")).map(({ notes }) => notes),
    ).toEqual(["on the phone", "from the file"]);
    expect((await customSymptoms(storage)).map(({ label }) => label).sort()).toEqual([
      "Aura",
      "Mine",
    ]);
  });
});

describe("a restore on the web storage while something else is saved", () => {
  it("builds again over the newer write and lands once", async () => {
    const storage = createVolatileWebAppStorage();
    await seedPhone(storage);
    const epoch = storage.readLocalDataEpoch();

    const restoring = restore(storage, backup({ symptomRecords: [null, aura] }));
    // An upload that lands while the restore is being prepared raises the floor.
    await storage.writeSyncPreferencesRecord(floor(300));
    await expect(restoring).resolves.toBe(1);

    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      lastRemoteGeneration: 300,
    });
    expect((await buildSyncSnapshot(storage, NOW)).dayLogs.map(({ notes }) => notes)).toEqual([
      "from the backup",
    ]);
    expect(storage.readLocalDataEpoch()).toBe(epoch + 1);
  });
});

describe("a restore the SQLite storage cannot finish", () => {
  it.each([
    "DELETE FROM day_logs",
    "INSERT INTO bootstrap_state",
    "INSERT INTO profile_settings",
    "INSERT INTO sync_preferences",
    "INSERT INTO symptoms",
    "INSERT INTO day_logs",
    "INSERT INTO pregnancy_records",
    "INSERT INTO kick_sessions",
    "INSERT INTO contraction_sessions",
    "INSERT INTO postpartum_records",
    "INSERT INTO screening_responses",
    "COMMIT;",
  ])("leaves the phone as it was when %s fails, and a retry completes", async (statement) => {
    const { failOn, reopen, storage } = createNodeSqliteStorage();
    await seedPhone(storage);
    const before = await buildSyncSnapshot(storage, NOW);
    const epoch = storage.readLocalDataEpoch();

    failOn(statement);
    await expect(restore(storage, backup())).rejects.toThrow("disk full");
    failOn(null);

    expect(storage.readLocalDataEpoch()).toBe(epoch);
    for (const phone of [storage, reopen()]) {
      expect(await buildSyncSnapshot(phone, NOW)).toEqual(before);
      await expect(phone.readSyncPreferencesRecord()).resolves.toMatchObject({
        lastRemoteGeneration: 100,
        restoreInProgress: false,
      });
    }

    await restore(storage, backup());

    const restored = await buildSyncSnapshot(reopen(), NOW);
    expect(restored.dayLogs.map(({ notes }) => notes)).toEqual(["from the backup"]);
    expect(restored.profile.cycleLength).toBe(31);
  });

  it("clears the unfinished mark an earlier build left behind", async () => {
    const { storage } = createNodeSqliteStorage();
    await storage.writeSyncPreferencesRecord(floor(100), { restoreInProgress: true });

    await restore(storage, backup());

    await expect(storage.readSyncPreferencesRecord()).resolves.toMatchObject({
      lastRemoteGeneration: 200,
      restoreInProgress: false,
    });
  });

  describe("killed partway", () => {
    let directory: string;
    beforeEach(() => {
      directory = mkdtempSync(join(tmpdir(), "restore-kill-"));
    });
    afterEach(() => {
      rmSync(directory, { recursive: true, force: true });
    });

    it.each(["DELETE FROM symptoms", "INSERT INTO day_logs", "COMMIT;"])(
      "opens with the diary from before when the app dies right before %s",
      async (statement) => {
        const path = join(directory, "app.db");
        const phone = createNodeSqliteStorage(path);
        await seedPhone(phone.storage);
        const before = await buildSyncSnapshot(phone.storage, NOW);
        const fileBefore = readFileSync(path);

        phone.killOn(statement);
        await restore(phone.storage, backup());
        phone.close();

        expect(existsSync(`${path}.killed-journal`)).toBe(true);
        if (statement === "COMMIT;") {
          // The half-done transaction had reached the file: the journal undoes it.
          expect(readFileSync(`${path}.killed`).equals(fileBefore)).toBe(false);
        }
        const restarted = phone.reopenKilled();
        expect(await buildSyncSnapshot(restarted.storage, NOW)).toEqual(before);
        await expect(
          restarted.storage.readSyncPreferencesRecord(),
        ).resolves.toMatchObject({ lastRemoteGeneration: 100, restoreInProgress: false });
        restarted.close();
      },
    );
  });
});

describe("a phone an earlier restore left with unchecked records", () => {
  it("reads its settings with defaults only for the damaged ones", async () => {
    const { reopen, storage } = createNodeSqliteStorage();
    await storage.writeProfileRecord({
      ...createDefaultProfileRecord(),
      cycleLength: 31,
      lastPeriodStart: "2026-03-01",
      crisisContactName: "Sam",
      temperatureUnit: 5,
      ageGroup: 5,
      usageGoal: 5,
      reminderTime: {},
      periodLength: "x",
    } as never);

    await expect(reopen().readProfileRecord()).resolves.toMatchObject({
      ...createDefaultProfileRecord(),
      cycleLength: 31,
      lastPeriodStart: "2026-03-01",
      crisisContactName: "Sam",
    });
  });

  it("reads its settings when the whole profile was a text", async () => {
    const { reopen, storage } = createNodeSqliteStorage();
    await storage.writeProfileRecord("profile" as never);

    await expect(reopen().readProfileRecord()).resolves.toEqual(
      createDefaultProfileRecord(),
    );
  });

  it("lists its symptoms without those that have no usable id", async () => {
    const { reopen, storage } = createNodeSqliteStorage();
    for (const record of [aura, { ...aura, id: 7 }, { ...aura, id: undefined }, "text"]) {
      await storage.writeSymptomRecord(record as SymptomRecord);
    }
    await storage.writeDayLogRecord({
      ...createEmptyDayLogRecord("2026-03-10"),
      notes: "kept",
      symptomIDs: [aura.id],
    });

    const restarted = reopen();
    expect(await customSymptoms(restarted)).toEqual([aura]);
    expect((await buildSyncSnapshot(restarted, NOW)).dayLogs).toMatchObject([
      { notes: "kept", symptomIDs: [aura.id] },
    ]);
  });
});
