import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { type DimensionValue, Pressable, Text, View } from "react-native";

import type { StatsViewData } from "../../../services/stats-view-service";
import { BinaryToggleCard } from "../../components/BinaryToggleCard";
import { FeatureCard } from "../../components/FeatureCard";
import { StatsLineChart } from "../../components/StatsLineChart";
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
  chartWidth: DimensionValue;
  pairWidth: DimensionValue;
  styles: StatsOverviewStyles;
  viewData: StatsViewData;
};

export function StatsOverviewTrendSections({
  chartWidth,
  pairWidth,
  styles,
  viewData,
}: StatsOverviewTrendSectionsProps) {
  const [overlayVisible, setOverlayVisible] = useState(readBBTOverlayPreference);
  const [tableOpen, setTableOpen] = useState(false);
  const bbtTrend = viewData.bbtTrend;
  const previousCycle = bbtTrend?.previousCycle ?? null;
  const showOverlay = previousCycle !== null && overlayVisible;
  const trendChart = viewData.trendChart;

  return (
    <>
      <View style={styles.sectionGrid}>
        {bbtTrend ? (
          <View style={[styles.chartCard, { width: chartWidth }]} testID="stats-bbt-trend">
            <View style={styles.chartHead}>
              <Text accessibilityRole="header" style={styles.chartTitle}>
                {`${bbtTrend.title} · ${bbtTrend.unitLabel}`}
              </Text>
              <Text style={styles.chartSubtitle}>{bbtTrend.caption}</Text>
            </View>
            <StatsLineChart
              accessibilityLabel={buildChartAccessibilityLabel(
                bbtTrend.title,
                bbtTrend.points.map((point) => ({
                  ...point,
                  previousValue: showOverlay ? point.previousValue : null,
                })),
                ` ${bbtTrend.unitLabel}`,
                bbtTrend.coverlineValue,
                bbtTrend.coverlineLabel,
                previousCycle?.label,
              )}
              baselineValue={bbtTrend.coverlineValue}
              emptyLabel={trendChart?.emptyLabel ?? ""}
              numberLocale={bbtTrend.numberLocale}
              points={bbtTrend.points.map((point) => ({
                key: point.key,
                label: point.label,
                value: point.value,
                bracketed: point.excludedReason !== null,
                overlayValue: showOverlay ? point.previousValue : null,
              }))}
              scaleMode="range"
              testID="stats-bbt-chart"
              trimTrailingZeros={bbtTrend.trimTrailingZeros}
            />
            {bbtTrend.coverlineValue !== null ? (
              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View style={styles.legendLine} />
                  <Text style={styles.legendText}>{bbtTrend.coverlineLabel}</Text>
                </View>
              </View>
            ) : null}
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
            {bbtTrend.probableOvulationLabel ? (
              <Text style={styles.helperText} testID="stats-bbt-probable-ovulation">
                {bbtTrend.probableOvulationLabel}
              </Text>
            ) : null}
            {bbtTrend.shiftRuleNote ? (
              <Text style={styles.helperText} testID="stats-bbt-shift-rule">
                {bbtTrend.shiftRuleNote}
              </Text>
            ) : null}
            {bbtTrend.points.map((point) =>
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
            {bbtTrend.excludedNote ? (
              <Text style={styles.helperText} testID="stats-bbt-excluded-note">
                {bbtTrend.excludedNote}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: tableOpen }}
              onPress={() => setTableOpen((open) => !open)}
              style={styles.tableToggle}
              testID="stats-bbt-table-toggle"
            >
              <Text style={styles.tableToggleText}>{bbtTrend.tableLabel}</Text>
              <Feather
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                name={tableOpen ? "chevron-up" : "chevron-down"}
                size={20}
                style={styles.tableToggleText}
              />
            </Pressable>
            {tableOpen ? (
              <View testID="stats-bbt-table">
                {bbtTrend.points.map((point) => (
                  <View
                    accessibilityLabel={`${point.label}: ${point.displayValue}`}
                    accessible
                    key={point.key}
                    style={styles.tableRow}
                  >
                    <Text style={styles.tableCellMuted}>{point.label}</Text>
                    <Text style={styles.tableCell}>{point.displayValue}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {viewData.bbtReadingsHint ? (
          <View style={{ width: chartWidth }}>
            <FeatureCard
              testID="stats-bbt-readings-hint"
              title={viewData.bbtReadingsHint.title}
            >
              <Text style={styles.helperText}>{viewData.bbtReadingsHint.message}</Text>
            </FeatureCard>
          </View>
        ) : null}

        {trendChart ? (
          <View style={[styles.chartCard, { width: chartWidth }]} testID="stats-trend-section">
            <View style={styles.chartHead}>
              <Text accessibilityRole="header" style={styles.chartTitle}>
                {trendChart.title}
              </Text>
              <Text style={styles.chartSubtitle} testID="stats-trend-subtitle">
                {trendChart.subtitle}
              </Text>
            </View>
            <StatsLineChart
              accessibilityLabel={buildChartAccessibilityLabel(
                trendChart.title,
                trendChart.points,
                ` ${trendChart.valueSuffix}`,
                trendChart.baselineValue,
                trendChart.legendAverageLabel,
              )}
              baselineValue={trendChart.baselineValue}
              emptyLabel={trendChart.emptyLabel}
              points={trendChart.points}
              scaleMode="cycle"
              testID="stats-trend-chart"
            />
            {trendChart.points.length > 0 ? (
              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View style={styles.legendSeries}>
                    <View style={styles.legendSeriesLine} />
                    <View style={styles.legendSeriesDot} />
                  </View>
                  <Text style={styles.legendText}>{trendChart.legendActualLabel}</Text>
                </View>
                {trendChart.baselineValue !== null ? (
                  <View style={styles.legendItem}>
                    <View style={styles.legendLine} />
                    <Text style={styles.legendText}>{trendChart.legendAverageLabel}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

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

        {viewData.symptomFrequency ? (
          <View style={{ width: pairWidth }}>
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
