import * as React from "react";
import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";

import type { StatsViewData } from "../../../services/stats-view-service";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { lightColors } from "../../theme/tokens";
import { StatsOverviewSummarySections } from "./StatsOverviewSummarySections";
import { createStatsOverviewStyles } from "./stats-overview-styles";

const viewData = {
  factorContext: null,
  topCards: [
    { key: "last-cycle-length", title: "Last cycle length", value: "29 d" },
    { key: "current-phase", title: "Current phase", value: "Luteal", description: "Cycle day 20" },
    { key: "prediction-reliability", title: "Prediction reliability", value: "Building pattern" },
  ],
} as unknown as StatsViewData;

async function tileStyles(isWide: boolean) {
  await render(
    <AppPreferencesTestProvider>
      <StatsOverviewSummarySections
        isWide={isWide}
        styles={createStatsOverviewStyles(lightColors)}
        viewData={viewData}
      />
    </AppPreferencesTestProvider>,
  );
  const style = (key: string) =>
    StyleSheet.flatten(screen.getByTestId(`stats-tile-${key}`).props.style);
  return {
    half: style("last-cycle-length"),
    mode: style("current-phase"),
    other: style("prediction-reliability"),
  };
}

describe("StatsOverviewSummarySections tiles", () => {
  it("pairs the length tiles and gives the phase tile the full width on a phone", async () => {
    const { half, mode, other } = await tileStyles(false);

    expect(half.flexBasis).toBe("40%");
    expect(mode.flexBasis).toBe("100%");
    expect(other.flexBasis).toBe("100%");
    expect(other.flexGrow).toBe(1);
  });

  it("fades the phase tile from the selection tint into the card, and only that tile", async () => {
    const { mode } = await tileStyles(false);

    expect(mode.overflow).toBe("hidden");
    expect(
      screen.getAllByTestId("stats-mode-tile-tint", { includeHiddenElements: true }),
    ).toHaveLength(1);
    // The selection tint is painted by the fade alone, no longer as a fill.
    expect(mode.backgroundColor).toBe(lightColors.surface);
    // react-native-svg hands the stops to native as [offset, ARGB int, ...].
    const argb = (hex: string) => (0xff000000 | parseInt(hex.slice(1), 16)) >> 0;
    expect(JSON.stringify(screen.toJSON())).toContain(
      `"gradient":[0,${argb(lightColors.accentSoft)},0.85,${argb(lightColors.surface)}]`,
    );
  });

  it("sets every tile in one row on a wide window, the phase tile widest", async () => {
    const { half, mode, other } = await tileStyles(true);

    expect(half.flexBasis).toBe("26%");
    expect(mode.flexBasis).toBe("36%");
    expect(mode.flexGrow).toBe(1.35);
    expect(other.flexBasis).toBe("100%");
  });
});
