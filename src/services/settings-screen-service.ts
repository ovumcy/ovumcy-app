import type { ExportArtifactKind, ExportRangeValues } from "../models/export";
import type {
  CycleSettingsValues,
  InterfaceSettingsValues,
  ProfileRecord,
  ReminderSettingsValues,
  TrackingSettingsValues,
} from "../models/profile";
import { countCustomSymptoms, MAX_CUSTOM_SYMPTOMS, type SymptomID } from "../models/symptom";
import type { DayLogChangeSet, LocalAppStorage } from "../storage/local/storage-contract";
import {
  type ExportArtifact,
  type ExportBuildOptions,
  type ExportServiceDependencies,
  buildLocalExportArtifact,
  loadLocalExportState,
  reloadLocalExportState,
} from "./export-service";
import {
  changedFields,
  createLoadedSettingsState,
  type LoadedSettingsState,
  mergeReloadedSettingsState,
} from "./settings-view-service";
import {
  getSettingsCycleStartDateBounds,
  isCompatibleCycleAndPeriod,
  isValidReminderTime,
  parseLocalDate,
  sanitizeCycleSettingsValues,
  sanitizeInterfaceSettingsValues,
  sanitizeReminderSettingsValues,
  sanitizeTrackingSettingsValues,
} from "./profile-settings-policy";
import { resolvePDFExportAccessState } from "./pdf-export-access-policy";
import {
  archiveCustomSymptomRecord,
  createCustomSymptomRecord,
  restoreCustomSymptomRecord,
  updateCustomSymptomRecord,
  type SymptomDraftValues,
  type SymptomValidationErrorCode,
} from "./symptom-policy";
import { resetDismissedCalendarPredictionNotice } from "./calendar-notice-service";
import { isSpottingRecord } from "./cycle-history-service";
import { isPeriodStartMove, planPeriodStartMove } from "./period-start-move-service";

const MIN_DAY_LOG_DATE = "0001-01-01";
const MAX_DAY_LOG_DATE = "9999-12-31";

type SaveSettingsErrorCode =
  | "invalid_cycle_settings"
  | "invalid_last_period_start"
  | "spotting_last_period_start"
  | "invalid_reminder_time"
  | "generic";
type SaveSymptomErrorCode = SymptomValidationErrorCode | "generic";
type ExportSettingsErrorCode =
  | "invalid_from_date"
  | "invalid_to_date"
  | "invalid_range"
  | "pdf_locked"
  | "generic";

type SaveStateResult<ErrorCode extends string> =
  | {
      ok: true;
      state: LoadedSettingsState;
    }
  | {
      ok: false;
      errorCode: ErrorCode;
    };

type RefreshExportStateResult =
  | {
      ok: true;
      state: LoadedSettingsState;
    }
  | {
      ok: false;
      errorCode: ExportSettingsErrorCode;
      state: LoadedSettingsState;
    };

// A spotting row stays spotting under a typed start and opens no cycle.
function typedStartIsSpotting(change: DayLogChangeSet, typedStart: string): boolean {
  return change.writes.some(
    (record) => record.date === typedStart && isSpottingRecord(record),
  );
}

// Every section saves only the fields changed since the screen loaded, onto the
// profile stored now: a theme switched or a start marked elsewhere stays.
export async function saveCycleSettings(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  cycleValues: CycleSettingsValues,
  now: Date,
): Promise<SaveStateResult<SaveSettingsErrorCode>> {
  // An untouched start is not judged: it may have left the accepted window since
  // it was stored, and that must not hold back the other settings.
  if (
    cycleValues.lastPeriodStart !== currentState.profile.lastPeriodStart &&
    !isValidCycleStartDate(cycleValues.lastPeriodStart, now)
  ) {
    return {
      ok: false,
      errorCode: "invalid_last_period_start",
    };
  }
  if (!isCompatibleCycleAndPeriod(cycleValues.cycleLength, cycleValues.periodLength)) {
    return {
      ok: false,
      errorCode: "invalid_cycle_settings",
    };
  }

  const changes = changedFields(
    sanitizeCycleSettingsValues(cycleValues),
    currentState.profile,
  );
  const outcome: {
    errorCode: SaveSettingsErrorCode;
    profile: ProfileRecord | null;
  } = { errorCode: "generic", profile: null };
  try {
    await storage.updateDayLogs(async (stored) => {
      const storedProfile = await stored.readProfileRecord();
      const nextProfile = resetDismissedCalendarPredictionNotice(storedProfile, {
        ...storedProfile,
        ...changes,
      });
      outcome.profile = null;
      if (!isCompatibleCycleAndPeriod(nextProfile.cycleLength, nextProfile.periodLength)) {
        outcome.errorCode = "invalid_cycle_settings";
        return null;
      }
      if (!isPeriodStartMove(storedProfile, nextProfile)) {
        outcome.profile = nextProfile;
        return { writes: [], deletes: [], profile: nextProfile };
      }
      // The start moves together with its day logs, in one commit: a failed
      // commit leaves both the profile and the rows as they were.
      const records = await stored.listDayLogRecordsInRange(
        MIN_DAY_LOG_DATE,
        MAX_DAY_LOG_DATE,
      );
      const plan = planPeriodStartMove(
        storedProfile,
        nextProfile,
        records,
        now,
        currentState.profile.lastPeriodStart,
      );
      // Committing would release the old start for nothing.
      if (typedStartIsSpotting(plan, nextProfile.lastPeriodStart)) {
        outcome.errorCode = "spotting_last_period_start";
        return null;
      }
      outcome.profile = plan.profile;
      return plan;
    });
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }
  const savedProfile = outcome.profile;
  if (!savedProfile) {
    return { ok: false, errorCode: outcome.errorCode };
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      savedProfile,
      currentState.savedSyncPreferences,
      currentState.hasStoredSyncSecrets,
      currentState.hasSyncSession,
      currentState.symptomRecords,
      currentState.exportState,
      currentState.syncPreferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function saveReminderSettings(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  reminderValues: ReminderSettingsValues,
): Promise<SaveStateResult<SaveSettingsErrorCode>> {
  if (!isValidReminderTime(reminderValues.reminderTime)) {
    return {
      ok: false,
      errorCode: "invalid_reminder_time",
    };
  }

  const changes = changedFields(
    sanitizeReminderSettingsValues(reminderValues),
    currentState.profile,
  );

  let nextProfile: ProfileRecord;
  try {
    nextProfile = await storage.updateProfileRecord((stored) => ({ ...stored, ...changes }));
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      nextProfile,
      currentState.savedSyncPreferences,
      currentState.hasStoredSyncSecrets,
      currentState.hasSyncSession,
      currentState.symptomRecords,
      currentState.exportState,
      currentState.syncPreferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function saveTrackingSettings(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  trackingValues: TrackingSettingsValues,
): Promise<SaveStateResult<SaveSettingsErrorCode>> {
  const changes = changedFields(
    sanitizeTrackingSettingsValues(trackingValues),
    currentState.profile,
  );

  let nextProfile: ProfileRecord;
  try {
    nextProfile = await storage.updateProfileRecord((stored) => ({ ...stored, ...changes }));
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      nextProfile,
      currentState.savedSyncPreferences,
      currentState.hasStoredSyncSecrets,
      currentState.hasSyncSession,
      currentState.symptomRecords,
      currentState.exportState,
      currentState.syncPreferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function saveInterfaceSettings(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  interfaceValues: InterfaceSettingsValues,
): Promise<SaveStateResult<SaveSettingsErrorCode>> {
  const changes = changedFields(
    sanitizeInterfaceSettingsValues(interfaceValues),
    currentState.profile,
  );

  let nextProfile: ProfileRecord;
  try {
    nextProfile = await storage.updateProfileRecord((stored) => ({ ...stored, ...changes }));
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      nextProfile,
      currentState.savedSyncPreferences,
      currentState.hasStoredSyncSecrets,
      currentState.hasSyncSession,
      currentState.symptomRecords,
      currentState.exportState,
      currentState.syncPreferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function createSettingsSymptom(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  draft: SymptomDraftValues,
): Promise<SaveStateResult<SaveSymptomErrorCode>> {
  if (countCustomSymptoms(currentState.symptomRecords) >= MAX_CUSTOM_SYMPTOMS) {
    return { ok: false, errorCode: "catalog_full" };
  }
  const result = createCustomSymptomRecord(currentState.symptomRecords, draft);
  if (!result.ok) {
    return result;
  }

  try {
    await storage.writeSymptomRecord(result.record);
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      currentState.profile,
      currentState.savedSyncPreferences,
      currentState.hasStoredSyncSecrets,
      currentState.hasSyncSession,
      [...currentState.symptomRecords, result.record],
      currentState.exportState,
      currentState.syncPreferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function updateSettingsSymptom(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  symptomID: SymptomID,
  draft: SymptomDraftValues,
): Promise<SaveStateResult<SaveSymptomErrorCode>> {
  const result = updateCustomSymptomRecord(
    currentState.symptomRecords,
    symptomID,
    draft,
  );
  if (!result.ok) {
    return result;
  }

  try {
    await storage.writeSymptomRecord(result.record);
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      currentState.profile,
      currentState.savedSyncPreferences,
      currentState.hasStoredSyncSecrets,
      currentState.hasSyncSession,
      currentState.symptomRecords.map((record) =>
        record.id === symptomID ? result.record : record,
      ),
      currentState.exportState,
      currentState.syncPreferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function archiveSettingsSymptom(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  symptomID: SymptomID,
): Promise<SaveStateResult<SaveSymptomErrorCode>> {
  const result = archiveCustomSymptomRecord(currentState.symptomRecords, symptomID);
  if (!result.ok) {
    return result;
  }

  try {
    await storage.writeSymptomRecord(result.record);
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      currentState.profile,
      currentState.savedSyncPreferences,
      currentState.hasStoredSyncSecrets,
      currentState.hasSyncSession,
      currentState.symptomRecords.map((record) =>
        record.id === symptomID ? result.record : record,
      ),
      currentState.exportState,
      currentState.syncPreferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function restoreSettingsSymptom(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  symptomID: SymptomID,
): Promise<SaveStateResult<SaveSymptomErrorCode>> {
  const result = restoreCustomSymptomRecord(currentState.symptomRecords, symptomID);
  if (!result.ok) {
    return result;
  }

  try {
    await storage.writeSymptomRecord(result.record);
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      currentState.profile,
      currentState.savedSyncPreferences,
      currentState.hasStoredSyncSecrets,
      currentState.hasSyncSession,
      currentState.symptomRecords.map((record) =>
        record.id === symptomID ? result.record : record,
      ),
      currentState.exportState,
      currentState.syncPreferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function refreshSettingsExportState(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  exportValues: ExportRangeValues,
  now: Date,
): Promise<RefreshExportStateResult> {
  const result = await loadLocalExportState(storage, now, exportValues);
  const nextState = createLoadedSettingsState(
    currentState.profile,
    currentState.savedSyncPreferences,
    currentState.hasStoredSyncSecrets,
    currentState.hasSyncSession,
    currentState.symptomRecords,
    result.state,
    currentState.syncPreferences,
    currentState.syncCapabilities,
    currentState.managedPremiumAccess,
  );
  if (result.errorCode) {
    return {
      ok: false,
      errorCode: result.errorCode,
      state: nextState,
    };
  }

  return {
    ok: true,
    state: nextState,
  };
}

// Rebuild the loaded settings state after a JSON import: the import can add
// day logs (export summary/bounds), custom symptoms, and — on a pristine
// device — replace the profile, so all three are re-read from storage. Sync
// and billing facets cannot change through an offline import and are carried
// over untouched. Unless the profile itself was restored, the user's unsaved
// draft values are carried over too, so importing never silently discards an
// in-progress settings edit.
export async function refreshSettingsStateAfterImport(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  now: Date,
  profileRestored: boolean,
): Promise<LoadedSettingsState> {
  const [profile, symptomRecords, exportResult] = await Promise.all([
    storage.readProfileRecord(),
    storage.listSymptomRecords(),
    reloadLocalExportState(storage, now, currentState.exportState),
  ]);

  const nextState = createLoadedSettingsState(
    profile,
    currentState.savedSyncPreferences,
    currentState.hasStoredSyncSecrets,
    currentState.hasSyncSession,
    symptomRecords,
    exportResult.state,
    currentState.syncPreferences,
    currentState.syncCapabilities,
    currentState.managedPremiumAccess,
  );
  return profileRestored ? nextState : mergeReloadedSettingsState(currentState, nextState);
}

export async function prepareSettingsExportArtifact(
  storage: LocalAppStorage,
  currentState: LoadedSettingsState,
  format: ExportArtifactKind,
  now: Date,
  dependencies: ExportServiceDependencies = {},
  options: ExportBuildOptions = {},
): Promise<
  | {
      ok: true;
      state: LoadedSettingsState;
      artifact: ExportArtifact;
    }
  | {
      ok: false;
      errorCode: ExportSettingsErrorCode;
      state: LoadedSettingsState;
    }
> {
  if (format === "pdf") {
    const pdfAccess = resolvePDFExportAccessState({
      hasSyncSession: currentState.hasSyncSession,
      managedDoctorPDFAllowed: currentState.managedPremiumAccess.doctorPDF,
      syncMode: currentState.syncPreferences.mode,
    });
    if (!pdfAccess.enabled) {
      return {
        ok: false,
        errorCode: "pdf_locked",
        state: currentState,
      };
    }
  }

  const result = await buildLocalExportArtifact(
    storage,
    currentState.exportState,
    format,
    now,
    dependencies,
    options,
  );
  const nextState = createLoadedSettingsState(
    currentState.profile,
    currentState.savedSyncPreferences,
    currentState.hasStoredSyncSecrets,
    currentState.hasSyncSession,
    currentState.symptomRecords,
    result.state,
    currentState.syncPreferences,
    currentState.syncCapabilities,
    currentState.managedPremiumAccess,
  );

  if (!result.ok) {
    return {
      ok: false,
      errorCode: result.errorCode,
      state: nextState,
    };
  }

  return {
    ok: true,
    artifact: result.artifact,
    state: nextState,
  };
}

function isValidCycleStartDate(
  lastPeriodStart: CycleSettingsValues["lastPeriodStart"],
  now: Date,
): boolean {
  if (lastPeriodStart === null) {
    return true;
  }

  const parsed = parseLocalDate(lastPeriodStart);
  if (!parsed) {
    return false;
  }

  const bounds = getSettingsCycleStartDateBounds(now);
  return lastPeriodStart >= bounds.minDate && lastPeriodStart <= bounds.maxDate;
}
