import { StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import type { StatsViewData } from "../../../services/stats-view-service";
import { FeatureCard } from "../../components/FeatureCard";
import { fontScale } from "../../theme/tokens";
import { useAppTheme } from "../../theme/useThemedStyles";
import { composeStatsAccessibilityLabel } from "./StatsOverviewShared";
import type { StatsOverviewStyles } from "./stats-overview-styles";

type StatsOverviewSummarySectionsProps = {
  isWide: boolean;
  styles: StatsOverviewStyles;
  viewData: StatsViewData;
};

const HALF_TILE_KEYS = new Set(["last-cycle-length", "last-period-length"]);
const MODE_TILE_KEYS = new Set(["current-phase", "facts-only", "mucus-fertility"]);

export function StatsOverviewSummarySections({
  isWide,
  styles,
  viewData,
}: StatsOverviewSummarySectionsProps) {
  return (
    <>
      <View style={styles.cardGrid}>
        {viewData.topCards.map((card) => {
          const isMode = MODE_TILE_KEYS.has(card.key);
          const isHalf = HALF_TILE_KEYS.has(card.key);
          return (
            <View
              accessibilityLabel={buildSummaryCardAccessibilityLabel(card)}
              accessible
              key={card.key}
              style={[
                styles.statCard,
                isMode ? styles.statCardMode : null,
                isHalf
                  ? { flexBasis: isWide ? "26%" : "40%", flexGrow: 1 }
                  : { flexBasis: isWide && isMode ? "36%" : "100%", flexGrow: isWide ? 1.35 : 1 },
              ]}
              testID={`stats-tile-${card.key}`}
            >
              {isMode ? <ModeTileTint /> : null}
              <Text style={styles.cardLabel}>{card.title}</Text>
              <Text style={[styles.cardValue, isMode ? styles.cardValueMode : null]}>
                {card.value}
              </Text>
              {card.description ? (
                <Text style={[styles.cardDescription, isMode ? { width: "100%" } : null]}>
                  {card.description}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>

      {viewData.factorContext ? (
        <FeatureCard
          description={viewData.factorContext.description}
          title={viewData.factorContext.title}
        >
          <View style={styles.chipRow} testID="stats-factor-context">
            {viewData.factorContext.recentFactors.map((item) => (
              <View key={item.key} style={styles.factorChip}>
                <Text
                  maxFontSizeMultiplier={fontScale.compact}
                  style={styles.factorChipText}
                >
                  {item.icon} {item.label} · {item.count}
                </Text>
              </View>
            ))}
          </View>

          {viewData.factorContext.patternSummaries.length > 0 ? (
            <View style={styles.patternGrid}>
              {viewData.factorContext.patternSummaries.map((summary) => (
                <View key={summary.key} style={styles.panel}>
                  <Text style={styles.cardLabel}>{summary.title}</Text>
                  <View style={styles.chipRow}>
                    {summary.items.map((item) => (
                      <View key={item.key} style={styles.factorChip}>
                        <Text
                          maxFontSizeMultiplier={fontScale.compact}
                          style={styles.factorChipText}
                        >
                          {item.icon} {item.label} · {item.count}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {viewData.factorContext.recentCycles.length > 0 ? (
            <View style={styles.recentCycleList}>
              {viewData.factorContext.recentCycles.map((cycle) => (
                <View key={`${cycle.startDate}-${cycle.title}`} style={styles.panel}>
                  <View style={styles.row}>
                    <Text style={styles.cardLabel}>{cycle.title}</Text>
                    <Text style={styles.helperText}>{cycle.comparisonLabel}</Text>
                  </View>
                  <Text style={styles.helperText}>
                    {cycle.startDate} to {cycle.endDate}
                  </Text>
                  <View style={styles.chipRow}>
                    {cycle.factors.map((item) => (
                      <View key={item.key} style={styles.factorChip}>
                        <Text
                          maxFontSizeMultiplier={fontScale.compact}
                          style={styles.factorChipText}
                        >
                          {item.icon} {item.label}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          <Text style={styles.helperText}>{viewData.factorContext.hint}</Text>
        </FeatureCard>
      ) : null}
    </>
  );
}

// Web `linear-gradient(90deg, var(--selection-surface), var(--bg-card) 85%)`
// behind the mode tile: decoration only, so it stays out of the a11y tree.
function ModeTileTint() {
  const { colors } = useAppTheme();

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="stats-mode-tile-tint"
    >
      <Svg height="100%" width="100%">
        <Defs>
          <LinearGradient id="stats-mode-tile-tint" x1="0" x2="1" y1="0" y2="0">
            <Stop offset="0" stopColor={colors.accentSoft} />
            <Stop offset="0.85" stopColor={colors.surface} />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#stats-mode-tile-tint)" height="100%" width="100%" x={0} y={0} />
      </Svg>
    </View>
  );
}

function buildSummaryCardAccessibilityLabel(
  card: StatsViewData["topCards"][number],
): string {
  return composeStatsAccessibilityLabel([
    card.title,
    card.value,
    card.description,
  ]);
}
