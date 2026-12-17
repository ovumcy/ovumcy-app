import { Text, View } from "react-native";

import type {
  OnboardingStepTwoValues,
  UsageGoal,
} from "../../../models/onboarding";
import type { PredictionMode } from "../../../models/profile";
import { type OnboardingViewData } from "../../../services/onboarding-view-service";
import { type buildCycleGuidanceState } from "../../../services/onboarding-policy";
import { BinaryToggleCard } from "../../components/BinaryToggleCard";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { LabeledSliderField } from "../../components/LabeledSliderField";
import { StatusBanner } from "../../components/StatusBanner";
import {
  OnboardingLinkButton,
  OnboardingPrimaryButton,
  OnboardingSecondaryButton,
} from "./OnboardingButtons";
import type { OnboardingFlowStyles } from "./onboarding-flow-styles";

type OnboardingStepTwoPanelProps = {
  compact: boolean;
  guidance: ReturnType<typeof buildCycleGuidanceState>;
  isSaving: boolean;
  onAutoPeriodFillChange: (value: boolean) => void;
  onBack: () => void | Promise<void>;
  onCycleLengthChange: (value: number) => void;
  onDismissStepTwoError: (() => void | Promise<void>) | undefined;
  onFinish: () => void | Promise<void>;
  onPredictionModeSelect: (value: PredictionMode) => void;
  onPeriodLengthChange: (value: number) => void;
  onSkipUsageGoal: () => void | Promise<void>;
  onUsageGoalSelect: (value: UsageGoal) => void;
  stepTwoError: string;
  stepTwoValues: OnboardingStepTwoValues;
  styles: OnboardingFlowStyles;
  viewData: OnboardingViewData;
};

export function OnboardingStepTwoPanel({
  compact,
  guidance,
  isSaving,
  onAutoPeriodFillChange,
  onBack,
  onCycleLengthChange,
  onDismissStepTwoError,
  onFinish,
  onPredictionModeSelect,
  onPeriodLengthChange,
  onSkipUsageGoal,
  onUsageGoalSelect,
  stepTwoError,
  stepTwoValues,
  styles,
  viewData,
}: OnboardingStepTwoPanelProps) {
  const effectiveStepTwoError = guidance.invalid
    ? viewData.stepTwo.messages.errorIncompatible
    : stepTwoError;
  const stepper = {
    decreaseLabel: viewData.stepTwo.decreaseLabel,
    increaseLabel: viewData.stepTwo.increaseLabel,
  };
  const guidanceMessages = [
    guidance.adjusted ? viewData.stepTwo.messages.infoAdjusted : null,
    guidance.periodLong ? viewData.stepTwo.messages.infoPeriodLong : null,
    guidance.cycleLong ? viewData.stepTwo.messages.infoCycleLong : null,
    guidance.cycleShort ? viewData.stepTwo.messages.infoCycleShort : null,
  ].filter((message): message is string => message !== null);

  return (
    <View style={styles.stepBody}>
      <LabeledSliderField
        compact={compact}
        hint={viewData.stepTwo.cycleLengthHint}
        label={viewData.stepTwo.cycleLengthLabel}
        maximumValue={90}
        minimumValue={15}
        onValueChange={onCycleLengthChange}
        stepper={stepper}
        testID="onboarding-cycle-length-slider"
        value={stepTwoValues.cycleLength}
        valueSuffix={` ${viewData.stepTwo.daysShort}`}
      />

      <LabeledSliderField
        compact={compact}
        hint={viewData.stepTwo.periodLengthHint}
        label={viewData.stepTwo.periodLengthLabel}
        maximumValue={14}
        minimumValue={1}
        onValueChange={onPeriodLengthChange}
        stepper={stepper}
        testID="onboarding-period-length-slider"
        value={stepTwoValues.periodLength}
        valueSuffix={` ${viewData.stepTwo.daysShort}`}
      />

      {guidanceMessages.length > 0 ? (
        <View style={[styles.messageStack, compact ? styles.messageStackCompact : null]}>
          {guidanceMessages.map((message) => (
            <Text key={message} style={[styles.infoText, compact ? styles.infoTextCompact : null]}>
              {message}
            </Text>
          ))}
        </View>
      ) : null}

      {effectiveStepTwoError ? (
        <StatusBanner
          dismissLabel={viewData.errors.dismissError}
          message={effectiveStepTwoError}
          onDismiss={onDismissStepTwoError}
          testID="onboarding-step-two-error"
          tone="error"
        />
      ) : null}

      <View style={styles.switchSection}>
        <BinaryToggleCard
          compact={compact}
          description={viewData.stepTwo.autoPeriodFillHint}
          label={viewData.stepTwo.autoPeriodFillLabel}
          onValueChange={onAutoPeriodFillChange}
          testID="onboarding-toggle-auto-period-fill"
          value={stepTwoValues.autoPeriodFill}
          variant="row"
        />
      </View>

      <View style={[styles.formGroup, compact ? styles.formGroupCompact : null]}>
        <Text style={styles.sectionTitle}>{viewData.stepTwo.predictionModeLabel}</Text>
        <ChoiceGroup
          appearance="radio"
          groupLabel={viewData.stepTwo.predictionModeLabel}
          onSelect={(value) => onPredictionModeSelect(value as PredictionMode)}
          options={viewData.stepTwo.predictionModeOptions}
          selectedValue={stepTwoValues.predictionMode}
          testIDPrefix="onboarding-prediction-mode"
        />
        <Text style={[styles.infoText, compact ? styles.infoTextCompact : null]}>
          {viewData.stepTwo.predictionModeHint}
        </Text>
      </View>

      <View style={[styles.formGroup, compact ? styles.formGroupCompact : null]}>
        <Text style={styles.sectionTitle}>{viewData.stepTwo.usageGoalLabel}</Text>
        <ChoiceGroup
          appearance="radio"
          groupLabel={viewData.stepTwo.usageGoalLabel}
          onSelect={onUsageGoalSelect}
          options={viewData.stepTwo.usageGoalOptions}
          selectedValue={stepTwoValues.usageGoal}
          testIDPrefix="onboarding-usage-goal"
        />
        <OnboardingLinkButton
          disabled={isSaving || guidance.invalid}
          label={viewData.stepTwo.usageGoalSkipLabel}
          onPress={onSkipUsageGoal}
          styles={styles}
          testID="onboarding-usage-goal-skip"
        />
      </View>

      <View style={styles.footerStack}>
        <Text style={[styles.infoText, compact ? styles.infoTextCompact : null]}>
          {viewData.stepTwo.changeLater}
        </Text>
        <View style={[styles.buttonRow, compact ? styles.buttonRowCompact : null]}>
          <OnboardingSecondaryButton
            compact={compact}
            grow
            label={viewData.stepTwo.backLabel}
            onPress={onBack}
            styles={styles}
            testID="onboarding-back-button"
          />
          <OnboardingPrimaryButton
            compact={compact}
            disabled={isSaving || guidance.invalid}
            grow
            label={viewData.stepTwo.finishLabel}
            onPress={onFinish}
            styles={styles}
            testID="onboarding-finish-button"
          />
        </View>
      </View>
    </View>
  );
}
