import { StyleSheet, Text, View, useWindowDimensions } from "react-native";

import type {
  StatsCycleStackCell,
  StatsCycleStackLegendItem,
} from "../../../services/stats-cycle-stack-service";
import type { StatsViewData } from "../../../services/stats-view-service";
import { FeatureCard } from "../../components/FeatureCard";
import {
  FertileRunRow,
  LoggedDot,
  RibbonHatch,
  ribbonPhaseFill,
} from "../../components/cycle-ribbon-primitives";
import type { AppThemeColors } from "../../theme/tokens";
import { fontScale, spacing } from "../../theme/tokens";
import { useAppTheme, useThemedStyles } from "../../theme/useThemedStyles";
import type { StatsOverviewStyles } from "./stats-overview-styles";

// Web: 36 px cells, 26 px at <= 640 px wide.
const COMPACT_MAX_WIDTH = 640;
const CELL_HEIGHT = 36;
const COMPACT_CELL_HEIGHT = 26;
const CELL_GAP = 2;
// Web: the fertile line hangs 6 px under the cells and is 4 px tall.
const FERTILE_LINE_OFFSET = 2;
// Web: the hatched cap at the edge of a band cut off at the axis.
const TRUNCATION_CAP_WIDTH = 7;
const LOGGED_DOT_SIZE = 6;
const LOGGED_DOT_TOP = 4;
// Web: the bare cycle length, with no phase claim, is the follicular colour at
// this opacity.
const UNLABELLED_OPACITY = 0.35;
const SWATCH_WIDTH = 16;
const SWATCH_HEIGHT = 12;

type StatsOverviewCycleStackSectionProps = {
  styles: StatsOverviewStyles;
  viewData: StatsViewData;
};

export function StatsOverviewCycleStackSection({
  styles: statsStyles,
  viewData,
}: StatsOverviewCycleStackSectionProps) {
  const stack = viewData.cycleStack;
  const { width } = useWindowDimensions();
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  if (!stack) {
    return null;
  }
  const cellHeight = width <= COMPACT_MAX_WIDTH ? COMPACT_CELL_HEIGHT : CELL_HEIGHT;

  return (
    <FeatureCard
      description={stack.subtitle}
      testID="stats-cycle-stack"
      title={stack.title}
    >
      <View style={styles.notes}>
        <Text style={statsStyles.helperText} testID="stats-cycle-stack-count">
          {stack.countNote}
        </Text>
        {stack.hiddenNote ? (
          <Text style={statsStyles.helperText} testID="stats-cycle-stack-hidden-note">
            {stack.hiddenNote}
          </Text>
        ) : null}
      </View>

      <View accessibilityRole="list" style={styles.rows}>
        {stack.rows.map((row) => (
          // One element per row: the label is the row in words, the visible
          // date, band and length beside it are not read a second time.
          <View
            accessibilityLabel={row.accessibilityLabel}
            accessible
            key={row.key}
            style={styles.row}
            testID="stats-cycle-stack-row"
          >
            <Text
              maxFontSizeMultiplier={fontScale.dense}
              style={styles.dateLabel}
              testID="stats-cycle-stack-date"
            >
              {row.dateLabel}
            </Text>
            <View style={styles.band}>
              <View style={[styles.cells, { height: cellHeight }]}>
                {row.days.map((cell) => (
                  <View
                    key={cell.day}
                    style={[styles.cell, { backgroundColor: cellFill(colors, cell) }]}
                    testID={`stats-cycle-stack-day-${row.key}-${String(cell.day)}`}
                  >
                    {cell.isLogged ? (
                      <LoggedDot
                        ringColor={colors.surfaceElevated}
                        size={LOGGED_DOT_SIZE}
                        top={LOGGED_DOT_TOP}
                      />
                    ) : null}
                  </View>
                ))}
                {row.truncated ? (
                  <RibbonHatch
                    ink={colors.textMuted}
                    style={styles.truncationCap}
                    testID="stats-cycle-stack-truncated-cap"
                  />
                ) : null}
              </View>
              <FertileRunRow
                cellGap={CELL_GAP}
                days={row.days}
                distinctPeak={false}
                style={styles.fertileRow}
                testIDPrefix={`stats-cycle-stack-fertile-${row.key}`}
              />
            </View>
            <View style={styles.lengthColumn}>
              <Text
                maxFontSizeMultiplier={fontScale.dense}
                style={styles.lengthLabel}
                testID="stats-cycle-stack-length"
              >
                {row.lengthLabel}
              </Text>
              {row.noShiftTag ? (
                <Text
                  maxFontSizeMultiplier={fontScale.dense}
                  style={styles.noShiftTag}
                  testID="stats-cycle-stack-no-shift-tag"
                >
                  {row.noShiftTag}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>

      {/* The swatches are the stack's own cells at key size, so a colour in
          the legend is the colour in the rows by construction. */}
      <View style={styles.legend} testID="stats-cycle-stack-legend">
        {stack.legend.map((item) => (
          <View key={item.key} style={styles.legendItem} testID={`stats-cycle-stack-legend-${item.key}`}>
            <LegendSwatch colors={colors} item={item} styles={styles} />
            <Text style={styles.legendLabel}>{item.label}</Text>
          </View>
        ))}
      </View>
      {stack.estimateNote ? (
        <Text style={statsStyles.helperText} testID="stats-cycle-stack-estimate">
          {stack.estimateNote}
        </Text>
      ) : null}
      {stack.noShiftNote ? (
        <Text style={statsStyles.helperText} testID="stats-cycle-stack-no-shift-note">
          {stack.noShiftNote}
        </Text>
      ) : null}
      {stack.truncatedNote ? (
        <Text style={statsStyles.helperText} testID="stats-cycle-stack-truncated-note">
          {stack.truncatedNote}
        </Text>
      ) : null}
    </FeatureCard>
  );
}

function LegendSwatch({
  colors,
  item,
  styles,
}: {
  colors: AppThemeColors;
  item: StatsCycleStackLegendItem;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View
      style={[
        styles.swatch,
        {
          backgroundColor: cellFill(colors, {
            day: 1,
            inCycle: true,
            phase: item.phase,
            isFertile: item.isFertile,
            isLogged: item.isLogged,
          }),
        },
      ]}
    >
      {item.isFertile ? <View style={styles.swatchFertileLine} /> : null}
      {item.isLogged ? (
        <LoggedDot ringColor={colors.surfaceElevated} size={LOGGED_DOT_SIZE} top={3} />
      ) : null}
    </View>
  );
}

function cellFill(colors: AppThemeColors, cell: StatsCycleStackCell): string {
  if (!cell.inCycle) {
    return "transparent";
  }
  return cell.phase
    ? ribbonPhaseFill(colors, cell.phase)
    : withOpacity(ribbonPhaseFill(colors, "follicular"), UNLABELLED_OPACITY);
}

// The ribbon tokens are #rrggbb.
function withOpacity(hex: string, opacity: number): string {
  const channel = (offset: number) => parseInt(hex.slice(offset, offset + 2), 16);
  return `rgba(${String(channel(1))}, ${String(channel(3))}, ${String(channel(5))}, ${String(opacity)})`;
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    notes: {
      gap: 2,
    },
    rows: {
      gap: spacing.sm,
    },
    row: {
      alignItems: "center",
      columnGap: spacing.sm,
      flexDirection: "row",
    },
    dateLabel: {
      color: colors.textMuted,
      fontSize: 12,
      minWidth: 56,
      maxWidth: 96,
      flexShrink: 1,
    },
    // Room under the cells for the fertile line.
    band: {
      flex: 1,
      minWidth: 0,
      paddingBottom: FERTILE_LINE_OFFSET + 4,
      position: "relative",
    },
    cells: {
      columnGap: CELL_GAP,
      flexDirection: "row",
      position: "relative",
    },
    cell: {
      borderRadius: 4,
      flex: 1,
      minWidth: 0,
      position: "relative",
    },
    fertileRow: {
      marginTop: FERTILE_LINE_OFFSET,
    },
    truncationCap: {
      backgroundColor: colors.surfaceMuted,
      borderBottomRightRadius: 4,
      borderTopRightRadius: 4,
      bottom: 0,
      overflow: "hidden",
      position: "absolute",
      right: 0,
      top: 0,
      width: TRUNCATION_CAP_WIDTH,
    },
    lengthColumn: {
      alignItems: "flex-end",
      flexShrink: 1,
      minWidth: 40,
    },
    lengthLabel: {
      color: colors.text,
      fontSize: 12,
      fontVariant: ["tabular-nums"],
      fontWeight: "600",
      textAlign: "right",
    },
    noShiftTag: {
      color: colors.textMuted,
      fontSize: 11,
      textAlign: "right",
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
      borderRadius: 3,
      height: SWATCH_HEIGHT,
      overflow: "hidden",
      position: "relative",
      width: SWATCH_WIDTH,
    },
    // Inside the swatch, where a line hanging below would run into the next
    // item.
    swatchFertileLine: {
      backgroundColor: colors.ribbonFertile,
      bottom: 0,
      height: 4,
      left: 0,
      position: "absolute",
      right: 0,
    },
  });
