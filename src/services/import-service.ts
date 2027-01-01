import { getRandomBytes } from "expo-crypto";

import type { ExportBackupEnvelope } from "../models/export";
import {
  createEmptyDayLogRecord,
  hasDayLogData,
  type DayLogRecord,
} from "../models/day-log";
import {
  sanitizeContractionSession,
  sanitizeKickCountSession,
  sanitizePregnancyRecord,
  type ContractionSession,
  type KickCountSession,
  type PregnancyRecord,
  type PregnancyStatus,
} from "../models/pregnancy";
import {
  sanitizePostpartumRecord,
  type PostpartumRecord,
  type PostpartumStatus,
} from "../models/postpartum";
import {
  sanitizeScreeningResponse,
  type ScreeningResponse,
} from "../models/screening";
import {
  createDefaultProfileRecord,
  type ProfileRecord,
} from "../models/profile";
import {
  countCustomSymptoms,
  MAX_CUSTOM_SYMPTOMS,
  MAX_SYMPTOM_ID_LENGTH,
  type SymptomRecord,
} from "../models/symptom";
import type { DayLogChangeSet, LocalAppStorage } from "../storage/local/storage-contract";
import { MAX_DAY_LOG_DATE, MIN_DAY_LOG_DATE } from "./cycle-history-records";
import {
  collectCycleStartDates,
  collectMarksInTakenPeriods,
  isInPeriodOfAnotherStart,
  repointStoredCycleStart,
  savedRowWithdrawsStoredCycleStart,
} from "./cycle-history-service";
import { sanitizeDayLogRecord } from "./day-log-policy";
import { hasUnrecognizedDayLogData } from "./day-log-unrecognized-data";
import { repointLegacyStoredCycleStart } from "./stored-cycle-start-repoint-service";
import {
  areCycleDayRemindersEqual,
  normalizeCycleDayReminders,
} from "./cycle-day-reminder-policy";
import { collectUnwrittenDays, fileDayTakesPlace } from "./import-stored-days";
import { createCustomSymptomRecord, normalizeSymptomLabelKey } from "./symptom-policy";
import { formatLocalDate, isCalendarDate } from "./profile-settings-policy";
import { sanitizeUntrustedProfileRecord } from "./untrusted-profile";
import { convertWebExportFile, readWebExportFile, withStoredStart } from "./web-export-file";

// Free, offline, local-only JSON restore. Mirrors ovumcy-web's
// POST /api/v1/imports/json settings-import capability: it parses a backup
// produced by the app's own export (an ExportBackupEnvelope, export-service.ts)
// and restores it into local storage with NO cloud/paid dependency. The JSON
// export of ovumcy-web (web-export-file.ts) is converted to the same shape
// first; it carries days, symptoms and the cycle start, never settings.
//
// Semantics match the web import and are strictly ADDITIVE — nothing a person
// entered on the device is overwritten or deleted:
//   - day logs: a date that has a stored row is left untouched (skipped), an
//     empty row included, since that is a day the person cleared; a date never
//     stored receives the imported entry, and so does a period day that only the
//     setup or the automatic fill wrote (import-stored-days.ts) when the entry
//     says more than it. Records are run through
//     sanitizeDayLogRecord, so unknown enum values collapse to neutral defaults
//     rather than failing the whole import; dayLogsUnrecognized counts the days
//     that lost something that way, a cycle-start mark in a period that already
//     has a start here included. An imported day on the stored
//     cycle start's date that would withdraw it (spotting or an uncertain
//     cycle-start mark) repoints profile.lastPeriodStart in the same commit,
//     as saving that day in the editor does; no other profile field moves.
//   - custom symptoms: a symptom whose label already exists is skipped; a new
//     one is created only when at least one day referencing it is written.
//   - profile settings are restored ONLY while the device is still pristine
//     (profile field-for-field equal to createDefaultProfileRecord() and no
//     stored day log, i.e. no user-entered data yet). Any user-entered value —
//     even a language override — or any local day log blocks the profile
//     restore, so a restore can never clobber the user's current configuration
//     or reinterpret existing history. On such a device the settings still at
//     their defaults can be taken from the file, on an explicit opt-in only
//     (fillDefaultSettings); a value the person set is never replaced.
//   - pregnancy records / kick-count sessions / contraction sessions (written
//     by formatVersion 2 and later exports; the parser reads these
//     collections under any accepted formatVersion and treats a missing one as
//     empty): each record is sanitized (an invalid one is
//     skipped, never fatal) and skipped whenever a record with the same
//     content already exists on-device. Every written record gets a fresh
//     random id: the id in the file is an untrusted string and never becomes
//     a storage key (none of these records reference one another, so there is
//     nothing to rewrite). Pregnancy records additionally honor the
//     one-active-pregnancy invariant: an incoming "active" record is skipped
//     whenever the device (or an earlier record from this same import) already
//     has an active record — never overwriting, ending, or throwing past it. A
//     file without these keys imports exactly as before.
//   - postpartum records / screening responses (written by formatVersion 3+
//     exports; formatVersion 4 adds a record's feedingStatus, kept or dropped by
//     the record sanitizer; read under any accepted formatVersion like the
//     collections above):
//     postpartum records mirror the pregnancy path exactly (sanitize-or-skip,
//     content dedup, fresh ids, ended-before-active ordering + the
//     one-active-postpartum invariant). Screening responses mirror the session
//     path (sanitize-or-skip, content dedup, fresh ids, no active concept); the
//     sanitizer RECOMPUTES score/selfHarmFlag
//     from the validated answer vector, so a drifted or tampered stored score
//     can never be imported as-is. A file without these keys imports exactly
//     as before.
//
// Individual bad records are counted, not fatal; only a structurally invalid
// file fails outright.

// Guardrail mirroring web's MaxImportEntries — bounds a hostile/oversized file.
export const MAX_IMPORT_DAY_LOGS = 20000;
// Guardrail against a hostile file, far above any real catalog: an existing
// catalog over MAX_CUSTOM_SYMPTOMS still exports in full and imports with
// a warning (new symptoms past the limit are counted in symptomsOverLimit).
// Each entry is checked against the growing catalog, so the count is bounded
// here rather than by the byte cap alone.
export const MAX_IMPORT_SYMPTOMS = 2000;
// Pregnancy records are a handful per lifetime at most; kick/contraction
// sessions are daily-at-most like day logs, so they share that bound.
export const MAX_IMPORT_PREGNANCIES = 200;
export const MAX_IMPORT_KICK_SESSIONS = 20000;
export const MAX_IMPORT_CONTRACTION_SESSIONS = 20000;
// Postpartum records are a handful per lifetime like pregnancies; screening
// responses accumulate slowly (a gentle 14-day cadence floor) but share the
// generous day-log-scale bound as defense against a hostile/oversized file.
export const MAX_IMPORT_POSTPARTUM_RECORDS = 200;
export const MAX_IMPORT_SCREENING_RESPONSES = 20000;

// The formatVersion this app writes, the newest it can read.
const LATEST_IMPORT_FORMAT_VERSION = 4;

export { MAX_IMPORT_FILE_BYTES } from "./import-limits";

export type ImportParseErrorCode =
  | "malformed"
  | "unrecognized_format"
  | "newer_version"
  | "too_large";

export type ImportEnvelope = ExportBackupEnvelope & {
  // Days whose loss a DayLogRecord cannot show, found while a file of
  // ovumcy-web was converted. Never read from a file.
  unrecognizedDayDates?: ReadonlySet<string>;
};

export type ImportParseResult =
  | { ok: true; envelope: ImportEnvelope }
  | { ok: false; errorCode: ImportParseErrorCode };

export type ImportOutcome = {
  dayLogsAdded: number;
  dayLogsSkipped: number;
  dayLogsRejected: number;
  // Days, added or left empty by it, with a value the app does not recognise:
  // the rest of the day is kept, the value is left out.
  dayLogsUnrecognized: number;
  symptomsAdded: number;
  profileRestored: boolean;
  // Pregnancy-mode collections (v2 only; always 0 for a v1 file). Unlike
  // dayLogs there is no separate "rejected" bucket: a structurally invalid
  // record, a duplicate record, and an active-invariant conflict are all
  // additive-merge skips from the user's point of view (nothing changed on
  // device), so they share one "skipped" counter per collection.
  pregnanciesAdded: number;
  pregnanciesSkipped: number;
  kickSessionsAdded: number;
  kickSessionsSkipped: number;
  contractionSessionsAdded: number;
  contractionSessionsSkipped: number;
  // Postpartum records / screening responses (v3 only; always 0 for a
  // v1/v2 file). Same one-"skipped"-bucket convention as the pregnancy
  // collections: a structurally invalid record, a duplicate record, and (for
  // postpartum) an active-invariant conflict are all additive-merge skips.
  postpartumRecordsAdded: number;
  postpartumRecordsSkipped: number;
  screeningResponsesAdded: number;
  screeningResponsesSkipped: number;
  // Pregnancy, kick, contraction and postpartum records counted as skipped
  // though the device does not hold them: unreadable, or active beside another
  // active record.
  recordsLeftOut: number;
  // The same for check-ins, which are unreadable or already here.
  screeningResponsesUnreadable: number;
  // 1 when the start kept in the file's settings was not put on its day (see
  // resolveBackupStoredStart).
  cycleStartsLeftOut: number;
  // New custom symptoms left out because the catalog reached
  // MAX_CUSTOM_SYMPTOMS; their marks on imported days are dropped.
  symptomsOverLimit: number;
  // The restorable profile turns on at least one reminder. Reminders are
  // restored only on an explicit opt-in (ImportApplyOptions.restoreReminders).
  reminderSettingsAvailable: boolean;
  // The device was set up or holds days, so the profile is not restored whole.
  deviceHasSettings: boolean;
  // Such a device still has defaults that the file has other values for. They are
  // taken only on an explicit opt-in (ImportApplyOptions.takeSettings).
  settingsOnOffer: boolean;
  // Settings or reminders were taken that way; always false in a preview.
  settingsTaken: boolean;
  // The support contact that goes over with the profile or with the settings on
  // offer, for the preview to name; "" when none does.
  crisisContact: string;
};

export type ImportApplyOptions = {
  restoreReminders?: boolean;
  takeSettings?: boolean;
};

export type RestoreFromJSONResult =
  | { ok: true; outcome: ImportOutcome }
  | { ok: false; errorCode: ImportParseErrorCode };

// Parse and shape-validate a JSON string as an ExportBackupEnvelope. Rejects
// anything that is not this app's own export format or ovumcy-web's, so a wrong
// file (or a hand-corrupted one) can't be partially applied. `now` bounds the
// cycle start of a web file.
export function parseImportEnvelope(
  rawJson: string,
  now: Date = new Date(),
): ImportParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, errorCode: "malformed" };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, errorCode: "malformed" };
  }

  let candidate = parsed as Record<string, unknown>;
  let unrecognizedDayDates: ReadonlySet<string> = new Set();
  const webFile = readWebExportFile(candidate);
  if (webFile) {
    if (webFile.entries.length > MAX_IMPORT_DAY_LOGS) {
      return { ok: false, errorCode: "too_large" };
    }
    const converted = convertWebExportFile(webFile, now);
    unrecognizedDayDates = converted.unrecognizedDayDates;
    candidate = {
      app: "ovumcy",
      formatVersion: 1,
      exportedAt: webFile.exportedAt,
      dayLogs: converted.dayLogs,
      symptoms: converted.symptoms,
    };
  }
  if (
    candidate.app === "ovumcy" &&
    Number.isInteger(candidate.formatVersion) &&
    (candidate.formatVersion as number) > LATEST_IMPORT_FORMAT_VERSION
  ) {
    return { ok: false, errorCode: "newer_version" };
  }
  if (
    candidate.app !== "ovumcy" ||
    (candidate.formatVersion !== 1 &&
      candidate.formatVersion !== 2 &&
      candidate.formatVersion !== 3 &&
      candidate.formatVersion !== LATEST_IMPORT_FORMAT_VERSION)
  ) {
    return { ok: false, errorCode: "unrecognized_format" };
  }

  const dayLogs = Array.isArray(candidate.dayLogs) ? candidate.dayLogs : [];
  const symptoms = Array.isArray(candidate.symptoms) ? candidate.symptoms : [];
  // A v1/v2 file never has the newer keys, so they default to [] the same way
  // dayLogs/symptoms do on a minimal envelope — no version branch needed.
  const pregnancies = Array.isArray(candidate.pregnancies)
    ? candidate.pregnancies
    : [];
  const kickSessions = Array.isArray(candidate.kickSessions)
    ? candidate.kickSessions
    : [];
  const contractionSessions = Array.isArray(candidate.contractionSessions)
    ? candidate.contractionSessions
    : [];
  const postpartumRecords = Array.isArray(candidate.postpartumRecords)
    ? candidate.postpartumRecords
    : [];
  const screeningResponses = Array.isArray(candidate.screeningResponses)
    ? candidate.screeningResponses
    : [];
  if (
    dayLogs.length > MAX_IMPORT_DAY_LOGS ||
    symptoms.length > MAX_IMPORT_SYMPTOMS ||
    pregnancies.length > MAX_IMPORT_PREGNANCIES ||
    kickSessions.length > MAX_IMPORT_KICK_SESSIONS ||
    contractionSessions.length > MAX_IMPORT_CONTRACTION_SESSIONS ||
    postpartumRecords.length > MAX_IMPORT_POSTPARTUM_RECORDS ||
    screeningResponses.length > MAX_IMPORT_SCREENING_RESPONSES
  ) {
    return { ok: false, errorCode: "too_large" };
  }

  // Coerce to the envelope shape; per-record validity is handled additively at
  // apply time, so we only guarantee the collections are arrays here.
  const envelope = {
    ...(candidate as unknown as ExportBackupEnvelope),
    unrecognizedDayDates,
    dayLogs: dayLogs as DayLogRecord[],
    symptoms: symptoms as SymptomRecord[],
    pregnancies: pregnancies as PregnancyRecord[],
    kickSessions: kickSessions as KickCountSession[],
    contractionSessions: contractionSessions as ContractionSession[],
    postpartumRecords: postpartumRecords as PostpartumRecord[],
    screeningResponses: screeningResponses as ScreeningResponse[],
  };
  return { ok: true, envelope };
}

// Dry-run of importBackupEnvelope: computes the exact per-category counts the
// apply would produce, without writing anything. Backs the preview step of the
// settings import flow (pick → preview → confirm → apply).
export async function previewImportBackupEnvelope(
  storage: LocalAppStorage,
  envelope: ImportEnvelope,
  options: ImportApplyOptions = {},
): Promise<ImportOutcome> {
  return walkBackupEnvelope(storage, envelope, false, options);
}

// Apply a parsed envelope to local storage, additively. What a person entered is
// never overwritten. Returns per-category counts.
export async function importBackupEnvelope(
  storage: LocalAppStorage,
  envelope: ImportEnvelope,
  options: ImportApplyOptions = {},
): Promise<ImportOutcome> {
  const outcome = await walkBackupEnvelope(storage, envelope, true, options);
  if (outcome.profileRestored) {
    // A restored profile may come from an older client, which reads the stored
    // cycle start under the earlier withdrawal rule. A configured device keeps
    // its own profile; only an imported day on its stored start repoints it.
    // Best effort: an unversioned profile is retried at the next launch.
    try {
      await repointLegacyStoredCycleStart(storage, new Date());
    } catch {
      // Retried at the next launch.
    }
  }
  return outcome;
}

// One-call orchestrator for the settings import UI: parse then apply.
export async function restoreFromJSONBackup(
  storage: LocalAppStorage,
  rawJson: string,
): Promise<RestoreFromJSONResult> {
  const parsed = parseImportEnvelope(rawJson);
  if (!parsed.ok) {
    return parsed;
  }

  const outcome = await importBackupEnvelope(storage, parsed.envelope);
  return { ok: true, outcome };
}

// Preview and apply share this single walker so the confirmed counts can never
// drift from the previewed ones: the only difference is whether writes happen.
async function walkBackupEnvelope(
  storage: LocalAppStorage,
  envelope: ImportEnvelope,
  apply: boolean,
  options: ImportApplyOptions,
): Promise<ImportOutcome> {
  const outcome: ImportOutcome = {
    dayLogsAdded: 0,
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
  };

  const profileResult = await restorePristineProfile(
    storage,
    envelope.profile,
    apply,
    options.restoreReminders === true,
  );
  outcome.profileRestored = profileResult.restored;
  outcome.reminderSettingsAvailable = profileResult.reminderSettingsAvailable;
  outcome.deviceHasSettings = profileResult.deviceHasSettings;
  outcome.settingsOnOffer = profileResult.settingsOnOffer;
  outcome.crisisContact = profileResult.crisisContact;

  const fileDayLogs = envelope.dayLogs;
  const storedStart = profileResult.restored
    ? { dayLogs: fileDayLogs, leftOut: false }
    : await resolveBackupStoredStart(storage, envelope.profile, fileDayLogs);
  outcome.cycleStartsLeftOut = storedStart.leftOut ? 1 : 0;
  const { competingMarks, deviceProfile, unwrittenDays } = await readDeviceDays(
    storage,
    storedStart.dayLogs,
    profileResult.restored,
  );

  const symptomImportResult = await importCustomSymptoms(
    storage,
    envelope.symptoms,
    apply,
  );
  const symptomIDMap = symptomImportResult.idMap;
  const isKnownSymptomID = (id: string) =>
    symptomIDMap.has(id) || symptomImportResult.catalogIDs.has(id);
  // A custom symptom is created only when a day that references it is
  // written, so a file whose referencing days are all skipped adds none.
  const pendingSymptoms = symptomImportResult.pending;
  // A pending symptom is written only while the catalog has room; one that
  // does not fit is dropped from every imported day that references it.
  let catalogSize = symptomImportResult.catalogSize;
  const symptomsOverLimit = new Set<string>();

  // The first record for a calendar date decides it; a later record repeating
  // that date is rejected (the web restore does the same). Tracking this in
  // the walker, not via storage reads, keeps the preview (which writes
  // nothing) and the apply (whose earlier writes are visible to later reads)
  // on the same decision.
  const seenDayLogDates = new Set<string>();
  const lastPeriodStart = apply ? (await storage.readProfileRecord()).lastPeriodStart : null;
  let rowWithdrawingStoredStart: DayLogRecord | null = null;
  for (const rawRecord of storedStart.dayLogs) {
    const record = rawRecord as Partial<DayLogRecord> | null;
    // Trimmed once, before the seen-set, the duplicate read and the write, so
    // a padded date addresses the same day as its canonical form.
    const date = typeof record?.date === "string" ? record.date.trim() : "";
    if (!isCalendarDate(date)) {
      // Unparseable / missing date: can't place it, so it's rejected.
      outcome.dayLogsRejected += 1;
      continue;
    }
    if (seenDayLogDates.has(date)) {
      outcome.dayLogsRejected += 1;
      continue;
    }
    seenDayLogDates.add(date);

    const unwrittenDay = unwrittenDays.get(date) ?? null;
    if (!unwrittenDay && (await storage.readStoredDayLogRecord(date))) {
      // Additive merge: never overwrite a day the user already has, a cleared
      // one included.
      outcome.dayLogsSkipped += 1;
      continue;
    }

    // Custom-symptom ids are re-minted on import (see importCustomSymptoms
    // above), so a day log's references to the file's ids must be remapped
    // to the new (or existing, on a label collision) local ids -- otherwise
    // every custom-symptom mark on this day silently vanishes the moment
    // filterKnownSymptomIDs runs against the real on-device records.
    const remappedSymptomIDs = remapImportedSymptomIDs(
      record?.symptomIDs,
      symptomIDMap,
      symptomImportResult.catalogIDs,
    );
    const sanitizedWithAllSymptoms = sanitizeDayLogRecord({
      ...createEmptyDayLogRecord(date),
      ...(record as DayLogRecord),
      date,
      ...(competingMarks.has(date) ? { cycleStart: false, isUncertain: false } : {}),
      ...(remappedSymptomIDs !== undefined
        ? { symptomIDs: remappedSymptomIDs }
        : {}),
    });
    let reservedForDay = 0;
    for (const symptomID of sanitizedWithAllSymptoms.symptomIDs) {
      if (!pendingSymptoms.has(symptomID)) {
        continue;
      }
      if (catalogSize + reservedForDay >= MAX_CUSTOM_SYMPTOMS) {
        pendingSymptoms.delete(symptomID);
        symptomsOverLimit.add(symptomID);
      } else {
        reservedForDay += 1;
      }
    }
    const sanitized = {
      ...sanitizedWithAllSymptoms,
      symptomIDs: sanitizedWithAllSymptoms.symptomIDs.filter(
        (symptomID) => !symptomsOverLimit.has(symptomID),
      ),
    };
    if (unwrittenDay && !fileDayTakesPlace(deviceProfile, unwrittenDay, sanitized)) {
      // Asked again of the day as it would be stored: a mark or a symptom that
      // is left out here may have been all it had to add.
      outcome.dayLogsSkipped += 1;
      continue;
    }
    if (
      competingMarks.has(date) ||
      envelope.unrecognizedDayDates?.has(date) ||
      hasUnrecognizedDayLogData(record as Partial<DayLogRecord>, isKnownSymptomID)
    ) {
      outcome.dayLogsUnrecognized += 1;
    }
    if (!hasDayLogData(sanitized)) {
      // Nothing meaningful to restore for this date after sanitizing.
      outcome.dayLogsSkipped += 1;
      continue;
    }

    for (const symptomID of sanitized.symptomIDs) {
      const pendingSymptom = pendingSymptoms.get(symptomID);
      if (!pendingSymptom) {
        continue;
      }
      pendingSymptoms.delete(symptomID);
      if (apply) {
        await storage.writeSymptomRecord(pendingSymptom);
      }
      catalogSize += 1;
      outcome.symptomsAdded += 1;
    }

    if (lastPeriodStart === date && savedRowWithdrawsStoredCycleStart(sanitized, null)) {
      rowWithdrawingStoredStart = sanitized;
    } else if (apply && !(await writeFileDay(storage, sanitized, unwrittenDay))) {
      outcome.dayLogsSkipped += 1;
      continue;
    }
    outcome.dayLogsAdded += 1;
  }
  outcome.symptomsOverLimit = symptomsOverLimit.size;
  if (
    rowWithdrawingStoredStart &&
    !(await writeFileDay(storage, rowWithdrawingStoredStart, null, true))
  ) {
    outcome.dayLogsAdded -= 1;
    outcome.dayLogsSkipped += 1;
  }

  const pregnancyResult = await importPregnancyRecords(
    storage,
    envelope.pregnancies,
    apply,
  );
  outcome.pregnanciesAdded = pregnancyResult.added;
  outcome.pregnanciesSkipped = pregnancyResult.skipped;

  const kickSessionResult = await importKickSessions(
    storage,
    envelope.kickSessions,
    apply,
  );
  outcome.kickSessionsAdded = kickSessionResult.added;
  outcome.kickSessionsSkipped = kickSessionResult.skipped;

  const contractionSessionResult = await importContractionSessions(
    storage,
    envelope.contractionSessions,
    apply,
  );
  outcome.contractionSessionsAdded = contractionSessionResult.added;
  outcome.contractionSessionsSkipped = contractionSessionResult.skipped;

  const postpartumResult = await importPostpartumRecords(
    storage,
    envelope.postpartumRecords,
    apply,
  );
  outcome.postpartumRecordsAdded = postpartumResult.added;
  outcome.postpartumRecordsSkipped = postpartumResult.skipped;

  const screeningResult = await importScreeningResponses(
    storage,
    envelope.screeningResponses,
    apply,
  );
  outcome.screeningResponsesAdded = screeningResult.added;
  outcome.screeningResponsesSkipped = screeningResult.skipped;
  outcome.screeningResponsesUnreadable = screeningResult.leftOut;
  outcome.recordsLeftOut =
    pregnancyResult.leftOut +
    kickSessionResult.leftOut +
    contractionSessionResult.leftOut +
    postpartumResult.leftOut;

  if (apply && !profileResult.restored) {
    outcome.settingsTaken = await takeBackupSettings(storage, envelope.profile, options);
  }

  return outcome;
}

// Additive merge for pregnancy records, honoring the one-active-pregnancy
// invariant WITHOUT ever calling storage.writePregnancyRecord for a record
// that would trip it (the storage layer itself throws on that write — see
// pregnancy-mode-service.ts's startPregnancy/endPregnancy — but relying on a
// thrown exception here would abort the whole import instead of skipping
// just that one item, which the task explicitly rules out: "never throw past
// the item"). Records are sanitized once, then processed ended-before-active
// so the resolution is deterministic regardless of the incoming array order:
// ended records can never conflict with the invariant, so they always apply
// first; only then are incoming active records tested against whichever
// record is active at that point (the pre-existing device record, or one
// just added earlier in this same import).
async function importPregnancyRecords(
  storage: LocalAppStorage,
  rawRecords: readonly unknown[] | undefined,
  apply: boolean,
): Promise<{ added: number; skipped: number; leftOut: number }> {
  if (!rawRecords || rawRecords.length === 0) {
    return { added: 0, skipped: 0, leftOut: 0 };
  }

  let skipped = 0;
  let leftOut = 0;
  const sanitized: PregnancyRecord[] = [];
  for (const raw of rawRecords) {
    const record = sanitizePregnancyRecord(raw);
    if (!record) {
      skipped += 1;
      leftOut += 1;
      continue;
    }
    sanitized.push(record);
  }

  // Array.prototype.sort is stable (ES2019+), so within each status group
  // the original relative order is preserved.
  sanitized.sort(
    (left, right) => pregnancyStatusOrder(left.status) - pregnancyStatusOrder(right.status),
  );

  const existing = await storage.listPregnancyRecords();
  const seen = new Set(existing.map(contentFingerprint));
  // Start dates of ON-DEVICE records only. startedAt is the day tracking
  // started, so an ended record and a restart on the same day legitimately
  // share it within one file; deduping siblings by it would drop the active one.
  const deviceStarts = new Set(existing.map((record) => record.startedAt));
  let hasActive = existing.some((record) => record.status === "active");

  let added = 0;
  for (const sanitizedRecord of sanitized) {
    const fingerprint = contentFingerprint(sanitizedRecord);
    if (seen.has(fingerprint) || deviceStarts.has(sanitizedRecord.startedAt)) {
      // Additive merge: never duplicate a record already on this device (also
      // catches a record repeated verbatim within the same import file). The
      // start date identifies a device record across edits made after the
      // backup, so an ended record never comes back as a second, active copy.
      skipped += 1;
      continue;
    }

    if (sanitizedRecord.status === "active" && hasActive) {
      // One-active-pregnancy invariant: skip rather than overwrite, end, or
      // let the storage layer's own guard throw past this item.
      skipped += 1;
      leftOut += 1;
      continue;
    }

    if (apply) {
      await storage.writePregnancyRecord({
        ...sanitizedRecord,
        id: mintImportedRecordID("pregnancy"),
      });
    }
    seen.add(fingerprint);
    if (sanitizedRecord.status === "active") {
      hasActive = true;
    }
    added += 1;
  }

  return { added, skipped, leftOut };
}

function pregnancyStatusOrder(status: PregnancyStatus): number {
  return status === "ended" ? 0 : 1;
}

// Additive merge for kick-count sessions: sanitize (invalid → skipped), then
// skip a session whose content already exists on-device (also catches one
// repeated within the same import file). No active-invariant concern here,
// unlike importPregnancyRecords above. storage.listKickSessions() is called
// with no from/to arguments, which every adapter treats as "unranged" (see
// isDayInRange), so the duplicate check covers the device's full history, not
// just the selected export's date window.
async function importKickSessions(
  storage: LocalAppStorage,
  rawSessions: readonly unknown[] | undefined,
  apply: boolean,
): Promise<{ added: number; skipped: number; leftOut: number }> {
  if (!rawSessions || rawSessions.length === 0) {
    return { added: 0, skipped: 0, leftOut: 0 };
  }

  const existing = await storage.listKickSessions();
  const seen = new Set(existing.map(contentFingerprint));

  let added = 0;
  let skipped = 0;
  let leftOut = 0;
  for (const raw of rawSessions) {
    const session = sanitizeKickCountSession(raw);
    if (!session) {
      skipped += 1;
      leftOut += 1;
      continue;
    }
    const fingerprint = contentFingerprint(session);
    if (seen.has(fingerprint)) {
      skipped += 1;
      continue;
    }

    if (apply) {
      await storage.writeKickSession({ ...session, id: mintImportedRecordID("kick") });
    }
    seen.add(fingerprint);
    added += 1;
  }

  return { added, skipped, leftOut };
}

// Additive merge for contraction sessions — identical shape to
// importKickSessions above (id-keyed, no active-invariant concern), kept as
// its own function rather than a generic helper so each stays a plain,
// directly-readable walk over its own storage methods.
async function importContractionSessions(
  storage: LocalAppStorage,
  rawSessions: readonly unknown[] | undefined,
  apply: boolean,
): Promise<{ added: number; skipped: number; leftOut: number }> {
  if (!rawSessions || rawSessions.length === 0) {
    return { added: 0, skipped: 0, leftOut: 0 };
  }

  const existing = await storage.listContractionSessions();
  const seen = new Set(existing.map(contentFingerprint));
  const seenStarts = new Set(existing.map((session) => session.startedAt));

  let added = 0;
  let skipped = 0;
  let leftOut = 0;
  for (const raw of rawSessions) {
    const session = sanitizeContractionSession(raw);
    if (!session) {
      skipped += 1;
      leftOut += 1;
      continue;
    }
    const fingerprint = contentFingerprint(session);
    if (seen.has(fingerprint) || seenStarts.has(session.startedAt)) {
      skipped += 1;
      continue;
    }
    // An empty session only ends the one before it on the phone that wrote it.
    if (session.contractions.length === 0) {
      skipped += 1;
      continue;
    }

    if (apply) {
      await storage.writeContractionSession({
        ...session,
        id: mintImportedRecordID("contraction"),
      });
    }
    seen.add(fingerprint);
    seenStarts.add(session.startedAt);
    added += 1;
  }

  return { added, skipped, leftOut };
}

// Additive merge for postpartum records — mirrors importPregnancyRecords
// (startedAt dedupes against on-device records only, see below), because
// postpartum carries the same one-active invariant (see
// postpartum.ts hasActivePostpartum / the storage writePostpartumRecord guard):
// sanitize once, process ended-before-active so resolution is deterministic
// regardless of incoming array order (ended records can never conflict, so they
// always apply first; only then are incoming active records tested against
// whichever record is active at that point — the pre-existing device record or
// one just added earlier in this same import). A record whose content already
// exists is skipped; a second concurrent active record is skipped rather than
// overwriting, ending, or letting the storage guard throw past the item.
async function importPostpartumRecords(
  storage: LocalAppStorage,
  rawRecords: readonly unknown[] | undefined,
  apply: boolean,
): Promise<{ added: number; skipped: number; leftOut: number }> {
  if (!rawRecords || rawRecords.length === 0) {
    return { added: 0, skipped: 0, leftOut: 0 };
  }

  let skipped = 0;
  let leftOut = 0;
  const sanitized: PostpartumRecord[] = [];
  for (const raw of rawRecords) {
    const record = sanitizePostpartumRecord(raw);
    if (!record) {
      skipped += 1;
      leftOut += 1;
      continue;
    }
    sanitized.push(record);
  }

  // Array.prototype.sort is stable (ES2019+), so within each status group
  // the original relative order is preserved.
  sanitized.sort(
    (left, right) =>
      postpartumStatusOrder(left.status) - postpartumStatusOrder(right.status),
  );

  const existing = await storage.listPostpartumRecords();
  const seen = new Set(existing.map(contentFingerprint));
  // Start dates of ON-DEVICE records only. startedAt is the birth date, so an
  // ended record and a later restart for the same birth legitimately share it
  // within one file; deduping siblings by it would drop the active one.
  const deviceStarts = new Set(existing.map((record) => record.startedAt));
  let hasActive = existing.some((record) => record.status === "active");

  let added = 0;
  for (const sanitizedRecord of sanitized) {
    const fingerprint = contentFingerprint(sanitizedRecord);
    if (seen.has(fingerprint) || deviceStarts.has(sanitizedRecord.startedAt)) {
      // Additive merge: never duplicate a record already on this device (also
      // catches a record repeated verbatim within the same import file). The
      // start date identifies a device record across edits made after the
      // backup, so an ended record never comes back as a second, active copy.
      skipped += 1;
      continue;
    }

    if (sanitizedRecord.status === "active" && hasActive) {
      // One-active-postpartum invariant: skip rather than overwrite, end, or
      // let the storage layer's own guard throw past this item.
      skipped += 1;
      leftOut += 1;
      continue;
    }

    if (apply) {
      await storage.writePostpartumRecord({
        ...sanitizedRecord,
        id: mintImportedRecordID("postpartum"),
      });
    }
    seen.add(fingerprint);
    if (sanitizedRecord.status === "active") {
      hasActive = true;
    }
    added += 1;
  }

  return { added, skipped, leftOut };
}

function postpartumStatusOrder(status: PostpartumStatus): number {
  return status === "ended" ? 0 : 1;
}

// Additive merge for screening responses: sanitize (invalid → skipped), then
// skip a response whose content already exists on-device (also catches one
// repeated within the same file). No active-invariant concern — a screening history is
// append-only. sanitizeScreeningResponse RECOMPUTES score/selfHarmFlag from the
// validated answer vector, so an imported response can never carry a stored
// score that disagrees with its answers (a falsely-reassuring number is exactly
// what this most-sensitive class must never surface). Kept as its own function,
// mirroring importKickSessions, rather than a generic helper.
async function importScreeningResponses(
  storage: LocalAppStorage,
  rawResponses: readonly unknown[] | undefined,
  apply: boolean,
): Promise<{ added: number; skipped: number; leftOut: number }> {
  if (!rawResponses || rawResponses.length === 0) {
    return { added: 0, skipped: 0, leftOut: 0 };
  }

  const existing = await storage.listScreeningResponses();
  const seen = new Set(existing.map(contentFingerprint));

  let added = 0;
  let skipped = 0;
  let leftOut = 0;
  for (const raw of rawResponses) {
    const response = sanitizeScreeningResponse(raw);
    if (!response) {
      skipped += 1;
      leftOut += 1;
      continue;
    }
    const fingerprint = contentFingerprint(response);
    if (seen.has(fingerprint)) {
      skipped += 1;
      continue;
    }

    if (apply) {
      await storage.writeScreeningResponse({
        ...response,
        id: mintImportedRecordID("screening"),
      });
    }
    seen.add(fingerprint);
    added += 1;
  }

  return { added, skipped, leftOut };
}

// Restore the envelope's profile only while the device is still pristine: the
// on-device profile is field-for-field equal to createDefaultProfileRecord()
// AND no day log is stored. An onboarding-completed flag cannot serve here
// because onboarding always records a cycle-start date before the settings
// screen is reachable, so the flag is uniformly true at import time. Strict
// equality fails safe — any doubt reads as "user data present, keep it".
// Day logs are the only other data counted: the profile holds the cycle
// configuration that history is read against, whereas custom symptoms are
// vocabulary and pregnancy, session and screening records carry their own
// dates and ids and never read the restored cycle fields.
// Adds a day only while the device still has none on that date, or still has
// `unwrittenDay`, the one the app wrote, as it was read. Checked and written in one
// storage step: a day saved while the import runs is never overwritten.
// Resolves to whether the day was added. A row that withdraws the stored start
// comes after every other imported day, so the repoint reads them all; the row and
// the repointed start land as one unit, as an editor save does.
async function writeFileDay(
  storage: LocalAppStorage,
  row: DayLogRecord,
  unwrittenDay: DayLogRecord | null,
  withdrawsStoredStart = false,
): Promise<boolean> {
  const outcome = { added: false };
  await storage.updateDayLogs(async (stored) => {
    const onDate = (await stored.listDayLogRecordsInRange(row.date, row.date)).find(
      (record) => record.date === row.date,
    );
    outcome.added =
      onDate === undefined ||
      (unwrittenDay !== null &&
        stableStringify(onDate) === stableStringify(unwrittenDay) &&
        // The stored start may have moved onto this very day meanwhile.
        fileDayTakesPlace(await stored.readProfileRecord(), onDate, row));
    if (!outcome.added) {
      return null;
    }
    const change: DayLogChangeSet = { writes: [row], deletes: [], profile: null };
    if (!withdrawsStoredStart) {
      return change;
    }
    const profile = await stored.readProfileRecord();
    if (profile.lastPeriodStart !== row.date) {
      return change;
    }
    const todayValue = formatLocalDate(new Date());
    const records = await stored.listDayLogRecordsInRange(MIN_DAY_LOG_DATE, todayValue);
    return {
      ...change,
      profile: {
        ...profile,
        lastPeriodStart: repointStoredCycleStart(profile, [...records, row], todayValue),
      },
    };
  });
  return outcome.added;
}

// What the days on the device mean for the file's, read before any day is written,
// so preview and apply decide the same: the stored days whose place the file's
// take, and the dates whose cycle-start mark the file's days lose.
async function readDeviceDays(
  storage: LocalAppStorage,
  dayLogs: readonly DayLogRecord[],
  profileRestored: boolean,
): Promise<{
  competingMarks: ReadonlySet<string>;
  deviceProfile: ProfileRecord;
  unwrittenDays: ReadonlyMap<string, DayLogRecord>;
}> {
  const deviceProfile = await storage.readProfileRecord();
  const unwrittenDays = new Map<string, DayLogRecord>();
  if (profileRestored) {
    // Only a device without a recorded day takes the profile of the file.
    return { competingMarks: new Set(), deviceProfile, unwrittenDays };
  }

  const stored = await storage.listDayLogRecordsInRange(MIN_DAY_LOG_DATE, MAX_DAY_LOG_DATE);
  const storedDates = new Set(stored.map((record) => record.date));
  const unwritten = new Map(
    collectUnwrittenDays(deviceProfile, stored).map((record) => [record.date, record]),
  );
  const fileDays = new Map<string, DayLogRecord>();
  for (const record of sanitizeFileDays(dayLogs)) {
    if (!fileDays.has(record.date)) {
      fileDays.set(record.date, record);
    }
  }
  const added: DayLogRecord[] = [];
  for (const record of fileDays.values()) {
    const row = unwritten.get(record.date);
    if (row && fileDayTakesPlace(deviceProfile, row, record)) {
      unwrittenDays.set(record.date, row);
      added.push(record);
    } else if (!storedDates.has(record.date)) {
      added.push(record);
    }
  }
  const kept = stored.filter((record) => !unwrittenDays.has(record.date));
  return {
    competingMarks: collectMarksInTakenPeriods(deviceProfile, kept, added),
    deviceProfile,
    unwrittenDays,
  };
}

function sanitizeFileDays(dayLogs: readonly DayLogRecord[]): DayLogRecord[] {
  return (dayLogs as readonly (Partial<DayLogRecord> | null)[]).flatMap((record) => {
    const date = typeof record?.date === "string" ? record.date.trim() : "";
    return isCalendarDate(date)
      ? [sanitizeDayLogRecord({ ...createEmptyDayLogRecord(date), ...record, date })]
      : [];
  });
}

// A configured device keeps its own profile, so a start that the file holds
// only in its settings (given at setup, on no recorded period day) would be
// lost with its cycle. It goes onto its own day, as the start of a web file
// does, unless this device already has a start in that period or its own row on
// that day; then it is left out. Read before any day is written, so preview and
// apply decide the same.
async function resolveBackupStoredStart(
  storage: LocalAppStorage,
  fileProfile: unknown,
  dayLogs: DayLogRecord[],
): Promise<{ dayLogs: DayLogRecord[]; leftOut: boolean }> {
  const kept = { dayLogs, leftOut: false };
  const start = sanitizeImportedProfileRecord(fileProfile)?.lastPeriodStart ?? null;
  const now = new Date();
  const todayValue = formatLocalDate(now);
  if (start === null || start > todayValue) {
    return kept;
  }
  const fileRecords = sanitizeFileDays(dayLogs);
  // Nothing is lost when the days open that cycle themselves, or when an earlier
  // mark in the same period stands before the stored start in the file too.
  const opensCycleInFile = (lastPeriodStart: string | null) =>
    collectCycleStartDates(
      { ...createDefaultProfileRecord(), lastPeriodStart },
      fileRecords,
      todayValue,
    ).includes(start);
  if (opensCycleInFile(null) || !opensCycleInFile(start)) {
    return kept;
  }

  const profile = await storage.readProfileRecord();
  const records = await storage.listDayLogRecordsInRange(MIN_DAY_LOG_DATE, todayValue);
  if (collectCycleStartDates(profile, records, todayValue).includes(start)) {
    return kept;
  }
  if (
    isInPeriodOfAnotherStart(profile, records, start, todayValue) ||
    (await storage.readStoredDayLogRecord(start))
  ) {
    return { dayLogs, leftOut: true };
  }
  const placed = withStoredStart(dayLogs, start, now);
  return { dayLogs: placed, leftOut: placed === dayLogs };
}

async function restorePristineProfile(
  storage: LocalAppStorage,
  candidate: unknown,
  apply: boolean,
  restoreReminders: boolean,
): Promise<{
  restored: boolean;
  reminderSettingsAvailable: boolean;
  deviceHasSettings: boolean;
  settingsOnOffer: boolean;
  crisisContact: string;
}> {
  const notRestored = {
    restored: false,
    reminderSettingsAvailable: false,
    deviceHasSettings: false,
    settingsOnOffer: false,
    crisisContact: "",
  };
  const sanitized = sanitizeImportedProfileRecord(candidate);
  if (sanitized === null) {
    return notRestored;
  }

  const defaults = createDefaultProfileRecord();
  const withReminders = applyImportedDeviceSettingRules(sanitized, defaults, true);
  if (profileFieldsEqual(withReminders, defaults)) {
    // The backup carries no non-default settings; writing it would change
    // nothing, so don't report a restore that didn't happen.
    return notRestored;
  }

  // A default profile under existing day logs is not an empty device: the
  // restored cycle start and lengths would reinterpret that history. The
  // check precedes any write of the walk, so preview and apply read the same
  // answer.
  const current = await storage.readProfileRecord();
  if (
    !profileFieldsEqual(current, defaults) ||
    (await storage.readDayLogSummary()).totalEntries > 0
  ) {
    const settings = fillDefaultSettings(current, sanitized, { takeSettings: true });
    const reminders = fillDefaultSettings(current, sanitized, { restoreReminders: true });
    return {
      restored: false,
      reminderSettingsAvailable: !profileFieldsEqual(reminders, current),
      deviceHasSettings: true,
      settingsOnOffer: !profileFieldsEqual(settings, current),
      crisisContact: describeAddedCrisisContact(settings, current),
    };
  }

  const withoutReminders = applyImportedDeviceSettingRules(sanitized, defaults, false);
  const reminderSettingsAvailable = !profileFieldsEqual(withReminders, withoutReminders);
  const imported = restoreReminders ? withReminders : withoutReminders;
  if (profileFieldsEqual(imported, defaults)) {
    return { ...notRestored, reminderSettingsAvailable };
  }

  if (apply) {
    // A backup never carries app lock (sanitizeImportedProfileRecord picks
    // fields by name); the device keeps its own.
    await storage.writeProfileRecord(
      current.appLockEnabled === true ? { ...imported, appLockEnabled: true } : imported,
    );
  }
  return {
    ...notRestored,
    restored: true,
    reminderSettingsAvailable,
    crisisContact: describeAddedCrisisContact(imported, current),
  };
}

const REMINDER_SETTINGS: readonly (keyof ProfileRecord)[] = [
  "dailyLogReminderEnabled",
  "upcomingPeriodReminderEnabled",
  "fertileWindowReminderEnabled",
  "kickCountReminderEnabled",
  "reminderTime",
  "reminderLeadDays",
  "cycleDayReminders",
];

// Settings that mean something only together: taken as one, or not at all.
const JOINT_SETTINGS: readonly (readonly (keyof ProfileRecord)[])[] = [
  ["cycleLength", "periodLength"],
  ["irregularCycle", "unpredictableCycle"],
  ["showCycleRing", "showCycleRibbon"],
  ["crisisContactName", "crisisContactPhone"],
];

// Never taken by a device that has settings of its own: the cycle start is a
// record and goes onto its day (resolveBackupStoredStart), the protection is on
// by default and an import never turns it off, and closed notices are no choice.
const SETTINGS_NOT_TAKEN: readonly (keyof ProfileRecord)[] = [
  "lastPeriodStart",
  "screenCaptureProtectionEnabled",
  "dismissedCalendarPredictionNoticeKey",
  "dismissedOnboardingHelperNoticeKey",
];

// Fills the settings a device still has at their defaults from the file. A value
// that differs from its default was set here and stays.
function fillDefaultSettings(
  current: ProfileRecord,
  imported: ProfileRecord,
  options: ImportApplyOptions,
): ProfileRecord {
  const defaults = createDefaultProfileRecord();
  const grouped = new Set([...REMINDER_SETTINGS, ...JOINT_SETTINGS.flat(), ...SETTINGS_NOT_TAKEN]);
  const singles = (Object.keys(defaults) as (keyof ProfileRecord)[])
    .filter((field) => !grouped.has(field))
    .map((field) => [field]);
  const groups = [
    ...(options.takeSettings === true ? [...JOINT_SETTINGS, ...singles] : []),
    ...(options.restoreReminders === true ? [REMINDER_SETTINGS] : []),
  ];

  let filled = current;
  for (const group of groups) {
    const pick = (from: ProfileRecord) =>
      Object.fromEntries(group.map((field) => [field, from[field]]));
    if (profileFieldsEqual({ ...defaults, ...pick(current) }, defaults)) {
      filled = { ...filled, ...pick(imported) };
    }
  }
  return filled;
}

// Runs after every record: their restore reads the profile, and the preview
// counted them with the settings this device has.
async function takeBackupSettings(
  storage: LocalAppStorage,
  candidate: unknown,
  options: ImportApplyOptions,
): Promise<boolean> {
  const imported = sanitizeImportedProfileRecord(candidate);
  if (
    imported === null ||
    (options.takeSettings !== true && options.restoreReminders !== true)
  ) {
    return false;
  }

  let taken = false;
  await storage.updateDayLogs(async (stored) => {
    const current = await stored.readProfileRecord();
    const profile = fillDefaultSettings(current, imported, options);
    taken = !profileFieldsEqual(profile, current);
    return taken ? { writes: [], deletes: [], profile } : null;
  });
  return taken;
}

function describeAddedCrisisContact(next: ProfileRecord, current: ProfileRecord): string {
  const describe = ({ crisisContactName, crisisContactPhone }: ProfileRecord) =>
    [crisisContactName, crisisContactPhone].filter(Boolean).join(", ");
  return describe(next) === describe(current) ? "" : describe(next);
}

// Device settings a backup must not change silently: screen-capture
// protection can only be turned on by an import, never off, and the reminder
// switches and rules are restored only on the preview's explicit opt-in. The
// restore runs on a pristine device only, so the defaults stand in for its
// current values.
function applyImportedDeviceSettingRules(
  imported: ProfileRecord,
  defaults: ProfileRecord,
  restoreReminders: boolean,
): ProfileRecord {
  const screenCaptureProtectionEnabled =
    imported.screenCaptureProtectionEnabled === true ||
    defaults.screenCaptureProtectionEnabled === true;
  if (restoreReminders) {
    return { ...imported, screenCaptureProtectionEnabled };
  }
  return {
    ...imported,
    screenCaptureProtectionEnabled,
    dailyLogReminderEnabled: defaults.dailyLogReminderEnabled === true,
    upcomingPeriodReminderEnabled: defaults.upcomingPeriodReminderEnabled === true,
    fertileWindowReminderEnabled: defaults.fertileWindowReminderEnabled === true,
    kickCountReminderEnabled: defaults.kickCountReminderEnabled === true,
    cycleDayReminders: [],
  };
}

function profileFieldsEqual(left: ProfileRecord, right: ProfileRecord): boolean {
  // createDefaultProfileRecord() materializes every field, including the
  // optional ones, so its keys enumerate the full profile shape.
  const fields = Object.keys(
    createDefaultProfileRecord(),
  ) as (keyof ProfileRecord)[];
  return fields.every((field) => {
    // The rule list is a fresh array on every read, so it is compared by
    // content; every other field is a primitive.
    if (field === "cycleDayReminders") {
      return areCycleDayRemindersEqual(
        normalizeCycleDayReminders(left.cycleDayReminders),
        normalizeCycleDayReminders(right.cycleDayReminders),
      );
    }
    return Object.is(left[field], right[field]);
  });
}

// The rules an imported profile holds, made safe for this device: a file cannot
// opt a label onto its lock screen, so showLabel is re-chosen in Settings.
function sanitizeImportedProfileRecord(candidate: unknown): ProfileRecord | null {
  const sanitized = sanitizeUntrustedProfileRecord(candidate);
  return sanitized
    ? {
        ...sanitized,
        cycleDayReminders: normalizeCycleDayReminders(sanitized.cycleDayReminders).map(
          (rule) => ({ ...rule, showLabel: false }),
        ),
      }
    : null;
}

async function importCustomSymptoms(
  storage: LocalAppStorage,
  symptoms: readonly SymptomRecord[] | undefined,
  apply: boolean,
): Promise<{
  pending: Map<string, SymptomRecord>;
  idMap: Map<string, string>;
  catalogIDs: Set<string>;
  catalogSize: number;
}> {
  // Valid new custom symptoms keyed by their freshly minted id, not yet
  // written; see the walker for when one is committed.
  const pending = new Map<string, SymptomRecord>();
  // Maps each portable symptom's id AS WRITTEN IN THE FILE to the id it
  // resolves to on this device: the freshly minted id for a new record, or
  // the EXISTING local record's id when the label already exists (see
  // below). Built-in ids never need an entry -- they are stable constants
  // shared by every install, so a day log referencing one already resolves.
  const idMap = new Map<string, string>();
  let existing = await storage.listSymptomRecords();
  const catalogSize = countCustomSymptoms(existing);
  const catalogIDs = new Set(existing.map((record) => record.id));

  for (const rawSymptom of symptoms ?? []) {
    const record = rawSymptom as Partial<SymptomRecord> | null;
    // Only user-created symptoms are portable; the built-in catalog is seeded
    // locally and must not be duplicated.
    if (record?.isDefault === true) {
      continue;
    }
    const label = typeof record?.label === "string" ? record.label : "";
    const originalID = typeof record?.id === "string" ? record.id.trim() : "";

    // createCustomSymptomRecord validates label/icon/color and rejects
    // duplicates against `existing`, so an invalid or already-present symptom
    // is simply skipped (additive). Feed it the running list so within-batch
    // duplicates are caught too.
    const result = createCustomSymptomRecord(existing, {
      label,
      icon: typeof record?.icon === "string" ? record.icon : "",
      color: typeof record?.color === "string" ? record.color : "",
    });
    if (!result.ok) {
      // A label collision means this symptom already lives on-device under a
      // different id: a day log elsewhere in the same backup that references
      // the file's id must resolve to that EXISTING record, not a dropped one.
      if (result.errorCode === "duplicate_label" && originalID) {
        const existingMatch = existing.find(
          (candidate) =>
            normalizeSymptomLabelKey(candidate.label) ===
            normalizeSymptomLabelKey(label),
        );
        if (existingMatch) {
          idMap.set(originalID, existingMatch.id);
        }
      }
      continue;
    }

    if (originalID) {
      idMap.set(originalID, result.record.id);
    }

    // Held back, not written: the walker commits a symptom only once a day
    // that references it is actually written.
    const imported = { ...result.record, isArchived: record?.isArchived === true };
    pending.set(imported.id, imported);
    existing = [...existing, imported];
  }

  return { pending, idMap, catalogIDs, catalogSize };
}

// Applies the old-id -> new-id map built by importCustomSymptoms to one day
// log's imported symptomIDs. Returns undefined ("no override") for anything
// that isn't an array, so a missing/malformed field falls through to its
// existing pass-through behavior unchanged. An id that names nothing here (a
// symptom that failed to import, or a newer app's built-in one) is kept for
// filterKnownSymptomIDs to hide at read time, but only within the app's own
// limits: whatever the file says there would otherwise be stored in the day.
function remapImportedSymptomIDs(
  rawValue: DayLogRecord["symptomIDs"] | undefined,
  idMap: ReadonlyMap<string, string>,
  catalogIDs: ReadonlySet<string>,
): DayLogRecord["symptomIDs"] | undefined {
  if (!Array.isArray(rawValue)) {
    return undefined;
  }

  // The file is untrusted: a non-string element (number, null, object) is
  // dropped on its own, the day's other ids and fields still import.
  const unknownIDs = new Set<string>();
  return rawValue.flatMap((value: unknown) => {
    if (typeof value !== "string") {
      return [];
    }
    const fileID = value.trim();
    const id = idMap.get(fileID) ?? fileID;
    if (id !== fileID || catalogIDs.has(id)) {
      return [id];
    }
    if (id.length > MAX_SYMPTOM_ID_LENGTH || unknownIDs.size >= MAX_CUSTOM_SYMPTOMS) {
      return [];
    }
    unknownIDs.add(id);
    return [id];
  });
}

type ImportedRecordKind =
  | "pregnancy"
  | "kick"
  | "contraction"
  | "postpartum"
  | "screening";

function mintImportedRecordID(kind: ImportedRecordKind): string {
  return `${kind}_${createRandomUUIDv4()}`;
}

function createRandomUUIDv4(): string {
  const bytes = getRandomBytes(16);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  view.setUint8(6, (view.getUint8(6) & 0x0f) | 0x40);
  view.setUint8(8, (view.getUint8(8) & 0x3f) | 0x80);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// Identity of an imported record for the additive merge: every field except
// the id, which is re-minted on write and so cannot recognize a repeat import.
function contentFingerprint(record: { id: string }): string {
  const fields: Record<string, unknown> = { ...record };
  delete fields.id;
  return stableStringify(fields);
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      // Object keys are unique, so two entries never compare equal.
      .sort(([left], [right]) => (left < right ? -1 : 1));
    return `{${entries
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`)
      .join(",")}}`;
  }
  // JSON.stringify yields undefined for undefined; String keeps that a stable
  // token in the fingerprint.
  return String(JSON.stringify(value));
}
