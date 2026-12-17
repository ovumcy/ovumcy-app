import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { getStatusBannerCopy } from "../../i18n/status-banner-copy";
import type { AppThemeColors } from "../theme/tokens";
import { fontScale, radii, spacing } from "../theme/tokens";
import { useAppPreferences } from "../providers/AppPreferencesProvider";
import { useThemedStyles } from "../theme/useThemedStyles";

type StatusBannerProps = {
  autoDismissAfterMs?: number;
  badgeLabel?: string;
  dismissLabel?: string;
  message: string;
  onDismiss?: (() => void | Promise<void>) | undefined;
  tone?: "success" | "error" | "info";
  testID?: string;
};

export function StatusBanner({
  autoDismissAfterMs,
  badgeLabel,
  dismissLabel,
  message,
  onDismiss,
  tone = "info",
  testID,
}: StatusBannerProps) {
  const styles = useThemedStyles(createStyles);
  const { language } = useAppPreferences();
  const [isVisible, setIsVisible] = useState(Boolean(message));
  const dismissAfterMs =
    autoDismissAfterMs ?? (tone === "success" ? 2800 : undefined);
  const copy = getStatusBannerCopy(language);
  const resolvedBadgeLabel = badgeLabel ?? copy.tones[tone];
  const resolvedDismissLabel = dismissLabel ?? copy.dismissAction;

  useEffect(() => {
    setIsVisible(Boolean(message));
  }, [message]);

  useEffect(() => {
    if (!message || !dismissAfterMs || dismissAfterMs <= 0) {
      return;
    }

    const timeout = setTimeout(() => {
      setIsVisible(false);
    }, dismissAfterMs);

    return () => clearTimeout(timeout);
  }, [dismissAfterMs, message]);

  // Web announces through the alert/status role below. Native live regions
  // fire on content change, not reliably when a view first mounts holding its
  // message, so native announces each new message explicitly.
  useEffect(() => {
    if (Platform.OS !== "web" && message) {
      AccessibilityInfo.announceForAccessibility(`${resolvedBadgeLabel}. ${message}`);
    }
  }, [message, resolvedBadgeLabel]);

  if (!message || !isVisible) {
    return null;
  }

  return (
    <View
      role={tone === "error" ? "alert" : "status"}
      style={[
        styles.banner,
        tone === "success"
          ? styles.bannerSuccess
          : tone === "error"
            ? styles.bannerError
            : styles.bannerInfo,
      ]}
      testID={testID}
    >
      <View style={styles.headerRow}>
        <Text
          maxFontSizeMultiplier={fontScale.compact}
          numberOfLines={1}
          style={[
            styles.badge,
            tone === "success"
              ? styles.badgeSuccess
              : tone === "error"
                ? styles.badgeError
                : styles.badgeInfo,
          ]}
        >
          {resolvedBadgeLabel}
        </Text>
        {onDismiss ? (
          <Pressable
            accessibilityLabel={resolvedDismissLabel}
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => {
              setIsVisible(false);
              void onDismiss();
            }}
            style={styles.dismissButton}
            testID={testID ? `${testID}-dismiss` : undefined}
          >
            <Text
              maxFontSizeMultiplier={fontScale.dense}
              style={styles.dismissButtonLabel}
            >
              ×
            </Text>
          </Pressable>
        ) : null}
      </View>
      <Text
        style={[
          styles.message,
          tone === "success"
            ? styles.messageSuccess
            : tone === "error"
              ? styles.messageError
              : null,
        ]}
      >
        {message}
      </Text>
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
  banner: {
    borderRadius: radii.control,
    borderWidth: 1,
    gap: spacing.xs,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  headerRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  bannerSuccess: {
    backgroundColor: colors.statusSuccessBg,
    borderColor: colors.statusSuccessBorder,
  },
  bannerError: {
    backgroundColor: colors.statusErrorBg,
    borderColor: colors.statusErrorBorder,
  },
  bannerInfo: {
    backgroundColor: colors.statusInfoBg,
    borderColor: colors.statusInfoBorder,
  },
  badge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    textTransform: "uppercase",
  },
  badgeSuccess: {
    backgroundColor: colors.statusSuccessBadgeBg,
    borderColor: colors.statusSuccessBorder,
    color: colors.statusSuccessText,
  },
  badgeError: {
    backgroundColor: colors.statusErrorBadgeBg,
    borderColor: colors.statusErrorBorder,
    color: colors.statusErrorText,
  },
  badgeInfo: {
    backgroundColor: colors.statusInfoBadgeBg,
    borderColor: colors.statusInfoBorder,
    color: colors.textMuted,
  },
  dismissButton: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.lineSoft,
    borderWidth: 1,
    borderRadius: 999,
    height: 22,
    justifyContent: "center",
    width: 22,
  },
  dismissButtonLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 12,
  },
  message: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  messageSuccess: {
    color: colors.statusSuccessText,
  },
  messageError: {
    color: colors.statusErrorText,
  },
  });
