import { ActivityIndicator, View } from "react-native";

import { getDashboardCopy } from "../../i18n/dashboard-copy";
import { appStorage } from "../../services/app-bootstrap-service";
import {
  createPlatformExportDeliveryClient,
  type ExportDeliveryClient,
} from "../../services/export-delivery";
import type { ExportServiceDependencies } from "../../services/export-service";
import {
  createPlatformImportFilePickerClient,
  type ImportFilePickerClient,
} from "../../services/import-file-picker";
import type { LocalReminderScheduler } from "../../services/local-reminder-scheduler-contract";
import { createPlatformLocalReminderScheduler } from "../../services/platform-local-reminder-scheduler";
import type { SyncSecretStore } from "../../security/sync-secret-store";
import type { LocalAppStorage } from "../../storage/local/storage-contract";
import { syncSecretStore as defaultSyncSecretStore } from "../../sync/app-sync-service";
import { ScreenScaffold } from "../components/ScreenScaffold";
import {
  SettingsFlowScreen,
  type SettingsScreenSection,
} from "./SettingsFlowScreen";
import { useSettingsScreenController } from "./settings/useSettingsScreenController";
import { useQuickThemeToggle } from "./use-quick-theme-toggle";

type SettingsScreenProps = {
  exportDeliveryClient?: ExportDeliveryClient;
  exportServiceDependencies?: ExportServiceDependencies;
  importFilePickerClient?: ImportFilePickerClient;
  now?: Date;
  reminderScheduler?: LocalReminderScheduler;
  section: SettingsScreenSection;
  storage?: LocalAppStorage;
  syncSecretStore?: SyncSecretStore;
};

export function SettingsScreen({
  exportDeliveryClient = createPlatformExportDeliveryClient(),
  exportServiceDependencies,
  importFilePickerClient = createPlatformImportFilePickerClient(),
  now,
  reminderScheduler = createPlatformLocalReminderScheduler(),
  section,
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
}: SettingsScreenProps) {
  const { accentColor, flowProps, loadingDescription, loadingTitle } =
    useSettingsScreenController({
      exportDeliveryClient,
      exportServiceDependencies,
      importFilePickerClient,
      now,
      reminderScheduler,
      storage,
      syncSecretStore,
    });

  const { isDarkTheme, toggleTheme } = useQuickThemeToggle(storage);

  if (!flowProps) {
    return (
      <ScreenScaffold description={loadingDescription} title={loadingTitle}>
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator
            accessibilityLabel={loadingTitle}
            accessibilityRole="progressbar"
            color={accentColor}
            size="large"
          />
        </View>
      </ScreenScaffold>
    );
  }

  return (
    <SettingsFlowScreen
      {...flowProps}
      section={section}
      topBar={{
        isDarkTheme,
        onToggleTheme: toggleTheme,
        toggleLabel: getDashboardCopy(flowProps.locale).darkThemeToggle,
      }}
    />
  );
}
