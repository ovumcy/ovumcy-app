import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { createEmptyDayLogRecord } from "../../../models/day-log";
import type { CompletedCycleSummary } from "../../../models/stats";
import { buildStatsCycleStack } from "../../../services/stats-cycle-stack-service";
import type { StatsViewData } from "../../../services/stats-view-service";
import { lightColors } from "../../theme/tokens";
import { StatsOverviewCycleStackSection } from "./StatsOverviewCycleStackSection";
import { createStatsOverviewStyles } from "./stats-overview-styles";

let mockWidth = 800;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: 1, height: 1200, scale: 2, width: mockWidth }),
}));

function cycle(startDate: string, cycleLength: number): CompletedCycleSummary {
  return {
    startDate,
    nextStartDate: startDate,
    cycleLength,
    periodLength: 5,
    observedPeriodLength: 5,
    factorKeys: [],
    comparisonKind: "variable",
  };
}

function viewDataFor(
  overrides: Partial<Parameters<typeof buildStatsCycleStack>[0]> = {},
): StatsViewData {
  const cycleStack = buildStatsCycleStack({
    completedCycles: [
      cycle("2026-01-01", 28),
      cycle("2026-01-29", 28),
      cycle("2026-02-26", 70),
    ],
    records: [{ ...createEmptyDayLogRecord("2026-01-03"), isPeriod: true }],
    locale: "en",
    lutealPhase: 14,
    showHistoricalPhases: true,
    predictionsSuppressed: false,
    noShiftStarts: new Set(["2026-01-01"]),
    formatDate: (value) => `on ${value}`,
    predictionDisclaimer: "Estimates only.",
    ...overrides,
  });
  return { cycleStack } as StatsViewData;
}

function fillOf(testID: string) {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style)?.backgroundColor;
}

describe("StatsOverviewCycleStackSection", () => {
  const styles = createStatsOverviewStyles(lightColors);

  beforeEach(() => {
    mockWidth = 800;
  });

  it("exposes each row as one element carrying the row in words", async () => {
    await render(<StatsOverviewCycleStackSection styles={styles} viewData={viewDataFor()} />);

    const rows = screen.getAllByTestId("stats-cycle-stack-row");
    expect(rows).toHaveLength(3);
    expect(rows[0]!.props.accessible).toBe(true);
    expect(rows[0]!.props.accessibilityLabel).toBe(
      "Cycle starting on 2026-01-01. Length: 28 d. Period: 5 d. Days with an entry: 1. " +
        "Temperatures were recorded on most days of this cycle and show no confirmed shift.",
    );
    expect(screen.getByTestId("stats-cycle-stack").props.accessibilityLabel).toBeUndefined();
  });

  it("paints the phase colours, the tag and the notes the view data names", async () => {
    await render(<StatsOverviewCycleStackSection styles={styles} viewData={viewDataFor()} />);

    // The no-shift row draws recorded days only; the other row draws phases.
    expect(fillOf("stats-cycle-stack-day-2026-01-01-1")).toBe(lightColors.ribbonMenstrual);
    expect(fillOf("stats-cycle-stack-day-2026-01-01-8")).toBe("rgba(80, 136, 200, 0.35)");
    expect(fillOf("stats-cycle-stack-day-2026-01-29-8")).toBe(lightColors.ribbonFollicular);
    expect(fillOf("stats-cycle-stack-day-2026-01-29-14")).toBe(lightColors.ribbonOvulation);
    expect(fillOf("stats-cycle-stack-day-2026-01-29-15")).toBe(lightColors.ribbonLuteal);
    expect(screen.getByTestId("stats-cycle-stack-no-shift-tag").props.children).toBe("no shift");
    expect(screen.getByTestId("stats-cycle-stack-no-shift-note")).toBeTruthy();
    expect(screen.getByTestId("stats-cycle-stack-truncated-note")).toBeTruthy();
    expect(screen.getAllByTestId("stats-cycle-stack-truncated-cap")).toHaveLength(1);
    expect(screen.getByTestId("stats-cycle-stack-estimate")).toBeTruthy();
    expect(screen.getByTestId("stats-cycle-stack-count").props.children).toBe(
      "Showing 3 of 3 completed cycles.",
    );
    expect(screen.queryByTestId("stats-cycle-stack-hidden-note")).toBeNull();
  });

  it("draws the fertile run in one tone, the peak day included", async () => {
    await render(<StatsOverviewCycleStackSection styles={styles} viewData={viewDataFor()} />);

    for (const day of [9, 13, 14]) {
      expect(
        StyleSheet.flatten(
          screen.getByTestId(`stats-cycle-stack-fertile-2026-01-29-${String(day)}`).props.style,
        )?.backgroundColor,
      ).toBe(lightColors.ribbonFertile);
    }
    expect(screen.queryByTestId("stats-cycle-stack-fertile-2026-01-29-8")).toBeNull();
    // The no-shift row names no fertile window.
    expect(screen.queryByTestId("stats-cycle-stack-fertile-2026-01-01-9")).toBeNull();
  });

  it("keys the legend to the drawn layers", async () => {
    const { rerender } = await render(
      <StatsOverviewCycleStackSection styles={styles} viewData={viewDataFor()} />,
    );
    expect(screen.getByTestId("stats-cycle-stack-legend-fertile")).toBeTruthy();
    expect(screen.getByTestId("stats-cycle-stack-legend-luteal")).toBeTruthy();
    expect(screen.queryByTestId("stats-cycle-stack-legend-other")).toBeNull();

    await rerender(
      <StatsOverviewCycleStackSection
        styles={styles}
        viewData={viewDataFor({ predictionsSuppressed: true })}
      />,
    );
    expect(screen.getByTestId("stats-cycle-stack-legend-other")).toBeTruthy();
    expect(screen.queryByTestId("stats-cycle-stack-legend-fertile")).toBeNull();
    expect(screen.queryByTestId("stats-cycle-stack-estimate")).toBeNull();
  });

  it("shortens the cells on a phone-width screen", async () => {
    const { rerender } = await render(
      <StatsOverviewCycleStackSection styles={styles} viewData={viewDataFor()} />,
    );
    const cellsHeight = () =>
      StyleSheet.flatten(
        screen.getByTestId("stats-cycle-stack-day-2026-01-01-1").parent!.props.style,
      )?.height;
    expect(cellsHeight()).toBe(36);

    mockWidth = 360;
    await rerender(<StatsOverviewCycleStackSection styles={styles} viewData={viewDataFor()} />);
    expect(cellsHeight()).toBe(26);
  });

  it("caps the row's chrome text at the dense tier and renders nothing without a stack", async () => {
    const { rerender } = await render(
      <StatsOverviewCycleStackSection styles={styles} viewData={viewDataFor()} />,
    );
    expect(screen.getAllByTestId("stats-cycle-stack-length")[0]!.props.maxFontSizeMultiplier).toBe(
      1.3,
    );
    expect(screen.getAllByTestId("stats-cycle-stack-date")[0]!.props.maxFontSizeMultiplier).toBe(
      1.3,
    );

    await rerender(
      <StatsOverviewCycleStackSection styles={styles} viewData={{} as StatsViewData} />,
    );
    expect(screen.queryByTestId("stats-cycle-stack")).toBeNull();
  });
});
