import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppScreenSurface } from "../../components/AppScreenSurface";
import { ScreenTopBar } from "../../components/ScreenTopBar";
import type { OnboardingFlowStyles } from "./onboarding-flow-styles";

type OnboardingShellProps = {
  children: ReactNode;
  compact: boolean;
  footer?: ReactNode;
  isDarkTheme: boolean;
  onToggleTheme: () => void | Promise<void>;
  progressLabel: string;
  step: 1 | 2;
  styles: OnboardingFlowStyles;
  subtitle?: string | undefined;
  themeToggleLabel: string;
  title: string;
};

export function OnboardingShell({
  children,
  compact,
  footer,
  isDarkTheme,
  onToggleTheme,
  progressLabel,
  step,
  styles,
  subtitle,
  themeToggleLabel,
  title,
}: OnboardingShellProps) {
  const insets = useSafeAreaInsets();
  const contentPadding = {
    paddingTop: insets.top + (compact ? 10 : 12),
    paddingBottom: Math.max(insets.bottom + (compact ? 14 : 18), compact ? 18 : 24),
  };

  return (
    <AppScreenSurface>
      <ScrollView
        contentContainerStyle={[
          styles.screenContent,
          compact ? styles.screenContentCompact : null,
          contentPadding,
        ]}
        keyboardShouldPersistTaps="handled"
        style={styles.screen}
      >
        <View style={styles.column}>
          <ScreenTopBar
            isDarkTheme={isDarkTheme}
            onToggleTheme={onToggleTheme}
            testID="onboarding-theme-toggle"
            toggleLabel={themeToggleLabel}
          />
          <View style={[styles.heroCard, compact ? styles.heroCardCompact : null]}>
            {/* "Step 1 of 2" plus the segmented bar are one control to a screen
                reader: the bar alone is an unlabelled box, and the label alone
                loses the proportion. `progressbar` + `accessibilityValue`
                announces both. */}
            <View
              accessibilityLabel={progressLabel}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: step === 1 ? 50 : 100 }}
              accessible
              style={styles.progressBlock}
              testID="onboarding-progress"
            >
              <Text style={styles.kicker}>{progressLabel}</Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressSegment, styles.progressSegmentDone]} />
                <View
                  style={[
                    styles.progressSegment,
                    step === 2 ? styles.progressSegmentDone : null,
                  ]}
                />
              </View>
            </View>
            <View style={styles.panel}>
              <Text
                accessibilityRole="header"
                style={[styles.heroTitle, compact ? styles.heroTitleCompact : null]}
              >
                {title}
              </Text>
              {subtitle ? <Text style={styles.heroLead}>{subtitle}</Text> : null}
              {children}
            </View>
          </View>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </ScrollView>
    </AppScreenSurface>
  );
}
