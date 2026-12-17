import { Feather } from "@expo/vector-icons";
import { type ReactNode, useState } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";

import type { AppThemeColors } from "../theme/tokens";
import { fontScale, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type ChoiceGroupProps<T extends string | number> = {
  options: readonly {
    value: T;
    label: string;
    secondaryLabel?: string;
  }[];
  selectedValue?: T | undefined;
  onSelect: (value: T) => void;
  layout?: "stack" | "grid2" | "grid3";
  contentAlign?: "leading" | "center";
  compact?: boolean;
  /**
   * Visible field label that introduces this group (e.g. "Prediction mode").
   * The tiles are radios, so without a group name a screen reader announces
   * only "<option>, radio button" and the user has to remember which question
   * they are answering. Callers pass the same string they render above the
   * group — never a second, invented one.
   */
  groupLabel?: string | undefined;
  onClearSelection?: () => void;
  testIDPrefix?: string;
  // "radio": full-width rows with a leading radio mark (onboarding goal list).
  // "check": centred tiles, the chosen one with a check and an accent edge.
  appearance?: "tile" | "radio" | "check";
};

export function ChoiceGroup<T extends string | number>({
  options,
  selectedValue,
  onSelect,
  layout = "stack",
  contentAlign = "leading",
  compact = false,
  groupLabel,
  onClearSelection,
  testIDPrefix,
  appearance = "tile",
}: ChoiceGroupProps<T>) {
  const isRadio = appearance === "radio";
  const isCheck = appearance === "check";
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const availableWidth = measuredWidth ?? width;
  const resolvedColumnCount = isRadio
    ? 1
    : resolveChoiceGroupColumnCount(layout, compact, availableWidth);

  function handleLayout(event: LayoutChangeEvent) {
    const nextWidth = event.nativeEvent.layout.width;
    setMeasuredWidth((current) =>
      current === nextWidth || nextWidth <= 0 ? current : nextWidth,
    );
  }

  return (
    <View
      accessibilityLabel={groupLabel}
      accessibilityRole="radiogroup"
      onLayout={handleLayout}
      style={[
        styles.group,
        compact ? styles.groupCompact : null,
        resolvedColumnCount > 1 ? styles.groupWrapped : null,
      ]}
      testID={testIDPrefix ? `${testIDPrefix}-group` : undefined}
    >
      {options.map((option) => (
        <Pressable
          key={option.value}
          // The check glyph is decoration; the tile is named by its label.
          {...(isCheck ? { accessibilityLabel: option.label } : {})}
          accessibilityRole="radio"
          accessibilityState={{ checked: selectedValue === option.value }}
          aria-checked={selectedValue === option.value}
          onPress={() => {
            if (selectedValue === option.value && onClearSelection) {
              onClearSelection();
              return;
            }

            onSelect(option.value);
          }}
          style={[
            styles.tile,
            compact ? styles.tileCompact : null,
            resolvedColumnCount === 2 ? styles.tileGridTwo : null,
            resolvedColumnCount === 3 ? styles.tileGridThree : null,
            contentAlign === "center" && !isRadio ? styles.tileCentered : null,
            isRadio ? styles.tileRadio : null,
            isCheck ? styles.tileCheck : null,
            selectedValue === option.value ? styles.tileActive : null,
            isCheck && selectedValue === option.value ? styles.tileCheckActive : null,
          ]}
          testID={testIDPrefix ? `${testIDPrefix}-${option.value}` : undefined}
        >
          {isRadio ? (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                styles.radioMark,
                selectedValue === option.value ? styles.radioMarkActive : null,
              ]}
            >
              {selectedValue === option.value ? <View style={styles.radioDot} /> : null}
            </View>
          ) : null}
          {isCheck && selectedValue === option.value ? (
            <Feather
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              name="check"
              size={16}
              style={styles.check}
            />
          ) : null}
          <ChoiceLabels isRadio={isRadio} style={styles.radioCopy}>
            <Text
              style={[
                styles.label,
                isRadio ? styles.labelRadio : null,
                isCheck ? styles.labelCheck : null,
                contentAlign === "center" && !isRadio ? styles.labelCentered : null,
                selectedValue === option.value ? styles.labelActive : null,
              ]}
            >
              {option.label}
            </Text>
            {option.secondaryLabel ? (
              <Text
                maxFontSizeMultiplier={fontScale.compact}
                style={[
                  styles.secondaryLabel,
                  isRadio ? styles.secondaryLabelRadio : null,
                  contentAlign === "center" && !isRadio ? styles.labelCentered : null,
                  selectedValue === option.value ? styles.labelActive : null,
                ]}
              >
                {option.secondaryLabel}
              </Text>
            ) : null}
          </ChoiceLabels>
        </Pressable>
      ))}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    group: {
      gap: spacing.sm,
    },
    groupCompact: {
      gap: spacing.xs,
    },
    groupWrapped: {
      flexDirection: "row",
      flexWrap: "wrap",
    },
    tile: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderRadius: 14,
      borderWidth: 1,
      gap: 2,
      minHeight: 40,
      minWidth: 0,
      overflow: "hidden",
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    tileCompact: {
      minHeight: 36,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    tileGridTwo: {
      flexBasis: "48%",
      flexGrow: 1,
      minWidth: 0,
    },
    tileGridThree: {
      flexBasis: "31%",
      flexGrow: 1,
      minWidth: 0,
    },
    tileCentered: {
      alignItems: "center",
      justifyContent: "center",
    },
    tileRadio: {
      alignItems: "center",
      borderRadius: 14,
      flexDirection: "row",
      gap: spacing.sm,
      minHeight: 48,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    tileCheck: {
      alignItems: "center",
      borderRadius: 16,
      flexDirection: "row",
      gap: 6,
      justifyContent: "center",
      minHeight: 48,
    },
    tileCheckActive: {
      borderColor: colors.accent,
      borderWidth: 2,
    },
    check: {
      color: colors.accentText,
    },
    radioCopy: {
      flex: 1,
      gap: 2,
      minWidth: 0,
    },
    radioMark: {
      alignItems: "center",
      borderColor: colors.borderField,
      borderRadius: 999,
      borderWidth: 1.5,
      height: 20,
      justifyContent: "center",
      width: 20,
    },
    radioMarkActive: {
      borderColor: colors.accentStrong,
    },
    radioDot: {
      backgroundColor: colors.accent,
      borderRadius: 999,
      height: 10,
      width: 10,
    },
    tileActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accentStrong,
    },
    label: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 13,
      fontWeight: "600",
      minWidth: 0,
    },
    labelCentered: {
      textAlign: "center",
      width: "100%",
    },
    secondaryLabel: {
      color: colors.textMuted,
      fontSize: 10,
      lineHeight: 13,
    },
    labelCheck: {
      fontSize: 15,
      fontWeight: "500",
    },
    labelRadio: {
      fontSize: 15,
      fontWeight: "500",
    },
    secondaryLabelRadio: {
      fontSize: 12,
      lineHeight: 16,
    },
    labelActive: {
      color: colors.accentText,
    },
  });

// Radio rows wrap the labels in one flexible column beside the mark; tiles keep
// the labels as direct children so their centring is unchanged.
function ChoiceLabels({
  children,
  isRadio,
  style,
}: {
  children: ReactNode;
  isRadio: boolean;
  style: StyleProp<ViewStyle>;
}) {
  return isRadio ? <View style={style}>{children}</View> : <>{children}</>;
}

export function resolveChoiceGroupColumnCount(
  layout: NonNullable<ChoiceGroupProps<string | number>["layout"]>,
  compact: boolean,
  availableWidth: number,
) {
  if (layout === "grid2") {
    return 2;
  }

  if (layout === "grid3") {
    return availableWidth >= 360 ? 3 : 2;
  }

  if (!compact) {
    return 1;
  }

  if (availableWidth >= 520) {
    return 3;
  }

  return availableWidth >= 340 ? 2 : 1;
}
