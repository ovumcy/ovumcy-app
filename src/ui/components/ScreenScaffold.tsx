import type { PropsWithChildren, ReactNode, Ref } from "react";
import {
  type HostInstance,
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
