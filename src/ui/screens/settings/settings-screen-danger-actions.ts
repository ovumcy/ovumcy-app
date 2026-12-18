import {
  DEFAULT_WEEK_START_DAY,
  type InterfaceSettingsValues,
} from "../../../models/profile";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import type { WipeScopeSecretStores } from "../../../security/wipe-scope-secrets";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import type { LocalReminderScheduler } from "../../../services/local-reminder-scheduler-contract";
import { rebuildLocalReminderScheduleFromStorage } from "../../../services/local-reminder-sync-service";
import {
  clearAllLocalSettingsData,
  isClearLocalDataConfirmationValid,
} from "../../../services/settings-danger-zone-service";
import type { SettingsViewData } from "../../../services/settings-view-service";

type DangerActionContext = {
  clearDataConfirmationValue: string;
  resetClearDataMessages: () => void;
  router: {
    replace: (value: "/onboarding" | `/onboarding?reset=${string}`) => void;
  };
  setClearDataErrorMessage: (value: string) => void;
  setIsClearingData: (value: boolean) => void;
  reminderScheduler: LocalReminderScheduler;
  storage: LocalAppStorage;
  syncProfilePreferences: (
    profile: InterfaceSettingsValues & { appLockEnabled?: boolean },
  ) => void;
  syncSecretStore: SyncSecretStore;
  viewData: SettingsViewData;
  wipeScopeSecretStores: WipeScopeSecretStores;
};

export async function runClearAllDataAction(context: DangerActionContext) {
  const {
    clearDataConfirmationValue,
    resetClearDataMessages,
    reminderScheduler,
    router,
    setClearDataErrorMessage,
    setIsClearingData,
    storage,
    syncProfilePreferences,
    syncSecretStore,
    viewData,
    wipeScopeSecretStores,
  } = context;

  resetClearDataMessages();

  if (!isClearLocalDataConfirmationValid(clearDataConfirmationValue)) {
    setClearDataErrorMessage(viewData.danger.status.invalidConfirmation);
    return;
  }

  const challengeResult = await requestSensitiveActionChallenge(
    viewData.danger.deviceAuthPrompt,
    {
      allowWebBypass: true,
    },
  );
  if (!challengeResult.ok) {
    if (challengeResult.reason === "unavailable") {
      setClearDataErrorMessage(viewData.danger.status.deviceAuthUnavailable);
    } else if (challengeResult.reason === "failed") {
      setClearDataErrorMessage(viewData.danger.status.deviceAuthFailed);
    }
    return;
  }

  setIsClearingData(true);

  const result = await clearAllLocalSettingsData(
    storage,
    syncSecretStore,
    wipeScopeSecretStores,
  );

  // Reminders planned from the wiped history must not keep firing: rebuild
  // from the reset profile, which clears the schedule. It also runs when a
  // secret clear failed after the data wipe.
  await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler);

  if (!result.ok) {
    setClearDataErrorMessage(viewData.danger.status.failed);
    setIsClearingData(false);
    return;
  }

  syncProfilePreferences({
    appLockEnabled: false,
    languageOverride: null,
    themeOverride: null,
    firstDayOfWeek: DEFAULT_WEEK_START_DAY,
    screenCaptureProtectionEnabled: true,
    showCycleRing: true,
    showCycleRibbon: true,
  });
  router.replace(`/onboarding?reset=${Date.now().toString()}`);
}
