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
  DashboardCycleRibbonViewData,
} from "../../../services/dashboard-cycle-ribbon-service";
import {
  FertileRunRow,
  LoggedDot,
  RibbonHatch,
  ribbonPhaseFill,
} from "../../components/cycle-ribbon-primitives";
import type { AppThemeColors } from "../../theme/tokens";
import { fontScale, spacing } from "../../theme/tokens";
import { useAppTheme, useThemedStyles } from "../../theme/useThemedStyles";

type DashboardCycleRibbonProps = {
  viewData: DashboardCycleRibbonViewData;
};

type Align = "start" | "center" | "end";

const AXIS_LABEL_WIDTH = 96;
// Fits a two-digit day at the dense font cap (12 pt × 1.3).
const SCALE_LABEL_WIDTH = 28;
const CELL_GAP = 2;
const DENSE_CELL_GAP = 1;

// The hero card is one accessible element whose label already carries the
// ribbon summary, so nothing here is read on its own.
export function DashboardCycleRibbon({ viewData }: DashboardCycleRibbonProps) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppTheme();
  const axisDays = viewData.days.length;
  const cellGap = axisDays > 40 ? DENSE_CELL_GAP : CELL_GAP;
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
        {/* A cycle longer than the capped axis can put today past its last
            day: no cell to point at, and the truncated note already says the
            later days are not drawn. */}
        {viewData.todayDay <= axisDays ? (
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
        ) : null}
      </View>

      <View style={[styles.cells, { gap: cellGap }]}>
        {viewData.days.map((day) => (
          <View
            key={day.day}
            style={[
              styles.cell,
              { backgroundColor: cellFill(colors, day) },
              day.isPredictedFlow ? styles.predictedFlow : null,
              day.isToday ? styles.todayCell : null,
            ]}
            testID={`dashboard-cycle-ribbon-day-${String(day.day)}`}
          >
            <CellOverlays day={day.day} flags={day} styles={styles} />
            {day.isToday ? (
              <View style={styles.todayOutline} testID="dashboard-cycle-ribbon-today-outline" />
            ) : null}
          </View>
        ))}
      </View>

      {/* The peak day takes the run's tone, as on web (#1596). */}
      <FertileRunRow
        cellGap={cellGap}
        days={viewData.days}
        style={styles.fertileRow}
        testIDPrefix="dashboard-cycle-ribbon-fertile"
      />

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
  day,
  flags,
  styles,
}: {
  day: number;
  flags: CycleRibbonCellFlags;
  styles: ReturnType<typeof createStyles>;
}) {
  const { colors } = useAppTheme();
  return (
    <>
      {flags.isStartWindow ? <StartWindowHatch styles={styles} /> : null}
      {flags.isLogged ? (
        <LoggedDot
          ringColor={colors.surface}
          size={8}
          testID={`dashboard-cycle-ribbon-logged-${String(day)}`}
          top={3}
        />
      ) : null}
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
  const { colors } = useAppTheme();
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
        { backgroundColor: cellFill(colors, flags) },
        flags.isPredictedFlow ? styles.predictedFlow : null,
      ]}
    >
      {flags.isStartWindow ? <StartWindowHatch styles={styles} /> : null}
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

// The mockup's "Cycle start ≈" tail (web --ribbon-fill-start-window): no
// phase fill, since the phase of a day the period may start on is not claimed,
// and a hatch in the muted text colour straight on the card, 4.5:1 or more in
// both themes.
function StartWindowHatch({ styles }: { styles: ReturnType<typeof createStyles> }) {
  return (
    <RibbonHatch
      ink={String(StyleSheet.flatten(styles.startWindowInk)?.backgroundColor)}
      style={styles.startWindow}
      testID="dashboard-cycle-ribbon-start-hatch"
    />
  );
}

// Web data-phase='unknown' takes the withheld fill (ribbonPhaseFill): no phase
// is named.
function cellFill(colors: AppThemeColors, flags: CycleRibbonCellFlags): string {
  return flags.isStartWindow ? "transparent" : ribbonPhaseFill(colors, flags.phase);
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
    // Room for the pointer above today's outline.
    todayAxisRow: {
      height: 26,
      marginBottom: 3,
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
      height: 26,
    },
    // Not clipped: today's outline sits outside its cell.
    cell: {
      borderRadius: 4,
      flex: 1,
      position: "relative",
    },
    todayCell: {
      zIndex: 1,
    },
    todayOutline: {
      borderColor: colors.text,
      borderRadius: 7,
      borderWidth: 2,
      bottom: -3,
      left: -3,
      position: "absolute",
      right: -3,
      top: -3,
    },
    // Estimated days read lighter than recorded ones.
    predictedFlow: {
      opacity: 0.45,
    },
    startWindow: {
      borderRadius: 4,
      bottom: 0,
      left: 0,
      overflow: "hidden",
      position: "absolute",
      right: 0,
      top: 0,
    },
    startWindowInk: {
      backgroundColor: colors.textMuted,
    },
    // Hangs 2–6 pt under the cells (the root's gap is 4).
    fertileRow: {
      marginTop: -2,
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
      borderRadius: 3.5,
      height: 7,
      width: 7,
    },
    swatchStrip: {
      borderRadius: 2,
      height: 4,
      width: 14,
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
  });
