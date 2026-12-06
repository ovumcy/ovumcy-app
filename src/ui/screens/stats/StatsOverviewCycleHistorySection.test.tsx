import { render, screen } from "@testing-library/react-native";

import type { StatsViewData } from "../../../services/stats-view-service";
import { lightColors } from "../../theme/tokens";
import { StatsOverviewCycleHistorySection } from "./StatsOverviewCycleHistorySection";
import { createStatsOverviewStyles } from "./stats-overview-styles";

describe("StatsOverviewCycleHistorySection", () => {
  const styles = createStatsOverviewStyles(lightColors);
  const cycleHistory: NonNullable<StatsViewData["cycleHistory"]> = {
    title: "Cycle history",
    subtitle: "Each completed cycle.",
    caption: "Completed cycles.",
    bbtNote: "Read by the chart's check.",
    rows: [
      {
        key: "2026-02-14",
        title: "Start: Feb 14",
        lines: [
          { key: "length", label: "Length", value: "28 d" },
          { key: "luteal", label: "Luteal phase (estimate)", value: "14 d" },
        ],
      },
    ],
  };

  it("renders each row's lines, its spoken summary and the note", async () => {
    await render(
      <StatsOverviewCycleHistorySection
        styles={styles}
        viewData={{ cycleHistory } as StatsViewData}
      />,
    );

    expect(screen.getByText("Cycle history")).toBeTruthy();
    expect(screen.getByTestId("stats-cycle-history-luteal").props.children).toBe("14 d");
    expect(
      screen.getByLabelText("Start: Feb 14. Length: 28 d. Luteal phase (estimate): 14 d"),
    ).toBeTruthy();
    expect(screen.getByText("Read by the chart's check.")).toBeTruthy();
  });

  it("renders no note without one, and nothing without a table", async () => {
    const { bbtNote: _bbtNote, ...withoutNote } = cycleHistory;
    const { rerender } = await render(
      <StatsOverviewCycleHistorySection
        styles={styles}
        viewData={{ cycleHistory: withoutNote } as StatsViewData}
      />,
    );
    expect(screen.queryByText("Read by the chart's check.")).toBeNull();

    await rerender(
      <StatsOverviewCycleHistorySection styles={styles} viewData={{} as StatsViewData} />,
    );
    expect(screen.queryByTestId("stats-cycle-history")).toBeNull();
  });
});
