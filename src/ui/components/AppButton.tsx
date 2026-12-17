import { Pressable, StyleSheet, Text } from "react-native";

import type { AppThemeColors } from "../theme/tokens";
import { radii } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type AppButtonProps = {
  label: string;
  onPress: () => void | Promise<void>;
  disabled?: boolean;
  testID?: string;
  variant?: "primary" | "secondary" | "danger" | "danger_secondary";
};

export function AppButton({
  label,
  onPress,
  disabled = false,
  testID,
  variant = "primary",
}: AppButtonProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variant === "primary"
          ? styles.primary
          : variant === "danger"
            ? styles.danger
            : variant === "danger_secondary"
              ? styles.dangerSecondary
            : styles.secondary,
        pressed && !disabled ? styles.pressed : null,
        disabled ? styles.disabled : null,
      ]}
      testID={testID}
    >
      <Text
        style={[
          styles.label,
          variant === "primary"
            ? styles.primaryLabel
            : variant === "danger" || variant === "danger_secondary"
              ? styles.dangerLabel
              : styles.secondaryLabel,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// Variants follow ovumcy-web's button set: a solid primary fill, a surface
// button with a visible border, and a soft destructive fill (the solid red
// danger button is gone on web too). `danger_secondary` is the quieter
// destructive action: surface fill, destructive border and ink.
const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
  base: {
    alignItems: "center",
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  primary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
    shadowColor: colors.shadowStrong,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.6,
    shadowRadius: 2,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderColor: colors.buttonSurfaceBorder,
  },
  danger: {
    backgroundColor: colors.destructiveBg,
    borderColor: colors.destructiveBorder,
  },
  dangerSecondary: {
    backgroundColor: colors.surface,
    borderColor: colors.destructiveBorder,
  },
  pressed: {
    opacity: 0.85,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  primaryLabel: {
    color: colors.accentContrastText,
  },
  secondaryLabel: {
    color: colors.text,
  },
  dangerLabel: {
    color: colors.destructiveText,
  },
  disabled: {
    opacity: 0.5,
  },
  });
