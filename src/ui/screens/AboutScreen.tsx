import { useRouter } from "expo-router";
import { StyleSheet, Text } from "react-native";

import {
  buildAboutViewData,
  readAppVersion,
} from "../../services/about-view-service";
import { InfoSheet, type InfoSheetSection } from "../components/InfoSheet";
import { InlineBackButton } from "../components/InlineBackButton";
import { ScreenScaffold } from "../components/ScreenScaffold";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import type { AppThemeColors } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

export type AboutScreenProps = {
  appVersion?: string | null;
};

export function AboutScreen({ appVersion = readAppVersion() }: AboutScreenProps) {
  const router = useRouter();
  const { language } = useAppPreferences();
  const styles = useThemedStyles(createStyles);
  const viewData = buildAboutViewData(language, appVersion);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  return (
    <ScreenScaffold
      description={viewData.subtitle}
      title={viewData.title}
      topAccessory={
        <InlineBackButton
          label={viewData.backLabel}
          onPress={goBack}
          testID="about-back-button"
        />
      }
    >
      <InfoSheet
        sections={[
          {
            id: "version",
            title: viewData.version.title,
            body: viewData.version.hint,
            icon: "smartphone",
            testID: "about-version",
            children: (
              <Text selectable style={styles.version} testID="about-version-value">
                {viewData.version.value}
              </Text>
            ),
          },
          ...viewData.sections.map((section) => ({
            ...section,
            icon: ABOUT_SECTION_ICONS[section.id],
            testID: `about-section-${section.id}`,
          })),
          {
            id: "font-license",
            title: viewData.fontLicense.title,
            icon: "type" as const,
            testID: "about-font-license",
            children: (
              <Text selectable style={styles.licenseText}>
                {viewData.fontLicense.text}
              </Text>
            ),
          },
        ]}
      />
    </ScreenScaffold>
  );
}

const ABOUT_SECTION_ICONS: Record<string, InfoSheetSection["icon"]> = {
  license: "file-text",
  fonts: "edit-3",
  components: "package",
};

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    version: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "600",
    },
    licenseText: {
      color: colors.textMuted,
      fontSize: 11,
      lineHeight: 15,
    },
  });
