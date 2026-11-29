import { render, screen } from "@testing-library/react-native";
import { StyleSheet, processColor } from "react-native";

import type {
  CycleRibbonDayViewData,
  DashboardCycleRibbonViewData,
} from "../../../services/dashboard-cycle-ribbon-service";
import type { DashboardCycleHeroViewData } from "../../../services/dashboard-view-service";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { lightColors } from "../../theme/tokens";
import { DashboardCycleHero } from "./DashboardCycleHero";

const baseViewData: DashboardCycleHeroViewData = {
  state: "regular" as const,
  title: "Day",
  value: "8",
  detail: "Cycle 28 days",
  caption: "Next period: Apr 22",
  upcomingOvulationLabel: null,
  progressPercent: 7 / 28,
  currentTone: "period" as const,
  showRing: true,
  ribbon: null,
  phaseSegments: [
    { key: "period" as const, startPercent: 0, endPercent: 5 / 28, tone: "period" as const },
    {
      key: "follicular" as const,
      startPercent: 5 / 28,
      endPercent: 13 / 28,
      tone: "follicular" as const,
    },
    {
      key: "ovulation" as const,
      startPercent: 13 / 28,
      endPercent: 14 / 28,
      tone: "ovulation" as const,
    },
    {
      key: "luteal" as const,
      startPercent: 14 / 28,
      endPercent: 1,
      tone: "luteal" as const,
    },
  ],
  phaseCards: [
    {
      key: "period" as const,
      label: "Period",
      rangeLabel: "Days 1-5",
      tone: "period" as const,
      active: true,
    },
    {
      key: "follicular" as const,
      label: "Follicular",
      rangeLabel: "Days 6-13",
      tone: "follicular" as const,
      active: false,
    },
    {
      key: "ovulation" as const,
      label: "Ovulation",
      rangeLabel: "Day 14",
      tone: "ovulation" as const,
      active: false,
    },
    {
      key: "luteal" as const,
      label: "Luteal",
      rangeLabel: "Days 15-28",
      tone: "luteal" as const,
      active: false,
    },
  ],
};

async function renderHero(overrides: Partial<typeof baseViewData> = {}) {
  const viewData = {
    ...baseViewData,
    ...overrides,
  };

  return await render(
    <AppPreferencesTestProvider>
      <DashboardCycleHero viewData={viewData} />
    </AppPreferencesTestProvider>,
  );
}

describe("DashboardCycleHero", () => {
  it("shows a dedicated ovulation marker when ovulation is not the current phase", async () => {
    await renderHero();

    expect(screen.getByTestId("dashboard-cycle-hero-ovulation-marker")).toBeTruthy();
    expect(
      screen.getByTestId("dashboard-cycle-hero-phase-card-ovulation").props.accessibilityState,
    ).toEqual(expect.objectContaining({ selected: false }));
  });

  it("keeps all phase cards on the same fixed-size grid", async () => {
    await renderHero();

    const gridStyle = StyleSheet.flatten(
      screen.getByTestId("dashboard-cycle-hero-phase-grid").props.style,
    );
    const periodCardStyle = StyleSheet.flatten(
      screen.getByTestId("dashboard-cycle-hero-phase-card-period").props.style,
    );
    const ovulationCardStyle = StyleSheet.flatten(
      screen.getByTestId("dashboard-cycle-hero-phase-card-ovulation").props.style,
    );

    expect(gridStyle).toEqual(
      expect.objectContaining({
        alignSelf: "center",
        maxWidth: 304,
        width: "100%",
      }),
    );
    expect(periodCardStyle).toEqual(
      expect.objectContaining({
        minHeight: 80,
        width: "48.25%",
      }),
    );
    expect(ovulationCardStyle).toEqual(
      expect.objectContaining({
        minHeight: 80,
        width: "48.25%",
      }),
    );
  });

  it("outlines the current card more strongly than the ovulation card without shadows", async () => {
    // Cycle day 8 of 28: follicular. Android draws no shadow* props.
    await renderHero({
      currentTone: "follicular",
      progressPercent: 7 / 28,
      phaseCards: baseViewData.phaseCards.map((phaseCard) => ({
        ...phaseCard,
        active: phaseCard.key === "follicular",
      })),
    });

    const styleOf = (key: string) =>
      StyleSheet.flatten(
        screen.getByTestId(`dashboard-cycle-hero-phase-card-${key}`).props.style,
      );
    expect(styleOf("follicular")).toEqual(
      expect.objectContaining({ borderColor: lightColors.text, borderWidth: 2, opacity: 1 }),
    );
    expect(styleOf("ovulation").borderWidth).toBeLessThan(2);
    expect(styleOf("ovulation").opacity).toBeLessThan(1);
  });

  it("drops the extra ovulation marker when ovulation is already active", async () => {
    await renderHero({
      currentTone: "ovulation",
      progressPercent: 13 / 28,
      phaseCards: baseViewData.phaseCards.map((phaseCard) => ({
        ...phaseCard,
        active: phaseCard.key === "ovulation",
      })),
    });

    expect(screen.queryByTestId("dashboard-cycle-hero-ovulation-marker")).toBeNull();
    expect(
      screen.getByTestId("dashboard-cycle-hero-phase-card-ovulation").props.accessibilityState,
    ).toEqual(expect.objectContaining({ selected: true }));
  });

  it("renders the upcoming-ovulation line next to the next-period caption", async () => {
    await renderHero({ upcomingOvulationLabel: "Ovulation: Apr 24" });

    expect(
      screen.getByTestId("dashboard-cycle-hero-upcoming-ovulation").props.children,
    ).toBe("Ovulation: Apr 24");
    expect(
      screen.getByLabelText(
        "Day 8. Period. Cycle 28 days. Next period: Apr 22. Ovulation: Apr 24",
      ),
    ).toBeTruthy();
  });

  it("omits the upcoming-ovulation line entirely when the projection has no upcoming date", async () => {
    await renderHero({ upcomingOvulationLabel: null });

    expect(screen.queryByTestId("dashboard-cycle-hero-upcoming-ovulation")).toBeNull();
  });

  it("draws a one-line dash in the ring for an unknown day and keeps the word for screen readers", async () => {
    await renderHero({
      state: "unknown",
      value: "Unknown",
      detail: "Predictions paused",
      caption: "",
      progressPercent: null,
      currentTone: "neutral",
      phaseSegments: [],
      phaseCards: [],
    });

    const value = screen.getByTestId("dashboard-cycle-hero-value");
    expect(value.props.children).toBe("—");
    expect(value.props.numberOfLines).toBe(1);
    expect(screen.getByLabelText("Day: unknown. Predictions paused")).toBeTruthy();
  });

  it("joins a sentence detail into the screen-reader label with one full stop", async () => {
    await renderHero({
      state: "stale",
      value: "~41",
      detail: "Cycle data may be outdated. Log your period when it starts.",
      caption: "Next period: Apr 22",
      phaseCards: [],
    });

    expect(screen.getByTestId("dashboard-cycle-hero").props.accessibilityLabel).toBe(
      "Day ~41. Cycle data may be outdated. Log your period when it starts. Next period: Apr 22",
    );
  });

  it("keeps a known day number in the ring as is", async () => {
    await renderHero({ state: "stale", value: "~41" });

    expect(screen.getByTestId("dashboard-cycle-hero-value").props.children).toBe("~41");
  });

  it("hides the ring and keeps the day number when the ring view is off", async () => {
    await renderHero({ showRing: false });

    expect(screen.queryByTestId("dashboard-cycle-hero-ovulation-marker")).toBeNull();
    expect(screen.getByTestId("dashboard-cycle-hero-lead")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-hero-value").props.children).toBe("8");
    expect(screen.getByTestId("dashboard-cycle-hero-phase-grid")).toBeTruthy();
  });

  it("draws the ribbon under the ring and reads its summary with the hero", async () => {
    const cell = (day: number, overrides: Partial<CycleRibbonDayViewData> = {}) => ({
      day,
      phase: day <= 2 ? ("menstrual" as const) : ("follicular" as const),
      isToday: false,
      isPredictedFlow: false,
      isFertile: false,
      isFertilePeak: false,
      isStartWindow: false,
      isLogged: false,
      showScaleLabel: false,
      ...overrides,
    });
    const ribbon: DashboardCycleRibbonViewData = {
      accessibilityLabel: "Cycle map: today is cycle day 3 of about 4. Phase: Follicular.",
      todayLabel: "Today",
      todayDay: 3,
      todayMarkerAlign: "end",
      days: [
        cell(1, { isLogged: true, showScaleLabel: true }),
        cell(2),
        cell(3, { isToday: true, showScaleLabel: true }),
        cell(4, { isFertile: true, isFertilePeak: true }),
      ],
      legendLabel: "Cycle map legend",
      legend: [
        {
          key: "phase-menstrual",
          label: "Menstrual",
          swatches: [
            {
              phase: "menstrual",
              isPredictedFlow: false,
              isFertile: false,
              isFertilePeak: false,
              isStartWindow: false,
              isLogged: false,
            },
          ],
        },
      ],
      truncatedNote: null,
    };

    await renderHero({ ribbon });

    expect(screen.getByTestId("dashboard-cycle-ribbon")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-ribbon-today-marker").props.children).toBe("Today");
    expect(screen.getByTestId("dashboard-cycle-ribbon-scale-1")).toBeTruthy();
    expect(screen.queryByTestId("dashboard-cycle-ribbon-scale-2")).toBeNull();
    expect(screen.getByTestId("dashboard-cycle-ribbon-legend-phase-menstrual")).toBeTruthy();
    expect(screen.queryByTestId("dashboard-cycle-ribbon-truncated")).toBeNull();
    expect(
      screen.getByTestId("dashboard-cycle-hero").props.accessibilityLabel,
    ).toContain("Cycle map: today is cycle day 3 of about 4.");
  });

  it("draws a start window past the cycle and the truncation note", async () => {
    const flags = {
      isPredictedFlow: false,
      isFertile: false,
      isFertilePeak: false,
      isStartWindow: false,
      isLogged: false,
    };
    const ribbon: DashboardCycleRibbonViewData = {
      accessibilityLabel: "Cycle map: today is cycle day 2 of about 2. Phase: Luteal.",
      todayLabel: "Today",
      todayDay: 2,
      todayMarkerAlign: "center",
      days: [
        { ...flags, day: 1, phase: "menstrual", isToday: false, showScaleLabel: true },
        {
          ...flags,
          day: 2,
          phase: "luteal",
          isToday: true,
          isStartWindow: true,
          showScaleLabel: true,
        },
        {
          ...flags,
          day: 3,
          phase: "beyond",
          isToday: false,
          isStartWindow: true,
          showScaleLabel: true,
        },
      ],
      legendLabel: "Cycle map legend",
      legend: [
        {
          key: "start-window",
          label: "Predicted start window",
          swatches: [
            { ...flags, phase: "luteal", isStartWindow: true },
            { ...flags, phase: "beyond", isStartWindow: true },
          ],
        },
      ],
      truncatedNote: "The ribbon shows the first 60 days of this cycle.",
    };

    await renderHero({ ribbon });

    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-ribbon-day-3").props.style)
        .backgroundColor,
    ).toBe("transparent");
    expect(screen.getByTestId("dashboard-cycle-ribbon-day-2").children).toHaveLength(1);
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-ribbon-scale-3").props.style)
        .textAlign,
    ).toBe("right");
    expect(screen.getByTestId("dashboard-cycle-ribbon-legend-start-window")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-ribbon-truncated").props.children).toBe(
      "The ribbon shows the first 60 days of this cycle.",
    );
  });

  it("paints the ring arcs in the ribbon's phase palette", async () => {
    await renderHero();

    // react-native-svg hands the native layer a processed colour.
    const strokes = ["period", "follicular", "ovulation", "luteal"].map(
      (key) => screen.getByTestId(`dashboard-cycle-hero-arc-${key}`).props.stroke.payload,
    );
    expect(strokes).toEqual(
      [
        lightColors.ribbonMenstrual,
        lightColors.ribbonFollicular,
        lightColors.ribbonOvulation,
        lightColors.ribbonLuteal,
      ].map((color) => processColor(color)),
    );
  });

  it("paints the irregular range's unknown band in the withheld colour", async () => {
    await renderHero({
      phaseSegments: [
        ...baseViewData.phaseSegments.slice(0, 3),
        { key: "unknown", startPercent: 14 / 28, endPercent: 18 / 28, tone: "unknown" },
        { key: "luteal", startPercent: 18 / 28, endPercent: 1, tone: "luteal" },
      ],
      phaseCards: [
        ...baseViewData.phaseCards.slice(0, 3),
        { key: "unknown", label: "Unknown", rangeLabel: "Days 15-18", tone: "unknown", active: false },
        { key: "luteal", label: "Luteal", rangeLabel: "Days 19-28", tone: "luteal", active: false },
      ],
      ribbon: {
        accessibilityLabel: "",
        todayLabel: "Today",
        todayDay: 1,
        todayMarkerAlign: "start",
        days: [
          {
            day: 1,
            phase: "unknown",
            isToday: true,
            showScaleLabel: true,
            isPredictedFlow: false,
            isFertile: false,
            isFertilePeak: false,
            isStartWindow: false,
            isLogged: false,
          },
        ],
        legendLabel: "Legend",
        legend: [],
        truncatedNote: null,
      },
    });

    expect(
      screen.getByTestId("dashboard-cycle-hero-arc-unknown").props.stroke.payload,
    ).toBe(processColor(lightColors.ribbonWithheld));
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-ribbon-day-1").props.style)
        .backgroundColor,
    ).toBe(lightColors.ribbonWithheld);
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero-phase-card-unknown").props.style)
        .backgroundColor,
    ).toBe(lightColors.surfaceMuted);
  });
});
