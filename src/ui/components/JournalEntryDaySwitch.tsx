import { Pressable, StyleSheet, Text, View } from "react-native";

import type {
  JournalEntryDay,
  JournalEntrySwitchViewData,
} from "../../services/dashboard-view-service";
import type { AppThemeColors } from "../theme/tokens";
import { radii } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type JournalEntryDaySwitchProps = {
  disabled?: boolean;
  onSelect: (day: JournalEntryDay) => void;
  viewData: JournalEntrySwitchViewData;
};

export function JournalEntryDaySwitch({
  disabled = false,
  onSelect,
  viewData,
}: JournalEntryDaySwitchProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <View
      accessibilityLabel={viewData.groupLabel}
      accessibilityRole="radiogroup"
      style={styles.group}
      testID="journal-entry-day-switch"
    >
      {viewData.options.map((option) => {
        const isSelected = option.day === viewData.selected;
        return (
          <Pressable
            key={option.day}
            accessibilityLabel={option.accessibilityLabel}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, disabled }}
            aria-checked={isSelected}
            disabled={disabled}
            hitSlop={4}
            onPress={() => {
              if (!isSelected) {
                onSelect(option.day);
              }
            }}
            style={[styles.option, isSelected ? styles.optionSelected : null]}
            testID={`journal-entry-day-${option.day}`}
          >
            <Text
              style={[styles.label, isSelected ? styles.labelSelected : null]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    group: {
      alignSelf: "flex-start",
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.lineSoft,
      borderRadius: radii.pill,
      borderWidth: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 4,
      maxWidth: "100%",
      padding: 4,
    },
    option: {
      alignItems: "center",
      borderRadius: radii.pill,
      justifyContent: "center",
      minHeight: 40,
      minWidth: 0,
      paddingHorizontal: 14,
      paddingVertical: 4,
    },
    optionSelected: {
      backgroundColor: colors.accentSoft,
    },
    label: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: "600",
    },
    labelSelected: {
      color: colors.accentText,
    },
  });
