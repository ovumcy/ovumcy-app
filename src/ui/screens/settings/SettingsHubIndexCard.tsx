import { StyleSheet, View } from "react-native";

import type {
  buildSettingsPregnancyManageRow,
  SettingsHubNavigationRow as SettingsHubNavigationRowData,
  SettingsHubSectionKey,
  SettingsSyncSummaryViewData,
  SettingsViewData,
} from "../../../services/settings-view-service";
import type { AppThemeColors } from "../../theme/tokens";
import { radii, spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import {
  SettingsHubNavigationRow,
  type SettingsHubRowIcon,
} from "./SettingsHubNavigationRow";

type SettingsHubIndexCardProps = {
  hubNavigation: Record<SettingsHubSectionKey, SettingsHubNavigationRowData>;
  onOpenAbout: () => void;
  onOpenBackupSync: () => void | Promise<void>;
  onOpenPregnancyManage: () => void;
  onOpenPrivacyNotice: () => void | Promise<void>;
  onOpenSection: (sectionKey: SettingsHubSectionKey) => void;
  pregnancyManageRow: ReturnType<typeof buildSettingsPregnancyManageRow> | null;
  selectedSection: SettingsHubSectionKey | null;
  syncSummary: SettingsSyncSummaryViewData;
  viewData: SettingsViewData;
};

type IndexRow = {
  description?: string;
  icon: SettingsHubRowIcon;
  key: string;
  onPress: () => void | Promise<void>;
  sectionKey?: SettingsHubSectionKey;
  testID: string;
  title: string;
  tone?: "destructive";
};

const SECTION_ICONS: Record<SettingsHubSectionKey, SettingsHubRowIcon> = {
  cycle: "rotate-cw",
  symptoms: "activity",
  tracking: "bar-chart-2",
  reminders: "bell",
  interface: "sun",
  data: "calendar",
  import: "rotate-ccw",
  danger: "alert-circle",
};

// The settings index: every section as one row of a single card, in the order
// of the web settings page; app-only destinations (pregnancy, privacy, about)
// sit before the danger zone, which stays last.
export function SettingsHubIndexCard({
  hubNavigation,
  onOpenAbout,
  onOpenBackupSync,
  onOpenPregnancyManage,
  onOpenPrivacyNotice,
  onOpenSection,
  pregnancyManageRow,
  selectedSection,
  syncSummary,
  viewData,
}: SettingsHubIndexCardProps) {
  const styles = useThemedStyles(createStyles);
  const sectionRow = (sectionKey: SettingsHubSectionKey): IndexRow => ({
    icon: SECTION_ICONS[sectionKey],
    key: sectionKey,
    onPress: () => {
      if (sectionKey !== selectedSection) {
        onOpenSection(sectionKey);
      }
    },
    sectionKey,
    testID: `settings-hub-open-${sectionKey}`,
    title: hubNavigation[sectionKey].title,
    ...(sectionKey === "danger" ? { tone: "destructive" as const } : {}),
  });

  const rows: IndexRow[] = [
    sectionRow("cycle"),
    sectionRow("symptoms"),
    sectionRow("tracking"),
    ...(pregnancyManageRow
      ? [
          {
            description: pregnancyManageRow.description,
            icon: "heart" as const,
            key: "pregnancy",
            onPress: onOpenPregnancyManage,
            testID: "settings-hub-open-pregnancy",
            title: pregnancyManageRow.title,
          },
        ]
      : []),
    sectionRow("reminders"),
    sectionRow("interface"),
    {
      description: syncSummary.statusMessage,
      icon: "settings",
      key: "account",
      onPress: onOpenBackupSync,
      testID: "settings-open-backup-sync-button",
      title: syncSummary.title,
    },
    sectionRow("data"),
    sectionRow("import"),
    {
      icon: "shield",
      key: "privacy",
      onPress: onOpenPrivacyNotice,
      testID: "settings-open-privacy-notice-button",
      title: viewData.privacy.title,
    },
    {
      icon: "info",
      key: "about",
      onPress: onOpenAbout,
      testID: "settings-hub-open-about",
      title: viewData.about.title,
    },
    sectionRow("danger"),
  ];

  return (
    <View style={styles.card} testID="settings-hub-index">
      {rows.map((row, index) => (
        <SettingsHubNavigationRow
          key={row.key}
          icon={row.icon}
          isFirst={index === 0}
          isSelected={
            row.sectionKey !== undefined && row.sectionKey === selectedSection
          }
          onPress={row.onPress}
          testID={row.testID}
          title={row.title}
          tone={row.tone ?? "default"}
          {...(row.description ? { description: row.description } : {})}
        />
      ))}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: radii.card,
      borderWidth: 1,
      padding: spacing.sm,
    },
  });
