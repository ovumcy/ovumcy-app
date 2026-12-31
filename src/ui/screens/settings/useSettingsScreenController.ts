import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DateTimePickerEvent } from "@react-native-community/datetimepicker";

import { getShellCopy } from "../../../i18n/shell-copy";
import { resolveCycleViews } from "../../../models/profile";
import { appStorage } from "../../../services/app-bootstrap-service";
import {
  createPlatformExportDeliveryClient,
  type ExportDeliveryClient,
} from "../../../services/export-delivery";
import type { ExportServiceDependencies } from "../../../services/export-service";
import { createPlatformImportFilePickerClient } from "../../../services/import-file-picker";
import type { ImportFilePickerClient } from "../../../services/import-file-picker";
import type { LocalReminderScheduler } from "../../../services/local-reminder-scheduler-contract";
import { createPlatformLocalReminderScheduler } from "../../../services/platform-local-reminder-scheduler";
import { sanitizeExportDateInput } from "../../../services/export-policy";
import {
  formatLocalDate,
  parseLocalDate,
  sanitizeLocalDateInput,
} from "../../../services/profile-settings-policy";
import {
  loadHasPregnancyModuleData,
  loadSettingsScreenState,
} from "../../../services/settings-state-service";
import {
  buildSettingsCycleGuidance,
  buildSettingsDirtyState,
  buildSettingsPregnancyManageRow,
  buildSettingsSyncSummary,
  buildSettingsViewData,
  mergeReloadedSettingsState,
  revertLoadedSettingsDraftValues,
  type LoadedSettingsState,
  type SettingsHubSectionKey,
} from "../../../services/settings-view-service";
import {
  createDefaultSymptomDraft,
  isCreateSymptomDraftUnsaved,
  listUnsavedSymptomRows,
  type SymptomDraftValues,
} from "../../../services/symptom-policy";
import { formatTypedClockTime } from "../../../services/typed-clock-time";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import type { PartnerShareSecretStore } from "../../../security/partner-share-secret-store";
import type { WipeScopeSecretStores } from "../../../security/wipe-scope-secrets";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { partnerShareSecretStore as defaultPartnerShareSecretStore } from "../../../sync/app-partner-share-service";
import { syncSecretStore as defaultSyncSecretStore } from "../../../sync/app-sync-service";
import {
  certPinStore as defaultCertPinStore,
  deviceKeyStore as defaultDeviceKeyStore,
  entitlementTokenStore as defaultEntitlementTokenStore,
  wipeMarkStore,
} from "../../../sync/app-wipe-scope-secret-stores";
import { openLeaveConfirmation } from "../../confirm/open-confirmation";
import { openPregnancyEnd } from "../../navigation/route-intent";
import { useRegisterTabLeaveGuard } from "../../navigation/TabLeaveGuardContext";
import { useAppPreferences } from "../../providers/AppPreferencesProvider";
import { useLocalCivilNow } from "../day-log/use-local-civil-now";
import type { SettingsFlowScreenProps } from "../SettingsFlowScreen";
import { runClearAllDataAction } from "./settings-screen-danger-actions";
import {
  runExportAction,
  runRefreshExportRangeAction,
} from "./settings-screen-export-actions";
import {
  runConfirmImportAction,
  runPickImportFileAction,
  withRestoreReminders,
  withTakeSettings,
  type PendingImportPreview,
} from "./settings-screen-import-actions";
import {
  runSavePendingSettingsAction,
} from "./settings-screen-save-actions";
import {
  runArchiveSymptomAction,
  runCreateSymptomAction,
  runRestoreSymptomAction,
  runSaveSymptomDraftsAction,
  runUpdateSymptomAction,
} from "./settings-screen-symptom-actions";
import {
  buildMergedRowSymptomDraft,
  hasCompleteExportDates,
  patchCycleValues,
  patchPredictionMode,
  patchReminderValues,
  patchTrackingValues,
  removeRowMessage,
  replaceExportDraftValues,
  replaceInterfaceValues,
} from "./settings-screen-updaters";
import { useAppLockSetting } from "./useAppLockSetting";
import { useSettingsExitGuards } from "./useSettingsExitGuards";

type UseSettingsScreenControllerOptions = {
  certPinStore?: WipeScopeSecretStores["certPinStore"];
  deviceKeyStore?: WipeScopeSecretStores["deviceKeyStore"];
  entitlementTokenStore?: WipeScopeSecretStores["entitlementTokenStore"];
  exportDeliveryClient?: ExportDeliveryClient;
  exportServiceDependencies?: ExportServiceDependencies | undefined;
  importFilePickerClient?: ImportFilePickerClient;
  now?: Date | undefined;
  partnerShareSecretStore?: PartnerShareSecretStore;
  reminderScheduler?: LocalReminderScheduler;
  storage?: LocalAppStorage;
  syncSecretStore?: SyncSecretStore;
};

// The route the section arrives on is owned by the route file; the controller
// only supplies the handlers, so its props omit `section`; the container adds
// the top bar's theme switch.
type SettingsControllerFlowProps = Omit<
  SettingsFlowScreenProps,
  "section" | "topBar"
>;

type SettingsScreenControllerResult = {
  accentColor: string;
  flowProps: SettingsControllerFlowProps | null;
  loadingDescription: string;
  loadingTitle: string;
};

// Hub row key -> pushed route. Sections live in the settings stack inside the
// tabs shell so the tab bar stays visible and the tab guard keys stay
// "settings" for every sub-route.
const SETTINGS_SECTION_HREFS: Record<
  SettingsHubSectionKey,
  | "/settings/cycle"
  | "/settings/symptoms"
  | "/settings/tracking"
  | "/settings/reminders"
  | "/settings/interface"
  | "/settings/data"
  | "/settings/import"
  | "/settings/danger"
> = {
  cycle: "/settings/cycle",
  symptoms: "/settings/symptoms",
  tracking: "/settings/tracking",
  reminders: "/settings/reminders",
  interface: "/settings/interface",
  data: "/settings/data",
  import: "/settings/import",
  danger: "/settings/danger",
};

export function useSettingsScreenController({
  certPinStore = defaultCertPinStore,
  deviceKeyStore = defaultDeviceKeyStore,
  entitlementTokenStore = defaultEntitlementTokenStore,
  exportDeliveryClient = createPlatformExportDeliveryClient(),
  exportServiceDependencies,
  importFilePickerClient = createPlatformImportFilePickerClient(),
  now,
  partnerShareSecretStore = defaultPartnerShareSecretStore,
  reminderScheduler = createPlatformLocalReminderScheduler(),
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
}: UseSettingsScreenControllerOptions): SettingsScreenControllerResult {
  const {
    clearPreferencePreview,
    colors,
    language,
    previewProfilePreferences,
    syncProfilePreferences,
  } = useAppPreferences();
  const router = useRouter();
  const effectiveNow = useLocalCivilNow({ now });
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const exportInFlight = useRef(false);
  const createSymptomInFlight = useRef(false);
  // Screen state only: the opt-in starts off on every visit.
  const [includeCycleSummaries, setIncludeCycleSummaries] = useState(false);
  const [isSavingReminders, setIsSavingReminders] = useState(false);
  const [isSavingCycle, setIsSavingCycle] = useState(false);
  const [isSavingInterface, setIsSavingInterface] = useState(false);
  const [isSavingTracking, setIsSavingTracking] = useState(false);
  const [isClearingData, setIsClearingData] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [cycleDateDraftValue, setCycleDateDraftValue] = useState("");
  const [showExportDatePicker, setShowExportDatePicker] = useState<"from" | "to" | null>(
    null,
  );
  const [state, setState] = useState<LoadedSettingsState | null>(null);
  const shownExportState = useRef<LoadedSettingsState["exportState"] | undefined>(undefined);
  useEffect(() => {
    shownExportState.current = state?.exportState;
  }, [state?.exportState]);
  const [cycleErrorMessage, setCycleErrorMessage] = useState("");
  const [cycleStatusMessage, setCycleStatusMessage] = useState("");
  const [clearDataConfirmationValue, setClearDataConfirmationValue] = useState("");
  const [clearDataErrorMessage, setClearDataErrorMessage] = useState("");
  const [clearDataStatusMessage, setClearDataStatusMessage] = useState("");
  const [exportErrorMessage, setExportErrorMessage] = useState("");
  const [exportStatusMessage, setExportStatusMessage] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [importErrorMessage, setImportErrorMessage] = useState("");
  const [importStatusMessage, setImportStatusMessage] = useState("");
  const [importStatusTone, setImportStatusTone] = useState<"success" | "info">("success");
  const [pendingImportPreview, setPendingImportPreview] =
    useState<PendingImportPreview | null>(null);
  const [interfaceErrorMessage, setInterfaceErrorMessage] = useState("");
  const [interfaceStatusMessage, setInterfaceStatusMessage] = useState("");
  const [reminderStatusMessage, setReminderStatusMessage] = useState("");
  const [reminderStatusTone, setReminderStatusTone] = useState<
    "success" | "error" | "info"
  >("success");
  const [trackingStatusMessage, setTrackingStatusMessage] = useState("");
  const [trackingStatusTone, setTrackingStatusTone] = useState<"success" | "error">("success");
  const [createSymptomDraft, setCreateSymptomDraft] = useState<SymptomDraftValues>(
    () => createDefaultSymptomDraft(),
  );
  const [createSymptomErrorMessage, setCreateSymptomErrorMessage] = useState("");
  const [createSymptomStatusMessage, setCreateSymptomStatusMessage] = useState("");
  const [rowSymptomDrafts, setRowSymptomDrafts] = useState<
    Record<string, SymptomDraftValues>
  >({});
  const [rowSymptomErrorMessages, setRowSymptomErrorMessages] = useState<
    Record<string, string>
  >({});
  const [rowSymptomStatusMessages, setRowSymptomStatusMessages] = useState<
    Record<string, string>
  >({});
  const [hasPregnancyData, setHasPregnancyData] = useState(false);
  const shellCopy = useMemo(() => getShellCopy(language), [language]);
  const viewData = useMemo(
    () => buildSettingsViewData(effectiveNow, language),
    [effectiveNow, language],
  );
  const {
    hasUnsavedSettingsChanges,
    isCycleDirty,
    isInterfaceDirty,
    isReminderDirty,
    isTrackingDirty,
  } = buildSettingsDirtyState(state);
  const hasUnsavedSymptomDrafts =
    isCreateSymptomDraftUnsaved(createSymptomDraft) ||
    listUnsavedSymptomRows(state?.symptomRecords ?? [], rowSymptomDrafts).length > 0;
  const isSavingSettings =
    isSavingCycle || isSavingTracking || isSavingReminders || isSavingInterface;
  const hasBlockingUnsavedSettingsChanges =
    (hasUnsavedSettingsChanges || hasUnsavedSymptomDrafts) &&
    !isSavingCycle &&
    !isSavingTracking &&
    !isSavingReminders &&
    !isSavingInterface &&
    !isClearingData;

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      const shown = shownExportState.current;
      void loadSettingsScreenState(
        storage,
        syncSecretStore,
        effectiveNow,
        shown,
      ).then((loaded) => {
        // A range chosen while the reload ran is newer than the loaded one.
        const chosen = shownExportState.current;
        const loadedState =
          chosen && chosen !== shown ? { ...loaded, exportState: chosen } : loaded;
        if (!isMounted) {
          return;
        }

        setState((current) =>
          current ? mergeReloadedSettingsState(current, loadedState) : loadedState,
        );
        setIsLoading(false);
      });
      void loadHasPregnancyModuleData(storage).then((hasData) => {
        if (isMounted) {
          setHasPregnancyData(hasData);
        }
      });

      return () => {
        isMounted = false;
      };
    }, [effectiveNow, storage, syncSecretStore]),
  );

  const commitState = useCallback((nextState: LoadedSettingsState) => {
    setState(nextState);
  }, []);

  // An export reads the settings and changes only its own range.
  const commitExportState = useCallback(({ exportState }: LoadedSettingsState) => {
    setState((current) => current && { ...current, exportState });
  }, []);

  // Keeps the loaded profile in step with the stored one.
  const onAppLockSaved = useCallback((enabled: boolean) => {
    setState((current) =>
      /* istanbul ignore next -- the section renders only once the settings state has loaded */
      current
        ? { ...current, profile: { ...current.profile, appLockEnabled: enabled } }
        : current,
    );
  }, []);
  const appLock = useAppLockSetting({ onSaved: onAppLockSaved, storage });

  const resetSymptomMessages = useCallback(() => {
    setCreateSymptomErrorMessage("");
    setCreateSymptomStatusMessage("");
    setRowSymptomErrorMessages({});
    setRowSymptomStatusMessages({});
  }, []);

  const revertUnsavedSettings = useCallback(() => {
    clearPreferencePreview();
    setInterfaceErrorMessage("");
    setInterfaceStatusMessage("");
    setReminderStatusMessage("");
    setReminderStatusTone("success");
    setCycleErrorMessage("");
    setCycleStatusMessage("");
    setTrackingStatusMessage("");
    setCycleDateDraftValue("");
    setShowDatePicker(false);
    setShowExportDatePicker(null);
    setCreateSymptomDraft(createDefaultSymptomDraft());
    setRowSymptomDrafts({});
    resetSymptomMessages();
    setState((current) =>
      current ? revertLoadedSettingsDraftValues(current) : current,
    );
  }, [clearPreferencePreview, resetSymptomMessages]);

  function resetExportMessages() {
    setExportErrorMessage("");
    setExportStatusMessage("");
  }

  function resetImportMessages() {
    setImportErrorMessage("");
    setImportStatusMessage("");
  }

  function resetClearDataMessages() {
    setClearDataErrorMessage("");
    setClearDataStatusMessage("");
  }

  function applyCycleUpdates(
    updates: Partial<LoadedSettingsState["cycleValues"]>,
    options?: { resetExportMessages?: boolean },
  ) {
    setCycleErrorMessage("");
    setCycleStatusMessage("");
    if (options?.resetExportMessages) {
      resetExportMessages();
    }
    setState((current) =>
      current ? patchCycleValues(current, updates) : current,
    );
  }

  function applyTrackingUpdates(
    updates: Partial<LoadedSettingsState["trackingValues"]>,
    options?: { resetExportMessages?: boolean },
  ) {
    setTrackingStatusMessage("");
    if (options?.resetExportMessages) {
      resetExportMessages();
    }
    setState((current) =>
      current ? patchTrackingValues(current, updates) : current,
    );
  }

  function applyReminderUpdates(
    updates: Partial<LoadedSettingsState["reminderValues"]>,
  ) {
    setReminderStatusMessage("");
    setReminderStatusTone("success");
    setState((current) =>
      current ? patchReminderValues(current, updates) : current,
    );
  }

  function applyInterfaceValues(
    nextValues: LoadedSettingsState["interfaceValues"],
  ) {
    setInterfaceErrorMessage("");
    setInterfaceStatusMessage("");
    previewProfilePreferences(nextValues);
    setState((current) =>
      current ? replaceInterfaceValues(current, nextValues) : current,
    );
  }

  const saveActionContext = useMemo(
    () => ({
      effectiveNow,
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
      reminderNow: now,
      reminderScheduler,
      partnerShareSecretStore,
      locale: language,
      storage,
      syncSecretStore,
      syncProfilePreferences,
      viewData,
    }),
    [
      effectiveNow,
      language,
      now,
      reminderScheduler,
      partnerShareSecretStore,
      storage,
      syncSecretStore,
      syncProfilePreferences,
      viewData,
    ],
  );

  const symptomActionContext = useMemo(
    () => ({
      createSymptomDraft,
      resetSymptomMessages,
      setCreateSymptomDraft,
      setCreateSymptomErrorMessage,
      setCreateSymptomStatusMessage,
      setRowSymptomDrafts,
      setRowSymptomErrorMessages,
      setRowSymptomStatusMessages,
      setState,
      storage,
      viewData,
    }),
    [createSymptomDraft, resetSymptomMessages, storage, viewData],
  );

  const confirmPendingSettingsLeave = useCallback(async () => {
    if (!hasBlockingUnsavedSettingsChanges || state === null) {
      return true;
    }

    const outcome = await openLeaveConfirmation(
      viewData.interface.unsavedPrompt,
      viewData.interface.saveBeforeLeaveLabel,
      viewData.interface.discardChangesLabel,
      viewData.interface.keepEditingLabel,
    );

    if (outcome === "dismiss") {
      return false;
    }

    if (outcome === "reject") {
      revertUnsavedSettings();
      return true;
    }

    if (
      hasUnsavedSymptomDrafts &&
      !(await runSaveSymptomDraftsAction(symptomActionContext, state, rowSymptomDrafts))
    ) {
      return false;
    }
    if (!hasUnsavedSettingsChanges) {
      return true;
    }

    return runSavePendingSettingsAction(saveActionContext, state, {
      isCycleDirty,
      isInterfaceDirty,
      isReminderDirty,
      isTrackingDirty,
    });
  }, [
    hasBlockingUnsavedSettingsChanges,
    hasUnsavedSettingsChanges,
    hasUnsavedSymptomDrafts,
    isCycleDirty,
    isInterfaceDirty,
    isReminderDirty,
    isTrackingDirty,
    revertUnsavedSettings,
    rowSymptomDrafts,
    saveActionContext,
    state,
    symptomActionContext,
    viewData.interface.discardChangesLabel,
    viewData.interface.keepEditingLabel,
    viewData.interface.saveBeforeLeaveLabel,
    viewData.interface.unsavedPrompt,
  ]);

  const confirmPendingSettingsThen = useCallback(
    async (continueLeave: () => void) => {
      if (!hasBlockingUnsavedSettingsChanges || state === null) {
        continueLeave();
        return;
      }

      const canLeave = await confirmPendingSettingsLeave();
      if (canLeave) {
        requestAnimationFrame(continueLeave);
      }
    },
    [confirmPendingSettingsLeave, hasBlockingUnsavedSettingsChanges, state],
  );

  useRegisterTabLeaveGuard(
    "settings",
    hasBlockingUnsavedSettingsChanges ? confirmPendingSettingsLeave : null,
  );

  useSettingsExitGuards({
    enabled: hasBlockingUnsavedSettingsChanges,
    onConfirmLeave: confirmPendingSettingsThen,
  });

  if (isLoading || state === null) {
    return {
      accentColor: colors.accent,
      flowProps: null,
      loadingDescription: shellCopy.loading.settingsDescription,
      loadingTitle: shellCopy.loading.settingsTitle,
    };
  }

  const readyState = state;
  const cycleDateInputValue = showDatePicker
    ? cycleDateDraftValue
    : readyState.cycleValues.lastPeriodStart ?? "";
  const cycleGuidance = buildSettingsCycleGuidance(readyState.cycleValues);
  const syncSummary = buildSettingsSyncSummary(readyState, viewData.account);

  // "Saved" is not shown over a change made while that save was running.
  const unlessChangedSince = (message: string, isDirty: boolean) =>
    isDirty && message !== viewData.status.saveFailed ? "" : message;

  const exportActionContext = {
    effectiveNow,
    exportDeliveryClient,
    exportInFlight,
    exportServiceDependencies,
    language,
    resetExportMessages,
    setExportErrorMessage,
    setExportStatusMessage,
    setIsExporting,
    setState: commitExportState,
    storage,
    viewData,
  };

  const importActionContext = {
    effectiveNow,
    importFilePickerClient,
    partnerShareSecretStore,
    resetImportMessages,
    setImportErrorMessage,
    setImportStatusMessage,
    setImportStatusTone,
    setIsImporting,
    setPendingImportPreview,
    setState: commitState,
    reminderNow: now,
    reminderScheduler,
    storage,
    syncProfilePreferences,
    syncSecretStore,
    viewData,
  };

  const dangerActionContext = {
    clearDataConfirmationValue,
    resetClearDataMessages,
    router,
    setClearDataErrorMessage,
    setIsClearingData,
    reminderScheduler,
    storage,
    syncProfilePreferences,
    syncSecretStore,
    viewData,
    wipeScopeSecretStores: {
      certPinStore,
      deviceKeyStore,
      entitlementTokenStore,
      partnerShareSecretStore,
      wipeMarkStore,
    },
  };

  return {
    accentColor: colors.accent,
    flowProps: {
      // A save in flight wrote its profile copy before the toggle could patch it.
      appLock: appLock && isSavingSettings ? { ...appLock, isChanging: true } : appLock,
      createSymptomDraft,
      createSymptomErrorMessage,
      createSymptomStatusMessage,
      clearDataConfirmationValue,
      clearDataErrorMessage,
      clearDataStatusMessage,
      cycleDateInputValue,
      cycleErrorMessage,
      cycleGuidance,
      cycleStatusMessage: unlessChangedSince(cycleStatusMessage, isCycleDirty),
      exportErrorMessage,
      exportStatusMessage,
      hasUnsavedSettingsChanges,
      importErrorMessage,
      importStatusMessage,
      importStatusTone,
      interfaceErrorMessage,
      interfaceStatusMessage: unlessChangedSince(interfaceStatusMessage, isInterfaceDirty),
      isClearingData,
      includeCycleSummaries,
      isExporting,
      isImporting,
      isSavingSettings,
      locale: language,
      now: effectiveNow,
      pendingImportPreview,
      reminderStatusMessage:
        reminderStatusTone === "success"
          ? unlessChangedSince(reminderStatusMessage, isReminderDirty)
          : reminderStatusMessage,
      reminderStatusTone,
      onAgeGroupSelect: (value) => {
        applyCycleUpdates({ ageGroup: value });
      },
      onArchiveSymptom: (symptomID) => {
        void runArchiveSymptomAction(symptomActionContext, readyState, symptomID);
      },
      onAutoPeriodFillChange: (value) => {
        applyCycleUpdates({ autoPeriodFill: value });
      },
      onClearAllData: () => {
        void runClearAllDataAction(dangerActionContext);
      },
      onClearDataConfirmationChange: (value) => {
        resetClearDataMessages();
        setClearDataConfirmationValue(value);
      },
      onClearLastPeriodStart: () => {
        setShowDatePicker(false);
        setCycleDateDraftValue("");
        applyCycleUpdates({ lastPeriodStart: null });
      },
      onCreateSymptom: () => {
        if (createSymptomInFlight.current) {
          return;
        }
        createSymptomInFlight.current = true;
        void runCreateSymptomAction(symptomActionContext, readyState).finally(() => {
          createSymptomInFlight.current = false;
        });
      },
      onCreateSymptomDraftChange: (updates) => {
        setCreateSymptomErrorMessage("");
        setCreateSymptomStatusMessage("");
        setCreateSymptomDraft((current) => ({
          ...current,
          ...updates,
        }));
      },
      onCycleLengthChange: (value) => {
        applyCycleUpdates({ cycleLength: value });
      },
      onCycleDateInputChange: (value) => {
        setCycleErrorMessage("");
        setCycleDateDraftValue(sanitizeLocalDateInput(value));
      },
      onDatePickerCancel: () => {
        setCycleErrorMessage("");
        setCycleDateDraftValue(readyState.cycleValues.lastPeriodStart ?? "");
        setShowDatePicker(false);
      },
      onDatePickerChange: (event: DateTimePickerEvent, value: Date | undefined) => {
        if (event.type === "dismissed") {
          setShowDatePicker(false);
          return;
        }

        if (value) {
          applyCycleUpdates({ lastPeriodStart: formatLocalDate(value) });
        }

        setShowDatePicker(false);
      },
      onDatePickerConfirm: () => {
        const nextValue = cycleDateDraftValue.trim();
        const parsed = parseLocalDate(nextValue);
        const bounds = viewData.cycle.dateBounds;

        if (nextValue === readyState.cycleValues.lastPeriodStart) {
          setShowDatePicker(false);
          return;
        }

        if (!parsed || nextValue < bounds.minDate || nextValue > bounds.maxDate) {
          setCycleErrorMessage(viewData.status.invalidLastPeriodStart);
          return;
        }

        applyCycleUpdates({ lastPeriodStart: nextValue });
        setShowDatePicker(false);
      },
      onDatePickerToggle: () => {
        setCycleErrorMessage("");
        setCycleDateDraftValue(readyState.cycleValues.lastPeriodStart ?? "");
        setShowDatePicker((current) => !current);
      },
      onExportCSV: () => {
        void runExportAction(exportActionContext, readyState, "csv");
      },
      onExportDatePickerChange: (
        event: DateTimePickerEvent,
        value: Date | undefined,
      ) => {
        if (event.type === "dismissed") {
          setShowExportDatePicker(null);
          return;
        }

        if (!value || !showExportDatePicker) {
          setShowExportDatePicker(null);
          return;
        }

        const nextDate = formatLocalDate(value);
        const nextValues: LoadedSettingsState["exportState"]["values"] = {
          ...readyState.exportState.values,
          preset: "custom",
          fromDate:
            showExportDatePicker === "from"
              ? nextDate
              : readyState.exportState.values.fromDate,
          toDate:
            showExportDatePicker === "to"
              ? nextDate
              : readyState.exportState.values.toDate,
        };
        setShowExportDatePicker(null);
        void runRefreshExportRangeAction(exportActionContext, readyState, nextValues);
      },
      onExportFromDateChange: (value) => {
        const sanitizedValue = sanitizeExportDateInput(value);
        const nextValues: LoadedSettingsState["exportState"]["values"] = {
          ...readyState.exportState.values,
          preset: "custom",
          fromDate: sanitizedValue,
        };
        resetExportMessages();
        setState((current) =>
          current ? replaceExportDraftValues(current, nextValues) : current,
        );
        if (hasCompleteExportDates(nextValues)) {
          void runRefreshExportRangeAction(exportActionContext, readyState, nextValues);
        }
      },
      onExportFromDatePress: () => {
        resetExportMessages();
        setShowExportDatePicker("from");
      },
      onExportCycles: () => {
        void runExportAction(exportActionContext, readyState, "cycles");
      },
      onExportIncludeCyclesChange: (value: boolean) => {
        resetExportMessages();
        setIncludeCycleSummaries(value);
      },
      onExportJSON: () => {
        void runExportAction(exportActionContext, readyState, "json", {
          includeCycleSummaries,
        });
      },
      onExportPDF: () => {
        void runExportAction(exportActionContext, readyState, "pdf");
      },
      onExportPresetSelect: (value) => {
        setShowExportDatePicker(null);
        void runRefreshExportRangeAction(exportActionContext, readyState, {
          ...readyState.exportState.values,
          preset: value,
        });
      },
      onCycleDayRemindersChange: (rules) => {
        applyReminderUpdates({ cycleDayReminders: rules });
      },
      onDailyLogReminderChange: (value) => {
        applyReminderUpdates({ dailyLogReminderEnabled: value });
      },
      onExportToDateChange: (value) => {
        const sanitizedValue = sanitizeExportDateInput(value);
        const nextValues: LoadedSettingsState["exportState"]["values"] = {
          ...readyState.exportState.values,
          preset: "custom",
          toDate: sanitizedValue,
        };
        resetExportMessages();
        setState((current) =>
          current ? replaceExportDraftValues(current, nextValues) : current,
        );
        if (hasCompleteExportDates(nextValues)) {
          void runRefreshExportRangeAction(exportActionContext, readyState, nextValues);
        }
      },
      onExportToDatePress: () => {
        resetExportMessages();
        setShowExportDatePicker("to");
      },
      onFertileWindowReminderChange: (value) => {
        applyReminderUpdates({ fertileWindowReminderEnabled: value });
      },
      onHideNotesChange: (value) => {
        applyTrackingUpdates({ hideNotes: value }, { resetExportMessages: true });
      },
      onShowHistoricalPhasesChange: (value) => {
        applyTrackingUpdates(
          { showHistoricalPhases: value },
          { resetExportMessages: true },
        );
      },
      onHideCycleFactorsChange: (value) => {
        applyTrackingUpdates(
          { hideCycleFactors: value },
          { resetExportMessages: true },
        );
      },
      onHideSexChipChange: (value) => {
        applyTrackingUpdates({ hideSexChip: value }, { resetExportMessages: true });
      },
      onImportCancel: () => {
        resetImportMessages();
        setPendingImportPreview(null);
      },
      onImportConfirm: () => {
        if (pendingImportPreview) {
          void runConfirmImportAction(
            importActionContext,
            readyState,
            pendingImportPreview,
          );
        }
      },
      onImportPickFile: () => {
        void runPickImportFileAction(importActionContext);
      },
      onImportRestoreRemindersChange: (value) => {
        setPendingImportPreview((pending) => withRestoreReminders(pending, value));
      },
      onImportTakeSettingsChange: (value) => {
        setPendingImportPreview((pending) => withTakeSettings(pending, value));
      },
      onInterfaceLanguageSelect: (value) => {
        applyInterfaceValues({
          ...readyState.interfaceValues,
          languageOverride: value,
        });
      },
      onInterfaceThemeSelect: (value) => {
        applyInterfaceValues({
          ...readyState.interfaceValues,
          themeOverride: value,
        });
      },
      onInterfaceFirstDayOfWeekSelect: (value) => {
        applyInterfaceValues({
          ...readyState.interfaceValues,
          firstDayOfWeek: value,
        });
      },
      onCycleViewToggle: (value) => {
        const current = readyState.interfaceValues;
        applyInterfaceValues({
          ...current,
          ...resolveCycleViews(
            value === "ring" ? !current.showCycleRing : current.showCycleRing,
            value === "ribbon" ? !current.showCycleRibbon : current.showCycleRibbon,
          ),
        });
      },
      onScreenCaptureProtectionChange: (value) => {
        applyInterfaceValues({
          ...readyState.interfaceValues,
          screenCaptureProtectionEnabled: value,
        });
      },
      onBackToSettingsHub: () => {
        // Route removal is what triggers the dirty-exit guard
        // (usePreventRemove), so this handler only navigates. A deep-linked
        // entry has no history to pop — fall back to the hub route.
        if (router.canGoBack()) {
          router.back();
          return;
        }
        router.replace("/(tabs)/settings");
      },
      onOpenBackupSync: () => {
        void confirmPendingSettingsThen(() => {
          void router.push("/backup-sync");
        });
      },
      onOpenPrivacyNotice: () => {
        void confirmPendingSettingsThen(() => {
          void router.push("/privacy");
        });
      },
      onOpenAbout: () => {
        void confirmPendingSettingsThen(() => {
          void router.push("/about");
        });
      },
      onOpenPregnancyManage: () => {
        void confirmPendingSettingsThen(() => {
          openPregnancyEnd(router);
        });
      },
      onOpenSettingsSection: (sectionKey) => {
        void confirmPendingSettingsThen(() => {
          void router.push(SETTINGS_SECTION_HREFS[sectionKey]);
        });
      },
      onPeriodLengthChange: (value) => {
        applyCycleUpdates({ periodLength: value }, { resetExportMessages: true });
      },
      onPredictionModeSelect: (value) => {
        setCycleStatusMessage("");
        resetExportMessages();
        setState((current) =>
          current ? patchPredictionMode(current, value) : current,
        );
      },
      onRestoreSymptom: (symptomID) => {
        void runRestoreSymptomAction(symptomActionContext, readyState, symptomID);
      },
      onReminderLeadDaysChange: (value) => {
        applyReminderUpdates({ reminderLeadDays: value });
      },
      onReminderTimeChange: (value) => {
        applyReminderUpdates({ reminderTime: formatTypedClockTime(value) });
      },
      onSavePendingSettings: () => {
        void runSavePendingSettingsAction(saveActionContext, readyState, {
          isCycleDirty,
          isInterfaceDirty,
          isReminderDirty,
          isTrackingDirty,
        });
      },
      onSymptomDraftChange: (symptomID, updates) => {
        setRowSymptomErrorMessages((current) =>
          removeRowMessage(current, symptomID),
        );
        setRowSymptomStatusMessages((current) =>
          removeRowMessage(current, symptomID),
        );
        setRowSymptomDrafts((current) =>
          buildMergedRowSymptomDraft(readyState, current, symptomID, updates),
        );
      },
      onTemperatureUnitSelect: (value) => {
        applyTrackingUpdates(
          { temperatureUnit: value },
          { resetExportMessages: true },
        );
      },
      onTrackBBTChange: (value) => {
        applyTrackingUpdates({ trackBBT: value }, { resetExportMessages: true });
      },
      onTrackBBTDetailsChange: (value) => {
        applyTrackingUpdates({ trackBBTDetails: value }, { resetExportMessages: true });
      },
      onTrackCervicalMucusChange: (value) => {
        applyTrackingUpdates(
          { trackCervicalMucus: value },
          { resetExportMessages: true },
        );
      },
      onTrackLHTestChange: (value) => {
        applyTrackingUpdates({ trackLHTest: value }, { resetExportMessages: true });
      },
      onUpcomingPeriodReminderChange: (value) => {
        applyReminderUpdates({ upcomingPeriodReminderEnabled: value });
      },
      onUpdateSymptom: (symptomID) => {
        void runUpdateSymptomAction(
          symptomActionContext,
          readyState,
          rowSymptomDrafts,
          symptomID,
        );
      },
      onUsageGoalSelect: (value) => {
        applyCycleUpdates({ usageGoal: value });
      },
      pregnancyManageRow: buildSettingsPregnancyManageRow(language, hasPregnancyData),
      rowSymptomDrafts,
      rowSymptomErrorMessages,
      rowSymptomStatusMessages,
      showDatePicker,
      showExportDatePicker,
      state: readyState,
      syncSummary,
      trackingStatusMessage: unlessChangedSince(trackingStatusMessage, isTrackingDirty),
      trackingStatusTone,
      viewData,
    },
    loadingDescription: shellCopy.loading.settingsDescription,
    loadingTitle: shellCopy.loading.settingsTitle,
  };
}
