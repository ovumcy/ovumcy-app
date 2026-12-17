import { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  type DimensionValue,
  type LayoutChangeEvent,
} from "react-native";

import type {
  CycleRibbonCellFlags,
  CycleRibbonPhase,
  DashboardCycleRibbonViewData,
} from "../../../services/dashboard-cycle-ribbon-service";
import type { AppThemeColors } from "../../theme/tokens";
import { fontScale, spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";

type DashboardCycleRibbonProps = {
  viewData: DashboardCycleRibbonViewData;
};

type Align = "start" | "center" | "end";

const AXIS_LABEL_WIDTH = 96;
// Fits a two-digit day at the dense font cap (12 pt × 1.3).
const SCALE_LABEL_WIDTH = 28;

// The hero card is one accessible element whose label already carries the
// ribbon summary, so nothing here is read on its own.
export function DashboardCycleRibbon({ viewData }: DashboardCycleRibbonProps) {
  const styles = useThemedStyles(createStyles);
  const axisDays = viewData.days.length;
  const [axisWidth, setAxisWidth] = useState(0);
  const scaleDays = viewData.days.filter(
    (day) =>
      day.showScaleLabel &&
      !edgeLabelCollidesWithToday(day.day, viewData.todayDay, axisDays, axisWidth),
  );

  return (
    <View
      onLayout={(event: LayoutChangeEvent) => setAxisWidth(event.nativeEvent.layout.width)}
      style={styles.root}
      testID="dashboard-cycle-ribbon"
    >
      <View style={styles.todayAxisRow}>
        <View
          style={[
            styles.todayMarker,
            todayMarkerAlignment(
              axisLabelPosition(
                viewData.todayDay,
                axisDays,
                viewData.todayMarkerAlign,
                axisWidth,
                AXIS_LABEL_WIDTH,
              ),
            ),
          ]}
        >
          <Text
            maxFontSizeMultiplier={fontScale.dense}
            numberOfLines={1}
            style={styles.todayLabel}
            testID="dashboard-cycle-ribbon-today-marker"
          >
            {viewData.todayLabel}
          </Text>
          <View style={styles.todayPointer} />
        </View>
      </View>

      <View style={[styles.cells, axisDays > 40 ? styles.cellsDense : null]}>
        {viewData.days.map((day) => (
          <View
            key={day.day}
            style={[
              styles.cell,
              { backgroundColor: phaseFill(styles, day.phase) },
              day.isPredictedFlow ? styles.predictedFlow : null,
              day.isToday ? styles.todayCell : null,
            ]}
            testID={`dashboard-cycle-ribbon-day-${String(day.day)}`}
          >
            <CellOverlays flags={day} styles={styles} />
          </View>
        ))}
      </View>

      <View style={[styles.fertileRow, axisDays > 40 ? styles.cellsDense : null]}>
        {viewData.days.map((day) => (
          <View
            key={day.day}
            style={[
              styles.fertileSlot,
              day.isFertile
                ? day.isFertilePeak
                  ? styles.fertilePeakFill
                  : styles.fertileFill
                : null,
            ]}
          />
        ))}
      </View>

      <View style={styles.axisRow}>
        {scaleDays.map((day) => (
            <Text
              key={day.day}
              maxFontSizeMultiplier={fontScale.dense}
              numberOfLines={1}
              style={[
                styles.scaleLabel,
                day.isToday ? styles.scaleLabelToday : null,
                axisLabelPosition(
                  day.day,
                  axisDays,
                  // Besides today only day 1 and the last day carry a number.
                  day.isToday ? viewData.todayMarkerAlign : day.day === 1 ? "start" : "end",
                  axisWidth,
                  SCALE_LABEL_WIDTH,
                ),
              ]}
              testID={`dashboard-cycle-ribbon-scale-${String(day.day)}`}
            >
              {String(day.day)}
            </Text>
          ))}
      </View>

      <View style={styles.legend} testID="dashboard-cycle-ribbon-legend">
        {viewData.legend.map((item) => (
          <View
            key={item.key}
            style={styles.legendItem}
            testID={`dashboard-cycle-ribbon-legend-${item.key}`}
          >
            {item.swatches.map((flags, index) => (
              <Swatch flags={flags} key={`${item.key}-${String(index)}`} styles={styles} />
            ))}
            <Text maxFontSizeMultiplier={fontScale.dense} style={styles.legendLabel}>
              {item.label}
            </Text>
          </View>
        ))}
      </View>

      {viewData.truncatedNote ? (
        <Text style={styles.note} testID="dashboard-cycle-ribbon-truncated">
          {viewData.truncatedNote}
        </Text>
      ) : null}
    </View>
  );
}

function CellOverlays({
  flags,
  styles,
}: {
  flags: CycleRibbonCellFlags;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <>
      {flags.isStartWindow ? <View style={styles.startWindow} /> : null}
      {flags.isLogged ? <View style={styles.loggedDot} /> : null}
    </>
  );
}

function Swatch({
  flags,
  styles,
}: {
  flags: CycleRibbonCellFlags;
  styles: ReturnType<typeof createStyles>;
}) {
  if (flags.phase === "beyond" && flags.isFertile) {
    return <View style={[styles.swatchStrip, styles.fertileFill]} />;
  }
  if (flags.phase === "beyond" && flags.isLogged) {
    return <View style={[styles.swatchDot, styles.loggedFill]} />;
  }
  return (
    <View
      style={[
        styles.swatch,
        { backgroundColor: phaseFill(styles, flags.phase) },
        flags.isPredictedFlow ? styles.predictedFlow : null,
      ]}
    >
      {flags.isStartWindow ? <View style={styles.startWindow} /> : null}
    </View>
  );
}

// Labels sit in their own row so a word wider than its day cell is not
// clipped. Once the row is measured a label is centred on its cell and slid
// back inside the row where it would cross an edge: on a 60-day axis a cell is
// a few points wide, so a day-count rule (the service's todayMarkerAlign) let
// "Today" on days 4–6 hang past the left edge. Before the first layout the
// percentage placement below stands in.
function axisLabelPosition(
  day: number,
  axisDays: number,
  align: Align,
  axisWidth: number,
  labelWidth: number,
) {
  if (axisWidth > 0) {
    const left = cellCenter(day, axisDays, axisWidth) - labelWidth / 2;
    if (left <= 0) {
      return { left: 0, textAlign: "left" as const, width: labelWidth };
    }
    if (left + labelWidth >= axisWidth) {
      return { left: axisWidth - labelWidth, textAlign: "right" as const, width: labelWidth };
    }
    return { left, textAlign: "center" as const, width: labelWidth };
  }
  const percent = (value: number): DimensionValue => `${String((value / axisDays) * 100)}%`;
  if (align === "start") {
    return { left: percent(day - 1), textAlign: "left" as const };
  }
  if (align === "end") {
    return { right: percent(axisDays - day), textAlign: "right" as const };
  }
  return {
    left: percent(day - 0.5),
    marginLeft: -AXIS_LABEL_WIDTH / 2,
    textAlign: "center" as const,
    width: AXIS_LABEL_WIDTH,
  };
}

function todayMarkerAlignment(position: ReturnType<typeof axisLabelPosition>) {
  const { textAlign, ...placement } = position;
  return {
    ...placement,
    alignItems:
      textAlign === "left"
        ? ("flex-start" as const)
        : textAlign === "right"
          ? ("flex-end" as const)
          : ("center" as const),
  };
}

function cellCenter(day: number, axisDays: number, axisWidth: number): number {
  return ((day - 0.5) / axisDays) * axisWidth;
}

// The service keeps day 1 and the last day three cells from today; on a long
// axis three cells are narrower than a number, so the measured row decides.
function edgeLabelCollidesWithToday(
  day: number,
  todayDay: number,
  axisDays: number,
  axisWidth: number,
): boolean {
  if (axisWidth <= 0 || day === todayDay || (day !== 1 && day !== axisDays)) {
    return false;
  }
  if (todayDay < 1 || todayDay > axisDays) {
    return false;
  }
  const edgeCenter = day === 1 ? SCALE_LABEL_WIDTH / 2 : axisWidth - SCALE_LABEL_WIDTH / 2;
  const todayCenter = Math.min(
    Math.max(cellCenter(todayDay, axisDays, axisWidth), SCALE_LABEL_WIDTH / 2),
    axisWidth - SCALE_LABEL_WIDTH / 2,
  );
  return Math.abs(todayCenter - edgeCenter) < SCALE_LABEL_WIDTH;
}

function phaseFill(styles: ReturnType<typeof createStyles>, phase: CycleRibbonPhase): string {
  switch (phase) {
    case "menstrual":
      return String(StyleSheet.flatten(styles.phaseMenstrual)?.backgroundColor);
    case "follicular":
      return String(StyleSheet.flatten(styles.phaseFollicular)?.backgroundColor);
    case "ovulation":
      return String(StyleSheet.flatten(styles.phaseOvulation)?.backgroundColor);
    case "luteal":
      return String(StyleSheet.flatten(styles.phaseLuteal)?.backgroundColor);
    // Web data-phase='unknown' takes the withheld fill: no phase is named.
    case "unknown":
    case "withheld":
      return String(StyleSheet.flatten(styles.phaseWithheld)?.backgroundColor);
    case "beyond":
      return "transparent";
  }
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    root: {
      alignSelf: "stretch",
      gap: 4,
    },
    axisRow: {
      height: 18,
      position: "relative",
    },
    todayAxisRow: {
      height: 26,
      position: "relative",
    },
    todayMarker: {
      position: "absolute",
      top: 0,
    },
    todayLabel: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "700",
    },
    todayPointer: {
      borderLeftColor: "transparent",
      borderLeftWidth: 5,
      borderRightColor: "transparent",
      borderRightWidth: 5,
      borderTopColor: colors.text,
      borderTopWidth: 6,
      height: 0,
      marginTop: 1,
      width: 0,
    },
    scaleLabel: {
      color: colors.textMuted,
      fontSize: 12,
      fontVariant: ["tabular-nums"],
      position: "absolute",
      top: 0,
    },
    scaleLabelToday: {
      color: colors.text,
      fontWeight: "700",
    },
    cells: {
      flexDirection: "row",
      gap: 3,
      height: 36,
    },
    cellsDense: {
      gap: 1,
    },
    cell: {
      borderRadius: 4,
      flex: 1,
      overflow: "hidden",
      position: "relative",
    },
    todayCell: {
      borderColor: colors.text,
      borderRadius: 6,
      borderWidth: 2.5,
    },
    // Estimated days read lighter than recorded ones.
    predictedFlow: {
      opacity: 0.45,
    },
    startWindow: {
      bottom: 0,
      left: 0,
      position: "absolute",
      right: 0,
      top: 0,
      backgroundColor: colors.text,
      opacity: 0.28,
    },
    loggedDot: {
      alignSelf: "center",
      backgroundColor: colors.text,
      borderColor: colors.surface,
      borderRadius: 4,
      borderWidth: 1.5,
      height: 8,
      marginTop: 3,
      width: 8,
    },
    fertileRow: {
      flexDirection: "row",
      gap: 3,
      height: 4,
    },
    fertileSlot: {
      flex: 1,
    },
    fertilePeakFill: {
      backgroundColor: colors.ribbonFertilePeak,
    },
    legend: {
      columnGap: spacing.md,
      flexDirection: "row",
      flexWrap: "wrap",
      rowGap: spacing.xs,
    },
    legendItem: {
      alignItems: "center",
      flexDirection: "row",
      gap: 6,
    },
    legendLabel: {
      color: colors.textMuted,
      fontSize: 13,
    },
    swatch: {
      borderColor: colors.lineSoft,
      borderRadius: 4,
      borderWidth: 1,
      height: 14,
      overflow: "hidden",
      width: 14,
    },
    swatchDot: {
      borderRadius: 4,
      height: 8,
      width: 8,
    },
    swatchStrip: {
      borderRadius: 2,
      height: 6,
      width: 20,
    },
    fertileFill: {
      backgroundColor: colors.ribbonFertile,
    },
    loggedFill: {
      backgroundColor: colors.text,
    },
    note: {
      color: colors.textMuted,
      fontSize: 12,
    },
    phaseMenstrual: {
      backgroundColor: colors.ribbonMenstrual,
    },
    phaseFollicular: {
      backgroundColor: colors.ribbonFollicular,
    },
    phaseOvulation: {
      backgroundColor: colors.ribbonOvulation,
    },
    phaseLuteal: {
      backgroundColor: colors.ribbonLuteal,
    },
    phaseWithheld: {
      backgroundColor: colors.ribbonWithheld,
    },
  });
