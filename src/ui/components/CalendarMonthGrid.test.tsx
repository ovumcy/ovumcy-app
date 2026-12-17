import { fireEvent, render, screen } from "@testing-library/react-native";

import type { CalendarDayCellViewData } from "../../services/calendar-view-service";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { CalendarMonthGrid } from "./CalendarMonthGrid";
import { CalendarLegendSwatch, type CalendarLegendSwatchKind } from "./CalendarStateDecor";

function createDay(
  overrides: Partial<CalendarDayCellViewData> & { date: string },
): CalendarDayCellViewData {
  return {
    accessibilityLabel: overrides.date,
    label: String(Number(overrides.date.slice(-2))),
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

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

describe("CalendarMonthGrid", () => {
  it("paints each day state and draws today and the selection as accent outlines", async () => {
    const onSelectDay = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <CalendarMonthGrid
          days={[
            createDay({ date: "2026-02-28", isCurrentMonth: false }),
            createDay({ date: "2026-03-01", stateKey: "period", isPeriod: true, hasData: true }),
            createDay({ date: "2026-03-02", stateKey: "predicted", isCurrentMonth: false }),
            createDay({ date: "2026-03-03", stateKey: "pre_fertile" }),
            createDay({ date: "2026-03-04", stateKey: "fertility_edge", isToday: true }),
            createDay({ date: "2026-03-05", stateKey: "ovulation", isSelected: true }),
            createDay({ date: "2026-03-06", stateKey: "ovulation_tentative", hasSex: true }),
          ]}
          onSelectDay={onSelectDay}
          weekdayLabels={WEEKDAYS}
        />
      </AppPreferencesTestProvider>,
    );

    await fireEvent(screen.getByTestId("calendar-day-2026-03-01").parent!, "layout", {
      nativeEvent: { layout: { height: 300, width: 358, x: 0, y: 0 } },
    });

    expect(screen.getByTestId("calendar-today-2026-03-04")).toBeTruthy();
    expect(screen.getByTestId("calendar-selected-2026-03-05")).toBeTruthy();
    // A selected day is outlined once, never twice.
    expect(screen.queryByTestId("calendar-today-2026-03-05")).toBeNull();
    expect(screen.getByTestId("calendar-ovulation-ring", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("calendar-marker-data-2026-03-01")).toBeTruthy();
    expect(screen.getByTestId("calendar-marker-sex-2026-03-06", { includeHiddenElements: true })).toBeTruthy();

    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-03"));
    expect(onSelectDay).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-03-03" }),
    );
  });

  it("keeps every day cell at the 44pt touch floor", async () => {
    await render(
      <AppPreferencesTestProvider>
        <CalendarMonthGrid
          days={[createDay({ date: "2026-03-01" })]}
          onSelectDay={() => {}}
          weekdayLabels={WEEKDAYS}
        />
      </AppPreferencesTestProvider>,
    );

    const cell = screen.getByTestId("calendar-day-2026-03-01");
    const flat = [cell.props.style].flat(Infinity) as { minHeight?: number }[];
    expect(flat.some((style) => (style?.minHeight ?? 0) >= 44)).toBe(true);
  });

  it("draws a swatch for every legend kind", async () => {
    const kinds: CalendarLegendSwatchKind[] = [
      "period",
      "predicted",
      "pre_fertile",
      "fertility_edge",
      "fertility_peak",
      "ovulation",
      "ovulation_tentative",
      "logged",
      "sex",
    ];
    await render(
      <AppPreferencesTestProvider>
        <>
          {kinds.map((kind) => (
            <CalendarLegendSwatch key={kind} kind={kind} />
          ))}
        </>
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText("♥", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.toJSON()).toBeTruthy();
  });
});
