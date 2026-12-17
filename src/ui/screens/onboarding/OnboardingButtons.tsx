import { Feather } from "@expo/vector-icons";
import { Pressable, Text } from "react-native";

import type { OnboardingFlowStyles } from "./onboarding-flow-styles";

type OnboardingButtonProps = {
  compact?: boolean;
  disabled?: boolean;
  grow?: boolean;
  iconAfter?: "arrow-right";
  label: string;
  onPress: () => void | Promise<void>;
  styles: OnboardingFlowStyles;
  testID?: string;
};

export function OnboardingPrimaryButton({
  compact = false,
  grow = false,
  iconAfter,
  label,
  onPress,
  disabled,
  styles,
  testID,
}: OnboardingButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        grow ? styles.buttonGrow : null,
        compact ? styles.primaryButtonCompact : null,
        disabled ? styles.buttonDisabled : null,
        pressed && !disabled ? styles.pressed : null,
      ]}
      testID={testID}
    >
      <Text style={styles.primaryButtonText}>{label}</Text>
      {iconAfter ? (
        <Feather
          accessibilityElementsHidden
          importantForAccessibility="no"
          name={iconAfter}
          size={18}
          style={styles.primaryButtonIcon}
        />
      ) : null}
    </Pressable>
  );
}

export function OnboardingSecondaryButton({
  compact = false,
  grow = false,
  label,
  onPress,
  disabled,
  styles,
  testID,
}: OnboardingButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryButton,
        grow ? styles.buttonGrow : null,
        compact ? styles.secondaryButtonCompact : null,
        disabled ? styles.buttonDisabled : null,
        pressed && !disabled ? styles.pressed : null,
      ]}
      testID={testID}
    >
      <Text style={styles.secondaryButtonText}>{label}</Text>
    </Pressable>
  );
}

// A quiet text action (skip): accent ink, no fill, full-width 44pt target.
export function OnboardingLinkButton({
  label,
  onPress,
  disabled,
  styles,
  testID,
}: OnboardingButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.linkButton,
        disabled ? styles.buttonDisabled : null,
        pressed && !disabled ? styles.pressed : null,
      ]}
      testID={testID}
    >
      <Text style={styles.linkButtonText}>{label}</Text>
    </Pressable>
  );
}
