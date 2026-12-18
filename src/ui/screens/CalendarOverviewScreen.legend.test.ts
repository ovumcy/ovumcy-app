import { getCalendarCopy } from "../../i18n/calendar-copy";
import type { CalendarViewData } from "../../services/calendar-view-service";
import { buildLegendEntries } from "./CalendarOverviewScreen";

function viewDataFor(language: string, stateKeys: string[]): CalendarViewData {
  const copy = getCalendarCopy(language);
  return {
    days: stateKeys.map((stateKey, index) => ({
      stateKey,
      hasData: index === 0,
      hasSex: index === 0,
    })),
    legend: { ...copy.legend, guide: copy.legendGuide },
    legendShort: { ...copy.legendShort },
  } as unknown as CalendarViewData;
}

const allStates = [
  "period",
  "predicted",
  "pre_fertile",
  "fertility_edge",
  "fertility_peak",
  "ovulation",
  "ovulation_tentative",
];

describe("buildLegendEntries", () => {
  it("shows short captions, marks every estimate with ≈ and keeps the full wording as the label", () => {
    const entries = buildLegendEntries(viewDataFor("en", allStates));

    expect(entries.map((entry) => [entry.kind, entry.caption, entry.label])).toEqual([
      ["period", "Period", "Logged period"],
      ["predicted", "Cycle start ≈", "Predicted period"],
      ["pre_fertile", "Before the window ≈", "Before the fertile window (estimate)"],
      ["fertility_edge", "Fertile window ≈", "Fertile window (estimate)"],
      ["fertility_peak", "Before ovulation ≈", "Days before ovulation (estimate)"],
      ["ovulation", "Ovulation ≈", "Ovulation day (estimate)"],
      [
        "ovulation_tentative",
        "Ovulation ≈ · dash: not yet confirmed",
        "Possible ovulation day",
      ],
      ["logged", "Logged", "Logged entry"],
      ["sex", "Intimacy logged", "Intimacy logged"],
    ]);
  });

  it("explains only the states the month paints", () => {
    const entries = buildLegendEntries(viewDataFor("ru", ["neutral", "period"]));

    expect(entries.map((entry) => entry.caption)).toEqual([
      "Месячные",
      "Есть запись",
      "Секс",
    ]);
  });

  it.each(["en", "de", "fr", "es", "it", "da", "ms"])(
    "speaks the ovulation day as an estimate in %s, like the other estimated entries",
    (language) => {
      const { legend } = getCalendarCopy(language);
      const estimateSuffix = /\([^)]+\)$/.exec(legend.fertilityEdge)?.[0];
      expect(estimateSuffix).toBeDefined();
      expect(legend.ovulation.endsWith(estimateSuffix as string)).toBe(true);
    },
  );

  it("speaks the ovulation day as an estimate in ru", () => {
    expect(getCalendarCopy("ru").legend.ovulation).toMatch(/^Предполагаемая/);
  });

  it.each(["en", "ru", "de", "fr", "es", "it", "da", "ms"])(
    "has a non-empty short caption for every legend entry in %s",
    (language) => {
      const { legendShort } = getCalendarCopy(language);
      for (const value of Object.values(legendShort)) {
        expect(value.trim().length).toBeGreaterThan(0);
      }
    },
  );
});
