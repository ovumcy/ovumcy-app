import { createEmptyDayLogRecord } from "../models/day-log";
import { createDefaultProfileRecord } from "../models/profile";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";
import { createDefaultSymptomRecords } from "../models/symptom";
import { createDefaultOnboardingRecord } from "../services/onboarding-policy";
import {
  createDefaultBootstrapState,
  createDefaultManagedBillingCacheRecord,
  type DayLogChangeSet,
  type LocalAppStorage,
  type LocalDataReplacement,
} from "../storage/local/storage-contract";

const replacements = new WeakMap<LocalAppStorage, LocalDataReplacement>();

// What the last completed replaceAllLocalData on this mock put in place.
export function lastReplacement(
  storage: LocalAppStorage,
): LocalDataReplacement | undefined {
  return replacements.get(storage);
}

export function createLocalAppStorageMock(
  overrides: Partial<LocalAppStorage> = {},
): LocalAppStorage {
  const defaultProfile = createDefaultProfileRecord();
  const defaultOnboarding = createDefaultOnboardingRecord();

  const storage: LocalAppStorage = {
    readBootstrapState: jest.fn().mockResolvedValue({
      ...createDefaultBootstrapState(),
      hasCompletedOnboarding: true,
      profileVersion: 2,
      incompleteOnboardingStep: null,
    }),
    writeBootstrapState: jest.fn().mockResolvedValue(undefined),
    clearAllLocalData: jest.fn().mockResolvedValue(undefined),
    // Builds the replacement from this mock's own reads, as a storage does.
    replaceAllLocalData: jest.fn(async (build: Parameters<LocalAppStorage["replaceAllLocalData"]>[0]) => {
      const replacement = build({
        profile: await storage.readProfileRecord(),
        syncPreferences: await storage
          .readSyncPreferencesRecord()
          .catch(() => createDefaultSyncPreferencesRecord()),
      });
      replacements.set(storage, replacement);
    }),
    readProfileRecord: jest.fn().mockResolvedValue(defaultProfile),
    writeProfileRecord: jest.fn().mockResolvedValue(undefined),
    readLocalDataEpoch: jest.fn(() => 0),
    // Replays through the read and the write, like the other updates below.
    updateProfileRecord: jest.fn(
      async (update: Parameters<LocalAppStorage["updateProfileRecord"]>[0]) => {
        const stored = await storage.readProfileRecord();
        const next = update(stored);
        if (next === null) {
          return stored;
        }
        await storage.writeProfileRecord(next);
        return next;
      },
    ),
    readSyncPreferencesRecord: jest
      .fn()
      .mockResolvedValue(createDefaultSyncPreferencesRecord()),
    writeSyncPreferencesRecord: jest.fn().mockResolvedValue(undefined),
    // Replays through the read and the write, so tests that assert on either
    // see the same calls.
    updateSyncPreferencesRecord: jest.fn(
      async (update: Parameters<LocalAppStorage["updateSyncPreferencesRecord"]>[0]) => {
        const next = update(await storage.readSyncPreferencesRecord());
        if (!next) {
          return null;
        }
        await storage.writeSyncPreferencesRecord(next.record, next.options);
        return next.record;
      },
    ),
    appendSyncPendingBlobWrite: jest.fn().mockResolvedValue(undefined),
    dropSyncPendingBlobWrite: jest.fn().mockResolvedValue(undefined),
    readOnboardingRecord: jest.fn().mockResolvedValue(defaultOnboarding),
    writeOnboardingRecord: jest.fn().mockResolvedValue(undefined),
    readDayLogRecord: jest
      .fn()
      .mockImplementation(async (date: string) => createEmptyDayLogRecord(date)),
    readStoredDayLogRecord: jest.fn().mockResolvedValue(null),
    writeDayLogRecord: jest.fn().mockResolvedValue(undefined),
    deleteDayLogRecord: jest.fn().mockResolvedValue(undefined),
    commitDayLogChanges: jest.fn().mockResolvedValue(undefined),
    updateDayLogs: jest.fn(
      async (update: Parameters<LocalAppStorage["updateDayLogs"]>[0]) => {
        const change = await update(storage);
        if (change) {
          await storage.commitDayLogChanges(change);
        }
      },
    ),
    listDayLogRecordsInRange: jest.fn().mockResolvedValue([]),
    readDayLogSummary: jest.fn().mockResolvedValue({
      totalEntries: 0,
      hasData: false,
      dateFrom: null,
      dateTo: null,
    }),
    listSymptomRecords: jest.fn().mockResolvedValue(createDefaultSymptomRecords()),
    writeSymptomRecord: jest.fn().mockResolvedValue(undefined),
    readManagedBillingCacheRecord: jest
      .fn()
      .mockResolvedValue(createDefaultManagedBillingCacheRecord()),
    writeManagedBillingCacheRecord: jest.fn().mockResolvedValue(undefined),
    // Replays through the read/write mocks, so a test that overrides or
    // asserts on them sees the same calls either way.
    updateManagedBillingCacheRecord: jest.fn(
      async (
        update: Parameters<LocalAppStorage["updateManagedBillingCacheRecord"]>[0],
      ) => {
        const current = await storage.readManagedBillingCacheRecord();
        const next = update(current);
        if (next === null) {
          return current;
        }
        await storage.writeManagedBillingCacheRecord(next);
        return next;
      },
    ),
    readActivePregnancy: jest.fn().mockResolvedValue(null),
    listPregnancyRecords: jest.fn().mockResolvedValue([]),
    writePregnancyRecord: jest.fn().mockResolvedValue(undefined),
    listKickSessions: jest.fn().mockResolvedValue([]),
    writeKickSession: jest.fn().mockResolvedValue(undefined),
    deleteKickSession: jest.fn().mockResolvedValue(undefined),
    listContractionSessions: jest.fn().mockResolvedValue([]),
    writeContractionSession: jest.fn().mockResolvedValue(undefined),
    deleteContractionSession: jest.fn().mockResolvedValue(undefined),
    deleteAllPregnancyData: jest.fn().mockResolvedValue(undefined),
    readActivePostpartum: jest.fn().mockResolvedValue(null),
    listPostpartumRecords: jest.fn().mockResolvedValue([]),
    writePostpartumRecord: jest.fn().mockResolvedValue(undefined),
    deleteAllPostpartumData: jest.fn().mockResolvedValue(undefined),
    listScreeningResponses: jest.fn().mockResolvedValue([]),
    writeScreeningResponse: jest.fn().mockResolvedValue(undefined),
    deleteAllScreeningData: jest.fn().mockResolvedValue(undefined),
    readUnreadableEntriesNotice: jest.fn().mockResolvedValue(null),
    clearUnreadableEntriesNotice: jest.fn().mockResolvedValue(undefined),
    readReminderMarks: jest.fn().mockResolvedValue({}),
    writeReminderMark: jest.fn().mockResolvedValue(undefined),
    readDeviceRegistryEntries: jest.fn().mockResolvedValue([]),
    writeDeviceRegistryEntries: jest.fn().mockResolvedValue(true),
    readPendingRegistryEntry: jest.fn().mockResolvedValue(null),
    writePendingRegistryEntry: jest.fn().mockResolvedValue(true),
    readGivenUpBackup: jest.fn().mockResolvedValue(null),
    writeGivenUpBackup: jest.fn().mockResolvedValue(true),
    readPhraseNote: jest.fn().mockResolvedValue(null),
    writePhraseNote: jest.fn().mockResolvedValue(true),
    ...overrides,
  };
  if (!overrides.commitDayLogChanges) {
    // The unit write replays through the single-row methods, so a test that
    // asserts on writeDayLogRecord / deleteDayLogRecord / writeProfileRecord
    // sees the same calls either way.
    storage.commitDayLogChanges = jest.fn(async (change: DayLogChangeSet) => {
      for (const record of change.writes) {
        await storage.writeDayLogRecord(record);
      }
      for (const date of change.deletes) {
        await storage.deleteDayLogRecord(date);
      }
      if (change.profile) {
        await storage.writeProfileRecord(change.profile);
      }
    });
  }
  return storage;
}
