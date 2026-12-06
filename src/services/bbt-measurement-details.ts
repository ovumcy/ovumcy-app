import { DAY_BBT_SITE_VALUES, type DayBBTSite, type DayLogRecord } from "../models/day-log";

// How a BBT reading was taken (ovumcy-web WEB-578 unit 9, day_bbt_details.go
// and stats_bbt_measurement_details.go): a local time, a site and a
// new-thermometer marker. Owner-only and display only: no estimate reads them,
// and the far-from-usual note never changes detection or excludes a reading.

const MINUTES_PER_DAY = 24 * 60;
// A usual time needs this many OTHER timed readings in the charted cycle.
export const BBT_USUAL_TIME_MINIMUM_OTHERS = 3;
// Distance from the usual time, around the clock, at which a reading is noted.
export const BBT_FAR_FROM_USUAL_MINUTES = 60;

const STORED_TIME_PATTERN = /^(\d{2}):(\d{2})$/;
const TYPED_TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

function minutesFromMatch(match: RegExpExecArray | null): number | null {
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours <= 23 && minutes <= 59 ? hours * 60 + minutes : null;
}

// The stored spelling is web's wire spelling, "HH:MM" from 00:00 to 23:59;
// any other value is "not recorded" rather than guessed at.
export function parseStoredBBTTime(value: unknown): number | null {
  return typeof value === "string"
    ? minutesFromMatch(STORED_TIME_PATTERN.exec(value.trim()))
    : null;
}

// The editor also takes a one-digit hour ("6:45").
export function parseTypedBBTTime(value: string): number | null {
  return minutesFromMatch(TYPED_TIME_PATTERN.exec(value.trim()));
}

export function formatBBTTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function normalizeDayBBTSite(value: unknown): DayBBTSite {
  if (typeof value !== "string") {
    return "none";
  }
  const canonical = value.trim().toLowerCase();
  return DAY_BBT_SITE_VALUES.includes(canonical as DayBBTSite)
    ? (canonical as DayBBTSite)
    : "none";
}

// Kept only beside a reading, as the exclusion is (web
// TestNormalizeDayEntryInputKeepsTheDetailsOnlyBesideAReading): a day without
// a reading stores none of them, so clearing a reading clears its details.
export function sanitizeDayBBTDetails(
  record: Pick<DayLogRecord, "bbtTime" | "bbtSite" | "newThermometer">,
  bbt: number,
): Pick<DayLogRecord, "bbtTime" | "bbtSite" | "newThermometer"> {
  if (bbt <= 0) {
    return {};
  }
  const minutes = parseStoredBBTTime(record.bbtTime);
  const site = normalizeDayBBTSite(record.bbtSite);
  return {
    ...(minutes !== null ? { bbtTime: formatBBTTime(minutes) } : {}),
    ...(site !== "none" ? { bbtSite: site } : {}),
    ...(record.newThermometer === true ? { newThermometer: true } : {}),
  };
}

// 23:50 and 00:10 are twenty minutes apart.
export function circularMinuteDistance(a: number, b: number): number {
  let diff = Math.abs((a - b) % MINUTES_PER_DAY);
  if (diff > MINUTES_PER_DAY / 2) {
    diff = MINUTES_PER_DAY - diff;
  }
  return diff;
}

// Web circularMedianMinutes: the times are unwrapped around the one closest to
// all the others (so readings either side of midnight sit together) and the
// ordinary median of their offsets is taken; an even count averages the middle
// two, truncated toward zero as Go's integer division does.
export function circularMedianMinutes(minutes: readonly number[]): number {
  let anchor = minutes[0]!;
  let bestSpread = -1;
  for (const candidate of minutes) {
    let spread = 0;
    for (const other of minutes) {
      spread += circularMinuteDistance(candidate, other);
    }
    if (bestSpread < 0 || spread < bestSpread) {
      anchor = candidate;
      bestSpread = spread;
    }
  }

  const offsets = minutes
    .map((value) => {
      let offset = (value - anchor) % MINUTES_PER_DAY;
      if (offset < -MINUTES_PER_DAY / 2) {
        offset += MINUTES_PER_DAY;
      } else if (offset >= MINUTES_PER_DAY / 2) {
        offset -= MINUTES_PER_DAY;
      }
      return offset;
    })
    .sort((left, right) => left - right);
  const middle = Math.floor(offsets.length / 2);
  const median =
    offsets.length % 2 === 0
      ? Math.trunc((offsets[middle - 1]! + offsets[middle]!) / 2)
      : offsets[middle]!;
  return (((anchor + median) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

export type BBTMeasurementNote = {
  newThermometer: boolean;
  // Set when the reading is far from the usual time: both as "HH:MM".
  farFromUsual: { time: string; usual: string } | null;
};

// Web annotateCurrentCycleBBTDetails: one note per charted reading. A
// reading's usual time is the median of the times of the other charted
// readings, and it needs BBT_USUAL_TIME_MINIMUM_OTHERS of them. Every charted
// record holds a reading, and sanitize keeps details only beside one.
export function buildBBTMeasurementNotes(
  charted: readonly Pick<DayLogRecord, "bbtTime" | "newThermometer">[],
): BBTMeasurementNote[] {
  const times = charted.map((record) => parseStoredBBTTime(record.bbtTime));
  return charted.map((record, index) => {
    const minutes = times[index] ?? null;
    let farFromUsual: BBTMeasurementNote["farFromUsual"] = null;
    if (minutes !== null) {
      const others = times.filter(
        (value, otherIndex): value is number => otherIndex !== index && value !== null,
      );
      if (others.length >= BBT_USUAL_TIME_MINIMUM_OTHERS) {
        const usual = circularMedianMinutes(others);
        if (circularMinuteDistance(minutes, usual) >= BBT_FAR_FROM_USUAL_MINUTES) {
          farFromUsual = { time: formatBBTTime(minutes), usual: formatBBTTime(usual) };
        }
      }
    }
    return {
      newThermometer: record.newThermometer === true,
      farFromUsual,
    };
  });
}
