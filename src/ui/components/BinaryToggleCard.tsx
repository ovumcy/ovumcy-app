import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { AppThemeColors } from "../theme/tokens";
import { fontScale, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type BinaryToggleCardProps = {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  icon?: string;
  stateText?: string;
  testID?: string;
  descriptionPosition?: "inside" | "below";
  compact?: boolean;
  disabled?: boolean;
  // "row": a borderless list row with a large switch (the day editor's
  // period-day line); "card" is the bordered pill.
  variant?: "card" | "row";
  // Decorative leading mark for the row variant; the label names the switch.
  leading?: ReactNode;
};

export function BinaryToggleCard({
  label,
  description,
  value,
  onValueChange,
  icon,
  stateText,
  testID,
  descriptionPosition = "inside",
  compact = false,
  disabled = false,
  variant = "card",
  leading,
}: BinaryToggleCardProps) {
  const isRow = variant === "row";
  const styles = useThemedStyles(createStyles);
  const descriptionText = description?.trim() ?? "";
  const showDescriptionInside = descriptionPosition === "inside";
  const showDescription = descriptionText.length > 0;

  return (
    <View style={styles.group}>
      <Pressable
        accessibilityRole="switch"
        // Disabled state is added only when set, so every existing toggle
        // keeps exactly its { checked } accessibility state.
        accessibilityState={disabled ? { checked: value, disabled } : { checked: value }}
        aria-checked={value}
        {...(disabled ? { disabled } : {})}
        onPress={() => onValueChange(!value)}
        style={({ pressed }) => [
          styles.shell,
          compact ? styles.shellCompact : null,
          showDescription && showDescriptionInside ? styles.shellMultiline : null,
          value && !isRow ? styles.shellActive : null,
          isRow ? styles.shellRow : null,
          pressed ? styles.shellPressed : null,
          disabled ? styles.shellDisabled : null,
        ]}
        testID={testID}
      >
        <View style={styles.copy}>
          <View style={styles.labelRow}>
            {leading ? (
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {leading}
              </View>
            ) : null}
            <Text
              style={[
                styles.label,
                compact ? styles.labelCompact : null,
                isRow ? styles.labelLarge : null,
              ]}
            >
              {icon ? `${icon} ` : ""}
              {label}
            </Text>
            {stateText ? (
              <Text
                maxFontSizeMultiplier={fontScale.compact}
                numberOfLines={1}
                style={styles.stateBadge}
              >
                {stateText}
              </Text>
            ) : null}
          </View>
          {showDescriptionInside && showDescription ? (
            <Text style={[styles.description, compact ? styles.descriptionCompact : null]}>
              {descriptionText}
            </Text>
          ) : null}
        </View>
        <View style={styles.controlColumn}>
          <View
            style={[
              styles.toggleTrack,
              isRow ? styles.toggleTrackRow : null,
              value ? styles.toggleTrackActive : null,
              value && isRow ? styles.toggleTrackRowActive : null,
            ]}
          >
            <View
              style={[
                styles.toggleThumb,
                isRow ? styles.toggleThumbRow : null,
                value ? styles.toggleThumbActive : null,
                value && isRow ? styles.toggleThumbRowActive : null,
              ]}
            />
          </View>
        </View>
      </Pressable>
      {!showDescriptionInside && showDescription ? (
        <Text style={[styles.description, compact ? styles.descriptionCompact : null]}>
          {descriptionText}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
  group: {
    gap: spacing.sm,
  },
  shell: {
    alignItems: "center",
    backgroundColor: colors.surfaceTint,
    borderColor: colors.lineSoft,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  shellCompact: {
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  // A full pill radius cuts into wrapped text; multi-line cards get a corner
  // radius the text block fits inside.
  shellMultiline: {
    borderRadius: 20,
    paddingHorizontal: 14,
  },
  shellActive: {
    backgroundColor: colors.toggleCardActiveBg,
    borderColor: colors.toggleCardActiveBorder,
  },
  shellRow: {
    backgroundColor: "transparent",
    borderRadius: 0,
    borderWidth: 0,
    minHeight: 56,
    paddingHorizontal: 0,
  },
  shellPressed: {
    opacity: 0.92,
  },
  shellDisabled: {
    opacity: 0.5,
  },
  copy: {
    flex: 1,
    gap: 2,
    paddingRight: spacing.sm,
  },
  labelRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  label: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  labelLarge: {
    fontSize: 18,
  },
  labelCompact: {
    fontSize: 13,
  },
  description: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  descriptionCompact: {
    fontSize: 11,
    lineHeight: 15,
  },
  stateBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.toggleCardBadgeBg,
    borderColor: colors.toggleCardBadgeBorder,
    borderRadius: 999,
    borderWidth: 1,
    color: colors.toggleCardBadgeText,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    textTransform: "uppercase",
  },
  controlColumn: {
    alignItems: "center",
  },
  toggleTrack: {
    backgroundColor: colors.toggleTrackIdleBg,
    borderColor: colors.toggleTrackIdleBorder,
    borderRadius: 999,
    borderWidth: 1,
    height: 20,
    justifyContent: "center",
    paddingHorizontal: 2,
    width: 38,
  },
  toggleTrackActive: {
    backgroundColor: colors.accentSecondary,
    borderColor: colors.accentStrong,
  },
  toggleTrackRow: {
    height: 30,
    paddingHorizontal: 3,
    width: 52,
  },
  toggleTrackRowActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  toggleThumb: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: 999,
    height: 14,
    width: 14,
  },
  toggleThumbActive: {
    alignSelf: "flex-end",
    backgroundColor: colors.accentStrong,
  },
  toggleThumbRow: {
    backgroundColor: colors.surface,
    height: 24,
    shadowColor: colors.shadowStrong,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 1,
    shadowRadius: 2,
    width: 24,
  },
  toggleThumbRowActive: {
    backgroundColor: colors.accentContrastText,
  },
  });
