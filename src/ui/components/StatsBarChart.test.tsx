import { render, screen } from "@testing-library/react-native";

import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { StatsBarChart } from "./StatsBarChart";

function renderChart(numberLocale?: string, bracketed = false) {
  return render(
    <AppPreferencesTestProvider>
      <StatsBarChart
        emptyLabel="empty"
        {...(numberLocale ? { numberLocale } : {})}
        points={[{ key: "a", label: "D1", value: 36.3, bracketed }]}
        scaleMode="range"
        valueDecimals={2}
        valueSuffix=" °C"
      />
    </AppPreferencesTestProvider>,
  );
}

describe("StatsBarChart value formatting", () => {
  it("keeps a dot without a number locale", async () => {
    await renderChart();
    expect(screen.getByText("36.30 °C")).toBeTruthy();
  });

  it("uses the locale decimal separator, also for a bracketed point", async () => {
    await renderChart("ru");
    expect(screen.getByText("36,30 °C")).toBeTruthy();
    await screen.unmount();
    await renderChart("ru", true);
    expect(screen.getByText("[36,30 °C]")).toBeTruthy();
  });
});
