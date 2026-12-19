import { useMemo } from "react";
import { Pressable, Text, useWindowDimensions } from "react-native";

import type { OnboardingViewData } from "../../services/onboarding-view-service";
import type { LoadedOnboardingState } from "../../services/onboarding-screen-service";
import {
  buildCycleGuidanceState,
  parseLocalDate,
} from "../../services/onboarding-policy";
import type { UsageGoal } from "../../models/onboarding";
import {
  defaultWeekStartForLanguage,
  type InterfaceLanguage,
  type PredictionMode,
} from "../../models/profile";
import { getOnboardingCopy } from "../../i18n/app-copy";
import { useThemedStyles } from "../theme/useThemedStyles";
import { formatOnboardingLongDate } from "./onboarding/onboarding-flow-format";
import { createOnboardingFlowStyles } from "./onboarding/onboarding-flow-styles";
import { OnboardingShell } from "./onboarding/OnboardingShell";
import { OnboardingStepOnePanel } from "./onboarding/OnboardingStepOnePanel";
import { OnboardingStepTwoPanel } from "./onboarding/OnboardingStepTwoPanel";

export type OnboardingFlowScreenProps = {
  guidance: ReturnType<typeof buildCycleGuidanceState>;
  isDarkTheme: boolean;
  isSaving: boolean;
  locale: string;
  onToggleTheme: () => void | Promise<void>;
  onAutoPeriodFillChange: (value: boolean) => void;
  onBack: () => void;
  onCycleLengthChange: (value: number) => void;
  onDateSelected: (value: string) => void;
  onDismissStepOneError?: () => void | Promise<void>;
  onDismissStepOneNotice?: () => void | Promise<void>;
  onDismissStepTwoError?: () => void | Promise<void>;
  onFinish: () => void | Promise<void>;
  onPredictionModeSelect: (value: PredictionMode) => void;
  onNext: () => void | Promise<void>;
  onOpenPrivacyNotice: () => void | Promise<void>;
  onPeriodLengthChange: (value: number) => void;
  onSkipStepOne: () => void | Promise<void>;
  onSkipUsageGoal: () => void | Promise<void>;
  onUsageGoalSelect: (value: UsageGoal) => void;
  state: LoadedOnboardingState;
  stepOneNotice: {
    dismissLabel: string;
    message: string;
  } | null;
  stepOneDateError?: string;
  stepOneError: string;
  stepTwoError: string;
  themeToggleLabel: string;
  viewData: OnboardingViewData;
};

export function OnboardingFlowScreen({
  guidance,
  isDarkTheme,
  isSaving,
  locale,
  onToggleTheme,
  onAutoPeriodFillChange,
  onBack,
  onCycleLengthChange,
  onDateSelected,
  onDismissStepOneError,
  onDismissStepOneNotice,
  onDismissStepTwoError,
  onFinish,
  onPredictionModeSelect,
  onNext,
  onOpenPrivacyNotice,
  onPeriodLengthChange,
  onSkipStepOne,
  onSkipUsageGoal,
  onUsageGoalSelect,
  state,
  stepOneNotice,
  stepOneDateError = "",
  stepOneError,
  stepTwoError,
  themeToggleLabel,
  viewData,
}: OnboardingFlowScreenProps) {
  const styles = useThemedStyles(createOnboardingFlowStyles);
  const { width } = useWindowDimensions();
  const onboardingCopy = getOnboardingCopy(locale);
  const selectedDate = parseLocalDate(state.selectedDate);
  const compactLayout = width < 430;
  const weekStart = defaultWeekStartForLanguage(locale as InterfaceLanguage);
  const displayedDate = useMemo(() => {
    if (selectedDate === null) {
      return viewData.stepOne.datePlaceholder;
    }

    return formatOnboardingLongDate(selectedDate, locale);
  }, [locale, selectedDate, viewData.stepOne.datePlaceholder]);

  return (
    <OnboardingShell
      compact={compactLayout}
      footer={
        state.step === 1 ? (
          <Pressable
            accessibilityRole="link"
            onPress={onOpenPrivacyNotice}
            style={styles.footerLinkHit}
            testID="onboarding-privacy-notice-link"
          >
            <Text style={styles.footerLink}>{viewData.stepOne.privacyNoticeLink}</Text>
          </Pressable>
        ) : undefined
      }
      isDarkTheme={isDarkTheme}
      onToggleTheme={onToggleTheme}
      progressLabel={
        state.step === 1
          ? onboardingCopy.progress.step1
          : onboardingCopy.progress.step2
      }
      step={state.step === 1 ? 1 : 2}
      styles={styles}
      subtitle={state.step === 1 ? viewData.stepOne.subtitle : undefined}
      themeToggleLabel={themeToggleLabel}
      title={state.step === 1 ? viewData.stepOne.title : viewData.stepTwo.title}
    >
      {state.step === 1 ? (
        <OnboardingStepOnePanel
          compact={compactLayout}
          displayedDate={displayedDate}
          isSaving={isSaving}
          locale={locale}
          onDayOptionPress={onDateSelected}
          onDismissStepOneError={onDismissStepOneError}
          onDismissStepOneNotice={onDismissStepOneNotice}
          onNext={onNext}
          onSkip={onSkipStepOne}
          selectedDateValue={state.selectedDate}
          stepOneDateError={stepOneDateError}
          stepOneError={stepOneError}
          stepOneNotice={stepOneNotice}
          styles={styles}
          viewData={viewData}
          weekStart={weekStart}
        />
      ) : (
        <OnboardingStepTwoPanel
          compact={compactLayout}
          guidance={guidance}
          isSaving={isSaving}
          onAutoPeriodFillChange={onAutoPeriodFillChange}
          onBack={onBack}
          onCycleLengthChange={onCycleLengthChange}
          onDismissStepTwoError={onDismissStepTwoError}
          onFinish={onFinish}
          onPeriodLengthChange={onPeriodLengthChange}
          onPredictionModeSelect={onPredictionModeSelect}
          onSkipUsageGoal={onSkipUsageGoal}
          onUsageGoalSelect={onUsageGoalSelect}
          stepTwoError={stepTwoError}
          stepTwoValues={state.stepTwoValues}
          styles={styles}
          viewData={viewData}
        />
      )}
    </OnboardingShell>
  );
}
