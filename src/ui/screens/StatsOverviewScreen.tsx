import {
  type DimensionValue,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type {
  StatsEmptyActionKind,
  StatsViewData,
} from "../../services/stats-view-service";
import { AppScreenSurface } from "../components/AppScreenSurface";
import { PredictionDisclaimer } from "../components/PredictionDisclaimer";
import { ScreenTopBar } from "../components/ScreenTopBar";
import { resolveBottomContentPadding } from "../layout/bottom-content-padding";
import { useThemedStyles } from "../theme/useThemedStyles";
import { StatsOverviewEmptyState } from "./stats/StatsOverviewEmptyState";
import { StatsOverviewCompletedCycleListSection } from "./stats/StatsOverviewCompletedCycleListSection";
import { StatsOverviewCycleHistorySection } from "./stats/StatsOverviewCycleHistorySection";
import { StatsOverviewCycleStackSection } from "./stats/StatsOverviewCycleStackSection";
import { StatsOverviewExtendedReportsSection } from "./stats/StatsOverviewExtendedReportsSection";
import { StatsOverviewHistoryStatementsSection } from "./stats/StatsOverviewHistoryStatementsSection";
import { StatsOverviewPatternSections } from "./stats/StatsOverviewPatternSections";
import { StatsOverviewSexActivitySection } from "./stats/StatsOverviewSexActivitySection";
import { StatsOverviewPremiumSections } from "./stats/StatsOverviewPremiumSections";
import { StatsOverviewSummarySections } from "./stats/StatsOverviewSummarySections";
import { StatsOverviewTrendSections } from "./stats/StatsOverviewTrendSections";
import { createStatsOverviewStyles } from "./stats/stats-overview-styles";

type StatsOverviewScreenProps = {
  isDarkTheme: boolean;
  onEmptyStateAction?: ((action: StatsEmptyActionKind) => void) | undefined;
  onPremiumCTAPress?: (() => void) | undefined;
  onToggleTheme: () => void | Promise<void>;
  themeToggleLabel: string;
  viewData: StatsViewData;
};

export function StatsOverviewScreen({
  isDarkTheme,
  onEmptyStateAction,
  onPremiumCTAPress,
  onToggleTheme,
  themeToggleLabel,
  viewData,
}: StatsOverviewScreenProps) {
  const styles = useThemedStyles(createStatsOverviewStyles);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWide = width >= 1024;
  const pairWidth: DimensionValue = width >= 920 ? "48.5%" : "100%";
  // BBT and cycle length sit side by side on a wide screen.
  const chartWidth: DimensionValue = isWide ? "48.5%" : "100%";
  const disclaimer = (
    <PredictionDisclaimer
      testID="stats-prediction-disclaimer"
      text={viewData.predictionDisclaimer}
    />
  );

  return (
    <AppScreenSurface>
      <ScrollView
        contentContainerStyle={[
          styles.screenContent,
          { paddingBottom: resolveBottomContentPadding(insets.bottom) },
        ]}
        showsVerticalScrollIndicator={false}
        style={styles.screen}
      >
        <View style={[styles.container, { paddingTop: insets.top + 16 }]}>
          <ScreenTopBar
            isDarkTheme={isDarkTheme}
            onToggleTheme={onToggleTheme}
            testID="stats-theme-toggle"
            toggleLabel={themeToggleLabel}
          />
          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              style={styles.headerTitle}
              testID="stats-screen-title"
            >
              {viewData.title}
            </Text>
            {viewData.completedCyclesLabel ? (
              <Text style={styles.headerCount} testID="stats-completed-cycles">
                {viewData.completedCyclesLabel}
              </Text>
            ) : null}
          </View>
          {!viewData.completedCyclesLabel ? (
            <Text style={styles.headerDescription}>{viewData.description}</Text>
          ) : null}

          {!viewData.hasInsights ? (
            <StatsOverviewEmptyState
              onPrimaryAction={
                viewData.emptyState?.action
                  ? () => onEmptyStateAction?.(viewData.emptyState!.action.kind)
                  : undefined
              }
              styles={styles}
              viewData={viewData}
            />
          ) : null}

          {!viewData.hasInsights ? (
            <StatsOverviewCompletedCycleListSection
              styles={styles}
              viewData={viewData}
            />
          ) : null}

          {viewData.predictionExplanation ? (
            <View
              accessibilityLabel={viewData.predictionExplanation}
              accessible
              style={styles.noticePanel}
            >
              <Text style={styles.noticeText}>{viewData.predictionExplanation}</Text>
            </View>
          ) : null}

          {viewData.notices.map((notice) => (
            <View
              accessibilityLabel={notice}
              accessible
              key={notice}
              style={styles.noticePanel}
            >
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          ))}

          {viewData.hasInsights ? (
            <>
              <StatsOverviewSummarySections
                isWide={isWide}
                styles={styles}
                viewData={viewData}
              />
              {disclaimer}
              <StatsOverviewTrendSections
                chartWidth={chartWidth}
                pairWidth={pairWidth}
                styles={styles}
                viewData={viewData}
              />
              <StatsOverviewPremiumSections
                onPremiumCTAPress={onPremiumCTAPress}
                styles={styles}
                viewData={viewData}
              />
              <StatsOverviewCycleStackSection styles={styles} viewData={viewData} />
              <StatsOverviewCompletedCycleListSection
                styles={styles}
                viewData={viewData}
              />
              <StatsOverviewCycleHistorySection
                styles={styles}
                viewData={viewData}
              />
              <StatsOverviewExtendedReportsSection
                onPremiumCTAPress={onPremiumCTAPress}
                styles={styles}
                viewData={viewData}
              />
              <StatsOverviewPatternSections
                pairWidth={pairWidth}
                styles={styles}
                viewData={viewData}
              />
              <StatsOverviewSexActivitySection
                pairWidth={pairWidth}
                styles={styles}
                viewData={viewData}
              />
              <StatsOverviewHistoryStatementsSection
                styles={styles}
                viewData={viewData}
              />
            </>
          ) : null}

          {!viewData.hasInsights ? disclaimer : null}
        </View>
      </ScrollView>
    </AppScreenSurface>
  );
}
