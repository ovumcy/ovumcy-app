import { StyleSheet } from "react-native";

import type { AppThemeColors } from "../../theme/tokens";
import { spacing } from "../../theme/tokens";

export const createSettingsFlowStyles = (colors: AppThemeColors) =>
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
    headerTitle: {
      color: colors.text,
      fontSize: 34,
      fontWeight: "700",
      lineHeight: 40,
    },
    wideColumns: {
      alignItems: "flex-start",
      flexDirection: "row",
      gap: spacing.lg,
    },
    wideIndexColumn: {
      width: 340,
    },
    wideContentColumn: {
      flex: 1,
      gap: spacing.md,
      minWidth: 0,
    },
    formGroup: {
      gap: spacing.sm,
    },
    fieldLabel: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
    },
    helperText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
    dateFieldShell: {
      backgroundColor: colors.surfaceTint,
      borderColor: colors.lineSoft,
      borderRadius: 16,
      borderWidth: 1,
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    dateFieldButton: {
      justifyContent: "center",
      minHeight: 44,
    },
    dateFieldValue: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "600",
    },
    dateFieldValueMuted: {
      color: colors.textMuted,
    },
    dateActionRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.md,
    },
    dateInput: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderRadius: 16,
      borderWidth: 1,
      color: colors.text,
      fontSize: 15,
      fontWeight: "600",
      minHeight: 52,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    inlineAction: {
      alignSelf: "flex-start",
      justifyContent: "center",
      minHeight: 44,
      paddingTop: spacing.xs,
    },
    inlineActionText: {
      color: colors.accentText,
      fontSize: 14,
      fontWeight: "700",
    },
    messageStack: {
      gap: spacing.xs,
    },
    actionsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.sm,
    },
    infoText: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 21,
    },
  });

export type SettingsFlowStyles = ReturnType<typeof createSettingsFlowStyles>;
