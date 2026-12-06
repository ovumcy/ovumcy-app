import {
  createEmptyDayLogRecord,
  type DayCycleFactorKey,
  type DayLogRecord,
} from "../models/day-log";
import { normalizeDayBBT } from "./day-log-policy";
import {
  bbtDetectionExclusion,
  bbtSeriesAssessable,
  completedCycleWithoutTemperatureShift,
  detectSustainedThermalShift,
  inferBBTOvulationDate,
  inferEggWhiteOvulationDate,
  inferObservedOvulationDate,
} from "./observed-ovulation-service";
import { unitToCelsius } from "./temperature-policy";

function buildBBTRecord(
  date: string,
  bbt: number,
  cycleFactorKeys: DayCycleFactorKey[] = [],
): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), bbt, cycleFactorKeys };
}

function buildEggWhiteRecord(date: string): DayLogRecord {
  return { ...createEmptyDayLogRecord(date), cervicalMucus: "eggwhite" };
}

// Canonical "3-over-6" series ported from ovumcy-web cycle_signals.go: six
// undisturbed coverline days (max 36.40) then a 3-day elevated streak
// 03-07..03-09 clearing the coverline and the +0.2 third-day margin. First
// elevated day 03-07; ovulation is the day before (03-06).
function buildGoldenShiftRecords(): DayLogRecord[] {
  return [
    buildBBTRecord("2026-03-01", 36.3),
    buildBBTRecord("2026-03-02", 36.35),
    buildBBTRecord("2026-03-03", 36.3),
    buildBBTRecord("2026-03-04", 36.4),
    buildBBTRecord("2026-03-05", 36.3),
    buildBBTRecord("2026-03-06", 36.35),
    buildBBTRecord("2026-03-07", 36.6),
    buildBBTRecord("2026-03-08", 36.65),
    buildBBTRecord("2026-03-09", 36.7),
  ];
}

describe("bbtDetectionExclusion (35.0–37.8 °C detection range)", () => {
  // Mirrors ovumcy-web TestBBTDetectionRangeBoundsAreInclusive.
  it.each([
    [34.99, "out_of_range"],
    [35.0, null],
    [37.8, null],
    [37.81, "out_of_range"],
    [normalizeDayBBT(unitToCelsius(100.04, "f")), null],
    [normalizeDayBBT(unitToCelsius(100.1, "f")), "out_of_range"],
  ])("classifies a stored %s °C reading as %s", (bbt, expected) => {
    expect(bbtDetectionExclusion(buildBBTRecord("2026-03-01", bbt))).toBe(
      expected,
    );
  });

  it("names the range before a factor tag, and the tag for an in-range reading", () => {
    expect(
      bbtDetectionExclusion(buildBBTRecord("2026-03-01", 38.4, ["illness"])),
    ).toBe("out_of_range");
    expect(
      bbtDetectionExclusion(buildBBTRecord("2026-03-01", 36.5, ["illness"])),
    ).toBe("disturbed");
    expect(bbtDetectionExclusion(createEmptyDayLogRecord("2026-03-01"))).toBeNull();
  });

  // Mirrors ovumcy-web TestBBTOwnerExclusionReasonOrder: range, then the
  // owner's exclusion, then a factor tag.
  it("names the owner's exclusion after the range and before a factor tag", () => {
    const excluded = (bbt: number, factors: DayCycleFactorKey[] = []) => ({
      ...buildBBTRecord("2026-03-01", bbt, factors),
      bbtExcluded: true,
    });
    expect(bbtDetectionExclusion(excluded(38.4, ["illness"]))).toBe("out_of_range");
    expect(bbtDetectionExclusion(excluded(36.5, ["alcohol"]))).toBe("manual");
    expect(bbtDetectionExclusion(excluded(36.5))).toBe("manual");
    expect(
      bbtDetectionExclusion({ ...createEmptyDayLogRecord("2026-03-01"), bbtExcluded: true }),
    ).toBeNull();
  });

  it("drops an excluded reading from the detection series only", () => {
    // Six low readings then three high: a shift on 03-07. Excluding the first
    // high reading leaves the streak two days short.
    const base = buildGoldenShiftRecords();
    expect(detectSustainedThermalShift(base, "2026-03-01")).not.toBeNull();
    const withExclusion = base.map((record) =>
      record.date === "2026-03-07" ? { ...record, bbtExcluded: true } : record,
    );
    expect(detectSustainedThermalShift(withExclusion, "2026-03-01")).toBeNull();
  });

  it("keeps a fever-range run from confirming a shift", () => {
    const records = [
      ...["01", "02", "03", "04", "05", "06"].map((day) =>
        buildBBTRecord(`2026-03-${day}`, 36.2),
      ),
      buildBBTRecord("2026-03-07", 37.9),
      buildBBTRecord("2026-03-08", 38.1),
      buildBBTRecord("2026-03-09", 38.3),
    ];
    expect(
      inferBBTOvulationDate(records, "2026-03-01", "2026-03-29"),
    ).toBeNull();
  });
});

describe("observed-ovulation-service", () => {
  describe("detectSustainedThermalShift (3-over-6)", () => {
    it("returns the first elevated day, the MAX coverline, rise over it, and sample count", () => {
      const shift = detectSustainedThermalShift(
        buildGoldenShiftRecords(),
        "2026-03-01",
        "2026-03-29",
      );
      expect(shift?.shiftStartDate).toBe("2026-03-07");
      expect(shift?.coverline).toBeCloseTo(36.4, 5);
      // rise = mean(36.6, 36.65, 36.7) - coverline 36.4 = 36.65 - 36.4 = 0.25.
      expect(shift?.rise).toBeCloseTo(0.25, 5);
      expect(shift?.sampleCount).toBe(9);
    });

    it("uses the MAX of the 6 preceding temps as the coverline, so an early spike suppresses the shift", () => {
      // 03-03 carries a follicular-noise spike (36.70). The sliding coverline is
      // the MAX (not the mean) of the six preceding readings, so the later
      // elevated run never clears it. A mean-of-5 baseline would have fired here.
      const records = [
        buildBBTRecord("2026-03-01", 36.3),
        buildBBTRecord("2026-03-02", 36.3),
        buildBBTRecord("2026-03-03", 36.7),
        buildBBTRecord("2026-03-04", 36.3),
        buildBBTRecord("2026-03-05", 36.3),
        buildBBTRecord("2026-03-06", 36.3),
        buildBBTRecord("2026-03-07", 36.55),
        buildBBTRecord("2026-03-08", 36.6),
        buildBBTRecord("2026-03-09", 36.65),
      ];
      expect(
        detectSustainedThermalShift(records, "2026-03-01", "2026-03-29"),
      ).toBeNull();
    });

    it("requires the third elevated day to clear the coverline by the 0.2 celsius margin", () => {
      const records = [
        buildBBTRecord("2026-03-01", 36.3),
        buildBBTRecord("2026-03-02", 36.3),
        buildBBTRecord("2026-03-03", 36.3),
        buildBBTRecord("2026-03-04", 36.3),
        buildBBTRecord("2026-03-05", 36.3),
        buildBBTRecord("2026-03-06", 36.3),
        buildBBTRecord("2026-03-07", 36.45),
        buildBBTRecord("2026-03-08", 36.45),
        // Third day only 0.15 above coverline 36.30 (< 0.20 margin).
        buildBBTRecord("2026-03-09", 36.45),
      ];
      expect(
        detectSustainedThermalShift(records, "2026-03-01", "2026-03-29"),
      ).toBeNull();
    });

    it("returns null below the 9-recorded-day minimum (6 coverline + 3 streak)", () => {
      const records = [
        buildBBTRecord("2026-03-01", 36.3),
        buildBBTRecord("2026-03-02", 36.3),
        buildBBTRecord("2026-03-03", 36.3),
        buildBBTRecord("2026-03-04", 36.3),
        buildBBTRecord("2026-03-05", 36.3),
        buildBBTRecord("2026-03-06", 36.7),
        buildBBTRecord("2026-03-07", 36.7),
        buildBBTRecord("2026-03-08", 36.8),
      ];
      expect(
        detectSustainedThermalShift(records, "2026-03-01", "2026-03-29"),
      ).toBeNull();
    });

    it("requires the elevated streak on strictly consecutive calendar days", () => {
      const records = [
        buildBBTRecord("2026-03-01", 36.3),
        buildBBTRecord("2026-03-02", 36.3),
        buildBBTRecord("2026-03-03", 36.3),
        buildBBTRecord("2026-03-04", 36.3),
        buildBBTRecord("2026-03-05", 36.3),
        buildBBTRecord("2026-03-06", 36.3),
        buildBBTRecord("2026-03-07", 36.6),
        buildBBTRecord("2026-03-08", 36.65),
        // Gap on 03-09: the third elevated reading is on 03-10, not adjacent.
        buildBBTRecord("2026-03-10", 36.7),
      ];
      expect(
        detectSustainedThermalShift(records, "2026-03-01", "2026-03-29"),
      ).toBeNull();
    });

    it("supports an open-ended (current, in-progress) cycle when no end date is given", () => {
      expect(
        detectSustainedThermalShift(buildGoldenShiftRecords(), "2026-03-01")
          ?.shiftStartDate,
      ).toBe("2026-03-07");
    });

    it("keeps the latest undisturbed reading when a calendar day has duplicates", () => {
      const records = [
        ...buildGoldenShiftRecords(),
        // A second same-day reading for 03-07 must not add a duplicate point.
        buildBBTRecord("2026-03-07", 36.62),
      ];
      const shift = detectSustainedThermalShift(
        records,
        "2026-03-01",
        "2026-03-29",
      );
      expect(shift?.sampleCount).toBe(9);
      expect(shift?.shiftStartDate).toBe("2026-03-07");
    });

    it("treats a calendar-invalid streak date as non-consecutive rather than a shift", () => {
      // 2026-03-32 is a well-formed string that string-sorts as the latest
      // reading but is not a real calendar day, so parseLocalDate rejects it.
      // The consecutiveness check must then fail safe (calendarDaysApart -> 0),
      // never fabricating a thermal shift from an unparseable date.
      const records = [
        buildBBTRecord("2026-03-01", 36.3),
        buildBBTRecord("2026-03-02", 36.3),
        buildBBTRecord("2026-03-03", 36.3),
        buildBBTRecord("2026-03-04", 36.3),
        buildBBTRecord("2026-03-05", 36.3),
        buildBBTRecord("2026-03-06", 36.3),
        buildBBTRecord("2026-03-07", 36.6),
        buildBBTRecord("2026-03-08", 36.65),
        buildBBTRecord("2026-03-32", 36.7),
      ];
      expect(
        detectSustainedThermalShift(records, "2026-03-01", "2026-04-07"),
      ).toBeNull();
    });
  });

  describe("illness / sleep_disruption exclusion", () => {
    // A fever on 03-04 (36.90) would otherwise become the coverline MAX and mask
    // the real 03-08..03-10 shift. Tagging it illness / sleep_disruption removes
    // the day from the series entirely, so the shift is detected.
    function buildMaskedShiftRecords(
      disturbanceFactor: DayCycleFactorKey | null,
    ): DayLogRecord[] {
      return [
        buildBBTRecord("2026-03-01", 36.3),
        buildBBTRecord("2026-03-02", 36.3),
        buildBBTRecord("2026-03-03", 36.3),
        buildBBTRecord(
          "2026-03-04",
          36.9,
          disturbanceFactor ? [disturbanceFactor] : [],
        ),
        buildBBTRecord("2026-03-05", 36.3),
        buildBBTRecord("2026-03-06", 36.3),
        buildBBTRecord("2026-03-07", 36.3),
        buildBBTRecord("2026-03-08", 36.55),
        buildBBTRecord("2026-03-09", 36.6),
        buildBBTRecord("2026-03-10", 36.65),
      ];
    }

    it("without exclusion the fever spike masks the shift", () => {
      expect(
        detectSustainedThermalShift(
          buildMaskedShiftRecords(null),
          "2026-03-01",
          "2026-03-29",
        ),
      ).toBeNull();
    });

    it("excludes an illness-tagged day from the coverline, revealing the shift", () => {
      const shift = detectSustainedThermalShift(
        buildMaskedShiftRecords("illness"),
        "2026-03-01",
        "2026-03-29",
      );
      expect(shift?.shiftStartDate).toBe("2026-03-08");
      expect(shift?.coverline).toBeCloseTo(36.3, 5);
      expect(shift?.sampleCount).toBe(9);
    });

    it("excludes a sleep_disruption-tagged day the same way", () => {
      expect(
        detectSustainedThermalShift(
          buildMaskedShiftRecords("sleep_disruption"),
          "2026-03-01",
          "2026-03-29",
        )?.shiftStartDate,
      ).toBe("2026-03-08");
    });

    // Parity with ovumcy-web TestAlcoholTaggedReadingLeavesTheDetectionSeriesOnly
    // (WEB-578 unit 5).
    it("excludes an alcohol-tagged day the same way", () => {
      const shift = detectSustainedThermalShift(
        buildMaskedShiftRecords("alcohol"),
        "2026-03-01",
        "2026-03-29",
      );
      expect(shift?.shiftStartDate).toBe("2026-03-08");
      expect(shift?.sampleCount).toBe(9);
    });

    it.each(["stress", "travel", "medication_change"] as const)(
      "does not exclude a %s-tagged day: the fever spike still masks the shift",
      (factor) => {
        expect(
          detectSustainedThermalShift(
            buildMaskedShiftRecords(factor),
            "2026-03-01",
            "2026-03-29",
          ),
        ).toBeNull();
      },
    );

    it("an alcohol-tagged elevated reading cannot confirm a streak", () => {
      // Ten recorded days: untagged, 03-07..03-09 is the shift. Tagging 03-08
      // leaves 03-07 and 03-09 non-adjacent and no later 3-day run, so the
      // tagged reading cannot fake (or complete) the elevated streak.
      const untagged = [
        ...buildGoldenShiftRecords(),
        buildBBTRecord("2026-03-10", 36.75),
      ];
      expect(
        detectSustainedThermalShift(untagged, "2026-03-01", "2026-03-29")
          ?.shiftStartDate,
      ).toBe("2026-03-07");
      const tagged = untagged.map((record) =>
        record.date === "2026-03-08"
          ? { ...record, cycleFactorKeys: ["alcohol" as const] }
          : record,
      );
      expect(
        detectSustainedThermalShift(tagged, "2026-03-01", "2026-03-29"),
      ).toBeNull();
    });
  });

  describe("inferBBTOvulationDate", () => {
    it("estimates ovulation as the day BEFORE the first elevated day", () => {
      expect(
        inferBBTOvulationDate(
          buildGoldenShiftRecords(),
          "2026-03-01",
          "2026-03-29",
        ),
      ).toBe("2026-03-06");
    });

    it("agrees with the detector: ovulation is one day before the shift start", () => {
      const shift = detectSustainedThermalShift(
        buildGoldenShiftRecords(),
        "2026-03-01",
        "2026-03-29",
      );
      // shift start 03-07 -> ovulation 03-06.
      expect(shift?.shiftStartDate).toBe("2026-03-07");
      expect(
        inferBBTOvulationDate(
          buildGoldenShiftRecords(),
          "2026-03-01",
          "2026-03-29",
        ),
      ).toBe("2026-03-06");
    });

    it("ignores BBT records outside the cycle range", () => {
      const records = [
        buildBBTRecord("2026-02-20", 36.9),
        ...buildGoldenShiftRecords(),
        buildBBTRecord("2026-04-10", 36.4),
      ];
      expect(
        inferBBTOvulationDate(records, "2026-03-01", "2026-03-29"),
      ).toBe("2026-03-06");
    });

    it("returns null when no sustained shift is observed (anovulatory pattern)", () => {
      const records = [
        buildBBTRecord("2026-03-01", 36.3),
        buildBBTRecord("2026-03-02", 36.4),
        buildBBTRecord("2026-03-03", 36.3),
        buildBBTRecord("2026-03-04", 36.4),
        buildBBTRecord("2026-03-05", 36.3),
        buildBBTRecord("2026-03-06", 36.4),
        buildBBTRecord("2026-03-07", 36.3),
        buildBBTRecord("2026-03-08", 36.4),
        buildBBTRecord("2026-03-09", 36.3),
      ];
      expect(
        inferBBTOvulationDate(records, "2026-03-01", "2026-03-29"),
      ).toBeNull();
    });
  });

  describe("inferEggWhiteOvulationDate", () => {
    it("returns null when no eggwhite mucus is recorded in the cycle", () => {
      const records = [
        {
          ...createEmptyDayLogRecord("2026-03-13"),
          cervicalMucus: "creamy" as const,
        },
      ];
      expect(
        inferEggWhiteOvulationDate(records, "2026-03-10", "2026-04-07"),
      ).toBeNull();
    });

    it("estimates ovulation as the day AFTER the last eggwhite day (web peak-day rule)", () => {
      const records = [
        buildEggWhiteRecord("2026-03-12"),
        buildEggWhiteRecord("2026-03-14"),
        buildEggWhiteRecord("2026-03-15"),
      ];
      expect(
        inferEggWhiteOvulationDate(records, "2026-03-10", "2026-04-07"),
      ).toBe("2026-03-16");
    });

    it("clamps to the peak day itself when the day after would reach the next cycle start", () => {
      const records = [buildEggWhiteRecord("2026-04-06")];
      expect(
        inferEggWhiteOvulationDate(records, "2026-03-10", "2026-04-07"),
      ).toBe("2026-04-06");
    });

    it("ignores eggwhite records outside the cycle range", () => {
      const records = [
        buildEggWhiteRecord("2026-02-28"),
        buildEggWhiteRecord("2026-03-15"),
        buildEggWhiteRecord("2026-04-10"),
      ];
      expect(
        inferEggWhiteOvulationDate(records, "2026-03-10", "2026-04-07"),
      ).toBe("2026-03-16");
    });

    it("returns a calendar-invalid peak date verbatim instead of crashing", () => {
      // 2026-03-32 string-sorts inside the cycle window but is not a real day,
      // so the day-after estimate cannot be computed; the peak date degrades
      // gracefully to itself rather than throwing on the unparseable input.
      const records = [buildEggWhiteRecord("2026-03-32")];
      expect(
        inferEggWhiteOvulationDate(records, "2026-03-10", "2026-04-07"),
      ).toBe("2026-03-32");
    });
  });

  describe("inferObservedOvulationDate", () => {
    it("prefers the BBT-derived date over the eggwhite date when both are present", () => {
      const records = [
        ...buildGoldenShiftRecords(),
        buildEggWhiteRecord("2026-03-04"),
      ];
      expect(
        inferObservedOvulationDate(records, "2026-03-01", "2026-03-29"),
      ).toBe("2026-03-06");
    });

    it("falls back to the eggwhite estimate when the BBT signal is insufficient", () => {
      const records = [
        buildBBTRecord("2026-03-10", 36.4),
        buildBBTRecord("2026-03-11", 36.4),
        buildEggWhiteRecord("2026-03-14"),
      ];
      expect(
        inferObservedOvulationDate(records, "2026-03-10", "2026-04-07"),
      ).toBe("2026-03-15");
    });

    it("returns null when neither BBT nor eggwhite signals exist", () => {
      const records = [{ ...createEmptyDayLogRecord("2026-03-13"), mood: 4 }];
      expect(
        inferObservedOvulationDate(records, "2026-03-10", "2026-04-07"),
      ).toBeNull();
    });
  });
});

// ovumcy-web WEB-578: a completed cycle whose temperatures were recorded
// densely enough to answer, and answered "no shift", names no ovulation — not
// even through the egg-white fallback.
describe("completed cycle without a temperature shift", () => {
  // Mirrors ovumcy-web TestBBTSeriesAssessableNeedsBothCountAndDensity.
  it.each([
    [8, 12, false],
    [9, 13, true],
    [9, 14, false],
    [19, 28, true],
    [18, 28, false],
  ])("bbtSeriesAssessable(%i readings, %i days) is %s", (readings, days, want) => {
    expect(bbtSeriesAssessable(readings, days)).toBe(want);
  });

  // A 28-day cycle 2026-03-01..03-28 with flat 36.20 readings on its first
  // flatDays days and an egg-white peak on 03-10 (fallback ovulation 03-11).
  function flatCycleRecords(flatDays: number): DayLogRecord[] {
    const records: DayLogRecord[] = [];
    for (let day = 1; day <= flatDays; day += 1) {
      records.push(
        buildBBTRecord(`2026-03-${String(day).padStart(2, "0")}`, 36.2),
      );
    }
    records.push(buildEggWhiteRecord("2026-03-10"));
    return records;
  }

  it("drops the egg-white fallback for 19 flat readings over 28 days", () => {
    const records = flatCycleRecords(19);
    expect(
      completedCycleWithoutTemperatureShift(records, "2026-03-01", "2026-03-29"),
    ).toBe(true);
    expect(
      inferObservedOvulationDate(records, "2026-03-01", "2026-03-29"),
    ).toBeNull();
  });

  // Mirrors ovumcy-web TestSparseCompletedCycleKeepsTheEggWhiteFallback.
  it("keeps the egg-white fallback for 18 flat readings over 28 days", () => {
    const records = flatCycleRecords(18);
    expect(
      completedCycleWithoutTemperatureShift(records, "2026-03-01", "2026-03-29"),
    ).toBe(false);
    expect(
      inferObservedOvulationDate(records, "2026-03-01", "2026-03-29"),
    ).toBe("2026-03-11");
  });

  // Mirrors ovumcy-web TestShiftedCycleIsNeverCalledShiftFree: 11 readings over
  // a 13-day cycle are assessable, and the detector confirms the shift.
  it("never calls a dense cycle with a confirmed shift shift-free", () => {
    const records = [
      ...buildGoldenShiftRecords(),
      buildBBTRecord("2026-03-10", 36.7),
      buildBBTRecord("2026-03-11", 36.7),
    ];
    expect(
      completedCycleWithoutTemperatureShift(records, "2026-03-01", "2026-03-14"),
    ).toBe(false);
    expect(
      inferObservedOvulationDate(records, "2026-03-01", "2026-03-14"),
    ).toBe("2026-03-06");
  });
});

// ovumcy-web WEB-578 shift exception rules over a flat 36.20 coverline window on
// cycle days 1–6; the candidate rise starts on day 7 (2026-03-07). Mirrors web
// TestBBTShiftRulesNameWhichRuleConfirmed.
describe("shift exception rules (WEB-578)", () => {
  function riseRecords(
    rise: readonly number[],
    riseStartDay = 7,
  ): DayLogRecord[] {
    const day = (cycleDay: number) =>
      `2026-03-${String(cycleDay).padStart(2, "0")}`;
    return [
      ...[1, 2, 3, 4, 5, 6].map((cycleDay) =>
        buildBBTRecord(day(cycleDay), 36.2),
      ),
      ...rise.map((value, offset) =>
        buildBBTRecord(day(riseStartDay + offset), value),
      ),
    ];
  }

  it.each([
    ["standard", [36.3, 36.3, 36.4], "standard", "2026-03-07"],
    ["standard wins over a fourth reading", [36.3, 36.3, 36.4, 36.3], "standard", "2026-03-07"],
    ["fourth reading above the coverline", [36.3, 36.3, 36.3, 36.25], "fourth_reading", "2026-03-07"],
    ["fourth reading at the coverline fails", [36.3, 36.3, 36.3, 36.2], null, null],
    ["dip on day 2", [36.3, 36.2, 36.3, 36.4], "one_dip", "2026-03-07"],
    ["dip on day 3", [36.3, 36.3, 36.1, 36.4], "one_dip", "2026-03-07"],
    ["dip needs the margin on day 4", [36.3, 36.2, 36.3, 36.35], null, null],
    ["two dips fail", [36.3, 36.2, 36.2, 36.5], null, null],
    ["a dip on the first day is no rise", [36.2, 36.3, 36.3, 36.4], "standard", "2026-03-08"],
    ["exceptions do not combine", [36.3, 36.2, 36.3, 36.3], null, null],
  ] as const)("%s", (_name, rise, rule, firstDay) => {
    const shift = detectSustainedThermalShift(riseRecords(rise), "2026-03-01");
    if (rule === null) {
      expect(shift).toBeNull();
      return;
    }
    expect(shift).toMatchObject({ rule, shiftStartDate: firstDay });
  });

  // web TestBBTShiftExceptionNeedsAConsecutiveFourthDay.
  it("needs the fourth day calendar-consecutive", () => {
    const records = [
      ...riseRecords([36.3, 36.3, 36.3]),
      buildBBTRecord("2026-03-11", 36.5),
    ];
    expect(detectSustainedThermalShift(records, "2026-03-01")).toBeNull();
  });

  // Integer stored-unit comparison: in floats 36.2 + 0.2 lands above 36.4, so
  // a third day of exactly 36.40 used to miss the margin.
  it("counts a third day exactly the margin above the coverline", () => {
    expect(
      detectSustainedThermalShift(riseRecords([36.3, 36.3, 36.4]), "2026-03-01"),
    ).toMatchObject({ rule: "standard", coverline: 36.2 });
  });

  it("averages the readings the confirming rule counted", () => {
    const fourth = detectSustainedThermalShift(
      riseRecords([36.3, 36.3, 36.3, 36.5]),
      "2026-03-01",
    );
    expect(fourth?.rise).toBeCloseTo(0.15, 10);
    const dip = detectSustainedThermalShift(
      riseRecords([36.3, 36.1, 36.3, 36.6]),
      "2026-03-01",
    );
    expect(dip).toMatchObject({ rule: "one_dip" });
    expect(dip?.rise).toBeCloseTo(0.2, 10);
  });

  it("moves the confirmed ovulation earlier when an exception confirms an earlier candidate", () => {
    // Fourth reading confirms day 7. Without day 10 no exception can, and the
    // standard rule first confirms day 11 (coverline 36.30 by then).
    const records = riseRecords([36.3, 36.3, 36.3, 36.25, 36.5, 36.6, 36.7]);
    const withoutDayTen = records.filter((record) => record.date !== "2026-03-10");
    expect(detectSustainedThermalShift(withoutDayTen, "2026-03-01")).toMatchObject({
      rule: "standard",
      shiftStartDate: "2026-03-11",
    });
    expect(inferBBTOvulationDate(records, "2026-03-01", "2026-03-29")).toBe(
      "2026-03-06",
    );
  });
});
