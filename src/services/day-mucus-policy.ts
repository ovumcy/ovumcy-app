import {
  DAY_CERVICAL_MUCUS_VALUES,
  DAY_MUCUS_APPEARANCE_VALUES,
  DAY_MUCUS_SENSATION_VALUES,
  type DayCervicalMucus,
  type DayLogRecord,
  type DayMucusAppearance,
  type DayMucusSensation,
} from "../models/day-log";

// Cervical mucus is recorded as a pair (ovumcy-web WEB-586, services/day_mucus.go):
// the sensation and the appearance. cervicalMucus is derived from the pair on
// every sanitize, so the stats, ovulation and export readers of the one field
// keep working and a wet-only day still reads as peak ("eggwhite").

export type DayMucusPair = readonly [DayMucusSensation, DayMucusAppearance];

type DayMucusFields = Pick<
  DayLogRecord,
  "cervicalMucus" | "mucusSensation" | "mucusAppearance"
>;

function normalizeEnum<T extends string>(values: readonly T[], value: unknown): T | null {
  if (typeof value !== "string") {
    return null;
  }
  const candidate = value.trim().toLowerCase();
  return values.includes(candidate as T) ? (candidate as T) : null;
}

export function normalizeDayMucusSensation(value: unknown): DayMucusSensation {
  return normalizeEnum(DAY_MUCUS_SENSATION_VALUES, value) ?? "none";
}

export function normalizeDayMucusAppearance(value: unknown): DayMucusAppearance {
  return normalizeEnum(DAY_MUCUS_APPEARANCE_VALUES, value) ?? "none";
}

// dry and moist are sensations, creamy and eggwhite appearances, none is
// nothing felt and nothing seen.
export function legacyDayMucusPair(cervicalMucus: unknown): DayMucusPair {
  switch (normalizeEnum(DAY_CERVICAL_MUCUS_VALUES, cervicalMucus)) {
    case "dry":
      return ["dry", "none"];
    case "moist":
      return ["moist", "none"];
    case "creamy":
      return ["none", "creamy"];
    case "eggwhite":
      return ["none", "stretchy"];
    default:
      return ["none", "none"];
  }
}

// The more fertile of the two observations (Sensiplan S+).
export function isPeakDayMucus(
  sensation: DayMucusSensation,
  appearance: DayMucusAppearance,
): boolean {
  return sensation === "wet" || appearance === "stretchy";
}

// The pair's most fertile quality; inverts legacyDayMucusPair for every
// legacy value.
export function deriveDayCervicalMucus(
  sensation: DayMucusSensation,
  appearance: DayMucusAppearance,
): DayCervicalMucus {
  if (isPeakDayMucus(sensation, appearance)) {
    return "eggwhite";
  }
  if (appearance === "creamy") {
    return "creamy";
  }
  if (sensation === "moist") {
    return "moist";
  }
  return sensation === "dry" ? "dry" : "none";
}

// A pair reading none for both while cervicalMucus names an observation is a
// record carrying only the legacy field, so the pair is mapped from it.
export function resolveDayMucusPair(record: DayMucusFields): DayMucusPair {
  const sensation = normalizeDayMucusSensation(record.mucusSensation);
  const appearance = normalizeDayMucusAppearance(record.mucusAppearance);
  if (sensation === "none" && appearance === "none") {
    return legacyDayMucusPair(record.cervicalMucus);
  }
  return [sensation, appearance];
}

export function dayHasPeakMucus(record: DayMucusFields): boolean {
  return isPeakDayMucus(...resolveDayMucusPair(record));
}

// Canonical stored form: cervicalMucus derived from the pair, and the pair kept
// only when it says more than cervicalMucus maps back to.
export function sanitizeDayMucusFields(record: DayMucusFields): DayMucusFields {
  const [sensation, appearance] = resolveDayMucusPair(record);
  const cervicalMucus = deriveDayCervicalMucus(sensation, appearance);
  const [legacySensation, legacyAppearance] = legacyDayMucusPair(cervicalMucus);
  if (sensation === legacySensation && appearance === legacyAppearance) {
    return { cervicalMucus };
  }
  return { cervicalMucus, mucusSensation: sensation, mucusAppearance: appearance };
}

// An editor patch naming one half keeps the other half the day already had,
// and re-derives cervicalMucus so a pair cleared to none is not read back
// through the stale legacy value.
export function applyDayMucusPatch(
  current: DayMucusFields,
  updates: Partial<DayLogRecord>,
): Partial<DayLogRecord> {
  if (updates.mucusSensation === undefined && updates.mucusAppearance === undefined) {
    return updates;
  }
  const [currentSensation, currentAppearance] = resolveDayMucusPair(current);
  const sensation =
    updates.mucusSensation === undefined
      ? currentSensation
      : normalizeDayMucusSensation(updates.mucusSensation);
  const appearance =
    updates.mucusAppearance === undefined
      ? currentAppearance
      : normalizeDayMucusAppearance(updates.mucusAppearance);
  return {
    ...updates,
    mucusSensation: sensation,
    mucusAppearance: appearance,
    cervicalMucus: deriveDayCervicalMucus(sensation, appearance),
  };
}

// The explicit pair for the owner's own export file.
export function withExplicitDayMucusPair(record: DayLogRecord): DayLogRecord {
  const [mucusSensation, mucusAppearance] = resolveDayMucusPair(record);
  return { ...record, mucusSensation, mucusAppearance };
}
