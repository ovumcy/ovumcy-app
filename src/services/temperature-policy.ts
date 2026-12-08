import type { TemperatureUnit } from "../models/profile";

export type { TemperatureUnit };

// BBT is stored canonically in Celsius. These helpers convert to/from the unit
// the user selected for display, so switching units only changes how the same
// stored value is presented and validation can stay strict on the canonical
// Celsius value.

export function celsiusToUnit(celsius: number, unit: TemperatureUnit): number {
  return unit === "f" ? (celsius * 9) / 5 + 32 : celsius;
}

export function unitToCelsius(value: number, unit: TemperatureUnit): number {
  return unit === "f" ? ((value - 32) * 5) / 9 : value;
}

// A temperature difference (e.g. a thermal shift) scales without the 32° offset.
export function celsiusDeltaToUnit(delta: number, unit: TemperatureUnit): number {
  return unit === "f" ? (delta * 9) / 5 : delta;
}

export function roundTemperature(value: number): number {
  return Math.round(value * 100) / 100;
}

// Display-only: the locale's decimal separator for a temperature already in
// the user's unit. Stored values, the day editor input and exports stay on `.`.
export function formatLocaleTemperature(
  value: number,
  locale: string,
  decimals = 2,
  trimTrailingZeros = false,
): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: trimTrailingZeros ? 0 : decimals,
    maximumFractionDigits: decimals,
    useGrouping: false,
  }).format(value);
}

export function formatTemperatureValue(
  celsius: number,
  unit: TemperatureUnit,
): string {
  if (!Number.isFinite(celsius) || celsius <= 0) {
    return "";
  }
  return celsiusToUnit(celsius, unit).toFixed(2);
}
