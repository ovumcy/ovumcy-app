import { useId } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Defs, Pattern, Rect } from "react-native-svg";

import type { CalendarDayStateKey } from "../../services/calendar-view-service";
import type { AppThemeColors } from "../theme/tokens";
import { useAppTheme, useThemedStyles } from "../theme/useThemedStyles";

// Everything here is a swatch: the day cell's accessibility label, or the
// legend caption beside it, already names the meaning, so the decor stays out
// of the accessibility tree.
const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
  pointerEvents: "none",
} as const;

// 45° stripes over the cell's base fill: an estimate is hatched, a recorded
// fact is solid (web --cal-fill-predicted, 4px stripe in a 9px period).
export function HatchFill({ color }: { color: string }) {
  const patternId = `hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <View {...hidden} style={StyleSheet.absoluteFill}>
      <Svg height="100%" width="100%">
        <Defs>
          <Pattern
            height={9}
            id={patternId}
            patternTransform="rotate(45)"
            patternUnits="userSpaceOnUse"
            width={9}
          >
            <Rect fill={color} height={9} width={4} x={0} y={0} />
          </Pattern>
        </Defs>
        <Rect fill={`url(#${patternId})`} height="100%" width="100%" x={0} y={0} />
      </Svg>
    </View>
  );
}

type CalendarStateDecorProps = {
  stateKey: CalendarDayStateKey | "neutral";
  variant: "grid" | "legend";
};

// The estimated ovulation day is a dashed ring (around the day number in the
// grid); a tentative one — no temperature shift yet — is a short dash.
export function CalendarStateDecor({ stateKey, variant }: CalendarStateDecorProps) {
  const styles = useThemedStyles(createStyles);

  if (stateKey === "ovulation") {
    return (
      <View
        {...hidden}
        style={[
          styles.ovulationRing,
          variant === "grid" ? styles.ovulationRingGrid : styles.ovulationRingLegend,
        ]}
        testID={variant === "grid" ? "calendar-ovulation-ring" : undefined}
      />
    );
  }

  if (stateKey === "ovulation_tentative") {
    return (
      <View
        {...hidden}
        style={[
          styles.ovulationDash,
          variant === "grid" ? styles.ovulationDashGrid : styles.ovulationDashLegend,
        ]}
      />
    );
  }

  return null;
}

export type CalendarLegendSwatchKind =
  | "period"
  | "predicted"
  | "pre_fertile"
  | "fertility_edge"
  | "fertility_peak"
  | "ovulation"
  | "ovulation_tentative"
  | "logged"
  | "sex";

// Paints exactly what the cell paints for that state, at legend size.
export function CalendarLegendSwatch({ kind }: { kind: CalendarLegendSwatchKind }) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppTheme();

  switch (kind) {
    case "ovulation":
    case "ovulation_tentative":
      return <CalendarStateDecor stateKey={kind} variant="legend" />;
    case "logged":
      return <View {...hidden} style={styles.loggedDot} />;
    case "sex":
      return (
        <Text {...hidden} style={styles.sexHeart}>
          ♥
        </Text>
      );
    case "predicted":
      return (
        <View {...hidden} style={[styles.swatch, styles.swatchPredicted]}>
          <HatchFill color={colors.calendarPredictedHatch} />
        </View>
      );
    case "pre_fertile":
      return (
        <View {...hidden} style={[styles.swatch, styles.swatchPreFertile]}>
          <View style={styles.swatchPreFertileRing} />
        </View>
      );
    case "period":
      return <View {...hidden} style={[styles.swatch, styles.swatchPeriod]} />;
    case "fertility_edge":
      return <View {...hidden} style={[styles.swatch, styles.swatchEdge]} />;
    case "fertility_peak":
      return <View {...hidden} style={[styles.swatch, styles.swatchPeak]} />;
  }
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    ovulationRing: {
      borderColor: colors.calendarOvulationRing,
      borderRadius: 999,
      borderStyle: "dashed",
      borderWidth: 1.5,
    },
    ovulationRingGrid: {
      height: 30,
      position: "absolute",
      width: 30,
    },
    ovulationRingLegend: {
      height: 14,
      width: 14,
    },
    ovulationDash: {
      backgroundColor: colors.calendarTentativeDash,
      borderRadius: 999,
    },
    ovulationDashGrid: {
      height: 3,
      width: 12,
    },
    ovulationDashLegend: {
      height: 3,
      width: 14,
    },
    swatch: {
      borderRadius: 4,
      borderWidth: 1,
      height: 14,
      overflow: "hidden",
      width: 14,
    },
    swatchPeriod: {
      backgroundColor: colors.calendarPeriodBg,
      borderColor: colors.calendarPeriodBorder,
    },
    swatchPredicted: {
      backgroundColor: colors.calendarPredictedBg,
      borderColor: colors.calendarPredictedBorder,
      borderStyle: "dashed",
    },
    swatchPreFertile: {
      backgroundColor: colors.calendarPreFertileBg,
      borderColor: colors.calendarPreFertileBorder,
      padding: 2,
    },
    swatchPreFertileRing: {
      borderColor: colors.calendarPreFertileBorder,
      borderRadius: 2,
      borderWidth: 1,
      flex: 1,
    },
    swatchEdge: {
      backgroundColor: colors.calendarFertilityEdgeBg,
      borderColor: colors.calendarFertilityEdgeBorder,
    },
    swatchPeak: {
      backgroundColor: colors.calendarFertilityPeakBg,
      borderColor: colors.calendarFertilityPeakBorder,
    },
    loggedDot: {
      backgroundColor: colors.textMuted,
      borderRadius: 999,
      height: 6,
      marginHorizontal: 4,
      width: 6,
    },
    sexHeart: {
      color: colors.calendarSexMarker,
      fontSize: 13,
      fontWeight: "700",
      lineHeight: 14,
    },
  });
