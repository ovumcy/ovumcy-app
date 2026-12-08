import type { PropsWithChildren } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";

import { useAppPreferences } from "../providers/AppPreferencesProvider";
import { AppShellBackground } from "./AppShellBackground";

// Edge-to-edge Android (forced from API 35) no longer resizes the window for
// the IME, so `adjustResize` alone leaves low inputs under the keyboard. The
// padding shrinks every screen's scroll viewport by the keyboard overlap, and
// the native ScrollView keeps the focused field visible across that resize.
// The overlap is measured against this view's frame, so a window that does
// resize gets no extra padding. iOS keeps its existing behaviour.
export function AppScreenSurface({ children }: PropsWithChildren) {
  const { colors } = useAppPreferences();
  const keyboardBehavior = Platform.OS === "android" ? "padding" : undefined;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <AppShellBackground />
      <KeyboardAvoidingView
        behavior={keyboardBehavior}
        enabled={keyboardBehavior !== undefined}
        style={styles.content}
        testID="app-screen-surface-content"
      >
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
    zIndex: 1,
  },
});
