import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { StatsBarChart, type StatsBarChartPoint } from "./StatsBarChart";

function buildPoints(count: number): StatsBarChartPoint[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `p${String(index)}`,
    label: String(index + 1),
    value: 36.2 + index * 0.01,
  }));
}

function renderChart(
  points: StatsBarChartPoint[],
  numberLocale?: string,
) {
  return render(
    <AppPreferencesTestProvider>
      <StatsBarChart
        emptyLabel="empty"
        {...(numberLocale ? { numberLocale } : {})}
        points={points}
        scaleMode="range"
        testID="chart"
        valueDecimals={2}
        valueSuffix=" °C"
      />
    </AppPreferencesTestProvider>,
  );
}

function singlePoint(bracketed = false): StatsBarChartPoint[] {
  return [{ key: "a", label: "D1", value: 36.3, bracketed }];
}

describe("StatsBarChart value formatting", () => {
  it("keeps a dot without a number locale", async () => {
    await renderChart(singlePoint());
    expect(screen.getByText("36.30 °C")).toBeTruthy();
  });

  it("uses the locale decimal separator, also for a bracketed point", async () => {
    await renderChart(singlePoint(), "ru");
    expect(screen.getByText("36,30 °C")).toBeTruthy();
    await screen.unmount();
    await renderChart(singlePoint(true), "ru");
    expect(screen.getByText("[36,30 °C]")).toBeTruthy();
  });

  it("keeps the locale separator on rotated labels", async () => {
    await renderChart(buildPoints(14), "ru");
    const label = await screen.findByTestId("bar-value-p0");
    expect(label.props.children).toBe("36,20 °C");
  });
});

describe("StatsBarChart value labels", () => {
  it("stands the labels up in a box sized for the longest one when columns are narrow", async () => {
    await renderChart(buildPoints(14));

    const label = await screen.findByTestId("bar-value-p0");
    const style = StyleSheet.flatten(label.props.style);

    expect(label.props.children).toBe("36.20 °C");
    expect(style.transform).toEqual([{ rotate: "-90deg" }]);
    // "36.20 °C" is 8 glyphs; the box must hold them without an ellipsis.
    expect(style.width).toBeGreaterThanOrEqual(8 * 7);
  });

  it("keeps horizontal labels while the columns are wide enough", async () => {
    await renderChart(buildPoints(5));

    const label = await screen.findByTestId("bar-value-p0");
    const style = StyleSheet.flatten(label.props.style);

    expect(style.transform).toBeUndefined();
    expect(label.props.children).toBe("36.20 °C");
  });
});
