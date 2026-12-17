import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  buildPrivacyNoticeViewData,
  openPrivacyPolicy as openPrivacyPolicyURL,
} from "../../services/privacy-notice-service";
import { AppButton } from "../components/AppButton";
import { InfoSheet, type InfoSheetSection } from "../components/InfoSheet";
import { InlineBackButton } from "../components/InlineBackButton";
import { ScreenScaffold } from "../components/ScreenScaffold";
import { StatusBanner } from "../components/StatusBanner";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import type { AppThemeColors } from "../theme/tokens";
import { spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

export type PrivacyNoticeScreenProps = {
  openPrivacyPolicy?: () => Promise<boolean>;
};

// No `= {}` default on the parameter: React always calls a component with a
// props object, so the whole-object default would be unreachable code.
export function PrivacyNoticeScreen({
  openPrivacyPolicy = openPrivacyPolicyURL,
}: PrivacyNoticeScreenProps) {
  const router = useRouter();
  const { language } = useAppPreferences();
  const styles = useThemedStyles(createStyles);
  const viewData = buildPrivacyNoticeViewData(language);
  const [linkErrorMessage, setLinkErrorMessage] = useState("");

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const handleOpenPolicy = async () => {
    const opened = await openPrivacyPolicy();
    setLinkErrorMessage(opened ? "" : viewData.policyLink.unavailable);
  };

  return (
    <ScreenScaffold
      description={viewData.subtitle}
      title={viewData.title}
      topAccessory={
        <InlineBackButton
          label={viewData.backLabel}
          onPress={goBack}
          testID="privacy-notice-back-button"
        />
      }
    >
      <View style={styles.stack}>
        <InfoSheet
          sections={[
            ...viewData.sections.map((section) => ({
              ...section,
              icon: PRIVACY_SECTION_ICONS[section.id],
              testID: `privacy-notice-section-${section.id}`,
            })),
            {
              id: "policy-link",
              title: viewData.policyLink.title,
              body: viewData.policyLink.hint,
              icon: "external-link" as const,
              testID: "privacy-notice-policy-link",
              children: (
                <>
                  <Text style={styles.url}>{viewData.policyLink.url}</Text>
                  <AppButton
                    label={viewData.policyLink.actionLabel}
                    onPress={handleOpenPolicy}
                    testID="privacy-notice-open-policy-button"
                    variant="secondary"
                  />
                  {linkErrorMessage ? (
                    <StatusBanner
                      message={linkErrorMessage}
                      testID="privacy-notice-policy-link-error"
                      tone="error"
                    />
                  ) : null}
                </>
              ),
            },
          ]}
        />

        <Text style={styles.revision} testID="privacy-notice-revision">
          {viewData.revisionText}
        </Text>
      </View>
    </ScreenScaffold>
  );
}

const PRIVACY_SECTION_ICONS: Record<string, InfoSheetSection["icon"]> = {
  "on-device": "smartphone",
  "no-tracking": "shield",
  "leaves-device": "upload-cloud",
  "store-purchase": "shopping-bag",
  exports: "download",
  rights: "key",
  retention: "clock",
  predictions: "info",
  contact: "mail",
};

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    stack: {
      gap: spacing.md,
    },
    url: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    revision: {
      color: colors.textMuted,
      fontSize: 12,
      textAlign: "center",
    },
  });
