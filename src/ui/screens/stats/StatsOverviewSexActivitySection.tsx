import { type DimensionValue, Text, View } from "react-native";

import type { StatsViewData } from "../../../services/stats-view-service";
import { FeatureCard } from "../../components/FeatureCard";
import {
  composeStatsAccessibilityLabel,
  StatsOverviewInsightEmptyState,
} from "./StatsOverviewShared";
import type { StatsOverviewStyles } from "./stats-overview-styles";

type StatsOverviewSexActivitySectionProps = {
  pairWidth: DimensionValue;
  styles: StatsOverviewStyles;
  viewData: StatsViewData;
};

export function StatsOverviewSexActivitySection({
  pairWidth,
  styles,
  viewData,
}: StatsOverviewSexActivitySectionProps) {
  const section = viewData.sexActivity;
  if (!section) {
    return null;
  }
  const insight = section.insight;

  return (
    <FeatureCard
      description={section.subtitle}
      testID="stats-sex-activity"
      title={section.title}
    >
      {insight ? (
        <View style={styles.listStack}>
          <View
            accessibilityLabel={composeStatsAccessibilityLabel([
              insight.summaryLabel,
              insight.cyclesLabel,
            ])}
            accessible
          >
            <Text style={styles.rowValue}>{insight.summaryLabel}</Text>
            <Text style={styles.helperText}>{insight.cyclesLabel}</Text>
          </View>
          <View style={styles.sectionGrid}>
            {insight.buckets.map((bucket) => (
              <View
                accessibilityLabel={composeStatsAccessibilityLabel([
                  bucket.rangeLabel,
                  `${Math.round(bucket.percentage)}%`,
                  bucket.totalLabel,
                  bucket.splitLabel,
                ])}
                accessible
                key={bucket.key}
                style={[styles.panel, { width: pairWidth }]}
                testID={`stats-sex-activity-bucket-${bucket.key}`}
              >
                <Text style={styles.metaLabel}>{bucket.rangeLabel}</Text>
                <View style={styles.meterTrack}>
                  <View
                    style={[styles.meterFill, { width: `${bucket.percentage}%` }]}
                  />
                </View>
                <Text style={styles.rowValue}>{bucket.totalLabel}</Text>
                <Text style={styles.helperText}>{bucket.splitLabel}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.helperText}>{insight.note}</Text>
        </View>
      ) : (
        <StatsOverviewInsightEmptyState
          icon="🧾"
          label={section.emptyLabel}
          styles={styles}
        />
      )}
    </FeatureCard>
  );
}
