import { Text, View } from "react-native";

import type { StatsViewData } from "../../../services/stats-view-service";
import { FeatureCard } from "../../components/FeatureCard";
import { composeStatsAccessibilityLabel } from "./StatsOverviewShared";
import type { StatsOverviewStyles } from "./stats-overview-styles";

type StatsOverviewCycleHistorySectionProps = {
  styles: StatsOverviewStyles;
  viewData: StatsViewData;
};

export function StatsOverviewCycleHistorySection({
  styles,
  viewData,
}: StatsOverviewCycleHistorySectionProps) {
  const history = viewData.cycleHistory;
  if (!history) {
    return null;
  }

  return (
    <FeatureCard
      description={history.subtitle}
      testID="stats-cycle-history"
      title={history.title}
    >
      <View
        accessibilityLabel={history.caption}
        accessibilityRole="list"
        style={styles.listStack}
      >
        {history.rows.map((row) => (
          <View
            accessibilityLabel={composeStatsAccessibilityLabel([
              row.title,
              ...row.lines.map((line) => `${line.label}: ${line.value}`),
            ])}
            accessible
            key={row.key}
            style={styles.panel}
            testID="stats-cycle-history-row"
          >
            <Text style={styles.metaLabel}>{row.title}</Text>
            {row.lines.map((line) => (
              <View key={line.key} style={styles.metaRow}>
                <Text style={styles.helperText}>{line.label}</Text>
                <Text
                  style={styles.rowValue}
                  testID={`stats-cycle-history-${line.key}`}
                >
                  {line.value}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
      {history.bbtNote ? (
        <Text style={styles.helperText}>{history.bbtNote}</Text>
      ) : null}
    </FeatureCard>
  );
}
