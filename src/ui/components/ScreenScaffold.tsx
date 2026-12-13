import type { PropsWithChildren, ReactNode, Ref } from "react";
import {
  type HostInstance,
  Keyboard,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { AppThemeColors } from "../theme/tokens";
import { spacing } from "../theme/tokens";
import { useThemedStyles } from "../theme/useThemedStyles";
import { AppScreenSurface } from "./AppScreenSurface";

type ScreenScaffoldProps = PropsWithChildren<{
  eyebrow?: string;
  title: string;
  description: string;
  footer?: ReactNode;
  topAccessory?: ReactNode;
  scrollViewRef?: Ref<ScrollViewInstance>;
  contentRef?: Ref<HostInstance>;
}>;

// Scrolls a scaffold's ScrollView so `child` sits at its top edge. A ref that
// has not attached yet (screen still mounting) makes this a no-op.
export function scrollChildIntoView(
  scrollView: ScrollViewInstance | null,
  content: HostInstance | null,
  child: HostInstance | null,
) {
  if (!child || !content) {
    return;
  }
  child.measureLayout(content, (_x, y) => {
    scrollView?.scrollTo({ y, animated: true });
  });
}

const KEYBOARD_REVEAL_MARGIN = 16;
// The keyboard padding lands a frame or two after keyboardDidShow, and the
// native ScrollView then re-scrolls the focused input into view, which can
// clamp or cancel an earlier scroll; the later pass corrects it and is a
// no-op once the child is already clear.
const KEYBOARD_SETTLE_PASSES_MS = [150, 500];

// Scrolls just enough that `child`'s bottom edge clears the soft keyboard, so
// a form's primary button shows with the focused field. The native ScrollView
// only keeps the focused input itself in view.
export function revealChildAboveKeyboard(
  scrollView: ScrollViewInstance | null,
  content: HostInstance | null,
  child: HostInstance | null,
) {
  if (!scrollView || !content || !child) {
    return;
  }
  const measureAndScroll = () => {
    const keyboardTop = Keyboard.metrics()?.screenY ?? Number.POSITIVE_INFINITY;
    scrollView.measureInWindow((_sx, scrollTop, _sw, scrollHeight) => {
      content.measureInWindow((_cx, contentTop) => {
        child.measureInWindow((_x, childTop, _w, childHeight) => {
          const visibleBottom = Math.min(scrollTop + scrollHeight, keyboardTop);
          const overflow = childTop + childHeight + KEYBOARD_REVEAL_MARGIN - visibleBottom;
          if (overflow >= 1) {
            scrollView.scrollTo({ y: scrollTop - contentTop + overflow, animated: false });
          }
        });
      });
    });
  };
  const reveal = () => {
    for (const delay of KEYBOARD_SETTLE_PASSES_MS) {
      setTimeout(measureAndScroll, delay);
    }
  };
  if (Keyboard.isVisible()) {
    reveal();
    return;
  }
  // No keyboard within 3 s (hardware keyboard): drop the listener so a later,
  // unrelated keyboard does not scroll the screen. keyboardDidShow took 730 ms
  // after focus on an API 35 emulator.
  const expiry = setTimeout(() => subscription.remove(), 3000);
  const subscription = Keyboard.addListener("keyboardDidShow", () => {
    clearTimeout(expiry);
    subscription.remove();
    reveal();
  });
}

export function ScreenScaffold({
  eyebrow,
  title,
  description,
  footer,
  topAccessory,
  scrollViewRef,
  contentRef,
  children,
}: ScreenScaffoldProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  const isCompact = width < 768;
  const topPadding = (isCompact ? 16 : 20) + insets.top;
  const bottomPadding = Math.max(insets.bottom + 16, 28);

  return (
    <AppScreenSurface>
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
        keyboardShouldPersistTaps="handled"
        style={styles.screen}
        showsVerticalScrollIndicator={false}
      >
        <View
          ref={contentRef}
          style={[
            styles.container,
            isCompact ? styles.containerCompact : styles.containerWide,
            { paddingTop: topPadding },
          ]}
        >
          {topAccessory ? <View style={styles.topAccessory}>{topAccessory}</View> : null}
          <View style={[styles.hero, isCompact ? styles.heroCompact : null]}>
            {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
            {/* The scaffold title is the screen's top-level heading: giving it
                the header role lets a screen reader jump straight to "what
                screen am I on" the same way FeatureCard titles expose each
                section. */}
            <Text
              accessibilityRole="header"
              style={[styles.title, isCompact ? styles.titleCompact : null]}
            >
              {title}
            </Text>
            <Text
              style={[
                styles.description,
                isCompact ? styles.descriptionCompact : null,
              ]}
            >
              {description}
            </Text>
          </View>
          <View style={styles.body}>{children}</View>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </ScrollView>
    </AppScreenSurface>
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "transparent",
  },
  content: {
    flexGrow: 1,
  },
  container: {
    alignSelf: "center",
    gap: 20,
    maxWidth: 1080,
    width: "100%",
  },
  containerCompact: {
    paddingHorizontal: 16,
  },
  containerWide: {
    paddingHorizontal: 20,
  },
  hero: {
    gap: 6,
  },
  topAccessory: {
    alignSelf: "flex-start",
  },
  heroCompact: {
    gap: 4,
  },
  eyebrow: {
    color: colors.accentText,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  title: {
    color: colors.text,
    fontSize: 29,
    fontWeight: "800",
    lineHeight: 34,
  },
  titleCompact: {
    fontSize: 25,
    lineHeight: 30,
  },
  description: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
  },
  descriptionCompact: {
    fontSize: 13,
    lineHeight: 20,
  },
  body: {
    gap: 20,
  },
  footer: {
    marginTop: spacing.sm,
  },
  });
