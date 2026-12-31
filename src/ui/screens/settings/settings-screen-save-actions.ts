import { resolveEffectiveLanguage } from "../../../i18n/runtime";
import type { InterfaceSettingsValues } from "../../../models/profile";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import {
  saveReminderSettings,
  saveCycleSettings,
  saveInterfaceSettings,
  saveTrackingSettings,
} from "../../../services/settings-screen-service";
import {
  rebuildLocalReminderScheduleFromStorage,
  syncLocalReminderSchedule,
  type LocalReminderSyncResult,
} from "../../../services/local-reminder-sync-service";
import { syncManagedPartnerSharedProjections } from "../../../services/managed-partner-share-sync-service";
import type { LocalReminderScheduler } from "../../../services/local-reminder-scheduler-contract";
import {
  mergeSavedSettingsState,
  type LoadedSettingsState,
  type SettingsViewData,
} from "../../../services/settings-view-service";
import type { PartnerShareSecretStore } from "../../../security/partner-share-secret-store";
import type { SyncSecretStore } from "../../../security/sync-secret-store";

type SaveSettingsActionContext = {
  effectiveNow: Date;
  // Injected instant for the reminder rebuild; undefined reads the clock at
  // plan time, so a screen open past midnight never plans from a stale day.
  reminderNow?: Date | undefined;
  setCycleErrorMessage: (value: string) => void;
  setCycleStatusMessage: (value: string) => void;
  setInterfaceErrorMessage: (value: string) => void;
  setInterfaceStatusMessage: (value: string) => void;
  setIsSavingReminders: (value: boolean) => void;
  setIsSavingCycle: (value: boolean) => void;
  setIsSavingInterface: (value: boolean) => void;
  setIsSavingTracking: (value: boolean) => void;
  setReminderStatusMessage: (value: string) => void;
  setReminderStatusTone: (value: "success" | "error" | "info") => void;
  setState: (
    update: (current: LoadedSettingsState | null) => LoadedSettingsState | null,
  ) => void;
  setTrackingStatusMessage: (value: string) => void;
  setTrackingStatusTone: (value: "success" | "error") => void;
  reminderScheduler: LocalReminderScheduler;
  locale: string;
  partnerShareSecretStore: PartnerShareSecretStore;
  storage: LocalAppStorage;
  syncSecretStore: SyncSecretStore;
  syncProfilePreferences: (profile: InterfaceSettingsValues) => void;
  viewData: SettingsViewData;
};

type SavePendingSettingsActionOptions = {
  isCycleDirty: boolean;
  isReminderDirty: boolean;
  isInterfaceDirty: boolean;
  isTrackingDirty: boolean;
};

export async function runSavePendingSettingsAction(
  context: SaveSettingsActionContext,
  readyState: LoadedSettingsState,
  options: SavePendingSettingsActionOptions,
) {
  const {
    effectiveNow,
    locale,
    reminderNow,
    reminderScheduler,
    setCycleErrorMessage,
    setCycleStatusMessage,
    setInterfaceErrorMessage,
    setInterfaceStatusMessage,
    setIsSavingReminders,
    setIsSavingCycle,
    setIsSavingInterface,
    setIsSavingTracking,
    setReminderStatusMessage,
    setReminderStatusTone,
    setState,
    setTrackingStatusMessage,
    setTrackingStatusTone,
    partnerShareSecretStore,
    storage,
    syncSecretStore,
    syncProfilePreferences,
    viewData,
  } = context;
  const { isCycleDirty, isReminderDirty, isInterfaceDirty, isTrackingDirty } =
    options;
  let nextState = readyState;
  // A later section's failure returns before the schedule rebuild at the end,
  // so a plan input an earlier section already stored (the cycle start, the
  // reminder rules) would otherwise leave the device schedule built from the
  // old values until the next rebuild elsewhere.
  let planInputsStored = false;
  let reminderSettingsStored = false;
  const savedSections = {
    cycle: false,
    interface: false,
    reminders: false,
    tracking: false,
  };
  // The screen stays editable while the save runs, so its result is merged
  // into the live state, never put in its place.
  const showSaved = () => {
    const saved = nextState;
    const sections = { ...savedSections };
    setState(
      (current) => current && mergeSavedSettingsState(current, readyState, saved, sections),
    );
  };
  const failAfterStoredPlanInputs = async () => {
    showSaved();
    if (planInputsStored) {
      const rebuildResult = await rebuildLocalReminderScheduleFromStorage(
        storage,
        reminderScheduler,
        { now: reminderNow },
      );
      if (reminderSettingsStored && rebuildResult !== "failed") {
        setReminderStatusMessage(
          resolveReminderStatusMessage(rebuildResult, viewData),
        );
        setReminderStatusTone(resolveReminderStatusTone(rebuildResult));
      }
    }
    return false;
  };

  if (isCycleDirty) {
    setIsSavingCycle(true);
    setCycleErrorMessage("");
    setCycleStatusMessage("");
    const cycleResult = await saveCycleSettings(
      storage,
      readyState,
      readyState.cycleValues,
      effectiveNow,
    );
    setIsSavingCycle(false);
    if (!cycleResult.ok) {
      const cycleErrorMessages: Record<string, string> = {
        invalid_last_period_start: viewData.status.invalidLastPeriodStart,
        spotting_last_period_start: viewData.status.spottingLastPeriodStart,
        invalid_cycle_settings: viewData.cycle.messages.errorIncompatible,
      };
      setCycleErrorMessage(
        cycleErrorMessages[cycleResult.errorCode] ?? viewData.status.saveFailed,
      );
      return false;
    }
    const startFromLoggedDays =
      readyState.cycleValues.lastPeriodStart !== readyState.profile.lastPeriodStart &&
      cycleResult.state.cycleValues.lastPeriodStart !== readyState.cycleValues.lastPeriodStart;
    nextState = cycleResult.state;
    savedSections.cycle = true;
    planInputsStored = true;
    setCycleStatusMessage(
      startFromLoggedDays
        ? viewData.status.cycleSavedStartFromLoggedDays
        : viewData.status.cycleSaved,
    );
    await syncManagedPartnerSharedProjections(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      effectiveNow,
    );
  }

  if (isTrackingDirty) {
    setIsSavingTracking(true);
    setTrackingStatusMessage("");
    const trackingResult = await saveTrackingSettings(
      storage,
      readyState,
      readyState.trackingValues,
    );
    setIsSavingTracking(false);
    if (!trackingResult.ok) {
      setTrackingStatusMessage(viewData.status.saveFailed);
      setTrackingStatusTone("error");
      return failAfterStoredPlanInputs();
    }
    nextState = trackingResult.state;
    savedSections.tracking = true;
    setTrackingStatusMessage(viewData.status.trackingSaved);
    setTrackingStatusTone("success");
    await syncManagedPartnerSharedProjections(
      storage,
      syncSecretStore,
      partnerShareSecretStore,
      effectiveNow,
    );
  }

  if (isReminderDirty) {
    setIsSavingReminders(true);
    setReminderStatusMessage("");
    setReminderStatusTone("success");
    const reminderResult = await saveReminderSettings(
      storage,
      readyState,
      readyState.reminderValues,
    );
    setIsSavingReminders(false);
    if (!reminderResult.ok) {
      setReminderStatusMessage(
        reminderResult.errorCode === "invalid_reminder_time"
          ? viewData.reminders.errors.invalidTime
          : viewData.reminders.errors.saveFailed,
      );
      setReminderStatusTone("error");
      return failAfterStoredPlanInputs();
    }
    nextState = reminderResult.state;
    savedSections.reminders = true;
    planInputsStored = true;
    reminderSettingsStored = true;
  }

  if (isInterfaceDirty) {
    setIsSavingInterface(true);
    setInterfaceErrorMessage("");
    setInterfaceStatusMessage("");
    const interfaceResult = await saveInterfaceSettings(
      storage,
      readyState,
      readyState.interfaceValues,
    );
    setIsSavingInterface(false);
    if (!interfaceResult.ok) {
      setInterfaceErrorMessage(viewData.status.saveFailed);
      return failAfterStoredPlanInputs();
    }
    nextState = interfaceResult.state;
    savedSections.interface = true;
    syncProfilePreferences(interfaceResult.state.interfaceValues);
    setInterfaceStatusMessage(viewData.interface.status.saved);
  }

  // The interface language is a plan input: reminder copy is localized, so a
  // language change rebuilds the schedule in the saved language.
  if (isCycleDirty || isReminderDirty || isInterfaceDirty) {
    let reminderSyncResult: LocalReminderSyncResult;
    try {
      reminderSyncResult = await syncLocalReminderSchedule(
        storage,
        reminderScheduler,
        nextState.profile,
        {
          locale: isInterfaceDirty
            ? resolveEffectiveLanguage(nextState.interfaceValues.languageOverride)
            : locale,
          now: reminderNow,
        },
      );
    } catch {
      // The settings are stored; only the device refused the schedule.
      reminderSyncResult = "failed";
    }
    if (isReminderDirty) {
      setReminderStatusMessage(
        resolveReminderStatusMessage(reminderSyncResult, viewData),
      );
      setReminderStatusTone(resolveReminderStatusTone(reminderSyncResult));
    }
  }

  showSaved();
  return true;
}

function resolveReminderStatusMessage(
  result: LocalReminderSyncResult,
  viewData: SettingsViewData,
): string {
  switch (result) {
    case "permission_denied":
      return viewData.reminders.status.permissionDenied;
    case "unavailable":
    case "failed":
      return viewData.reminders.status.unavailable;
    default:
      return viewData.reminders.status.saved;
  }
}

function resolveReminderStatusTone(
  result: LocalReminderSyncResult,
): "success" | "error" | "info" {
  switch (result) {
    case "permission_denied":
    case "failed":
      return "error";
    case "unavailable":
      return "info";
    default:
      return "success";
  }
}
