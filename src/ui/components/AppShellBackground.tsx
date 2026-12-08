import { useMemo } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";

import { useAppPreferences } from "../providers/AppPreferencesProvider";

export function AppShellBackground() {
  const { colors } = useAppPreferences();
  const { width, height } = useWindowDimensions();
  const stripeCount = useMemo(
    () => Math.max(Math.ceil((width + height) / 16), 42),
    [height, width],
  );

  return (
    // Purely decorative chrome: glows plus ~42 stripe views that carry no
    // information. Hiding the whole subtree keeps them out of the screen
    // reader's element list instead of making the user swipe past dozens of
    // unlabelled nodes before reaching the screen content.
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.root}
      testID="app-shell-background"
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: colors.background },
        ]}
      />
      <View
        style={[
          styles.glow,
          styles.glowPrimary,
          { backgroundColor: colors.bgGlowPrimary },
        ]}
      />
      <View
        style={[
          styles.glow,
          styles.glowSecondary,
          { backgroundColor: colors.bgGlowSecondary },
        ]}
      />
      <View style={styles.stripeLayer}>
        {Array.from({ length: stripeCount }).map((_, index) => (
          <View
            key={String(index)}
            style={[
              styles.stripe,
              {
                backgroundColor: colors.bgStripes,
                left: index * 16 - height * 0.45,
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The glows deliberately hang off the screen edge; without clipping here
  // they widen the web document by 72px on every route outside the tab shell.
  root: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  glow: {
    borderRadius: 9999,
    position: "absolute",
  },
  glowPrimary: {
    height: 320,
    left: -96,
    top: -88,
    width: 320,
  },
  glowSecondary: {
    height: 260,
    right: -72,
    top: -40,
    width: 260,
  },
  stripeLayer: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  stripe: {
    bottom: -260,
    position: "absolute",
    top: -260,
    transform: [{ rotate: "-45deg" }],
    width: 3,
  },
});
