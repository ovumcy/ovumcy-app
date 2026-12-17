import { Pressable, StyleSheet, Text, View } from "react-native";

import type { ManualCycleStartViewData } from "../../services/manual-cycle-start-service";
import type { AppThemeColors } from "../theme/tokens";
import { spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";
import { AppButton } from "./AppButton";

type ManualCycleStartActionProps = {
  disabled?: boolean;
  onPress: () => void | Promise<void>;
  testID?: string;
  // "text": a full-width accent "+ label" action (the calendar day card).
  appearance?: "button" | "text";
  viewData: ManualCycleStartViewData;
};

export function ManualCycleStartAction({
  appearance = "button",
  disabled = false,
  onPress,
  testID,
  viewData,
}: ManualCycleStartActionProps) {
  const styles = useThemedStyles(createStyles);
  const notices = [
    viewData.notices.spotting,
    viewData.notices.future,
    viewData.notices.suggestion,
    viewData.notices.implantation,
  ].filter((message): message is string => Boolean(message));

  const buttonProps = testID ? { testID } : {};
  const isDisabled = disabled || viewData.isBlocked === true;

  return (
    <View style={styles.container}>
      {appearance === "text" ? (
        <Pressable
          accessibilityLabel={viewData.buttonLabel}
          accessibilityRole="button"
          accessibilityState={{ disabled: isDisabled }}
          aria-disabled={isDisabled}
          disabled={isDisabled}
          onPress={onPress}
          style={({ pressed }) => [
            styles.textAction,
            pressed ? styles.textActionPressed : null,
            isDisabled ? styles.textActionDisabled : null,
          ]}
          {...buttonProps}
        >
          <Text
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.textActionPlus}
          >
            +
          </Text>
          <Text style={styles.textActionLabel}>{viewData.buttonLabel}</Text>
        </Pressable>
      ) : (
        <AppButton
          disabled={isDisabled}
          label={viewData.buttonLabel}
          onPress={onPress}
          variant={viewData.isActive ? "primary" : "secondary"}
          {...buttonProps}
        />
      )}
      {notices.length > 0 ? (
        // The notices qualify the button above them (spotting block, future
        // date, suggested date, implantation caveat). Grouping them into one element keeps
        // that relationship in the reading order instead of scattering up to
        // three unattached sentences after the control.
        <View
          accessibilityLabel={notices.join(" ")}
          accessible
          style={styles.noticeGroup}
        >
          {notices.map((message) => (
            <Text key={message} style={styles.noticeText}>
              {message}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    container: {
      gap: spacing.sm,
    },
    textAction: {
      alignItems: "center",
      flexDirection: "row",
      gap: 6,
      justifyContent: "center",
      minHeight: 44,
    },
    textActionPressed: {
      opacity: 0.7,
    },
    textActionDisabled: {
      opacity: 0.5,
    },
    textActionPlus: {
      color: colors.accentText,
      fontSize: 18,
      fontWeight: "700",
    },
    textActionLabel: {
      color: colors.accentText,
      fontSize: 15,
      fontWeight: "600",
    },
    noticeGroup: {
      gap: spacing.xs,
    },
    noticeText: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 20,
    },
  });
