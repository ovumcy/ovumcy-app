import { StyleSheet, View } from "react-native";

import { useAppPreferences } from "../providers/AppPreferencesProvider";

// A flat page fill. The shell carries no decorative texture: hatching is kept
// for where it means something (the forecast fills on the calendar).
export function AppShellBackground() {
  const { colors } = useAppPreferences();

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
      testID="app-shell-background"
    />
  );
}
