import type { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import {
  Platform,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type {
  CycleDayReminder,
  InterfaceLanguage,
  PredictionMode,
  ThemePreference,
  WeekStartDay,
  CycleViewKey,
} from "../../models/profile";
import type { SymptomID } from "../../models/symptom";
import type { SymptomDraftValues } from "../../services/symptom-policy";
import {
  buildSettingsFlowPresentationState,
  buildSettingsHubNavigation,
  buildSettingsImportPreviewViewData,
  type LoadedSettingsState,
  type buildSettingsPregnancyManageRow,
  type SettingsHubSectionKey,
  type SettingsSyncSummaryViewData,
  type SettingsViewData,
} from "../../services/settings-view-service";
import { AppButton } from "../components/AppButton";
import { AppScreenSurface } from "../components/AppScreenSurface";
import { InlineBackButton } from "../components/InlineBackButton";
import { SettingsDangerZoneSection } from "../components/SettingsDangerZoneSection";
import { SettingsExportSection } from "../components/SettingsExportSection";
import { SettingsImportSection } from "../components/SettingsImportSection";
import { SettingsInterfaceSection } from "../components/SettingsInterfaceSection";
import { ScreenTopBar } from "../components/ScreenTopBar";
import { SettingsSymptomsSection } from "../components/SettingsSymptomsSection";
import { resolveBottomContentPadding } from "../layout/bottom-content-padding";
import { LockAwareDateTimePicker } from "../navigation/LockAwareDateTimePicker";
import { useThemedStyles } from "../theme/useThemedStyles";
import { SettingsCycleSection } from "./settings/SettingsCycleSection";
import {
  SettingsAppLockSection,
  type SettingsAppLockSectionProps,
} from "./settings/SettingsAppLockSection";
import { SettingsHubIndexCard } from "./settings/SettingsHubIndexCard";
import { SettingsRemindersSection } from "./settings/SettingsRemindersSection";
import { createSettingsFlowStyles } from "./settings/settings-flow-styles";
import type { PendingImportPreview } from "./settings/settings-screen-import-actions";
import { SettingsTrackingSection } from "./settings/SettingsTrackingSection";

// "hub" is the settings tab root (the section index); every other value is
// one section living on its own route under /settings/*.
export type SettingsScreenSection = "hub" | SettingsHubSectionKey;

// Sections whose fields participate in the pending-save dirty state; each of
// their screens renders the same save action the combined screen had.
const EDITABLE_SETTINGS_SECTIONS: readonly SettingsScreenSection[] = [
  "cycle",
  "tracking",
  "reminders",
  "interface",
];

// From this width the index stays beside the open section.
const WIDE_SETTINGS_MIN_WIDTH = 900;

export type SettingsFlowScreenProps = {
  // Null where the device has no system prompt (web).
  appLock?: SettingsAppLockSectionProps | null;
  section: SettingsScreenSection;
  onBackToSettingsHub: () => void;
  onOpenSettingsSection: (sectionKey: SettingsHubSectionKey) => void;
  createSymptomDraft: SymptomDraftValues;
  createSymptomErrorMessage: string;
  createSymptomStatusMessage: string;
  clearDataConfirmationValue: string;
  clearDataErrorMessage: string;
  clearDataStatusMessage: string;
  cycleDateInputValue: string;
  cycleGuidance: {
    adjusted: boolean;
    invalid: boolean;
    cycleLong: boolean;
    cycleShort: boolean;
    periodLong: boolean;
  };
  cycleErrorMessage: string;
  cycleStatusMessage: string;
  exportErrorMessage: string;
  exportStatusMessage: string;
  hasUnsavedSettingsChanges: boolean;
  importErrorMessage: string;
  importStatusMessage: string;
  importStatusTone: "success" | "info";
  interfaceErrorMessage: string;
  interfaceStatusMessage: string;
  isClearingData: boolean;
  includeCycleSummaries: boolean;
  isExporting: boolean;
  isImporting: boolean;
  isSavingSettings: boolean;
  locale: string;
  now: Date;
  onAgeGroupSelect: (value: LoadedSettingsState["cycleValues"]["ageGroup"]) => void;
  onArchiveSymptom: (symptomID: SymptomID) => void | Promise<void>;
  onAutoPeriodFillChange: (value: boolean) => void;
  onClearAllData: () => void | Promise<void>;
  onClearDataConfirmationChange: (value: string) => void;
  onClearLastPeriodStart: () => void;
  onCreateSymptom: () => void | Promise<void>;
  onCreateSymptomDraftChange: (updates: Partial<SymptomDraftValues>) => void;
  onCycleLengthChange: (value: number) => void;
  onCycleDateInputChange: (value: string) => void;
  onDatePickerCancel: () => void;
  onDatePickerChange: (event: DateTimePickerEvent, value: Date | undefined) => void;
  onDatePickerConfirm: () => void;
  onDatePickerToggle: () => void;
  onExportCSV: () => void | Promise<void>;
  onExportDatePickerChange: (
    event: DateTimePickerEvent,
    value: Date | undefined,
  ) => void;
  onExportFromDateChange: (value: string) => void;
  onExportFromDatePress: () => void;
  onExportCycles: () => void | Promise<void>;
  onExportIncludeCyclesChange: (value: boolean) => void;
  onExportJSON: () => void | Promise<void>;
  onExportPDF: () => void | Promise<void>;
  onExportPresetSelect: (value: "all" | "30" | "90" | "365") => void;
  onExportToDateChange: (value: string) => void;
  onExportToDatePress: () => void;
  onCycleDayRemindersChange: (rules: CycleDayReminder[]) => void;
  onDailyLogReminderChange: (value: boolean) => void;
  onFertileWindowReminderChange: (value: boolean) => void;
  onHideNotesChange: (value: boolean) => void;
  onShowHistoricalPhasesChange: (value: boolean) => void;
  onHideCycleFactorsChange: (value: boolean) => void;
  onHideSexChipChange: (value: boolean) => void;
  onImportCancel: () => void;
  onImportConfirm: () => void | Promise<void>;
  onImportPickFile: () => void | Promise<void>;
  onImportRestoreRemindersChange: (value: boolean) => void;
  onImportTakeSettingsChange: (value: boolean) => void;
  onInterfaceLanguageSelect: (value: InterfaceLanguage) => void;
  onInterfaceThemeSelect: (value: ThemePreference) => void;
  onInterfaceFirstDayOfWeekSelect: (value: WeekStartDay) => void;
  onScreenCaptureProtectionChange: (value: boolean) => void;
  onCycleViewToggle: (value: CycleViewKey) => void;
  onOpenBackupSync: () => void | Promise<void>;
  onOpenPrivacyNotice: () => void | Promise<void>;
  onOpenAbout: () => void;
  onOpenPregnancyManage: () => void;
  onPeriodLengthChange: (value: number) => void;
  onPredictionModeSelect: (value: PredictionMode) => void;
  onRestoreSymptom: (symptomID: SymptomID) => void | Promise<void>;
  onReminderLeadDaysChange: (value: number) => void;
  onReminderTimeChange: (value: string) => void;
  onSavePendingSettings: () => void | Promise<void>;
  onSymptomDraftChange: (
    symptomID: SymptomID,
    updates: Partial<SymptomDraftValues>,
  ) => void;
  onTemperatureUnitSelect: (
    value: LoadedSettingsState["trackingValues"]["temperatureUnit"],
  ) => void;
  onTrackBBTChange: (value: boolean) => void;
  onTrackBBTDetailsChange: (value: boolean) => void;
  onTrackCervicalMucusChange: (value: boolean) => void;
  onTrackLHTestChange: (value: boolean) => void;
  onUpcomingPeriodReminderChange: (value: boolean) => void;
  onUpdateSymptom: (symptomID: SymptomID) => void | Promise<void>;
  onUsageGoalSelect: (value: LoadedSettingsState["cycleValues"]["usageGoal"]) => void;
  pendingImportPreview: PendingImportPreview | null;
  // Null hides the hub row (no pregnancy, postpartum or check-in data saved).
  pregnancyManageRow: ReturnType<typeof buildSettingsPregnancyManageRow> | null;
  reminderStatusMessage: string;
  reminderStatusTone: "success" | "error" | "info";
  rowSymptomDrafts: Record<string, SymptomDraftValues>;
  rowSymptomErrorMessages: Record<string, string>;
  rowSymptomStatusMessages: Record<string, string>;
  showDatePicker: boolean;
  showExportDatePicker: "from" | "to" | null;
  state: LoadedSettingsState;
  syncSummary: SettingsSyncSummaryViewData;
  topBar: {
    isDarkTheme: boolean;
    onToggleTheme: () => void | Promise<void>;
    toggleLabel: string;
  };
  trackingStatusMessage: string;
  trackingStatusTone: "success" | "error";
  viewData: SettingsViewData;
};

export function SettingsFlowScreen({
  appLock,
  section,
  onBackToSettingsHub,
  onOpenSettingsSection,
  createSymptomDraft,
  createSymptomErrorMessage,
  createSymptomStatusMessage,
  clearDataConfirmationValue,
  clearDataErrorMessage,
  clearDataStatusMessage,
  cycleDateInputValue,
  cycleGuidance,
  cycleErrorMessage,
  cycleStatusMessage,
  exportErrorMessage,
  exportStatusMessage,
  hasUnsavedSettingsChanges,
  importErrorMessage,
  importStatusMessage,
  importStatusTone,
  interfaceErrorMessage,
  interfaceStatusMessage,
  isClearingData,
  includeCycleSummaries,
  isExporting,
  isImporting,
  isSavingSettings,
  locale,
  now,
  onAgeGroupSelect,
  onArchiveSymptom,
  onAutoPeriodFillChange,
  onClearAllData,
  onClearDataConfirmationChange,
  onClearLastPeriodStart,
  onCreateSymptom,
  onCreateSymptomDraftChange,
  onCycleLengthChange,
  onCycleDateInputChange,
  onDatePickerCancel,
  onDatePickerChange,
  onDatePickerConfirm,
  onDatePickerToggle,
  onExportCSV,
  onExportDatePickerChange,
  onExportFromDateChange,
  onExportFromDatePress,
  onExportCycles,
  onExportIncludeCyclesChange,
  onExportJSON,
  onExportPDF,
  onExportPresetSelect,
  onExportToDateChange,
  onExportToDatePress,
  onCycleDayRemindersChange,
  onDailyLogReminderChange,
  onFertileWindowReminderChange,
  onHideNotesChange,
  onShowHistoricalPhasesChange,
  onHideCycleFactorsChange,
  onHideSexChipChange,
  onImportCancel,
  onImportConfirm,
  onImportPickFile,
  onImportRestoreRemindersChange,
  onImportTakeSettingsChange,
  onInterfaceLanguageSelect,
  onInterfaceThemeSelect,
  onInterfaceFirstDayOfWeekSelect,
  onScreenCaptureProtectionChange,
  onCycleViewToggle,
  onOpenBackupSync,
  onOpenPrivacyNotice,
  onOpenAbout,
  onOpenPregnancyManage,
  onPeriodLengthChange,
  onPredictionModeSelect,
  onRestoreSymptom,
  onReminderLeadDaysChange,
  onReminderTimeChange,
  onSavePendingSettings,
  onSymptomDraftChange,
  onTemperatureUnitSelect,
  onTrackBBTChange,
  onTrackBBTDetailsChange,
  onTrackCervicalMucusChange,
  onTrackLHTestChange,
  onUpcomingPeriodReminderChange,
  onUpdateSymptom,
  onUsageGoalSelect,
  pendingImportPreview,
  pregnancyManageRow,
  reminderStatusMessage,
  reminderStatusTone,
  rowSymptomDrafts,
  rowSymptomErrorMessages,
  rowSymptomStatusMessages,
  showDatePicker,
  showExportDatePicker,
  state,
  syncSummary,
  topBar,
  trackingStatusMessage,
  trackingStatusTone,
  viewData,
}: SettingsFlowScreenProps) {
  const styles = useThemedStyles(createSettingsFlowStyles);
  const insets = useSafeAreaInsets();
  const flowState = buildSettingsFlowPresentationState(
    state,
    viewData,
    locale,
    now,
    Platform.OS,
    showExportDatePicker,
  );
  const importPreview = pendingImportPreview
    ? buildSettingsImportPreviewViewData(
        pendingImportPreview.envelope,
        pendingImportPreview.outcome,
        viewData.import,
        locale,
        pendingImportPreview.restoreReminders,
        pendingImportPreview.takeSettings,
      )
    : null;
  const hubNavigation = buildSettingsHubNavigation(viewData);
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_SETTINGS_MIN_WIDTH;
  const showIndex = section === "hub" || isWide;
  const showHeading = section === "hub" || isWide;

  const sectionContent = (
    <>
      {section === "cycle" ? (
        <SettingsCycleSection
          cycleErrorMessage={cycleErrorMessage}
          cycleDateInputValue={cycleDateInputValue}
          cycleGuidance={cycleGuidance}
          cyclePickerMaximumDate={flowState.cyclePickerMaximumDate}
          cyclePickerMinimumDate={flowState.cyclePickerMinimumDate}
          cyclePickerValue={flowState.cyclePickerValue}
          cycleStatusMessage={cycleStatusMessage}
          displayedCycleStartDate={flowState.displayedCycleStartDate}
          now={now}
          onAgeGroupSelect={onAgeGroupSelect}
          onAutoPeriodFillChange={onAutoPeriodFillChange}
          onClearLastPeriodStart={onClearLastPeriodStart}
          onCycleLengthChange={onCycleLengthChange}
          onCycleDateInputChange={onCycleDateInputChange}
          onDatePickerCancel={onDatePickerCancel}
          onDatePickerChange={onDatePickerChange}
          onDatePickerConfirm={onDatePickerConfirm}
          onDatePickerToggle={onDatePickerToggle}
          onPeriodLengthChange={onPeriodLengthChange}
          onPredictionModeSelect={onPredictionModeSelect}
          onUsageGoalSelect={onUsageGoalSelect}
          predictionMode={flowState.predictionMode}
          showDatePicker={showDatePicker}
          state={state}
          styles={styles}
          supportsNativeDatePicker={flowState.exportSection.supportsNativeDatePicker}
          viewData={viewData}
        />
      ) : null}

      {section === "symptoms" ? (
        <SettingsSymptomsSection
          createDraft={createSymptomDraft}
          createErrorMessage={createSymptomErrorMessage}
          createStatusMessage={createSymptomStatusMessage}
          onArchive={onArchiveSymptom}
          onCreate={onCreateSymptom}
          onCreateDraftChange={onCreateSymptomDraftChange}
          onRestore={onRestoreSymptom}
          onRowDraftChange={onSymptomDraftChange}
          onUpdate={onUpdateSymptom}
          rowDrafts={rowSymptomDrafts}
          rowErrorMessages={rowSymptomErrorMessages}
          rowStatusMessages={rowSymptomStatusMessages}
          viewData={viewData.symptoms}
          visibleState={flowState.symptomsState}
        />
      ) : null}

      {section === "tracking" ? (
        <SettingsTrackingSection
          onHideNotesChange={onHideNotesChange}
          onShowHistoricalPhasesChange={onShowHistoricalPhasesChange}
          onHideCycleFactorsChange={onHideCycleFactorsChange}
          onHideSexChipChange={onHideSexChipChange}
          onTemperatureUnitSelect={onTemperatureUnitSelect}
          onTrackBBTChange={onTrackBBTChange}
          onTrackBBTDetailsChange={onTrackBBTDetailsChange}
          onTrackCervicalMucusChange={onTrackCervicalMucusChange}
          onTrackLHTestChange={onTrackLHTestChange}
          state={state}
          styles={styles}
          trackingStatusMessage={trackingStatusMessage}
          trackingStatusTone={trackingStatusTone}
          viewData={viewData}
        />
      ) : null}

      {section === "reminders" ? (
        <SettingsRemindersSection
          onCycleDayRemindersChange={onCycleDayRemindersChange}
          onDailyLogReminderChange={onDailyLogReminderChange}
          onFertileWindowReminderChange={onFertileWindowReminderChange}
          onReminderLeadDaysChange={onReminderLeadDaysChange}
          onReminderTimeChange={onReminderTimeChange}
          onUpcomingPeriodReminderChange={onUpcomingPeriodReminderChange}
          reminderStatusMessage={reminderStatusMessage}
          reminderStatusTone={reminderStatusTone}
          state={state}
          styles={styles}
          viewData={viewData}
        />
      ) : null}

      {section === "interface" ? (
        <SettingsInterfaceSection
          errorMessage={interfaceErrorMessage}
          onCycleViewToggle={onCycleViewToggle}
          onFirstDayOfWeekSelect={onInterfaceFirstDayOfWeekSelect}
          onLanguageSelect={onInterfaceLanguageSelect}
          onScreenCaptureProtectionChange={onScreenCaptureProtectionChange}
          onThemeSelect={onInterfaceThemeSelect}
          statusMessage={interfaceStatusMessage}
          value={state.interfaceValues}
          viewData={viewData.interface}
        />
      ) : null}

      {EDITABLE_SETTINGS_SECTIONS.includes(section) ? (
        <View style={styles.formGroup}>
          <AppButton
            disabled={
              !hasUnsavedSettingsChanges ||
              isSavingSettings ||
              cycleGuidance.invalid
            }
            label={
              isSavingSettings
                ? viewData.common.saving
                : viewData.common.saveChanges
            }
            onPress={onSavePendingSettings}
            testID="settings-save-all-button"
          />
        </View>
      ) : null}

      {section === "interface" && appLock ? <SettingsAppLockSection {...appLock} /> : null}

      {section === "data" ? (
        <SettingsExportSection
          errorMessage={exportErrorMessage}
          exportState={state.exportState}
          includeCycleSummaries={includeCycleSummaries}
          isExporting={isExporting}
          onCSVExport={onExportCSV}
          onCyclesExport={onExportCycles}
          onIncludeCyclesChange={onExportIncludeCyclesChange}
          onFromDateChange={onExportFromDateChange}
          onFromDatePress={onExportFromDatePress}
          onJSONExport={onExportJSON}
          onPDFExport={onExportPDF}
          onPremiumCTAPress={() => {
            void onOpenBackupSync();
          }}
          onPresetSelect={onExportPresetSelect}
          onToDateChange={onExportToDateChange}
          onToDatePress={onExportToDatePress}
          premiumLockCopy={viewData.premiumLock}
          presentationState={flowState.exportSection}
          statusMessage={exportStatusMessage}
          viewData={viewData.export}
        />
      ) : null}

      {section === "import" ? (
        <SettingsImportSection
          errorMessage={importErrorMessage}
          isImporting={isImporting}
          onCancel={onImportCancel}
          onConfirm={onImportConfirm}
          onPickFile={onImportPickFile}
          onRestoreRemindersChange={onImportRestoreRemindersChange}
          onTakeSettingsChange={onImportTakeSettingsChange}
          preview={importPreview}
          restoreReminders={pendingImportPreview?.restoreReminders ?? false}
          statusMessage={importStatusMessage}
          statusTone={importStatusTone}
          takeSettings={pendingImportPreview?.takeSettings ?? false}
          viewData={viewData.import}
        />
      ) : null}

      {section === "danger" ? (
        <SettingsDangerZoneSection
          confirmationValue={clearDataConfirmationValue}
          errorMessage={clearDataErrorMessage}
          isClearingData={isClearingData}
          onChangeConfirmationValue={onClearDataConfirmationChange}
          onSubmit={onClearAllData}
          statusMessage={clearDataStatusMessage}
          viewData={viewData.danger}
        />
      ) : null}
    </>
  );

  const indexCard = showIndex ? (
    <SettingsHubIndexCard
      hubNavigation={hubNavigation}
      onOpenAbout={onOpenAbout}
      onOpenBackupSync={onOpenBackupSync}
      onOpenPregnancyManage={onOpenPregnancyManage}
      onOpenPrivacyNotice={onOpenPrivacyNotice}
      onOpenSection={onOpenSettingsSection}
      pregnancyManageRow={pregnancyManageRow}
      selectedSection={section === "hub" ? null : section}
      syncSummary={syncSummary}
      viewData={viewData}
    />
  ) : null;

  return (
    <AppScreenSurface>
      <ScrollView
        contentContainerStyle={[
          styles.screenContent,
          { paddingBottom: resolveBottomContentPadding(insets.bottom) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={styles.screen}
      >
        <View style={[styles.container, { paddingTop: insets.top + 16 }]}>
          {/* The quick theme switch writes the profile directly, so it stays
              off section screens that hold an unsaved draft. */}
          {section === "hub" ? (
            <ScreenTopBar
              isDarkTheme={topBar.isDarkTheme}
              onToggleTheme={topBar.onToggleTheme}
              testID="settings-theme-toggle"
              toggleLabel={topBar.toggleLabel}
            />
          ) : (
            <InlineBackButton
              label={viewData.account.backToSettingsLabel}
              onPress={onBackToSettingsHub}
              testID="settings-section-back-button"
            />
          )}
          {showHeading ? (
            <Text accessibilityRole="header" style={styles.headerTitle}>
              {viewData.title}
            </Text>
          ) : null}

          {isWide ? (
            <View style={styles.wideColumns}>
              <View
                style={styles.wideIndexColumn}
                testID="settings-wide-index-column"
              >
                {indexCard}
              </View>
              <View style={styles.wideContentColumn}>{sectionContent}</View>
            </View>
          ) : (
            <>
              {indexCard}
              {sectionContent}
            </>
          )}

          {section === "data" &&
          flowState.exportSection.supportsNativeDatePicker &&
          showExportDatePicker ? (
            <LockAwareDateTimePicker
              display="default"
              maximumDate={flowState.exportPickerMaximumDate ?? now}
              mode="date"
              onChange={onExportDatePickerChange}
              {...(flowState.exportPickerMinimumDate
                ? { minimumDate: flowState.exportPickerMinimumDate }
                : {})}
              testID="settings-export-date-picker"
              value={flowState.exportPickerValue}
            />
          ) : null}
        </View>
      </ScrollView>
    </AppScreenSurface>
  );
}
