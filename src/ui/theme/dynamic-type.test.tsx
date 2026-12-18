import { fireEvent, render, screen } from "@testing-library/react-native";

import type { CalendarDayCellViewData } from "../../services/calendar-view-service";
import type { DashboardCycleHeroViewData } from "../../services/dashboard-view-service";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { CalendarMonthGrid } from "../components/CalendarMonthGrid";
import { StatsLineChart } from "../components/StatsLineChart";
import { DashboardCycleHero } from "../screens/dashboard/DashboardCycleHero";
import { ContractionTimerFlowScreen } from "../screens/pregnancy/ContractionTimerFlowScreen";
import { KickCounterFlowScreen } from "../screens/pregnancy/KickCounterFlowScreen";
import { createPregnancyRecord } from "../../models/pregnancy";
import { buildKickCounterViewData } from "../../services/kick-counter-service";
import {
  buildContractionSessionHistoryViewData,
  buildContractionTimerViewData,
  createContractionSession,
} from "../../services/contraction-timer-service";
import { fontScale } from "./tokens";

/**
 * Dynamic Type policy pin.
 *
 * OS font scaling is never switched off in this app: `allowFontScaling` stays
 * at its React Native default everywhere, so body copy grows with the user's
 * system setting without limit. The exception is fixed-geometry surfaces — the
 * calendar month grid, the dashboard cycle hero — whose
 * containers cannot grow with their text. Those cap `maxFontSizeMultiplier`
 * instead, so an enormous system font shrinks-to-fit inside its own cell rather
 * than overlapping a neighbour or breaking the grid.
 *
 * These tests fail the moment a new <Text> lands on one of those surfaces
 * without a cap — which is exactly when the surface silently starts clipping
 * for a large-text user.
 */
function createDay(
  overrides: Partial<CalendarDayCellViewData> & { date: string },
): CalendarDayCellViewData {
  return {
    accessibilityLabel: `${overrides.date}. Logged entry.`,
    label: overrides.date.slice(-2),
    isCurrentMonth: true,
    isToday: false,
    isSelected: false,
    isPeriod: false,
    openEditDirectly: false,
    stateKey: "neutral",
    hasData: false,
    hasSex: false,
    hasOvulationMarker: false,
    hasTentativeOvulationMarker: false,
    ...overrides,
  };
}

const heroViewData: DashboardCycleHeroViewData = {
  state: "regular",
  title: "Cycle day",
  value: "12",
  detail: "of a 28-day cycle",
  caption: "Next period in 16 days",
  dayCaption: "cycle day",
  forecastEyebrow: "Forecast",
  ringScale: null,
  fertileWindowLabel: null,
  fertileSegment: null,
  nextPeriod: null,
  cycleMapLabel: "Cycle map and forecast",
  upcomingOvulationLabel: "Ovulation around 20 March",
  progressPercent: 42,
  currentTone: "follicular",
  showRing: true,
  ribbon: null,
  phaseSegments: [
    { key: "period", startPercent: 0, endPercent: 18, tone: "period" },
    { key: "follicular", startPercent: 18, endPercent: 55, tone: "follicular" },
  ],
  phaseCards: [
    {
      key: "period",
      label: "Period",
      rangeLabel: "Days 1–5",
      tone: "period",
      active: false,
    },
    {
      key: "follicular",
      label: "Follicular phase",
      rangeLabel: "Days 6–13",
      tone: "follicular",
      active: true,
    },
  ],
};

function textNodesWithin(testID: string) {
  return screen
    .getByTestId(testID)
    .queryAll((node) => node.type === "Text");
}

describe("dynamic type on fixed-geometry surfaces", () => {
  it("caps every label in the calendar month grid at the dense tier", async () => {
    await render(
      <AppPreferencesTestProvider>
        <CalendarMonthGrid
          days={[
            createDay({ date: "2026-03-16", isToday: true, hasData: true }),
            createDay({ date: "2026-03-17", hasSex: true }),
            createDay({ date: "2026-03-18", stateKey: "ovulation" }),
            createDay({ date: "2026-03-19", isSelected: true }),
            createDay({ date: "2026-03-20" }),
            createDay({ date: "2026-03-21" }),
            createDay({ date: "2026-03-22" }),
          ]}
          onSelectDay={() => {}}
          weekdayLabels={["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]}
        />
      </AppPreferencesTestProvider>,
    );

    const capsInGrid = screen.container
      .queryAll((node) => node.type === "Text")
      .map((node) => node.props.maxFontSizeMultiplier);

    expect(capsInGrid.length).toBeGreaterThan(0);
    for (const cap of capsInGrid) {
      expect(cap).toBe(fontScale.dense);
    }
  });

  it("draws the stats line chart labels as fixed-size chart text, never as scaling text", async () => {
    await render(
      <AppPreferencesTestProvider>
        <StatsLineChart
          baselineValue={28}
          emptyLabel="No data yet"
          points={[
            { key: "c1", label: "Cycle 1", value: 27 },
            { key: "c2", label: "Cycle 2", value: 29 },
            { key: "c3", label: "Cycle 3", value: 31 },
          ]}
          testID="stats-chart"
        />
      </AppPreferencesTestProvider>,
    );
    await fireEvent(screen.getByTestId("stats-chart"), "layout", {
      nativeEvent: { layout: { height: 200, width: 320, x: 0, y: 0 } },
    });

    // The chart's numbers are SVG text inside a fixed-height canvas; the
    // values reach a large-text user through the chart's accessibility label.
    expect(textNodesWithin("stats-chart")).toHaveLength(0);
    expect(screen.getByTestId("line-value-c3")).toBeTruthy();
  });

  it("caps the dashboard phase cards at the dense tier", async () => {
    await render(
      <AppPreferencesTestProvider>
        <DashboardCycleHero viewData={heroViewData} />
      </AppPreferencesTestProvider>,
    );

    await fireEvent.press(screen.getByTestId("dashboard-cycle-map-toggle"));
    const caps = textNodesWithin("dashboard-cycle-hero-phase-grid").map(
      (node) => node.props.maxFontSizeMultiplier,
    );

    // A name and a day range per card.
    expect(caps).toHaveLength(heroViewData.phaseCards.length * 2);
    for (const cap of caps) {
      expect(cap).toBe(fontScale.dense);
    }
  });

  it("leaves the hero captions free to scale with the OS setting", async () => {
    await render(
      <AppPreferencesTestProvider>
        <DashboardCycleHero viewData={heroViewData} />
      </AppPreferencesTestProvider>,
    );

    await fireEvent.press(screen.getByTestId("dashboard-cycle-map-toggle"));
    // Captions sit below the fixed ring in a growable column, so they take the
    // user's font size in full — capping them would shrink copy for no reason.
    expect(
      screen.getByTestId("dashboard-cycle-hero-caption").props
        .maxFontSizeMultiplier,
    ).toBeUndefined();
    expect(
      screen.getByTestId("dashboard-cycle-hero-upcoming-ovulation").props
        .maxFontSizeMultiplier,
    ).toBeUndefined();
  });
});

describe("pregnancy counters cap their fixed-geometry figures", () => {
  const activePregnancy = createPregnancyRecord({
    edd: "2026-10-08",
    eddBasis: "lmp",
    lmpDate: "2026-01-01",
    startedAt: "2026-01-05",
  });

  it("caps the kick-counter tap figures", async () => {
    await render(
      <AppPreferencesTestProvider>
        <KickCounterFlowScreen
          language="en"
          viewData={buildKickCounterViewData(
            activePregnancy,
            "2026-08-01",
            [],
            "en",
          )}
          sessionPhase="counting"
          tapCount={7}
          elapsedMinutes={12}
          isSaving={false}
          statusMessage=""
          reminderEnabled={false}
          onTap={() => {}}
          onFinish={() => {}}
          onDiscard={() => {}}
          onDeleteSession={() => {}}
          onReminderToggle={() => {}}
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("kick-counter-tap-count").props.maxFontSizeMultiplier,
    ).toBe(fontScale.dense);
  });

  it("caps the contraction-timer toggle and elapsed figures", async () => {
    const session = createContractionSession(new Date("2026-08-01T10:00:00.000Z"));
    await render(
      <AppPreferencesTestProvider>
        <ContractionTimerFlowScreen
          language="en"
          viewData={buildContractionTimerViewData(
            activePregnancy,
            session,
            new Date("2026-08-01T10:05:00.000Z"),
            "en",
          )}
          historyViewData={buildContractionSessionHistoryViewData([], null, "en")}
          isTiming
          elapsedValue="1:23"
          isSaving={false}
          statusMessage=""
          onToggle={() => {}}
          onFinish={() => {}}
          onDiscard={() => {}}
          onDeleteHistorySession={() => {}}
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("contraction-timer-toggle-label").props.maxFontSizeMultiplier,
    ).toBe(fontScale.dense);
    expect(
      screen.getByTestId("contraction-timer-elapsed").props.maxFontSizeMultiplier,
    ).toBe(fontScale.dense);
  });
});
