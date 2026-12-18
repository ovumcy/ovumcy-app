// The selected-date readout is a short value beside its label, so the year's
// trailing literal ("г." in Russian) is dropped (web 57-onboarding
// formatSelectedReadoutDate).
export function formatOnboardingLongDate(value: Date, locale: string): string {
  const parts = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(value);
  const yearIndex = parts.findIndex((part) => part.type === "year");

  return parts
    .filter((part, index) => !(yearIndex >= 0 && index > yearIndex && part.type === "literal"))
    .map((part) => part.value)
    .join("")
    .trim();
}
