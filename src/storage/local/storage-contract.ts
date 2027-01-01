import type { DayLogRecord } from "../../models/day-log";
import type { OnboardingRecord, OnboardingStep } from "../../models/onboarding";
import type { LocalDateISO, ProfileRecord } from "../../models/profile";
import type {
  ContractionSession,
  KickCountSession,
  PregnancyRecord,
} from "../../models/pregnancy";
import type { PostpartumRecord } from "../../models/postpartum";
import type { ScreeningResponse } from "../../models/screening";
import type { SignedObject } from "../../security/protocol-v2-signed-object";
import type {
  DataSharingConsentRecord,
  PhraseNote,
  SyncBlobRecord,
  SyncPendingBlobWrite,
  SyncPreferencesRecord,
} from "../../sync/sync-contract";
import type { SymptomRecord } from "../../models/symptom";

// ManagedBillingCachedSnapshot is the last-known-good managed billing state
// persisted for the bounded offline grace window. It carries only what local
// feature gates derive (plan state + the six premium booleans) plus the
// fetchedAt timestamp of the successful server fetch; server-driven display
// state (active subscription details, offers) is deliberately NOT cached so
// it fails closed while offline.
export type ManagedBillingCachedSnapshot = {
  hasActivePlan: boolean;
  premiumFeatures: {
    advancedFertility: boolean;
    advancedInsights: boolean;
    doctorPDF: boolean;
    extendedReports: boolean;
    partnerAccess: boolean;
    reminders: boolean;
  };
  fetchedAt: string;
  // Latest device-clock instant at which the cache was served; a clock found
  // well behind it means the clock was wound back, and the cache is refused.
  lastServedAt?: string;
  // The managed session tag the snapshot was fetched under; a snapshot
  // without one, or with another session's, is never served.
  sessionTag?: string;
};

export type ManagedBillingCacheRecord = {
  snapshot: ManagedBillingCachedSnapshot | null;
  dismissedOfferIDs: string[];
  // "A store purchase may still be owed a handoff to the managed cloud": a
  // bare mark, no token and no plan. While it is set, a launch task re-reads
  // the store; absent, launch never starts a store client.
  cloudPurchaseHandoffOwed?: true;
  // Kept only beside the owed mark: after a non-terminal server refusal the
  // launch check waits until `nextAttemptAt`. No token, no plan.
  cloudPurchaseHandoffRetry?: CloudPurchaseHandoffRetry;
  // "A purchase of the pregnancy module was begun on this device": a bare
  // mark, never ownership. While it is set, a launch task re-reads the store.
  modulePurchaseBegun?: true;
};

export type CloudPurchaseHandoffRetry = {
  attempts: number;
  nextAttemptAt: string;
};

function normalizeCloudPurchaseHandoffRetry(
  value: unknown,
): CloudPurchaseHandoffRetry | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const retry = value as Partial<CloudPurchaseHandoffRetry>;
  if (
    typeof retry.attempts !== "number" ||
    !Number.isInteger(retry.attempts) ||
    retry.attempts < 1 ||
    typeof retry.nextAttemptAt !== "string" ||
    Number.isNaN(Date.parse(retry.nextAttemptAt))
  ) {
    return null;
  }
  return {
    attempts: retry.attempts,
    nextAttemptAt: new Date(Date.parse(retry.nextAttemptAt)).toISOString(),
  };
}

export function createDefaultManagedBillingCacheRecord(): ManagedBillingCacheRecord {
  return {
    snapshot: null,
    dismissedOfferIDs: [],
  };
}

// A session boundary drops everything derived under the ended session. The
// owed mark stays: it says a store purchase on this device may be unregistered,
// which no account change settles, and a sign-in whose own handoff fails must
// not lose it. Its pause goes: the next account answers afresh. The module
// mark stays too: that purchase belongs to the store account, not a session.
export function resetManagedBillingCacheAtSessionBoundary(
  current: ManagedBillingCacheRecord,
): ManagedBillingCacheRecord {
  return {
    ...createDefaultManagedBillingCacheRecord(),
    ...(current.cloudPurchaseHandoffOwed === true
      ? { cloudPurchaseHandoffOwed: true }
      : {}),
    ...(current.modulePurchaseBegun === true ? { modulePurchaseBegun: true } : {}),
  };
}

export function normalizeManagedBillingCacheRecord(
  value: unknown,
): ManagedBillingCacheRecord {
  const defaults = createDefaultManagedBillingCacheRecord();
  if (typeof value !== "object" || value === null) {
    return defaults;
  }

  const record = value as Partial<ManagedBillingCacheRecord>;
  const owed = record.cloudPurchaseHandoffOwed === true;
  const retry = owed
    ? normalizeCloudPurchaseHandoffRetry(record.cloudPurchaseHandoffRetry)
    : null;
  return {
    snapshot: normalizeManagedBillingCachedSnapshot(record.snapshot),
    dismissedOfferIDs: Array.isArray(record.dismissedOfferIDs)
      ? record.dismissedOfferIDs.filter(
          (id): id is string => typeof id === "string" && id.length > 0,
        )
      : defaults.dismissedOfferIDs,
    ...(owed ? { cloudPurchaseHandoffOwed: true } : {}),
    ...(retry ? { cloudPurchaseHandoffRetry: retry } : {}),
    ...(record.modulePurchaseBegun === true ? { modulePurchaseBegun: true } : {}),
  };
}

function normalizeManagedBillingCachedSnapshot(
  value: unknown,
): ManagedBillingCachedSnapshot | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const snapshot = value as Partial<ManagedBillingCachedSnapshot>;
  if (typeof snapshot.fetchedAt !== "string" || snapshot.fetchedAt.length === 0) {
    return null;
  }

  const features: Partial<ManagedBillingCachedSnapshot["premiumFeatures"]> =
    typeof snapshot.premiumFeatures === "object" && snapshot.premiumFeatures !== null
      ? snapshot.premiumFeatures
      : {};
  return {
    hasActivePlan: snapshot.hasActivePlan === true,
    premiumFeatures: {
      advancedFertility: features.advancedFertility === true,
      advancedInsights: features.advancedInsights === true,
      doctorPDF: features.doctorPDF === true,
      extendedReports: features.extendedReports === true,
      partnerAccess: features.partnerAccess === true,
      reminders: features.reminders === true,
    },
    fetchedAt: snapshot.fetchedAt,
    ...(typeof snapshot.lastServedAt === "string" && snapshot.lastServedAt.length > 0
      ? { lastServedAt: snapshot.lastServedAt }
      : {}),
    ...(typeof snapshot.sessionTag === "string" && snapshot.sessionTag.length > 0
      ? { sessionTag: snapshot.sessionTag }
      : {}),
  };
}

export type LocalBootstrapState = {
  hasCompletedOnboarding: boolean;
  profileVersion: number;
  incompleteOnboardingStep: OnboardingStep | null;
};

export function createDefaultBootstrapState(): LocalBootstrapState {
  return {
    hasCompletedOnboarding: false,
    profileVersion: 2,
    incompleteOnboardingStep: 1,
  };
}

export function normalizeIncompleteOnboardingStep(
  value: unknown,
): OnboardingStep | null {
  return value === 1 || value === 2 ? value : null;
}

export function resolveBootstrapIncompleteOnboardingStep(
  value: unknown,
  hasCompletedOnboarding: boolean,
): OnboardingStep | null {
  if (hasCompletedOnboarding) {
    return null;
  }

  const normalized = normalizeIncompleteOnboardingStep(value);
  if (normalized !== null) {
    return normalized;
  }

  return createDefaultBootstrapState().incompleteOnboardingStep;
}

export function persistBootstrapIncompleteOnboardingStep(
  value: unknown,
  hasCompletedOnboarding: boolean,
): OnboardingStep {
  const defaultStep = createDefaultBootstrapState().incompleteOnboardingStep ?? 1;

  if (hasCompletedOnboarding) {
    return defaultStep;
  }

  return resolveBootstrapIncompleteOnboardingStep(value, false) ?? defaultStep;
}

export type LocalDayLogSummary = {
  totalEntries: number;
  hasData: boolean;
  dateFrom: DayLogRecord["date"] | null;
  dateTo: DayLogRecord["date"] | null;
};

export type DayLogChangeSet = {
  writes: readonly DayLogRecord[];
  deletes: readonly DayLogRecord["date"][];
  profile: ProfileRecord | null;
};

// The reads a day-log update may base its change on. They run inside the update
// itself, so nothing is written between them and the commit.
export type DayLogUpdateReader = Pick<
  LocalAppStorage,
  "readProfileRecord" | "listDayLogRecordsInRange" | "listSymptomRecords"
>;

export type SyncPreferencesWriteOptions = {
  restoreInProgress?: boolean;
  dataSharingConsent?: DataSharingConsentRecord;
  pendingBlobWrites?: readonly SyncPendingBlobWrite[];
  probeBeforeUpload?: boolean;
};

export type SyncPreferencesUpdate = {
  record: SyncPreferencesRecord;
  options?: SyncPreferencesWriteOptions;
};

// The whole local data set a sync restore puts in place of the stored one.
export type LocalDataReplacement = {
  bootstrapState: LocalBootstrapState;
  profile: ProfileRecord;
  // Stored exactly as given, marks and consent included.
  syncPreferences: SyncPreferencesRecord;
  symptomRecords: readonly SymptomRecord[];
  dayLogs: readonly DayLogRecord[];
  pregnancies: readonly PregnancyRecord[];
  kickSessions: readonly KickCountSession[];
  contractionSessions: readonly ContractionSession[];
  postpartumRecords: readonly PostpartumRecord[];
  screeningResponses: readonly ScreeningResponse[];
};

// What kinds of entries were removed because the local-data key no longer
// opened them, kept until the dashboard has shown its one-time notice. A
// removed pregnancy record lifts prediction suppression, so it is named apart.
export type UnreadableEntriesNotice = {
  entries: boolean;
  pregnancy: boolean;
  postpartum: boolean;
};

export function normalizeUnreadableEntriesNotice(
  value: unknown,
): UnreadableEntriesNotice | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const notice = value as Partial<UnreadableEntriesNotice>;
  const normalized = {
    entries: notice.entries === true,
    pregnancy: notice.pregnancy === true,
    postpartum: notice.postpartum === true,
  };
  return normalized.entries || normalized.pregnancy || normalized.postpartum
    ? normalized
    : null;
}

export function mergeUnreadableEntriesNotice(
  current: UnreadableEntriesNotice | null,
  added: UnreadableEntriesNotice | null,
): UnreadableEntriesNotice | null {
  return normalizeUnreadableEntriesNotice({
    entries: Boolean(current?.entries || added?.entries),
    pregnancy: Boolean(current?.pregnancy || added?.pregnancy),
    postpartum: Boolean(current?.postpartum || added?.postpartum),
  });
}

export const REMINDER_MARK_KINDS = ["upcoming_period", "fertile_window"] as const;
export type ReminderMarkKind = (typeof REMINDER_MARK_KINDS)[number];

// The last one-time reminder of a kind handed to the OS: the start of the cycle
// it was planned for and its time. Device-only: never in a backup, an export or
// a sync snapshot.
export type ReminderMark = {
  cycleStart: LocalDateISO;
  plannedAt: string;
};

export type ReminderMarks = Partial<Record<ReminderMarkKind, ReminderMark>>;

export function normalizeReminderMark(value: unknown): ReminderMark | null {
  const mark = value as Partial<ReminderMark> | null;
  return typeof mark?.cycleStart === "string" &&
    typeof mark.plannedAt === "string" &&
    !Number.isNaN(Date.parse(mark.plannedAt))
    ? { cycleStart: mark.cycleStart, plannedAt: mark.plannedAt }
    : null;
}

export interface LocalAppStorage {
  readBootstrapState(): Promise<LocalBootstrapState>;
  writeBootstrapState(state: LocalBootstrapState): Promise<void>;
  clearAllLocalData(): Promise<void>;
  // Replaces every stored record in one step: the wipe and the new data commit
  // together, so a failure or a kill at any instant leaves the old data whole.
  // `build` is synchronous, reads the stored records it is given, and may throw
  // to change nothing. A record the storage refuses fails the whole step. The
  // local-data key is kept, and built-in symptoms the data lacks are seeded.
  replaceAllLocalData(
    build: (
      stored: Readonly<{
        profile: ProfileRecord;
        syncPreferences: SyncPreferencesRecord;
      }>,
    ) => LocalDataReplacement,
  ): Promise<void>;
  // Counts the wipes requested since launch and the replacements that landed: a
  // failed one leaves the data, and the edits made to it, in place. An edit
  // made under an earlier count belongs to data that is gone: it is dropped,
  // never written into what replaced it.
  readLocalDataEpoch(): number;
  readProfileRecord(): Promise<ProfileRecord>;
  writeProfileRecord(record: ProfileRecord): Promise<void>;
  // Read-modify-write as one storage operation, so a screen changes only its
  // own fields and never writes an older copy of the others back. `update` is
  // synchronous; null writes nothing. Resolves to the record as stored
  // afterwards.
  updateProfileRecord(
    update: (stored: ProfileRecord) => ProfileRecord | null,
  ): Promise<ProfileRecord>;
  readSyncPreferencesRecord(): Promise<SyncPreferencesRecord>;
  // Keeps the stored `restoreInProgress` and ignores the record's copy unless
  // `options.restoreInProgress` is given; only the sync restore passes it.
  // `dataSharingConsent` is kept the same way: only the consent service passes
  // `options.dataSharingConsent`. `pendingBlobWrites` likewise: the upload
  // and every floor reset outside upload and restore pass
  // `options.pendingBlobWrites` (to clear them), and a restore
  // wipe carries the retained copy's, since the server still holds what it held.
  // `probeBeforeUpload` is kept the same way: only the upload and the restore
  // pass `options.probeBeforeUpload`.
  writeSyncPreferencesRecord(
    record: SyncPreferencesRecord,
    options?: SyncPreferencesWriteOptions,
  ): Promise<void>;
  // Reads the stored record and, when `update` returns a record, writes it with
  // the returned options in the same storage operation, so a write issued
  // meanwhile lands after it, never between the check and the write. `update`
  // runs synchronously; null writes nothing. Resolves to the record written.
  updateSyncPreferencesRecord(
    update: (stored: SyncPreferencesRecord) => SyncPreferencesUpdate | null,
  ): Promise<SyncPreferencesRecord | null>;
  // Appends one write to the stored `pendingBlobWrites` and changes no other
  // field, in one storage operation, so a write that lands meanwhile is never
  // rolled back.
  appendSyncPendingBlobWrite(write: SyncPendingBlobWrite): Promise<void>;
  // Removes every stored entry equal to `write` the same way, for an upload
  // that stopped before it sent that blob.
  dropSyncPendingBlobWrite(write: SyncPendingBlobWrite): Promise<void>;
  readOnboardingRecord(): Promise<OnboardingRecord>;
  writeOnboardingRecord(record: OnboardingRecord): Promise<void>;
  // An empty record for a day that was never stored.
  readDayLogRecord(date: DayLogRecord["date"]): Promise<DayLogRecord>;
  // The row as stored, or null for a day that has none: a stored empty day is a
  // day that was cleared, which an import must not fill.
  readStoredDayLogRecord(date: DayLogRecord["date"]): Promise<DayLogRecord | null>;
  writeDayLogRecord(record: DayLogRecord): Promise<void>;
  deleteDayLogRecord(date: DayLogRecord["date"]): Promise<void>;
  // Writes and deletes day-log rows and, when given, the profile as one unit:
  // either every change lands or none does.
  commitDayLogChanges(change: DayLogChangeSet): Promise<void>;
  // Computes a change from the stored rows and commits it in the same storage
  // operation. `update` reads through `stored` only (a call on the storage
  // itself would wait for this operation to end), has no other effect, since it
  // may run again, and returns null to write nothing.
  updateDayLogs(
    update: (stored: DayLogUpdateReader) => Promise<DayLogChangeSet | null>,
  ): Promise<void>;
  listDayLogRecordsInRange(
    from: DayLogRecord["date"],
    to: DayLogRecord["date"],
  ): Promise<DayLogRecord[]>;
  // Counts and bounds the days that hold data; an emptied day is not one.
  readDayLogSummary(
    from?: DayLogRecord["date"],
    to?: DayLogRecord["date"],
  ): Promise<LocalDayLogSummary>;
  listSymptomRecords(): Promise<SymptomRecord[]>;
  writeSymptomRecord(record: SymptomRecord): Promise<void>;
  readManagedBillingCacheRecord(): Promise<ManagedBillingCacheRecord>;
  writeManagedBillingCacheRecord(record: ManagedBillingCacheRecord): Promise<void>;
  // Read-modify-write as one storage operation, so concurrent writers of
  // different fields (snapshot, offer dismissals, handoff mark) never drop each
  // other's change. `update` is synchronous; null writes nothing. Resolves to
  // the record as stored afterwards.
  updateManagedBillingCacheRecord(
    update: (current: ManagedBillingCacheRecord) => ManagedBillingCacheRecord | null,
  ): Promise<ManagedBillingCacheRecord>;
  // Pregnancy-mode repositories. Sensitive fields (edd, dates, endReason,
  // modeOfDelivery, session payloads) live only in the encrypted payload; the
  // plaintext status/day columns carry the minimum needed for selection.
  readActivePregnancy(): Promise<PregnancyRecord | null>;
  listPregnancyRecords(): Promise<PregnancyRecord[]>;
  writePregnancyRecord(record: PregnancyRecord): Promise<void>;
  listKickSessions(
    fromDate?: LocalDateISO,
    toDate?: LocalDateISO,
  ): Promise<KickCountSession[]>;
  writeKickSession(session: KickCountSession): Promise<void>;
  deleteKickSession(id: string): Promise<void>;
  listContractionSessions(
    fromDate?: LocalDateISO,
    toDate?: LocalDateISO,
  ): Promise<ContractionSession[]>;
  writeContractionSession(session: ContractionSession): Promise<void>;
  deleteContractionSession(id: string): Promise<void>;
  // Hard-delete of the entire pregnancy data class: removes ALL pregnancy
  // records, kick sessions, and contraction sessions. A destructive, device-auth
  // gated action; other tables (day logs, profile, symptoms) are untouched.
  deleteAllPregnancyData(): Promise<void>;
  // Postpartum-mode repository. Sensitive fields (startedAt/birth date,
  // modeOfDelivery, endedAt, endReason) live only in the encrypted payload; the
  // plaintext status column carries the minimum needed for the one-active
  // selection query, mirroring pregnancy_records.
  readActivePostpartum(): Promise<PostpartumRecord | null>;
  listPostpartumRecords(): Promise<PostpartumRecord[]>;
  writePostpartumRecord(record: PostpartumRecord): Promise<void>;
  // Hard-delete of the whole postpartum data class: removes ALL postpartum
  // records. Its own destructive, device-auth gated action, separate from
  // deleteAllPregnancyData — pregnancy and postpartum data are deleted
  // independently. Other tables (day logs, profile, symptoms, pregnancy) are
  // untouched.
  deleteAllPostpartumData(): Promise<void>;
  // mood-screening repository. Mental-health screening answers are a
  // distinct, more-sensitive data class: the answer vector and derived score
  // live ONLY in the encrypted payload, bound to
  // buildLocalDataAad("screening_responses", id); the sole plaintext is the
  // coarse completion `day` used for history ordering and the repeat-cadence
  // query. There is no read-active/single-row concept — a screening is an
  // append-only history — so only a list read is exposed.
  listScreeningResponses(): Promise<ScreeningResponse[]>;
  writeScreeningResponse(response: ScreeningResponse): Promise<void>;
  // Hard-delete of the whole screening data class: removes ALL screening
  // responses. Its own destructive, device-auth gated action, SEPARATE from
  // deleteAllPostpartumData — mental-health screening data is a distinct
  // sensitive class deleted only via its own explicit consent, never coupled to
  // the postpartum delete. Every other table stays untouched.
  deleteAllScreeningData(): Promise<void>;
  // The removal mark survives restarts until cleared; a wipe clears it.
  readUnreadableEntriesNotice(): Promise<UnreadableEntriesNotice | null>;
  clearUnreadableEntriesNotice(): Promise<void>;
  // A mark that is missing, damaged or does not open is left out.
  readReminderMarks(): Promise<ReminderMarks>;
  // Null removes the mark. Under a `localDataEpoch` that has moved it writes
  // nothing: the diary the mark was planned from is gone.
  writeReminderMark(
    kind: ReminderMarkKind,
    mark: ReminderMark | null,
    localDataEpoch: number,
  ): Promise<void>;
  // The signed device registry this device has verified, oldest entry first. It
  // ends before the first entry that is missing or does not open. Reading it
  // proves nothing: which entry the device trusts is kept beside its keys.
  readDeviceRegistryEntries(): Promise<SignedObject[]>;
  // Replaces the stored entries by these, all or none. `isCurrent` runs in the
  // same storage operation right before the write; when it returns false nothing
  // is written. Resolves to whether the entries were written.
  writeDeviceRegistryEntries(
    entries: readonly SignedObject[],
    isCurrent: () => boolean,
  ): Promise<boolean>;
  // The signed entry this device is sending, kept apart from the chain. Null
  // when there is none, or it does not open.
  readPendingRegistryEntry(): Promise<SignedObject | null>;
  // Replaces it, null removes it. `isCurrent` and the result as above.
  writePendingRegistryEntry(
    entry: SignedObject | null,
    isCurrent: () => boolean,
  ): Promise<boolean>;
  // The sealed backup of the sync server that could not be used and that this
  // diary replaced there, as it was stored. Its key is kept beside the device
  // keys. Null when there is none, or it does not open.
  readGivenUpBackup(): Promise<SyncBlobRecord | null>;
  // Replaces it, null removes it. `isCurrent` and the result as above.
  writeGivenUpBackup(
    blob: SyncBlobRecord | null,
    isCurrent: () => boolean,
  ): Promise<boolean>;
  // Which change of the recovery phrase the person knows of, never a phrase. Null
  // when there is none. Rejects where it is there and does not open: it can be all
  // that says that a waiting first list replaces another one.
  readPhraseNote(): Promise<PhraseNote | null>;
  // Replaces it, null removes it. `isCurrent` and the result as above.
  writePhraseNote(note: PhraseNote | null, isCurrent: () => boolean): Promise<boolean>;
}
