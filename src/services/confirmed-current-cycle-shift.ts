import type { DayLogRecord } from "../models/day-log";
import type { LocalDateISO, ProfileRecord } from "../models/profile";
import type { buildCurrentCycleProjection } from "./cycle-history-service";
import {
  detectSustainedThermalShift,
  ovulationDateForShift,
  type BBTShiftRule,
} from "./observed-ovulation-service";
import { addDays, formatLocalDate } from "./profile-settings-policy";

// ovumcy-web ConfirmedTemperatureShift: the running cycle's confirmed thermal
// shift, read off recorded temperatures after the fact. It carries no fertility
// claim.
export type ConfirmedCurrentCycleShift = {
  ovulationDate: LocalDateISO;
  firstHighDate: LocalDateISO;
  rule: BBTShiftRule;
  readingsAboveCoverline: number;
};

export type ConfirmedCurrentCycleShiftInput = {
  profile: Pick<ProfileRecord, "trackBBT" | "unpredictableCycle">;
  projection: Pick<
    ReturnType<typeof buildCurrentCycleProjection>,
    "cycleAnchorDate" | "isPregnancyPaused"
  >;
  completedCycleCount: number;
  records: readonly DayLogRecord[];
  today: Date;
  // Either medical-safety suppression signal (active pregnancy record or the
  // day-log pause).
  suppressPredictions: boolean;
};

// ovumcy-web ConfirmedCurrentCycleShift: the one gate behind every surface that
// names the confirmed ovulation day or describes the shift (calendar, dashboard
// banner), so one cannot show it where the other withholds it. Unpredictable
// mode, pregnancy suppression and the first-cycle floor withhold it
// (ConfirmedOvulationWithheld); the overdue gate, the stale band and the
// completed-cycle floor do not — a day read off the owner's own temperatures is
// not a projection.
export function resolveConfirmedCurrentCycleShift({
  profile,
  projection,
  completedCycleCount,
  records,
  today,
  suppressPredictions,
}: ConfirmedCurrentCycleShiftInput): ConfirmedCurrentCycleShift | null {
  const anchorDate = projection.cycleAnchorDate;
  if (
    !profile.trackBBT ||
    !anchorDate ||
    profile.unpredictableCycle ||
    projection.isPregnancyPaused ||
    suppressPredictions ||
    completedCycleCount < 1
  ) {
    return null;
  }
  const todayValue = formatLocalDate(today);
  if (anchorDate > todayValue) {
    return null;
  }
  const shift = detectSustainedThermalShift(
    records.filter((record) => record.date <= todayValue),
    anchorDate,
    formatLocalDate(addDays(today, 1)),
  );
  if (!shift) {
    return null;
  }
  return {
    ovulationDate: ovulationDateForShift(shift),
    firstHighDate: shift.shiftStartDate,
    rule: shift.rule,
    readingsAboveCoverline: shift.readingsAboveCoverline,
  };
}
