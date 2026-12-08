import { StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { formatLocaleTemperature } from "../../services/temperature-policy";
import type { AppThemeColors } from "../theme/tokens";
import { fontScale, spacing } from "../theme/tokens";
import { useAppTheme, useThemedStyles } from "../theme/useThemedStyles";

export type StatsBarChartPoint = {
  key: string;
  label: string;
  value: number;
  // Drawn in square brackets with a muted bar: a value kept on the chart that
  // a computation (the BBT shift detector) left out.
  bracketed?: boolean;
  // A comparison value drawn as a dotted mark across the bar's track (the
  // previous cycle's BBT on the same cycle day); it widens the domain.
  overlayValue?: number | null;
};

const BAR_TRACK_HEIGHT = 132;
const AXIS_LABEL_OFFSET = 28;
const CHART_PADDING = spacing.md;
// Columns on a 320dp phone are ~34dp wide at 6 points and shrink from there;
// a "36.31" label needs ~34dp, so more points than this stand their labels up.
const MAX_HORIZONTAL_LABEL_POINTS = 6;
// Generous per-glyph width of the 12dp bold value label, and its line height.
const VALUE_LABEL_CHAR_WIDTH = 7.5;
const VALUE_LABEL_LINE_HEIGHT = 16;

type StatsBarChartProps = {
  accentColor?: string;
  accessibilityLabel?: string;
  baselineValue?: number | null;
  emptyLabel: string;
  points: StatsBarChartPoint[];
  scaleMode?: "range" | "zero";
  testID?: string;
  numberLocale?: string;
  trimTrailingZeros?: boolean;
  valueDecimals?: number;
  valueSuffix: string;
};

export function StatsBarChart({
  accentColor,
  accessibilityLabel,
  baselineValue,
  emptyLabel,
  points,
  scaleMode = "zero",
  numberLocale,
  testID,
  trimTrailingZeros = false,
  valueDecimals = 0,
  valueSuffix,
}: StatsBarChartProps) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppTheme();
  const { fontScale: osFontScale } = useWindowDimensions();
  const resolvedAccentColor = accentColor ?? colors.accentStrong;

  if (points.length === 0) {
    return (
      <Text style={styles.emptyLabel} testID={testID}>
        {emptyLabel}
      </Text>
    );
  }

  const values = points.map((point) => point.value);
  for (const point of points) {
    if (point.overlayValue !== null && point.overlayValue !== undefined) {
      values.push(point.overlayValue);
    }
  }
  if (baselineValue !== null && baselineValue !== undefined) {
    values.push(baselineValue);
  }

  const labelByKey = new Map(
    points.map((point) => {
      const text = formatValue(
        point.value,
        valueDecimals,
        valueSuffix,
        trimTrailingZeros,
        numberLocale,
      );
      return [point.key, point.bracketed ? `[${text}]` : text] as const;
    }),
  );
  // Past a handful of columns a horizontal label wider than its column is cut
  // to "3." / "36…", so the labels stand on end in a box sized for the longest.
  const rotateValueLabels = points.length > MAX_HORIZONTAL_LABEL_POINTS;
  const textScale = Math.min(Math.max(osFontScale, 1), fontScale.dense);
  const longestLabel = Math.max(
    ...Array.from(labelByKey.values(), (text) => text.length),
  );
  const rotatedLabelLength = Math.ceil(
    longestLabel * VALUE_LABEL_CHAR_WIDTH * textScale,
  );
  const rotatedLabelThickness = Math.ceil(VALUE_LABEL_LINE_HEIGHT * textScale);

  const { minValue, range } = resolveDomain(values, scaleMode);
  const baselineOffset =
    baselineValue !== null && baselineValue !== undefined
      ? CHART_PADDING +
        AXIS_LABEL_OFFSET +
        BAR_TRACK_HEIGHT *
          Math.min(Math.max((baselineValue - minValue) / range, 0), 1)
      : null;

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="image"
      accessible={Boolean(accessibilityLabel)}
      style={styles.wrapper}
      testID={testID}
    >
      <View style={styles.chartShell}>
        {baselineOffset ? (
          <View style={[styles.baseline, { bottom: baselineOffset }]} />
        ) : null}
        <View style={styles.columns}>
          {points.map((point) => {
            const height = Math.max(
              ((point.value - minValue) / range) * 100,
              6,
            );

            return (
              <View key={point.key} style={styles.column}>
                {rotateValueLabels ? (
                  <View
                    style={{
                      height: rotatedLabelLength,
                      width: rotatedLabelThickness,
                    }}
                  >
                    <Text
                      maxFontSizeMultiplier={fontScale.dense}
                      numberOfLines={1}
                      style={[
                        styles.valueLabel,
                        styles.valueLabelRotated,
                        {
                          height: rotatedLabelThickness,
                          left: (rotatedLabelThickness - rotatedLabelLength) / 2,
                          top: (rotatedLabelLength - rotatedLabelThickness) / 2,
                          width: rotatedLabelLength,
                        },
                      ]}
                      testID={`bar-value-${point.key}`}
                    >
                      {labelByKey.get(point.key)}
                    </Text>
                  </View>
                ) : (
                  <Text
                    maxFontSizeMultiplier={fontScale.dense}
                    numberOfLines={1}
                    style={styles.valueLabel}
                    testID={`bar-value-${point.key}`}
                  >
                    {labelByKey.get(point.key)}
                  </Text>
                )}
                <View style={styles.barTrack}>
                  {point.overlayValue !== null &&
                  point.overlayValue !== undefined ? (
                    <View
                      style={[
                        styles.overlayMark,
                        {
                          bottom: `${Math.min(
                            Math.max(
                              ((point.overlayValue - minValue) / range) * 100,
                              0,
                            ),
                            100,
                          )}%`,
                        },
                      ]}
                      testID={`bar-overlay-${point.key}`}
                    />
                  ) : null}
                  <View
                    style={[
                        styles.bar,
                      {
                        backgroundColor: point.bracketed
                          ? colors.textMuted
                          : resolvedAccentColor,
                        height: `${Math.min(height, 100)}%`,
                      },
                      point.bracketed ? styles.barBracketed : null,
                    ]}
                  />
                </View>
                <Text
                  maxFontSizeMultiplier={fontScale.dense}
                  style={styles.axisLabel}
                >
                  {point.label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

function resolveDomain(
  values: number[],
  scaleMode: "range" | "zero",
): { maxValue: number; minValue: number; range: number } {
  const maxValue = Math.max(...values);

  if (scaleMode === "zero") {
    const paddedMax = Math.max(maxValue * 1.1, 1);
    return {
      maxValue: paddedMax,
      minValue: 0,
      range: paddedMax,
    };
  }

  const minValue = Math.min(...values);
  const rawRange = maxValue - minValue;
  const padding = Math.max(rawRange * 0.15, 0.12);
  const paddedMin = minValue - padding;
  const paddedMax = maxValue + padding;

  return {
    maxValue: paddedMax,
    minValue: paddedMin,
    range: Math.max(paddedMax - paddedMin, 1),
  };
}

function formatValue(
  value: number,
  decimals: number,
  valueSuffix: string,
  trimTrailingZeros: boolean,
  numberLocale: string | undefined,
): string {
  if (decimals <= 0) {
    return `${Math.round(value).toString()}${valueSuffix}`;
  }
  if (numberLocale) {
    return `${formatLocaleTemperature(value, numberLocale, decimals, trimTrailingZeros)}${valueSuffix}`;
  }
  const fixed = value.toFixed(decimals);
  const formatted = trimTrailingZeros ? String(Number(fixed)) : fixed;
  return `${formatted}${valueSuffix}`;
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    wrapper: {
      gap: spacing.sm,
    },
    chartShell: {
      backgroundColor: colors.surfaceStrong,
      borderColor: colors.border,
      borderRadius: 16,
      borderWidth: 1,
      minHeight: 208,
      overflow: "hidden",
      padding: spacing.md,
      position: "relative",
    },
    baseline: {
      borderColor: colors.textMuted,
      borderStyle: "dashed",
      borderTopWidth: 1,
      left: spacing.md,
      opacity: 0.45,
      position: "absolute",
      right: spacing.md,
    },
    columns: {
      alignItems: "flex-end",
      flexDirection: "row",
      flexGrow: 1,
      gap: spacing.sm,
      height: "100%",
    },
    column: {
      alignItems: "center",
      flex: 1,
      gap: 6,
      justifyContent: "flex-end",
    },
    valueLabel: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: "700",
    },
    valueLabelRotated: {
      position: "absolute",
      textAlign: "center",
      transform: [{ rotate: "-90deg" }],
    },
    barTrack: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 999,
      justifyContent: "flex-end",
      overflow: "hidden",
      padding: 4,
      width: "100%",
      height: BAR_TRACK_HEIGHT,
    },
    bar: {
      borderRadius: 999,
      minHeight: 8,
      width: "100%",
    },
    barBracketed: {
      opacity: 0.45,
    },
    overlayMark: {
      borderColor: colors.text,
      borderStyle: "dotted",
      borderTopWidth: 2,
      left: 0,
      position: "absolute",
      right: 0,
      zIndex: 1,
    },
    axisLabel: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: "600",
      textAlign: "center",
    },
    emptyLabel: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
    },
  });
