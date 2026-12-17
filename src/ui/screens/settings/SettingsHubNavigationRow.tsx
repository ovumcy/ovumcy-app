import { Feather } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

export type SettingsHubRowIcon = ComponentProps<typeof Feather>["name"];

type SettingsHubNavigationRowProps = {
  description?: string;
  icon: SettingsHubRowIcon;
  isFirst: boolean;
  isSelected: boolean;
  onPress: () => void | Promise<void>;
  testID: string;
  title: string;
  tone: "default" | "destructive";
};

// One row of the settings index card: icon, label, chevron, hairline above
// every row but the first. The whole row is one button, announced as
// "title, description".
export function SettingsHubNavigationRow({
  description,
  icon,
  isFirst,
  isSelected,
  onPress,
  testID,
  title,
  tone,
}: SettingsHubNavigationRowProps) {
  const styles = useThemedStyles(createStyles);
  const isDestructive = tone === "destructive";
  const inkStyle = isDestructive
    ? styles.inkDestructive
    : isSelected
      ? styles.inkSelected
      : null;

  return (
    <View style={isFirst || isSelected ? null : styles.divider}>
      <Pressable
        accessibilityLabel={description ? `${title}. ${description}` : title}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        onPress={() => {
          void onPress();
        }}
        style={({ pressed }) => [
          styles.row,
          isSelected ? styles.rowSelected : null,
          pressed ? styles.rowPressed : null,
        ]}
        testID={testID}
      >
        <Feather name={icon} size={22} style={[styles.icon, inkStyle]} />
        <View style={styles.textColumn}>
          <Text style={[styles.title, inkStyle]}>{title}</Text>
          {description ? (
            <Text style={styles.description}>{description}</Text>
          ) : null}
        </View>
        <Feather
          name="chevron-right"
          size={18}
          style={[styles.chevron, inkStyle]}
        />
      </Pressable>
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    divider: {
      borderTopColor: colors.lineSoft,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    row: {
      alignItems: "center",
      borderRadius: 16,
      flexDirection: "row",
      gap: spacing.md,
      minHeight: 56,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    rowSelected: {
      backgroundColor: colors.accentSoft,
    },
    rowPressed: {
      opacity: 0.7,
    },
    icon: {
      color: colors.text,
    },
    textColumn: {
      flex: 1,
      gap: 2,
      minWidth: 0,
    },
    title: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 17,
      fontWeight: "600",
      lineHeight: 23,
    },
    description: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    chevron: {
      color: colors.textMuted,
    },
    inkSelected: {
      color: colors.accentText,
    },
    inkDestructive: {
      color: colors.destructiveText,
    },
  });
