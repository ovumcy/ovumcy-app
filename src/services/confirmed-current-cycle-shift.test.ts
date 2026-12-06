import { getDashboardCopy } from "../i18n/dashboard-copy";
import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import { createPostpartumRecord } from "../models/postpartum";
import { createPregnancyRecord } from "../models/pregnancy";
import { createDefaultProfileRecord, type ProfileRecord } from "../models/profile";
import { completedCycleHistory } from "./__fixtures__/completed-cycles";
import { buildCalendarViewData } from "./calendar-view-service";
import { resolveConfirmedCurrentCycleShift } from "./confirmed-current-cycle-shift";
import {
  buildCurrentCycleProjection,
  buildCycleHistorySummary,
} from "./cycle-history-service";
import { buildDashboardViewData } from "./dashboard-view-service";

const CYCLE_START = "2026-02-01";

function bbtProfile(overrides: Partial<ProfileRecord> = {}): ProfileRecord {
  return {
    ...createDefaultProfileRecord(),
    lastPeriodStart: CYCLE_START,
    cycleLength: 28,
    periodLength: 5,
    autoPeriodFill: false,
    trackBBT: true,
    temperatureUnit: "c",
    ...overrides,
  };
}

function bbt(date: string, value: number): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), bbt: value };
}

// Coverline 36.40 (Feb 8-13), first elevated day Feb 14, standard rule on
// Feb 14-16: the confirmed ovulation day is Feb 13.
function shiftRecords(completed = 3): DayLogRecord[] {
  return [
    ...completedCycleHistory({ currentStart: CYCLE_START, completed }),
    {
      ...createEmptyDayLogRecord(CYCLE_START),
      isPeriod: true,
      cycleStart: true,
      flow: "medium",
    },
    ...["08", "09", "10", "11", "12", "13"].map((day) => bbt(`2026-02-${day}`, 36.4)),
    ...["14", "15", "16"].map((day) => bbt(`2026-02-${day}`, 36.7)),
  ];
}

function resolveFor(
  profile: ProfileRecord,
  records: DayLogRecord[],
  now: Date,
  suppressPredictions = false,
) {
  const history = buildCycleHistorySummary(profile, records, now);
  return resolveConfirmedCurrentCycleShift({
    profile,
    projection: buildCurrentCycleProjection(profile, history, records, now),
    completedCycleCount: history.completedCycleCount,
    records,
    today: now,
    suppressPredictions,
  });
}

function bannerFor(
  profile: ProfileRecord,
  records: DayLogRecord[],
  now: Date,
  locale = "en",
  options: Parameters<typeof buildDashboardViewData>[5] = {},
) {
  return buildDashboardViewData(
    profile,
    records,
    buildCycleHistorySummary(profile, records, now),
    now,
    locale,
    options,
  ).temperatureShiftBanner;
}

function calendarConfirmedDays(profile: ProfileRecord, records: DayLogRecord[], now: Date) {
  return buildCalendarViewData(profile, records, now, new Date(2026, 1, 1), "2026-02-20")
    .days.filter((day) => day.hasOvulationMarker === true)
    .map((day) => day.date);
}

describe("confirmed current-cycle shift (web ConfirmedCurrentCycleShift)", () => {
  it("describes the confirmed rise and does not count a reading at the coverline", () => {
    const now = new Date(2026, 1, 16);
    expect(resolveFor(bbtProfile(), shiftRecords(), now)).toEqual({
      ovulationDate: "2026-02-13",
      firstHighDate: "2026-02-14",
      rule: "standard",
      readingsAboveCoverline: 3,
    });

    const withDip = [...shiftRecords(), bbt("2026-02-17", 36.4)];
    expect(
      resolveFor(bbtProfile(), withDip, new Date(2026, 1, 17))?.readingsAboveCoverline,
    ).toBe(3);
    const backAbove = [...withDip, bbt("2026-02-18", 36.5)];
    expect(
      resolveFor(bbtProfile(), backAbove, new Date(2026, 1, 18))?.readingsAboveCoverline,
    ).toBe(4);
  });

  it("reads no temperature logged after today and no cycle that starts after it", () => {
    expect(resolveFor(bbtProfile(), shiftRecords(), new Date(2026, 1, 15))).toBeNull();
    expect(
      resolveConfirmedCurrentCycleShift({
        profile: bbtProfile(),
        projection: { cycleAnchorDate: "2026-02-21", isPregnancyPaused: false },
        completedCycleCount: 3,
        records: shiftRecords(),
        today: new Date(2026, 1, 20),
        suppressPredictions: false,
      }),
    ).toBeNull();
  });

  it.each([
    ["confirmed", {}, 3, new Date(2026, 1, 20), true],
    ["unpredictable", { unpredictableCycle: true }, 3, new Date(2026, 1, 20), false],
    ["bbt tracking off", { trackBBT: false }, 3, new Date(2026, 1, 20), false],
    ["first-cycle floor", {}, 0, new Date(2026, 1, 20), false],
    ["below three completed cycles", {}, 1, new Date(2026, 1, 20), true],
    ["overdue", {}, 3, new Date(2026, 2, 12), true],
  ] as const)(
    "shows the banner exactly where the confirmed day is named: %s",
    (_name, overrides, completed, now, shown) => {
      const profile = bbtProfile(overrides);
      const records = shiftRecords(completed);

      const banner = bannerFor(profile, records, now);
      expect(banner !== undefined).toBe(shown);
      expect(resolveFor(profile, records, now) !== null).toBe(shown);
    },
  );

  it("names the same day on the calendar wherever the projection is withheld", () => {
    // Overdue and below the completed-cycle floor the calendar paints only the
    // confirmed day; the banner shows beside it. Unpredictable mode drops both.
    for (const [completed, now] of [
      [3, new Date(2026, 2, 12)],
      [1, new Date(2026, 1, 20)],
    ] as const) {
      expect(calendarConfirmedDays(bbtProfile(), shiftRecords(completed), now)).toEqual([
        "2026-02-13",
      ]);
      expect(bannerFor(bbtProfile(), shiftRecords(completed), now)).toBeDefined();
    }
    const unpredictable = bbtProfile({ unpredictableCycle: true });
    const overdue = new Date(2026, 2, 12);
    expect(calendarConfirmedDays(unpredictable, shiftRecords(), overdue)).toEqual([]);
    expect(bannerFor(unpredictable, shiftRecords(), overdue)).toBeUndefined();
  });

  it("is withheld under either pregnancy suppression signal and after a birth with no cycle since", () => {
    const now = new Date(2026, 1, 20);
    const paused = [
      ...shiftRecords(),
      { ...createEmptyDayLogRecord("2026-02-18"), pregnancyTest: "positive" as const },
    ];
    expect(bannerFor(bbtProfile(), paused, now)).toBeUndefined();
    expect(resolveFor(bbtProfile(), shiftRecords(), now, true)).toBeNull();
    expect(
      bannerFor(bbtProfile(), shiftRecords(), now, "en", {
        activePregnancy: createPregnancyRecord({
          edd: "2026-10-01",
          eddBasis: "lmp",
          lmpDate: "2025-12-25",
          startedAt: "2026-02-19",
        }),
      }),
    ).toBeUndefined();
    expect(
      bannerFor(bbtProfile(), shiftRecords(), now, "en", {
        activePostpartum: createPostpartumRecord({ startedAt: "2026-02-10" }),
      }),
    ).toBeUndefined();
  });

  it("renders the after-the-fact line and its qualifier in all six locales", () => {
    const now = new Date(2026, 1, 20);
    for (const locale of ["en", "de", "es", "fr", "it", "ru"]) {
      const copy = getDashboardCopy(locale);
      const banner = bannerFor(bbtProfile(), shiftRecords(), now, locale);
      expect(banner?.summary).toContain(copy.temperatureShiftReadingsAbove(3));
      expect(banner?.qualifier).toBe(copy.temperatureShiftQualifier);
    }
    expect(bannerFor(bbtProfile(), shiftRecords(), now)).toEqual({
      summary:
        "Temperature shift confirmed: the rise in your readings began on Feb 14. 3 readings above the coverline since then.",
      qualifier:
        "An after-the-fact estimate from your recorded temperatures, not a fertility status.",
    });
  });

  it("uses one/other plurals and the Russian one/few/many forms", () => {
    expect(getDashboardCopy("en").temperatureShiftReadingsAbove(1)).toBe(
      "1 reading above the coverline since then.",
    );
    const ru = getDashboardCopy("ru").temperatureShiftReadingsAbove;
    expect([1, 3, 5, 11, 21, 22].map((count) => ru(count))).toEqual([
      "С тех пор 1 измерение выше покровной линии.",
      "С тех пор 3 измерения выше покровной линии.",
      "С тех пор 5 измерений выше покровной линии.",
      "С тех пор 11 измерений выше покровной линии.",
      "С тех пор 21 измерение выше покровной линии.",
      "С тех пор 22 измерения выше покровной линии.",
    ]);
    expect(
      ["de", "es", "fr", "it"].map((locale) => {
        const readings = getDashboardCopy(locale).temperatureShiftReadingsAbove;
        return [readings(1), readings(2)];
      }),
    ).toEqual([
      ["Seitdem 1 Messung über der Hilfslinie.", "Seitdem 2 Messungen über der Hilfslinie."],
      [
        "Desde entonces, 1 medición por encima de la línea de cobertura.",
        "Desde entonces, 2 mediciones por encima de la línea de cobertura.",
      ],
      [
        "Depuis, 1 relevé au-dessus de la ligne de couverture.",
        "Depuis, 2 relevés au-dessus de la ligne de couverture.",
      ],
      [
        "Da allora, 1 misurazione sopra la linea di copertura.",
        "Da allora, 2 misurazioni sopra la linea di copertura.",
      ],
    ]);
  });
});
