import { Feather } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { AppThemeColors } from "../theme/tokens";
import { radii, spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

export type InfoSheetSection = {
  id: string;
  title: string;
  body?: string;
  icon?: ComponentProps<typeof Feather>["name"] | undefined;
  children?: ReactNode;
  testID?: string;
};

type InfoSheetProps = {
  sections: readonly InfoSheetSection[];
  testID?: string;
};

// One card of titled sections split by hairlines (web `privacy-sheet`): a
// leading line icon, a heading and the body text.
export function InfoSheet({ sections, testID }: InfoSheetProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.sheet} testID={testID}>
      {sections.map((section, index) => (
        <View
          key={section.id}
          style={[styles.section, index > 0 ? styles.sectionDivided : null]}
          testID={section.testID}
        >
          <View style={styles.headingRow}>
            {section.icon ? (
              <Feather
                accessibilityElementsHidden
                importantForAccessibility="no"
                name={section.icon}
                size={20}
                style={styles.icon}
              />
            ) : null}
            <Text accessibilityRole="header" style={styles.title}>
              {section.title}
            </Text>
          </View>
          {section.body ? <Text style={styles.body}>{section.body}</Text> : null}
          {section.children}
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    sheet: {
      backgroundColor: colors.surfaceElevated,
      borderColor: colors.lineSoft,
      borderRadius: radii.card,
      borderWidth: 1,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.xs,
    },
    section: {
      gap: spacing.xs,
      paddingVertical: spacing.md,
    },
    sectionDivided: {
      borderColor: colors.lineSoft,
      borderTopWidth: 1,
    },
    headingRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
    },
    icon: {
      color: colors.accentText,
    },
    title: {
      color: colors.text,
      flex: 1,
      fontSize: 17,
      fontWeight: "700",
    },
    body: {
      color: colors.textMuted,
      fontSize: 15,
      lineHeight: 23,
    },
  });
