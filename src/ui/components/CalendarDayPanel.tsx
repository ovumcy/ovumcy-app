import { Feather } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { DayLogRecord } from "../../models/day-log";
import type { CalendarDaySummaryViewData } from "../../services/calendar-view-service";
import type { DayLogEditorViewData } from "../../services/day-log-editor-service";
import type { ManualCycleStartViewData } from "../../services/manual-cycle-start-service";
import { AppButton } from "./AppButton";
import { DayLogEditorCard } from "./DayLogEditorCard";
import { InsightSummaryCard } from "./InsightSummaryCard";
import { ManualCycleStartAction } from "./ManualCycleStartAction";
import { MoodFaceGlyph } from "./MoodFaceScale";
import { StatusBanner } from "./StatusBanner";
import type { AppThemeColors } from "../theme/tokens";
import { radii, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type CalendarDayPanelProps = {
  bleedingSafetyHint: string | null;
  entryExists: boolean;
  isEditing: boolean;
  isSaving: boolean;
  isFutureDate?: boolean;
  manualCycleStart?: ManualCycleStartViewData | null;
  record: DayLogRecord;
  statusMessage: string;
  statusTone?: "error" | "info" | "success" | undefined;
  summaryViewData: CalendarDaySummaryViewData;
  editorViewData: DayLogEditorViewData;
  onAdd: () => void;
  onCancel: () => void;
  onDelete?: () => void | Promise<void>;
  onEdit: () => void;
  onManualCycleStart?: () => void | Promise<void>;
  onPatch: (updates: Partial<DayLogRecord>) => void;
  onSave: () => void | Promise<void>;
  showsSaveAction?: boolean;
};

export function CalendarDayPanel({
  bleedingSafetyHint,
  entryExists,
  isEditing,
  isSaving,
  isFutureDate = false,
  manualCycleStart,
  record,
  statusMessage,
  statusTone,
  summaryViewData,
  editorViewData,
  onAdd,
  onCancel,
  onDelete,
  onEdit,
  onManualCycleStart,
  onPatch,
  onSave,
  showsSaveAction = true,
}: CalendarDayPanelProps) {
  const styles = useThemedStyles(createStyles);

  if (isEditing) {
    const deleteProps = onDelete ? { onDelete } : {};

    return (
      <View style={styles.editingStack}>
        {summaryViewData.advancedFertilitySummary ? (
          <InsightSummaryCard
            testID="calendar-advanced-fertility-summary"
            viewData={summaryViewData.advancedFertilitySummary}
          />
        ) : null}
        {isFutureDate ? (
          <StatusBanner
            message={summaryViewData.futureEntryWarning}
            testID="calendar-day-future-warning"
            tone="info"
          />
        ) : null}
        <DayLogEditorCard
          bleedingSafetyHint={bleedingSafetyHint}
          cancelLabel={summaryViewData.actions.cancelLabel}
          entryExists={entryExists}
          isSaving={isSaving}
          onCancel={onCancel}
          onPatch={onPatch}
          onSave={onSave}
          record={record}
          showsSaveAction={showsSaveAction}
          statusMessage={statusMessage}
          statusTone={statusTone}
          variant="calendar"
          viewData={{
            ...editorViewData,
            title: summaryViewData.dateLabel,
            subtitle: summaryViewData.subtitle,
            dateLabel: "",
          }}
          {...deleteProps}
        />
        {manualCycleStart && onManualCycleStart ? (
          <ManualCycleStartAction
            disabled={isSaving}
            onPress={onManualCycleStart}
            testID="calendar-day-cycle-start-button"
            viewData={manualCycleStart}
          />
        ) : null}
      </View>
    );
  }

  const stateTone = summaryViewData.stateTone;

  return (
    <View style={styles.card} testID="calendar-day-panel">
      <View style={styles.head}>
        <Text style={styles.kicker} testID="calendar-day-kicker">
          {summaryViewData.kicker}
        </Text>
        <Text accessibilityRole="header" style={styles.dateHeading}>
          {summaryViewData.dateLabel}
        </Text>
        {stateTone !== "none" ? (
          // The pill names the day's state; its explanation rides along for a
          // screen reader instead of taking a paragraph on screen.
          <View
            accessibilityLabel={`${summaryViewData.stateSummary.label}. ${summaryViewData.stateSummary.value}. ${summaryViewData.stateSummary.hint}`}
            accessible
            style={[styles.statePill, toneStyle(styles, stateTone)]}
            testID="calendar-day-state-pill"
          >
            <Feather
              name={STATE_ICONS[stateTone]}
              size={15}
              style={[styles.statePillIcon, toneIconStyle(styles, stateTone)]}
            />
            <Text style={styles.statePillText}>{summaryViewData.stateSummary.value}</Text>
          </View>
        ) : null}
      </View>

      {summaryViewData.advancedFertilitySummary ? (
        <InsightSummaryCard
          testID="calendar-advanced-fertility-summary"
          viewData={summaryViewData.advancedFertilitySummary}
        />
      ) : null}
      {isFutureDate ? (
        <StatusBanner
          message={summaryViewData.futureEntryWarning}
          testID="calendar-day-future-warning"
          tone="info"
        />
      ) : null}
      {statusMessage ? (
        <StatusBanner
          message={statusMessage}
          testID="calendar-day-status-banner"
          tone={statusTone ?? "success"}
        />
      ) : null}

      {entryExists ? (
        <View testID="calendar-day-summary-rows">
          {summaryViewData.summaryRows.map((row) =>
            row.key === "notes" ? (
              <View
                accessibilityLabel={`${row.label}. ${row.value}.`}
                accessible
                key={row.key}
                style={[styles.row, styles.rowStacked]}
                testID={`calendar-day-row-${row.key}`}
              >
                <Text style={styles.rowLabel}>{row.label}</Text>
                <Text style={styles.notesText}>{row.value}</Text>
              </View>
            ) : (
              <View
                accessibilityLabel={`${row.label}. ${row.value}.`}
                accessible
                key={row.key}
                style={styles.row}
                testID={`calendar-day-row-${row.key}`}
              >
                <Text style={styles.rowLabel}>{row.label}</Text>
                {row.items ? (
                  <View style={styles.rowItems}>
                    {row.items.map((item) => (
                      <Text key={item.key} style={styles.rowValue}>
                        {`${item.icon} ${item.label}`}
                      </Text>
                    ))}
                  </View>
                ) : (
                  <View style={styles.rowValueGroup}>
                    {row.moodLevel ? (
                      <MoodFaceGlyph size={28} value={row.moodLevel} />
                    ) : null}
                    <Text style={styles.rowValue}>{row.value}</Text>
                  </View>
                )}
              </View>
            ),
          )}
        </View>
      ) : (
        <View style={styles.emptyState}>
          <Text style={styles.emptyStateText}>{summaryViewData.noEntryLabel}</Text>
        </View>
      )}

      <View style={styles.actions}>
        {entryExists ? (
          <AppButton
            icon="edit-2"
            label={summaryViewData.actions.editEntryLabel}
            onPress={onEdit}
            testID="calendar-day-edit-button"
          />
        ) : (
          <AppButton
            icon="plus"
            label={summaryViewData.actions.addEntryLabel}
            onPress={onAdd}
            testID="calendar-day-add-button"
          />
        )}
        {manualCycleStart && onManualCycleStart ? (
          <ManualCycleStartAction
            appearance="text"
            disabled={isSaving}
            onPress={onManualCycleStart}
            testID="calendar-day-cycle-start-button"
            viewData={manualCycleStart}
          />
        ) : null}
      </View>
    </View>
  );
}

type PanelStyles = ReturnType<typeof createStyles>;
type StateTone = Exclude<CalendarDaySummaryViewData["stateTone"], "none">;

const STATE_ICONS: Record<StateTone, ComponentProps<typeof Feather>["name"]> = {
  fertile: "feather",
  neutral: "circle",
  period: "droplet",
  predicted: "calendar",
};

function toneStyle(styles: PanelStyles, tone: StateTone) {
  return tone === "period"
    ? styles.statePillPeriod
    : tone === "predicted"
      ? styles.statePillPredicted
      : tone === "fertile"
        ? styles.statePillFertile
        : styles.statePillNeutral;
}

function toneIconStyle(styles: PanelStyles, tone: StateTone) {
  return tone === "period"
    ? styles.statePillIconPeriod
    : tone === "predicted"
      ? styles.statePillIconPredicted
      : tone === "fertile"
        ? styles.statePillIconFertile
        : null;
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    editingStack: {
      gap: spacing.md,
    },
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: radii.card,
      borderWidth: 1,
      gap: spacing.md,
      padding: 20,
    },
    head: {
      alignItems: "flex-start",
      gap: 6,
    },
    kicker: {
      color: colors.accentText,
      fontSize: 14,
      fontWeight: "600",
    },
    dateHeading: {
      color: colors.text,
      fontSize: 26,
      fontWeight: "700",
      letterSpacing: -0.3,
    },
    statePill: {
      alignItems: "center",
      borderRadius: radii.pill,
      borderWidth: 1,
      flexDirection: "row",
      gap: 8,
      marginTop: 4,
      maxWidth: "100%",
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    statePillPeriod: {
      backgroundColor: colors.calendarPeriodBg,
      borderColor: colors.calendarPeriodBorder,
    },
    statePillPredicted: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.calendarPredictedBorder,
      borderStyle: "dashed",
    },
    statePillFertile: {
      backgroundColor: colors.calendarFertilityEdgeBg,
      borderColor: colors.calendarFertilityEdgeBorder,
    },
    statePillNeutral: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.lineSoft,
    },
    statePillIcon: {
      color: colors.textMuted,
    },
    statePillIconPeriod: {
      color: colors.calendarPeriodBorder,
    },
    statePillIconPredicted: {
      color: colors.calendarPredictedBorder,
    },
    statePillIconFertile: {
      color: colors.calendarFertilityPeakBorder,
    },
    statePillText: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: "600",
    },
    row: {
      alignItems: "center",
      borderTopColor: colors.lineSoft,
      borderTopWidth: 1,
      columnGap: spacing.md,
      flexDirection: "row",
      justifyContent: "space-between",
      minHeight: 48,
      paddingVertical: 16,
    },
    rowStacked: {
      alignItems: "flex-start",
      flexDirection: "column",
      gap: 4,
    },
    rowLabel: {
      color: colors.textMuted,
      flexShrink: 1,
      fontSize: 16,
    },
    rowValueGroup: {
      alignItems: "center",
      flexDirection: "row",
      flexShrink: 1,
      gap: 8,
    },
    rowItems: {
      alignItems: "flex-end",
      flexShrink: 1,
      gap: 2,
    },
    rowValue: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 16,
      fontWeight: "600",
      textAlign: "right",
    },
    notesText: {
      color: colors.text,
      fontSize: 15,
      lineHeight: 22,
    },
    // An unlogged day: its sentence sits on the card under a hairline, no
    // inset box (web `day-panel-empty`).
    emptyState: {
      borderTopColor: colors.lineSoft,
      borderTopWidth: 1,
      paddingTop: 16,
    },
    emptyStateText: {
      color: colors.textMuted,
      fontSize: 16,
      lineHeight: 24,
    },
    actions: {
      gap: spacing.xs,
    },
  });
