import type { LocalDateISO } from "../models/onboarding";
import type { WeekStartDay } from "../models/profile";
import { formatLocalDate, parseLocalDate } from "./profile-settings-policy";

// A month key is the ISO date of the month's first day ("2026-12-01").
export type OnboardingMonthKey = LocalDateISO;

export type OnboardingMonthCell = {
  value: LocalDateISO;
  day: number;
  // Full date for assistive technology ("March 10, 2026").
  label: string;
  selectable: boolean;
  isToday: boolean;
};

export type OnboardingMonthView = {
  monthKey: OnboardingMonthKey;
  title: string;
  weekdays: string[];
  weeks: (OnboardingMonthCell | null)[][];
  canGoPrevious: boolean;
  canGoNext: boolean;
};

export function monthKeyOf(value: LocalDateISO): OnboardingMonthKey {
  return `${value.slice(0, 7)}-01`;
}

export function shiftMonthKey(
  monthKey: OnboardingMonthKey,
  delta: number,
): OnboardingMonthKey {
  const parsed = parseLocalDate(monthKey);
  if (!parsed) {
    return monthKey;
  }
  return formatLocalDate(new Date(parsed.getFullYear(), parsed.getMonth() + delta, 1));
}

function capitalize(value: string, locale: string): string {
  return value.charAt(0).toLocaleUpperCase(locale) + value.slice(1);
}

// The step-one date picker: one month, days outside [minDate, maxDate] shown
// but not selectable, navigation limited to the months that hold the range.
export function buildOnboardingMonthView(
  monthKey: OnboardingMonthKey,
  minDate: LocalDateISO,
  maxDate: LocalDateISO,
  weekStart: WeekStartDay,
  locale: string,
): OnboardingMonthView {
  const first = parseLocalDate(monthKey) ?? parseLocalDate(monthKeyOf(maxDate));
  const safeLocale = locale || "en";
  if (!first) {
    return {
      monthKey,
      title: "",
      weekdays: [],
      weeks: [],
      canGoPrevious: false,
      canGoNext: false,
    };
  }

  const year = first.getFullYear();
  const month = first.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leading = (first.getDay() - weekStart + 7) % 7;

  const cells: (OnboardingMonthCell | null)[] = Array.from({ length: leading }, () => null);
  const longDateFormatter = new Intl.DateTimeFormat(safeLocale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month, day);
    const value = formatLocalDate(date);
    cells.push({
      value,
      day,
      label: longDateFormatter.format(date),
      selectable: value >= minDate && value <= maxDate,
      isToday: value === maxDate,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const weeks: (OnboardingMonthCell | null)[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }

  const weekdayFormatter = new Intl.DateTimeFormat(safeLocale, { weekday: "short" });
  // 2024-01-07 is a Sunday; offsetting from it yields every weekday name.
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    capitalize(
      weekdayFormatter.format(new Date(2024, 0, 7 + ((weekStart + index) % 7))),
      safeLocale,
    ),
  );

  const resolvedKey = formatLocalDate(first);
  return {
    monthKey: resolvedKey,
    // Month and year parts only: ru appends a "г." literal the picker omits.
    title: capitalize(
      new Intl.DateTimeFormat(safeLocale, { month: "long", year: "numeric" })
        .formatToParts(first)
        .filter((part) => part.type === "month" || part.type === "year")
        .map((part) => part.value)
        .join(" "),
      safeLocale,
    ),
    weekdays,
    weeks,
    canGoPrevious: resolvedKey > monthKeyOf(minDate),
    canGoNext: resolvedKey < monthKeyOf(maxDate),
  };
}
