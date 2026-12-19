import { StyleSheet } from "react-native";

import type { AppThemeColors } from "../../theme/tokens";
import { radii, spacing } from "../../theme/tokens";

export const createOnboardingFlowStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: "transparent",
    },
    screenContent: {
      alignItems: "center",
      flexGrow: 1,
      paddingHorizontal: 16,
      width: "100%",
    },
    screenContentCompact: {
      paddingHorizontal: 14,
    },
    column: {
      gap: spacing.lg,
      maxWidth: 560,
      width: "100%",
    },
    heroCard: {
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.lineSoft,
      borderRadius: radii.card,
      borderWidth: 1,
      gap: spacing.lg,
      padding: 24,
      width: "100%",
    },
    heroCardCompact: {
      padding: 20,
    },
    loadingBlock: {
      alignItems: "center",
      paddingVertical: spacing.xl,
    },
    panel: {
      gap: spacing.sm,
    },
    progressBlock: {
      gap: spacing.sm,
    },
    kicker: {
      color: colors.accentText,
      fontSize: 16,
      fontWeight: "600",
    },
    progressTrack: {
      flexDirection: "row",
      gap: 8,
    },
    progressSegment: {
      backgroundColor: colors.lineSoft,
      borderRadius: radii.pill,
      flex: 1,
      height: 6,
    },
    progressSegmentDone: {
      backgroundColor: colors.accent,
    },
    heroTitle: {
      color: colors.text,
      fontSize: 30,
      fontWeight: "800",
      lineHeight: 36,
    },
    heroTitleCompact: {
      fontSize: 26,
      lineHeight: 32,
    },
    heroLead: {
      color: colors.textMuted,
      fontSize: 16,
      lineHeight: 24,
    },
    stepBody: {
      gap: spacing.md,
      paddingTop: spacing.xs,
    },
    formGroup: {
      gap: spacing.sm,
    },
    formGroupCompact: {
      gap: spacing.xs,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 17,
      fontWeight: "700",
    },
    shortcutRow: {
      flexDirection: "row",
      gap: spacing.sm,
    },
    shortcutButton: {
      alignItems: "center",
      backgroundColor: colors.accentSoft,
      borderColor: colors.accentSoft,
      borderRadius: radii.control,
      borderWidth: 1.5,
      flex: 1,
      justifyContent: "center",
      minHeight: 48,
      paddingHorizontal: spacing.sm,
    },
    shortcutButtonActive: {
      borderColor: colors.accentStrong,
    },
    shortcutLabel: {
      color: colors.accentText,
      fontSize: 16,
      fontWeight: "600",
      textAlign: "center",
    },
    monthNavRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
      justifyContent: "space-between",
    },
    monthNavButton: {
      alignItems: "center",
      borderRadius: radii.pill,
      height: 44,
      justifyContent: "center",
      width: 44,
    },
    monthNavButtonDisabled: {
      opacity: 0.35,
    },
    monthNavIcon: {
      color: colors.text,
    },
    monthTitle: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 17,
      fontWeight: "700",
      textAlign: "center",
    },
    weekRow: {
      flexDirection: "row",
    },
    weekdayLabel: {
      color: colors.textMuted,
      flex: 1,
      fontSize: 14,
      fontWeight: "600",
      paddingVertical: 6,
      textAlign: "center",
    },
    dayCell: {
      alignItems: "center",
      aspectRatio: 1,
      flex: 1,
      justifyContent: "center",
      margin: 2,
      maxHeight: 56,
      minHeight: 40,
    },
    dayCellButton: {
      borderColor: "transparent",
      borderRadius: radii.control,
      borderWidth: 1.5,
    },
    dayCellToday: {
      borderColor: colors.accentStrong,
    },
    dayCellSelected: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    dayCellLabel: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "500",
    },
    dayCellLabelMuted: {
      color: colors.textMuted,
      opacity: 0.7,
    },
    dayCellLabelSelected: {
      color: colors.accentContrastText,
      fontWeight: "700",
    },
    selectedRow: {
      alignItems: "baseline",
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.xs,
      justifyContent: "space-between",
    },
    dateError: {
      color: colors.statusErrorText,
      fontSize: 15,
      fontWeight: "600",
      marginTop: spacing.xs,
    },
    selectedRowLabel: {
      color: colors.textMuted,
      fontSize: 15,
    },
    selectedRowValue: {
      color: colors.text,
      fontSize: 17,
      fontWeight: "700",
    },
    switchSection: {
      borderBottomWidth: 1,
      borderColor: colors.lineSoft,
      borderTopWidth: 1,
      paddingVertical: spacing.xs,
    },
    messageStack: {
      gap: spacing.xs,
    },
    messageStackCompact: {
      gap: 4,
    },
    infoText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    infoTextCompact: {
      fontSize: 13,
      lineHeight: 19,
    },
    footerStack: {
      gap: spacing.sm,
    },
    footer: {
      alignItems: "center",
    },
    footerLink: {
      color: colors.textMuted,
      fontSize: 15,
      textDecorationLine: "underline",
    },
    footerLinkHit: {
      justifyContent: "center",
      minHeight: 44,
      paddingHorizontal: spacing.xs,
    },
    buttonRow: {
      flexDirection: "row",
      gap: 10,
    },
    buttonRowCompact: {
      gap: 8,
    },
    buttonGrow: {
      flex: 1,
    },
    primaryButton: {
      alignItems: "center",
      backgroundColor: colors.accent,
      borderRadius: radii.control,
      flexDirection: "row",
      gap: spacing.xs,
      justifyContent: "center",
      minHeight: 52,
      paddingHorizontal: 18,
      paddingVertical: 10,
    },
    primaryButtonCompact: {
      minHeight: 48,
      paddingHorizontal: 16,
    },
    primaryButtonText: {
      color: colors.accentContrastText,
      flexShrink: 1,
      fontSize: 16,
      fontWeight: "700",
      textAlign: "center",
    },
    primaryButtonIcon: {
      color: colors.accentContrastText,
    },
    secondaryButton: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderColor: colors.buttonSurfaceBorder,
      borderRadius: radii.control,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 52,
      paddingHorizontal: 18,
      paddingVertical: 10,
    },
    secondaryButtonCompact: {
      minHeight: 48,
      paddingHorizontal: 16,
    },
    secondaryButtonText: {
      color: colors.accentText,
      fontSize: 16,
      fontWeight: "700",
      textAlign: "center",
    },
    linkButton: {
      alignItems: "center",
      justifyContent: "center",
      minHeight: 44,
      paddingHorizontal: spacing.xs,
    },
    linkButtonText: {
      color: colors.accentText,
      fontSize: 16,
      fontWeight: "600",
      textAlign: "center",
    },
    buttonDisabled: {
      opacity: 0.6,
    },
    pressed: {
      opacity: 0.8,
    },
  });

export type OnboardingFlowStyles = ReturnType<typeof createOnboardingFlowStyles>;
