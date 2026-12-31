import { Platform } from "react-native";

import { selectAboutCopy } from "../i18n/about-copy";
import { selectAccountSecurityCopy } from "../i18n/account-security-copy";
import { APP_LANGUAGE_LABELS, resolveCopyLanguage } from "../i18n/runtime";
import { getPregnancyEndCopy } from "../i18n/pregnancy-end-copy";
import { getSettingsCopy } from "../i18n/settings-copy";
import { getSyncStateRunCopy, type SyncStateRunCopy } from "../i18n/sync-state-run-copy";
import type {
  ManagedCloudActiveSubscription,
  ManagedCloudBillingOffer,
  ManagedCloudBillingSnapshot,
} from "../sync/managed-cloud-api-client";
import {
  MAX_EXPORT_PDF_CYCLES,
  MAX_EXPORT_PDF_PREGNANCY_TESTS,
  type ExportBackupEnvelope,
  type LoadedExportState,
} from "../models/export";
import type {
  AgeGroupOption,
  CycleSettingsValues,
  InterfaceLanguage,
  CycleViewKey,
  InterfaceSettingsValues,
  PredictionMode,
  ProfileRecord,
  ReminderSettingsValues,
  TemperatureUnit,
  ThemePreference,
  TrackingSettingsValues,
  UsageGoal,
  WeekStartDay,
} from "../models/profile";
import {
  DEFAULT_REMINDER_LEAD_DAYS,
  DEFAULT_REMINDER_TIME,
  normalizeWeekStartDay,
  resolvePredictionMode,
  resolveCycleViews,
  resolveScreenCaptureProtectionEnabled,
} from "../models/profile";
import type { SymptomRecord } from "../models/symptom";
import { SYMPTOM_ICON_CATALOG } from "../models/symptom";
import type {
  SyncCapabilityDocument,
  SyncMode,
  SyncPreferencesRecord,
} from "../sync/sync-contract";
import {
  buildCycleGuidanceState,
  clampReminderLeadDays,
  formatLocalDate,
  getSettingsCycleStartDateBounds,
  isCalendarDate,
  normalizeAgeGroup,
  parseLocalDate,
} from "./profile-settings-policy";
import {
  areCycleDayRemindersEqual,
  normalizeCycleDayReminders,
} from "./cycle-day-reminder-policy";
import { resolvePDFExportAccessState } from "./pdf-export-access-policy";
import { splitCustomSymptoms } from "./symptom-policy";
import type { ImportOutcome } from "./import-service";

type SettingsCopy = ReturnType<typeof getSettingsCopy>;

export type SettingsViewData = {
  title: string;
  common: SettingsCopy["common"];
  cycle: {
    title: string;
    subtitle: string;
    decreaseLabel: string;
    increaseLabel: string;
    dateBounds: ReturnType<typeof getSettingsCycleStartDateBounds>;
    cycleLengthLabel: string;
    periodLengthLabel: string;
    lastPeriodStartLabel: string;
    lastPeriodStartHint: string;
    autoPeriodFillLabel: string;
    autoPeriodFillHint: string;
    predictionModeLabel: string;
    predictionModeHint: string;
    predictionModeOptions: {
      value: PredictionMode;
      label: string;
      secondaryLabel: string;
    }[];
    messages: {
      errorIncompatible: string;
      warningApproximate: string;
      infoAdjusted: string;
      infoPeriodLong: string;
      infoCycleLong: string;
      infoCycleShort: string;
    };
  };
  ageGroup: {
    label: string;
    hint: string;
    options: { value: AgeGroupOption; label: string }[];
  };
  usageGoal: {
    label: string;
    hint: string;
    options: { value: UsageGoal; label: string }[];
  };
  tracking: {
    title: string;
    subtitle: string;
    trackBBT: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    trackBBTDetails: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    trackCervicalMucus: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    trackLHTest: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    hideSexChip: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    hideNotes: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    showHistoricalPhases: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    hideCycleFactors: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    temperatureUnit: {
      label: string;
      hint: string;
      options: { value: TemperatureUnit; label: string }[];
    };
  };
  reminders: {
    title: string;
    subtitle: string;
    localOnlyHint: string;
    timeLabel: string;
    timeHint: string;
    leadDaysLabel: string;
    leadDaysHint: string;
    dailyLog: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    upcomingPeriod: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    fertileWindow: {
      label: string;
      hint: string;
      stateOn: string;
      stateOff: string;
    };
    cycleDay: {
      title: string;
      hint: string;
      empty: string;
      add: string;
      limitReached: string;
      ruleHeading: string;
      dayLabel: string;
      hourLabel: string;
      labelLabel: string;
      labelHint: string;
      showLabel: string;
      showLabelHint: string;
      stateOn: string;
      stateOff: string;
      delete: string;
    };
    status: {
      saved: string;
      permissionDenied: string;
      unavailable: string;
    };
    errors: {
      invalidTime: string;
      saveFailed: string;
    };
  };
  interface: {
    title: string;
    subtitle: string;
    languageLabel: string;
    languageHint: string;
    languageOptions: { value: InterfaceLanguage; label: string }[];
    previewHint: string;
    themeLabel: string;
    themeHint: string;
    themeOptions: { value: ThemePreference; label: string }[];
    firstDayOfWeekLabel: string;
    firstDayOfWeekHint: string;
    firstDayOfWeekOptions: { value: WeekStartDay; label: string }[];
    cycleViewLabel: string;
    cycleViewHint: string;
    cycleViewOptions: { value: CycleViewKey; label: string }[];
    screenCaptureProtectionLabel: string;
    screenCaptureProtectionHint: string;
    screenCaptureProtectionStateOn: string;
    screenCaptureProtectionStateOff: string;
    discardChangesLabel: string;
    saveBeforeLeaveLabel: string;
    keepEditingLabel: string;
    status: {
      saved: string;
      languageSaved: string;
      themeSaved: string;
    };
    unsavedPrompt: string;
  };
  account: {
    title: string;
    subtitle: string;
    backToSettingsLabel: string;
    localStepTitle: string;
    localStepHint: string;
    preparingTitle: string;
    preparingHint: string;
    accountStepTitle: string;
    accountStepHintManaged: string;
    accountStepHintSelfHosted: string;
    planStepTitle: string;
    planStepHint: string;
    planSignInFirst: string;
    planUnknown: string;
    planInactive: string;
    planCheckFailed: string;
    planUnavailable: string;
    planActive: string;
    checkPlanAgain: string;
    advancedSectionLabel: string;
    syncStepTitle: string;
    syncStepHintManaged: string;
    syncStepHintSelfHosted: string;
    syncBlockedNoPlan: string;
    modeLabel: string;
    modeOptions: { value: SyncMode; label: string }[];
    managedHint: string;
    selfHostedHint: string;
    endpointLabel: string;
    endpointHint: string;
    endpointPlaceholder: string;
    deviceLabel: string;
    deviceHint: string;
    devicePlaceholder: string;
    stateLabel: string;
    stateReady: string;
    stateMissing: string;
    connectionLabel: string;
    connectionReady: string;
    connectionMissing: string;
    lastSyncLabel: string;
    lastSyncNever: string;
    modeRowLabel: string;
    endpointRowLabel: string;
    encryptionRowLabel: string;
    encryptionReady: string;
    encryptionMissing: string;
    loginLabel: string;
    loginPlaceholder: string;
    managedLoginLabel: string;
    managedLoginPlaceholder: string;
    managedLoginHint: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    recoveryImportTitle: string;
    recoveryImportHint: string;
    recoveryPhraseInputLabel: string;
    recoveryPhraseInputPlaceholder: string;
    recoveryPhraseInputHint: string;
    recoverAccessLabel: string;
    registerLabel: string;
    loginActionLabel: string;
    syncNowLabel: string;
    restoreLabel: string;
    disconnectLabel: string;
    restorePrompt: string;
    restoreAccept: string;
    restoreDeviceAuthPrompt: string;
    syncTargetChangePrompt: string;
    syncTargetChangeAccept: string;
    syncTargetChangeDeviceAuthPrompt: string;
    accountChangePrompt: string;
    accountChangeAccept: string;
    accountChangeDeviceAuthPrompt: string;
    restoreOlderBackupPrompt: string;
    restoreOlderBackupAccept: string;
    uploadOverBackupPrompt: string;
    uploadOverBackupAccept: string;
    stateRun: SyncStateRunCopy;
    withdrawalTitle: string;
    withdrawalBody: string;
    offerDismissLabel: string;
    offerPromoEyebrow: string;
    offerAnnouncementEyebrow: string;
    disconnectPrompt: string;
    // Managed disconnect also clears the partner-share keys.
    disconnectPromptManaged: string;
    disconnectDeviceAuthPrompt: string;
    deleteAccountLabel: string;
    deleteAccountPrompt: string;
    deleteAccountAccept: string;
    deleteAccountMaybeDeletedPrompt: string;
    deleteAccountMaybeDeletedAccept: string;
    deleteAccountDeviceAuthPrompt: string;
    deleteAccountSubscriptionWarningTitle: string;
    deleteAccountSubscriptionWarningMessage: string;
    deleteAccountSubscriptionWarningAccept: string;
    deleteAccountBillingUnknownWarningTitle: string;
    deleteAccountBillingUnknownWarningMessage: string;
    recoveryTitle: string;
    recoveryHint: string;
    recoveryNotice: string;
    recoveryShownOnce: string;
    recoveryExportLabel: string;
    recoveryCodeTitle: string;
    recoveryCodeHint: string;
    recoveryKitTitle: string;
    recoveryKitHint: string;
    recoveryKitAccountIdLabel: string;
    prepareLabel: string;
    regenerateLabel: string;
    regeneratePrompt: string;
    regenerateAccept: string;
    regenerateDeviceAuthPrompt: string;
    discardChangesLabel: string;
    saveBeforeLeaveLabel: string;
    keepEditingLabel: string;
    unsavedPrompt: string;
    status: {
      prepared: string;
      regenerated: string;
      connected: string;
      connectedNoPlan: string;
      recovered: string;
      uploaded: string;
      restored: string;
      restoredLeftOutTemplate: string;
      disconnected: string;
      disconnectedRemoteUnconfirmed: string;
      syncNotIncluded: string;
      deleted: string;
    };
    errors: {
      loginRequired: string;
      accountIdInvalid: string;
      passwordRequired: string;
      passwordTooShort: string;
      deviceLabelRequired: string;
      endpointRequired: string;
      invalidEndpoint: string;
      unsupportedScheme: string;
      insecurePublicHttp: string;
      cleartextNotPermitted: string;
      appUpdateRequired: string;
      invalidRegistrationInput: string;
      registrationFailed: string;
      registrationUnconfirmed: string;
      managedRegistrationUnconfirmed: string;
      invalidCredentials: string;
      recoveryPhraseRequired: string;
      invalidRecoveryPhrase: string;
      recoveryNotAvailable: string;
      recoveryPackageNotFound: string;
      tooManyDevices: string;
      syncNotPrepared: string;
      signInSuperseded: string;
      restoreIncomplete: string;
      notConnected: string;
      sessionEnded: string;
      recoveryKeyChangedElsewhere: string;
      recoveryKeyRotationConflict: string;
      blobNotFound: string;
      recoveryKeyReplacedOnServer: string;
      rekeyServerUnsupported: string;
      remoteBackupChanged: string;
      staleGeneration: string;
      invalidBlob: string;
      consentRequired: string;
      invalidPayload: string;
      backupFromNewerApp: string;
      networkFailed: string;
      recoveryExportUnavailable: string;
      recoveryExportFailed: string;
      deviceAuthUnavailable: string;
      deviceAuthUnavailableRecreateKeys: string;
      deviceAuthUnavailableRestore: string;
      deviceAuthUnavailableDisconnect: string;
      deviceAuthUnavailableDeleteAccount: string;
      deviceAuthFailed: string;
      saveFailed: string;
      syncFailed: string;
      restoreFailed: string;
      deleteAccountFailed: string;
      deleteAccountCleanupUnavailable: string;
      deleteAccountServerErased: string;
      rateLimited: string;
      registrationDisabled: string;
      loginInvalidLength: string;
      passwordTooLong: string;
      deviceLabelInvalidLength: string;
      backupTooLarge: string;
      serverBusy: string;
      retryInSeconds: string;
    };
  };
  symptoms: {
    title: string;
    subtitle: string;
    activeHeading: string;
    activeHint: string;
    activeItem: string;
    archivedHeading: string;
    archivedHint: string;
    archivedItem: string;
    archivedBadge: string;
    empty: string;
    emptyActive: string;
    nameLabel: string;
    namePlaceholder: string;
    nameHint: string;
    iconLabel: string;
    addLabel: string;
    saveLabel: string;
    hideLabel: string;
    restoreLabel: string;
    iconOptions: { value: string; label: string }[];
    status: {
      created: string;
      updated: string;
      archived: string;
      restored: string;
    };
    errors: SettingsCopy["symptoms"]["errors"];
  };
  export: {
    title: string;
    subtitle: string;
    storageHint: string;
    sensitiveHint: string;
    pdfCloudOnlyHint: string;
    pdfPlanHint: string;
    pdfScopeHint: string;
    noData: string;
    presetLabel: string;
    presetOptions: {
      value: "all" | "30" | "90" | "365";
      label: string;
    }[];
    fromLabel: string;
    toLabel: string;
    datePlaceholder: string;
    summaryTotalTemplate: string;
    summaryRangeTemplate: string;
    summaryRangeEmpty: string;
    csvAction: string;
    jsonAction: string;
    pdfAction: string;
    includeCyclesLabel: string;
    includeCyclesHint: string;
    cyclesAction: string;
      status: {
        csvReady: string;
        jsonReady: string;
        pdfReady: string;
        cyclesReady: string;
      };
    errors: SettingsCopy["export"]["errors"];
  };
  import: SettingsCopy["import"];
  danger: {
    title: string;
    subtitle: string;
    clearTitle: string;
    clearSubtitle: string;
    confirmationLabel: string;
    confirmationPlaceholder: string;
    confirmationHint: string;
    deviceAuthPrompt: string;
    action: string;
    status: {
      success: string;
      invalidConfirmation: string;
      deviceAuthUnavailable: string;
      deviceAuthFailed: string;
      failed: string;
    };
  };
  privacy: SettingsCopy["privacy"];
  about: { title: string; description: string };
  status: SettingsCopy["status"];
  premiumLock: SettingsCopy["premiumLock"];
};

export type SettingsManagedPremiumAccess = {
  planStatus: "unknown" | "inactive" | "active";
  doctorPDF: boolean;
  // activeSubscription drives the plan/trial countdown on Backup & Sync. Null
  // when there is no managed subscription row (self-hosted, signed out, or a
  // plan-less managed account).
  activeSubscription: ManagedCloudActiveSubscription | null;
  // offers carries billing-surface promos/announcements from the LIVE
  // snapshot only ([] on cached truth); backup-sync is the single render
  // surface in v1.
  offers: ManagedCloudBillingOffer[];
};

export function createEmptySettingsManagedPremiumAccess(): SettingsManagedPremiumAccess {
  return {
    planStatus: "unknown",
    doctorPDF: false,
    activeSubscription: null,
    offers: [],
  };
}

export function mapBillingSnapshotToManagedPremiumAccess(
  billingSnapshot: ManagedCloudBillingSnapshot,
): SettingsManagedPremiumAccess {
  return {
    planStatus: billingSnapshot.hasActivePlan ? "active" : "inactive",
    doctorPDF: billingSnapshot.premiumFeatures.doctorPDF,
    activeSubscription: billingSnapshot.activeSubscription,
    offers: billingSnapshot.offers,
  };
}

export type LoadedSettingsState = {
  profile: ProfileRecord;
  cycleValues: CycleSettingsValues;
  interfaceValues: InterfaceSettingsValues;
  hasSyncSession: boolean;
  managedPremiumAccess: SettingsManagedPremiumAccess;
  syncCapabilities: SyncCapabilityDocument | null;
  savedSyncPreferences: SyncPreferencesRecord;
  syncPreferences: SyncPreferencesRecord;
  hasStoredSyncSecrets: boolean;
  reminderValues: ReminderSettingsValues;
  trackingValues: TrackingSettingsValues;
  symptomRecords: SymptomRecord[];
  exportState: LoadedExportState;
};

export type SettingsSyncSummaryViewData = {
  title: string;
  statusMessage: string;
  statusTone: "success" | "info";
};

// One key per settings section that lives on its own route: "data" is the
// export, "import" the offline restore. Sync and privacy are not keys here:
// their hub rows navigate to dedicated screens (/backup-sync, /privacy).
export type SettingsHubSectionKey =
  | "cycle"
  | "symptoms"
  | "tracking"
  | "reminders"
  | "interface"
  | "data"
  | "import"
  | "danger";

export type SettingsHubNavigationRow = {
  key: SettingsHubSectionKey;
  title: string;
  description: string;
};

export type SettingsSymptomsState = {
  active: SymptomRecord[];
  archived: SymptomRecord[];
};

export type SettingsDirtyState = {
  isCycleDirty: boolean;
  isReminderDirty: boolean;
  isTrackingDirty: boolean;
  isInterfaceDirty: boolean;
  hasUnsavedSettingsChanges: boolean;
};

export type SettingsExportSectionPresentationState = {
  hasAnyData: boolean;
  summaryRangeLabel: string;
  summaryTotalLabel: string;
  supportsNativeDatePicker: boolean;
  canExportPDF: boolean;
  pdfHint: string;
};

export type SettingsFlowPresentationState = {
  cyclePickerMaximumDate: Date | undefined;
  cyclePickerMinimumDate: Date | undefined;
  cyclePickerValue: Date;
  displayedCycleStartDate: string;
  exportPickerMaximumDate: Date | undefined;
  exportPickerMinimumDate: Date | undefined;
  exportPickerValue: Date;
  exportSection: SettingsExportSectionPresentationState;
  predictionMode: PredictionMode;
  symptomsState: SettingsSymptomsState;
};

export function buildSettingsViewData(
  now: Date,
  locale = "en",
): SettingsViewData {
  const settingsCopy = getSettingsCopy(locale);

  return {
    title: settingsCopy.title,
    common: settingsCopy.common,
    cycle: {
      title: settingsCopy.cycle.title,
      subtitle: settingsCopy.cycle.subtitle,
      decreaseLabel: settingsCopy.cycle.decrease,
      increaseLabel: settingsCopy.cycle.increase,
      dateBounds: getSettingsCycleStartDateBounds(now),
      cycleLengthLabel: settingsCopy.cycle.cycleLength,
      periodLengthLabel: settingsCopy.cycle.periodLength,
      lastPeriodStartLabel: settingsCopy.cycle.lastPeriodStart,
      lastPeriodStartHint: settingsCopy.cycle.lastPeriodStartHint,
      autoPeriodFillLabel: settingsCopy.cycle.autoPeriodFill,
      autoPeriodFillHint: settingsCopy.cycle.autoPeriodFillHint,
      predictionModeLabel: settingsCopy.cycle.predictionModeLabel,
      predictionModeHint: settingsCopy.cycle.predictionModeHint,
      predictionModeOptions: [
        {
          value: "regular",
          label: settingsCopy.cycle.predictionModeRegular,
          secondaryLabel: settingsCopy.cycle.predictionModeRegularHint,
        },
        {
          value: "irregular",
          label: settingsCopy.cycle.predictionModeIrregular,
          secondaryLabel: settingsCopy.cycle.predictionModeIrregularHint,
        },
        {
          value: "facts_only",
          label: settingsCopy.cycle.predictionModeFactsOnly,
          secondaryLabel: settingsCopy.cycle.predictionModeFactsOnlyHint,
        },
      ],
      messages: {
        errorIncompatible: settingsCopy.cycle.errorIncompatible,
        warningApproximate: settingsCopy.cycle.warningApproximate,
        infoAdjusted: settingsCopy.cycle.infoAdjusted,
        infoPeriodLong: settingsCopy.cycle.infoPeriodLong,
        infoCycleLong: settingsCopy.cycle.infoCycleLong,
        infoCycleShort: settingsCopy.cycle.infoCycleShort,
      },
    },
    ageGroup: {
      label: settingsCopy.ageGroup.title,
      hint: settingsCopy.ageGroup.hint,
      options: [
        { value: "", label: settingsCopy.ageGroup.unspecified },
        { value: "under_40", label: settingsCopy.ageGroup.under40 },
        { value: "age_40_45", label: settingsCopy.ageGroup.age40to45 },
        { value: "age_45_plus", label: settingsCopy.ageGroup.age45plus },
      ],
    },
    usageGoal: {
      label: settingsCopy.goal.title,
      hint: settingsCopy.goal.hint,
      options: [
        { value: "avoid_pregnancy", label: settingsCopy.goal.avoid },
        { value: "trying_to_conceive", label: settingsCopy.goal.trying },
        { value: "health", label: settingsCopy.goal.health },
      ],
    },
    tracking: {
      title: settingsCopy.tracking.title,
      subtitle: settingsCopy.tracking.subtitle,
      trackBBT: {
        label: settingsCopy.tracking.trackBBT,
        hint: settingsCopy.tracking.trackBBTHint,
        stateOn: settingsCopy.tracking.trackBBTStateOn,
        stateOff: settingsCopy.tracking.trackBBTStateOff,
      },
      trackBBTDetails: {
        label: settingsCopy.tracking.trackBBTDetails,
        hint: settingsCopy.tracking.trackBBTDetailsHint,
        stateOn: settingsCopy.tracking.trackBBTDetailsStateOn,
        stateOff: settingsCopy.tracking.trackBBTDetailsStateOff,
      },
      trackCervicalMucus: {
        label: settingsCopy.tracking.trackCervicalMucus,
        hint: settingsCopy.tracking.trackCervicalMucusHint,
        stateOn: settingsCopy.tracking.trackCervicalMucusStateOn,
        stateOff: settingsCopy.tracking.trackCervicalMucusStateOff,
      },
      trackLHTest: {
        label: settingsCopy.tracking.trackLHTest,
        hint: settingsCopy.tracking.trackLHTestHint,
        stateOn: settingsCopy.tracking.trackLHTestStateOn,
        stateOff: settingsCopy.tracking.trackLHTestStateOff,
      },
      hideSexChip: {
        label: settingsCopy.tracking.hideSexChip,
        hint: settingsCopy.tracking.hideSexChipHint,
        stateOn: settingsCopy.tracking.hideSexChipStateOn,
        stateOff: settingsCopy.tracking.hideSexChipStateOff,
      },
      hideNotes: {
        label: settingsCopy.tracking.hideNotes,
        hint: settingsCopy.tracking.hideNotesHint,
        stateOn: settingsCopy.tracking.hideNotesStateOn,
        stateOff: settingsCopy.tracking.hideNotesStateOff,
      },
      showHistoricalPhases: {
        label: settingsCopy.tracking.showHistoricalPhases,
        hint: settingsCopy.tracking.showHistoricalPhasesHint,
        stateOn: settingsCopy.tracking.showHistoricalPhasesStateOn,
        stateOff: settingsCopy.tracking.showHistoricalPhasesStateOff,
      },
      hideCycleFactors: {
        label: settingsCopy.tracking.hideCycleFactors,
        hint: settingsCopy.tracking.hideCycleFactorsHint,
        stateOn: settingsCopy.tracking.hideCycleFactorsStateOn,
        stateOff: settingsCopy.tracking.hideCycleFactorsStateOff,
      },
      temperatureUnit: {
        label: settingsCopy.tracking.temperatureUnit,
        hint: settingsCopy.tracking.temperatureUnitHint,
        options: [
          { value: "c", label: `°C · ${settingsCopy.tracking.temperatureUnitCelsius}` },
          { value: "f", label: `°F · ${settingsCopy.tracking.temperatureUnitFahrenheit}` },
        ],
      },
    },
    reminders: {
      title: settingsCopy.reminders.title,
      subtitle: settingsCopy.reminders.subtitle,
      localOnlyHint: settingsCopy.reminders.localOnlyHint,
      timeLabel: settingsCopy.reminders.timeLabel,
      timeHint: settingsCopy.reminders.timeHint,
      leadDaysLabel: settingsCopy.reminders.leadDaysLabel,
      leadDaysHint: settingsCopy.reminders.leadDaysHint,
      dailyLog: {
        label: settingsCopy.reminders.dailyLog,
        hint: settingsCopy.reminders.dailyLogHint,
        stateOn: settingsCopy.reminders.statusOn,
        stateOff: settingsCopy.reminders.statusOff,
      },
      upcomingPeriod: {
        label: settingsCopy.reminders.upcomingPeriod,
        hint: settingsCopy.reminders.upcomingPeriodHint,
        stateOn: settingsCopy.reminders.statusOn,
        stateOff: settingsCopy.reminders.statusOff,
      },
      fertileWindow: {
        label: settingsCopy.reminders.fertileWindow,
        hint: settingsCopy.reminders.fertileWindowHint,
        stateOn: settingsCopy.reminders.statusOn,
        stateOff: settingsCopy.reminders.statusOff,
      },
      cycleDay: {
        title: settingsCopy.reminders.cycleDay.title,
        hint: settingsCopy.reminders.cycleDay.hint,
        empty: settingsCopy.reminders.cycleDay.empty,
        add: settingsCopy.reminders.cycleDay.add,
        limitReached: settingsCopy.reminders.cycleDay.limitReached,
        ruleHeading: settingsCopy.reminders.cycleDay.ruleHeading,
        dayLabel: settingsCopy.reminders.cycleDay.dayLabel,
        hourLabel: settingsCopy.reminders.cycleDay.hourLabel,
        labelLabel: settingsCopy.reminders.cycleDay.labelLabel,
        labelHint: settingsCopy.reminders.cycleDay.labelHint,
        showLabel: settingsCopy.reminders.cycleDay.showLabel,
        showLabelHint: settingsCopy.reminders.cycleDay.showLabelHint,
        stateOn: settingsCopy.reminders.statusOn,
        stateOff: settingsCopy.reminders.statusOff,
        delete: settingsCopy.reminders.cycleDay.delete,
      },
      status: {
        saved: settingsCopy.reminders.saved,
        permissionDenied: settingsCopy.reminders.permissionDenied,
        unavailable: settingsCopy.reminders.unavailable,
      },
      errors: {
        invalidTime: settingsCopy.reminders.errors.invalidTime,
        saveFailed: settingsCopy.reminders.errors.saveFailed,
      },
    },
    interface: {
      title: settingsCopy.interface.title,
      subtitle: settingsCopy.interface.subtitle,
      languageLabel: settingsCopy.interface.languageLabel,
      languageHint: settingsCopy.interface.languageHint,
      languageOptions: [
        { value: "en", label: APP_LANGUAGE_LABELS.en },
        { value: "ru", label: APP_LANGUAGE_LABELS.ru },
        { value: "es", label: APP_LANGUAGE_LABELS.es },
        { value: "de", label: APP_LANGUAGE_LABELS.de },
        { value: "fr", label: APP_LANGUAGE_LABELS.fr },
        { value: "it", label: APP_LANGUAGE_LABELS.it },
        { value: "da", label: APP_LANGUAGE_LABELS.da },
        { value: "ms", label: APP_LANGUAGE_LABELS.ms },
      ],
      previewHint: settingsCopy.interface.previewHint,
      themeLabel: settingsCopy.interface.themeLabel,
      themeHint: settingsCopy.interface.themeHint,
      themeOptions: [
        { value: "light", label: settingsCopy.interface.themeLight },
        { value: "dark", label: settingsCopy.interface.themeDark },
        { value: "system", label: settingsCopy.interface.themeSystem },
      ],
      firstDayOfWeekLabel: settingsCopy.interface.firstDayOfWeekLabel,
      firstDayOfWeekHint: settingsCopy.interface.firstDayOfWeekHint,
      firstDayOfWeekOptions: [
        { value: 0, label: settingsCopy.interface.firstDayOfWeekSunday },
        { value: 1, label: settingsCopy.interface.firstDayOfWeekMonday },
      ],
      cycleViewLabel: settingsCopy.interface.cycleViewLabel,
      cycleViewHint: settingsCopy.interface.cycleViewHint,
      cycleViewOptions: [
        { value: "ring", label: settingsCopy.interface.cycleViewRing },
        { value: "ribbon", label: settingsCopy.interface.cycleViewRibbon },
      ],
      screenCaptureProtectionLabel:
        settingsCopy.interface.screenCaptureProtectionLabel,
      screenCaptureProtectionHint:
        settingsCopy.interface.screenCaptureProtectionHint,
      screenCaptureProtectionStateOn:
        settingsCopy.interface.screenCaptureProtectionStateOn,
      screenCaptureProtectionStateOff:
        settingsCopy.interface.screenCaptureProtectionStateOff,
      discardChangesLabel: settingsCopy.interface.discardChanges,
      saveBeforeLeaveLabel: settingsCopy.interface.saveBeforeLeave,
      keepEditingLabel: settingsCopy.interface.keepEditing,
      status: {
        saved: settingsCopy.interface.saved,
        languageSaved: settingsCopy.interface.languageSaved,
        themeSaved: settingsCopy.interface.themeSaved,
      },
      unsavedPrompt: settingsCopy.interface.unsavedPrompt,
    },
    account: {
      title: settingsCopy.account.title,
      subtitle: settingsCopy.account.subtitle,
      backToSettingsLabel: settingsCopy.account.backToSettingsLabel,
      localStepTitle: settingsCopy.account.localStepTitle,
      localStepHint: settingsCopy.account.localStepHint,
      preparingTitle: settingsCopy.account.preparingTitle,
      preparingHint: settingsCopy.account.preparingHint,
      accountStepTitle: settingsCopy.account.accountStepTitle,
      accountStepHintManaged: settingsCopy.account.accountStepHintManaged,
      accountStepHintSelfHosted: settingsCopy.account.accountStepHintSelfHosted,
      planStepTitle: settingsCopy.account.planStepTitle,
      planStepHint: settingsCopy.account.planStepHint,
      planSignInFirst: settingsCopy.account.planSignInFirst,
      planUnknown: settingsCopy.account.planUnknown,
      planInactive: settingsCopy.account.planInactive,
      planCheckFailed: settingsCopy.account.planCheckFailed,
      planUnavailable: settingsCopy.account.planUnavailable,
      planActive: settingsCopy.account.planActive,
      checkPlanAgain: settingsCopy.account.checkPlanAgain,
      advancedSectionLabel: settingsCopy.account.advancedSectionLabel,
      syncStepTitle: settingsCopy.account.syncStepTitle,
      syncStepHintManaged: settingsCopy.account.syncStepHintManaged,
      syncStepHintSelfHosted: settingsCopy.account.syncStepHintSelfHosted,
      syncBlockedNoPlan: settingsCopy.account.syncBlockedNoPlan,
      modeLabel: settingsCopy.account.modeLabel,
      modeOptions: [
        { value: "managed", label: settingsCopy.account.modeManaged },
        { value: "self_hosted", label: settingsCopy.account.modeSelfHosted },
      ],
      managedHint: settingsCopy.account.managedHint,
      selfHostedHint:
        Platform.OS === "android"
          ? settingsCopy.account.selfHostedHintAndroid
          : settingsCopy.account.selfHostedHint,
      endpointLabel: settingsCopy.account.endpointLabel,
      endpointHint: settingsCopy.account.endpointHint,
      endpointPlaceholder: settingsCopy.account.endpointPlaceholder,
      deviceLabel: settingsCopy.account.deviceLabel,
      deviceHint: settingsCopy.account.deviceHint,
      devicePlaceholder: settingsCopy.account.devicePlaceholder,
      stateLabel: settingsCopy.account.stateLabel,
      stateReady: settingsCopy.account.stateReady,
      stateMissing: settingsCopy.account.stateMissing,
      connectionLabel: settingsCopy.account.connectionLabel,
      connectionReady: settingsCopy.account.connectionReady,
      connectionMissing: settingsCopy.account.connectionMissing,
      lastSyncLabel: settingsCopy.account.lastSyncLabel,
      lastSyncNever: settingsCopy.account.lastSyncNever,
      modeRowLabel: settingsCopy.account.modeRowLabel,
      endpointRowLabel: settingsCopy.account.endpointRowLabel,
      encryptionRowLabel: settingsCopy.account.encryptionRowLabel,
      encryptionReady: settingsCopy.account.encryptionReady,
      encryptionMissing: settingsCopy.account.encryptionMissing,
      loginLabel: settingsCopy.account.loginLabel,
      loginPlaceholder: settingsCopy.account.loginPlaceholder,
      managedLoginLabel: settingsCopy.account.managedLoginLabel,
      managedLoginPlaceholder: settingsCopy.account.managedLoginPlaceholder,
      managedLoginHint: settingsCopy.account.managedLoginHint,
      passwordLabel: settingsCopy.account.passwordLabel,
      passwordPlaceholder: settingsCopy.account.passwordPlaceholder,
      recoveryImportTitle: settingsCopy.account.recoveryImportTitle,
      recoveryImportHint: settingsCopy.account.recoveryImportHint,
      recoveryPhraseInputLabel: settingsCopy.account.recoveryPhraseInputLabel,
      recoveryPhraseInputPlaceholder:
        settingsCopy.account.recoveryPhraseInputPlaceholder,
      recoveryPhraseInputHint: settingsCopy.account.recoveryPhraseInputHint,
      recoverAccessLabel: settingsCopy.account.recoverAccessLabel,
      registerLabel: settingsCopy.account.registerLabel,
      loginActionLabel: settingsCopy.account.loginActionLabel,
      syncNowLabel: settingsCopy.account.syncNowLabel,
      restoreLabel: settingsCopy.account.restoreLabel,
      disconnectLabel: settingsCopy.account.disconnectLabel,
      restorePrompt: settingsCopy.account.restorePrompt,
      restoreAccept: settingsCopy.account.restoreAccept,
      restoreDeviceAuthPrompt: settingsCopy.account.restoreDeviceAuthPrompt,
      syncTargetChangePrompt: settingsCopy.account.syncTargetChangePrompt,
      syncTargetChangeAccept: settingsCopy.account.syncTargetChangeAccept,
      syncTargetChangeDeviceAuthPrompt: settingsCopy.account.syncTargetChangeDeviceAuthPrompt,
      accountChangePrompt: settingsCopy.account.accountChangePrompt,
      accountChangeAccept: settingsCopy.account.accountChangeAccept,
      accountChangeDeviceAuthPrompt: settingsCopy.account.accountChangeDeviceAuthPrompt,
      restoreOlderBackupPrompt: settingsCopy.account.restoreOlderBackupPrompt,
      restoreOlderBackupAccept: settingsCopy.account.restoreOlderBackupAccept,
      uploadOverBackupPrompt: settingsCopy.account.uploadOverBackupPrompt,
      uploadOverBackupAccept: settingsCopy.account.uploadOverBackupAccept,
      withdrawalTitle: settingsCopy.account.withdrawalTitle,
      withdrawalBody: settingsCopy.account.withdrawalBody,
      offerDismissLabel: settingsCopy.account.offerDismissLabel,
      offerPromoEyebrow: settingsCopy.account.offerPromoEyebrow,
      offerAnnouncementEyebrow: settingsCopy.account.offerAnnouncementEyebrow,
      disconnectPrompt: settingsCopy.account.disconnectPrompt,
      disconnectPromptManaged: settingsCopy.account.disconnectPromptManaged,
      disconnectDeviceAuthPrompt: settingsCopy.account.disconnectDeviceAuthPrompt,
      deleteAccountLabel: settingsCopy.account.deleteAccountLabel,
      deleteAccountPrompt: settingsCopy.account.deleteAccountPrompt,
      deleteAccountAccept: settingsCopy.account.deleteAccountAccept,
      deleteAccountMaybeDeletedPrompt:
        settingsCopy.account.deleteAccountMaybeDeletedPrompt,
      deleteAccountMaybeDeletedAccept:
        settingsCopy.account.deleteAccountMaybeDeletedAccept,
      deleteAccountDeviceAuthPrompt:
        settingsCopy.account.deleteAccountDeviceAuthPrompt,
      deleteAccountSubscriptionWarningTitle:
        settingsCopy.account.deleteAccountSubscriptionWarningTitle,
      deleteAccountSubscriptionWarningMessage:
        settingsCopy.account.deleteAccountSubscriptionWarningMessage,
      deleteAccountSubscriptionWarningAccept:
        settingsCopy.account.deleteAccountSubscriptionWarningAccept,
      deleteAccountBillingUnknownWarningTitle:
        settingsCopy.account.deleteAccountBillingUnknownWarningTitle,
      deleteAccountBillingUnknownWarningMessage:
        settingsCopy.account.deleteAccountBillingUnknownWarningMessage,
      recoveryTitle: settingsCopy.account.recoveryTitle,
      recoveryHint: settingsCopy.account.recoveryHint,
      recoveryNotice: settingsCopy.account.recoveryNotice,
      recoveryShownOnce: settingsCopy.account.recoveryShownOnce,
      recoveryExportLabel: settingsCopy.account.recoveryExportLabel,
      recoveryCodeTitle: settingsCopy.account.recoveryCodeTitle,
      recoveryCodeHint: settingsCopy.account.recoveryCodeHint,
      recoveryKitTitle: settingsCopy.account.recoveryKitTitle,
      recoveryKitHint: settingsCopy.account.recoveryKitHint,
      recoveryKitAccountIdLabel: settingsCopy.account.recoveryKitAccountIdLabel,
      prepareLabel: settingsCopy.account.prepareLabel,
      regenerateLabel: settingsCopy.account.regenerateLabel,
      regeneratePrompt: settingsCopy.account.regeneratePrompt,
      regenerateAccept: settingsCopy.account.regenerateAccept,
      regenerateDeviceAuthPrompt: settingsCopy.account.regenerateDeviceAuthPrompt,
      discardChangesLabel: settingsCopy.account.discardChangesLabel,
      saveBeforeLeaveLabel: settingsCopy.account.saveBeforeLeaveLabel,
      keepEditingLabel: settingsCopy.account.keepEditingLabel,
      unsavedPrompt: settingsCopy.account.unsavedPrompt,
      status: {
        prepared: settingsCopy.account.prepared,
        regenerated: settingsCopy.account.regenerated,
        connected: settingsCopy.account.connected,
        connectedNoPlan: settingsCopy.account.connectedNoPlan,
        recovered: settingsCopy.account.recovered,
        uploaded: settingsCopy.account.uploaded,
        restored: settingsCopy.account.restored,
        restoredLeftOutTemplate: settingsCopy.account.restoredLeftOutTemplate,
        disconnected: settingsCopy.account.disconnected,
        disconnectedRemoteUnconfirmed: settingsCopy.account.disconnectedRemoteUnconfirmed,
        syncNotIncluded: settingsCopy.account.syncNotIncluded,
        deleted: settingsCopy.account.deleted,
      },
      errors: {
        loginRequired: settingsCopy.account.errors.loginRequired,
        accountIdInvalid: settingsCopy.account.errors.accountIdInvalid,
        passwordRequired: settingsCopy.account.errors.passwordRequired,
        passwordTooShort: settingsCopy.account.errors.passwordTooShort,
        deviceLabelRequired: settingsCopy.account.errors.deviceLabelRequired,
        endpointRequired: settingsCopy.account.errors.endpointRequired,
        invalidEndpoint: settingsCopy.account.errors.invalidEndpoint,
        unsupportedScheme: settingsCopy.account.errors.unsupportedScheme,
        insecurePublicHttp: settingsCopy.account.errors.insecurePublicHttp,
        cleartextNotPermitted: settingsCopy.account.errors.cleartextNotPermitted,
        appUpdateRequired: settingsCopy.account.errors.appUpdateRequired,
        invalidRegistrationInput:
          settingsCopy.account.errors.invalidRegistrationInput,
        registrationFailed: settingsCopy.account.errors.registrationFailed,
        registrationUnconfirmed: settingsCopy.account.errors.registrationUnconfirmed,
        managedRegistrationUnconfirmed:
          settingsCopy.account.errors.managedRegistrationUnconfirmed,
        invalidCredentials: settingsCopy.account.errors.invalidCredentials,
        recoveryPhraseRequired:
          settingsCopy.account.errors.recoveryPhraseRequired,
        invalidRecoveryPhrase:
          settingsCopy.account.errors.invalidRecoveryPhrase,
        recoveryNotAvailable:
          settingsCopy.account.errors.recoveryNotAvailable,
        recoveryPackageNotFound:
          settingsCopy.account.errors.recoveryPackageNotFound,
        tooManyDevices: settingsCopy.account.errors.tooManyDevices,
        syncNotPrepared: settingsCopy.account.errors.syncNotPrepared,
        signInSuperseded: settingsCopy.account.errors.signInSuperseded,
        restoreIncomplete: settingsCopy.account.errors.restoreIncomplete,
        notConnected: settingsCopy.account.errors.notConnected,
        sessionEnded: selectAccountSecurityCopy(resolveCopyLanguage(locale)).errors.unauthorized,
        recoveryKeyChangedElsewhere:
          settingsCopy.account.errors.recoveryKeyChangedElsewhere,
        recoveryKeyRotationConflict:
          settingsCopy.account.errors.recoveryKeyRotationConflict,
        blobNotFound: settingsCopy.account.errors.blobNotFound,
        recoveryKeyReplacedOnServer:
          settingsCopy.account.errors.recoveryKeyReplacedOnServer,
        rekeyServerUnsupported: settingsCopy.account.errors.rekeyServerUnsupported,
        remoteBackupChanged: settingsCopy.account.errors.remoteBackupChanged,
        staleGeneration: settingsCopy.account.errors.staleGeneration,
        invalidBlob: settingsCopy.account.errors.invalidBlob,
        consentRequired: settingsCopy.account.errors.consentRequired,
        invalidPayload: settingsCopy.account.errors.invalidPayload,
        backupFromNewerApp: settingsCopy.account.errors.backupFromNewerApp,
        networkFailed: settingsCopy.account.errors.networkFailed,
        recoveryExportUnavailable:
          settingsCopy.account.errors.recoveryExportUnavailable,
        recoveryExportFailed: settingsCopy.account.errors.recoveryExportFailed,
        deviceAuthUnavailable: settingsCopy.account.errors.deviceAuthUnavailable,
        deviceAuthUnavailableRecreateKeys:
          settingsCopy.account.errors.deviceAuthUnavailableRecreateKeys,
        deviceAuthUnavailableRestore:
          settingsCopy.account.errors.deviceAuthUnavailableRestore,
        deviceAuthUnavailableDisconnect:
          settingsCopy.account.errors.deviceAuthUnavailableDisconnect,
        deviceAuthUnavailableDeleteAccount:
          settingsCopy.account.errors.deviceAuthUnavailableDeleteAccount,
        deviceAuthFailed: settingsCopy.account.errors.deviceAuthFailed,
        saveFailed: settingsCopy.account.errors.saveFailed,
        syncFailed: settingsCopy.account.errors.syncFailed,
        restoreFailed: settingsCopy.account.errors.restoreFailed,
        deleteAccountFailed: settingsCopy.account.errors.deleteAccountFailed,
        deleteAccountCleanupUnavailable:
          settingsCopy.account.errors.deleteAccountCleanupUnavailable,
        deleteAccountServerErased:
          settingsCopy.account.errors.deleteAccountServerErased,
        rateLimited: selectAccountSecurityCopy(resolveCopyLanguage(locale)).errors
          .rateLimitedRetry,
        registrationDisabled: settingsCopy.account.errors.registrationDisabled,
        loginInvalidLength: settingsCopy.account.errors.loginInvalidLength,
        passwordTooLong: settingsCopy.account.errors.passwordTooLong,
        deviceLabelInvalidLength:
          settingsCopy.account.errors.deviceLabelInvalidLength,
        backupTooLarge: settingsCopy.account.errors.backupTooLarge,
        serverBusy: settingsCopy.account.errors.serverBusy,
        retryInSeconds: settingsCopy.account.errors.retryInSeconds,
      },
      stateRun: getSyncStateRunCopy(resolveCopyLanguage(locale)),
    },
    symptoms: {
      title: settingsCopy.symptoms.title,
      subtitle: settingsCopy.symptoms.subtitle,
      activeHeading: settingsCopy.symptoms.activeHeading,
      activeHint: settingsCopy.symptoms.activeHint,
      activeItem: settingsCopy.symptoms.activeItem,
      archivedHeading: settingsCopy.symptoms.archivedHeading,
      archivedHint: settingsCopy.symptoms.archivedHint,
      archivedItem: settingsCopy.symptoms.archivedItem,
      archivedBadge: settingsCopy.symptoms.archivedBadge,
      empty: settingsCopy.symptoms.empty,
      emptyActive: settingsCopy.symptoms.emptyActive,
      nameLabel: settingsCopy.symptoms.name,
      namePlaceholder: settingsCopy.symptoms.namePlaceholder,
      nameHint: settingsCopy.symptoms.nameHint,
      iconLabel: settingsCopy.symptoms.icon,
      addLabel: settingsCopy.symptoms.add,
      saveLabel: settingsCopy.symptoms.save,
      hideLabel: settingsCopy.symptoms.hide,
      restoreLabel: settingsCopy.symptoms.restore,
      iconOptions: SYMPTOM_ICON_CATALOG.map((value) => ({
        value,
        label: value,
      })),
      status: {
        created: settingsCopy.symptoms.created,
        updated: settingsCopy.symptoms.updated,
        archived: settingsCopy.symptoms.archived,
        restored: settingsCopy.symptoms.restored,
      },
      errors: settingsCopy.symptoms.errors,
    },
    export: {
      title: settingsCopy.export.title,
      subtitle: settingsCopy.export.subtitle,
      storageHint: settingsCopy.export.storageHint,
      sensitiveHint: settingsCopy.export.sensitiveHint,
      pdfCloudOnlyHint: settingsCopy.export.pdfCloudOnlyHint,
      pdfPlanHint: settingsCopy.export.pdfPlanHint,
      pdfScopeHint: formatTemplate(settingsCopy.export.pdfScopeHint, [
        String(MAX_EXPORT_PDF_CYCLES),
        String(MAX_EXPORT_PDF_PREGNANCY_TESTS),
      ]),
      noData: settingsCopy.export.noData,
      presetLabel: settingsCopy.export.presetLabel,
      presetOptions: [
        { value: "all", label: settingsCopy.export.presetAll },
        { value: "30", label: settingsCopy.export.preset30 },
        { value: "90", label: settingsCopy.export.preset90 },
        { value: "365", label: settingsCopy.export.preset365 },
      ],
      fromLabel: settingsCopy.export.fromLabel,
      toLabel: settingsCopy.export.toLabel,
      datePlaceholder: settingsCopy.export.datePlaceholder,
      summaryTotalTemplate: settingsCopy.export.summaryTotalTemplate,
      summaryRangeTemplate: settingsCopy.export.summaryRangeTemplate,
      summaryRangeEmpty: settingsCopy.export.summaryRangeEmpty,
      csvAction: settingsCopy.export.csvAction,
      jsonAction: settingsCopy.export.jsonAction,
      pdfAction: settingsCopy.export.pdfAction,
      includeCyclesLabel: settingsCopy.export.includeCyclesLabel,
      includeCyclesHint: settingsCopy.export.includeCyclesHint,
      cyclesAction: settingsCopy.export.cyclesAction,
      status: {
        csvReady: settingsCopy.export.csvStatus,
        jsonReady: settingsCopy.export.jsonStatus,
        pdfReady: settingsCopy.export.pdfStatus,
        cyclesReady: settingsCopy.export.cyclesStatus,
      },
      errors: settingsCopy.export.errors,
    },
    import: settingsCopy.import,
    danger: {
      title: settingsCopy.danger.title,
      subtitle: settingsCopy.danger.subtitle,
      clearTitle: settingsCopy.danger.clearTitle,
      clearSubtitle: settingsCopy.danger.clearSubtitle,
      confirmationLabel: settingsCopy.danger.confirmationLabel,
      confirmationPlaceholder: settingsCopy.danger.confirmationPlaceholder,
      confirmationHint: settingsCopy.danger.confirmationHint,
      deviceAuthPrompt: settingsCopy.danger.deviceAuthPrompt,
      action: settingsCopy.danger.action,
      status: {
        success: settingsCopy.danger.success,
        invalidConfirmation: settingsCopy.danger.invalidConfirmation,
        deviceAuthUnavailable: settingsCopy.danger.deviceAuthUnavailable,
        deviceAuthFailed: settingsCopy.danger.deviceAuthFailed,
        failed: settingsCopy.danger.failed,
      },
    },
    privacy: settingsCopy.privacy,
    about: selectAboutCopy(locale).hubRow,
    status: settingsCopy.status,
    premiumLock: settingsCopy.premiumLock,
  };
}

export function createLoadedSettingsState(
  profile: ProfileRecord,
  savedSyncPreferences: SyncPreferencesRecord,
  hasStoredSyncSecrets: boolean,
  hasSyncSession: boolean,
  symptomRecords: SymptomRecord[],
  exportState: LoadedExportState,
  syncPreferences: SyncPreferencesRecord = savedSyncPreferences,
  syncCapabilities: SyncCapabilityDocument | null = null,
  managedPremiumAccess: SettingsManagedPremiumAccess = createEmptySettingsManagedPremiumAccess(),
): LoadedSettingsState {
  return {
    profile,
    cycleValues: {
      lastPeriodStart: profile.lastPeriodStart,
      cycleLength: profile.cycleLength,
      periodLength: profile.periodLength,
      autoPeriodFill: profile.autoPeriodFill,
      irregularCycle: profile.irregularCycle,
      unpredictableCycle: profile.unpredictableCycle,
      ageGroup: normalizeAgeGroup(profile.ageGroup),
      usageGoal: profile.usageGoal,
    },
    interfaceValues: {
      languageOverride: profile.languageOverride,
      themeOverride: profile.themeOverride,
      firstDayOfWeek: normalizeWeekStartDay(profile.firstDayOfWeek),
      screenCaptureProtectionEnabled: resolveScreenCaptureProtectionEnabled(
        profile.screenCaptureProtectionEnabled,
      ),
      ...resolveCycleViews(profile.showCycleRing, profile.showCycleRibbon),
    },
    hasSyncSession,
    managedPremiumAccess,
    syncCapabilities,
    savedSyncPreferences,
    syncPreferences,
    hasStoredSyncSecrets,
    reminderValues: {
      dailyLogReminderEnabled: profile.dailyLogReminderEnabled === true,
      upcomingPeriodReminderEnabled: profile.upcomingPeriodReminderEnabled === true,
      fertileWindowReminderEnabled: profile.fertileWindowReminderEnabled === true,
      reminderTime: profile.reminderTime ?? DEFAULT_REMINDER_TIME,
      reminderLeadDays: clampReminderLeadDays(
        profile.reminderLeadDays ?? DEFAULT_REMINDER_LEAD_DAYS,
      ),
      cycleDayReminders: normalizeCycleDayReminders(profile.cycleDayReminders),
    },
    trackingValues: {
      trackBBT: profile.trackBBT,
      trackBBTDetails: profile.trackBBTDetails === true,
      temperatureUnit: profile.temperatureUnit,
      trackCervicalMucus: profile.trackCervicalMucus,
      trackLHTest: profile.trackLHTest === true,
      hideSexChip: profile.hideSexChip,
      hideNotes: profile.hideNotes === true,
      hideCycleFactors: profile.hideCycleFactors === true,
      showHistoricalPhases: profile.showHistoricalPhases === true,
    },
    symptomRecords,
    exportState,
  };
}

export function buildSettingsSymptomsState(
  symptomRecords: readonly SymptomRecord[],
): SettingsSymptomsState {
  return splitCustomSymptoms(symptomRecords);
}

export function extractPersistedCycleValues(
  profile: LoadedSettingsState["profile"],
): LoadedSettingsState["cycleValues"] {
  return {
    lastPeriodStart: profile.lastPeriodStart,
    cycleLength: profile.cycleLength,
    periodLength: profile.periodLength,
    autoPeriodFill: profile.autoPeriodFill,
    irregularCycle: profile.irregularCycle,
    unpredictableCycle: profile.unpredictableCycle,
    ageGroup: normalizeAgeGroup(profile.ageGroup),
    usageGoal: profile.usageGoal,
  };
}

export function extractPersistedTrackingValues(
  profile: LoadedSettingsState["profile"],
): LoadedSettingsState["trackingValues"] {
  return {
    trackBBT: profile.trackBBT,
    trackBBTDetails: profile.trackBBTDetails === true,
    temperatureUnit: profile.temperatureUnit,
    trackCervicalMucus: profile.trackCervicalMucus,
    trackLHTest: profile.trackLHTest === true,
    hideSexChip: profile.hideSexChip,
    hideNotes: profile.hideNotes === true,
    hideCycleFactors: profile.hideCycleFactors === true,
    showHistoricalPhases: profile.showHistoricalPhases === true,
  };
}

export function extractPersistedReminderValues(
  profile: LoadedSettingsState["profile"],
): LoadedSettingsState["reminderValues"] {
  return {
    dailyLogReminderEnabled: profile.dailyLogReminderEnabled === true,
    upcomingPeriodReminderEnabled: profile.upcomingPeriodReminderEnabled === true,
    fertileWindowReminderEnabled: profile.fertileWindowReminderEnabled === true,
    reminderTime: profile.reminderTime ?? DEFAULT_REMINDER_TIME,
    reminderLeadDays: clampReminderLeadDays(
      profile.reminderLeadDays ?? DEFAULT_REMINDER_LEAD_DAYS,
    ),
    cycleDayReminders: normalizeCycleDayReminders(profile.cycleDayReminders),
  };
}

export function extractPersistedInterfaceValues(
  profile: LoadedSettingsState["profile"],
): LoadedSettingsState["interfaceValues"] {
  return {
    languageOverride: profile.languageOverride,
    themeOverride: profile.themeOverride,
    firstDayOfWeek: normalizeWeekStartDay(profile.firstDayOfWeek),
    screenCaptureProtectionEnabled: resolveScreenCaptureProtectionEnabled(
      profile.screenCaptureProtectionEnabled,
    ),
    ...resolveCycleViews(profile.showCycleRing, profile.showCycleRibbon),
  };
}

export function areCycleSettingsEqual(
  left: LoadedSettingsState["cycleValues"],
  right: LoadedSettingsState["cycleValues"],
): boolean {
  return (
    left.lastPeriodStart === right.lastPeriodStart &&
    left.cycleLength === right.cycleLength &&
    left.periodLength === right.periodLength &&
    left.autoPeriodFill === right.autoPeriodFill &&
    left.irregularCycle === right.irregularCycle &&
    left.unpredictableCycle === right.unpredictableCycle &&
    left.ageGroup === right.ageGroup &&
    left.usageGoal === right.usageGoal
  );
}

export function areTrackingSettingsEqual(
  left: LoadedSettingsState["trackingValues"],
  right: LoadedSettingsState["trackingValues"],
): boolean {
  return (
    left.trackBBT === right.trackBBT &&
    left.trackBBTDetails === right.trackBBTDetails &&
    left.temperatureUnit === right.temperatureUnit &&
    left.trackCervicalMucus === right.trackCervicalMucus &&
    left.trackLHTest === right.trackLHTest &&
    left.hideSexChip === right.hideSexChip &&
    left.hideNotes === right.hideNotes &&
    left.hideCycleFactors === right.hideCycleFactors &&
    left.showHistoricalPhases === right.showHistoricalPhases
  );
}

export function areReminderSettingsEqual(
  left: LoadedSettingsState["reminderValues"],
  right: LoadedSettingsState["reminderValues"],
): boolean {
  return (
    left.dailyLogReminderEnabled === right.dailyLogReminderEnabled &&
    left.upcomingPeriodReminderEnabled === right.upcomingPeriodReminderEnabled &&
    left.fertileWindowReminderEnabled === right.fertileWindowReminderEnabled &&
    left.reminderTime === right.reminderTime &&
    left.reminderLeadDays === right.reminderLeadDays &&
    areCycleDayRemindersEqual(left.cycleDayReminders, right.cycleDayReminders)
  );
}

export function areInterfaceSettingsEqual(
  left: LoadedSettingsState["interfaceValues"],
  right: LoadedSettingsState["interfaceValues"],
): boolean {
  return (
    left.languageOverride === right.languageOverride &&
    left.themeOverride === right.themeOverride &&
    left.screenCaptureProtectionEnabled === right.screenCaptureProtectionEnabled &&
    left.firstDayOfWeek === right.firstDayOfWeek &&
    left.showCycleRing === right.showCycleRing &&
    left.showCycleRibbon === right.showCycleRibbon
  );
}

// The settings after a save, on top of whatever was changed while it ran.
// `submitted` holds the values the save took: a field still showing its
// submitted value takes the saved one, a field changed since keeps the change
// and stays unsaved. Sections that were not saved are left as they are.
export function mergeSavedSettingsState(
  current: LoadedSettingsState,
  submitted: LoadedSettingsState,
  saved: LoadedSettingsState,
  savedSections: SettingsSavedSections,
): LoadedSettingsState {
  // An unsaved section took nothing, so only its untouched fields follow the
  // stored profile.
  const untouched = revertLoadedSettingsDraftValues(submitted);
  const taken = (isSaved: boolean) => (isSaved ? submitted : untouched);
  return {
    ...current,
    profile: saved.profile,
    cycleValues: mergeSavedValues(
      current.cycleValues,
      taken(savedSections.cycle).cycleValues,
      saved.cycleValues,
    ),
    interfaceValues: mergeSavedValues(
      current.interfaceValues,
      taken(savedSections.interface).interfaceValues,
      saved.interfaceValues,
    ),
    reminderValues: mergeSavedValues(
      current.reminderValues,
      taken(savedSections.reminders).reminderValues,
      saved.reminderValues,
    ),
    trackingValues: mergeSavedValues(
      current.trackingValues,
      taken(savedSections.tracking).trackingValues,
      saved.trackingValues,
    ),
  };
}

export type SettingsSavedSections = {
  cycle: boolean;
  interface: boolean;
  reminders: boolean;
  tracking: boolean;
};

// A reload of the settings under changes that are not saved yet: everything
// follows storage except the fields changed on the screen. A start typed over
// one that storage no longer holds follows storage too: saved, it would move a
// start the person has not seen.
export function mergeReloadedSettingsState(
  current: LoadedSettingsState,
  loaded: LoadedSettingsState,
): LoadedSettingsState {
  const { cycleValues, interfaceValues, reminderValues, trackingValues } =
    mergeSavedSettingsState(current, current, loaded, {
      cycle: false,
      interface: false,
      reminders: false,
      tracking: false,
    });
  if (loaded.profile.lastPeriodStart !== current.profile.lastPeriodStart) {
    cycleValues.lastPeriodStart = loaded.cycleValues.lastPeriodStart;
  }
  return { ...loaded, cycleValues, interfaceValues, reminderValues, trackingValues };
}

function mergeSavedValues<Values extends object>(
  current: Values,
  submitted: Values,
  saved: Values,
): Values {
  return { ...saved, ...changedFields(current, submitted) };
}

// The fields of `values` that differ from `base`. A list is one field.
export function changedFields<Values extends object>(
  values: Values,
  base: { [Field in keyof Values]?: unknown },
): Partial<Values> {
  const changes: Partial<Values> = {};
  for (const field of Object.keys(values) as (keyof Values)[]) {
    if (JSON.stringify(values[field]) !== JSON.stringify(base[field])) {
      changes[field] = values[field];
    }
  }
  return changes;
}

export function buildSettingsDirtyState(
  state: LoadedSettingsState | null,
): SettingsDirtyState {
  if (!state) {
    return {
      isCycleDirty: false,
      isReminderDirty: false,
      isTrackingDirty: false,
      isInterfaceDirty: false,
      hasUnsavedSettingsChanges: false,
    };
  }

  const isCycleDirty = !areCycleSettingsEqual(
    state.cycleValues,
    extractPersistedCycleValues(state.profile),
  );
  const isReminderDirty = !areReminderSettingsEqual(
    state.reminderValues,
    extractPersistedReminderValues(state.profile),
  );
  const isTrackingDirty = !areTrackingSettingsEqual(
    state.trackingValues,
    extractPersistedTrackingValues(state.profile),
  );
  const isInterfaceDirty = !areInterfaceSettingsEqual(
    state.interfaceValues,
    extractPersistedInterfaceValues(state.profile),
  );

  return {
    isCycleDirty,
    isReminderDirty,
    isTrackingDirty,
    isInterfaceDirty,
    hasUnsavedSettingsChanges:
      isCycleDirty || isReminderDirty || isTrackingDirty || isInterfaceDirty,
  };
}

export function revertLoadedSettingsDraftValues(
  state: LoadedSettingsState,
): LoadedSettingsState {
  return {
    ...state,
    cycleValues: extractPersistedCycleValues(state.profile),
    reminderValues: extractPersistedReminderValues(state.profile),
    trackingValues: extractPersistedTrackingValues(state.profile),
    interfaceValues: extractPersistedInterfaceValues(state.profile),
  };
}

export function buildSettingsSyncSummary(
  state: Pick<
    LoadedSettingsState,
    | "hasStoredSyncSecrets"
    | "hasSyncSession"
    | "managedPremiumAccess"
    | "syncCapabilities"
    | "syncPreferences"
  >,
  viewData: SettingsViewData["account"],
): SettingsSyncSummaryViewData {
  const isManaged = state.syncPreferences.mode === "managed";

  let statusMessage = viewData.stateMissing;
  let statusTone: SettingsSyncSummaryViewData["statusTone"] = "info";

  if (state.hasStoredSyncSecrets) {
    statusMessage = viewData.connectionMissing;

    if (state.hasSyncSession) {
      if (isManaged) {
        if (state.managedPremiumAccess.planStatus === "unknown") {
          statusMessage = viewData.planCheckFailed;
        } else if (state.managedPremiumAccess.planStatus === "active") {
          const syncEnabled = state.syncCapabilities?.syncEnabled;
          if (syncEnabled === true) {
            statusMessage = viewData.planActive;
            statusTone = "success";
          } else {
            statusMessage =
              syncEnabled === false
                ? viewData.status.syncNotIncluded
                : viewData.planCheckFailed;
          }
        } else {
          statusMessage = viewData.planInactive;
        }
      } else {
        statusMessage = viewData.status.connected;
        statusTone = "success";
      }
    }
  }

  return {
    title: viewData.title,
    statusMessage,
    statusTone,
  };
}

// Assemble the hub navigation rows from the section copy that already exists —
// the route split reuses each section's own title (and subtitle where the
// section has one).
export function buildSettingsHubNavigation(
  viewData: SettingsViewData,
): Record<SettingsHubSectionKey, SettingsHubNavigationRow> {
  return {
    cycle: {
      key: "cycle",
      title: viewData.cycle.title,
      description: viewData.cycle.subtitle,
    },
    symptoms: {
      key: "symptoms",
      title: viewData.symptoms.title,
      description: viewData.symptoms.subtitle,
    },
    tracking: {
      key: "tracking",
      title: viewData.tracking.title,
      description: viewData.tracking.subtitle,
    },
    reminders: {
      key: "reminders",
      title: viewData.reminders.title,
      description: viewData.reminders.subtitle,
    },
    interface: {
      key: "interface",
      title: viewData.interface.title,
      description: viewData.interface.subtitle,
    },
    data: {
      key: "data",
      title: viewData.export.title,
      description: viewData.export.subtitle,
    },
    import: {
      key: "import",
      title: viewData.import.title,
      description: viewData.import.subtitle,
    },
    danger: {
      key: "danger",
      title: viewData.danger.title,
      description: viewData.danger.subtitle,
    },
  };
}

// Hub entry to the pregnancy / postpartum manage screen, always shown: it
// manages saved data, or with nothing saved leads to the postpartum start from
// a birth date. It reads no entitlement — the manage screen gates the start —
// so managing or deleting saved data never depends on the module unlock.
export function buildSettingsPregnancyManageRow(
  language: string,
  hasData: boolean,
): Pick<SettingsHubNavigationRow, "title" | "description"> {
  const copy = getPregnancyEndCopy(language);
  return {
    title: copy.manage.hubTitle,
    description: hasData ? copy.manage.hubDescription : copy.manage.hubDescriptionStart,
  };
}

export function resolveSettingsPredictionMode(
  cycleValues: Pick<CycleSettingsValues, "irregularCycle" | "unpredictableCycle">,
): PredictionMode {
  return resolvePredictionMode(cycleValues);
}

export function buildSettingsCycleGuidance(cycleValues: CycleSettingsValues) {
  return buildCycleGuidanceState(cycleValues.cycleLength, cycleValues.periodLength);
}

export function buildSettingsExportSectionPresentationState(
  state: Pick<
    LoadedSettingsState,
    | "exportState"
    | "hasSyncSession"
    | "managedPremiumAccess"
    | "syncPreferences"
  >,
  viewData: SettingsViewData["export"],
  platformOS: string,
): SettingsExportSectionPresentationState {
  const pdfAccess = resolvePDFExportAccessState({
    hasSyncSession: state.hasSyncSession,
    managedDoctorPDFAllowed: state.managedPremiumAccess.doctorPDF,
    syncMode: state.syncPreferences.mode,
  });

  return {
    hasAnyData: state.exportState.availableSummary.hasData,
    summaryRangeLabel: buildSummaryRangeLabel(
      viewData.summaryRangeTemplate,
      viewData.summaryRangeEmpty,
      state.exportState,
    ),
    summaryTotalLabel: formatTemplate(viewData.summaryTotalTemplate, [
      String(state.exportState.summary.totalEntries),
    ]),
    supportsNativeDatePicker: platformOS !== "web",
    canExportPDF: pdfAccess.enabled,
    pdfHint:
      pdfAccess.reason === "cloud_only"
        ? viewData.pdfCloudOnlyHint
        : pdfAccess.reason === "plan_required"
          ? viewData.pdfPlanHint
          : "",
  };
}

export type SettingsImportPreviewViewData = {
  detailLines: string[];
  profileLine: string;
  nothingNewLine: string;
  canConfirm: boolean;
  // Label of the reminder opt-in, or "" when the backup restores none.
  remindersOptInLabel: string;
  // Label of the settings opt-in, or "" when the backup has none on offer.
  settingsOptInLabel: string;
};

function resolveImportedDayLogRange(dayLogs: readonly unknown[] | undefined): {
  rangeFrom: string;
  rangeTo: string;
} {
  let rangeFrom = "";
  let rangeTo = "";
  for (const entry of dayLogs ?? []) {
    const rawDate =
      typeof entry === "object" && entry !== null
        ? (entry as { date?: unknown }).date
        : undefined;
    const date = typeof rawDate === "string" ? rawDate.trim() : "";
    if (!isCalendarDate(date)) {
      continue;
    }
    if (!rangeFrom || date < rangeFrom) {
      rangeFrom = date;
    }
    if (!rangeTo || date > rangeTo) {
      rangeTo = date;
    }
  }
  return { rangeFrom, rangeTo };
}

// Assemble the localized preview lines for the two-phase import flow: what the
// backup contains and exactly what confirming will add. Values coming from the
// (user-picked, untrusted) envelope are validated before display so a
// tampered file cannot inject arbitrary strings into the preview.
export function buildSettingsImportPreviewViewData(
  envelope: ExportBackupEnvelope,
  outcome: ImportOutcome,
  viewData: SettingsViewData["import"],
  locale: string,
  restoreReminders = false,
  takeSettings = false,
): SettingsImportPreviewViewData {
  const detailLines: string[] = [];

  const createdAt =
    typeof envelope.exportedAt === "string" ? new Date(envelope.exportedAt) : null;
  if (createdAt && !Number.isNaN(createdAt.getTime())) {
    detailLines.push(
      formatTemplate(viewData.previewCreatedTemplate, [
        formatSettingsLastSync(envelope.exportedAt, locale),
      ]),
    );
  }

  // The range is read from the day logs themselves, never from the file's own
  // summary block, which an edited file can set to anything.
  const { rangeFrom, rangeTo } = resolveImportedDayLogRange(envelope.dayLogs);
  if (rangeFrom && rangeTo) {
    detailLines.push(
      formatTemplate(viewData.previewRangeTemplate, [rangeFrom, rangeTo]),
    );
  }

  detailLines.push(
    formatTemplate(viewData.previewTotalTemplate, [
      String(envelope.dayLogs?.length ?? 0),
    ]),
  );
  detailLines.push(
    formatTemplate(viewData.previewAddTemplate, [String(outcome.dayLogsAdded)]),
  );
  if (outcome.dayLogsSkipped > 0) {
    detailLines.push(
      formatTemplate(viewData.previewSkipTemplate, [
        String(outcome.dayLogsSkipped),
      ]),
    );
  }
  if (outcome.dayLogsRejected > 0) {
    detailLines.push(
      formatTemplate(viewData.previewRejectTemplate, [
        String(outcome.dayLogsRejected),
      ]),
    );
  }
  if (outcome.dayLogsUnrecognized > 0) {
    detailLines.push(
      formatTemplate(viewData.previewUnrecognizedTemplate, [
        String(outcome.dayLogsUnrecognized),
      ]),
    );
  }
  if (outcome.symptomsAdded > 0) {
    detailLines.push(
      formatTemplate(viewData.previewSymptomsTemplate, [
        String(outcome.symptomsAdded),
      ]),
    );
  }
  if (outcome.symptomsOverLimit > 0) {
    detailLines.push(
      formatTemplate(viewData.previewSymptomsOverLimitTemplate, [
        String(outcome.symptomsOverLimit),
      ]),
    );
  }

  // Pregnancy-mode collections(formatVersion 2). Each row appears only
  // when its count is positive, so a v1 file's preview renders exactly as it
  // did before these collections existed.
  if (outcome.pregnanciesAdded > 0) {
    detailLines.push(
      formatTemplate(viewData.previewPregnanciesTemplate, [
        String(outcome.pregnanciesAdded),
      ]),
    );
  }
  if (outcome.kickSessionsAdded > 0) {
    detailLines.push(
      formatTemplate(viewData.previewKickSessionsTemplate, [
        String(outcome.kickSessionsAdded),
      ]),
    );
  }
  if (outcome.contractionSessionsAdded > 0) {
    detailLines.push(
      formatTemplate(viewData.previewContractionSessionsTemplate, [
        String(outcome.contractionSessionsAdded),
      ]),
    );
  }

  // Postpartum records + screening responses(formatVersion 3). Same
  // "row only when the count is positive" rule as the pregnancy-mode rows above,
  // so a v1/v2 file's preview stays byte-identical to before these collections
  // existed. The screening row reports only a COUNT of new check-ins — never a
  // score, band, or self-harm signal (the most sensitive class never surfaces
  // its answers in a settings preview).
  if (outcome.postpartumRecordsAdded > 0) {
    detailLines.push(
      formatTemplate(viewData.previewPostpartumRecordsTemplate, [
        String(outcome.postpartumRecordsAdded),
      ]),
    );
  }
  if (outcome.screeningResponsesAdded > 0) {
    detailLines.push(
      formatTemplate(viewData.previewScreeningResponsesTemplate, [
        String(outcome.screeningResponsesAdded),
      ]),
    );
  }
  // Includes identical check-ins merged by content, so a restore that adds
  // fewer check-ins than the file holds says why.
  if (outcome.screeningResponsesSkipped > 0) {
    detailLines.push(
      formatTemplate(viewData.previewScreeningResponsesSkippedTemplate, [
        String(outcome.screeningResponsesSkipped),
      ]),
    );
  }

  detailLines.push(...buildImportLeftOutLines(outcome, viewData));

  // The pregnancy-mode + postpartum/screening counts participate in hasChanges so a v2/v3 backup
  // whose only new content is one of these collections can actually be
  // confirmed — otherwise the preview would list rows to add while
  // simultaneously claiming "nothing new" with a disabled confirm button.
  // The outcome is previewed without reminders; opting in restores the
  // profile even when its reminders are its only non-default settings. A device
  // that was set up keeps its profile and only fills in what is chosen.
  const remindersTaken = restoreReminders && outcome.reminderSettingsAvailable;
  const settingsTaken = takeSettings && outcome.settingsOnOffer;
  const profileRestored =
    outcome.profileRestored || (remindersTaken && !outcome.deviceHasSettings);
  const hasChanges =
    outcome.dayLogsAdded > 0 ||
    outcome.symptomsAdded > 0 ||
    profileRestored ||
    remindersTaken ||
    settingsTaken ||
    outcome.pregnanciesAdded > 0 ||
    outcome.kickSessionsAdded > 0 ||
    outcome.contractionSessionsAdded > 0 ||
    outcome.postpartumRecordsAdded > 0 ||
    outcome.screeningResponsesAdded > 0;

  // Someone else's name and number: named before it is stored.
  if (outcome.crisisContact && (profileRestored || settingsTaken)) {
    detailLines.push(
      formatTemplate(viewData.previewCrisisContactTemplate, [outcome.crisisContact]),
    );
  }

  return {
    detailLines,
    profileLine: resolveImportProfileLine(
      { profileRestored, remindersTaken, settingsTaken },
      outcome,
      viewData,
    ),
    nothingNewLine: hasChanges
      ? ""
      : isPartOfBackupLeftOut(outcome) ||
          outcome.settingsOnOffer ||
          outcome.reminderSettingsAvailable
        ? viewData.previewNothingToAdd
        : viewData.previewNothingNew,
    canConfirm: hasChanges,
    remindersOptInLabel: outcome.reminderSettingsAvailable
      ? viewData.previewRemindersOptIn
      : "",
    settingsOptInLabel: outcome.settingsOnOffer ? viewData.previewSettingsOptIn : "",
  };
}

function resolveImportProfileLine(
  applied: { profileRestored: boolean; remindersTaken: boolean; settingsTaken: boolean },
  outcome: ImportOutcome,
  viewData: SettingsViewData["import"],
): string {
  if (applied.profileRestored) {
    return viewData.previewProfileRestore;
  }
  if (applied.settingsTaken) {
    return viewData.previewSettingsTaken;
  }
  if (outcome.settingsOnOffer) {
    return viewData.previewSettingsOffered;
  }
  // The reminder switch already says what changes.
  return applied.remindersTaken ? "" : viewData.previewProfileKept;
}

function buildImportLeftOutLines(
  outcome: ImportOutcome,
  viewData: SettingsViewData["import"],
): string[] {
  return [
    ...(outcome.cycleStartsLeftOut > 0
      ? [
          formatTemplate(viewData.previewStartsLeftOutTemplate, [
            String(outcome.cycleStartsLeftOut),
          ]),
        ]
      : []),
    ...(outcome.recordsLeftOut > 0
      ? [
          formatTemplate(viewData.previewRecordsLeftOutTemplate, [
            String(outcome.recordsLeftOut),
          ]),
        ]
      : []),
  ];
}

// Whether the file holds something the device neither has nor gets. Settings and
// reminders that the person can choose to take are not such a part.
export function isPartOfBackupLeftOut(outcome: ImportOutcome): boolean {
  return (
    outcome.dayLogsRejected > 0 ||
    outcome.dayLogsUnrecognized > 0 ||
    outcome.symptomsOverLimit > 0 ||
    outcome.cycleStartsLeftOut > 0 ||
    outcome.recordsLeftOut > 0 ||
    outcome.screeningResponsesUnreadable > 0
  );
}

export function buildSettingsImportResultMessage(
  outcome: ImportOutcome,
  viewData: SettingsViewData["import"],
): string {
  const base = formatTemplate(
    outcome.dayLogsAdded === 1
      ? viewData.successTemplateOne
      : viewData.successTemplate,
    [
      String(outcome.dayLogsAdded),
      String(outcome.dayLogsSkipped),
      String(outcome.dayLogsRejected),
    ],
  );

  const notes = [
    base,
    ...(outcome.profileRestored ? [viewData.successProfileNote] : []),
    ...(outcome.settingsTaken ? [viewData.successSettingsNote] : []),
    ...(outcome.dayLogsUnrecognized > 0
      ? [
          formatTemplate(viewData.previewUnrecognizedTemplate, [
            String(outcome.dayLogsUnrecognized),
          ]),
        ]
      : []),
    ...(outcome.symptomsOverLimit > 0
      ? [
          formatTemplate(viewData.previewSymptomsOverLimitTemplate, [
            String(outcome.symptomsOverLimit),
          ]),
        ]
      : []),
    ...(outcome.screeningResponsesSkipped > 0
      ? [
          formatTemplate(viewData.previewScreeningResponsesSkippedTemplate, [
            String(outcome.screeningResponsesSkipped),
          ]),
        ]
      : []),
    ...buildImportLeftOutLines(outcome, viewData),
  ];
  return notes.join(" ");
}

export function buildSettingsFlowPresentationState(
  state: LoadedSettingsState,
  viewData: SettingsViewData,
  locale: string,
  now: Date,
  platformOS: string,
  exportDatePickerTarget: "from" | "to" | null,
): SettingsFlowPresentationState {
  const selectedDate = state.cycleValues.lastPeriodStart
    ? parseLocalDate(state.cycleValues.lastPeriodStart)
    : null;

  return {
    cyclePickerMaximumDate:
      parseLocalDate(viewData.cycle.dateBounds.maxDate) ?? undefined,
    cyclePickerMinimumDate:
      parseLocalDate(viewData.cycle.dateBounds.minDate) ?? undefined,
    cyclePickerValue:
      selectedDate ??
      parseLocalDate(viewData.cycle.dateBounds.maxDate) ??
      now,
    displayedCycleStartDate: selectedDate
      ? formatLongDate(selectedDate, locale)
      : viewData.common.notSet,
    exportPickerMaximumDate:
      parseLocalDate(state.exportState.bounds.maxDate ?? "") ?? undefined,
    exportPickerMinimumDate:
      parseLocalDate(state.exportState.bounds.minDate ?? "") ?? undefined,
    exportPickerValue: resolveExportDatePickerValue(
      state,
      exportDatePickerTarget,
      now,
    ),
    exportSection: buildSettingsExportSectionPresentationState(
      state,
      viewData.export,
      platformOS,
    ),
    predictionMode: resolveSettingsPredictionMode(state.cycleValues),
    symptomsState: buildSettingsSymptomsState(state.symptomRecords),
  };
}

export function formatSettingsLastSync(value: string, locale?: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function buildSummaryRangeLabel(
  template: string,
  emptyTemplate: string,
  exportState: LoadedExportState,
): string {
  const fromValue = resolveSummaryDateValue(
    exportState.values.fromDate,
    exportState.summary.dateFrom,
  );
  const toValue = resolveSummaryDateValue(
    exportState.values.toDate,
    exportState.summary.dateTo,
  );
  if (!fromValue || !toValue) {
    return emptyTemplate;
  }

  return formatTemplate(template, [
    keepDateTogether(fromValue),
    keepDateTogether(toValue),
  ]);
}

// U+2060 WORD JOINER beside each hyphen stops a narrow line from breaking
// inside a date ("2026-05-15 to 2026-" / "12-06"); it is invisible.
function keepDateTogether(value: string): string {
  return value.replace(/-/g, "⁠-⁠");
}

function resolveSummaryDateValue(
  draftValue: string,
  fallbackValue: string | null,
): string | null {
  const normalizedDraftValue = String(draftValue ?? "").trim();
  if (normalizedDraftValue.length === 0) {
    return fallbackValue;
  }

  const parsedDraftValue = parseLocalDate(normalizedDraftValue);
  if (
    !parsedDraftValue ||
    formatLocalDate(parsedDraftValue) !== normalizedDraftValue
  ) {
    return null;
  }

  return normalizedDraftValue;
}

export function formatRestoredStatus(
  status: { restored: string; restoredLeftOutTemplate: string },
  entriesLeftOut: number,
): string {
  if (entriesLeftOut === 0) {
    return status.restored;
  }
  return `${status.restored} ${formatTemplate(status.restoredLeftOutTemplate, [
    String(entriesLeftOut),
  ])}`;
}

function formatTemplate(template: string, values: string[]): string {
  let index = 0;
  return String(template).replace(/%[sd]/g, () => {
    const value = index < values.length ? values[index] ?? "" : "";
    index += 1;
    return value;
  });
}

function formatLongDate(value: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(value);
}

function resolveExportDatePickerValue(
  state: LoadedSettingsState,
  target: "from" | "to" | null,
  fallback: Date,
): Date {
  if (target === "from") {
    return (
      parseLocalDate(state.exportState.values.fromDate) ??
      parseLocalDate(state.exportState.bounds.minDate ?? "") ??
      fallback
    );
  }
  if (target === "to") {
    return (
      parseLocalDate(state.exportState.values.toDate) ??
      parseLocalDate(state.exportState.bounds.maxDate ?? "") ??
      fallback
    );
  }

  return (
    parseLocalDate(state.exportState.bounds.maxDate ?? "") ??
    parseLocalDate(state.exportState.bounds.minDate ?? "") ??
    fallback
  );
}
