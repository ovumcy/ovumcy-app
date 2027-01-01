import { openDatabaseSync } from "expo-sqlite";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import {
  createEmptyDayLogRecord,
  hasDayLogData,
  type DayLogRecord,
} from "../../models/day-log";
import type { OnboardingRecord } from "../../models/onboarding";
import {
  sanitizeContractionSession,
  sanitizeKickCountSession,
  sanitizePregnancyRecord,
  type ContractionSession,
  type KickCountSession,
  type PregnancyRecord,
} from "../../models/pregnancy";
import {
  sanitizePostpartumRecord,
  type PostpartumRecord,
} from "../../models/postpartum";
import {
  sanitizeScreeningResponse,
  type ScreeningResponse,
} from "../../models/screening";
import {
  buildLocalDataAad,
  decryptLocalDataRecord,
  encryptLocalDataRecord,
} from "../../security/local-data-crypto";
import {
  createInMemoryLocalDataKeyStore,
  type LocalDataKeyStore,
} from "../../security/local-data-key-store";
import type { SignedObject } from "../../security/protocol-v2-signed-object";
import {
  createDefaultProfileRecord,
  normalizeInterfaceLanguage,
  normalizeThemePreference,
  type LocalDateISO,
  type ProfileRecord,
} from "../../models/profile";
import {
  createDefaultSyncPreferencesRecord,
  normalizeSyncMode,
  normalizeSyncSetupStatus,
  withDataSharingConsent,
  withProbeBeforeUpload,
  withSyncPendingBlobWrites,
  withoutSyncPendingBlobWrite,
  type PhraseNote,
  type SyncBlobRecord,
  type SyncPreferencesRecord,
} from "../../sync/sync-contract";
import {
  createDefaultSymptomRecords,
  type SymptomRecord,
} from "../../models/symptom";
import {
  applyOnboardingRecordToProfile,
  profileToOnboardingRecord,
} from "../../services/onboarding-policy";
import { sanitizeDayLogRecord } from "../../services/day-log-policy";
import { sanitizeRestoredSymptomRecord } from "../../services/symptom-policy";
import { sanitizeUntrustedProfileRecord } from "../../services/untrusted-profile";
import { normalizeTemperatureUnit } from "../../services/profile-settings-policy";
import {
  clearAsyncStorageLocalAppData,
  hasAsyncStorageLocalAppData,
  readAsyncStorageBootstrapState,
  readAsyncStorageProfileRecord,
} from "./async-storage-app-storage";
import type {
  DayLogChangeSet,
  LocalAppStorage,
  LocalBootstrapState,
  LocalDayLogSummary,
  ManagedBillingCacheRecord,
  ReminderMark,
  ReminderMarkKind,
  ReminderMarks,
  SyncPreferencesWriteOptions,
  UnreadableEntriesNotice,
} from "./storage-contract";
import {
  createDefaultBootstrapState,
  createDefaultManagedBillingCacheRecord,
  mergeUnreadableEntriesNotice,
  normalizeManagedBillingCacheRecord,
  normalizeReminderMark,
  normalizeUnreadableEntriesNotice,
  persistBootstrapIncompleteOnboardingStep,
  REMINDER_MARK_KINDS,
} from "./storage-contract";
import {
  collectErrorMessages,
  ensureLocalAppSchema,
  type LocalAppDatabase,
  withStorageOperationLabel,
} from "./sqlite-schema-migrations";
import {
  replaceDiaryTables,
  resolveLocalDataKey,
  runLocalDataTransaction,
  wipeLocalAppTables,
} from "./sqlite-local-data-key";

export type { LocalAppDatabase } from "./sqlite-schema-migrations";

const DATABASE_NAME = "ovumcy-local.db";
// Beside the chain, whose rows count from 0: the signed entry of this device
// that the server has not confirmed yet.
const PENDING_REGISTRY_ROW_ID = -1;
// And the sealed backup that the diary here has replaced at the server.
const GIVEN_UP_BACKUP_ROW_ID = -2;
// And which change of the recovery phrase the person knows of.
const PHRASE_NOTE_ROW_ID = -3;
const SECURE_DELETE_PRAGMA = "PRAGMA secure_delete = ON;";

type BootstrapStateRow = {
  has_completed_onboarding: number;
  profile_version: number;
  incomplete_onboarding_step: number | null;
  encrypted_payload: string | null;
};

type ProfileSettingsRow = {
  last_period_start: string | null;
  cycle_length: number;
  period_length: number;
  auto_period_fill: number;
  irregular_cycle: number;
  unpredictable_cycle: number;
  age_group: string;
  usage_goal: string;
  track_bbt: number;
  temperature_unit: string;
  track_cervical_mucus: number;
  hide_sex_chip: number;
  language_override: string | null;
  theme_override: string | null;
  encrypted_payload: string | null;
};

type CountRow = {
  count: number;
};

type SyncPreferencesRow = {
  mode: string;
  endpoint_input: string;
  normalized_endpoint: string;
  device_label: string;
  setup_status: string;
  prepared_at: string | null;
  last_remote_generation: number | null;
  last_synced_at: string | null;
  encrypted_payload: string | null;
};

type DayLogRow = {
  day: string;
  is_period: number;
  cycle_start: number;
  is_uncertain: number;
  flow: string;
  mood: number;
  sex_activity: string;
  bbt: number;
  cervical_mucus: string;
  lh_test: string;
  pregnancy_test: string;
  cycle_factor_keys: string;
  symptom_ids: string;
  notes: string;
  encrypted_payload: string | null;
};

type SymptomRow = {
  id: string;
  slug: string;
  label: string;
  icon: string;
  color: string;
  is_default: number;
  is_archived: number;
  sort_order: number;
  encrypted_payload: string | null;
};

type ManagedBillingCacheRow = {
  encrypted_payload: string | null;
};

type PregnancyRecordRow = {
  id: string;
  status: string;
  encrypted_payload: string | null;
};

type PregnancySessionRow = {
  id: string;
  day: string;
  encrypted_payload: string | null;
};

type PostpartumRecordRow = {
  id: string;
  status: string;
  encrypted_payload: string | null;
};

type ScreeningResponseRow = {
  id: string;
  day: string;
  encrypted_payload: string | null;
};

function isRetryableNativeSQLiteOpenError(error: unknown): boolean {
  const message = collectErrorMessages(error).join(" | ").toLowerCase();
  const touchesNativeDatabase =
    message.includes("nativedatabase.execasync") ||
    message.includes("nativedatabase.prepareasync");
  const indicatesInvalidHandle =
    message.includes("nullpointerexception") ||
    message.includes("has been rejected");

  return touchesNativeDatabase && indicatesInvalidHandle;
}

type LegacyLocalAppStorageSource = {
  clear(): Promise<void>;
  hasData(): Promise<boolean>;
  readBootstrapState(): Promise<LocalBootstrapState>;
  readProfileRecord(): Promise<ProfileRecord>;
};

type CreateSQLiteAppStorageOptions = {
  legacyStorageSource?: LegacyLocalAppStorageSource;
  localDataKeyStore?: LocalDataKeyStore;
  openDatabase?: () => Promise<LocalAppDatabase>;
};

const defaultLegacyStorageSource: LegacyLocalAppStorageSource = {
  async clear() {
    await clearAsyncStorageLocalAppData();
  },
  async hasData() {
    return hasAsyncStorageLocalAppData();
  },
  async readBootstrapState() {
    return readAsyncStorageBootstrapState();
  },
  async readProfileRecord() {
    return readAsyncStorageProfileRecord();
  },
};

export function createSQLiteAppStorage(
  options: CreateSQLiteAppStorageOptions = {},
): LocalAppStorage {
  const openDatabase = options.openDatabase ?? openLocalAppDatabase;
  const localDataKeyStore =
    options.localDataKeyStore ?? createInMemoryLocalDataKeyStore();
  const legacyStorageSource =
    options.legacyStorageSource ?? defaultLegacyStorageSource;
  let hydratedDatabasePromise: Promise<LocalAppDatabase> | null = null;
  let localDataKeyPromise: Promise<string> | null = null;
  let resetBarrierPromise: Promise<void> | null = null;
  let storageOperationQueue = Promise.resolve();
  let danglingTransactionDatabase: LocalAppDatabase | null = null;
  let localDataEpoch = 0;

  // A failed ROLLBACK can leave the connection inside the previous
  // transaction. It is cleared before ANY next operation: a plain write that
  // ran first would join the open transaction and be discarded with it, and
  // every later BEGIN would fail as nested.
  async function clearDanglingTransaction(): Promise<void> {
    const database = danglingTransactionDatabase;
    if (!database) {
      return;
    }
    danglingTransactionDatabase = null;
    try {
      await database.execAsync("ROLLBACK;");
    } catch {
      // Nothing was open after all; the operation reports any real failure.
    }
  }

  function enqueueStorageOperation<T>(task: () => Promise<T>): Promise<T> {
    const run = async () => {
      await clearDanglingTransaction();
      return task();
    };
    const result = storageOperationQueue.then(run, run);
    storageOperationQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  function beginResetBarrier() {
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });
    const trackedBarrier = barrier.finally(() => {
      if (resetBarrierPromise === trackedBarrier) {
        resetBarrierPromise = null;
      }
    });
    resetBarrierPromise = trackedBarrier;

    return releaseBarrier;
  }

  async function waitForResetBarrier() {
    if (resetBarrierPromise) {
      await resetBarrierPromise;
    }
  }

  async function getOrCreateHydratedDatabase() {
    if (!hydratedDatabasePromise) {
      const nextPromise = hydrateLocalAppDatabaseWithRetry(
        openDatabase,
        legacyStorageSource,
        localDataKeyStore,
        (resolvedKey) => {
          // The key resolved during hydrate is the launch's key: sharing it
          // keeps one SecureStore read and one possible reset per launch.
          localDataKeyPromise = Promise.resolve(resolvedKey);
        },
      ).catch((error) => {
        if (hydratedDatabasePromise === nextPromise) {
          hydratedDatabasePromise = null;
          localDataKeyPromise = null;
        }
        throw error;
      });
      hydratedDatabasePromise = nextPromise;
    }

    return hydratedDatabasePromise;
  }

  async function getHydratedDatabase() {
    await waitForResetBarrier();
    return getOrCreateHydratedDatabase();
  }

  async function getLocalDataKey(database: LocalAppDatabase) {
    if (!localDataKeyPromise) {
      // A transient read error must not stay cached for the whole session.
      // Storage operations are serialized, so the promise that rejects is
      // always the one still cached.
      localDataKeyPromise = resolveLocalDataKey(
        database,
        localDataKeyStore,
        markDanglingTransaction.bind(null, database),
      );
      localDataKeyPromise.catch(() => {
        localDataKeyPromise = null;
      });
    }

    return localDataKeyPromise;
  }

  async function readBootstrapStateInternal(): Promise<LocalBootstrapState> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const row = await withStorageOperationLabel(
      "sqlite/readBootstrapState/select",
      () =>
        database.getFirstAsync<BootstrapStateRow>(
          `SELECT
            has_completed_onboarding,
            profile_version,
            incomplete_onboarding_step,
            encrypted_payload
           FROM bootstrap_state
           WHERE id = 1;`,
        ),
    );

    return (
      (row && mapBootstrapStateRow(row, localDataKey)) ??
      createDefaultBootstrapState()
    );
  }

  async function writeBootstrapStateInternal(
    state: LocalBootstrapState,
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await withStorageOperationLabel("sqlite/writeBootstrapState/upsert", () =>
      upsertBootstrapState(database, state, localDataKey),
    );
  }

  // The local-data key stays: swapping it is a second durable step that cannot
  // commit together with the data, and a kill between the two would read as a key
  // mismatch and reset what was just written.
  async function replaceAllLocalDataInternal(
    build: Parameters<LocalAppStorage["replaceAllLocalData"]>[0],
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const data = build({
      profile: await readProfileRecordInternal(),
      syncPreferences: await readSyncPreferencesRecordInternal(),
    });
    await replaceDiaryTables(
      database,
      async () => {
        await ensureSeedRows(database, localDataKey);
        await upsertBootstrapState(database, data.bootstrapState, localDataKey);
        await upsertProfileRecord(database, data.profile, localDataKey);
        await upsertSyncPreferencesRecord(database, data.syncPreferences, localDataKey);
        for (const record of data.symptomRecords) {
          await upsertSymptomRecord(database, record, localDataKey);
        }
        for (const record of data.dayLogs) {
          await upsertDayLogRecord(database, record, localDataKey);
        }
        for (const record of data.pregnancies) {
          await upsertPregnancyRecord(database, record, localDataKey);
        }
        for (const session of data.kickSessions) {
          await upsertKickSession(database, session, localDataKey);
        }
        for (const session of data.contractionSessions) {
          await upsertContractionSession(database, session, localDataKey);
        }
        for (const record of data.postpartumRecords) {
          await upsertPostpartumRecord(database, record, localDataKey);
        }
        for (const response of data.screeningResponses) {
          await upsertScreeningResponse(database, response, localDataKey);
        }
      },
      () => markDanglingTransaction(database),
    );
    localDataEpoch += 1;
    // Best effort once the data is in: the next launch finds the encrypted rows
    // and clears the legacy source itself.
    try {
      await legacyStorageSource.clear();
    } catch {
      // Retried at the next launch.
    }
  }

  async function clearAllLocalDataInternal(): Promise<void> {
    await waitForResetBarrier();
    const releaseBarrier = beginResetBarrier();
    try {
      // Every step is attempted even when an earlier one threw. Dropping the
      // key crypto-erases whatever the wipe could not reach — a database that
      // no longer opens included — because the next hydrate finds encrypted
      // rows with no key and resets them; a legacy-clear failure must not
      // keep the old key alive.
      const failures: unknown[] = [];
      let database: LocalAppDatabase | null = null;
      try {
        const hydrated = await getOrCreateHydratedDatabase();
        database = hydrated;
        await wipeLocalAppTables(hydrated, () => {
          danglingTransactionDatabase = hydrated;
        });
      } catch (error) {
        failures.push(error);
      }
      for (const step of [
        () => localDataKeyStore.clearLocalDataKey(),
        () => legacyStorageSource.clear(),
      ]) {
        try {
          await step();
        } catch (error) {
          failures.push(error);
        }
      }
      // Drop any key a hydrate inside this reset resolved before the key was
      // cleared, so the reseed below resolves the replacement key.
      localDataKeyPromise = null;
      if (failures.length > 0 || database === null) {
        throw failures[0];
      }
      await ensureSeedRows(database, await getLocalDataKey(database));
    } catch (error) {
      hydratedDatabasePromise = null;
      localDataKeyPromise = null;
      throw error;
    } finally {
      releaseBarrier();
    }
  }

  async function readProfileRecordInternal(): Promise<ProfileRecord> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const row = await withStorageOperationLabel(
      "sqlite/readProfileRecord/select",
      () =>
        database.getFirstAsync<ProfileSettingsRow>(
          `SELECT
            last_period_start,
            cycle_length,
            period_length,
            auto_period_fill,
            irregular_cycle,
            unpredictable_cycle,
            age_group,
            usage_goal,
            track_bbt,
            temperature_unit,
            track_cervical_mucus,
            hide_sex_chip,
            language_override,
            theme_override,
            encrypted_payload
           FROM profile_settings
           WHERE id = 1;`,
        ),
    );

    return (
      (row && mapProfileSettingsRow(row, localDataKey)) ??
      createDefaultProfileRecord()
    );
  }

  async function writeProfileRecordInternal(record: ProfileRecord): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await withStorageOperationLabel("sqlite/writeProfileRecord/upsert", () =>
      upsertProfileRecord(database, record, localDataKey),
    );
  }

  async function readSyncPreferencesRecordInternal(): Promise<SyncPreferencesRecord> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const row = await database.getFirstAsync<SyncPreferencesRow>(
      `SELECT
        mode,
        endpoint_input,
        normalized_endpoint,
        device_label,
        setup_status,
        prepared_at,
        last_remote_generation,
        last_synced_at,
        encrypted_payload
       FROM sync_preferences
       WHERE id = 1;`,
    );

    return (
      (row && mapSyncPreferencesRow(row, localDataKey)) ??
      createDefaultSyncPreferencesRecord()
    );
  }

  async function writeSyncPreferencesRecordInternal(
    record: SyncPreferencesRecord,
    options: SyncPreferencesWriteOptions | undefined,
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const stored =
      options?.restoreInProgress === undefined ||
      options.dataSharingConsent === undefined ||
      options.pendingBlobWrites === undefined ||
      options.probeBeforeUpload === undefined
        ? await readSyncPreferencesRecordInternal()
        : null;
    const restoreInProgress =
      options?.restoreInProgress ?? stored?.restoreInProgress === true;
    await upsertSyncPreferencesRecord(
      database,
      withProbeBeforeUpload(
        withSyncPendingBlobWrites(
          withDataSharingConsent(
            { ...record, restoreInProgress },
            options?.dataSharingConsent ?? stored?.dataSharingConsent,
          ),
          options?.pendingBlobWrites ?? stored?.pendingBlobWrites,
        ),
        options?.probeBeforeUpload ?? stored?.probeBeforeUpload,
      ),
      localDataKey,
    );
  }

  async function readOnboardingRecordInternal(): Promise<OnboardingRecord> {
    const profile = await readProfileRecordInternal();
    return profileToOnboardingRecord(profile);
  }

  async function writeOnboardingRecordInternal(
    record: OnboardingRecord,
  ): Promise<void> {
    const currentProfile = await withStorageOperationLabel(
      "sqlite/writeOnboardingRecord/profile",
      () => readProfileRecordInternal(),
    );
    const nextProfile = applyOnboardingRecordToProfile(currentProfile, record);
    await writeProfileRecordInternal(nextProfile);
  }

  async function readStoredDayLogRecordInternal(
    date: DayLogRecord["date"],
  ): Promise<DayLogRecord | null> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const lookupKey = buildOpaqueLookupKey(localDataKey, "day_log", date);
    const row = await database.getFirstAsync<DayLogRow>(
      `SELECT
        day,
        is_period,
        cycle_start,
        is_uncertain,
        flow,
        mood,
        sex_activity,
        bbt,
        cervical_mucus,
        lh_test,
        pregnancy_test,
        cycle_factor_keys,
        symptom_ids,
        notes,
        encrypted_payload
       FROM day_logs
       WHERE day = ?;`,
      lookupKey,
    );

    const record = row ? mapDayLogRow(row, localDataKey) : null;
    if (row && !record) {
      await removeRowsUnreadableOnRead(database, localDataKey, "day_logs", [
        row.day,
      ]);
    }
    return record;
  }

  async function writeDayLogRecordInternal(record: DayLogRecord): Promise<void> {
    const database = await getHydratedDatabase();
    await upsertDayLogRecord(database, record, await getLocalDataKey(database));
  }

  async function deleteDayLogRecordInternal(
    date: DayLogRecord["date"],
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await database.runAsync(
      "DELETE FROM day_logs WHERE day = ?;",
      buildOpaqueLookupKey(localDataKey, "day_log", date),
    );
  }

  async function commitDayLogChangesInternal(change: DayLogChangeSet): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await runLocalDataTransaction(
      database,
      async () => {
        for (const record of change.writes) {
          await upsertDayLogRecord(database, record, localDataKey);
        }
        for (const date of change.deletes) {
          await database.runAsync(
            "DELETE FROM day_logs WHERE day = ?;",
            buildOpaqueLookupKey(localDataKey, "day_log", date),
          );
        }
        if (change.profile) {
          await upsertProfileRecord(database, change.profile, localDataKey);
        }
      },
      () => markDanglingTransaction(database),
    );
  }

  // The next queued operation retries the rollback before it runs.
  function markDanglingTransaction(database: LocalAppDatabase): void {
    danglingTransactionDatabase = database;
  }

  // A row that stops opening after hydrate is removed, with the notice mark,
  // by the read that finds it, as hydrate would have done: the read already
  // leaves it out (a positive test or an active pregnancy record among them
  // lifts prediction suppression), so the notice must not wait for the next
  // launch. Best effort: hydrate removes and marks it at the next launch.
  async function removeRowsUnreadableOnRead(
    database: LocalAppDatabase,
    localDataKey: string,
    table: "day_logs" | "pregnancy_records" | "postpartum_records",
    rowKeys: readonly string[],
  ): Promise<void> {
    if (rowKeys.length === 0) {
      return;
    }
    const keyColumn = table === "day_logs" ? "day" : "id";
    try {
      await withStorageOperationLabel(`sqlite/unreadableOnRead/${table}`, () =>
        runLocalDataTransaction(
          database,
          async () => {
            for (const rowKey of rowKeys) {
              await database.runAsync(
                `DELETE FROM ${table} WHERE ${keyColumn} = ?;`,
                rowKey,
              );
            }
            await mergeUnreadableEntriesNoticeRow(database, localDataKey, {
              entries: table === "day_logs",
              pregnancy: table === "pregnancy_records",
              postpartum: table === "postpartum_records",
            });
          },
          () => markDanglingTransaction(database),
        ),
      );
    } catch {
      // Left for the next launch's hydrate pass.
    }
  }

  async function mapDayLogRowsRemovingUnreadable(
    database: LocalAppDatabase,
    localDataKey: string,
    rows: readonly DayLogRow[],
  ): Promise<DayLogRecord[]> {
    const records: DayLogRecord[] = [];
    const unreadable: string[] = [];
    for (const row of rows) {
      const record = mapDayLogRow(row, localDataKey);
      if (record) {
        records.push(record);
      } else {
        unreadable.push(row.day);
      }
    }
    await removeRowsUnreadableOnRead(database, localDataKey, "day_logs", unreadable);
    return records;
  }

  async function decodeRowsRemovingUnreadable<
    Row extends { id: string; encrypted_payload: string | null },
    Decoded,
  >(
    database: LocalAppDatabase,
    localDataKey: string,
    table: "pregnancy_records" | "postpartum_records",
    rows: readonly Row[],
    decode: (row: Row, localDataKey: string) => Decoded | null,
  ): Promise<Decoded[]> {
    const records: Decoded[] = [];
    const unreadable: string[] = [];
    for (const row of rows) {
      const record = decode(row, localDataKey);
      if (record) {
        records.push(record);
      } else if (
        isUnreadableRowPayload(localDataKey, table, row.id, row.encrypted_payload)
      ) {
        unreadable.push(row.id);
      }
    }
    await removeRowsUnreadableOnRead(database, localDataKey, table, unreadable);
    return records;
  }

  async function readUnreadableEntriesNoticeInternal(): Promise<UnreadableEntriesNotice | null> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    return withStorageOperationLabel(
      "sqlite/readUnreadableEntriesNotice/select",
      () => readUnreadableEntriesNoticeRow(database, localDataKey),
    );
  }

  async function clearUnreadableEntriesNoticeInternal(): Promise<void> {
    const database = await getHydratedDatabase();
    await withStorageOperationLabel(
      "sqlite/clearUnreadableEntriesNotice/delete",
      () => database.runAsync("DELETE FROM unreadable_entries_notice;"),
    );
  }

  async function listDayLogRecordsInRangeInternal(
    from: DayLogRecord["date"],
    to: DayLogRecord["date"],
  ): Promise<DayLogRecord[]> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await database.getAllAsync<DayLogRow>(
      `SELECT
        day,
        is_period,
        cycle_start,
        is_uncertain,
        flow,
        mood,
        sex_activity,
        bbt,
        cervical_mucus,
        lh_test,
        pregnancy_test,
        cycle_factor_keys,
        symptom_ids,
        notes,
        encrypted_payload
       FROM day_logs;`,
    );

    return (await mapDayLogRowsRemovingUnreadable(database, localDataKey, rows))
      .filter((record) => record.date >= from && record.date <= to)
      .sort((left, right) => left.date.localeCompare(right.date));
  }

  async function readDayLogSummaryInternal(
    from?: DayLogRecord["date"],
    to?: DayLogRecord["date"],
  ): Promise<LocalDayLogSummary> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await database.getAllAsync<DayLogRow>(
      `SELECT
        day,
        is_period,
        cycle_start,
        is_uncertain,
        flow,
        mood,
        sex_activity,
        bbt,
        cervical_mucus,
        lh_test,
        pregnancy_test,
        cycle_factor_keys,
        symptom_ids,
        notes,
        encrypted_payload
       FROM day_logs;`,
    );

    return mapDayLogSummaryRecords(
      (await mapDayLogRowsRemovingUnreadable(database, localDataKey, rows))
        .filter((record) => {
          if (from && record.date < from) {
            return false;
          }
          if (to && record.date > to) {
            return false;
          }
          return hasDayLogData(record);
        }),
    );
  }

  async function listSymptomRecordsInternal(): Promise<SymptomRecord[]> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
  const rows = await database.getAllAsync<SymptomRow>(
      `SELECT
        id,
        slug,
        label,
        icon,
        color,
        is_default,
        is_archived,
        sort_order,
        encrypted_payload
       FROM symptoms
       ORDER BY id ASC;`,
    );

    const records = rows
      .map((row) => mapSymptomRow(row, localDataKey))
      .filter(isPresent);

    return records.length > 0
      ? records
          .sort((left, right) => {
            if (left.sortOrder !== right.sortOrder) {
              return left.sortOrder - right.sortOrder;
            }
            return left.id.localeCompare(right.id, "en", { sensitivity: "base" });
          })
      : createDefaultSymptomRecords();
  }

  async function writeSymptomRecordInternal(record: SymptomRecord): Promise<void> {
    const database = await getHydratedDatabase();
    await upsertSymptomRecord(database, record, await getLocalDataKey(database));
  }

  async function readManagedBillingCacheRecordInternal(): Promise<ManagedBillingCacheRecord> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const row = await withStorageOperationLabel(
      "sqlite/readManagedBillingCache/select",
      () =>
        database.getFirstAsync<ManagedBillingCacheRow>(
          `SELECT encrypted_payload
           FROM managed_billing_cache
           WHERE id = 1;`,
        ),
    );

    return row
      ? mapManagedBillingCacheRow(row, localDataKey)
      : createDefaultManagedBillingCacheRecord();
  }

  async function writeManagedBillingCacheRecordInternal(
    record: ManagedBillingCacheRecord,
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await withStorageOperationLabel("sqlite/writeManagedBillingCache/upsert", () =>
      upsertManagedBillingCacheRecord(database, record, localDataKey),
    );
  }

  async function readActivePregnancyInternal(): Promise<PregnancyRecord | null> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await withStorageOperationLabel(
      "sqlite/readActivePregnancy/select",
      () =>
        database.getAllAsync<PregnancyRecordRow>(
          `SELECT id, status, encrypted_payload FROM pregnancy_records;`,
        ),
    );

    // Every row is read and the decrypted status decides: the plaintext
    // column sits outside the AAD, so filtering on it would let a database-file
    // edit hide an active record and drop prediction suppression. A row that
    // fails to decrypt/sanitize is skipped, not surfaced; one that does not
    // open is removed with the notice mark.
    const records = await decodeRowsRemovingUnreadable(
      database,
      localDataKey,
      "pregnancy_records",
      rows,
      decodePregnancyRow,
    );
    return records.find((record) => record.status === "active") ?? null;
  }

  async function listPregnancyRecordsInternal(): Promise<PregnancyRecord[]> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await withStorageOperationLabel(
      "sqlite/listPregnancyRecords/select",
      () =>
        database.getAllAsync<PregnancyRecordRow>(
          `SELECT id, status, encrypted_payload FROM pregnancy_records;`,
        ),
    );

    return (
      await decodeRowsRemovingUnreadable(
        database,
        localDataKey,
        "pregnancy_records",
        rows,
        decodePregnancyRow,
      )
    ).sort(comparePregnancyRecords);
  }

  async function writePregnancyRecordInternal(
    record: PregnancyRecord,
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await withStorageOperationLabel("sqlite/writePregnancyRecord/upsert", () =>
      upsertPregnancyRecord(database, record, localDataKey),
    );
  }

  async function listKickSessionsInternal(
    fromDate?: LocalDateISO,
    toDate?: LocalDateISO,
  ): Promise<KickCountSession[]> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await withStorageOperationLabel(
      "sqlite/listKickSessions/select",
      () =>
        database.getAllAsync<PregnancySessionRow>(
          `SELECT id, day, encrypted_payload FROM kick_sessions;`,
        ),
    );

    return rows
      .filter((row) => isDayInRange(row.day, fromDate, toDate))
      .map((row) => decodeKickSessionRow(row, localDataKey))
      .filter((session): session is KickCountSession => session !== null)
      .sort(compareSessionsByDate);
  }

  async function writeKickSessionInternal(
    session: KickCountSession,
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await withStorageOperationLabel("sqlite/writeKickSession/upsert", () =>
      upsertKickSession(database, session, localDataKey),
    );
  }

  async function deleteKickSessionInternal(id: string): Promise<void> {
    const database = await getHydratedDatabase();
    await withStorageOperationLabel("sqlite/deleteKickSession/delete", () =>
      database.runAsync("DELETE FROM kick_sessions WHERE id = ?;", id),
    );
  }

  async function listContractionSessionsInternal(
    fromDate?: LocalDateISO,
    toDate?: LocalDateISO,
  ): Promise<ContractionSession[]> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await withStorageOperationLabel(
      "sqlite/listContractionSessions/select",
      () =>
        database.getAllAsync<PregnancySessionRow>(
          `SELECT id, day, encrypted_payload FROM contraction_sessions;`,
        ),
    );

    return rows
      .filter((row) => isDayInRange(row.day, fromDate, toDate))
      .map((row) => decodeContractionSessionRow(row, localDataKey))
      .filter((session): session is ContractionSession => session !== null)
      .sort(compareSessionsByDate);
  }

  async function writeContractionSessionInternal(
    session: ContractionSession,
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await withStorageOperationLabel("sqlite/writeContractionSession/upsert", () =>
      upsertContractionSession(database, session, localDataKey),
    );
  }

  async function deleteContractionSessionInternal(id: string): Promise<void> {
    const database = await getHydratedDatabase();
    await withStorageOperationLabel(
      "sqlite/deleteContractionSession/delete",
      () =>
        database.runAsync("DELETE FROM contraction_sessions WHERE id = ?;", id),
    );
  }

  async function deleteAllPregnancyDataInternal(): Promise<void> {
    const database = await getHydratedDatabase();
    // Hard-delete the whole pregnancy data class. Only the three pregnancy
    // tables are cleared; day_logs / profile_settings / symptoms and the rest
    // stay intact (unlike wipeLocalAppTables). One transaction: a kill or a
    // failed DELETE midway leaves all three tables as they were, never a
    // pregnancy record without its sessions or sessions without their record.
    await withStorageOperationLabel(
      "sqlite/deleteAllPregnancyData/delete",
      () =>
        runLocalDataTransaction(
          database,
          async () => {
            await database.runAsync("DELETE FROM pregnancy_records;");
            await database.runAsync("DELETE FROM kick_sessions;");
            await database.runAsync("DELETE FROM contraction_sessions;");
          },
          () => markDanglingTransaction(database),
        ),
    );
  }

  async function readActivePostpartumInternal(): Promise<PostpartumRecord | null> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await withStorageOperationLabel(
      "sqlite/readActivePostpartum/select",
      () =>
        database.getAllAsync<PostpartumRecordRow>(
          `SELECT id, status, encrypted_payload FROM postpartum_records;`,
        ),
    );

    // The decrypted status decides, never the plaintext column outside the AAD.
    const records = await decodeRowsRemovingUnreadable(
      database,
      localDataKey,
      "postpartum_records",
      rows,
      decodePostpartumRow,
    );
    return records.find((record) => record.status === "active") ?? null;
  }

  async function listPostpartumRecordsInternal(): Promise<PostpartumRecord[]> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await withStorageOperationLabel(
      "sqlite/listPostpartumRecords/select",
      () =>
        database.getAllAsync<PostpartumRecordRow>(
          `SELECT id, status, encrypted_payload FROM postpartum_records;`,
        ),
    );

    return (
      await decodeRowsRemovingUnreadable(
        database,
        localDataKey,
        "postpartum_records",
        rows,
        decodePostpartumRow,
      )
    ).sort(comparePostpartumRecords);
  }

  async function writePostpartumRecordInternal(
    record: PostpartumRecord,
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await withStorageOperationLabel("sqlite/writePostpartumRecord/upsert", () =>
      upsertPostpartumRecord(database, record, localDataKey),
    );
  }

  async function deleteAllPostpartumDataInternal(): Promise<void> {
    const database = await getHydratedDatabase();
    // Hard-delete the whole postpartum data class. Only postpartum_records is
    // cleared; every other table (incl. the pregnancy tables) stays intact —
    // pregnancy and postpartum data are deleted independently. No schema
    // change — DELETE FROM only, inside one enqueued storage operation so the
    // per-connection serialization is preserved.
    await withStorageOperationLabel(
      "sqlite/deleteAllPostpartumData/delete",
      async () => {
        await database.runAsync("DELETE FROM postpartum_records;");
      },
    );
  }

  async function listScreeningResponsesInternal(): Promise<ScreeningResponse[]> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await withStorageOperationLabel(
      "sqlite/listScreeningResponses/select",
      () =>
        database.getAllAsync<ScreeningResponseRow>(
          `SELECT id, day, encrypted_payload FROM screening_responses;`,
        ),
    );

    return rows
      .map((row) => decodeScreeningRow(row, localDataKey))
      .filter((response): response is ScreeningResponse => response !== null)
      .sort(compareScreeningResponses);
  }

  async function writeScreeningResponseInternal(
    response: ScreeningResponse,
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await withStorageOperationLabel("sqlite/writeScreeningResponse/upsert", () =>
      upsertScreeningResponse(database, response, localDataKey),
    );
  }

  async function deleteAllScreeningDataInternal(): Promise<void> {
    const database = await getHydratedDatabase();
    // Hard-delete the whole screening data class. Only screening_responses is
    // cleared; every other table (incl. postpartum_records) stays intact —
    // mental-health screening is a SEPARATE sensitive class, deleted only via
    // its own explicit consent, never coupled to the postpartum delete. No
    // schema change — DELETE FROM only, inside one enqueued storage operation
    // so the per-connection serialization is preserved.
    await withStorageOperationLabel(
      "sqlite/deleteAllScreeningData/delete",
      async () => {
        await database.runAsync("DELETE FROM screening_responses;");
      },
    );
  }

  async function readReminderMarksInternal(): Promise<ReminderMarks> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await withStorageOperationLabel("sqlite/readReminderMarks/select", () =>
      database.getAllAsync<{ id: string; encrypted_payload: string }>(
        "SELECT id, encrypted_payload FROM reminder_marks;",
      ),
    );
    const marks: ReminderMarks = {};
    for (const kind of REMINDER_MARK_KINDS) {
      const row = rows.find((candidate) => candidate.id === kind);
      const mark = normalizeReminderMark(
        row &&
          tryDecrypt(() =>
            decryptLocalDataRecord<unknown>(
              localDataKey,
              row.encrypted_payload,
              buildLocalDataAad("reminder_marks", kind),
            ),
          ),
      );
      if (mark) {
        marks[kind] = mark;
      }
    }
    return marks;
  }

  async function writeReminderMarkInternal(
    kind: ReminderMarkKind,
    mark: ReminderMark | null,
  ): Promise<void> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    await withStorageOperationLabel("sqlite/writeReminderMark", () =>
      mark === null
        ? database.runAsync("DELETE FROM reminder_marks WHERE id = ?;", kind)
        : database.runAsync(
            `INSERT INTO reminder_marks (id, encrypted_payload)
             VALUES (?, ?)
             ON CONFLICT(id) DO UPDATE SET
               encrypted_payload = excluded.encrypted_payload;`,
            kind,
            encryptLocalDataRecord(
              localDataKey,
              { cycleStart: mark.cycleStart, plannedAt: mark.plannedAt },
              buildLocalDataAad("reminder_marks", kind),
            ),
          ),
    );
  }

  async function readDeviceRegistryEntriesInternal(): Promise<SignedObject[]> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const rows = await withStorageOperationLabel("sqlite/readDeviceRegistry/select", () =>
      database.getAllAsync<{ id: number; encrypted_payload: string }>(
        "SELECT id, encrypted_payload FROM device_registry_entries WHERE id >= 0 ORDER BY id ASC;",
      ),
    );
    const entries: SignedObject[] = [];
    for (const row of rows) {
      const seq = entries.length;
      const entry =
        row.id === seq
          ? openDeviceRegistryRow<SignedObject>(localDataKey, seq, row.encrypted_payload)
          : null;
      if (entry === null) {
        break;
      }
      entries.push(entry);
    }
    return entries;
  }

  function openDeviceRegistryRow<T>(
    localDataKey: string,
    id: number,
    payload: string,
  ): T | null {
    return tryDecrypt(() =>
      decryptLocalDataRecord<T>(
        localDataKey,
        payload,
        buildLocalDataAad("device_registry_entries", String(id)),
      ),
    );
  }

  async function insertDeviceRegistryRow(
    database: LocalAppDatabase,
    localDataKey: string,
    id: number,
    value: SignedObject | SyncBlobRecord | PhraseNote,
  ): Promise<void> {
    await database.runAsync(
      "INSERT INTO device_registry_entries (id, encrypted_payload) VALUES (?, ?);",
      id,
      encryptLocalDataRecord(
        localDataKey,
        value,
        buildLocalDataAad("device_registry_entries", String(id)),
      ),
    );
  }

  /** One of the rows beside the chain. */
  async function readRegistryRowInternal<T>(
    label: string,
    id: number,
    { isLostWhereDamaged = true } = {},
  ): Promise<T | null> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    const row = await withStorageOperationLabel(`sqlite/${label}/select`, () =>
      database.getFirstAsync<{ encrypted_payload: string }>(
        "SELECT encrypted_payload FROM device_registry_entries WHERE id = ?;",
        id,
      ),
    );
    const value = row && openDeviceRegistryRow<T>(localDataKey, id, row.encrypted_payload);
    if (row && value === null && !isLostWhereDamaged) {
      throw new Error("a stored row does not open");
    }
    return value;
  }

  async function writeRegistryRowInternal(
    label: string,
    id: number,
    value: SignedObject | SyncBlobRecord | PhraseNote | null,
    isCurrent: () => boolean,
  ): Promise<boolean> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    if (!isCurrent()) {
      return false;
    }
    await withStorageOperationLabel(`sqlite/${label}`, () =>
      runLocalDataTransaction(
        database,
        async () => {
          await database.runAsync("DELETE FROM device_registry_entries WHERE id = ?;", id);
          if (value) {
            await insertDeviceRegistryRow(database, localDataKey, id, value);
          }
        },
        () => markDanglingTransaction(database),
      ),
    );
    return true;
  }

  async function writeDeviceRegistryEntriesInternal(
    entries: readonly SignedObject[],
    isCurrent: () => boolean,
  ): Promise<boolean> {
    const database = await getHydratedDatabase();
    const localDataKey = await getLocalDataKey(database);
    // A wipe that begins after this queues its clear behind this operation.
    if (!isCurrent()) {
      return false;
    }
    await withStorageOperationLabel("sqlite/writeDeviceRegistry", () =>
      runLocalDataTransaction(
        database,
        async () => {
          await database.runAsync("DELETE FROM device_registry_entries WHERE id >= 0;");
          for (const [seq, { body, sig, cosig }] of entries.entries()) {
            const entry = { body, sig, cosig } as SignedObject;
            await insertDeviceRegistryRow(database, localDataKey, seq, entry);
          }
        },
        () => markDanglingTransaction(database),
      ),
    );
    return true;
  }

  return {
    readBootstrapState() {
      return enqueueStorageOperation(() => readBootstrapStateInternal());
    },
    writeBootstrapState(state) {
      return enqueueStorageOperation(() => writeBootstrapStateInternal(state));
    },
    clearAllLocalData() {
      // Counted when it is asked for: a save queued behind the wipe already
      // sees the new count.
      localDataEpoch += 1;
      return enqueueStorageOperation(() => clearAllLocalDataInternal());
    },
    replaceAllLocalData(build) {
      return enqueueStorageOperation(() => replaceAllLocalDataInternal(build));
    },
    readLocalDataEpoch() {
      return localDataEpoch;
    },
    readProfileRecord() {
      return enqueueStorageOperation(() => readProfileRecordInternal());
    },
    writeProfileRecord(record) {
      return enqueueStorageOperation(() => writeProfileRecordInternal(record));
    },
    updateProfileRecord(update) {
      return enqueueStorageOperation(async () => {
        const stored = await readProfileRecordInternal();
        const next = update(stored);
        if (next === null) {
          return stored;
        }
        await writeProfileRecordInternal(next);
        return next;
      });
    },
    readSyncPreferencesRecord() {
      return enqueueStorageOperation(() => readSyncPreferencesRecordInternal());
    },
    writeSyncPreferencesRecord(record, options) {
      return enqueueStorageOperation(() =>
        writeSyncPreferencesRecordInternal(record, options),
      );
    },
    updateSyncPreferencesRecord(update) {
      return enqueueStorageOperation(async () => {
        const next = update(await readSyncPreferencesRecordInternal());
        if (!next) {
          return null;
        }
        await writeSyncPreferencesRecordInternal(next.record, next.options);
        return next.record;
      });
    },
    appendSyncPendingBlobWrite(write) {
      return enqueueStorageOperation(async () => {
        const stored = await readSyncPreferencesRecordInternal();
        await writeSyncPreferencesRecordInternal(stored, {
          pendingBlobWrites: [...(stored.pendingBlobWrites ?? []), write],
        });
      });
    },
    dropSyncPendingBlobWrite(write) {
      return enqueueStorageOperation(async () => {
        const stored = await readSyncPreferencesRecordInternal();
        await writeSyncPreferencesRecordInternal(stored, {
          pendingBlobWrites: withoutSyncPendingBlobWrite(stored.pendingBlobWrites, write),
        });
      });
    },
    readOnboardingRecord() {
      return enqueueStorageOperation(() => readOnboardingRecordInternal());
    },
    writeOnboardingRecord(record) {
      return enqueueStorageOperation(() => writeOnboardingRecordInternal(record));
    },
    readDayLogRecord(date) {
      return enqueueStorageOperation(
        async () =>
          (await readStoredDayLogRecordInternal(date)) ?? createEmptyDayLogRecord(date),
      );
    },
    readStoredDayLogRecord(date) {
      return enqueueStorageOperation(() => readStoredDayLogRecordInternal(date));
    },
    writeDayLogRecord(record) {
      return enqueueStorageOperation(() => writeDayLogRecordInternal(record));
    },
    deleteDayLogRecord(date) {
      return enqueueStorageOperation(() => deleteDayLogRecordInternal(date));
    },
    commitDayLogChanges(change) {
      return enqueueStorageOperation(() => commitDayLogChangesInternal(change));
    },
    updateDayLogs(update) {
      return enqueueStorageOperation(async () => {
        const change = await update({
          readProfileRecord: readProfileRecordInternal,
          listDayLogRecordsInRange: listDayLogRecordsInRangeInternal,
          listSymptomRecords: listSymptomRecordsInternal,
        });
        if (change) {
          await commitDayLogChangesInternal(change);
        }
      });
    },
    listDayLogRecordsInRange(from, to) {
      return enqueueStorageOperation(() => listDayLogRecordsInRangeInternal(from, to));
    },
    readDayLogSummary(from, to) {
      return enqueueStorageOperation(() => readDayLogSummaryInternal(from, to));
    },
    listSymptomRecords() {
      return enqueueStorageOperation(() => listSymptomRecordsInternal());
    },
    writeSymptomRecord(record) {
      return enqueueStorageOperation(() => writeSymptomRecordInternal(record));
    },
    readManagedBillingCacheRecord() {
      return enqueueStorageOperation(() => readManagedBillingCacheRecordInternal());
    },
    writeManagedBillingCacheRecord(record) {
      return enqueueStorageOperation(() =>
        writeManagedBillingCacheRecordInternal(record),
      );
    },
    updateManagedBillingCacheRecord(update) {
      return enqueueStorageOperation(async () => {
        const current = await readManagedBillingCacheRecordInternal();
        const next = update(current);
        if (next === null) {
          return current;
        }
        await writeManagedBillingCacheRecordInternal(next);
        return normalizeManagedBillingCacheRecord(next);
      });
    },
    readActivePregnancy() {
      return enqueueStorageOperation(() => readActivePregnancyInternal());
    },
    listPregnancyRecords() {
      return enqueueStorageOperation(() => listPregnancyRecordsInternal());
    },
    writePregnancyRecord(record) {
      return enqueueStorageOperation(() => writePregnancyRecordInternal(record));
    },
    listKickSessions(fromDate, toDate) {
      return enqueueStorageOperation(() =>
        listKickSessionsInternal(fromDate, toDate),
      );
    },
    writeKickSession(session) {
      return enqueueStorageOperation(() => writeKickSessionInternal(session));
    },
    deleteKickSession(id) {
      return enqueueStorageOperation(() => deleteKickSessionInternal(id));
    },
    listContractionSessions(fromDate, toDate) {
      return enqueueStorageOperation(() =>
        listContractionSessionsInternal(fromDate, toDate),
      );
    },
    writeContractionSession(session) {
      return enqueueStorageOperation(() =>
        writeContractionSessionInternal(session),
      );
    },
    deleteContractionSession(id) {
      return enqueueStorageOperation(() => deleteContractionSessionInternal(id));
    },
    deleteAllPregnancyData() {
      return enqueueStorageOperation(() => deleteAllPregnancyDataInternal());
    },
    readActivePostpartum() {
      return enqueueStorageOperation(() => readActivePostpartumInternal());
    },
    listPostpartumRecords() {
      return enqueueStorageOperation(() => listPostpartumRecordsInternal());
    },
    writePostpartumRecord(record) {
      return enqueueStorageOperation(() => writePostpartumRecordInternal(record));
    },
    deleteAllPostpartumData() {
      return enqueueStorageOperation(() => deleteAllPostpartumDataInternal());
    },
    listScreeningResponses() {
      return enqueueStorageOperation(() => listScreeningResponsesInternal());
    },
    writeScreeningResponse(response) {
      return enqueueStorageOperation(() =>
        writeScreeningResponseInternal(response),
      );
    },
    deleteAllScreeningData() {
      return enqueueStorageOperation(() => deleteAllScreeningDataInternal());
    },
    readUnreadableEntriesNotice() {
      return enqueueStorageOperation(() => readUnreadableEntriesNoticeInternal());
    },
    clearUnreadableEntriesNotice() {
      return enqueueStorageOperation(() => clearUnreadableEntriesNoticeInternal());
    },
    readReminderMarks() {
      return enqueueStorageOperation(() => readReminderMarksInternal());
    },
    writeReminderMark(kind, mark, epoch) {
      return enqueueStorageOperation(async () => {
        if (epoch === localDataEpoch) {
          await writeReminderMarkInternal(kind, mark);
        }
      });
    },
    readDeviceRegistryEntries() {
      return enqueueStorageOperation(() => readDeviceRegistryEntriesInternal());
    },
    writeDeviceRegistryEntries(entries, isCurrent) {
      return enqueueStorageOperation(() =>
        writeDeviceRegistryEntriesInternal(entries, isCurrent),
      );
    },
    readPendingRegistryEntry() {
      return enqueueStorageOperation(() =>
        readRegistryRowInternal<SignedObject>("readPendingRegistryEntry", PENDING_REGISTRY_ROW_ID),
      );
    },
    writePendingRegistryEntry(entry, isCurrent) {
      const sent = entry && { body: entry.body, sig: entry.sig, cosig: entry.cosig };
      return enqueueStorageOperation(() =>
        writeRegistryRowInternal(
          "writePendingRegistryEntry",
          PENDING_REGISTRY_ROW_ID,
          sent as SignedObject | null,
          isCurrent,
        ),
      );
    },
    readGivenUpBackup() {
      return enqueueStorageOperation(() =>
        readRegistryRowInternal<SyncBlobRecord>("readGivenUpBackup", GIVEN_UP_BACKUP_ROW_ID),
      );
    },
    writeGivenUpBackup(blob, isCurrent) {
      return enqueueStorageOperation(() =>
        writeRegistryRowInternal("writeGivenUpBackup", GIVEN_UP_BACKUP_ROW_ID, blob, isCurrent),
      );
    },
    readPhraseNote() {
      return enqueueStorageOperation(() =>
        readRegistryRowInternal<PhraseNote>("readPhraseNote", PHRASE_NOTE_ROW_ID, {
          isLostWhereDamaged: false,
        }),
      );
    },
    writePhraseNote(note, isCurrent) {
      return enqueueStorageOperation(() =>
        writeRegistryRowInternal("writePhraseNote", PHRASE_NOTE_ROW_ID, note, isCurrent),
      );
    },
  };
}

async function openLocalAppDatabase(): Promise<LocalAppDatabase> {
  return openDatabaseSync(DATABASE_NAME);
}

async function hydrateLocalAppDatabaseWithRetry(
  openDatabase: () => Promise<LocalAppDatabase>,
  legacyStorageSource: LegacyLocalAppStorageSource,
  localDataKeyStore: LocalDataKeyStore,
  onLocalDataKeyResolved: (localDataKey: string) => void,
): Promise<LocalAppDatabase> {
  try {
    return await hydrateLocalAppDatabase(
      openDatabase,
      legacyStorageSource,
      localDataKeyStore,
      onLocalDataKeyResolved,
    );
  } catch (error) {
    if (!isRetryableNativeSQLiteOpenError(error)) {
      throw error;
    }

    return hydrateLocalAppDatabase(
      openDatabase,
      legacyStorageSource,
      localDataKeyStore,
      onLocalDataKeyResolved,
    );
  }
}

async function hydrateLocalAppDatabase(
  openDatabase: () => Promise<LocalAppDatabase>,
  legacyStorageSource: LegacyLocalAppStorageSource,
  localDataKeyStore: LocalDataKeyStore,
  onLocalDataKeyResolved: (localDataKey: string) => void,
): Promise<LocalAppDatabase> {
  const database = createSerializedLocalAppDatabase(await openDatabase());
  let rollbackFailed = false;
  const onRollbackFailed = () => {
    rollbackFailed = true;
  };

  try {
    // Before any statement that can delete: freed pages are overwritten with
    // zeros, so the restore wipe (which keeps the local-data key) and every
    // other delete leave no ciphertext the kept key could still open. The
    // setting is per connection, so every (re)open sets it again.
    await withStorageOperationLabel("sqlite/hydrate/secureDelete", () =>
      database.execAsync(SECURE_DELETE_PRAGMA),
    );
    await withStorageOperationLabel("sqlite/hydrate/schema", () =>
      ensureLocalAppSchema(database),
    );
    const localDataKey = await withStorageOperationLabel(
      "sqlite/hydrate/localDataKey",
      () => resolveLocalDataKey(database, localDataKeyStore, onRollbackFailed),
    );
    onLocalDataKeyResolved(localDataKey);
    await withStorageOperationLabel("sqlite/hydrate/legacyMigration", () =>
      maybeMigrateLegacyLocalAppData(
        database,
        legacyStorageSource,
        localDataKey,
        onRollbackFailed,
      ),
    );
    await withStorageOperationLabel("sqlite/hydrate/unauthenticatedRows", () =>
      dropUnauthenticatedLocalDataRowsAndMark(
        database,
        localDataKey,
        onRollbackFailed,
      ),
    );
    await withStorageOperationLabel("sqlite/hydrate/seedRows", () =>
      ensureSeedRows(database, localDataKey),
    );
  } catch (error) {
    // The reopened handle can be the same cached native connection, still
    // inside the transaction whose ROLLBACK failed; the next hydrate's BEGIN
    // would then fail as nested until the app restarts.
    if (rollbackFailed) {
      try {
        await database.execAsync("ROLLBACK;");
      } catch {
        // Nothing was open after all; the hydrate failure is the one reported.
      }
    }
    throw error;
  }

  return database;
}

function createSerializedLocalAppDatabase(
  database: LocalAppDatabase,
): LocalAppDatabase {
  let queue = Promise.resolve();

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task, task);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  const serializedDatabase: LocalAppDatabase = {
    execAsync(source) {
      return enqueue(() => database.execAsync(source));
    },
    getFirstAsync<T>(source: string, ...params: unknown[]) {
      return enqueue(() => database.getFirstAsync<T>(source, ...params));
    },
    getAllAsync<T>(source: string, ...params: unknown[]) {
      return enqueue(() => database.getAllAsync<T>(source, ...params));
    },
    runAsync(source, ...params) {
      return enqueue(() => database.runAsync(source, ...params));
    },
  };

  if (typeof database.closeAsync === "function") {
    serializedDatabase.closeAsync = () => enqueue(() => database.closeAsync!());
  }

  return serializedDatabase;
}

async function maybeMigrateLegacyLocalAppData(
  database: LocalAppDatabase,
  legacyStorageSource: LegacyLocalAppStorageSource,
  localDataKey: string,
  onRollbackFailed: () => void,
): Promise<void> {
  if (!(await legacyStorageSource.hasData())) {
    return;
  }

  // A row counts as present only when it authenticates: one that does not is
  // deleted right after this step, so treating it as migrated would discard
  // the legacy value it should have been replaced with.
  const [bootstrapRow, profileRow] = await Promise.all([
    database.getFirstAsync<Pick<BootstrapStateRow, "encrypted_payload">>(
      "SELECT encrypted_payload FROM bootstrap_state WHERE id = 1;",
    ),
    database.getFirstAsync<Pick<ProfileSettingsRow, "encrypted_payload">>(
      "SELECT encrypted_payload FROM profile_settings WHERE id = 1;",
    ),
  ]);
  const hasBootstrap = Boolean(
    bootstrapRow && mapBootstrapStateRow(bootstrapRow, localDataKey),
  );
  const hasProfile = Boolean(
    profileRow && mapProfileSettingsRow(profileRow, localDataKey),
  );

  // Each singleton still missing is filled from the legacy source in one
  // transaction, so a kill midway never leaves one migrated and the other
  // skipped on the next launch. The plaintext source is cleared only after the
  // encrypted rows are committed, and is cleared even when both rows already
  // exist (a kill between the commit and the clear).
  if (!hasBootstrap || !hasProfile) {
    const [bootstrapState, profileRecord] = await Promise.all([
      legacyStorageSource.readBootstrapState(),
      legacyStorageSource.readProfileRecord(),
    ]);

    await runLocalDataTransaction(
      database,
      async () => {
        if (!hasBootstrap) {
          await upsertBootstrapState(database, bootstrapState, localDataKey);
        }
        if (!hasProfile) {
          await upsertProfileRecord(database, profileRecord, localDataKey);
        }
      },
      onRollbackFailed,
    );
  }

  // Best effort once the encrypted rows exist: a failing clear must not fail
  // every later launch, and the next launch retries it.
  try {
    await legacyStorageSource.clear();
  } catch {
    // Retried at the next launch.
  }
}

// Plaintext columns predate at-rest encryption and were only ever written by
// pre-release builds. A row without a payload is unauthenticated — a writer
// with database-file access can clear the payload and edit the columns — so
// it is deleted, never re-encrypted as if it were authentic. A singleton whose
// payload does not authenticate is deleted too; ensureSeedRows reseeds the
// singletons with defaults right after. A list row that does not authenticate
// is deleted as well and hydrate continues — an ACTIVE pregnancy or postpartum
// record included, which is why every removal is counted and the user's
// entries among them are named once by the dashboard notice. A decryption
// failure is the only error absorbed, so a database read error still
// propagates; a pregnancy-family row that authenticates but fails sanitize is
// kept (it is our own write, never a foreign blob).
const PAYLOAD_BEARING_TABLES = [
  "bootstrap_state",
  "profile_settings",
  "sync_preferences",
  "managed_billing_cache",
  "day_logs",
  "symptoms",
  "pregnancy_records",
  "kick_sessions",
  "contraction_sessions",
  "postpartum_records",
  "screening_responses",
  "unreadable_entries_notice",
  "reminder_marks",
  // Its rows are not opened at hydrate: a server can make the chain megabytes
  // long, and every read of it stops at the first row that does not open.
  "device_registry_entries",
] as const;

type PayloadBearingTable = (typeof PAYLOAD_BEARING_TABLES)[number];

export type UnreadableRowsRemoved = Record<PayloadBearingTable, number>;

// List tables whose id column is the AAD row key, so no re-keying applies.
const ID_KEYED_LIST_TABLES = [
  "pregnancy_records",
  "kick_sessions",
  "contraction_sessions",
  "postpartum_records",
  "screening_responses",
  "reminder_marks",
] as const;

const NOTICE_ENTRY_TABLES: readonly PayloadBearingTable[] = [
  "profile_settings",
  "day_logs",
  "symptoms",
  "kick_sessions",
  "contraction_sessions",
  "screening_responses",
];

export function buildUnreadableEntriesNoticeFromRemoved(
  removed: UnreadableRowsRemoved,
): UnreadableEntriesNotice | null {
  return normalizeUnreadableEntriesNotice({
    entries: NOTICE_ENTRY_TABLES.some((table) => removed[table] > 0),
    pregnancy: removed.pregnancy_records > 0,
    postpartum: removed.postpartum_records > 0,
  });
}

// The removal and the mark that names it commit together: a kill between the
// two would otherwise lose the notice, since the next launch finds nothing
// left to remove.
async function dropUnauthenticatedLocalDataRowsAndMark(
  database: LocalAppDatabase,
  localDataKey: string,
  onRollbackFailed: () => void,
): Promise<UnreadableRowsRemoved> {
  let removed: UnreadableRowsRemoved | null = null;
  await runLocalDataTransaction(
    database,
    async () => {
      removed = await dropUnauthenticatedLocalDataRows(database, localDataKey);
      await mergeUnreadableEntriesNoticeRow(
        database,
        localDataKey,
        buildUnreadableEntriesNoticeFromRemoved(removed),
      );
    },
    onRollbackFailed,
  );
  return removed!;
}

async function dropUnauthenticatedLocalDataRows(
  database: LocalAppDatabase,
  localDataKey: string,
): Promise<UnreadableRowsRemoved> {
  const removed = Object.fromEntries(
    PAYLOAD_BEARING_TABLES.map((table) => [table, 0]),
  ) as UnreadableRowsRemoved;

  for (const table of PAYLOAD_BEARING_TABLES) {
    const emptyPayloadRows = await withStorageOperationLabel(
      `sqlite/unauthenticatedRows/${table}/count`,
      () =>
        database.getFirstAsync<{ count: number }>(
          `SELECT COUNT(*) AS count FROM ${table} WHERE encrypted_payload IS NULL OR encrypted_payload = '';`,
        ),
    );
    const count = Number(emptyPayloadRows?.count ?? 0);
    if (count > 0) {
      removed[table] += count;
      await withStorageOperationLabel(
        `sqlite/unauthenticatedRows/${table}/delete`,
        () =>
          database.runAsync(
            `DELETE FROM ${table} WHERE encrypted_payload IS NULL OR encrypted_payload = '';`,
          ),
      );
    }
  }

  const bootstrapRow = await withStorageOperationLabel(
    "sqlite/unauthenticatedRows/bootstrap/select",
    () =>
      database.getFirstAsync<Pick<BootstrapStateRow, "encrypted_payload">>(
        "SELECT encrypted_payload FROM bootstrap_state WHERE id = 1;",
      ),
  );
  // A singleton that authenticates is left as it is: a launch that changes
  // nothing must not write, or full storage would close the whole diary.
  if (bootstrapRow && !mapBootstrapStateRow(bootstrapRow, localDataKey)) {
    await database.runAsync("DELETE FROM bootstrap_state WHERE id = 1;");
    removed.bootstrap_state += 1;
  }

  const profileRow = await withStorageOperationLabel(
    "sqlite/unauthenticatedRows/profile/select",
    () =>
      database.getFirstAsync<Pick<ProfileSettingsRow, "encrypted_payload">>(
        "SELECT encrypted_payload FROM profile_settings WHERE id = 1;",
      ),
  );
  if (profileRow && !mapProfileSettingsRow(profileRow, localDataKey)) {
    await database.runAsync("DELETE FROM profile_settings WHERE id = 1;");
    removed.profile_settings += 1;
  }

  const syncPreferencesRow = await withStorageOperationLabel(
    "sqlite/unauthenticatedRows/syncPreferences/select",
    () =>
      database.getFirstAsync<Pick<SyncPreferencesRow, "encrypted_payload">>(
        "SELECT encrypted_payload FROM sync_preferences WHERE id = 1;",
      ),
  );
  if (syncPreferencesRow && !mapSyncPreferencesRow(syncPreferencesRow, localDataKey)) {
    await database.runAsync("DELETE FROM sync_preferences WHERE id = 1;");
    removed.sync_preferences += 1;
  }

  for (const table of [
    "managed_billing_cache",
    "unreadable_entries_notice",
  ] as const) {
    const singletonRow = await withStorageOperationLabel(
      `sqlite/unauthenticatedRows/${table}/select`,
      () =>
        database.getFirstAsync<{ encrypted_payload: string | null }>(
          `SELECT encrypted_payload FROM ${table} WHERE id = 1;`,
        ),
    );
    if (
      singletonRow &&
      !decryptSingletonRecord<unknown>(
        localDataKey,
        singletonRow.encrypted_payload,
        table,
      )
    ) {
      await database.runAsync(`DELETE FROM ${table} WHERE id = 1;`);
      removed[table] += 1;
    }
  }

  // Encrypted list rows stored under a plain date/id key are re-keyed to the
  // opaque lookup key; their AAD still binds the stored key. A row already
  // under its opaque key is left as it is: reads decrypt and sanitize it, so
  // rewriting it on every launch would only add work and flash wear.
  const dayLogRows = await withStorageOperationLabel(
    "sqlite/unauthenticatedRows/dayLogs/select",
    () =>
      database.getAllAsync<Pick<DayLogRow, "day" | "encrypted_payload">>(
        "SELECT day, encrypted_payload FROM day_logs ORDER BY day ASC;",
      ),
  );

  for (const row of dayLogRows.filter(hasEncryptedPayload)) {
    const record = tryDecrypt(() =>
      decryptDayLogPayload(localDataKey, row.day, row.encrypted_payload),
    );
    if (!record) {
      await database.runAsync("DELETE FROM day_logs WHERE day = ?;", row.day);
      removed.day_logs += 1;
      continue;
    }
    if (row.day === buildOpaqueLookupKey(localDataKey, "day_log", record.date)) {
      continue;
    }
    await upsertDayLogRecord(database, record, localDataKey);
    await database.runAsync("DELETE FROM day_logs WHERE day = ?;", row.day);
  }

  const symptomRows = await withStorageOperationLabel(
    "sqlite/unauthenticatedRows/symptoms/select",
    () =>
      database.getAllAsync<Pick<SymptomRow, "id" | "encrypted_payload">>(
        "SELECT id, encrypted_payload FROM symptoms ORDER BY id ASC;",
      ),
  );

  for (const row of symptomRows.filter(hasEncryptedPayload)) {
    const record = tryDecrypt(() =>
      decryptSymptomPayload(localDataKey, row.id, row.encrypted_payload),
    );
    if (!record) {
      await database.runAsync("DELETE FROM symptoms WHERE id = ?;", row.id);
      removed.symptoms += 1;
      continue;
    }
    if (row.id === buildOpaqueLookupKey(localDataKey, "symptom", record.id)) {
      continue;
    }
    await upsertSymptomRecord(database, record, localDataKey);
    await database.runAsync("DELETE FROM symptoms WHERE id = ?;", row.id);
  }

  for (const table of ID_KEYED_LIST_TABLES) {
    const rows = await withStorageOperationLabel(
      `sqlite/unauthenticatedRows/${table}/select`,
      () =>
        database.getAllAsync<{ id: string; encrypted_payload: string | null }>(
          `SELECT id, encrypted_payload FROM ${table} ORDER BY id ASC;`,
        ),
    );
    for (const row of rows.filter(hasEncryptedPayload)) {
      if (isUnreadableRowPayload(localDataKey, table, row.id, row.encrypted_payload)) {
        await database.runAsync(`DELETE FROM ${table} WHERE id = ?;`, row.id);
        removed[table] += 1;
      }
    }
  }

  return removed;
}

// True only when the payload is missing or the key does not open it under
// this row's AAD; a payload that opens but fails sanitize is not unreadable.
function isUnreadableRowPayload(
  localDataKey: string,
  aadTable: string,
  rowKey: string,
  encryptedPayload: string | null,
): boolean {
  if (!encryptedPayload) {
    return true;
  }
  return (
    tryDecrypt(() =>
      decryptLocalDataRecord<unknown>(
        localDataKey,
        encryptedPayload,
        buildLocalDataAad(aadTable, rowKey),
      ),
    ) === null
  );
}

async function readUnreadableEntriesNoticeRow(
  database: LocalAppDatabase,
  localDataKey: string,
): Promise<UnreadableEntriesNotice | null> {
  const row = await database.getFirstAsync<{ encrypted_payload: string | null }>(
    "SELECT encrypted_payload FROM unreadable_entries_notice WHERE id = 1;",
  );
  return row
    ? normalizeUnreadableEntriesNotice(
        decryptSingletonRecord<unknown>(
          localDataKey,
          row.encrypted_payload,
          "unreadable_entries_notice",
        ),
      )
    : null;
}

async function mergeUnreadableEntriesNoticeRow(
  database: LocalAppDatabase,
  localDataKey: string,
  added: UnreadableEntriesNotice | null,
): Promise<void> {
  if (!added) {
    return;
  }
  const current = await readUnreadableEntriesNoticeRow(database, localDataKey);
  const merged = mergeUnreadableEntriesNotice(current, added);
  if (
    !merged ||
    (current &&
      current.entries === merged.entries &&
      current.pregnancy === merged.pregnancy &&
      current.postpartum === merged.postpartum)
  ) {
    return;
  }
  await database.runAsync(
    `INSERT INTO unreadable_entries_notice (id, encrypted_payload)
     VALUES (1, ?)
     ON CONFLICT(id) DO UPDATE SET
       encrypted_payload = excluded.encrypted_payload;`,
    encryptLocalDataRecord(
      localDataKey,
      merged,
      buildLocalDataAad("unreadable_entries_notice", "1"),
    ),
  );
}

async function ensureSeedRows(
  database: LocalAppDatabase,
  localDataKey: string,
): Promise<void> {
  const [
    bootstrapCount,
    profileCount,
    syncPreferencesCount,
    symptomCount,
    managedBillingCacheCount,
  ] = await Promise.all([
    readRowCount(database, "bootstrap_state"),
    readRowCount(database, "profile_settings"),
    readRowCount(database, "sync_preferences"),
    readRowCount(database, "symptoms"),
    readRowCount(database, "managed_billing_cache"),
  ]);

  if (bootstrapCount === 0) {
    await upsertBootstrapState(
      database,
      createDefaultBootstrapState(),
      localDataKey,
    );
  }

  if (profileCount === 0) {
    await upsertProfileRecord(database, createDefaultProfileRecord(), localDataKey);
  }

  if (syncPreferencesCount === 0) {
    await upsertSyncPreferencesRecord(
      database,
      createDefaultSyncPreferencesRecord(),
      localDataKey,
    );
  }

  if (symptomCount === 0) {
    for (const record of createDefaultSymptomRecords()) {
      await upsertSymptomRecord(database, record, localDataKey);
    }
  }

  if (managedBillingCacheCount === 0) {
    await upsertManagedBillingCacheRecord(
      database,
      createDefaultManagedBillingCacheRecord(),
      localDataKey,
    );
  }
}

async function readRowCount(
  database: LocalAppDatabase,
  tableName:
    | "bootstrap_state"
    | "profile_settings"
    | "day_logs"
    | "sync_preferences"
    | "symptoms"
    | "managed_billing_cache",
): Promise<number> {
  const row = await database.getFirstAsync<CountRow>(
    `SELECT COUNT(*) AS count FROM ${tableName};`,
  );

  return row?.count ?? 0;
}

async function upsertBootstrapState(
  database: LocalAppDatabase,
  state: LocalBootstrapState,
  localDataKey: string,
): Promise<void> {
  // Plaintext columns hold factory defaults by design; the real state lives in
  // the encrypted payload below and is what reads use (see mapBootstrapStateRow).
  const defaults = createDefaultBootstrapState();

  await database.runAsync(
    `INSERT INTO bootstrap_state (
       id,
       has_completed_onboarding,
       profile_version,
       incomplete_onboarding_step,
       encrypted_payload
     )
     VALUES (1, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       has_completed_onboarding = excluded.has_completed_onboarding,
       profile_version = excluded.profile_version,
       incomplete_onboarding_step = excluded.incomplete_onboarding_step,
       encrypted_payload = excluded.encrypted_payload;`,
    defaults.hasCompletedOnboarding ? 1 : 0,
    defaults.profileVersion,
    persistBootstrapIncompleteOnboardingStep(
      defaults.incompleteOnboardingStep,
      defaults.hasCompletedOnboarding,
    ),
    encryptLocalDataRecord(
      localDataKey,
      state,
      buildLocalDataAad("bootstrap_state", "1"),
    ),
  );
}

async function upsertProfileRecord(
  database: LocalAppDatabase,
  record: ProfileRecord,
  localDataKey: string,
): Promise<void> {
  // The plaintext shadow columns are intentionally written with factory
  // defaults, not this record's values — the real values live only in the
  // encrypted payload below. Reads prefer encrypted_payload, so this is safe;
  // populate these columns from `record` only if a path ever reads them directly.
  const defaults = createDefaultProfileRecord();

  await database.runAsync(
    `INSERT INTO profile_settings (
       id,
       last_period_start,
       cycle_length,
       period_length,
       auto_period_fill,
       irregular_cycle,
       unpredictable_cycle,
       age_group,
       usage_goal,
       track_bbt,
       temperature_unit,
       track_cervical_mucus,
       hide_sex_chip,
       language_override,
       theme_override,
       encrypted_payload
     )
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       last_period_start = excluded.last_period_start,
       cycle_length = excluded.cycle_length,
       period_length = excluded.period_length,
       auto_period_fill = excluded.auto_period_fill,
       irregular_cycle = excluded.irregular_cycle,
       unpredictable_cycle = excluded.unpredictable_cycle,
       age_group = excluded.age_group,
       usage_goal = excluded.usage_goal,
       track_bbt = excluded.track_bbt,
       temperature_unit = excluded.temperature_unit,
       track_cervical_mucus = excluded.track_cervical_mucus,
       hide_sex_chip = excluded.hide_sex_chip,
       language_override = excluded.language_override,
       theme_override = excluded.theme_override,
       encrypted_payload = excluded.encrypted_payload;`,
    defaults.lastPeriodStart,
    defaults.cycleLength,
    defaults.periodLength,
    defaults.autoPeriodFill ? 1 : 0,
    defaults.irregularCycle ? 1 : 0,
    defaults.unpredictableCycle ? 1 : 0,
    defaults.ageGroup,
    defaults.usageGoal,
    defaults.trackBBT ? 1 : 0,
    normalizeTemperatureUnit(defaults.temperatureUnit),
    defaults.trackCervicalMucus ? 1 : 0,
    defaults.hideSexChip ? 1 : 0,
    normalizeInterfaceLanguage(defaults.languageOverride),
    normalizeThemePreference(defaults.themeOverride),
    encryptLocalDataRecord(
      localDataKey,
      record,
      buildLocalDataAad("profile_settings", "1"),
    ),
  );
}

async function upsertSyncPreferencesRecord(
  database: LocalAppDatabase,
  record: SyncPreferencesRecord,
  localDataKey: string,
): Promise<void> {
  const defaults = createDefaultSyncPreferencesRecord();
  await database.runAsync(
    `INSERT INTO sync_preferences (
       id,
       mode,
       endpoint_input,
       normalized_endpoint,
       device_label,
       setup_status,
       prepared_at,
       last_remote_generation,
       last_synced_at,
       encrypted_payload
     )
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       mode = excluded.mode,
       endpoint_input = excluded.endpoint_input,
       normalized_endpoint = excluded.normalized_endpoint,
       device_label = excluded.device_label,
       setup_status = excluded.setup_status,
       prepared_at = excluded.prepared_at,
       last_remote_generation = excluded.last_remote_generation,
       last_synced_at = excluded.last_synced_at,
       encrypted_payload = excluded.encrypted_payload;`,
    normalizeSyncMode(defaults.mode),
    defaults.endpointInput,
    defaults.normalizedEndpoint,
    defaults.deviceLabel,
    normalizeSyncSetupStatus(defaults.setupStatus),
    defaults.preparedAt,
    defaults.lastRemoteGeneration,
    defaults.lastSyncedAt,
    encryptLocalDataRecord(
      localDataKey,
      record,
      buildLocalDataAad("sync_preferences", "1"),
    ),
  );
}

async function upsertDayLogRecord(
  database: LocalAppDatabase,
  record: DayLogRecord,
  localDataKey: string,
): Promise<void> {
  const normalized = sanitizeDayLogRecord(record);
  const defaults = createEmptyDayLogRecord(normalized.date);
  const lookupKey = buildOpaqueLookupKey(localDataKey, "day_log", normalized.date);

  await database.runAsync(
    `INSERT INTO day_logs (
       day,
       is_period,
       cycle_start,
       is_uncertain,
       flow,
       mood,
       sex_activity,
       bbt,
       cervical_mucus,
       lh_test,
       pregnancy_test,
       cycle_factor_keys,
       symptom_ids,
       notes,
       encrypted_payload
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(day) DO UPDATE SET
       is_period = excluded.is_period,
       cycle_start = excluded.cycle_start,
       is_uncertain = excluded.is_uncertain,
       flow = excluded.flow,
       mood = excluded.mood,
       sex_activity = excluded.sex_activity,
       bbt = excluded.bbt,
       cervical_mucus = excluded.cervical_mucus,
       lh_test = excluded.lh_test,
       pregnancy_test = excluded.pregnancy_test,
       cycle_factor_keys = excluded.cycle_factor_keys,
       symptom_ids = excluded.symptom_ids,
       notes = excluded.notes,
       encrypted_payload = excluded.encrypted_payload;`,
    lookupKey,
    defaults.isPeriod ? 1 : 0,
    defaults.cycleStart ? 1 : 0,
    defaults.isUncertain ? 1 : 0,
    defaults.flow,
    defaults.mood,
    defaults.sexActivity,
    defaults.bbt,
    defaults.cervicalMucus,
    defaults.lhTest,
    defaults.pregnancyTest,
    JSON.stringify(defaults.cycleFactorKeys),
    JSON.stringify(defaults.symptomIDs),
    defaults.notes,
    encryptLocalDataRecord(
      localDataKey,
      normalized,
      buildLocalDataAad("day_log", lookupKey),
    ),
  );
}

async function upsertSymptomRecord(
  database: LocalAppDatabase,
  record: SymptomRecord,
  localDataKey: string,
): Promise<void> {
  const lookupKey = buildOpaqueLookupKey(localDataKey, "symptom", record.id);
  await database.runAsync(
    `INSERT INTO symptoms (
       id,
       slug,
       label,
       icon,
       color,
       is_default,
       is_archived,
       sort_order,
       encrypted_payload
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       slug = excluded.slug,
       label = excluded.label,
       icon = excluded.icon,
       color = excluded.color,
      is_default = excluded.is_default,
      is_archived = excluded.is_archived,
      sort_order = excluded.sort_order,
      encrypted_payload = excluded.encrypted_payload;`,
    lookupKey,
    lookupKey,
    "",
    "",
    "#000000",
    0,
    0,
    0,
    encryptLocalDataRecord(
      localDataKey,
      record,
      buildLocalDataAad("symptom", lookupKey),
    ),
  );
}

async function upsertManagedBillingCacheRecord(
  database: LocalAppDatabase,
  record: ManagedBillingCacheRecord,
  localDataKey: string,
): Promise<void> {
  await database.runAsync(
    `INSERT INTO managed_billing_cache (
       id,
       encrypted_payload
     )
     VALUES (1, ?)
     ON CONFLICT(id) DO UPDATE SET
       encrypted_payload = excluded.encrypted_payload;`,
    encryptLocalDataRecord(
      localDataKey,
      normalizeManagedBillingCacheRecord(record),
      buildLocalDataAad("managed_billing_cache", "1"),
    ),
  );
}

async function upsertPregnancyRecord(
  database: LocalAppDatabase,
  record: PregnancyRecord,
  localDataKey: string,
): Promise<void> {
  // Sanitize before encrypt (mirrors upsertDayLogRecord). A structurally invalid
  // record cannot be persisted meaningfully, so reject the write loudly rather
  // than silently drop a write the caller believes succeeded.
  const normalized = sanitizePregnancyRecord(record);
  if (!normalized) {
    throw new Error("writePregnancyRecord: record failed sanitize");
  }

  // At-most-one-active invariant: reject writing an "active" record while a
  // DIFFERENT record is already active (services own status transitions).
  if (normalized.status === "active") {
    await assertNoOtherActivePregnancy(database, localDataKey, normalized.id);
  }

  await database.runAsync(
    `INSERT INTO pregnancy_records (id, status, encrypted_payload)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       status = excluded.status,
       encrypted_payload = excluded.encrypted_payload;`,
    normalized.id,
    normalized.status,
    encryptLocalDataRecord(
      localDataKey,
      normalized,
      buildLocalDataAad("pregnancy_records", normalized.id),
    ),
  );
}

async function assertNoOtherActivePregnancy(
  database: LocalAppDatabase,
  localDataKey: string,
  selfID: string,
): Promise<void> {
  // No filter on the plaintext status column (outside the AAD): an edited
  // column must not let a second active record slip past this check.
  const rows = await database.getAllAsync<PregnancyRecordRow>(
    `SELECT id, status, encrypted_payload
     FROM pregnancy_records
     WHERE id != ?;`,
    selfID,
  );

  for (const row of rows) {
    // Only a row that genuinely decrypts to an active record counts as a
    // conflict; undecryptable/stale rows are ignored (defensive, so a stale
    // "active" ciphertext never permanently blocks starting a new pregnancy).
    const record = decodePregnancyRow(row, localDataKey);
    if (record && record.status === "active") {
      throw new Error(
        "writePregnancyRecord: another pregnancy is already active",
      );
    }
  }
}

async function upsertKickSession(
  database: LocalAppDatabase,
  session: KickCountSession,
  localDataKey: string,
): Promise<void> {
  const normalized = sanitizeKickCountSession(session);
  if (!normalized) {
    throw new Error("writeKickSession: session failed sanitize");
  }

  await database.runAsync(
    `INSERT INTO kick_sessions (id, day, encrypted_payload)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       day = excluded.day,
       encrypted_payload = excluded.encrypted_payload;`,
    normalized.id,
    normalized.date,
    encryptLocalDataRecord(
      localDataKey,
      normalized,
      buildLocalDataAad("kick_sessions", normalized.id),
    ),
  );
}

async function upsertContractionSession(
  database: LocalAppDatabase,
  session: ContractionSession,
  localDataKey: string,
): Promise<void> {
  const normalized = sanitizeContractionSession(session);
  if (!normalized) {
    throw new Error("writeContractionSession: session failed sanitize");
  }

  await database.runAsync(
    `INSERT INTO contraction_sessions (id, day, encrypted_payload)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       day = excluded.day,
       encrypted_payload = excluded.encrypted_payload;`,
    normalized.id,
    normalized.date,
    encryptLocalDataRecord(
      localDataKey,
      normalized,
      buildLocalDataAad("contraction_sessions", normalized.id),
    ),
  );
}

function decodePregnancyRow(
  row: PregnancyRecordRow,
  localDataKey: string,
): PregnancyRecord | null {
  if (!row.encrypted_payload) {
    return null;
  }

  // Defensive read: decrypt (may throw on an AAD/key mismatch — e.g. ciphertext
  // swapped between rows or tables by a writer with database-file access) then
  // sanitize (may return null on a structurally invalid payload). Any failure
  // drops the row so a bad/foreign blob is never surfaced or misattributed —
  // fail closed.
  try {
    return sanitizePregnancyRecord(
      decryptLocalDataRecord<unknown>(
        localDataKey,
        row.encrypted_payload,
        buildLocalDataAad("pregnancy_records", row.id),
      ),
    );
  } catch {
    return null;
  }
}

function decodeKickSessionRow(
  row: PregnancySessionRow,
  localDataKey: string,
): KickCountSession | null {
  if (!row.encrypted_payload) {
    return null;
  }

  try {
    return sanitizeKickCountSession(
      decryptLocalDataRecord<unknown>(
        localDataKey,
        row.encrypted_payload,
        buildLocalDataAad("kick_sessions", row.id),
      ),
    );
  } catch {
    return null;
  }
}

function decodeContractionSessionRow(
  row: PregnancySessionRow,
  localDataKey: string,
): ContractionSession | null {
  if (!row.encrypted_payload) {
    return null;
  }

  try {
    return sanitizeContractionSession(
      decryptLocalDataRecord<unknown>(
        localDataKey,
        row.encrypted_payload,
        buildLocalDataAad("contraction_sessions", row.id),
      ),
    );
  } catch {
    return null;
  }
}

function comparePregnancyRecords(
  left: PregnancyRecord,
  right: PregnancyRecord,
): number {
  if (left.startedAt !== right.startedAt) {
    return left.startedAt.localeCompare(right.startedAt);
  }
  return left.id.localeCompare(right.id);
}

async function upsertPostpartumRecord(
  database: LocalAppDatabase,
  record: PostpartumRecord,
  localDataKey: string,
): Promise<void> {
  // Sanitize before encrypt (mirrors upsertPregnancyRecord). A structurally
  // invalid record cannot be persisted meaningfully, so reject the write loudly
  // rather than silently drop a write the caller believes succeeded.
  const normalized = sanitizePostpartumRecord(record);
  if (!normalized) {
    throw new Error("writePostpartumRecord: record failed sanitize");
  }

  // At-most-one-active invariant: reject writing an "active" record while a
  // DIFFERENT record is already active (services own status transitions).
  if (normalized.status === "active") {
    await assertNoOtherActivePostpartum(database, localDataKey, normalized.id);
  }

  await database.runAsync(
    `INSERT INTO postpartum_records (id, status, encrypted_payload)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       status = excluded.status,
       encrypted_payload = excluded.encrypted_payload;`,
    normalized.id,
    normalized.status,
    encryptLocalDataRecord(
      localDataKey,
      normalized,
      buildLocalDataAad("postpartum_records", normalized.id),
    ),
  );
}

async function assertNoOtherActivePostpartum(
  database: LocalAppDatabase,
  localDataKey: string,
  selfID: string,
): Promise<void> {
  // No filter on the plaintext status column (outside the AAD).
  const rows = await database.getAllAsync<PostpartumRecordRow>(
    `SELECT id, status, encrypted_payload
     FROM postpartum_records
     WHERE id != ?;`,
    selfID,
  );

  for (const row of rows) {
    // Only a row that genuinely decrypts to an active record counts as a
    // conflict; undecryptable/stale rows are ignored (defensive, so a stale
    // "active" ciphertext never permanently blocks starting new postpartum).
    const record = decodePostpartumRow(row, localDataKey);
    if (record && record.status === "active") {
      throw new Error(
        "writePostpartumRecord: another postpartum is already active",
      );
    }
  }
}

function decodePostpartumRow(
  row: PostpartumRecordRow,
  localDataKey: string,
): PostpartumRecord | null {
  if (!row.encrypted_payload) {
    return null;
  }

  // Defensive read: decrypt (may throw on an AAD/key mismatch — ciphertext
  // swapped between rows or tables by a writer with database-file access) then
  // sanitize (may return null on a structurally invalid payload). Any failure
  // drops the row so a bad/foreign blob is never surfaced or misattributed —
  // fail closed.
  try {
    return sanitizePostpartumRecord(
      decryptLocalDataRecord<unknown>(
        localDataKey,
        row.encrypted_payload,
        buildLocalDataAad("postpartum_records", row.id),
      ),
    );
  } catch {
    return null;
  }
}

function comparePostpartumRecords(
  left: PostpartumRecord,
  right: PostpartumRecord,
): number {
  if (left.startedAt !== right.startedAt) {
    return left.startedAt.localeCompare(right.startedAt);
  }
  return left.id.localeCompare(right.id);
}

async function upsertScreeningResponse(
  database: LocalAppDatabase,
  response: ScreeningResponse,
  localDataKey: string,
): Promise<void> {
  // Sanitize before encrypt (mirrors upsertPostpartumRecord). Sanitize also
  // RECOMPUTES score + selfHarmFlag from the answers, so a caller can never
  // persist a score/flag that disagrees with the answers. A structurally
  // invalid response cannot be persisted meaningfully, so reject the write
  // loudly rather than silently drop a write the caller believes succeeded.
  const normalized = sanitizeScreeningResponse(response);
  if (!normalized) {
    throw new Error("writeScreeningResponse: response failed sanitize");
  }

  await database.runAsync(
    `INSERT INTO screening_responses (id, day, encrypted_payload)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       day = excluded.day,
       encrypted_payload = excluded.encrypted_payload;`,
    normalized.id,
    // Only the coarse completion day is plaintext (history ordering / cadence
    // query); the answers, score, and self-harm flag are in the payload only.
    normalized.date,
    encryptLocalDataRecord(
      localDataKey,
      normalized,
      buildLocalDataAad("screening_responses", normalized.id),
    ),
  );
}

function decodeScreeningRow(
  row: ScreeningResponseRow,
  localDataKey: string,
): ScreeningResponse | null {
  if (!row.encrypted_payload) {
    return null;
  }

  // Defensive read: decrypt (may throw on an AAD/key mismatch — ciphertext
  // swapped between rows or tables by a writer with database-file access) then
  // sanitize (may return null on a structurally invalid payload, and recomputes
  // score/flag from answers). Any failure drops the row so a bad/foreign blob
  // is never surfaced or misattributed — fail closed.
  try {
    return sanitizeScreeningResponse(
      decryptLocalDataRecord<unknown>(
        localDataKey,
        row.encrypted_payload,
        buildLocalDataAad("screening_responses", row.id),
      ),
    );
  } catch {
    return null;
  }
}

function compareScreeningResponses(
  left: ScreeningResponse,
  right: ScreeningResponse,
): number {
  if (left.date !== right.date) {
    return left.date.localeCompare(right.date);
  }
  return left.id.localeCompare(right.id);
}

function compareSessionsByDate(
  left: { date: string; id: string },
  right: { date: string; id: string },
): number {
  if (left.date !== right.date) {
    return left.date.localeCompare(right.date);
  }
  return left.id.localeCompare(right.id);
}

function isDayInRange(
  day: string,
  fromDate?: LocalDateISO,
  toDate?: LocalDateISO,
): boolean {
  if (fromDate && day < fromDate) {
    return false;
  }
  if (toDate && day > toDate) {
    return false;
  }
  return true;
}

function mapManagedBillingCacheRow(
  row: ManagedBillingCacheRow,
  localDataKey: string,
): ManagedBillingCacheRecord {
  // The default carries no snapshot, so a corrupt row degrades to "no cached
  // billing truth" rather than failing the read.
  const record = decryptSingletonRecord<ManagedBillingCacheRecord>(
    localDataKey,
    row.encrypted_payload,
    "managed_billing_cache",
  );

  return record
    ? normalizeManagedBillingCacheRecord(record)
    : createDefaultManagedBillingCacheRecord();
}

// A singleton row with no payload, an unparseable envelope or a failing
// auth tag carries no authentic record: callers fall back to the defaults.
// Plaintext columns are never read back, so a writer with database-file
// access cannot inject a record by clearing the payload.
function decryptSingletonRecord<T>(
  localDataKey: string,
  encryptedPayload: string | null,
  tableName: string,
): T | null {
  if (!encryptedPayload) {
    return null;
  }
  try {
    return decryptLocalDataRecord<T>(
      localDataKey,
      encryptedPayload,
      buildLocalDataAad(tableName, "1"),
    );
  } catch {
    return null;
  }
}

function mapBootstrapStateRow(
  row: Pick<BootstrapStateRow, "encrypted_payload">,
  localDataKey: string,
): LocalBootstrapState | null {
  return decryptSingletonRecord<LocalBootstrapState>(
    localDataKey,
    row.encrypted_payload,
    "bootstrap_state",
  );
}

function mapProfileSettingsRow(
  row: Pick<ProfileSettingsRow, "encrypted_payload">,
  localDataKey: string,
): ProfileRecord | null {
  const record = decryptSingletonRecord<ProfileRecord>(
    localDataKey,
    row.encrypted_payload,
    "profile_settings",
  );
  if (!record) {
    return null;
  }

  // Restores of earlier versions stored a snapshot's settings unchecked. A value
  // of another type takes its default here, or it would fail every read. The
  // start date is kept as stored: "today" may lie ahead after a flight west.
  const settings = sanitizeUntrustedProfileRecord(record);
  if (!settings) {
    return createDefaultProfileRecord();
  }
  return {
    ...createDefaultProfileRecord(),
    ...record,
    ...settings,
    lastPeriodStart:
      typeof record.lastPeriodStart === "string" ? record.lastPeriodStart : null,
  };
}

function mapSyncPreferencesRow(
  row: Pick<SyncPreferencesRow, "encrypted_payload">,
  localDataKey: string,
): SyncPreferencesRecord | null {
  const record = decryptSingletonRecord<SyncPreferencesRecord>(
    localDataKey,
    row.encrypted_payload,
    "sync_preferences",
  );

  return record ? mapNormalizedSyncPreferencesRecord(record) : null;
}

// A list row without a payload, or one that no longer authenticates, is
// skipped: hydrate deletes such rows, and one row damaged after it must not
// fail every read of the list.
function mapDayLogRow(
  row: Pick<DayLogRow, "day" | "encrypted_payload">,
  localDataKey: string,
): DayLogRecord | null {
  const payload = row.encrypted_payload;
  if (!payload) {
    return null;
  }

  return tryDecrypt(() =>
    decryptDayLogPayload(localDataKey, row.day, payload),
  );
}

function decryptDayLogPayload(
  localDataKey: string,
  storedKey: string,
  encryptedPayload: string,
): DayLogRecord {
  return sanitizeDayLogRecord(
    decryptLocalDataRecord<DayLogRecord>(
      localDataKey,
      encryptedPayload,
      buildLocalDataAad("day_log", storedKey),
    ),
  );
}

function mapSymptomRow(
  row: Pick<SymptomRow, "id" | "encrypted_payload">,
  localDataKey: string,
): SymptomRecord | null {
  const payload = row.encrypted_payload;
  if (!payload) {
    return null;
  }

  // Restores of earlier versions stored a snapshot's symptoms unchecked: a row
  // with no usable id is skipped, so it cannot fail every read of the catalog.
  return tryDecrypt(() =>
    sanitizeRestoredSymptomRecord(decryptSymptomPayload(localDataKey, row.id, payload)),
  );
}

function decryptSymptomPayload(
  localDataKey: string,
  storedKey: string,
  encryptedPayload: string,
): SymptomRecord {
  return decryptLocalDataRecord<SymptomRecord>(
    localDataKey,
    encryptedPayload,
    buildLocalDataAad("symptom", storedKey),
  );
}

function tryDecrypt<T>(decrypt: () => T): T | null {
  try {
    return decrypt();
  } catch {
    return null;
  }
}

function hasEncryptedPayload<T extends { encrypted_payload: string | null }>(
  row: T,
): row is T & { encrypted_payload: string } {
  return Boolean(row.encrypted_payload);
}

function isPresent<T>(value: T | null): value is T {
  return value !== null;
}

function mapNormalizedSyncPreferencesRecord(
  record: SyncPreferencesRecord,
): SyncPreferencesRecord {
  const defaults = createDefaultSyncPreferencesRecord();

  return withProbeBeforeUpload(withSyncPendingBlobWrites(withDataSharingConsent({
    ...defaults,
    ...record,
    mode: normalizeSyncMode(record.mode),
    normalizedEndpoint:
      typeof record.normalizedEndpoint === "string" &&
      record.normalizedEndpoint.trim().length > 0
        ? record.normalizedEndpoint
        : defaults.normalizedEndpoint,
    setupStatus: normalizeSyncSetupStatus(record.setupStatus),
    lastRemoteGeneration:
      typeof record.lastRemoteGeneration === "number" &&
      Number.isFinite(record.lastRemoteGeneration)
        ? record.lastRemoteGeneration
        : null,
    lastSyncedAt: record.lastSyncedAt ?? null,
    preparedAt: record.preparedAt ?? null,
    guestSessionExpiresAt:
      typeof record.guestSessionExpiresAt === "string"
        ? record.guestSessionExpiresAt
        : null,
    // Defaults to false, which is also what a row written before this field
    // existed means: those guest sessions had no renewal path, so the
    // countdown they were showing stays correct.
    guestSessionRenewable: record.guestSessionRenewable === true,
    // A row written before this field existed reads as unbound (null).
    accountId:
      typeof record.accountId === "string" && record.accountId.length > 0
        ? record.accountId
        : null,
    // A row written before this field existed reads as false.
    restoreInProgress: record.restoreInProgress === true,
  }, record.dataSharingConsent), record.pendingBlobWrites), record.probeBeforeUpload);
}

function buildOpaqueLookupKey(
  localDataKey: string,
  namespace: "day_log" | "symptom",
  rawValue: string,
): string {
  return bytesToHex(
    sha256(utf8ToBytes(`${namespace}:${localDataKey}:${rawValue}`)),
  );
}

function mapDayLogSummaryRecords(
  records: readonly DayLogRecord[],
): LocalDayLogSummary {
  if (records.length === 0) {
    return {
      totalEntries: 0,
      hasData: false,
      dateFrom: null,
      dateTo: null,
    };
  }

  const sortedRecords = [...records].sort((left, right) =>
    left.date.localeCompare(right.date),
  );

  return {
    totalEntries: sortedRecords.length,
    hasData: true,
    dateFrom: sortedRecords[0]?.date ?? null,
    dateTo: sortedRecords[sortedRecords.length - 1]?.date ?? null,
  };
}
