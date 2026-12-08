import type { DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import { collectCycleStartDates } from "./cycle-history-service";

// Postpartum "awaiting first cycle": an active postpartum record (birthDate is
// its startedAt) and no cycle start strictly after the birth. The projection
// may then still be anchored before the pregnancy, and an LMP-dated pregnancy
// never set a day-log pause, so every prediction surface ORs this into its
// suppression exactly as it ORs the pause. Cycle starts come only from
// collectCycleStartDates; no surface re-derives them.
export function isAwaitingFirstCycleAfterBirth(
  profile: ProfileRecord,
  records: readonly DayLogRecord[],
  today: string,
  birthDate: string | null | undefined,
): boolean {
  if (birthDate === null || birthDate === undefined) {
    return false;
  }
  return !collectCycleStartDates(profile, [...records], today).some(
    (startDate) => startDate > birthDate,
  );
}
