import { useId } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, Pattern, Rect } from "react-native-svg";

import type { CycleRibbonPhase } from "../../services/dashboard-cycle-ribbon-service";
import type { AppThemeColors } from "../theme/tokens";
import { useAppTheme } from "../theme/useThemedStyles";

// The encoding contract the Today ribbon and the Insights cycle stack share:
// which colour names which phase, how a fertile run and a recorded day are
// marked. Geometry (cell height, dot size) stays with each surface.

// Web --phase-* tokens (data-phase). "beyond" paints nothing; an unknown or
// withheld phase takes the neutral fill.
export function ribbonPhaseFill(colors: AppThemeColors, phase: CycleRibbonPhase): string {
  switch (phase) {
    case "menstrual":
      return colors.ribbonMenstrual;
    case "follicular":
      return colors.ribbonFollicular;
    case "ovulation":
      return colors.ribbonOvulation;
    case "luteal":
      return colors.ribbonLuteal;
    case "unknown":
    case "withheld":
      return colors.ribbonWithheld;
    case "beyond":
      return "transparent";
  }
}

export type FertileRunDay = {
  day: number;
  isFertile: boolean;
  isFertilePeak?: boolean;
};

type FertileRunRowProps = {
  days: readonly FertileRunDay[];
  cellGap: number;
  // The Today ribbon keeps the peak in its own tone (confidence tiers stay
  // distinguishable); the cycle stack draws the whole run in one tone.
  distinctPeak: boolean;
  style?: StyleProp<ViewStyle>;
  testIDPrefix: string;
};

// One continuous line under the cells: each slot is its cell plus half the gap
// on either side, so a run's stretches join; a run's ends stop at the cell's
// edge and are rounded.
export function FertileRunRow({
  days,
  cellGap,
  distinctPeak,
  style,
  testIDPrefix,
}: FertileRunRowProps) {
  const { colors } = useAppTheme();

  return (
    <View style={[fertileStyles.row, { marginHorizontal: -cellGap / 2 }, style]}>
      {days.map((day, index) => (
        <View key={day.day} style={fertileStyles.slot}>
          {day.isFertile ? (
            <View
              style={[
                fertileStyles.line,
                {
                  backgroundColor:
                    distinctPeak && day.isFertilePeak
                      ? colors.ribbonFertilePeak
                      : colors.ribbonFertile,
                },
                days[index - 1]?.isFertile
                  ? null
                  : [fertileStyles.runStart, { left: cellGap / 2 }],
                days[index + 1]?.isFertile
                  ? null
                  : [fertileStyles.runEnd, { right: cellGap / 2 }],
              ]}
              testID={`${testIDPrefix}-${String(day.day)}`}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

const fertileStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    height: 4,
  },
  slot: {
    flex: 1,
    position: "relative",
  },
  line: {
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  runStart: {
    borderBottomLeftRadius: 2,
    borderTopLeftRadius: 2,
  },
  runEnd: {
    borderBottomRightRadius: 2,
    borderTopRightRadius: 2,
  },
});

type LoggedDotProps = {
  size: number;
  top: number;
  // The card the dot sits on: the 1 pt ring keeps it apart from the cell.
  ringColor: string;
};

// A recorded day: the ink dot near the top of the cell.
export function LoggedDot({ size, top, ringColor }: LoggedDotProps) {
  const { colors } = useAppTheme();

  return (
    <View
      style={{
        alignSelf: "center",
        backgroundColor: colors.text,
        borderColor: ringColor,
        borderRadius: size / 2,
        borderWidth: 1,
        height: size,
        marginTop: top,
        width: size,
      }}
    />
  );
}

type RibbonHatchProps = {
  ink: string;
  style: StyleProp<ViewStyle>;
  testID?: string;
};

// Diagonal strokes in `ink` over whatever the parent paints: the mark for an
// estimated start window and for a band cut off at the axis cap.
export function RibbonHatch({ ink, style, testID }: RibbonHatchProps) {
  const patternId = `ribbon-hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <View pointerEvents="none" style={style} testID={testID}>
      <Svg height="100%" width="100%">
        <Defs>
          <Pattern
            height={4}
            id={patternId}
            patternTransform="rotate(-48)"
            patternUnits="userSpaceOnUse"
            width={4}
          >
            <Rect fill={ink} height={4} width={1.5} x={2.5} y={0} />
          </Pattern>
        </Defs>
        <Rect fill={`url(#${patternId})`} height="100%" width="100%" x={0} y={0} />
      </Svg>
    </View>
  );
}
