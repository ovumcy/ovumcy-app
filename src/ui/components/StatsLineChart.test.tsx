import * as React from "react";
import { Platform } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { StatsLineChart, thinIndexes, type StatsLineChartPoint } from "./StatsLineChart";

async function renderChart(
  props: Partial<React.ComponentProps<typeof StatsLineChart>> & {
    points: StatsLineChartPoint[];
  },
  width = 320,
) {
  await render(
    <AppPreferencesTestProvider>
      <StatsLineChart emptyLabel="No data" testID="chart" {...props} />
    </AppPreferencesTestProvider>,
  );
  await fireEvent(screen.getByTestId("chart"), "layout", {
    nativeEvent: { layout: { height: 200, width, x: 0, y: 0 } },
  });
}

// Every string rendered inside the chart, SVG text included.
function chartStrings(): string[] {
  const found: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === "string") {
      found.push(node);
    } else if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (node && typeof node === "object") {
      const content = (node as { props?: { content?: unknown } }).props?.content;
      if (typeof content === "string") {
        found.push(content);
      }
      walk((node as { children?: unknown }).children ?? null);
    }
  };
  walk(screen.toJSON());
  return found;
}

describe("StatsLineChart", () => {
  it("centres a single reading and draws no baseline without one", async () => {
    await renderChart({ points: [{ key: "a", label: "Mar 1", value: 28 }] });

    expect(screen.getByTestId("line-point-a", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("line-value-a", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId("chart-baseline", { includeHiddenElements: true })).toBeNull();
  });

  it("draws the series with the thicker line and larger points of the web chart", async () => {
    await renderChart({
      points: [
        { key: "a", label: "Mar 1", value: 28 },
        { key: "b", label: "Mar 29", value: 30 },
      ],
    });

    const series = screen.getByTestId("chart-series-0", { includeHiddenElements: true });
    expect(series.props.strokeWidth).toBe(2.6);
    const point = screen.getByTestId("line-point-a", { includeHiddenElements: true });
    expect(point.props.r).toBe(5);
  });

  it("names the baseline after the default id when the chart has none", async () => {
    await render(
      <AppPreferencesTestProvider>
        <StatsLineChart
          accessibilityLabel="Cycle chart"
          baselineLabel="Average 28 d"
          baselineValue={28}
          emptyLabel="No data"
          points={[
            { key: "a", label: "Mar 1", value: 27 },
            { key: "b", label: "Mar 29", value: 29 },
          ]}
        />
      </AppPreferencesTestProvider>,
    );
    await fireEvent(screen.getByLabelText("Cycle chart"), "layout", {
      nativeEvent: { layout: { height: 200, width: 320, x: 0, y: 0 } },
    });

    expect(screen.getByTestId("line-baseline", { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.getByTestId("line-baseline-label", { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it("captions the average line on a narrow plot without the data line crossing it", async () => {
    await renderChart(
      {
        baselineLabel: "Average 29.3 d",
        baselineValue: 29.3,
        points: [
          { key: "a", label: "Jan 3", value: 29 },
          { key: "b", label: "Feb 1", value: 30 },
          { key: "c", label: "Mar 3", value: 29 },
        ],
      },
      200,
    );

    const label = screen.getByTestId("chart-baseline-label", { includeHiddenElements: true });
    expect(chartStrings()).toContain("Average 29.3 d");
    // The default right-above spot sits on the rising-then-falling line here.
    expect(Number([label.props.x].flat()[0])).toBeLessThan(200 - 12 - 8);
  });

  it("captions the average beside a series broken by a bracketed reading", async () => {
    await renderChart({
      baselineLabel: "Coverline 36.5",
      baselineValue: 36.5,
      points: [
        { key: "a", label: "1", value: 36.4 },
        { key: "b", label: "2", value: 36.9, bracketed: true },
        { key: "c", label: "3", value: 36.6 },
        { key: "d", label: "4", value: 36.7 },
      ],
      scaleMode: "range",
    });

    expect(chartStrings()).toContain("Coverline 36.5");
  });

  it("draws no average caption without a label", async () => {
    await renderChart({
      baselineValue: 28,
      points: [
        { key: "a", label: "Mar 1", value: 27 },
        { key: "b", label: "Mar 29", value: 29 },
      ],
    });

    expect(
      screen.queryByTestId("chart-baseline-label", { includeHiddenElements: true }),
    ).toBeNull();
  });

  it("draws the previous cycle as a dotted overlay where it has readings", async () => {
    await renderChart({
      numberLocale: "de",
      points: [
        { key: "a", label: "D1", overlayValue: 36.3, value: 36.4 },
        { key: "b", label: "D2", overlayValue: 36.35, value: 36.45 },
        { key: "c", label: "D3", overlayValue: null, value: 36.5 },
      ],
      scaleMode: "range",
    });

    expect(screen.getByTestId("line-overlay-a", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("line-overlay-b", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId("line-overlay-c", { includeHiddenElements: true })).toBeNull();
    expect(chartStrings()).toContain("36,4");
  });

  it("prints range ticks with plain decimals when no locale is given", async () => {
    await renderChart({
      points: [
        { key: "a", label: "D1", value: 36.5 },
        { key: "b", label: "D2", value: 36.5 },
      ],
      scaleMode: "range",
    });

    expect(chartStrings()).toEqual(expect.arrayContaining(["36.4", "36.5", "36.6"]));
    expect(screen.queryByTestId("line-value-a", { includeHiddenElements: true })).toBeNull();
  });

  it("prints whole-degree ticks for a wide range", async () => {
    await renderChart({
      numberLocale: "en",
      points: [
        { key: "a", label: "D1", value: 35 },
        { key: "b", label: "D2", value: 40 },
      ],
      scaleMode: "range",
    });

    expect(chartStrings()).toContain("36");
  });

  it("falls back to the widest tick step for a very spread cycle history", async () => {
    await renderChart({
      points: [
        { key: "a", label: "Jan 1", value: 21 },
        { key: "b", label: "Feb 1", value: 120 },
      ],
    });

    expect(chartStrings()).toEqual(expect.arrayContaining(["40", "60"]));
  });

  it("thins crowded axis labels and keeps the last one", async () => {
    const points = Array.from({ length: 12 }, (_, index) => ({
      key: `p${index}`,
      label: `Month ${index}`,
      value: 26 + (index % 4),
    }));
    await renderChart({ points }, 200);

    const labels = chartStrings().filter((text) => text.startsWith("Month"));
    expect(labels).toContain("Month 0");
    expect(labels).toContain("Month 11");
    expect(labels.length).toBeLessThan(points.length);
  });

  it("sets a sans-serif family on chart text on web", async () => {
    const original = Platform.OS;
    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });
    try {
      await renderChart({ points: [{ key: "a", label: "Mar 1", value: 28 }] });
      const value = screen.getByTestId("line-value-a", { includeHiddenElements: true });
      expect(String(value.props.font?.fontFamily)).toContain("system-ui");
    } finally {
      Object.defineProperty(Platform, "OS", { configurable: true, value: original });
    }
  });
});

describe("thinIndexes", () => {
  it("keeps every label when they fit", () => {
    expect([...thinIndexes([10, 10, 10], 300, 3)]).toEqual([0, 1, 2]);
  });

  it("swaps the label before the last for the last one", () => {
    expect([...thinIndexes([10, 10, 10, 10], 30, 4)].sort()).toEqual([0, 3]);
  });

  it("keeps a lone label", () => {
    expect([...thinIndexes([10], 100, 1)]).toEqual([0]);
  });
});
