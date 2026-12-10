import { useState } from "react";
import { type DimensionValue, Text, View } from "react-native";

import type { StatsViewData } from "../../../services/stats-view-service";
import { BinaryToggleCard } from "../../components/BinaryToggleCard";
import { FeatureCard } from "../../components/FeatureCard";
import { StatsBarChart } from "../../components/StatsBarChart";
import type { AppThemeColors } from "../../theme/tokens";
import {
  readBBTOverlayPreference,
  writeBBTOverlayPreference,
} from "./bbt-overlay-preference";
import {
  StatsOverviewInsightEmptyState,
  StatsOverviewSymptomRow,
} from "./StatsOverviewShared";
import type { StatsOverviewStyles } from "./stats-overview-styles";

type StatsOverviewTrendSectionsProps = {
  colors: AppThemeColors;
  pairWidth: DimensionValue;
  styles: StatsOverviewStyles;
  trendPrimaryWidth: DimensionValue;
  trendSecondaryWidth: DimensionValue;
  viewData: StatsViewData;
};

export function StatsOverviewTrendSections({
  colors,
  pairWidth,
  styles,
  trendPrimaryWidth,
  trendSecondaryWidth,
  viewData,
}: StatsOverviewTrendSectionsProps) {
  const [overlayVisible, setOverlayVisible] = useState(readBBTOverlayPreference);
  const previousCycle = viewData.bbtTrend?.previousCycle ?? null;
  const showOverlay = previousCycle !== null && overlayVisible;
  return (
    <>
      <View style={styles.sectionGrid}>
        {viewData.lastCycleSymptoms ? (
          <View style={{ width: pairWidth }}>
            <FeatureCard
              description={viewData.lastCycleSymptoms.subtitle}
              testID="stats-last-cycle-symptoms"
              title={viewData.lastCycleSymptoms.title}
            >
              {viewData.lastCycleSymptoms.items.length > 0 ? (
                <View style={styles.listStack}>
                  {viewData.lastCycleSymptoms.items.map((item) => (
                    <StatsOverviewSymptomRow
                      key={item.id}
                      frequencySummary={item.frequencySummary}
                      icon={item.icon}
                      label={item.label}
                      styles={styles}
                    />
                  ))}
                </View>
              ) : (
                <StatsOverviewInsightEmptyState
                  icon="🧾"
                  label={viewData.lastCycleSymptoms.emptyLabel}
                  styles={styles}
                />
              )}
            </FeatureCard>
          </View>
        ) : null}

        {viewData.bbtTrend ? (
          <View style={{ width: pairWidth }}>
            <FeatureCard
              description={viewData.bbtTrend.caption}
              testID="stats-bbt-trend"
              title={viewData.bbtTrend.title}
            >
              {viewData.bbtTrend.coverlineValue !== null ? (
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={styles.legendLine} />
                    <Text style={styles.helperText}>
                      {viewData.bbtTrend.coverlineLabel}
                    </Text>
                  </View>
                </View>
              ) : null}
              <StatsBarChart
                accentColor={colors.accentSecondary}
                accessibilityLabel={buildChartAccessibilityLabel(
                  viewData.bbtTrend.title,
                  viewData.bbtTrend.points.map((point) => ({
                    ...point,
                    previousValue: showOverlay ? point.previousValue : null,
                  })),
                  ` ${viewData.bbtTrend.unitLabel}`,
                  viewData.bbtTrend.coverlineValue,
                  viewData.bbtTrend.coverlineLabel,
                  previousCycle?.label,
                )}
                baselineValue={viewData.bbtTrend.coverlineValue}
                emptyLabel={viewData.trendChart?.emptyLabel ?? ""}
                points={viewData.bbtTrend.points.map((point) => ({
                  key: point.key,
                  label: point.label,
                  value: point.value,
                  bracketed: point.excludedReason !== null,
                  overlayValue: showOverlay ? point.previousValue : null,
                }))}
                scaleMode="range"
                testID="stats-bbt-chart"
                numberLocale={viewData.bbtTrend.numberLocale}
                trimTrailingZeros={viewData.bbtTrend.trimTrailingZeros}
                // Hundredths, the stored grid: one decimal would round a
                // bracketed 37.81 onto the 37.8 bound the detector keeps.
                valueDecimals={2}
                valueSuffix={` ${viewData.bbtTrend.unitLabel}`}
              />
              {previousCycle ? (
                <BinaryToggleCard
                  compact
                  description={previousCycle.note}
                  descriptionPosition="below"
                  label={previousCycle.toggleLabel}
                  onValueChange={(visible) => {
                    writeBBTOverlayPreference(visible);
                    setOverlayVisible(visible);
                  }}
                  testID="stats-bbt-overlay-toggle"
                  value={overlayVisible}
                />
              ) : null}
              {viewData.bbtTrend.probableOvulationLabel ? (
                <Text
                  style={styles.helperText}
                  testID="stats-bbt-probable-ovulation"
                >
                  {viewData.bbtTrend.probableOvulationLabel}
                </Text>
              ) : null}
              {viewData.bbtTrend.shiftRuleNote ? (
                <Text style={styles.helperText} testID="stats-bbt-shift-rule">
                  {viewData.bbtTrend.shiftRuleNote}
                </Text>
              ) : null}
              {viewData.bbtTrend.points.map((point) =>
                point.measurementNote ? (
                  <Text
                    key={point.key}
                    style={styles.helperText}
                    testID={`stats-bbt-measurement-note-${point.key}`}
                  >
                    {`${point.label}: ${point.measurementNote}`}
                  </Text>
                ) : null,
              )}
              {viewData.bbtTrend.excludedNote ? (
                <Text
                  style={styles.helperText}
                  testID="stats-bbt-excluded-note"
                >
                  {viewData.bbtTrend.excludedNote}
                </Text>
              ) : null}
            </FeatureCard>
          </View>
        ) : null}

        {viewData.bbtReadingsHint ? (
          <View style={{ width: pairWidth }}>
            <FeatureCard
              testID="stats-bbt-readings-hint"
              title={viewData.bbtReadingsHint.title}
            >
              <Text style={styles.helperText}>
                {viewData.bbtReadingsHint.message}
              </Text>
            </FeatureCard>
          </View>
        ) : null}
      </View>

      <View style={styles.sectionGrid}>
        {viewData.trendChart ? (
          <View style={{ width: trendPrimaryWidth }}>
            <FeatureCard
              testID="stats-trend-section"
              title={viewData.trendChart.title}
            >
              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, styles.legendDotActual]} />
                  <Text style={styles.helperText}>
                    {viewData.trendChart.legendActualLabel}
                  </Text>
                </View>
                {viewData.trendChart.baselineValue !== null ? (
                  <View style={styles.legendItem}>
                    <View style={styles.legendLine} />
                    <Text style={styles.helperText}>
                      {viewData.trendChart.legendAverageLabel}
                    </Text>
                  </View>
                ) : null}
              </View>
              <StatsBarChart
                accessibilityLabel={buildChartAccessibilityLabel(
                  viewData.trendChart.title,
                  viewData.trendChart.points,
                  ` ${viewData.trendChart.valueSuffix}`,
                  viewData.trendChart.baselineValue,
                  viewData.trendChart.legendAverageLabel,
                )}
                baselineValue={viewData.trendChart.baselineValue}
                emptyLabel={viewData.trendChart.emptyLabel}
                points={viewData.trendChart.points}
                testID="stats-trend-chart"
                valueSuffix={` ${viewData.trendChart.valueSuffix}`}
              />
            </FeatureCard>
          </View>
        ) : null}

        {viewData.symptomFrequency ? (
          <View style={{ width: trendSecondaryWidth }}>
            <FeatureCard
              testID="stats-symptom-frequency"
              title={viewData.symptomFrequency.title}
            >
              {viewData.symptomFrequency.items.length > 0 ? (
                <View style={styles.listStack}>
                  {viewData.symptomFrequency.items.map((item) => (
                    <StatsOverviewSymptomRow
                      key={item.id}
                      frequencySummary={item.frequencySummary}
                      icon={item.icon}
                      label={item.label}
                      styles={styles}
                    />
                  ))}
                </View>
              ) : (
                <StatsOverviewInsightEmptyState
                  icon="🧾"
                  label={viewData.symptomFrequency.emptyLabel}
                  styles={styles}
                />
              )}
            </FeatureCard>
          </View>
        ) : null}
      </View>
    </>
  );
}

function buildChartAccessibilityLabel(
  title: string,
  points: {
    label: string;
    value: number;
    excludedReason?: string | null;
    previousValue?: number | null;
    measurementNote?: string | null;
  }[],
  valueSuffix: string,
  baselineValue?: number | null,
  baselineLabel?: string,
  previousLabel?: string,
): string {
  const pointSummary =
    points.length > 0
      ? points
          .map((point) => {
            const value = point.excludedReason
              ? `${point.label}: [${point.value}${valueSuffix}] (${point.excludedReason})`
              : `${point.label}: ${point.value}${valueSuffix}`;
            const reading = point.measurementNote
              ? `${value} (${point.measurementNote})`
              : value;
            return point.previousValue !== null &&
              point.previousValue !== undefined &&
              previousLabel
              ? `${reading}, ${previousLabel}: ${point.previousValue}${valueSuffix}`
              : reading;
          })
          .join(". ")
      : "";
  const baselineSummary =
    baselineValue !== null && baselineValue !== undefined && baselineLabel
      ? `${baselineLabel}: ${baselineValue}${valueSuffix}.`
      : "";

  return [title, baselineSummary, pointSummary]
    .filter((value) => value.trim().length > 0)
    .join(" ");
}
