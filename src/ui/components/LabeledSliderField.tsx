import { Feather } from "@expo/vector-icons";
import Slider from "@react-native-community/slider";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { AppThemeColors } from "../theme/tokens";
import { fontScale, radii, spacing } from "../theme/tokens";
import { useAppTheme, useThemedStyles } from "../theme/useThemedStyles";

type LabeledSliderFieldProps = {
  label: string;
  hint?: string;
  minimumValue: number;
  maximumValue: number;
  value: number;
  onValueChange: (value: number) => void;
  testID: string;
  valueSuffix?: string;
  showRange?: boolean;
  compact?: boolean;
  // −/+ buttons beside the value. Each label is a "%s" template filled with
  // the field label ("Decrease: Cycle length").
  stepper?: { decreaseLabel: string; increaseLabel: string };
};

export function LabeledSliderField({
  label,
  hint,
  minimumValue,
  maximumValue,
  value,
  onValueChange,
  testID,
  valueSuffix = "",
  showRange = false,
  compact = false,
  stepper,
}: LabeledSliderFieldProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);

  const nudge = (delta: number) => {
    const next = Math.min(maximumValue, Math.max(minimumValue, value + delta));
    if (next !== value) {
      onValueChange(next);
    }
  };
  // The web slider renders a bare role=slider with no keyboard handling, so
  // arrow keys, Home and End are handled on the wrapper (key events bubble
  // from the focused slider).
  const handleKeyDown = (event: {
    nativeEvent: { key: string };
    preventDefault?: () => void;
  }) => {
    const key = event.nativeEvent.key;
    if (key === "ArrowRight" || key === "ArrowUp") {
      nudge(1);
    } else if (key === "ArrowLeft" || key === "ArrowDown") {
      nudge(-1);
    } else if (key === "Home") {
      nudge(minimumValue - value);
    } else if (key === "End") {
      nudge(maximumValue - value);
    } else {
      return;
    }
    event.preventDefault?.();
  };

  return (
    <View onKeyDown={handleKeyDown} style={styles.group}>
      <View style={styles.row}>
        <Text style={[styles.label, compact ? styles.labelCompact : null]}>
          {label}
        </Text>
        {stepper ? (
          <View style={styles.stepper}>
            <StepperButton
              disabled={value <= minimumValue}
              icon="minus"
              label={stepper.decreaseLabel.replace("%s", label)}
              onPress={() => nudge(-1)}
              styles={styles}
              testID={`${testID}-decrease`}
            />
            <Text
              maxFontSizeMultiplier={fontScale.compact}
              numberOfLines={1}
              style={styles.stepperValue}
            >
              {value}
              {valueSuffix}
            </Text>
            <StepperButton
              disabled={value >= maximumValue}
              icon="plus"
              label={stepper.increaseLabel.replace("%s", label)}
              onPress={() => nudge(1)}
              styles={styles}
              testID={`${testID}-increase`}
            />
          </View>
        ) : (
          <Text
            maxFontSizeMultiplier={fontScale.compact}
            numberOfLines={1}
            style={[styles.inlineValue, compact ? styles.inlineValueCompact : null]}
          >
            {value}
            {valueSuffix}
          </Text>
        )}
      </View>
      <Slider
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        accessibilityLabel={label}
        accessibilityValue={{
          max: maximumValue,
          min: minimumValue,
          now: value,
        }}
        aria-valuemax={maximumValue}
        aria-valuemin={minimumValue}
        aria-valuenow={value}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "increment") {
            nudge(1);
          } else if (event.nativeEvent.actionName === "decrement") {
            nudge(-1);
          }
        }}
        maximumTrackTintColor={colors.accentSecondary}
        maximumValue={maximumValue}
        minimumTrackTintColor={colors.accent}
        minimumValue={minimumValue}
        onValueChange={onValueChange}
        step={1}
        style={[styles.slider, compact ? styles.sliderCompact : null]}
        testID={testID}
        thumbTintColor={colors.accentStrong}
        value={value}
      />
      {showRange ? (
        <View style={styles.rangeRow}>
          <Text
            maxFontSizeMultiplier={fontScale.compact}
            numberOfLines={1}
            style={[styles.rangeLabel, compact ? styles.rangeLabelCompact : null]}
          >
            {minimumValue}
            {valueSuffix}
          </Text>
          <Text
            maxFontSizeMultiplier={fontScale.compact}
            numberOfLines={1}
            style={[styles.rangeLabel, compact ? styles.rangeLabelCompact : null]}
          >
            {maximumValue}
            {valueSuffix}
          </Text>
        </View>
      ) : null}
      {hint ? <Text style={[styles.hint, compact ? styles.hintCompact : null]}>{hint}</Text> : null}
    </View>
  );
}

type StepperButtonProps = {
  disabled: boolean;
  icon: "minus" | "plus";
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
  testID: string;
};

function StepperButton({ disabled, icon, label, onPress, styles, testID }: StepperButtonProps) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.stepperButton,
        disabled ? styles.stepperButtonDisabled : null,
        pressed && !disabled ? styles.stepperButtonPressed : null,
      ]}
      testID={testID}
    >
      <Feather name={icon} size={18} style={styles.stepperIcon} />
    </Pressable>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
  group: {
    gap: spacing.sm,
  },
  row: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    justifyContent: "space-between",
  },
  stepper: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.xs,
  },
  stepperButton: {
    alignItems: "center",
    backgroundColor: colors.accentSoft,
    borderRadius: radii.control,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  stepperButtonDisabled: {
    opacity: 0.45,
  },
  stepperButtonPressed: {
    opacity: 0.75,
  },
  stepperIcon: {
    color: colors.accentText,
  },
  stepperValue: {
    color: colors.accentText,
    fontSize: 18,
    fontWeight: "700",
    minWidth: 56,
    textAlign: "center",
  },
  label: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  labelCompact: {
    fontSize: 13,
  },
  inlineValue: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "600",
  },
  inlineValueCompact: {
    fontSize: 12,
  },
  slider: {
    height: 36,
    width: "100%",
  },
  sliderCompact: {
    height: 28,
  },
  rangeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  rangeLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  rangeLabelCompact: {
    fontSize: 11,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  hintCompact: {
    fontSize: 12,
    lineHeight: 17,
  },
  });
