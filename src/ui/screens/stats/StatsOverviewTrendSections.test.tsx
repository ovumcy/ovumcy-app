import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

import type { StatsViewData } from "../../../services/stats-view-service";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { lightColors } from "../../theme/tokens";
import { writeBBTOverlayPreference } from "./bbt-overlay-preference";
import { StatsOverviewTrendSections } from "./StatsOverviewTrendSections";
import { createStatsOverviewStyles } from "./stats-overview-styles";

const previousCycle = {
  toggleLabel: "Show the previous cycle",
  note: "Not a forecast.",
  label: "Previous cycle",
};

function trend(
  overrides: Partial<NonNullable<StatsViewData["bbtTrend"]>> = {},
): StatsViewData {
  return {
    bbtTrend: {
      title: "BBT trend",
      caption: "Caption",
      tableLabel: "Readings as a table",
      unitLabel: "°C",
      valueSuffix: "°C",
      points: [
        { key: "2026-03-14", label: "Mar 14", value: 36.5, displayValue: "36.50 °C", excludedReason: null, previousValue: 36.2, measurementNote: null },
        { key: "2026-03-15", label: "Mar 15", value: 36.45, displayValue: "36.45 °C", excludedReason: null, previousValue: null, measurementNote: null },
      ],
      excludedNote: null,
      coverlineValue: null,
      coverlineLabel: "Coverline",
      probableOvulationLabel: null,
      shiftRuleNote: null,
      trimTrailingZeros: false,
      previousCycle,
      ...overrides,
    },
  } as unknown as StatsViewData;
}

async function renderTrend(viewData: StatsViewData) {
  await render(
    <AppPreferencesTestProvider>
      <StatsOverviewTrendSections
        chartWidth="100%"
        pairWidth="100%"
        styles={createStatsOverviewStyles(lightColors)}
        viewData={viewData}
      />
    </AppPreferencesTestProvider>,
  );
  // The chart draws once it knows its width.
  for (const id of ["stats-bbt-chart", "stats-trend-chart"]) {
    const chart = screen.queryByTestId(id);
    if (chart) {
      await fireEvent(chart, "layout", {
        nativeEvent: { layout: { height: 200, width: 340, x: 0, y: 0 } },
      });
    }
  }
}

describe("BBT chart options (ovumcy-web WEB-578 unit 6)", () => {
  beforeEach(() => {
    writeBBTOverlayPreference(false);
  });

  it("keeps the previous-cycle overlay off until switched on, then marks only the days it has a reading for", async () => {
    await renderTrend(trend());

    expect(screen.getByText("Show the previous cycle")).toBeTruthy();
    expect(screen.getByText("Not a forecast.")).toBeTruthy();
    expect(screen.queryByTestId("line-overlay-2026-03-14")).toBeNull();
    expect(screen.queryByLabelText(/Previous cycle:/)).toBeNull();

    await fireEvent.press(screen.getByTestId("stats-bbt-overlay-toggle"));

    expect(screen.getByTestId("line-overlay-2026-03-14")).toBeTruthy();
    expect(screen.queryByTestId("line-overlay-2026-03-15")).toBeNull();
    expect(
      screen.getByLabelText(/Mar 14: 36\.5 °C, Previous cycle: 36\.2 °C\. Mar 15: 36\.45 °C$/),
    ).toBeTruthy();
  });

  it("remembers the switch for the running app", async () => {
    await renderTrend(trend());
    await fireEvent.press(screen.getByTestId("stats-bbt-overlay-toggle"));
    await screen.unmount();

    await renderTrend(trend());
    expect(screen.getByTestId("line-overlay-2026-03-14")).toBeTruthy();
  });

  it("offers no switch and draws no overlay without a previous cycle", async () => {
    writeBBTOverlayPreference(true);
    await renderTrend(trend({ previousCycle: null }));

    expect(screen.queryByTestId("stats-bbt-overlay-toggle")).toBeNull();
    expect(screen.queryByTestId("line-overlay-2026-03-14")).toBeNull();
  });

  it("lists the readings as a table behind a disclosure, bracketing a left-out one", async () => {
    await renderTrend(
      trend({
        points: [
          { key: "a", label: "Mar 14", value: 97.6, displayValue: "97.6 °F", excludedReason: null, previousValue: null, measurementNote: null },
          { key: "b", label: "Mar 15", value: 97.61, displayValue: "[97.61 °F]", excludedReason: "illness", previousValue: null, measurementNote: null },
        ],
      }),
    );

    const toggle = screen.getByTestId("stats-bbt-table-toggle");
    expect(toggle.props.accessibilityState).toEqual(
      expect.objectContaining({ expanded: false }),
    );
    expect(screen.queryByTestId("stats-bbt-table")).toBeNull();
    // A left-out reading is drawn as "[○]" with the line broken around it.
    expect(screen.getByTestId("line-point-b")).toBeTruthy();

    await fireEvent.press(toggle);

    expect(screen.getByText("97.6 °F")).toBeTruthy();
    expect(screen.getByText("[97.61 °F]")).toBeTruthy();
  });
});

describe("Cycle length chart", () => {
  it("prints the range and median subtitle, each value above its point, and the average in the legend", async () => {
    await renderTrend({
      trendChart: {
        title: "Cycle length",
        subtitle: "Your cycles: 28 to 30 days · Median 29 d",
        averageValue: "29 d",
        medianValue: "29 d",
        legendActualLabel: "Actual",
        legendAverageLabel: "Average · 29 d",
        baselineLabel: "Average",
        baselineValue: 29,
        points: [
          { key: "c1", label: "Jan 1", value: 30 },
          { key: "c2", label: "Jan 31", value: 28 },
          { key: "c3", label: "Feb 28", value: 29 },
        ],
        valueSuffix: "d",
        emptyLabel: "No data",
        tableLabel: "Cycle lengths as a table",
      },
    } as unknown as StatsViewData);

    expect(screen.getByTestId("stats-trend-subtitle")).toHaveTextContent(
      "Your cycles: 28 to 30 days · Median 29 d",
    );
    expect(screen.getByText("Average · 29 d")).toBeTruthy();
    expect(screen.getByTestId("stats-trend-chart").props.accessibilityLabel).toContain(
      "Average: 29",
    );
    expect(screen.getByTestId("line-value-c3")).toBeTruthy();
    expect(screen.getByTestId("stats-trend-chart-baseline")).toBeTruthy();
  });

  it("lists the cycle lengths as a table behind a disclosure, as the BBT chart does", async () => {
    await renderTrend({
      trendChart: {
        title: "Cycle length",
        subtitle: "-",
        averageValue: "-",
        medianValue: "-",
        legendActualLabel: "Actual",
        legendAverageLabel: "Average",
        baselineLabel: "Average",
        baselineValue: null,
        points: [
          { key: "c1", label: "Jan 1", value: 30 },
          { key: "c2", label: "Jan 31", value: 28 },
        ],
        valueSuffix: "d",
        emptyLabel: "No data",
        tableLabel: "Cycle lengths as a table",
      },
    } as unknown as StatsViewData);

    const toggle = screen.getByTestId("stats-trend-table-toggle");
    expect(screen.getByText("Cycle lengths as a table")).toBeTruthy();
    expect(toggle.props.accessibilityState).toEqual(
      expect.objectContaining({ expanded: false }),
    );
    expect(screen.queryByTestId("stats-trend-table")).toBeNull();

    await fireEvent.press(toggle);

    expect(screen.getByTestId("stats-trend-table")).toBeTruthy();
    expect(screen.getByLabelText("Jan 1: 30 d")).toBeTruthy();
    expect(screen.getByText("28 d")).toBeTruthy();

    await fireEvent.press(toggle);
    expect(screen.queryByTestId("stats-trend-table")).toBeNull();
  });

  it("says so instead of drawing an empty chart", async () => {
    await renderTrend({
      trendChart: {
        title: "Cycle length",
        subtitle: "-",
        averageValue: "-",
        medianValue: "-",
        legendActualLabel: "Actual",
        legendAverageLabel: "Average",
        baselineLabel: "Average",
        baselineValue: null,
        points: [],
        valueSuffix: "d",
        emptyLabel: "No cycle data yet",
      },
    } as unknown as StatsViewData);

    expect(screen.getByText("No cycle data yet")).toBeTruthy();
    expect(screen.queryByText("Actual")).toBeNull();
    expect(screen.queryByTestId("stats-trend-table-toggle")).toBeNull();
  });
});

describe("BBT reading floor hint", () => {
  it("shows the hint card in place of the chart below five readings", async () => {
    await renderTrend({
      bbtReadingsHint: { title: "BBT trend", message: "Needs 5 readings." },
    } as unknown as StatsViewData);

    expect(screen.getByTestId("stats-bbt-readings-hint")).toBeTruthy();
    expect(screen.getByText("Needs 5 readings.")).toBeTruthy();
    expect(screen.queryByTestId("stats-bbt-overlay-toggle")).toBeNull();
  });
});

describe("BBT measurement notes (ovumcy-web WEB-578 unit 9)", () => {
  // Web TestStatsPageNotesAReadingFarFromTheUsualTimeAndANewThermometer, the
  // app's rendering: a line under the chart and the same note in the label.
  it("lists a noted reading under the chart and in the chart label, and nothing for the others", async () => {
    await renderTrend(
      trend({
        points: [
          { key: "2026-03-14", label: "Mar 14", value: 36.5, displayValue: "36.50 °C", excludedReason: null, previousValue: null, measurementNote: null },
          {
            key: "2026-03-15",
            label: "Mar 15",
            value: 36.45,
            displayValue: "[36.45 °C]",
            excludedReason: "excluded by you",
            previousValue: null,
            measurementNote: "measured at 09:30, usual 06:45; new thermometer",
          },
        ],
      }),
    );

    expect(screen.getByTestId("stats-bbt-measurement-note-2026-03-15")).toHaveTextContent(
      "Mar 15: measured at 09:30, usual 06:45; new thermometer",
    );
    expect(screen.queryByTestId("stats-bbt-measurement-note-2026-03-14")).toBeNull();
    expect(
      screen.getByLabelText(
        /Mar 14: 36\.5 °C\. Mar 15: \[36\.45 °C\] \(excluded by you\) \(measured at 09:30, usual 06:45; new thermometer\)$/,
      ),
    ).toBeTruthy();
  });
});
