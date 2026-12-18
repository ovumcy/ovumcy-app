import { Feather } from "@expo/vector-icons";
import { useRef } from "react";
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { DayLogRecord } from "../../models/day-log";
import type {
  CalendarDaySummaryViewData,
  CalendarDayCellViewData,
  CalendarViewData,
} from "../../services/calendar-view-service";
import type { DayLogEditorViewData } from "../../services/day-log-editor-service";
import type { ManualCycleStartViewData } from "../../services/manual-cycle-start-service";
import { AppScreenSurface } from "../components/AppScreenSurface";
import { CalendarDayPanel } from "../components/CalendarDayPanel";
import { CalendarMonthGrid } from "../components/CalendarMonthGrid";
import {
  CalendarLegendSwatch,
  type CalendarLegendSwatchKind,
} from "../components/CalendarStateDecor";
import { PredictionDisclaimer } from "../components/PredictionDisclaimer";
import { ScreenTopBar } from "../components/ScreenTopBar";
import { StatusBanner } from "../components/StatusBanner";
import { resolveBottomContentPadding } from "../layout/bottom-content-padding";
import type { AppThemeColors } from "../theme/tokens";
import { radii, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type CalendarOverviewScreenProps = {
  bleedingSafetyHint: string | null;
  entryExists: boolean;
  editorViewData: DayLogEditorViewData;
  isDarkTheme: boolean;
  isEditing: boolean;
  isSaving: boolean;
  isFutureDate?: boolean;
  manualCycleStart?: ManualCycleStartViewData | null;
  onAddEntry: () => void;
  onCancelEdit: () => void;
  onDelete: () => void | Promise<void>;
  onDismissPredictionNotice?: (() => void | Promise<void>) | undefined;
  onManualCycleStart?: (() => void | Promise<void>) | undefined;
  onNextMonth: () => void;
  onPatch: (updates: Partial<DayLogRecord>) => void;
  onPrevMonth: () => void;
  onSave: () => void | Promise<void>;
  onSelectDay: (day: CalendarDayCellViewData) => void;
  onStartEdit: () => void;
  onToday: () => void;
  onToggleTheme: () => void | Promise<void>;
  record: DayLogRecord;
  statusMessage: string;
  statusTone?: "error" | "info" | "success" | undefined;
  showsSaveAction?: boolean;
  summaryViewData: CalendarDaySummaryViewData;
  themeToggleLabel: string;
  viewData: CalendarViewData;
};

type LegendEntry = {
  kind: CalendarLegendSwatchKind;
  // The full wording, announced by screen readers.
  label: string;
  // The short visible caption; an estimate carries the "≈" mark in it.
  caption: string;
};

// Only the states the visible month actually paints are explained.
export function buildLegendEntries(viewData: CalendarViewData): LegendEntry[] {
  const present = new Set(viewData.days.map((day) => day.stateKey));
  const { legend, legendShort } = viewData;
  const entries: LegendEntry[] = [];
  const add = (
    condition: boolean,
    kind: CalendarLegendSwatchKind,
    label: string,
    caption: string,
  ) => {
    if (condition) {
      entries.push({ kind, label, caption });
    }
  };
  const estimate = (caption: string) => `${caption} ≈`;

  add(present.has("period"), "period", legend.recordedPeriod, legendShort.recordedPeriod);
  add(
    present.has("predicted"),
    "predicted",
    legend.predictedPeriod,
    estimate(legendShort.predictedPeriod),
  );
  add(
    present.has("pre_fertile"),
    "pre_fertile",
    legend.lowProbability,
    estimate(legendShort.lowProbability),
  );
  add(
    present.has("fertility_edge"),
    "fertility_edge",
    legend.fertilityEdge,
    estimate(legendShort.fertilityEdge),
  );
  add(
    present.has("fertility_peak"),
    "fertility_peak",
    legend.fertilityPeak,
    estimate(legendShort.fertilityPeak),
  );
  add(present.has("ovulation"), "ovulation", legend.ovulation, estimate(legendShort.ovulation));
  add(
    present.has("ovulation_tentative"),
    "ovulation_tentative",
    legend.ovulationTentative,
    `${estimate(legendShort.ovulation)} · ${legendShort.ovulationUnconfirmed}`,
  );
  add(
    viewData.days.some((day) => day.hasData),
    "logged",
    legend.loggedEntry,
    legendShort.loggedEntry,
  );
  add(viewData.days.some((day) => day.hasSex), "sex", legend.sexLogged, legend.sexLogged);

  return entries;
}

export function CalendarOverviewScreen({
  bleedingSafetyHint,
  entryExists,
  editorViewData,
  isDarkTheme,
  isEditing,
  isSaving,
  isFutureDate = false,
  manualCycleStart,
  onAddEntry,
  onCancelEdit,
  onDelete,
  onDismissPredictionNotice,
  onManualCycleStart,
  onNextMonth,
  onPatch,
  onPrevMonth,
  onSave,
  onSelectDay,
  onStartEdit,
  onToday,
  onToggleTheme,
  record,
  statusMessage,
  statusTone,
  showsSaveAction = true,
  summaryViewData,
  themeToggleLabel,
  viewData,
}: CalendarOverviewScreenProps) {
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWide = width >= 960;
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const editorColumnOffsetRef = useRef(0);
  const mainGridOffsetRef = useRef(0);
  const legendEntries = buildLegendEntries(viewData);
  const manualCycleStartProps =
    manualCycleStart !== undefined ? { manualCycleStart } : {};
  const manualCycleStartHandlerProps = onManualCycleStart
    ? { onManualCycleStart }
    : {};

  return (
    <AppScreenSurface>
      <ScrollView
        contentContainerStyle={[
          styles.screenContent,
          { paddingBottom: resolveBottomContentPadding(insets.bottom) },
        ]}
        ref={scrollViewRef}
        showsVerticalScrollIndicator={false}
        style={styles.screen}
      >
        <View style={[styles.container, { paddingTop: insets.top + 16 }]}>
          <ScreenTopBar
            isDarkTheme={isDarkTheme}
            onToggleTheme={onToggleTheme}
            testID="calendar-theme-toggle"
            toggleLabel={themeToggleLabel}
          />

          <View style={styles.pageHead}>
            <Text
              accessibilityLabel={`${viewData.title}. ${viewData.monthLabel}`}
              accessibilityRole="header"
              style={styles.monthTitle}
              testID="calendar-month-title"
            >
              {viewData.monthLabel}
            </Text>
            <View style={styles.monthControls}>
              <Pressable
                accessibilityLabel={viewData.actions.todayLabel}
                accessibilityRole="button"
                onPress={onToday}
                style={({ pressed }) => [styles.todayPill, pressed ? styles.pressed : null]}
                testID="calendar-today-button"
              >
                <Text style={styles.todayPillText}>{viewData.actions.todayLabel}</Text>
              </Pressable>
              <Pressable
                accessibilityLabel={viewData.actions.prevLabel}
                accessibilityRole="button"
                onPress={onPrevMonth}
                style={({ pressed }) => [styles.navArrow, pressed ? styles.pressed : null]}
                testID="calendar-prev-button"
              >
                <Feather name="chevron-left" size={20} style={styles.navArrowIcon} />
              </Pressable>
              <Pressable
                accessibilityLabel={viewData.actions.nextLabel}
                accessibilityRole="button"
                onPress={onNextMonth}
                style={({ pressed }) => [styles.navArrow, pressed ? styles.pressed : null]}
                testID="calendar-next-button"
              >
                <Feather name="chevron-right" size={20} style={styles.navArrowIcon} />
              </Pressable>
            </View>
          </View>

          {viewData.predictionNotice ? (
            <StatusBanner
              dismissLabel={viewData.predictionNotice.dismissLabel}
              message={viewData.predictionNotice.message}
              onDismiss={onDismissPredictionNotice}
              testID="calendar-prediction-mode-banner"
              tone="info"
            />
          ) : null}

          <View
            onLayout={(event) => {
              mainGridOffsetRef.current = event.nativeEvent.layout.y;
            }}
            style={[styles.mainGrid, isWide ? styles.mainGridWide : null]}
            testID="calendar-main-grid"
          >
            <View style={[styles.monthColumn, isWide ? styles.monthColumnWide : null]}>
              <View style={styles.monthCard} testID="calendar-month-card">
                <CalendarMonthGrid
                  days={viewData.days}
                  onSelectDay={(day) => {
                    onSelectDay(day);
                    if (!isWide) {
                      requestAnimationFrame(() => {
                        scrollViewRef.current?.scrollTo({
                          animated: true,
                          y: Math.max(
                            mainGridOffsetRef.current + editorColumnOffsetRef.current - 20,
                            0,
                          ),
                        });
                      });
                    }
                  }}
                  weekdayLabels={viewData.weekdayLabels}
                />

                {legendEntries.length > 0 ? (
                  <View style={styles.legend} testID="calendar-legend">
                    {legendEntries.map((entry) => (
                      // Swatch + caption are one legend entry, announced
                      // together with the full wording; the short caption
                      // (with its "≈") is the visible text only.
                      <View
                        accessibilityLabel={entry.label}
                        accessible
                        key={entry.kind}
                        style={styles.legendItem}
                        testID={`calendar-legend-${entry.kind}`}
                      >
                        <CalendarLegendSwatch kind={entry.kind} />
                        <Text
                          accessibilityElementsHidden
                          importantForAccessibility="no-hide-descendants"
                          style={styles.legendLabel}
                        >
                          {entry.caption}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>

              <View style={styles.disclaimer}>
                <PredictionDisclaimer
                  testID="calendar-prediction-disclaimer"
                  text={viewData.predictionDisclaimer}
                />
              </View>
            </View>

            <View
              onLayout={(event) => {
                editorColumnOffsetRef.current = event.nativeEvent.layout.y;
              }}
              style={isWide ? styles.editorColumnWide : null}
            >
              <CalendarDayPanel
                bleedingSafetyHint={bleedingSafetyHint}
                editorViewData={editorViewData}
                entryExists={entryExists}
                isEditing={isEditing}
                isFutureDate={isFutureDate}
                isSaving={isSaving}
                onAdd={onAddEntry}
                onCancel={onCancelEdit}
                onDelete={onDelete}
                onEdit={onStartEdit}
                onPatch={onPatch}
                onSave={onSave}
                record={record}
                showsSaveAction={showsSaveAction}
                statusMessage={statusMessage}
                statusTone={statusTone}
                summaryViewData={summaryViewData}
                {...manualCycleStartProps}
                {...manualCycleStartHandlerProps}
              />
            </View>
          </View>
        </View>
      </ScrollView>
    </AppScreenSurface>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: "transparent",
    },
    screenContent: {
      paddingBottom: spacing.xl,
    },
    container: {
      alignSelf: "center",
      gap: spacing.md,
      maxWidth: 1100,
      paddingHorizontal: 16,
      paddingTop: 16,
      width: "100%",
    },
    pageHead: {
      alignItems: "center",
      columnGap: spacing.sm,
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      marginTop: spacing.xs,
      rowGap: spacing.xs,
    },
    monthTitle: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 28,
      fontWeight: "700",
      letterSpacing: -0.4,
    },
    monthControls: {
      alignItems: "center",
      flexDirection: "row",
      gap: 6,
      marginLeft: "auto",
    },
    todayPill: {
      alignItems: "center",
      backgroundColor: colors.accentSoft,
      borderRadius: radii.pill,
      justifyContent: "center",
      minHeight: 44,
      paddingHorizontal: 16,
    },
    todayPillText: {
      color: colors.accentText,
      fontSize: 15,
      fontWeight: "600",
    },
    navArrow: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderColor: colors.buttonSurfaceBorder,
      borderRadius: radii.pill,
      borderWidth: 1,
      height: 44,
      justifyContent: "center",
      width: 44,
    },
    navArrowIcon: {
      color: colors.text,
    },
    pressed: {
      opacity: 0.7,
    },
    mainGrid: {
      gap: spacing.md,
    },
    mainGridWide: {
      alignItems: "flex-start",
      flexDirection: "row",
    },
    monthColumn: {
      gap: spacing.md,
    },
    monthColumnWide: {
      flex: 1.75,
      minWidth: 0,
    },
    monthCard: {
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: radii.card,
      borderWidth: 1,
      padding: 12,
    },
    legend: {
      borderTopColor: colors.lineSoft,
      borderTopWidth: 1,
      columnGap: 14,
      flexDirection: "row",
      flexWrap: "wrap",
      marginTop: 14,
      paddingTop: 12,
      rowGap: 8,
    },
    legendItem: {
      alignItems: "center",
      flexDirection: "row",
      gap: 6,
      maxWidth: "100%",
    },
    legendLabel: {
      color: colors.textMuted,
      flexShrink: 1,
      fontSize: 13,
      lineHeight: 18,
    },
    disclaimer: {
      paddingHorizontal: 2,
    },
    editorColumnWide: {
      flex: 1,
      minWidth: 0,
    },
  });
