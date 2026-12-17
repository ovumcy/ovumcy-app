import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { CalendarDayCellViewData } from "../../services/calendar-view-service";
import type { AppThemeColors } from "../theme/tokens";
import { fontScale } from "../theme/tokens";
import { useAppTheme, useThemedStyles } from "../theme/useThemedStyles";
import { CalendarStateDecor, HatchFill } from "./CalendarStateDecor";

type CalendarMonthGridProps = {
  days: CalendarDayCellViewData[];
  onSelectDay: (day: CalendarDayCellViewData) => void;
  weekdayLabels: string[];
};

const CELL_GAP = 4;
// 44pt is the touch-target floor; wider phones get near-square cells.
const MIN_CELL_HEIGHT = 44;
const MAX_CELL_HEIGHT = 60;

export function CalendarMonthGrid({
  days,
  onSelectDay,
  weekdayLabels,
}: CalendarMonthGridProps) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppTheme();
  const [gridWidth, setGridWidth] = useState(0);
  const weeks = useMemo(() => {
    const rows: CalendarDayCellViewData[][] = [];
    for (let index = 0; index < days.length; index += 7) {
      rows.push(days.slice(index, index + 7));
    }
    return rows;
  }, [days]);
  const cellHeight =
    gridWidth > 0
      ? Math.max(
          MIN_CELL_HEIGHT,
          Math.min(MAX_CELL_HEIGHT, Math.round((gridWidth - CELL_GAP * 6) / 7)),
        )
      : MIN_CELL_HEIGHT;

  return (
    <View style={styles.wrapper}>
      <View style={styles.weekdayRow}>
        {weekdayLabels.map((label) => (
          <Text
            key={label}
            maxFontSizeMultiplier={fontScale.dense}
            numberOfLines={1}
            style={styles.weekdayLabel}
          >
            {label}
          </Text>
        ))}
      </View>

      <View
        onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
        style={styles.grid}
      >
        {weeks.map((week, weekIndex) => (
          <View key={`week-${weekIndex}`} style={styles.weekRow}>
            {week.map((day) => {
              const isPlainOutside = !day.isCurrentMonth && day.stateKey === "neutral";

              return (
                <Pressable
                  accessibilityLabel={day.accessibilityLabel}
                  accessibilityRole="button"
                  accessibilityState={{ selected: day.isSelected }}
                  aria-selected={day.isSelected}
                  key={day.date}
                  onPress={() => onSelectDay(day)}
                  style={[
                    styles.cell,
                    { minHeight: cellHeight },
                    isPlainOutside ? styles.cellOutsideMonth : null,
                    day.stateKey === "period" ? styles.cellPeriod : null,
                    day.stateKey === "predicted" ? styles.cellPredicted : null,
                    day.stateKey === "pre_fertile" ? styles.cellPreFertile : null,
                    day.stateKey === "fertility_edge" ? styles.cellFertilityEdge : null,
                    day.stateKey === "fertility_peak" || day.stateKey === "ovulation"
                      ? styles.cellFertilityPeak
                      : null,
                    day.stateKey === "ovulation_tentative"
                      ? styles.cellOvulationTentative
                      : null,
                    !day.isCurrentMonth && !isPlainOutside ? styles.cellOutsideFaded : null,
                  ]}
                  testID={`calendar-day-${day.date}`}
                >
                  {day.stateKey === "predicted" ? (
                    <HatchFill color={colors.calendarPredictedHatch} />
                  ) : null}
                  {day.stateKey === "pre_fertile" ? (
                    <View pointerEvents="none" style={styles.preFertileRing} />
                  ) : null}
                  {day.isSelected ? (
                    <View
                      pointerEvents="none"
                      style={styles.selectedOutline}
                      testID={`calendar-selected-${day.date}`}
                    />
                  ) : day.isToday ? (
                    <View
                      pointerEvents="none"
                      style={styles.todayOutline}
                      testID={`calendar-today-${day.date}`}
                    />
                  ) : null}

                  <View style={styles.numberSlot}>
                    {day.stateKey === "ovulation" ? (
                      <CalendarStateDecor stateKey="ovulation" variant="grid" />
                    ) : null}
                    <Text
                      maxFontSizeMultiplier={fontScale.dense}
                      numberOfLines={1}
                      style={[
                        styles.dayLabel,
                        !day.isCurrentMonth ? styles.dayLabelMuted : null,
                        day.isToday || day.isSelected ? styles.dayLabelAccent : null,
                      ]}
                    >
                      {day.label}
                    </Text>
                  </View>

                  <View style={styles.markers}>
                    {day.stateKey === "ovulation_tentative" ? (
                      <CalendarStateDecor stateKey="ovulation_tentative" variant="grid" />
                    ) : null}
                    {day.hasData ? (
                      <View
                        style={styles.dataMarker}
                        testID={`calendar-marker-data-${day.date}`}
                      />
                    ) : null}
                    {day.hasSex ? (
                      // The day cell's accessibility label already states what
                      // the heart means, so the raw "♥" stays out of the
                      // reading order.
                      <Text
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                        maxFontSizeMultiplier={fontScale.dense}
                        style={styles.heartMarker}
                        testID={`calendar-marker-sex-${day.date}`}
                      >
                        ♥
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    wrapper: {
      gap: 8,
    },
    weekdayRow: {
      flexDirection: "row",
      gap: CELL_GAP,
    },
    weekdayLabel: {
      color: colors.textMuted,
      flex: 1,
      fontSize: 12,
      fontWeight: "600",
      textAlign: "center",
    },
    grid: {
      gap: CELL_GAP,
    },
    weekRow: {
      flexDirection: "row",
      gap: CELL_GAP,
    },
    cell: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: 14,
      borderWidth: 1,
      flex: 1,
      gap: 2,
      justifyContent: "center",
      minWidth: 0,
      overflow: "hidden",
      paddingVertical: 4,
      position: "relative",
    },
    cellOutsideMonth: {
      backgroundColor: "transparent",
      borderColor: "transparent",
    },
    cellOutsideFaded: {
      opacity: 0.6,
    },
    cellPeriod: {
      backgroundColor: colors.calendarPeriodBg,
      borderColor: colors.calendarPeriodBorder,
    },
    cellPredicted: {
      backgroundColor: colors.calendarPredictedBg,
      borderColor: colors.calendarPredictedBorder,
      borderStyle: "dashed",
    },
    cellPreFertile: {
      backgroundColor: colors.calendarPreFertileBg,
      borderColor: colors.calendarPreFertileBorder,
    },
    cellFertilityEdge: {
      backgroundColor: colors.calendarFertilityEdgeBg,
      borderColor: colors.calendarFertilityEdgeBorder,
    },
    cellFertilityPeak: {
      backgroundColor: colors.calendarFertilityPeakBg,
      borderColor: colors.calendarFertilityPeakBorder,
    },
    cellOvulationTentative: {
      backgroundColor: colors.calendarTentativeBg,
      borderColor: colors.calendarTentativeBorder,
      borderStyle: "dashed",
    },
    preFertileRing: {
      borderColor: colors.calendarPreFertileBorder,
      borderRadius: 11,
      borderWidth: 1,
      bottom: 2,
      left: 2,
      position: "absolute",
      right: 2,
      top: 2,
    },
    // The selected day: a 2pt accent edge drawn over the state border.
    selectedOutline: {
      borderColor: colors.accentText,
      borderRadius: 14,
      borderWidth: 2,
      bottom: -1,
      left: -1,
      position: "absolute",
      right: -1,
      top: -1,
    },
    // Today: a 1pt accent line inside the state border, so it reads over any
    // fill without replacing the state's own edge.
    todayOutline: {
      borderColor: colors.accentText,
      borderRadius: 13,
      borderWidth: 1,
      bottom: 0,
      left: 0,
      position: "absolute",
      right: 0,
      top: 0,
    },
    numberSlot: {
      alignItems: "center",
      height: 30,
      justifyContent: "center",
      width: 30,
    },
    dayLabel: {
      color: colors.text,
      fontSize: 16,
      fontVariant: ["tabular-nums"],
      fontWeight: "600",
      textAlign: "center",
    },
    dayLabelMuted: {
      color: colors.textMuted,
    },
    dayLabelAccent: {
      color: colors.accentText,
      fontWeight: "700",
    },
    markers: {
      alignItems: "center",
      flexDirection: "row",
      gap: 3,
      height: 8,
      justifyContent: "center",
    },
    dataMarker: {
      backgroundColor: colors.textMuted,
      borderRadius: 999,
      height: 5,
      width: 5,
    },
    heartMarker: {
      color: colors.calendarSexMarker,
      fontSize: 9,
      fontWeight: "700",
      lineHeight: 10,
    },
  });
