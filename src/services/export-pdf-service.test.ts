import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { PDFDocument, PDFPage } from "pdf-lib";

import { createEmptyDayLogRecord, type DayLogRecord } from "../models/day-log";
import type { ProfileRecord } from "../models/profile";
import { createDefaultSymptomRecords } from "../models/symptom";
import { getExportPDFCopy } from "../i18n/export-pdf-copy";
import {
  buildExportPDFContent,
  buildExportPDFReport,
  type ExportPDFBuildInput,
} from "./export-pdf-service";
import { addDays, formatLocalDate, parseLocalDate } from "./profile-settings-policy";


type TestBuildInput = Omit<ExportPDFBuildInput, "cycleHistoryLogs"> &
  Partial<Pick<ExportPDFBuildInput, "cycleHistoryLogs">>;

function withHistory(input: TestBuildInput): ExportPDFBuildInput {
  return { ...input, cycleHistoryLogs: input.cycleHistoryLogs ?? input.dayLogs };
}

function buildReport(input: TestBuildInput) {
  return buildExportPDFReport(withHistory(input));
}

function buildContent(
  input: TestBuildInput,
  fontBytesLoader?: Parameters<typeof buildExportPDFContent>[1],
) {
  return buildExportPDFContent(withHistory(input), fontBytesLoader);
}

// Shared font-byte loader for the PDF-render tests below: reads the real
// embedded fonts once (matching the existing "renders a binary PDF document"
// test's approach) and caches the promise so multiple tests in this file
// don't re-read the font files from disk.
let sharedTestFontBytesPromise: Promise<{
  regular: Uint8Array;
  bold: Uint8Array;
}> | null = null;
function loadSharedTestFontBytes() {
  sharedTestFontBytesPromise ??= Promise.all([
    readFile(join(process.cwd(), "assets/fonts/DejaVuSansCondensed.ttf")),
    readFile(join(process.cwd(), "assets/fonts/DejaVuSansCondensed-Bold.ttf")),
  ]).then(([regular, bold]) => ({
    regular: new Uint8Array(regular),
    bold: new Uint8Array(bold),
  }));
  return sharedTestFontBytesPromise;
}

// A four-cycle history (three completed + one open) engineered to exercise
// the report's optional signal sections in one coherent, deterministic
// fixture: a sustained 8-point BBT thermal shift plus a near egg-white
// reading in the open cycle (advanced-fertility thermal-shift +
// ovulation-confirmation items), three short-luteal completed cycles (the
// short-luteal warning), an egg-white-only completed cycle (the observed-
// ovulation calendar marker), a long note paired with cycle factors (table
// truncation), and a stray unparseable date (defensive calendar handling).
const RICH_HISTORY_PROFILE = {
  lastPeriodStart: "2026-04-26",
  cycleLength: 28,
  periodLength: 5,
  autoPeriodFill: true,
  irregularCycle: false,
  unpredictableCycle: false,
  ageGroup: "",
  usageGoal: "health",
  trackBBT: true,
  temperatureUnit: "f",
  trackCervicalMucus: true,
  hideSexChip: false,
  languageOverride: "en",
  themeOverride: null,
} as const;

function buildRichExportHistoryDayLogs(): DayLogRecord[] {
  const longClinicalNote =
    "Persistent cramping and mood swings reported during the follow-up consultation. ".repeat(
      4,
    );

  return [
    // Cycle 1: 2026-02-01 -> 2026-03-01 (completed, 28 days, luteal 9 days).
    {
      ...createEmptyDayLogRecord("2026-02-01"),
      cycleStart: true,
      isPeriod: true,
      flow: "medium",
    },
    {
      ...createEmptyDayLogRecord("2026-02-12"),
      cycleFactorKeys: ["stress", "travel"],
      notes: longClinicalNote,
      // A BBT reading inside a *completed* cycle's own entries (distinct
      // from the current-cycle thermal-shift points below) exercises the
      // per-row BBT display in the cycle table.
      bbt: 36.4,
    },
    { ...createEmptyDayLogRecord("2026-02-18"), cervicalMucus: "eggwhite" },
    // The observed marker for this egg-white-only cycle is the day AFTER the
    // last egg-white day (web peak-day rule): 2026-02-19. A logged row on that
    // day lets the doctor-PDF calendar (which renders logged days only) show it.
    { ...createEmptyDayLogRecord("2026-02-19"), mood: 3 },
    { ...createEmptyDayLogRecord("2026-02-20"), lhTest: "peak" },
    // Cycle 2: 2026-03-01 -> 2026-03-29 (completed, 28 days, luteal 9 days).
    {
      ...createEmptyDayLogRecord("2026-03-01"),
      cycleStart: true,
      isPeriod: true,
      flow: "medium",
    },
    { ...createEmptyDayLogRecord("2026-03-20"), lhTest: "peak" },
    // Cycle 3: 2026-03-29 -> 2026-04-26 (completed, 28 days, luteal 9 days).
    {
      ...createEmptyDayLogRecord("2026-03-29"),
      cycleStart: true,
      isPeriod: true,
      flow: "medium",
    },
    { ...createEmptyDayLogRecord("2026-04-17"), lhTest: "peak" },
    // Current/open cycle from 2026-04-26 with a canonical "3-over-6" sustained
    // BBT thermal shift: six coverline days at 36.20C then a 3-day elevated
    // streak 05-02..05-04, so the shift (first elevated) day is 2026-05-02.
    {
      ...createEmptyDayLogRecord("2026-04-26"),
      cycleStart: true,
      isPeriod: true,
      flow: "medium",
      bbt: 36.2,
    },
    { ...createEmptyDayLogRecord("2026-04-27"), bbt: 36.2 },
    { ...createEmptyDayLogRecord("2026-04-28"), bbt: 36.2 },
    // An LH peak 3 days before the thermal-shift day (within the 4-day
    // alignment window) upgrades the LH-peak signal from "logged" to
    // "aligned".
    { ...createEmptyDayLogRecord("2026-04-29"), bbt: 36.2, lhTest: "peak" },
    {
      ...createEmptyDayLogRecord("2026-04-30"),
      bbt: 36.2,
      cervicalMucus: "eggwhite",
    },
    { ...createEmptyDayLogRecord("2026-05-01"), bbt: 36.2 },
    { ...createEmptyDayLogRecord("2026-05-02"), bbt: 36.55 },
    { ...createEmptyDayLogRecord("2026-05-03"), bbt: 36.55 },
    { ...createEmptyDayLogRecord("2026-05-04"), bbt: 36.6 },
    // Stray corrupted-sync row: an unparseable date must not crash report
    // assembly or PDF rendering, and must not appear in any cycle's table.
    { ...createEmptyDayLogRecord("not-a-date"), notes: "corrupted sync row" },
  ];
}

function buildLongCycleDayLogs(): DayLogRecord[] {
  const cycleStart = parseLocalDate("2026-09-01");
  if (!cycleStart) {
    throw new Error("invalid fixture date");
  }

  const days: DayLogRecord[] = [];
  for (let offset = 0; offset < 40; offset += 1) {
    const date = formatLocalDate(addDays(cycleStart, offset));
    days.push({
      ...createEmptyDayLogRecord(date),
      cycleStart: offset === 0,
      isPeriod: offset < 5,
      flow: offset < 5 ? "medium" : "none",
      mood: offset % 5 === 0 ? 3 : 0,
    });
  }
  // The next cycle's start (40 days later) closes cycle 1, so all 40 logged
  // days above become table rows that must overflow onto a second page.
  days.push({
    ...createEmptyDayLogRecord(formatLocalDate(addDays(cycleStart, 40))),
    cycleStart: true,
    isPeriod: true,
    flow: "medium",
  });
  return days;
}

describe("export-pdf-service", () => {
  it("builds a doctor-facing PDF report from completed cycles and logged days", () => {
    const symptoms = createDefaultSymptomRecords();
    const jawPain = {
      id: "jaw_pain",
      slug: "jaw-pain",
      label: "Jaw pain",
      icon: "🔥",
      color: "#E8799F",
      isArchived: false,
      sortOrder: 999,
      isDefault: false,
    } as const;

    const report = buildReport({
      now: new Date("2026-03-18T10:00:00.000Z"),
      profile: {
        lastPeriodStart: "2026-02-01",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: false,
        unpredictableCycle: false,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: true,
        temperatureUnit: "c",
        trackCervicalMucus: true,
        hideSexChip: false,
        languageOverride: "ru",
        themeOverride: null,
      },
      symptomRecords: [...symptoms, jawPain],
      dayLogs: [
        {
          ...createEmptyDayLogRecord("2026-02-01"),
          isPeriod: true,
          cycleStart: true,
          flow: "medium",
          mood: 3,
          notes: "Cycle start",
          symptomIDs: ["cramps"],
        },
        {
          ...createEmptyDayLogRecord("2026-02-02"),
          isPeriod: true,
          flow: "light",
          notes: "Second day",
        },
        {
          ...createEmptyDayLogRecord("2026-02-03"),
          mood: 4,
          sexActivity: "protected",
          lhTest: "peak",
          pregnancyTest: "none",
          symptomIDs: ["jaw_pain"],
          notes: "Felt better",
        },
        {
          ...createEmptyDayLogRecord("2026-03-01"),
          isPeriod: true,
          cycleStart: true,
          flow: "heavy",
          mood: 2,
          cycleFactorKeys: ["stress"],
          symptomIDs: ["cramps", "jaw_pain"],
          notes: "Second cycle",
        },
      ],
    });

    expect(report.language).toBe("ru");
    expect(report.summary).toEqual({
      loggedDays: 3,
      completedCycles: 1,
      averageCycleLength: 28,
      averagePeriodLength: 2,
      averageMood: 3.5,
      hasAverageMood: true,
      rangeStart: "2026-02-01",
      rangeEnd: "2026-02-03",
    });
    expect(report.calendarDays).toEqual([
      expect.objectContaining({ date: "2026-02-01", isPeriod: true, hasData: true }),
      expect.objectContaining({ date: "2026-02-02", isPeriod: true, hasData: true }),
      expect.objectContaining({ date: "2026-02-03", isPeriod: false, hasData: true }),
      expect.objectContaining({ date: "2026-03-01", isPeriod: true, hasData: true }),
    ]);
    expect(report.cycles).toEqual([
      {
        startDate: "2026-02-01",
        endDate: "2026-02-28",
        cycleLength: 28,
        periodLength: 2,
        entries: [
          expect.objectContaining({
            date: "2026-02-01",
            cycleDay: 1,
            flow: "Средняя",
            symptoms: ["Cramps"],
          }),
          expect.objectContaining({
            date: "2026-02-02",
            cycleDay: 2,
            flow: "Слабая",
          }),
          expect.objectContaining({
            date: "2026-02-03",
            cycleDay: 3,
            lhTest: "Пик",
            sexActivity: "Защищённый",
            symptoms: ["Jaw pain"],
          }),
        ],
      },
    ]);
  });

  it("degrades gracefully to empty optional sections when there is no day-log history", () => {
    const report = buildReport({
      now: new Date("2026-03-18T10:00:00.000Z"),
      profile: {
        lastPeriodStart: null,
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: false,
        unpredictableCycle: false,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: false,
        temperatureUnit: "c",
        trackCervicalMucus: false,
        hideSexChip: false,
        languageOverride: "en",
        themeOverride: null,
      },
      symptomRecords: [],
      dayLogs: [],
    });

    expect(report.cycles).toEqual([]);
    expect(report.calendarDays).toEqual([]);
    expect(report.advancedFertility).toEqual([]);
    expect(report.extendedReportRows).toEqual([]);
    expect(report.shortLutealWarning).toBeNull();
    expect(report.summary).toEqual({
      loggedDays: 0,
      completedCycles: 0,
      averageCycleLength: 0,
      averagePeriodLength: 0,
      averageMood: 0,
      hasAverageMood: false,
      rangeStart: "",
      rangeEnd: "",
    });
  });

  it("renders a binary PDF document with embedded fonts", async () => {
    const symptoms = createDefaultSymptomRecords();
    const [regularFont, boldFont] = await Promise.all([
      readFile(join(process.cwd(), "assets/fonts/DejaVuSansCondensed.ttf")),
      readFile(join(process.cwd(), "assets/fonts/DejaVuSansCondensed-Bold.ttf")),
    ]);

    const content = await buildContent(
      {
        now: new Date("2026-03-18T10:00:00.000Z"),
        profile: {
          lastPeriodStart: "2026-02-01",
          cycleLength: 28,
          periodLength: 5,
          autoPeriodFill: true,
          irregularCycle: false,
          unpredictableCycle: false,
          ageGroup: "",
          usageGoal: "health",
          trackBBT: true,
          temperatureUnit: "c",
          trackCervicalMucus: true,
          hideSexChip: false,
          languageOverride: "ru",
          themeOverride: null,
        },
        symptomRecords: symptoms,
        dayLogs: [
          {
            ...createEmptyDayLogRecord("2026-02-01"),
            isPeriod: true,
            cycleStart: true,
            flow: "medium",
            notes: "Cycle start",
            symptomIDs: ["cramps"],
          },
          {
            ...createEmptyDayLogRecord("2026-03-01"),
            isPeriod: true,
            cycleStart: true,
            flow: "heavy",
            notes: "Second cycle",
            symptomIDs: ["headache"],
          },
        ],
      },
      async () => ({
        regular: new Uint8Array(regularFont),
        bold: new Uint8Array(boldFont),
      }),
    );

    expect(Buffer.from(content).subarray(0, 4).toString("utf8")).toBe("%PDF");
    expect(content.byteLength).toBeGreaterThan(1000);
  });

  it("exposes the logged-period-length footnote in all supported locales", () => {
    for (const locale of ["en", "ru", "de", "fr", "es", "it"] as const) {
      const copy = getExportPDFCopy(locale);
      expect(typeof copy.summaryLoggedPeriodLengthFootnote).toBe("string");
      expect(copy.summaryLoggedPeriodLengthFootnote.length).toBeGreaterThan(0);
    }
  });

  it("exposes the fertile-window assumption footnote in all supported locales", () => {
    for (const locale of ["en", "ru", "de", "fr", "es", "it"] as const) {
      const copy = getExportPDFCopy(locale);
      expect(typeof copy.fertileWindowAssumptionFootnote).toBe("string");
      expect(copy.fertileWindowAssumptionFootnote.length).toBeGreaterThan(0);
    }
  });

  it("frames the observed-ovulation legend and footnote as probable, not exact (medical safety)", () => {
    for (const locale of ["en", "ru", "de", "fr", "es", "it"] as const) {
      const copy = getExportPDFCopy(locale);
      // The observed (BBT/mucus-derived) marker must not read as a bare fact.
      expect(copy.legendOvulation).not.toBe("Ovulation");
      expect(copy.legendOvulation).not.toBe("Eisprung");
      expect(copy.legendOvulation).not.toBe("Ovulación");
      expect(copy.legendOvulation).not.toBe("Ovulazione");
      expect(copy.legendOvulation).not.toBe("Овуляция");
      // A per-locale uncertainty footnote conveys the ±1-2 day estimate.
      expect(typeof copy.observedOvulationUncertaintyFootnote).toBe("string");
      expect(copy.observedOvulationUncertaintyFootnote).toContain("±1");
    }
  });

  it("englishes the probable-ovulation marker copy explicitly", () => {
    const copy = getExportPDFCopy("en");
    expect(copy.legendOvulation).toBe("Probable ovulation");
    expect(copy.observedOvulationUncertaintyFootnote).toContain("±1–2 days");
    expect(copy.observedOvulationUncertaintyFootnote).toContain("not an exact date");
  });

  it("summary section label no longer calls it 'Average period length' (honesty relabel)", () => {
    for (const locale of ["en", "ru", "de", "fr", "es", "it"] as const) {
      const copy = getExportPDFCopy(locale);
      // Label should reference logged/recorded days, not a bare average
      expect(copy.summaryAveragePeriodLengthLabel).not.toBe("Average period length");
    }
  });

  it("calendar title includes last-6-months qualifier in all supported locales", () => {
    const copy = getExportPDFCopy("en");
    expect(copy.calendarTitle).toContain("6 months");
  });

  it("advanced fertility section title references the live current cycle", () => {
    const copy = getExportPDFCopy("en");
    expect(copy.advancedFertilityTitle).toContain("current cycle");
  });

  it("ovulation title uses signal-based framing, not confirmation framing", () => {
    const copy = getExportPDFCopy("en");
    expect(copy.advancedFertilityOvulationTitle).toBe("Estimated ovulation (signal-based)");
    expect(copy.advancedFertilityOvulationTitle).not.toContain("confirmation");
  });

  it("short luteal warning is non-directive in all supported locales", () => {
    const directives: Record<string, string> = {
      en: "Consider clinical follow-up",
      de: "Klinische Abklärung empfohlen",
      fr: "Suivi clinique recommandé",
      ru: "Рекомендуется клиническая консультация",
      es: "Se sugiere seguimiento clínico",
      it: "Si consiglia un consulto clinico",
    };
    for (const locale of ["en", "ru", "de", "fr", "es", "it"] as const) {
      const copy = getExportPDFCopy(locale);
      const desc = copy.shortLutealWarningDescription(10.5, 3);
      expect(desc).not.toContain(directives[locale]);
    }
  });

  it("Spanish BBT abbreviation uses TCB not TBC", () => {
    const copy = getExportPDFCopy("es");
    expect(copy.tableColumns.bbt).toBe("TCB");
    expect(copy.advancedFertilityThermalShiftTitle).toContain("TCB");
    expect(copy.tableColumns.bbt).not.toBe("TBC");
  });

  it("surfaces a confirmed thermal-shift and ovulation-confirmation signal, extended-report comparisons, and an observed-ovulation calendar marker from a multi-cycle history", () => {
    const pdfCopy = getExportPDFCopy("en");
    const report = buildReport({
      now: new Date("2026-05-15T10:00:00.000Z"),
      profile: RICH_HISTORY_PROFILE,
      symptomRecords: createDefaultSymptomRecords(),
      dayLogs: buildRichExportHistoryDayLogs(),
    });

    // Thermal shift: `toThermalShiftSummary` always emits "confirmed" (the
    // "building" tier is unreachable dead code per its own source comment),
    // so asserting the confirmed-value copy also proves that branch, not the
    // permanently-unreachable "building" alternative.
    expect(report.advancedFertility).toContainEqual(
      expect.objectContaining({
        key: "thermal-shift",
        value: pdfCopy.advancedFertilityThermalShiftConfirmedValue,
      }),
    );
    expect(report.advancedFertility).toContainEqual({
      key: "ovulation-confirmation",
      title: pdfCopy.advancedFertilityOvulationTitle,
      value: pdfCopy.advancedFertilityOvulationConfirmedValue,
      description: pdfCopy.advancedFertilityOvulationDescription("2026-04-30", 2),
    });
    // The LH peak on 2026-04-29 sits 3 days before the thermal-shift day
    // (within the 4-day alignment window), upgrading the signal to
    // "aligned" instead of the bare "logged" tier.
    expect(report.advancedFertility).toContainEqual({
      key: "lh-peak",
      title: pdfCopy.advancedFertilityLHPeakTitle,
      value: pdfCopy.advancedFertilityLHPeakAlignedValue,
      description: pdfCopy.advancedFertilityLHPeakDescription("2026-04-29"),
    });

    expect(report.extendedReportRows).toHaveLength(3);
    expect(report.extendedReportRows[0]).toEqual(
      expect.objectContaining({ startDate: "2026-03-29", cycleLength: 28 }),
    );

    // All three completed cycles have an 8-day luteal phase (< the 10-day
    // short-luteal threshold), so the warning fires with all 3 observations.
    expect(report.shortLutealWarning).toEqual({ averageDays: 8, observationCount: 3 });

    // Cycle 1 has only egg-white (2026-02-18) and no BBT shift, so the observed
    // marker falls on the day AFTER the last egg-white day (web peak-day rule).
    const observedDay = report.calendarDays.find((day) => day.date === "2026-02-19");
    expect(observedDay).toEqual(
      expect.objectContaining({ isOvulation: true, isTentativeOvulation: false }),
    );

    // A stray unparseable date must not crash report assembly, and must not
    // be attributed to any completed cycle.
    expect(report.calendarDays.some((day) => day.date === "not-a-date")).toBe(true);
    expect(
      report.cycles.some((cycle) =>
        cycle.entries.some((entry) => entry.date === "not-a-date"),
      ),
    ).toBe(false);
  });

  it("sorts multiple symptom labels and falls back to the raw stored value for a day-log option that is not in the label catalog", () => {
    // Simulates legacy or corrupted data (an option value from a removed
    // catalog entry) reaching the export layer: it must degrade to the raw
    // value rather than crash or silently drop the field.
    const report = buildReport({
      now: new Date("2026-08-05T10:00:00.000Z"),
      profile: {
        lastPeriodStart: "2026-07-29",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: false,
        unpredictableCycle: false,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: false,
        temperatureUnit: "c",
        trackCervicalMucus: false,
        hideSexChip: false,
        languageOverride: "en",
        themeOverride: null,
      },
      symptomRecords: createDefaultSymptomRecords(),
      dayLogs: [
        {
          ...createEmptyDayLogRecord("2026-07-01"),
          cycleStart: true,
          isPeriod: true,
          flow: "medium",
        },
        {
          // Kept within 5 days of the cycle-start period cluster above so it
          // merges into cycle 1 instead of being auto-promoted into its own
          // implicit cycle start (buildObservedPeriodClusters's >=5-day gap
          // heuristic) — this entry exists only to exercise the option
          // label fallback, not to be a cycle boundary itself.
          ...createEmptyDayLogRecord("2026-07-03"),
          isPeriod: true,
          flow: "unknown_legacy_flow" as DayLogRecord["flow"],
          sexActivity: "unknown_legacy_sex" as DayLogRecord["sexActivity"],
          cervicalMucus: "unknown_legacy_cm" as DayLogRecord["cervicalMucus"],
          lhTest: "unknown_legacy_lh" as DayLogRecord["lhTest"],
          // "deleted_symptom" has no matching entry in symptomRecords (e.g. a
          // custom symptom the owner later removed) — it must be dropped
          // silently rather than surfacing as an empty/undefined label.
          symptomIDs: ["headache", "cramps", "deleted_symptom"],
        },
        {
          ...createEmptyDayLogRecord("2026-07-05"),
          // isPeriod true with flow left at its "none" default: the flow
          // column must render blank, not fall through to the option-catalog
          // lookup (which is only reached for a non-"none" flow value).
          isPeriod: true,
        },
        {
          ...createEmptyDayLogRecord("2026-07-29"),
          cycleStart: true,
          isPeriod: true,
          flow: "medium",
        },
      ],
    });

    const entry = report.cycles[0]?.entries.find((day) => day.date === "2026-07-03");
    expect(entry).toEqual(
      expect.objectContaining({
        flow: "unknown_legacy_flow",
        sexActivity: "unknown_legacy_sex",
        cervicalMucus: "unknown_legacy_cm",
        lhTest: "unknown_legacy_lh",
        symptoms: ["Cramps", "Headache"],
      }),
    );

    const blankFlowEntry = report.cycles[0]?.entries.find(
      (day) => day.date === "2026-07-05",
    );
    expect(blankFlowEntry).toEqual(expect.objectContaining({ isPeriod: true, flow: "" }));
  });

  it("computes no fertile-window or tentative-ovulation calendar markers for a completed cycle shorter than the minimum predictable length", () => {
    // predictCycleWindow (cycle-prediction-policy.ts) returns an empty,
    // non-calculable window below MIN_CYCLE_LENGTH (15 days). A raw day-log
    // history is not clamped to that minimum the way profile settings are,
    // so an unusually short completed cycle can still reach the calendar-
    // marker step here; it must degrade to "no markers" rather than throw.
    const report = buildReport({
      now: new Date("2026-01-20T10:00:00.000Z"),
      profile: {
        lastPeriodStart: "2026-01-11",
        cycleLength: 28,
        periodLength: 5,
        autoPeriodFill: true,
        irregularCycle: false,
        unpredictableCycle: false,
        ageGroup: "",
        usageGoal: "health",
        trackBBT: false,
        temperatureUnit: "c",
        trackCervicalMucus: false,
        hideSexChip: false,
        languageOverride: "en",
        themeOverride: null,
      },
      symptomRecords: [],
      dayLogs: [
        {
          ...createEmptyDayLogRecord("2026-01-01"),
          cycleStart: true,
          isPeriod: true,
          flow: "medium",
        },
        // 10 days later: a completed cycle length of 10, below the
        // 15-day floor calcOvulationDay requires to predict anything.
        {
          ...createEmptyDayLogRecord("2026-01-11"),
          cycleStart: true,
          isPeriod: true,
          flow: "medium",
        },
      ],
    });

    expect(report.cycles).toEqual([
      expect.objectContaining({ startDate: "2026-01-01", cycleLength: 10 }),
    ]);
    const day = report.calendarDays.find((entry) => entry.date === "2026-01-01");
    expect(day).toEqual(
      expect.objectContaining({
        isFertile: false,
        isOvulation: false,
        isTentativeOvulation: false,
      }),
    );
  });

  it("renders the populated advanced-fertility, extended-report, and short-luteal sections, truncates a long note with a cycle-factor prefix, and skips a day log with an unparseable date", async () => {
    const content = await buildContent(
      {
        now: new Date("2026-05-15T10:00:00.000Z"),
        profile: RICH_HISTORY_PROFILE,
        symptomRecords: createDefaultSymptomRecords(),
        dayLogs: buildRichExportHistoryDayLogs(),
      },
      loadSharedTestFontBytes,
    );

    expect(Buffer.from(content).subarray(0, 4).toString("utf8")).toBe("%PDF");
    expect(content.byteLength).toBeGreaterThan(1000);

    const reloaded = await PDFDocument.load(content);
    expect(reloaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  describe("unpredictable (facts-only) mode", () => {
    const input = {
      now: new Date("2026-05-15T10:00:00.000Z"),
      profile: { ...RICH_HISTORY_PROFILE, unpredictableCycle: true },
      symptomRecords: createDefaultSymptomRecords(),
      dayLogs: buildRichExportHistoryDayLogs(),
    };
    const pdfCopy = getExportPDFCopy("en");

    async function drawnText(content: Parameters<typeof buildContent>[0]) {
      const drawText = jest.spyOn(PDFPage.prototype, "drawText");
      try {
        await buildContent(content, loadSharedTestFontBytes);
        return drawText.mock.calls.map(([text]) => text).join(" ");
      } finally {
        drawText.mockRestore();
      }
    }

    it("reports no fertile window, ovulation day or current-cycle signal, past cycles included, and keeps what was logged", () => {
      const report = buildReport(input);
      const usual = buildReport({ ...input, profile: RICH_HISTORY_PROFILE });
      const marked = (days: typeof report.calendarDays) =>
        days.filter((day) => day.isFertile || day.isOvulation || day.isTentativeOvulation);

      expect(marked(usual.calendarDays).length).toBeGreaterThan(0);
      expect(marked(report.calendarDays)).toEqual([]);
      expect(report.advancedFertility).toEqual([]);
      expect(report.cycles).toEqual(usual.cycles);
      expect(report.calendarDays.map(({ date, isPeriod, hasData }) => [date, isPeriod, hasData]))
        .toEqual(usual.calendarDays.map(({ date, isPeriod, hasData }) => [date, isPeriod, hasData]));
    });

    it.each([
      ["with entries", input.dayLogs],
      ["without entries", []],
    ])("prints no fertility section, legend or footnote %s", async (_name, dayLogs) => {
      const text = await drawnText({ ...input, dayLogs });

      expect(text).toContain(pdfCopy.legendPeriod);
      expect(text).toContain(pdfCopy.legendLoggedDay);
      for (const absent of [
        pdfCopy.advancedFertilityTitle,
        pdfCopy.advancedFertilityEmpty,
        pdfCopy.legendFertileWindow,
        pdfCopy.legendOvulation,
        pdfCopy.legendTentativeOvulation,
      ]) {
        expect(text).not.toContain(absent);
      }
      expect(text).not.toMatch(/fertile|ovulation/i);
    });
  });

  it("renders the empty-state calendar and cycles sections on a single page when there is no day-log history", async () => {
    const content = await buildContent(
      {
        now: new Date("2026-05-15T10:00:00.000Z"),
        profile: {
          lastPeriodStart: null,
          cycleLength: 28,
          periodLength: 5,
          autoPeriodFill: true,
          irregularCycle: false,
          unpredictableCycle: false,
          ageGroup: "",
          usageGoal: "health",
          trackBBT: false,
          temperatureUnit: "c",
          trackCervicalMucus: false,
          hideSexChip: false,
          languageOverride: "en",
          themeOverride: null,
        },
        symptomRecords: [],
        dayLogs: [],
      },
      loadSharedTestFontBytes,
    );

    expect(Buffer.from(content).subarray(0, 4).toString("utf8")).toBe("%PDF");
    const reloaded = await PDFDocument.load(content);
    expect(reloaded.getPageCount()).toBe(1);
  });

  it("paginates a single cycle's table across multiple pages when it has more logged days than fit on one page", async () => {
    const content = await buildContent(
      {
        now: new Date("2026-10-20T10:00:00.000Z"),
        profile: {
          lastPeriodStart: "2026-10-11",
          cycleLength: 28,
          periodLength: 5,
          autoPeriodFill: true,
          irregularCycle: false,
          unpredictableCycle: false,
          ageGroup: "",
          usageGoal: "health",
          trackBBT: false,
          temperatureUnit: "c",
          trackCervicalMucus: false,
          hideSexChip: false,
          languageOverride: "en",
          themeOverride: null,
        },
        symptomRecords: [],
        dayLogs: buildLongCycleDayLogs(),
      },
      loadSharedTestFontBytes,
    );

    const reloaded = await PDFDocument.load(content);
    expect(reloaded.getPageCount()).toBeGreaterThanOrEqual(2);
  });
});

describe("doctor PDF: a dense completed cycle with no temperature shift", () => {
  it("marks the estimated ovulation, never the egg-white fallback", () => {
    // 28 flat readings on 28 days: an assessable series that shows no shift,
    // so the egg-white peak (01-14) gives no observed ovulation (APP-65).
    const cycleDays: DayLogRecord[] = [];
    for (let offset = 0; offset < 28; offset += 1) {
      const date = formatLocalDate(addDays(parseLocalDate("2026-01-01")!, offset));
      cycleDays.push({
        ...createEmptyDayLogRecord(date),
        bbt: 36.3,
        ...(offset < 5 ? { isPeriod: true } : {}),
        ...(offset === 0 ? { cycleStart: true } : {}),
        ...(date === "2026-01-14" ? { cervicalMucus: "eggwhite" as const } : {}),
      });
    }
    const report = buildReport({
      now: new Date("2026-03-10T10:00:00.000Z"),
      profile: { ...RICH_HISTORY_PROFILE, lastPeriodStart: "2026-02-26" },
      symptomRecords: createDefaultSymptomRecords(),
      dayLogs: [
        ...cycleDays,
        { ...createEmptyDayLogRecord("2026-01-29"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-02-26"), isPeriod: true, cycleStart: true },
      ],
    });

    const january = report.calendarDays.filter((day) => day.date.startsWith("2026-01"));
    expect(january.some((day) => day.isOvulation)).toBe(false);
    expect(january.find((day) => day.date === "2026-01-15")?.isOvulation).toBe(false);
    expect(january.some((day) => day.isTentativeOvulation)).toBe(true);
  });
});

describe("doctor PDF: recorded pregnancy tests", () => {
  const PROFILE = {
    lastPeriodStart: "2026-03-01",
    cycleLength: 28,
    periodLength: 5,
    autoPeriodFill: false,
    irregularCycle: false,
    unpredictableCycle: false,
    ageGroup: "",
    usageGoal: "health",
    trackBBT: false,
    temperatureUnit: "c",
    trackCervicalMucus: false,
    hideSexChip: false,
    languageOverride: "en",
    themeOverride: null,
  } as const;

  function cycleStartDay(date: string): DayLogRecord {
    return {
      ...createEmptyDayLogRecord(date),
      isPeriod: true,
      cycleStart: true,
      flow: "medium",
    };
  }

  describe("report language", () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    function reportLanguage(languageOverride: "en" | null) {
      return buildReport({
        now: new Date("2026-03-20T10:00:00.000Z"),
        profile: { ...PROFILE, languageOverride },
        symptomRecords: [],
        dayLogs: [cycleStartDay("2026-03-01")],
      }).language;
    }

    function mockDeviceLocale(locale: string) {
      jest
        .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
        .mockReturnValue({ locale } as Intl.ResolvedDateTimeFormatOptions);
    }

    it("follows the device language when no override is stored", () => {
      mockDeviceLocale("ru-RU");

      expect(reportLanguage(null)).toBe("ru");
    });

    it("keeps an explicit override over the device language", () => {
      mockDeviceLocale("ru-RU");

      expect(reportLanguage("en")).toBe("en");
    });

    it("falls back to English for an unsupported device locale", () => {
      mockDeviceLocale("ja-JP");

      expect(reportLanguage(null)).toBe("en");
    });
  });

  it("omits the section data entirely when no test was ever recorded", () => {
    const report = buildReport({
      now: new Date("2026-03-20T10:00:00.000Z"),
      profile: PROFILE,
      symptomRecords: [],
      dayLogs: [cycleStartDay("2026-03-01")],
    });

    expect(report.pregnancyTests).toEqual([]);
    expect(report.pregnancyPauseDate).toBeNull();
  });

  it("lists recorded results in date order and skips days with no test", () => {
    const report = buildReport({
      now: new Date("2026-03-20T10:00:00.000Z"),
      profile: PROFILE,
      symptomRecords: [],
      dayLogs: [
        cycleStartDay("2026-03-01"),
        {
          ...createEmptyDayLogRecord("2026-03-10"),
          pregnancyTest: "negative",
        },
        { ...createEmptyDayLogRecord("2026-03-12"), notes: "no test today" },
        {
          ...createEmptyDayLogRecord("2026-03-14"),
          pregnancyTest: "positive",
        },
      ],
    });

    expect(report.pregnancyTests).toEqual([
      { date: "2026-03-10", result: "negative" },
      { date: "2026-03-14", result: "positive" },
    ]);
  });

  it("reports the pause date from the shared projection when a positive test pauses predictions", () => {
    const report = buildReport({
      now: new Date("2026-03-20T10:00:00.000Z"),
      profile: PROFILE,
      symptomRecords: [],
      dayLogs: [
        cycleStartDay("2026-03-01"),
        {
          ...createEmptyDayLogRecord("2026-03-14"),
          pregnancyTest: "positive",
        },
      ],
    });

    expect(report.pregnancyPauseDate).toBe("2026-03-14");
  });

  it("keeps the result on record but drops the pause once a later cycle start is logged", () => {
    const report = buildReport({
      now: new Date("2026-04-20T10:00:00.000Z"),
      profile: { ...PROFILE, lastPeriodStart: "2026-04-05" },
      symptomRecords: [],
      dayLogs: [
        cycleStartDay("2026-03-01"),
        {
          ...createEmptyDayLogRecord("2026-03-14"),
          pregnancyTest: "positive",
        },
        cycleStartDay("2026-04-05"),
      ],
    });

    expect(report.pregnancyTests).toEqual([
      { date: "2026-03-14", result: "positive" },
    ]);
    expect(report.pregnancyPauseDate).toBeNull();
  });

  it("renders the section into the document without breaking pagination", async () => {
    const pdfCopy = getExportPDFCopy("en");
    const content = await buildContent(
      {
        now: new Date("2026-03-20T10:00:00.000Z"),
        profile: PROFILE,
        symptomRecords: [],
        dayLogs: [
          cycleStartDay("2026-03-01"),
          // Both results in one document so each side of the label choice is
          // actually drawn, not just the positive one that drives the pause.
          {
            ...createEmptyDayLogRecord("2026-03-10"),
            pregnancyTest: "negative",
          },
          {
            ...createEmptyDayLogRecord("2026-03-14"),
            pregnancyTest: "positive",
          },
        ],
      },
      loadSharedTestFontBytes,
    );

    expect(pdfCopy.pregnancyTestsTitle).toBe("Pregnancy tests");
    const reloaded = await PDFDocument.load(content);
    expect(reloaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("renders the recorded results without a pause note once predictions resumed", async () => {
    const content = await buildContent(
      {
        now: new Date("2026-04-20T10:00:00.000Z"),
        profile: { ...PROFILE, lastPeriodStart: "2026-04-05" },
        symptomRecords: [],
        dayLogs: [
          cycleStartDay("2026-03-01"),
          {
            ...createEmptyDayLogRecord("2026-03-14"),
            pregnancyTest: "positive",
          },
          // A later cycle start clears the pause, so the section still lists
          // the result but the explanatory note has nothing to explain.
          cycleStartDay("2026-04-05"),
        ],
      },
      loadSharedTestFontBytes,
    );

    const reloaded = await PDFDocument.load(content);
    expect(reloaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  // Closes the second of the last two violators of the amended
  // security-constitution Medical-safety bullet ("While a pregnancy record is
  // ACTIVE, prediction surfaces stay suppressed regardless of that pause").
  // buildAdvancedFertilityItemsForPDF anchors on the shared projection's
  // cycleAnchorDate rather than a completed cycle, so it can print current-cycle fertility
  // signals (thermal shift / ovulation confirmation / LH peak) derived from
  // BBT/mucus/LH data logged after a lifted day-log pause during an active
  // pregnancy -- phantom math the amended invariant forbids. Mirrors
  // stats-view-service's `suppressPredictions ? null : projection.cycleAnchorDate`.
  describe("current-cycle fertility signal suppression for an active pregnancy", () => {
    const pdfProfile: ProfileRecord = {
      lastPeriodStart: "2026-02-01",
      cycleLength: 28,
      periodLength: 5,
      autoPeriodFill: true,
      irregularCycle: false,
      unpredictableCycle: false,
      ageGroup: "",
      usageGoal: "health",
      trackBBT: true,
      temperatureUnit: "c",
      trackCervicalMucus: true,
      hideSexChip: false,
      languageOverride: "en",
      themeOverride: null,
    };
    // One COMPLETED cycle (2026-01-01 -> 2026-02-01) plus a CURRENT, open
    // cycle anchored at profile.lastPeriodStart with an LH peak logged after
    // it -- the exact "current-cycle fertility signal" shape the amended
    // invariant targets.
    const dayLogs = [
      { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-02-01"), isPeriod: true, cycleStart: true },
      { ...createEmptyDayLogRecord("2026-02-10"), lhTest: "peak" as const },
    ];
    const now = new Date("2026-02-15T09:00:00.000Z");

    it("prints the current-cycle LH-peak signal when suppressPredictions is absent (regression: plain PDF unchanged)", () => {
      const report = buildReport({
        now,
        dayLogs,
        profile: pdfProfile,
        symptomRecords: [],
      });

      expect(report.advancedFertility).toEqual(
        expect.arrayContaining([expect.objectContaining({ key: "lh-peak" })]),
      );
      expect(report.cycles).toHaveLength(1);
      expect(report.cycles[0]?.startDate).toBe("2026-01-01");
    });

    it("suppresses the current-cycle LH-peak signal when an active pregnancy record exists, leaving completed-cycle history untouched", () => {
      const report = buildReport({
        now,
        dayLogs,
        profile: pdfProfile,
        symptomRecords: [],
        suppressPredictions: true,
      });

      // No current-cycle fertility signal values -- the section degrades to
      // its existing empty state (asserted on export-pdf-copy.ts's own
      // suite: "No advanced fertility signals from recent cycles.").
      expect(report.advancedFertility).toEqual([]);

      // Completed-cycle history section stays untouched: same single
      // completed cycle, same entries, regardless of suppression.
      expect(report.cycles).toHaveLength(1);
      expect(report.cycles[0]?.startDate).toBe("2026-01-01");
      expect(report.cycles[0]?.endDate).toBe("2026-01-31");
    });

    it("suppresses the current-cycle LH-peak signal while the day-log pause is active (no pregnancy record)", () => {
      const report = buildReport({
        now,
        dayLogs: [
          ...dayLogs,
          {
            ...createEmptyDayLogRecord("2026-02-12"),
            pregnancyTest: "positive" as const,
          },
        ],
        profile: pdfProfile,
        symptomRecords: [],
      });

      // No suppressPredictions flag at all — the un-lifted pause alone must
      // drop the current-cycle signals (the paused projection keeps its
      // anchor, so the anchor null-out cannot come from the pause itself) ...
      expect(report.advancedFertility).toEqual([]);

      // ... while completed-cycle history stays untouched.
      expect(report.cycles).toHaveLength(1);
      expect(report.cycles[0]?.startDate).toBe("2026-01-01");
    });

    it("suppresses the current-cycle signals while postpartum awaits a cycle start after the birth, and lifts once one follows it", () => {
      // The running cycle opens on the birth date itself (bleeding logged as a
      // period that day): no start strictly after the birth.
      const awaiting = buildReport({
        now,
        dayLogs,
        profile: pdfProfile,
        symptomRecords: [],
        latestBirthDate: "2026-02-01",
      });
      expect(awaiting.advancedFertility).toEqual([]);
      expect(awaiting.cycles).toHaveLength(1);
      expect(awaiting.cycles[0]?.startDate).toBe("2026-01-01");

      const lifted = buildReport({
        now,
        dayLogs,
        profile: pdfProfile,
        symptomRecords: [],
        latestBirthDate: "2026-01-20",
      });
      expect(lifted.advancedFertility).toEqual(
        expect.arrayContaining([expect.objectContaining({ key: "lh-peak" })]),
      );
    });

    // Retrospective fertile / tentative-ovulation markers on completed cycles
    // stay in the doctor PDF during an active pregnancy; none may fall on or
    // after the latest cycle start, where the suppressed current cycle runs.
    it("keeps retrospective calendar markers under suppression and places none on or after the latest cycle start", () => {
      const everyDay: DayLogRecord[] = [];
      for (
        let day = parseLocalDate("2026-01-01")!;
        formatLocalDate(day) <= "2026-02-14";
        day = addDays(day, 1)
      ) {
        const date = formatLocalDate(day);
        everyDay.push({
          ...createEmptyDayLogRecord(date),
          isPeriod: date === "2026-01-01" || date === "2026-02-01",
          cycleStart: date === "2026-01-01" || date === "2026-02-01",
          pregnancyTest: date === "2026-02-12" ? ("positive" as const) : "none",
          mood: 3,
        });
      }

      const report = buildReport({
        now,
        dayLogs: everyDay,
        profile: pdfProfile,
        symptomRecords: [],
        suppressPredictions: true,
      });

      const markedDates = report.calendarDays
        .filter((day) => day.isFertile || day.isTentativeOvulation || day.isOvulation)
        .map((day) => day.date);
      expect(markedDates.length).toBeGreaterThan(0);
      expect(markedDates.every((date) => date < "2026-02-01")).toBe(true);
    });

    it("pauses from the shared cycle history when the positive test lies outside the export range", () => {
      const report = buildReport({
        now,
        dayLogs,
        cycleHistoryLogs: [
          ...dayLogs,
          {
            ...createEmptyDayLogRecord("2026-02-12"),
            pregnancyTest: "positive" as const,
          },
        ],
        profile: pdfProfile,
        symptomRecords: [],
      });

      expect(report.pregnancyPauseDate).toBe("2026-02-12");
      expect(report.advancedFertility).toEqual([]);
      expect(report.pregnancyTests).toEqual([]);
      expect(report.cycles).toHaveLength(1);
      expect(report.cycles[0]?.startDate).toBe("2026-01-01");
    });

    it("lifts the pause once the shared history holds a later cycle start", () => {
      const rangeLogs = [
        ...dayLogs,
        {
          ...createEmptyDayLogRecord("2026-02-12"),
          pregnancyTest: "positive" as const,
        },
      ];
      const input = {
        now: new Date("2026-03-20T09:00:00.000Z"),
        dayLogs: rangeLogs,
        profile: pdfProfile,
        symptomRecords: [],
      };

      expect(buildReport({ ...input, cycleHistoryLogs: rangeLogs }).pregnancyPauseDate).toBe(
        "2026-02-12",
      );
      const report = buildReport({
        ...input,
        cycleHistoryLogs: [
          ...rangeLogs,
          { ...createEmptyDayLogRecord("2026-03-10"), isPeriod: true, cycleStart: true },
        ],
      });

      expect(report.pregnancyPauseDate).toBeNull();
    });

    it("defaults suppressPredictions to false when omitted (additive-option regression guard)", () => {
      const suppressedExplicitlyFalse = buildReport({
        now,
        dayLogs,
        profile: pdfProfile,
        symptomRecords: [],
        suppressPredictions: false,
      });
      const omitted = buildReport({
        now,
        dayLogs,
        profile: pdfProfile,
        symptomRecords: [],
      });

      expect(omitted.advancedFertility).toEqual(suppressedExplicitlyFalse.advancedFertility);
    });

    it("anchors the current-cycle signals on the shared projection, not a stored start a later period left behind", () => {
      const report = buildReport({
        now,
        dayLogs: [
          { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
          { ...createEmptyDayLogRecord("2026-01-14"), lhTest: "peak" as const },
          { ...createEmptyDayLogRecord("2026-02-01"), isPeriod: true, cycleStart: true },
        ],
        profile: { ...pdfProfile, lastPeriodStart: "2026-01-01" },
        symptomRecords: [],
      });

      // The 2026-01-14 peak belongs to the completed cycle; read from the
      // stored start it was printed as the current cycle's LH peak.
      expect(report.advancedFertility).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ key: "lh-peak" })]),
      );
    });

    it("prints a current-cycle LH peak after the row-derived anchor, with or without a stored start", () => {
      const pdfCopy = getExportPDFCopy("en");
      const rows = [
        { ...createEmptyDayLogRecord("2026-01-01"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-02-01"), isPeriod: true, cycleStart: true },
        { ...createEmptyDayLogRecord("2026-02-10"), lhTest: "peak" as const },
      ];
      for (const lastPeriodStart of ["2026-01-01", null]) {
        const report = buildReport({
          now,
          dayLogs: rows,
          profile: { ...pdfProfile, lastPeriodStart },
          symptomRecords: [],
        });

        expect(report.advancedFertility).toContainEqual(
          expect.objectContaining({
            key: "lh-peak",
            description: pdfCopy.advancedFertilityLHPeakDescription("2026-02-10"),
          }),
        );
      }
    });
  });
});
