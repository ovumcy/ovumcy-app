import { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";

import { formatLocaleTemperature } from "../../services/temperature-policy";
import { placeBaselineLabel, type ChartSegment } from "./stats-chart-baseline-label";
import type { AppThemeColors } from "../theme/tokens";
import { useAppTheme, useThemedStyles } from "../theme/useThemedStyles";

export type StatsLineChartPoint = {
  key: string;
  label: string;
  value: number;
  // Kept on the chart but left out of a computation (the BBT shift detector):
  // drawn as "[○]" and the line breaks around it.
  bracketed?: boolean;
  // The previous cycle's value on the same day, drawn as a dotted line.
  overlayValue?: number | null;
};

type StatsLineChartProps = {
  accessibilityLabel?: string;
  // Caption drawn on the plot beside the baseline; it steers clear of the data.
  baselineLabel?: string | null;
  baselineValue?: number | null;
  emptyLabel: string;
  numberLocale?: string;
  points: StatsLineChartPoint[];
  // "cycle": integer domain one day past the data, each point's value printed
  // above it. "range": a padded measurement domain (BBT), no value labels.
  scaleMode?: "cycle" | "range";
  testID?: string;
  trimTrailingZeros?: boolean;
};

const HEIGHT = 200;
const PAD = { top: 24, right: 12, bottom: 28, left: 42 };
const AXIS_FONT = 12;
// Web tails 2: the value axis shows bare numbers at 13px.
const Y_AXIS_FONT = 13;
const VALUE_FONT = 12;
const BASELINE_FONT = 11;
const BASELINE_CHAR_WIDTH = 6.2;
const CHAR_WIDTH = 7;
// Web chart-lite MARKER_RADIUS / SERIES_LINE_WIDTH (stage 06 tails).
const POINT_RADIUS = 5;
const SERIES_LINE_WIDTH = 2.6;
// SVG text on web falls back to the browser serif without an explicit family.
const WEB_SVG_FONT = { fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" };

export function StatsLineChart({
  accessibilityLabel,
  baselineLabel = null,
  baselineValue = null,
  emptyLabel,
  numberLocale,
  points,
  scaleMode = "cycle",
  testID,
  trimTrailingZeros = false,
}: StatsLineChartProps) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppTheme();
  const [width, setWidth] = useState(0);
  const svgFontProps = Platform.OS === "web" ? WEB_SVG_FONT : {};

  if (points.length === 0) {
    return (
      <Text style={styles.emptyLabel} testID={testID}>
        {emptyLabel}
      </Text>
    );
  }

  const domain = resolveDomain(points, baselineValue, scaleMode);
  const ticks = resolveTicks(domain.min, domain.max, scaleMode);
  const tickDecimals = scaleMode === "cycle" ? 0 : decimalsFor(ticks.step);
  const plotWidth = Math.max(width - PAD.left - PAD.right, 1);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) =>
    PAD.left + (points.length === 1 ? plotWidth / 2 : (plotWidth * index) / (points.length - 1));
  const y = (value: number) =>
    PAD.top + plotHeight * (1 - (value - domain.min) / (domain.max - domain.min));
  const format = (value: number, decimals: number) =>
    decimals === 0
      ? String(Math.round(value))
      : numberLocale
        ? formatLocaleTemperature(value, numberLocale, decimals, trimTrailingZeros)
        : value.toFixed(decimals);

  const segments = buildSegments(points, (point) => !point.bracketed, x, (point) => y(point.value));
  const overlaySegments = buildSegments(
    points,
    (point) => point.overlayValue !== null && point.overlayValue !== undefined,
    x,
    (point) => y(point.overlayValue as number),
  );
  const axisLabelIndexes = thinIndexes(
    points.map((point) => point.label.length * CHAR_WIDTH),
    plotWidth,
    points.length,
  );
  const valueLabelIndexes =
    scaleMode === "cycle"
      ? thinIndexes(
          points.map((point) => format(point.value, 0).length * CHAR_WIDTH),
          plotWidth,
          points.length,
        )
      : new Set<number>();
  const baselinePlacement =
    baselineValue !== null && baselineLabel
      ? placeBaselineLabel({
          baselineY: y(baselineValue),
          lineWidth: SERIES_LINE_WIDTH,
          obstacles: points
            .map((point, index) => ({ x: x(index), y: y(point.value) }))
            .concat(
              [...valueLabelIndexes].map((index) => ({
                x: x(index),
                y: y((points[index] as StatsLineChartPoint).value) - POINT_RADIUS - 10,
              })),
            ),
          obstacleRadius: POINT_RADIUS,
          plot: {
            left: PAD.left,
            top: PAD.top,
            right: PAD.left + plotWidth,
            bottom: PAD.top + plotHeight,
          },
          segments: buildLineStretches(points, x, (point) => y(point.value)),
          textWidth: baselineLabel.length * BASELINE_CHAR_WIDTH,
        })
      : null;

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="image"
      accessible={Boolean(accessibilityLabel)}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={styles.wrapper}
      testID={testID}
    >
      {width > 0 ? (
        <Svg height={HEIGHT} width={width}>
          {ticks.values.map((tick) => (
            <Line
              key={`grid-${tick}`}
              stroke={colors.chartGrid}
              strokeWidth={1}
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
            />
          ))}
          {ticks.values.map((tick) => (
            <SvgText
              fill={colors.textMuted}
              fontSize={Y_AXIS_FONT}
              {...svgFontProps}
              key={`tick-${tick}`}
              textAnchor="end"
              x={PAD.left - 8}
              y={y(tick) + 4}
            >
              {format(tick, tickDecimals)}
            </SvgText>
          ))}
          {baselineValue !== null ? (
            <Line
              stroke={colors.borderField}
              strokeDasharray="6,4"
              strokeWidth={2}
              testID={`${testID ?? "line"}-baseline`}
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(baselineValue)}
              y2={y(baselineValue)}
            />
          ) : null}
          {baselinePlacement && baselineLabel ? (
            <SvgText
              fill={colors.textMuted}
              fontSize={BASELINE_FONT}
              {...svgFontProps}
              testID={`${testID ?? "line"}-baseline-label`}
              textAnchor="end"
              x={baselinePlacement.right}
              y={baselinePlacement.baseline}
            >
              {baselineLabel}
            </SvgText>
          ) : null}
          {overlaySegments.map((d, index) => (
            <Path
              d={d}
              fill="none"
              key={`overlay-${index}`}
              stroke={colors.textMuted}
              strokeDasharray="2,4"
              strokeWidth={1.5}
            />
          ))}
          {points.map((point, index) =>
            point.overlayValue !== null && point.overlayValue !== undefined ? (
              <Circle
                cx={x(index)}
                cy={y(point.overlayValue)}
                fill={colors.textMuted}
                key={`overlay-point-${point.key}`}
                r={2}
                testID={`line-overlay-${point.key}`}
              />
            ) : null,
          )}
          {segments.map((d, index) => (
            <Path
              d={d}
              fill="none"
              key={`series-${index}`}
              stroke={colors.accentText}
              strokeLinejoin="round"
              strokeWidth={SERIES_LINE_WIDTH}
              testID={`${testID ?? "line"}-series-${index}`}
            />
          ))}
          {points.map((point, index) =>
            point.bracketed ? (
              <SvgText
                fill={colors.text}
                fontSize={VALUE_FONT}
                {...svgFontProps}
                key={`point-${point.key}`}
                testID={`line-point-${point.key}`}
                textAnchor="middle"
                x={x(index)}
                y={y(point.value) + 4}
              >
                [○]
              </SvgText>
            ) : (
              <Circle
                cx={x(index)}
                cy={y(point.value)}
                fill={colors.accentText}
                key={`point-${point.key}`}
                r={POINT_RADIUS}
                stroke={colors.surface}
                strokeWidth={2}
                testID={`line-point-${point.key}`}
              />
            ),
          )}
          {points.map((point, index) =>
            valueLabelIndexes.has(index) ? (
              <SvgText
                fill={colors.text}
                fontSize={VALUE_FONT}
                {...svgFontProps}
                fontWeight="600"
                key={`value-${point.key}`}
                testID={`line-value-${point.key}`}
                textAnchor="middle"
                x={x(index)}
                y={y(point.value) - POINT_RADIUS - 6}
              >
                {format(point.value, 0)}
              </SvgText>
            ) : null,
          )}
          {points.map((point, index) =>
            axisLabelIndexes.has(index) ? (
              <SvgText
                fill={colors.textMuted}
                fontSize={AXIS_FONT}
                {...svgFontProps}
                key={`axis-${point.key}`}
                textAnchor={
                  points.length > 1 && index === points.length - 1 ? "end" : "middle"
                }
                x={
                  points.length > 1 && index === points.length - 1
                    ? Math.min(x(index) + 12, width)
                    : x(index)
                }
                y={HEIGHT - 8}
              >
                {point.label}
              </SvgText>
            ) : null,
          )}
        </Svg>
      ) : (
        <View style={styles.placeholder} />
      )}
    </View>
  );
}

function resolveDomain(
  points: StatsLineChartPoint[],
  baselineValue: number | null,
  scaleMode: "cycle" | "range",
): { min: number; max: number } {
  const values = points.map((point) => point.value);
  for (const point of points) {
    if (point.overlayValue !== null && point.overlayValue !== undefined) {
      values.push(point.overlayValue);
    }
  }
  if (baselineValue !== null) {
    values.push(baselineValue);
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (scaleMode === "cycle") {
    return { min: Math.floor(min) - 1, max: Math.ceil(max) + 1 };
  }
  const padding = Math.max((max - min) * 0.15, 0.1);
  return { min: min - padding, max: max + padding };
}

// The range domain pads at least 0.1 each side, so a step never needs to be
// finer than 0.1.
const NICE_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20];

function resolveTicks(
  min: number,
  max: number,
  scaleMode: "cycle" | "range",
): { step: number; values: number[] } {
  const raw = (max - min) / 4;
  const step =
    NICE_STEPS.find((candidate) => candidate >= raw && (scaleMode === "range" || candidate >= 1)) ??
    NICE_STEPS[NICE_STEPS.length - 1]!;
  const values: number[] = [];
  for (let value = Math.ceil(min / step) * step; value <= max + 1e-9; value += step) {
    values.push(Number(value.toFixed(4)));
  }
  return { step, values };
}

function decimalsFor(step: number): number {
  return step >= 1 ? 0 : 1;
}

// Every n-th label from the first, the last always kept, with n growing until
// neighbours no longer touch.
export function thinIndexes(widths: number[], plotWidth: number, count: number): Set<number> {
  const slot = count > 1 ? plotWidth / (count - 1) : plotWidth;
  const widest = Math.max(...widths, 1);
  let step = 1;
  while (step < count && slot * step < widest + 4) {
    step += 1;
  }
  const kept = new Set<number>();
  for (let index = 0; index < count; index += step) {
    kept.add(index);
  }
  // The minimal step leaves the last label closer than one step to the label
  // before it, so that one always gives way.
  const last = count - 1;
  if (!kept.has(last)) {
    kept.delete(last - (last % step));
    kept.add(last);
  }
  return kept;
}

// The straight stretches of the drawn series; a bracketed point breaks it.
function buildLineStretches(
  points: StatsLineChartPoint[],
  x: (index: number) => number,
  y: (point: StatsLineChartPoint) => number,
): ChartSegment[] {
  const stretches: ChartSegment[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1] as StatsLineChartPoint;
    const point = points[index] as StatsLineChartPoint;
    if (!previous.bracketed && !point.bracketed) {
      stretches.push({ x1: x(index - 1), y1: y(previous), x2: x(index), y2: y(point) });
    }
  }
  return stretches;
}

function buildSegments(
  points: StatsLineChartPoint[],
  include: (point: StatsLineChartPoint) => boolean,
  x: (index: number) => number,
  y: (point: StatsLineChartPoint) => number,
): string[] {
  const segments: string[] = [];
  let current: string[] = [];
  points.forEach((point, index) => {
    if (!include(point)) {
      if (current.length > 1) {
        segments.push(current.join(" "));
      }
      current = [];
      return;
    }
    current.push(`${current.length === 0 ? "M" : "L"}${x(index)} ${y(point)}`);
  });
  if (current.length > 1) {
    segments.push(current.join(" "));
  }
  return segments;
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    wrapper: {
      minHeight: HEIGHT,
    },
    placeholder: {
      height: HEIGHT,
    },
    emptyLabel: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
    },
  });
