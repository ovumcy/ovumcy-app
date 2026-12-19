import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import type {
  CycleRibbonDayViewData,
  DashboardCycleRibbonViewData,
} from "../../../services/dashboard-cycle-ribbon-service";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { DashboardCycleRibbon } from "./DashboardCycleRibbon";

// A 60-day axis (the cap) drawn 300 points wide: five points per cell.
function ribbonOf(todayDay: number): DashboardCycleRibbonViewData {
  const days: CycleRibbonDayViewData[] = Array.from({ length: 60 }, (_, index) => {
    const day = index + 1;
    return {
      day,
      phase: day <= 5 ? "menstrual" : "follicular",
      isToday: day === todayDay,
      isPredictedFlow: false,
      isFertile: false,
      isFertilePeak: false,
      isStartWindow: false,
      isLogged: false,
      // The service's day-count rule: day 1 and the last day stay three cells off today.
      showScaleLabel:
        day === todayDay || ((day === 1 || day === 60) && Math.abs(day - todayDay) >= 3),
    };
  });
  return {
    accessibilityLabel: "",
    todayLabel: "Today",
    todayDay,
    todayMarkerAlign: todayDay <= 3 ? "start" : todayDay > 57 ? "end" : "center",
    days,
    legendLabel: "Legend",
    legend: [],
    truncatedNote: null,
  };
}

async function renderLaidOut(todayDay: number) {
  await render(
    <AppPreferencesTestProvider>
      <DashboardCycleRibbon viewData={ribbonOf(todayDay)} />
    </AppPreferencesTestProvider>,
  );
  await fireEvent(screen.getByTestId("dashboard-cycle-ribbon"), "layout", {
    nativeEvent: { layout: { height: 120, width: 300, x: 0, y: 0 } },
  });
}

const styleOf = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);

// The Today label sits in a pointer wrapper that carries the placement.
function todayPlacement() {
  let node = screen.getByTestId("dashboard-cycle-ribbon-today-marker").parent;
  while (node && StyleSheet.flatten(node.props.style)?.width === undefined) {
    node = node.parent;
  }
  return StyleSheet.flatten(node?.props.style);
}

describe("DashboardCycleRibbon axis labels", () => {
  it.each([4, 5, 6])("keeps Today inside the row on day %i of a 60-day axis", async (day) => {
    await renderLaidOut(day);

    expect(todayPlacement()).toEqual(
      expect.objectContaining({ alignItems: "flex-start", left: 0, width: 96 }),
    );
    // Day 1 would print over today's number three cells away.
    expect(screen.queryByTestId("dashboard-cycle-ribbon-scale-1")).toBeNull();
    expect(screen.getByTestId(`dashboard-cycle-ribbon-scale-${String(day)}`)).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-ribbon-scale-60")).toBeTruthy();
  });

  it("centres Today on its cell mid-axis and keeps both edge numbers", async () => {
    await renderLaidOut(30);

    expect(todayPlacement()).toEqual(
      expect.objectContaining({ alignItems: "center", left: 147.5 - 48, width: 96 }),
    );
    expect(screen.getByTestId("dashboard-cycle-ribbon-scale-1")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-ribbon-scale-60")).toBeTruthy();
  });

  it("keeps both edge numbers when today lies past a truncated axis", async () => {
    await renderLaidOut(70);

    expect(screen.getByTestId("dashboard-cycle-ribbon-scale-1")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-ribbon-scale-60")).toBeTruthy();
    // No cell to point at: the marker is not drawn over day 60 or off-screen.
    expect(screen.queryByTestId("dashboard-cycle-ribbon-today-marker")).toBeNull();
  });

  it("draws the Today marker on the axis's last day", async () => {
    await renderLaidOut(60);

    expect(screen.getByTestId("dashboard-cycle-ribbon-today-marker")).toBeTruthy();
  });

  it("draws the fertile window as one line with rounded ends at the cells' edges", async () => {
    const viewData = ribbonOf(30);
    for (const day of viewData.days) {
      day.isFertile = day.day >= 10 && day.day <= 12;
      day.isFertilePeak = day.day === 11;
    }
    await render(
      <AppPreferencesTestProvider>
        <DashboardCycleRibbon viewData={viewData} />
      </AppPreferencesTestProvider>,
    );

    // A 60-day axis packs its cells one point apart: a run's ends stop half
    // that short of the joined slots.
    expect(styleOf("dashboard-cycle-ribbon-fertile-10")).toEqual(
      expect.objectContaining({ borderTopLeftRadius: 2, left: 0.5, right: 0 }),
    );
    expect(styleOf("dashboard-cycle-ribbon-fertile-11")).toEqual(
      expect.objectContaining({ left: 0, right: 0 }),
    );
    expect(styleOf("dashboard-cycle-ribbon-fertile-11").borderTopLeftRadius).toBeUndefined();
    // The peak day takes the run's tone (web #1596).
    expect(styleOf("dashboard-cycle-ribbon-fertile-11").backgroundColor).toBe(
      styleOf("dashboard-cycle-ribbon-fertile-10").backgroundColor,
    );
    expect(styleOf("dashboard-cycle-ribbon-fertile-12")).toEqual(
      expect.objectContaining({ borderTopRightRadius: 2, left: 0, right: 0.5 }),
    );
    expect(screen.queryByTestId("dashboard-cycle-ribbon-fertile-13")).toBeNull();
  });

  it("slides Today back inside the right edge near the last day", async () => {
    await renderLaidOut(56);

    expect(todayPlacement()).toEqual(
      expect.objectContaining({ alignItems: "flex-end", left: 300 - 96 }),
    );
    expect(screen.queryByTestId("dashboard-cycle-ribbon-scale-60")).toBeNull();
    expect(screen.getByTestId("dashboard-cycle-ribbon-scale-1")).toBeTruthy();
  });
});
