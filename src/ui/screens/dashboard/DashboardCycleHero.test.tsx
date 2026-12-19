import { fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, processColor } from "react-native";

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
  dayCaption: "cycle day",
  forecastEyebrow: "Forecast",
  fertileWindowLabel: null,
  fertileSegment: null,
  ringScale: { days: 28, windowDays: [] },
  nextPeriod: { label: "Next period", value: "≈ Apr 22" },
  cycleMapLabel: "Cycle map and forecast",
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

// Where a ring arc starts and ends, as fractions of the cycle from the top.
function arcSpan(testID: string) {
  const d = String(screen.getByTestId(testID).props.d);
  const numbers = d.match(/-?\d+(\.\d+)?(e-?\d+)?/g)?.map(Number) ?? [];
  const toPercent = (x: number, y: number) =>
    (((Math.atan2(y - 60, x - 60) + Math.PI / 2) / (2 * Math.PI)) % 1 + 1) % 1;
  const start = toPercent(numbers[0] ?? 0, numbers[1] ?? 0);
  const end = toPercent(numbers[numbers.length - 2] ?? 0, numbers[numbers.length - 1] ?? 0);
  return { start, end, centre: (start + end) / 2, length: end - start };
}

const ringGap = 10 / (2 * Math.PI * 48);

const ringBox = () => StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero-ring").props.style);

const emptyRibbon: DashboardCycleRibbonViewData = {
  accessibilityLabel: "Cycle map: today is cycle day 1 of about 1.",
  todayLabel: "Today",
  todayDay: 1,
  todayMarkerAlign: "start",
  days: [],
  legendLabel: "Legend",
  legend: [],
  truncatedNote: null,
};

async function openMap() {
  await fireEvent.press(screen.getByTestId("dashboard-cycle-map-toggle"));
}

describe("DashboardCycleHero", () => {
  it("keeps the withheld-fertility explainer in view when no phase is drawn", async () => {
    await renderHero({
      phaseSegments: [],
      phaseCards: [],
      progressPercent: null,
      currentTone: "neutral",
      upcomingOvulationLabel: "Fertile details wait for your first completed cycle.",
    });

    expect(screen.queryByTestId("dashboard-cycle-map-toggle")).toBeNull();
    expect(
      screen.getByTestId("dashboard-cycle-hero-upcoming-ovulation"),
    ).toHaveTextContent("Fertile details wait for your first completed cycle.");
  });

  it("draws ovulation as its own arc, with no separate marker on the ring", async () => {
    await renderHero();
    await openMap();

    expect(screen.getByTestId("dashboard-cycle-hero-arc-ovulation")).toBeTruthy();
    expect(screen.queryByTestId("dashboard-cycle-hero-ovulation-marker")).toBeNull();
    expect(
      screen.getByTestId("dashboard-cycle-hero-phase-card-ovulation").props.accessibilityState,
    ).toEqual(expect.objectContaining({ selected: false }));
  });

  it("keeps the phase cards out of view until the cycle map is opened", async () => {
    await renderHero();

    const toggle = screen.getByTestId("dashboard-cycle-map-toggle");
    expect(toggle.props.accessibilityRole).toBe("button");
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    expect(screen.getByText("Cycle map and forecast")).toBeTruthy();
    expect(screen.queryByTestId("dashboard-cycle-hero-phase-grid")).toBeNull();

    await openMap();

    expect(screen.getByTestId("dashboard-cycle-map-toggle").props.accessibilityState).toEqual({
      expanded: true,
    });
    expect(screen.getByTestId("dashboard-cycle-hero-phase-card-period")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-hero-phase-card-luteal")).toBeTruthy();

    await openMap();

    expect(screen.queryByTestId("dashboard-cycle-hero-phase-grid")).toBeNull();
  });

  it("lays every phase card out with the same two-column basis", async () => {
    await renderHero();
    await openMap();

    const styleOf = (key: string) =>
      StyleSheet.flatten(
        screen.getByTestId(`dashboard-cycle-hero-phase-card-${key}`).props.style,
      );
    expect(styleOf("period").flexBasis).toBe("47%");
    expect(styleOf("ovulation").flexBasis).toBe("47%");
  });

  it("outlines only the current phase card with the accent border", async () => {
    // Cycle day 8 of 28: follicular.
    await renderHero({
      currentTone: "follicular",
      progressPercent: 7 / 28,
      phaseCards: baseViewData.phaseCards.map((phaseCard) => ({
        ...phaseCard,
        active: phaseCard.key === "follicular",
      })),
    });
    await openMap();

    const styleOf = (key: string) =>
      StyleSheet.flatten(
        screen.getByTestId(`dashboard-cycle-hero-phase-card-${key}`).props.style,
      );
    expect(styleOf("follicular")).toEqual(
      expect.objectContaining({ borderColor: lightColors.accent, borderWidth: 2 }),
    );
    expect(styleOf("ovulation").borderWidth).toBeLessThan(2);
    expect(styleOf("ovulation").borderColor).toBe(lightColors.lineSoft);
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
    await openMap();

    expect(screen.queryByTestId("dashboard-cycle-hero-ovulation-marker")).toBeNull();
    expect(
      screen.getByTestId("dashboard-cycle-hero-phase-card-ovulation").props.accessibilityState,
    ).toEqual(expect.objectContaining({ selected: true }));
  });

  it("renders the upcoming-ovulation line inside the cycle map and reads it with the hero", async () => {
    await renderHero({ upcomingOvulationLabel: "Ovulation: Apr 24" });

    expect(screen.queryByTestId("dashboard-cycle-hero-upcoming-ovulation")).toBeNull();
    await openMap();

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
    await openMap();

    expect(screen.queryByTestId("dashboard-cycle-hero-upcoming-ovulation")).toBeNull();
  });

  it("draws a one-line dash in the ring for an unknown day and keeps the word for screen readers", async () => {
    await renderHero({
      state: "unknown",
      value: "Unknown",
      detail: "Predictions paused",
      caption: "",
      nextPeriod: null,
      progressPercent: null,
      currentTone: "neutral",
      phaseSegments: [],
      phaseCards: [],
    });

    const value = screen.getByTestId("dashboard-cycle-hero-value");
    expect(value.props.children).toBe("—");
    expect(value.props.numberOfLines).toBe(1);
    expect(screen.getByLabelText("Day: unknown. Predictions paused")).toBeTruthy();
    // Without a drawn phase the detail is the headline and there is no map.
    expect(screen.getByTestId("dashboard-cycle-hero-detail").props.children).toBe(
      "Predictions paused",
    );
    expect(screen.queryByTestId("dashboard-cycle-hero-phase")).toBeNull();
    expect(screen.queryByTestId("dashboard-cycle-map-toggle")).toBeNull();
  });

  it("joins a sentence detail into the screen-reader label with one full stop", async () => {
    await renderHero({
      state: "stale",
      value: "~41",
      detail: "Cycle data may be outdated. Log your period when it starts.",
      caption: "Next period: Apr 22",
      phaseCards: [],
    });

    expect(screen.getByTestId("dashboard-cycle-hero-summary").props.accessibilityLabel).toBe(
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
    await openMap();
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
      screen.getByTestId("dashboard-cycle-hero-summary").props.accessibilityLabel,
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
    // A start-window day inside the cycle drops its phase fill for the hatch.
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-ribbon-day-2").props.style)
        .backgroundColor,
    ).toBe("transparent");
    expect(screen.getAllByTestId("dashboard-cycle-ribbon-start-hatch").length).toBeGreaterThan(0);
    // The start window and today's outline.
    expect(screen.getByTestId("dashboard-cycle-ribbon-day-2").children).toHaveLength(2);
    expect(screen.getByTestId("dashboard-cycle-ribbon-today-outline")).toBeTruthy();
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
    // The ribbon replaces the phase cards.
    expect(screen.queryByTestId("dashboard-cycle-hero-phase-card-unknown")).toBeNull();
  });

  it("keeps the unknown phase card on the muted surface", async () => {
    await renderHero({
      phaseCards: [
        ...baseViewData.phaseCards.slice(0, 3),
        { key: "unknown", label: "Unknown", rangeLabel: "Days 15-18", tone: "unknown", active: false },
        { key: "luteal", label: "Luteal", rangeLabel: "Days 19-28", tone: "luteal", active: false },
      ],
    });
    await openMap();

    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero-phase-card-unknown").props.style)
        .backgroundColor,
    ).toBe(lightColors.surfaceMuted);
  });

  it("shows the forecast eyebrow, the active phase name and the fertile chip on the drawn-phase path", async () => {
    await renderHero({
      currentTone: "follicular",
      fertileWindowLabel: "Fertile window",
      phaseCards: baseViewData.phaseCards.map((phaseCard) => ({
        ...phaseCard,
        active: phaseCard.key === "follicular",
      })),
    });

    expect(screen.getByText("Forecast")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-hero-phase").props.children).toBe("Follicular");
    expect(screen.getByText("Fertile window")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-hero-fertile")).toBeTruthy();
    expect(screen.getByLabelText(/Follicular\. Fertile window\. Cycle 28 days/)).toBeTruthy();
  });

  it("hides the fertile chip when the fertile window is withheld", async () => {
    await renderHero({ fertileWindowLabel: null });
    expect(screen.queryByTestId("dashboard-cycle-hero-fertile")).toBeNull();
  });

  it("omits the fertile chip without an active phase even when a label is passed", async () => {
    await renderHero({
      fertileWindowLabel: "Fertile window",
      phaseCards: baseViewData.phaseCards.map((phaseCard) => ({ ...phaseCard, active: false })),
    });

    expect(screen.queryByTestId("dashboard-cycle-hero-fertile")).toBeNull();
    expect(screen.queryByTestId("dashboard-cycle-hero-phase")).toBeNull();
  });

  it("draws the fertile arc only when the view data carries a fertile segment", async () => {
    await renderHero({ fertileSegment: { startPercent: 8 / 28, endPercent: 14 / 28 } });
    expect(screen.getByTestId("dashboard-cycle-hero-fertile-arc")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-hero-today-marker")).toBeTruthy();
  });

  it("draws round-capped phase arcs centred on their days with the web ring's gap", async () => {
    await renderHero();

    const period = screen.getByTestId("dashboard-cycle-hero-arc-period");
    expect(period.props.strokeWidth).toBe(6.5);
    expect(screen.queryByTestId("dashboard-cycle-hero-ring-track")).toBeNull();
    const span = arcSpan("dashboard-cycle-hero-arc-follicular");
    expect(span.centre).toBeCloseTo(9 / 28, 5);
    expect(span.length).toBeCloseTo(8 / 28 - ringGap, 5);
    expect(screen.getByTestId("dashboard-cycle-hero-today-marker").props.r).toBe(4.5);
  });

  it("cuts a phase narrower than the gap square, so no caps collide on a long cycle", async () => {
    const circumference = 2 * Math.PI * 48;
    for (const length of [28, 45, 60, 75, 90]) {
      const view = await renderHero({
        ringScale: { days: length, windowDays: [] },
        phaseSegments: [
          { key: "period", startPercent: 0, endPercent: 5 / length, tone: "period" },
          { key: "follicular", startPercent: 5 / length, endPercent: 13 / length, tone: "follicular" },
          { key: "ovulation", startPercent: 13 / length, endPercent: 14 / length, tone: "ovulation" },
          { key: "luteal", startPercent: 14 / length, endPercent: 1, tone: "luteal" },
        ],
      });
      const keys = ["period", "follicular", "ovulation", "luteal"];
      // The visible extent: a round cap adds half the stroke to each end.
      const extents = keys.map((key) => {
        const node = screen.getByTestId(`dashboard-cycle-hero-arc-${key}`);
        const span = arcSpan(`dashboard-cycle-hero-arc-${key}`);
        // react-native-svg hands the native layer the cap as a number: 0 butt, 1 round.
        const cap = node.props.strokeLinecap === 1 ? 3.25 / circumference : 0;
        return { start: span.start - cap, end: span.end + cap, centre: span.centre };
      });
      for (let index = 1; index < extents.length; index += 1) {
        expect(extents[index]!.start - extents[index - 1]!.end).toBeGreaterThan(0);
      }
      expect(extents[0]!.start + 1 - extents[3]!.end).toBeGreaterThan(0);
      expect(extents[2]!.centre).toBeCloseTo(13.5 / length, 5);
      if (length === 60) {
        // The one-day ovulation arc is square-capped, the rest round.
        expect(
          screen.getByTestId("dashboard-cycle-hero-arc-ovulation").props.strokeLinecap,
        ).toBe(0);
        expect(screen.getByTestId("dashboard-cycle-hero-arc-period").props.strokeLinecap).toBe(
          1,
        );
      }
      await view.unmount();
    }
  });

  it("draws a scale tick per day and the start window as dots in the top gap", async () => {
    await renderHero({ ringScale: { days: 28, windowDays: [26, 27, 28] } });

    const ticks = String(screen.getByTestId("dashboard-cycle-hero-ring-ticks").props.d);
    expect(ticks.match(/M/g)).toHaveLength(28);
    expect(screen.getByTestId("dashboard-cycle-hero-ring-window-26")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-hero-ring-window-28").props.fill.payload).toBe(
      processColor(lightColors.ribbonMenstrual),
    );
    // The luteal arc stops short of the window's first day.
    expect(arcSpan("dashboard-cycle-hero-arc-luteal").end).toBeLessThan(25 / 28);
  });

  it("splits a phase around start-window days inside it", async () => {
    await renderHero({ ringScale: { days: 28, windowDays: [20, 21] } });

    expect(arcSpan("dashboard-cycle-hero-arc-luteal").end).toBeLessThan(19 / 28);
    expect(arcSpan("dashboard-cycle-hero-arc-luteal-2").start).toBeGreaterThan(21 / 28);
  });

  it("drops an arc too short to draw", async () => {
    await renderHero({
      ringScale: null,
      phaseSegments: [
        ...baseViewData.phaseSegments,
        { key: "unknown", startPercent: 0.99, endPercent: 0.99002, tone: "unknown" },
      ],
    });
    expect(screen.queryByTestId("dashboard-cycle-hero-arc-unknown")).toBeNull();
    expect(screen.getByTestId("dashboard-cycle-hero-arc-luteal")).toBeTruthy();
  });

  it("draws no scale without a ring span", async () => {
    await renderHero({ ringScale: null });
    expect(screen.queryByTestId("dashboard-cycle-hero-ring-ticks")).toBeNull();
  });

  it("dresses the card with glows and the sprig, hidden from screen readers", async () => {
    await renderHero();

    const decor = screen.getByTestId("dashboard-cycle-hero-decor", { includeHiddenElements: true });
    expect(decor.props.importantForAccessibility).toBe("no-hide-descendants");
    // Wider than a phone: the 28 radius.
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero").props.style).borderRadius,
    ).toBe(28);
  });

  it("spreads the glows over a ring-only card until the cycle map opens", async () => {
    await renderHero();
    const hidden = { includeHiddenElements: true };

    expect(screen.getByTestId("dashboard-cycle-hero-glow-spread", hidden)).toBeTruthy();
    // The ring-only day number is a third of the ring.
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero-value").props.style).fontSize,
    ).toBe(48);

    await openMap();
    expect(screen.queryByTestId("dashboard-cycle-hero-glow-spread", hidden)).toBeNull();
    expect(screen.getByTestId("dashboard-cycle-hero-glow", hidden)).toBeTruthy();
  });

  it("keeps the next-period date at the row's far edge", async () => {
    await renderHero();
    const value = screen.getByTestId("dashboard-cycle-hero-next-period-value");
    expect(StyleSheet.flatten(value.props.style).textAlign).toBe("right");
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero-next-period").props.style)
        .flexWrap,
    ).toBe("nowrap");
  });

  it("rounds the card at 23 on a phone", async () => {
    jest.spyOn(Dimensions, "get").mockReturnValue({
      fontScale: 1,
      height: 844,
      scale: 3,
      width: 390,
    });
    try {
      await renderHero();
      expect(
        StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero").props.style).borderRadius,
      ).toBe(23);
    } finally {
      jest.restoreAllMocks();
    }
  });

  it("names no forecast over an unknown phase band", async () => {
    await renderHero({
      phaseCards: [
        ...baseViewData.phaseCards.map((phaseCard) => ({ ...phaseCard, active: false })),
        { key: "unknown", label: "Unknown", rangeLabel: "Days 15-18", tone: "unknown", active: true },
      ],
    });
    expect(screen.queryByTestId("dashboard-cycle-hero-eyebrow")).toBeNull();
    expect(screen.getByTestId("dashboard-cycle-hero-phase").props.children).toBe("Unknown");
  });

  it("keeps a track where no phase is drawn", async () => {
    await renderHero({ phaseSegments: [], phaseCards: [], progressPercent: null });

    expect(screen.getByTestId("dashboard-cycle-hero-ring-track")).toBeTruthy();
  });

  it("draws the ring large when it is shown alone", async () => {
    await renderHero();
    expect(ringBox()).toEqual(expect.objectContaining({ height: 144, width: 144 }));
  });

  it("draws the ring smaller beside the ribbon", async () => {
    await renderHero({ ribbon: emptyRibbon });
    expect(ringBox()).toEqual(expect.objectContaining({ height: 112, width: 112 }));
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero-value").props.style).fontSize,
    ).toBe(32);
  });

  it("stacks the ring over the phase at large text on a phone", async () => {
    jest.spyOn(Dimensions, "get").mockReturnValue({
      fontScale: 2,
      height: 844,
      scale: 3,
      width: 390,
    });
    try {
      await renderHero({ ribbon: emptyRibbon });

      expect(
        StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero-lead-row").props.style),
      ).toEqual(expect.objectContaining({ flexDirection: "column" }));
      expect(ringBox()).toEqual(expect.objectContaining({ width: 144 }));
    } finally {
      jest.restoreAllMocks();
    }
  });

  it("keeps the ring beside the phase at the default text size", async () => {
    await renderHero({ ribbon: emptyRibbon });

    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-cycle-hero-lead-row").props.style),
    ).toEqual(expect.objectContaining({ flexDirection: "row" }));
  });

  it("draws no fertile arc for an empty fertile segment", async () => {
    await renderHero({ fertileSegment: { startPercent: 0.5, endPercent: 0.5 } });
    expect(screen.queryByTestId("dashboard-cycle-hero-fertile-arc")).toBeNull();
  });

  it("draws no fertile arc without a fertile segment", async () => {
    await renderHero({ fertileSegment: null });
    expect(screen.queryByTestId("dashboard-cycle-hero-fertile-arc")).toBeNull();
  });

  it("shows the approximate next-period value and drops the plain caption", async () => {
    await renderHero({ nextPeriod: { label: "Next period", value: "≈ Dec 30 — Jan 1" } });

    expect(screen.getByTestId("dashboard-cycle-hero-next-period")).toBeTruthy();
    expect(screen.getByTestId("dashboard-cycle-hero-next-period-value").props.children).toBe(
      "≈ Dec 30 — Jan 1",
    );
    expect(screen.queryByTestId("dashboard-cycle-hero-caption")).toBeNull();
  });

  it("lets the ring's day caption wrap to two centred lines rather than truncate", async () => {
    await renderHero({ dayCaption: "Zyklustag des aktuellen Zyklus" });

    const caption = screen.getByTestId("dashboard-cycle-hero-day-caption");
    expect(caption.props.numberOfLines).toBe(2);
    expect(StyleSheet.flatten(caption.props.style)).toEqual(
      expect.objectContaining({ textAlign: "center" }),
    );
  });

  it("falls back to the plain caption when no next-period date is projected", async () => {
    await renderHero({ nextPeriod: null, caption: "Log your period when it starts." });

    expect(screen.queryByTestId("dashboard-cycle-hero-next-period")).toBeNull();
    expect(screen.getByTestId("dashboard-cycle-hero-caption").props.children).toBe(
      "Log your period when it starts.",
    );
  });

  it("shows the regular cycle length only inside the map", async () => {
    await renderHero();
    expect(screen.queryByTestId("dashboard-cycle-hero-detail")).toBeNull();
    await openMap();
    expect(screen.getByText("Cycle 28 days")).toBeTruthy();
  });

  it("opens a map without the cycle length when the reading is approximate", async () => {
    await renderHero({ state: "approximate", detail: "Approximate cycle" });
    await openMap();

    expect(screen.getByTestId("dashboard-cycle-hero-phase-grid")).toBeTruthy();
    expect(screen.getAllByText("Approximate cycle")).toHaveLength(1);
  });

  it("skips a ring arc for a phase with no length", async () => {
    await renderHero({
      phaseSegments: [
        { key: "period", startPercent: 0, endPercent: 0.5, tone: "period" },
        { key: "ovulation", startPercent: 0.5, endPercent: 0.5, tone: "ovulation" },
        { key: "luteal", startPercent: 0.5, endPercent: 1, tone: "luteal" },
      ],
    });

    expect(screen.getByTestId("dashboard-cycle-hero-arc-period")).toBeTruthy();
    expect(screen.queryByTestId("dashboard-cycle-hero-arc-ovulation")).toBeNull();
  });

  it("keeps the approximate qualifier visible under the phase name", async () => {
    await renderHero({ state: "approximate", detail: "Approximate cycle" });

    expect(screen.getByTestId("dashboard-cycle-hero-detail").props.children).toBe(
      "Approximate cycle",
    );
  });

  it("places upcoming ovulation under the next-period row and drops the map when the ribbon is on", async () => {
    await renderHero({
      upcomingOvulationLabel: "Ovulation: Apr 24",
      ribbon: emptyRibbon,
    });

    expect(screen.queryByTestId("dashboard-cycle-map-toggle")).toBeNull();
    expect(screen.queryByTestId("dashboard-cycle-hero-phase-grid")).toBeNull();
    expect(
      screen.getByTestId("dashboard-cycle-hero-upcoming-ovulation").props.children,
    ).toBe("Ovulation: Apr 24");
  });
});
