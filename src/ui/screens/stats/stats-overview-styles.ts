import { StyleSheet } from "react-native";

import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";

export const createStatsOverviewStyles = (colors: AppThemeColors) =>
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
      maxWidth: 1080,
      paddingHorizontal: 16,
      paddingTop: 16,
      width: "100%",
    },
    header: {
      alignItems: "baseline",
      columnGap: spacing.md,
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      marginTop: spacing.xs,
      rowGap: 4,
    },
    headerCount: {
      color: colors.textMuted,
      fontSize: 14,
    },
    headerTitle: {
      color: colors.text,
      fontSize: 34,
      fontWeight: "700",
      letterSpacing: -0.5,
    },
    headerDescription: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    emptyHero: {
      alignItems: "center",
      gap: spacing.md,
    },
    emptyHeroCard: {
      alignItems: "center",
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.lineSoft,
      borderRadius: 22,
      borderWidth: 1,
      overflow: "hidden",
      padding: 20,
      shadowColor: colors.shadowSoft,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.82,
      shadowRadius: 24,
      width: "100%",
    },
    emptyOrb: {
      borderRadius: 999,
      position: "absolute",
    },
    emptyOrbPrimary: {
      backgroundColor: colors.accentSoft,
      height: 72,
      right: -8,
      top: -12,
      width: 72,
    },
    emptyOrbSecondary: {
      backgroundColor: colors.surface,
      height: 56,
      left: -12,
      top: 34,
      width: 56,
    },
    emptyGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.sm,
      justifyContent: "center",
      maxWidth: 212,
    },
    emptyCell: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderRadius: 16,
      borderWidth: 1,
      gap: spacing.xs,
      minHeight: 74,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
      width: 96,
    },
    emptyCellActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accentStrong,
    },
    emptyCellSoft: {
      opacity: 0.72,
    },
    emptyCellTitle: {
      color: colors.text,
      fontSize: 10,
      fontWeight: "700",
      lineHeight: 13,
    },
    emptyCellLine: {
      backgroundColor: colors.border,
      borderRadius: 999,
      height: 5,
      width: "100%",
    },
    emptyCellLineShort: {
      width: "72%",
    },
    emptyNote: {
      alignItems: "center",
      gap: 6,
    },
    emptyNoteDot: {
      backgroundColor: colors.accentStrong,
      borderRadius: 999,
      height: 8,
      width: 8,
    },
    emptyNoteLine: {
      backgroundColor: colors.border,
      borderRadius: 999,
      height: 6,
      width: 112,
    },
    emptyNoteLineShort: {
      width: 72,
    },
    progressBlock: {
      gap: spacing.sm,
    },
    progressTrack: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 999,
      height: 10,
      overflow: "hidden",
    },
    progressFill: {
      backgroundColor: colors.accentStrong,
      borderRadius: 999,
      height: "100%",
    },
    progressLabel: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: "700",
    },
    noticePanel: {
      paddingHorizontal: 2,
    },
    noticeText: {
      color: colors.textMuted,
      fontSize: 15,
      lineHeight: 23,
    },
    cardGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 12,
    },
    statCard: {
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: 20,
      borderWidth: 1,
      gap: 6,
      justifyContent: "space-between",
      padding: 16,
    },
    // The mode tile (current phase / facts only): full width, label left and
    // value right, on the selection tint.
    // The tint is a left-to-right fade drawn by the tile (web stage 06).
    statCardMode: {
      alignItems: "center",
      columnGap: spacing.md,
      flexDirection: "row",
      flexWrap: "wrap",
      overflow: "hidden",
    },
    cardLabel: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: "400",
    },
    cardValue: {
      color: colors.text,
      fontSize: 26,
      fontWeight: "600",
      lineHeight: 32,
    },
    cardValueMode: {
      flexShrink: 1,
      fontSize: 20,
      lineHeight: 26,
      marginLeft: "auto",
      textAlign: "right",
    },
    cardDescription: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 20,
    },
    panel: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 14,
      gap: spacing.sm,
      padding: 14,
    },
    row: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "space-between",
    },
    rowValue: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
    chipRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.sm,
    },
    factorChip: {
      backgroundColor: colors.surfaceStrong,
      borderColor: colors.border,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: spacing.sm,
      paddingVertical: 10,
    },
    factorChipText: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "600",
    },
    patternGrid: {
      gap: spacing.md,
    },
    recentCycleList: {
      gap: spacing.md,
    },
    helperText: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 20,
    },
    sectionGrid: {
      columnGap: spacing.lg,
      flexDirection: "row",
      flexWrap: "wrap",
      rowGap: spacing.md,
    },
    listStack: {
      gap: spacing.sm,
    },
    symptomRow: {
      alignItems: "center",
      backgroundColor: colors.surfaceMuted,
      borderRadius: 14,
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "space-between",
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    metaRow: {
      alignItems: "center",
      flexDirection: "row",
      flexShrink: 1,
      gap: spacing.sm,
    },
    metaIcon: {
      fontSize: 16,
    },
    metaLabel: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: "700",
    },
    emptyState: {
      alignItems: "center",
      gap: spacing.sm,
      paddingVertical: spacing.md,
    },
    emptyStateIcon: {
      fontSize: 22,
    },
    legendRow: {
      borderTopColor: colors.lineSoft,
      borderTopWidth: 1,
      columnGap: 20,
      flexDirection: "row",
      flexWrap: "wrap",
      paddingTop: 12,
      rowGap: 8,
    },
    legendItem: {
      alignItems: "center",
      flexDirection: "row",
      gap: 8,
    },
    legendText: {
      color: colors.textMuted,
      fontSize: 15,
    },
    legendSeries: {
      alignItems: "center",
      height: 8,
      justifyContent: "center",
      width: 26,
    },
    legendSeriesLine: {
      backgroundColor: colors.accentText,
      borderRadius: 2,
      height: 3,
      width: 26,
    },
    legendSeriesDot: {
      backgroundColor: colors.accentText,
      borderRadius: 999,
      height: 7,
      position: "absolute",
      width: 7,
    },
    legendLine: {
      borderColor: colors.borderField,
      borderStyle: "dashed",
      borderTopWidth: 2,
      width: 26,
    },
    chartCard: {
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: 24,
      borderWidth: 1,
      gap: 12,
      padding: 18,
    },
    chartHead: {
      gap: 4,
    },
    chartTitle: {
      color: colors.text,
      fontSize: 22,
      fontWeight: "600",
    },
    chartSubtitle: {
      color: colors.textMuted,
      fontSize: 15,
      lineHeight: 21,
    },
    tableToggle: {
      alignItems: "center",
      borderTopColor: colors.lineSoft,
      borderTopWidth: 1,
      flexDirection: "row",
      justifyContent: "space-between",
      minHeight: 44,
      paddingTop: 8,
    },
    tableToggleText: {
      color: colors.accentText,
      fontSize: 16,
      fontWeight: "600",
    },
    tableRow: {
      borderTopColor: colors.lineSoft,
      borderTopWidth: 1,
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "space-between",
      paddingVertical: 8,
    },
    tableCell: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 14,
    },
    tableCellMuted: {
      color: colors.textMuted,
      flexShrink: 1,
      fontSize: 14,
    },
    meterTrack: {
      backgroundColor: colors.surfaceStrong,
      borderRadius: 999,
      height: 10,
      overflow: "hidden",
    },
    meterFill: {
      backgroundColor: colors.accentStrong,
      borderRadius: 999,
      height: "100%",
    },
  });

export type StatsOverviewStyles = ReturnType<typeof createStatsOverviewStyles>;
