import type { PropsWithChildren, ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { AppThemeColors } from "../theme/tokens";
import { radii } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";

type FeatureCardProps = PropsWithChildren<{
  title?: string | undefined;
  description?: string | undefined;
  // Beside the title; wraps under it when the row is too narrow.
  headerAccessory?: ReactNode;
  testID?: string;
  titleSize?: "default" | "large";
}>;

export function FeatureCard({
  title,
  description,
  headerAccessory,
  testID,
  titleSize = "default",
  children,
}: FeatureCardProps) {
  const styles = useThemedStyles(createStyles);
  const hasHeader = Boolean(title || description || headerAccessory);

  return (
    <View style={styles.card} testID={testID}>
      {hasHeader ? (
        <View style={styles.header}>
          {title || headerAccessory ? (
            <View style={styles.titleRow}>
              {title ? (
                <Text
                  accessibilityRole="header"
                  style={[styles.title, titleSize === "large" ? styles.titleLarge : null]}
                >
                  {title}
                </Text>
              ) : null}
              {headerAccessory}
            </View>
          ) : null}
          {description ? <Text style={styles.description}>{description}</Text> : null}
        </View>
      ) : null}
      {children ? <View style={styles.content}>{children}</View> : null}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.lineSoft,
    borderRadius: radii.card,
    borderWidth: 1,
    gap: 10,
    padding: 18,
    shadowColor: colors.shadowSoft,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 10,
  },
  header: {
    gap: 4,
  },
  titleRow: {
    alignItems: "center",
    columnGap: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
  },
  title: {
    color: colors.text,
    flexShrink: 1,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 24,
  },
  titleLarge: {
    fontSize: 30,
    letterSpacing: -0.4,
    lineHeight: 36,
  },
  description: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
  },
  content: {
    gap: 10,
  },
  });
