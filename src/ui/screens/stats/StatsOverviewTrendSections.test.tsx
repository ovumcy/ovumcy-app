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
      unitLabel: "°C",
      valueSuffix: "°C",
      points: [
        { key: "2026-03-14", label: "Mar 14", value: 36.5, excludedReason: null, previousValue: 36.2, measurementNote: null },
        { key: "2026-03-15", label: "Mar 15", value: 36.45, excludedReason: null, previousValue: null, measurementNote: null },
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
        colors={lightColors}
        pairWidth="100%"
        styles={createStatsOverviewStyles(lightColors)}
        trendPrimaryWidth="100%"
        trendSecondaryWidth="100%"
        viewData={viewData}
      />
    </AppPreferencesTestProvider>,
  );
}

describe("BBT chart options (ovumcy-web WEB-578 unit 6)", () => {
  beforeEach(() => {
    writeBBTOverlayPreference(false);
  });

  it("keeps the previous-cycle overlay off until switched on, then marks only the days it has a reading for", async () => {
    await renderTrend(trend());

    expect(screen.getByText("Show the previous cycle")).toBeTruthy();
    expect(screen.getByText("Not a forecast.")).toBeTruthy();
    expect(screen.queryByTestId("bar-overlay-2026-03-14")).toBeNull();
    expect(screen.queryByLabelText(/Previous cycle:/)).toBeNull();

    await fireEvent.press(screen.getByTestId("stats-bbt-overlay-toggle"));

    expect(screen.getByTestId("bar-overlay-2026-03-14")).toBeTruthy();
    expect(screen.queryByTestId("bar-overlay-2026-03-15")).toBeNull();
    expect(
      screen.getByLabelText(/Mar 14: 36\.5 °C, Previous cycle: 36\.2 °C\. Mar 15: 36\.45 °C$/),
    ).toBeTruthy();
  });

  it("remembers the switch for the running app", async () => {
    await renderTrend(trend());
    await fireEvent.press(screen.getByTestId("stats-bbt-overlay-toggle"));
    await screen.unmount();

    await renderTrend(trend());
    expect(screen.getByTestId("bar-overlay-2026-03-14")).toBeTruthy();
  });

  it("offers no switch and draws no overlay without a previous cycle", async () => {
    writeBBTOverlayPreference(true);
    await renderTrend(trend({ previousCycle: null }));

    expect(screen.queryByTestId("stats-bbt-overlay-toggle")).toBeNull();
    expect(screen.queryByTestId("bar-overlay-2026-03-14")).toBeNull();
  });

  it("trims trailing zeros in °F and keeps both Celsius decimals", async () => {
    await renderTrend(
      trend({
        unitLabel: "°F",
        valueSuffix: "°F",
        trimTrailingZeros: true,
        points: [
          { key: "a", label: "Mar 14", value: 97.6, excludedReason: null, previousValue: null, measurementNote: null },
          { key: "b", label: "Mar 15", value: 97.61, excludedReason: "illness", previousValue: null, measurementNote: null },
        ],
      }),
    );
    expect(screen.getByText("97.6 °F")).toBeTruthy();
    expect(screen.getByText("[97.61 °F]")).toBeTruthy();
    await screen.unmount();

    await renderTrend(trend());
    expect(screen.getByText("36.50 °C")).toBeTruthy();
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
          { key: "2026-03-14", label: "Mar 14", value: 36.5, excludedReason: null, previousValue: null, measurementNote: null },
          {
            key: "2026-03-15",
            label: "Mar 15",
            value: 36.45,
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
