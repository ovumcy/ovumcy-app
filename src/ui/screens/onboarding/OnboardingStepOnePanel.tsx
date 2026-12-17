import { Feather } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { WeekStartDay } from "../../../models/profile";
import {
  buildOnboardingMonthView,
  monthKeyOf,
  shiftMonthKey,
  type OnboardingMonthCell,
} from "../../../services/onboarding-month-view";
import { parseLocalDate } from "../../../services/onboarding-policy";
import type { OnboardingViewData } from "../../../services/onboarding-view-service";
import { StatusBanner } from "../../components/StatusBanner";
import { fontScale } from "../../theme/tokens";
import {
  OnboardingLinkButton,
  OnboardingPrimaryButton,
} from "./OnboardingButtons";
import { formatOnboardingLongDate } from "./onboarding-flow-format";
import type { OnboardingFlowStyles } from "./onboarding-flow-styles";

type OnboardingStepOnePanelProps = {
  compact: boolean;
  displayedDate: string;
  isSaving: boolean;
  locale: string;
  onDayOptionPress: (value: string) => void;
  onDismissStepOneError: (() => void | Promise<void>) | undefined;
  onDismissStepOneNotice: (() => void | Promise<void>) | undefined;
  onNext: () => void | Promise<void>;
  onSkip: () => void | Promise<void>;
  selectedDateValue: string;
  stepOneError: string;
  stepOneNotice: {
    dismissLabel: string;
    message: string;
  } | null;
  styles: OnboardingFlowStyles;
  viewData: OnboardingViewData;
  weekStart: WeekStartDay;
};

export function OnboardingStepOnePanel({
  compact,
  displayedDate,
  isSaving,
  locale,
  onDayOptionPress,
  onDismissStepOneError,
  onDismissStepOneNotice,
  onNext,
  onSkip,
  selectedDateValue,
  stepOneError,
  stepOneNotice,
  styles,
  viewData,
  weekStart,
}: OnboardingStepOnePanelProps) {
  const { maxDate, minDate } = viewData.stepOne;
  const [visibleMonth, setVisibleMonth] = useState(() =>
    monthKeyOf(selectedDateValue || maxDate),
  );
  // The stored date can arrive after mount (resume): show its month then.
  const [syncedDate, setSyncedDate] = useState(selectedDateValue);
  if (syncedDate !== selectedDateValue) {
    setSyncedDate(selectedDateValue);
    if (selectedDateValue) {
      setVisibleMonth(monthKeyOf(selectedDateValue));
    }
  }
  const monthView = useMemo(
    () => buildOnboardingMonthView(visibleMonth, minDate, maxDate, weekStart, locale),
    [locale, maxDate, minDate, visibleMonth, weekStart],
  );
  const shortcuts = viewData.stepOne.dayOptions.slice(0, 2);
  const shortcutLabels = [viewData.stepOne.todayLabel, viewData.stepOne.yesterdayLabel];

  const selectDate = (value: string) => {
    setVisibleMonth(monthKeyOf(value));
    onDayOptionPress(value);
  };

  return (
    <View style={styles.stepBody}>
      <Text style={[styles.infoText, compact ? styles.infoTextCompact : null]}>
        {viewData.stepOne.privacyNotice}
      </Text>

      {stepOneNotice ? (
        <StatusBanner
          dismissLabel={stepOneNotice.dismissLabel}
          message={stepOneNotice.message}
          onDismiss={onDismissStepOneNotice}
          testID="onboarding-step-one-note"
          tone="info"
        />
      ) : null}

      <View style={styles.shortcutRow}>
        {shortcuts.map((option, index) => {
          const isSelected = selectedDateValue === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => selectDate(option.value)}
              style={({ pressed }) => [
                styles.shortcutButton,
                isSelected ? styles.shortcutButtonActive : null,
                pressed ? styles.pressed : null,
              ]}
              testID={`onboarding-shortcut-${index === 0 ? "today" : "yesterday"}`}
            >
              <Text style={styles.shortcutLabel}>{shortcutLabels[index]}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.monthNavRow}>
        <MonthNavButton
          disabled={!monthView.canGoPrevious}
          icon="chevron-left"
          label={viewData.stepOne.previousMonthLabel}
          onPress={() => setVisibleMonth((current) => shiftMonthKey(current, -1))}
          styles={styles}
          testID="onboarding-month-previous"
        />
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole="header"
          style={styles.monthTitle}
          testID="onboarding-month-title"
        >
          {monthView.title}
        </Text>
        <MonthNavButton
          disabled={!monthView.canGoNext}
          icon="chevron-right"
          label={viewData.stepOne.nextMonthLabel}
          onPress={() => setVisibleMonth((current) => shiftMonthKey(current, 1))}
          styles={styles}
          testID="onboarding-month-next"
        />
      </View>

      <View>
        <View importantForAccessibility="no-hide-descendants" style={styles.weekRow}>
          {monthView.weekdays.map((weekday) => (
            <Text
              key={weekday}
              accessibilityElementsHidden
              maxFontSizeMultiplier={fontScale.dense}
              style={styles.weekdayLabel}
            >
              {weekday}
            </Text>
          ))}
        </View>
        {monthView.weeks.map((week, weekIndex) => (
          <View key={`week-${weekIndex}`} style={styles.weekRow}>
            {week.map((cell, dayIndex) => (
              <DayCell
                key={cell ? cell.value : `empty-${weekIndex}-${dayIndex}`}
                cell={cell}
                isSelected={cell !== null && cell.value === selectedDateValue}
                locale={locale}
                onPress={selectDate}
                styles={styles}
              />
            ))}
          </View>
        ))}
      </View>

      {selectedDateValue ? (
        <View accessibilityLiveRegion="polite" style={styles.selectedRow}>
          <Text style={styles.selectedRowLabel}>{viewData.stepOne.selectedDateLabel}</Text>
          <Text style={styles.selectedRowValue} testID="onboarding-selected-date">
            {displayedDate}
          </Text>
        </View>
      ) : null}

      {stepOneError ? (
        <StatusBanner
          dismissLabel={viewData.errors.dismissError}
          message={stepOneError}
          onDismiss={onDismissStepOneError}
          testID="onboarding-step-one-error"
          tone="error"
        />
      ) : null}

      <OnboardingPrimaryButton
        compact={compact}
        disabled={isSaving}
        iconAfter="arrow-right"
        label={viewData.stepOne.nextLabel}
        onPress={onNext}
        styles={styles}
        testID="onboarding-next-button"
      />

      <OnboardingLinkButton
        disabled={isSaving}
        label={viewData.stepOne.skipLabel}
        onPress={onSkip}
        styles={styles}
        testID="onboarding-skip-date-button"
      />
      <Text style={[styles.infoText, compact ? styles.infoTextCompact : null]}>
        {viewData.stepOne.skipHint}
      </Text>
    </View>
  );
}

type MonthNavButtonProps = {
  disabled: boolean;
  icon: "chevron-left" | "chevron-right";
  label: string;
  onPress: () => void;
  styles: OnboardingFlowStyles;
  testID: string;
};

function MonthNavButton({ disabled, icon, label, onPress, styles, testID }: MonthNavButtonProps) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.monthNavButton,
        disabled ? styles.monthNavButtonDisabled : null,
        pressed ? styles.pressed : null,
      ]}
      testID={testID}
    >
      <Feather name={icon} size={20} style={styles.monthNavIcon} />
    </Pressable>
  );
}

type DayCellProps = {
  cell: OnboardingMonthCell | null;
  isSelected: boolean;
  locale: string;
  onPress: (value: string) => void;
  styles: OnboardingFlowStyles;
};

function DayCell({ cell, isSelected, locale, onPress, styles }: DayCellProps) {
  if (!cell) {
    return <View style={styles.dayCell} />;
  }

  if (!cell.selectable) {
    return (
      <View style={styles.dayCell}>
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no"
          maxFontSizeMultiplier={fontScale.dense}
          style={[styles.dayCellLabel, styles.dayCellLabelMuted]}
        >
          {cell.day}
        </Text>
      </View>
    );
  }

  const date = parseLocalDate(cell.value);
  return (
    <Pressable
      accessibilityLabel={date ? formatOnboardingLongDate(date, locale) : cell.value}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      onPress={() => onPress(cell.value)}
      style={({ pressed }) => [
        styles.dayCell,
        styles.dayCellButton,
        cell.isToday ? styles.dayCellToday : null,
        isSelected ? styles.dayCellSelected : null,
        pressed ? styles.pressed : null,
      ]}
      testID={`onboarding-day-option-${cell.value}`}
    >
      <Text
        maxFontSizeMultiplier={fontScale.dense}
        style={[styles.dayCellLabel, isSelected ? styles.dayCellLabelSelected : null]}
      >
        {cell.day}
      </Text>
    </Pressable>
  );
}
