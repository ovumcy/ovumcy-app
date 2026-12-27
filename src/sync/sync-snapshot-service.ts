import {
  DAY_BBT_SITE_VALUES,
  DAY_CERVICAL_MUCUS_VALUES,
  DAY_CYCLE_FACTOR_KEYS,
  DAY_FLOW_VALUES,
  DAY_LH_TEST_VALUES,
  DAY_MUCUS_APPEARANCE_VALUES,
  DAY_MUCUS_SENSATION_VALUES,
  DAY_PREGNANCY_TEST_VALUES,
  DAY_SEX_ACTIVITY_VALUES,
  type DayLogRecord,
} from "../models/day-log";
import {
  CHORIONICITY_VALUES,
  EDD_BASIS_VALUES,
  FETUS_COUNT_VALUES,
  MODE_OF_DELIVERY_VALUES,
  PREGNANCY_END_REASON_VALUES,
  PREGNANCY_SCHEDULE_PRESET_VALUES,
  PREGNANCY_STATUS_VALUES,
  sanitizeContractionSession,
  sanitizeKickCountSession,
  sanitizePregnancyRecord,
  type ContractionSession,
  type KickCountSession,
  type PregnancyRecord,
} from "../models/pregnancy";
import {
  POSTPARTUM_END_REASON_VALUES,
  FEEDING_STATUS_VALUES,
  POSTPARTUM_STATUS_VALUES,
  sanitizePostpartumRecord,
  type PostpartumRecord,
} from "../models/postpartum";
import {
  sanitizeScreeningResponse,
  SCREENING_INSTRUMENT_VALUES,
  type ScreeningResponse,
} from "../models/screening";
import {
  createDefaultProfileRecord,
  type ProfileRecord,
  withoutDeviceAppLockState,
} from "../models/profile";
import type { SymptomRecord } from "../models/symptom";
import {
  createDefaultBootstrapState,
  type LocalAppStorage,
  type LocalBootstrapState,
  type LocalDataReplacement,
  resolveBootstrapIncompleteOnboardingStep,
} from "../storage/local/storage-contract";
import type { LocalReminderScheduler } from "../services/local-reminder-scheduler-contract";
import { rebuildLocalReminderScheduleFromStorage } from "../services/local-reminder-sync-service";
import { createPlatformLocalReminderScheduler } from "../services/platform-local-reminder-scheduler";
import { isCalendarDate } from "../services/profile-settings-policy";
import {
  repointLegacyStoredCycleStart,
  withoutStoredCycleStartRepointState,
} from "../services/stored-cycle-start-repoint-service";
import { sanitizeRestoredSymptomRecord } from "../services/symptom-policy";
import { sanitizeUntrustedProfileRecord } from "../services/untrusted-profile";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  withDataSharingConsent,
  withProbeBeforeUpload,
  withSyncPendingBlobWrites,
} from "./sync-contract";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

export const SYNC_SNAPSHOT_SCHEMA_VERSION = 5;

// Legacy schema versions accepted for backward-compatible decode ONLY, never
// produced on encode. A v1 snapshot predates pregnancy-mode (the three
// pregnancy collections default to []); a v2 snapshot predates postpartum +
// screening (those two collections default to []); a v3 snapshot predates the
// postpartum feeding status (its records simply carry none); a v4 snapshot
// predates the auto-fill mark on day logs (its days read as entered by hand).
// Decode upgrades each to the current v5 shape.
const SYNC_SNAPSHOT_SCHEMA_VERSION_V1 = 1;
const SYNC_SNAPSHOT_SCHEMA_VERSION_V2 = 2;
const SYNC_SNAPSHOT_SCHEMA_VERSION_V3 = 3;
const SYNC_SNAPSHOT_SCHEMA_VERSION_V4 = 4;

export type SyncSnapshotV5 = {
  schemaVersion: typeof SYNC_SNAPSHOT_SCHEMA_VERSION;
  createdAt: string;
  bootstrapState: LocalBootstrapState;
  profile: ProfileRecord;
  symptomRecords: SymptomRecord[];
  dayLogs: DayLogRecord[];
  pregnancies: PregnancyRecord[];
  kickSessions: KickCountSession[];
  contractionSessions: ContractionSession[];
  // Postpartum + mood-screening collections. Always present on encode
  // (possibly empty). A legacy v1/v2 snapshot decodes with these defaulted to
  // []. Screening answers are the most sensitive class in the product; they
  // travel here only inside the already-encrypted sync payload, never in
  // plaintext transport metadata.
  postpartumRecords: PostpartumRecord[];
  screeningResponses: ScreeningResponse[];
};

// Loosely-typed view of a decoded payload: schemaVersion widened to `number`
// so every accepted version (and any rejected one) can be compared without a
// literal-type mismatch, before the shape is validated and narrowed.
type EncodedSnapshotShape = Omit<Partial<SyncSnapshotV5>, "schemaVersion"> & {
  schemaVersion?: number;
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export async function buildSyncSnapshot(
  storage: LocalAppStorage,
  now: Date,
): Promise<SyncSnapshotV5> {
  const [
    bootstrapState,
    profile,
    symptomRecords,
    dayLogs,
    pregnancies,
    kickSessions,
    contractionSessions,
    postpartumRecords,
    screeningResponses,
  ] = await Promise.all([
    storage.readBootstrapState(),
    storage.readProfileRecord(),
    storage.listSymptomRecords(),
    // Every stored row, the emptied days included: a restore brings them back.
    storage.listDayLogRecordsInRange("0001-01-01", "9999-12-31"),
    storage.listPregnancyRecords(),
    storage.listKickSessions(),
    storage.listContractionSessions(),
    storage.listPostpartumRecords(),
    storage.listScreeningResponses(),
  ]);

  return {
    schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
    createdAt: now.toISOString(),
    bootstrapState,
    profile: withoutDeviceAppLockState(withoutStoredCycleStartRepointState(profile)),
    symptomRecords,
    dayLogs,
    pregnancies,
    kickSessions,
    contractionSessions,
    postpartumRecords,
    screeningResponses,
  };
}

export function encodeSyncSnapshot(snapshot: SyncSnapshotV5): Uint8Array {
  return textEncoder.encode(JSON.stringify(snapshot));
}

export function decodeSyncSnapshot(payload: Uint8Array): SyncSnapshotV5 {
  const parsed = JSON.parse(textDecoder.decode(payload)) as EncodedSnapshotShape;

  if (
    typeof parsed?.schemaVersion === "number" &&
    (parsed.schemaVersion as number) > SYNC_SNAPSHOT_SCHEMA_VERSION
  ) {
    throw new SyncSnapshotFromNewerAppError();
  }

  // Shape shared by every accepted version — mirrors the original v1 gate.
  if (
    !parsed?.bootstrapState ||
    !parsed.profile ||
    !Array.isArray(parsed.symptomRecords) ||
    !Array.isArray(parsed.dayLogs) ||
    typeof parsed.createdAt !== "string"
  ) {
    throw new Error("invalid_sync_snapshot");
  }

  // The result is rebuilt by name below, so a key outside the shape (a newer
  // app's collection) is checked here on the parsed object; a payload that is
  // no snapshot at all was refused above.
  if (holdsUnknownKey([parsed], SYNC_SNAPSHOT_SHAPE.topLevelKeys)) {
    throw new SyncSnapshotFromNewerAppError();
  }

  // Current version (v5) and legacy v4 and v3 share one shape: the three
  // pregnancy collections AND the postpartum + screening collections are
  // required arrays. v4 only adds the optional feedingStatus on postpartum
  // records, v5 the optional autoFilledFrom on day logs.
  if (
    parsed.schemaVersion === SYNC_SNAPSHOT_SCHEMA_VERSION ||
    parsed.schemaVersion === SYNC_SNAPSHOT_SCHEMA_VERSION_V4 ||
    parsed.schemaVersion === SYNC_SNAPSHOT_SCHEMA_VERSION_V3
  ) {
    if (
      !Array.isArray(parsed.pregnancies) ||
      !Array.isArray(parsed.kickSessions) ||
      !Array.isArray(parsed.contractionSessions) ||
      !Array.isArray(parsed.postpartumRecords) ||
      !Array.isArray(parsed.screeningResponses)
    ) {
      throw new Error("invalid_sync_snapshot");
    }

    return {
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: parsed.createdAt,
      bootstrapState: parsed.bootstrapState,
      profile: parsed.profile,
      symptomRecords: parsed.symptomRecords,
      dayLogs: parsed.dayLogs,
      pregnancies: parsed.pregnancies,
      kickSessions: parsed.kickSessions,
      contractionSessions: parsed.contractionSessions,
      postpartumRecords: parsed.postpartumRecords,
      screeningResponses: parsed.screeningResponses,
    };
  }

  // Legacy v2 snapshot (pregnancy-mode, pre-postpartum/screening): the three
  // pregnancy collections are still required arrays; the postpartum + screening collections
  // default to empty. Everything else is already v5-compatible.
  if (parsed.schemaVersion === SYNC_SNAPSHOT_SCHEMA_VERSION_V2) {
    if (
      !Array.isArray(parsed.pregnancies) ||
      !Array.isArray(parsed.kickSessions) ||
      !Array.isArray(parsed.contractionSessions)
    ) {
      throw new Error("invalid_sync_snapshot");
    }

    return {
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: parsed.createdAt,
      bootstrapState: parsed.bootstrapState,
      profile: parsed.profile,
      symptomRecords: parsed.symptomRecords,
      dayLogs: parsed.dayLogs,
      pregnancies: parsed.pregnancies,
      kickSessions: parsed.kickSessions,
      contractionSessions: parsed.contractionSessions,
      postpartumRecords: [],
      screeningResponses: [],
    };
  }

  // Legacy v1 snapshot (pre-pregnancy-mode): accept it and default all five
  // additive collections to empty. Everything else is already v5-compatible.
  if (parsed.schemaVersion === SYNC_SNAPSHOT_SCHEMA_VERSION_V1) {
    return {
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: parsed.createdAt,
      bootstrapState: parsed.bootstrapState,
      profile: parsed.profile,
      symptomRecords: parsed.symptomRecords,
      dayLogs: parsed.dayLogs,
      pregnancies: [],
      kickSessions: [],
      contractionSessions: [],
      postpartumRecords: [],
      screeningResponses: [],
    };
  }

  // Any other schemaVersion → fail closed, exactly as the original gate did.
  throw new Error("invalid_sync_snapshot");
}

/**
 * Thrown when a local wipe lands while a restore is writing: the restore stops
 * before its next write, so the wiped database receives no further records and
 * never the final "connected" preferences.
 */
export class SyncRestoreSupersededError extends Error {
  constructor() {
    super("sync restore superseded by a local wipe");
    this.name = "SyncRestoreSupersededError";
  }
}

/**
 * Thrown before the wipe when the snapshot holds a record kind this build
 * cannot read: dropping it would delete it here and, on the next upload, from
 * the server copy too.
 */
export class SyncSnapshotFromNewerAppError extends Error {
  constructor() {
    super("sync snapshot written by a newer app");
    this.name = "SyncSnapshotFromNewerAppError";
  }
}

type ClosedEnumField = readonly [name: string, values: readonly (string | number)[]];
type CollectionShape = {
  keys: readonly string[];
  enums: readonly ClosedEnumField[];
};

// What this schema version keeps of a synced record. The sanitizers rebuild a
// record by name, so a key or closed-enum value outside these lists would be
// dropped or coerced here and, on the next upload, from the server copy too.
// A change to any list needs a new SYNC_SNAPSHOT_SCHEMA_VERSION. Preference-only
// profile fields (language, theme, units, week start, notice keys) stay out on
// purpose: they fall back to defaults and no health data is lost.
export const SYNC_SNAPSHOT_SHAPE = {
  topLevelKeys: [
    "schemaVersion",
    "createdAt",
    "bootstrapState",
    "profile",
    "symptomRecords",
    "dayLogs",
    "pregnancies",
    "kickSessions",
    "contractionSessions",
    "postpartumRecords",
    "screeningResponses",
  ],
  pregnancies: {
    keys: [
      "id",
      "status",
      "edd",
      "eddBasis",
      "lmpDate",
      "schedulePreset",
      "startedAt",
      "endedAt",
      "endReason",
      "modeOfDelivery",
      "fetusCount",
      "chorionicity",
    ],
    enums: [
      ["status", PREGNANCY_STATUS_VALUES],
      ["eddBasis", EDD_BASIS_VALUES],
      ["schedulePreset", PREGNANCY_SCHEDULE_PRESET_VALUES],
      ["endReason", PREGNANCY_END_REASON_VALUES],
      ["modeOfDelivery", MODE_OF_DELIVERY_VALUES],
      ["fetusCount", FETUS_COUNT_VALUES],
      ["chorionicity", CHORIONICITY_VALUES],
    ],
  },
  kickSessions: {
    keys: ["id", "date", "durationMinutes", "kickCount"],
    enums: [],
  },
  contractionSessions: {
    keys: ["id", "date", "startedAt", "contractions"],
    enums: [],
  },
  contractionEntries: {
    keys: ["startedAt", "durationSeconds"],
    enums: [],
  },
  postpartumRecords: {
    keys: [
      "id",
      "status",
      "startedAt",
      "modeOfDelivery",
      "endedAt",
      "endReason",
      "feedingStatus",
    ],
    enums: [
      ["status", POSTPARTUM_STATUS_VALUES],
      ["endReason", POSTPARTUM_END_REASON_VALUES],
      ["modeOfDelivery", MODE_OF_DELIVERY_VALUES],
    ],
  },
  postpartumFeedingEntries: {
    keys: ["since", "status"],
    enums: [["status", FEEDING_STATUS_VALUES]],
  },
  screeningResponses: {
    keys: ["id", "date", "instrument", "answers", "score", "selfHarmFlag"],
    enums: [["instrument", SCREENING_INSTRUMENT_VALUES]],
  },
  dayLogs: {
    keys: [
      "date",
      "isPeriod",
      "cycleStart",
      "isUncertain",
      "flow",
      "mood",
      "sexActivity",
      "bbt",
      "bbtExcluded",
      "bbtTime",
      "bbtSite",
      "newThermometer",
      "cervicalMucus",
      "mucusSensation",
      "mucusAppearance",
      "lhTest",
      "pregnancyTest",
      "cycleFactorKeys",
      "symptomIDs",
      "notes",
      "weightKg",
      "bpSystolic",
      "bpDiastolic",
      "autoFilledFrom",
    ],
    enums: [
      ["flow", DAY_FLOW_VALUES],
      ["sexActivity", DAY_SEX_ACTIVITY_VALUES],
      ["bbtSite", DAY_BBT_SITE_VALUES],
      ["cervicalMucus", DAY_CERVICAL_MUCUS_VALUES],
      ["mucusSensation", DAY_MUCUS_SENSATION_VALUES],
      ["mucusAppearance", DAY_MUCUS_APPEARANCE_VALUES],
      ["lhTest", DAY_LH_TEST_VALUES],
      ["pregnancyTest", DAY_PREGNANCY_TEST_VALUES],
    ],
  },
  dayLogCycleFactorKeys: DAY_CYCLE_FACTOR_KEYS,
  profile: {
    keys: [],
    enums: [
      ["ageGroup", ["", "under_40", "age_40_45", "age_45_plus"]],
      ["usageGoal", ["health", "avoid_pregnancy", "trying_to_conceive"]],
    ],
  },
} as const;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

// A value of the enum's own primitive type (a string, or an integer for
// fetusCount) outside the set this build knows comes from a newer app. A value
// of another type is corruption and the sanitizer drops it below. The day-log
// and profile sanitizers match trimmed and case-insensitively, so a padded or
// upper-case known value is not a newer app's.
function holdsUnknownEnumValue(
  records: readonly unknown[],
  fields: readonly ClosedEnumField[],
  looseText: boolean,
): boolean {
  return records.some((record) => {
    const fieldsOfRecord = asRecord(record);
    return (
      fieldsOfRecord !== null &&
      fields.some(([name, values]) => {
        const raw = fieldsOfRecord[name];
        const value =
          looseText && typeof raw === "string" ? raw.trim().toLowerCase() : raw;
        // A count below or between the known ones is corruption, not growth.
        if (typeof values[0] === "number") {
          return (
            Number.isInteger(value) &&
            (value as number) > Math.max(...(values as readonly number[]))
          );
        }
        return typeof value === "string" && !values.includes(value);
      })
    );
  });
}

function holdsUnknownKey(
  records: readonly unknown[],
  allowedKeys: readonly string[],
): boolean {
  return records.some((record) => {
    const fieldsOfRecord = asRecord(record);
    return (
      fieldsOfRecord !== null &&
      Object.keys(fieldsOfRecord).some((key) => !allowedKeys.includes(key))
    );
  });
}

function holdsUnknownContent(
  records: readonly unknown[],
  shape: CollectionShape,
  looseText = false,
): boolean {
  return (
    holdsUnknownKey(records, shape.keys) ||
    holdsUnknownEnumValue(records, shape.enums, looseText)
  );
}

function holdsUnknownCycleFactorKey(dayLogs: readonly unknown[]): boolean {
  const known: readonly string[] = SYNC_SNAPSHOT_SHAPE.dayLogCycleFactorKeys;
  return dayLogs.some((record) => {
    const keys = asRecord(record)?.cycleFactorKeys;
    return (
      Array.isArray(keys) &&
      keys.some((key) => typeof key === "string" && !known.includes(key))
    );
  });
}

export function snapshotNeedsNewerApp(snapshot: SyncSnapshotV5): boolean {
  const shape = SYNC_SNAPSHOT_SHAPE;
  const contractionEntries = snapshot.contractionSessions.flatMap((session) => {
    const entries = asRecord(session)?.contractions;
    return Array.isArray(entries) ? (entries as unknown[]) : [];
  });
  const feedingEntries = snapshot.postpartumRecords.flatMap((record) => {
    const entries = asRecord(record)?.feedingStatus;
    return Array.isArray(entries) ? (entries as unknown[]) : [];
  });
  return (
    holdsUnknownContent(snapshot.pregnancies, shape.pregnancies) ||
    holdsUnknownContent(snapshot.kickSessions, shape.kickSessions) ||
    holdsUnknownContent(snapshot.contractionSessions, shape.contractionSessions) ||
    holdsUnknownContent(contractionEntries, shape.contractionEntries) ||
    holdsUnknownContent(snapshot.postpartumRecords, shape.postpartumRecords) ||
    holdsUnknownContent(feedingEntries, shape.postpartumFeedingEntries) ||
    holdsUnknownContent(snapshot.screeningResponses, shape.screeningResponses) ||
    holdsUnknownContent(snapshot.dayLogs, shape.dayLogs, true) ||
    holdsUnknownCycleFactorKey(snapshot.dayLogs) ||
    holdsUnknownEnumValue([snapshot.profile], shape.profile.enums, true)
  );
}

// Resolves to the number of the backup's entries that were left out.
export async function restoreSyncSnapshot(
  storage: LocalAppStorage,
  snapshot: SyncSnapshotV5,
  syncPreferences: SyncPreferencesRecord,
  reminderScheduler: LocalReminderScheduler = createPlatformLocalReminderScheduler(),
  retainedPreferences: SyncPreferencesRecord | null = null,
  wipeEpoch: number | null = null,
): Promise<number> {
  if (snapshotNeedsNewerApp(snapshot)) {
    throw new SyncSnapshotFromNewerAppError();
  }
  // Checked right before the replacement is queued: a wipe advances the epoch
  // before it queues its own reset, so a replacement that passed the check is
  // queued ahead of the reset and erased by it. Checked again when it runs.
  const ensureNotWiped = () => {
    if (wipeEpoch !== null && readSyncWipeEpoch() !== wipeEpoch) {
      throw new SyncRestoreSupersededError();
    }
  };
  ensureNotWiped();
  let entriesLeftOut = 0;
  // One storage step takes the old data out and puts the backup in, with the
  // raised rollback floor: a failure or a kill at any instant leaves the device
  // as it was. What the storage would refuse is dropped before that step, so an
  // error in it is the storage's own.
  await storage.replaceAllLocalData((stored) => {
    ensureNotWiped();
    const replacement = {
      bootstrapState: sanitizeRestoredBootstrapState(snapshot.bootstrapState),
      profile: buildRestoredProfile(
        snapshot.profile,
        stored.profile.appLockEnabled === true,
      ),
      syncPreferences: buildRestoredPreferences(
        syncPreferences,
        retainedPreferences ?? createDefaultSyncPreferencesRecord(),
        stored.syncPreferences,
      ),
      symptomRecords: selectRestorableSymptoms(snapshot.symptomRecords),
      dayLogs: selectRestorableDays(snapshot.dayLogs),
      pregnancies: selectRestorableWithOneActive(
        snapshot.pregnancies,
        sanitizePregnancyRecord,
      ),
      kickSessions: selectRestorable(snapshot.kickSessions, sanitizeKickCountSession),
      contractionSessions: selectRestorable(
        snapshot.contractionSessions,
        sanitizeContractionSession,
      ),
      postpartumRecords: selectRestorableWithOneActive(
        snapshot.postpartumRecords,
        sanitizePostpartumRecord,
      ),
      // Screening responses are an append-only history with no active concept;
      // the storage layer recomputes score/selfHarmFlag from the answers.
      screeningResponses: selectRestorable(
        snapshot.screeningResponses,
        sanitizeScreeningResponse,
      ),
    };
    // Assigned, not added to: a storage may build the replacement twice.
    entriesLeftOut = countEntriesLeftOut(snapshot, replacement);
    return replacement;
  });

  // The snapshot may come from an older client, which reads the stored cycle
  // start under the earlier withdrawal rule; re-read it before anything
  // derives from it. Best effort: the profile stays unversioned on failure, so
  // the next launch retries, and the restore itself has already succeeded.
  ensureNotWiped();
  try {
    await repointLegacyStoredCycleStart(
      storage,
      new Date(),
      () => wipeEpoch === null || readSyncWipeEpoch() === wipeEpoch,
    );
  } catch {
    // Retried at the next launch.
  }

  // The applied snapshot replaced every reminder-plan input (profile toggles,
  // day logs, pregnancy records), so the OS schedule built from the previous
  // data is stale. Best effort: the rebuild never throws, and a failed one
  // must not undo a restore that has already succeeded. A wipe that landed
  // during the repoint owns the reminder rebuild instead.
  ensureNotWiped();
  await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler);
  return entriesLeftOut;
}

// Storage keeps one record per id, so a repeat counts as left out.
function countEntriesLeftOut(
  snapshot: SyncSnapshotV5,
  kept: Omit<LocalDataReplacement, "bootstrapState" | "profile" | "syncPreferences">,
): number {
  const leftOut = (records: readonly unknown[], keptRecords: readonly { id: string }[]) =>
    records.length - new Set(keptRecords.map(({ id }) => id.trim())).size;
  return (
    snapshot.dayLogs.length -
    kept.dayLogs.length +
    leftOut(snapshot.symptomRecords, kept.symptomRecords) +
    leftOut(snapshot.pregnancies, kept.pregnancies) +
    leftOut(snapshot.kickSessions, kept.kickSessions) +
    leftOut(snapshot.contractionSessions, kept.contractionSessions) +
    leftOut(snapshot.postpartumRecords, kept.postpartumRecords) +
    leftOut(snapshot.screeningResponses, kept.screeningResponses)
  );
}

// A flag of another type reads as completed: the backup comes from a device that
// was set up, and asking again would write new answers over the restored profile.
function sanitizeRestoredBootstrapState(value: unknown): LocalBootstrapState {
  const state = asRecord(value) ?? {};
  const hasCompletedOnboarding = state.hasCompletedOnboarding !== false;
  const profileVersion = state.profileVersion;
  return {
    hasCompletedOnboarding,
    profileVersion:
      typeof profileVersion === "number" &&
      Number.isFinite(profileVersion) &&
      profileVersion > 0
        ? profileVersion
        : createDefaultBootstrapState().profileVersion,
    incompleteOnboardingStep: resolveBootstrapIncompleteOnboardingStep(
      state.incompleteOnboardingStep,
      hasCompletedOnboarding,
    ),
  };
}

// A damaged setting takes its default; a key this build does not know stays, so
// the next upload does not lose it. App lock is a setting of this device, not of
// the snapshot: it survives the restore, and a flag in the snapshot is ignored.
function buildRestoredProfile(value: unknown, appLockEnabled: boolean): ProfileRecord {
  return {
    ...withoutDeviceAppLockState({
      ...asRecord(value),
      ...(sanitizeUntrustedProfileRecord(value) ?? createDefaultProfileRecord()),
    }),
    ...(appLockEnabled ? { appLockEnabled: true } : {}),
  };
}

// The floor never moves down: the stored row may have been raised, and its list
// of unconfirmed uploads extended, by an upload that landed after the caller read
// `retained`. A row since bound to another server or account says nothing about
// this backup. A restore ends any data-sharing consent, as a wipe does.
function buildRestoredPreferences(
  restored: SyncPreferencesRecord,
  retained: SyncPreferencesRecord,
  stored: SyncPreferencesRecord,
): SyncPreferencesRecord {
  const sameTarget =
    stored.mode === retained.mode &&
    stored.normalizedEndpoint === retained.normalizedEndpoint &&
    stored.accountId === retained.accountId;
  const current = sameTarget ? stored : retained;
  const floors = [
    restored.lastRemoteGeneration,
    retained.lastRemoteGeneration,
    current.lastRemoteGeneration,
  ].filter((floor): floor is number => typeof floor === "number" && Number.isFinite(floor));
  return withProbeBeforeUpload(
    withSyncPendingBlobWrites(
      withDataSharingConsent(
        {
          ...restored,
          lastRemoteGeneration: floors.length > 0 ? Math.max(...floors) : null,
          restoreInProgress: false,
        },
        undefined,
      ),
      current.pendingBlobWrites,
    ),
    false,
  );
}

// The first record of a repeated id is kept, as with days.
function selectRestorableSymptoms(records: readonly unknown[]): SymptomRecord[] {
  const byID = new Map<string, SymptomRecord>();
  for (const value of records) {
    const record = sanitizeRestoredSymptomRecord(value);
    if (record && !byID.has(record.id)) {
      byID.set(record.id, record);
    }
  }
  return [...byID.values()];
}

// A day goes back only under a calendar date, placed as the file import places
// it: the date trimmed, the first record of a repeated one kept. No screen can
// show a day without such a date, and an entry that is no record at all would
// fail the whole restore.
function selectRestorableDays(records: readonly DayLogRecord[]): DayLogRecord[] {
  const byDate = new Map<string, DayLogRecord>();
  for (const record of records) {
    const rawDate = asRecord(record)?.date;
    const date = typeof rawDate === "string" ? rawDate.trim() : "";
    if (isCalendarDate(date) && !byDate.has(date)) {
      byDate.set(date, { ...record, date });
    }
  }
  return [...byDate.values()];
}

function selectRestorable<T>(
  records: readonly T[],
  sanitize: (value: unknown) => T | null,
): T[] {
  return records.filter((record) => sanitize(record) !== null);
}

// Ended records come before the active one, and only the first active id is
// kept: storage refuses an active record while a different one is active.
function selectRestorableWithOneActive<T extends { id: string; status: string }>(
  records: readonly T[],
  sanitize: (value: unknown) => T | null,
): T[] {
  const ended: T[] = [];
  const active: T[] = [];
  let activeID: string | null = null;
  for (const record of records) {
    const normalized = sanitize(record);
    if (normalized === null) {
      continue;
    }
    if (normalized.status !== "active") {
      ended.push(record);
    } else if (activeID === null || activeID === normalized.id) {
      activeID = normalized.id;
      active.push(record);
    }
  }
  return [...ended, ...active];
}
