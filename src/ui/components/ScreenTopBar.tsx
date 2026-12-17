import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";

import type { AppThemeColors } from "../theme/tokens";
import { spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";
import { BrandLockup } from "./BrandLockup";

type ScreenTopBarProps = {
  isDarkTheme: boolean;
  onToggleTheme: () => void | Promise<void>;
  testID: string;
  toggleLabel: string;
};

// The tab screens' top row: logo left, one round theme switch right. Settings
// stays in the tab bar, so the header carries no second button.
export function ScreenTopBar({
  isDarkTheme,
  onToggleTheme,
  testID,
  toggleLabel,
}: ScreenTopBarProps) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.topBar}>
      <BrandLockup />
      <Pressable
        accessibilityLabel={toggleLabel}
        accessibilityRole="switch"
        accessibilityState={{ checked: isDarkTheme }}
        hitSlop={8}
        onPress={() => {
          void onToggleTheme();
        }}
        style={styles.themeToggle}
        testID={testID}
      >
        <Feather
          name={isDarkTheme ? "sun" : "moon"}
          size={18}
          style={styles.themeToggleIcon}
        />
      </Pressable>
    </View>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    topBar: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: -spacing.sm,
    },
    themeToggle: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: 999,
      borderWidth: 1,
      height: 44,
      justifyContent: "center",
      width: 44,
    },
    themeToggleIcon: {
      color: colors.text,
    },
  });
