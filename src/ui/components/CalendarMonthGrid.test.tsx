import { StyleSheet } from "react-native";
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
    // Recorded-period and pre-fertile days are flat fills: the line takes the fill's colour.
    for (const date of ["2026-03-01", "2026-03-03"]) {
      const cell = StyleSheet.flatten(screen.getByTestId(`calendar-day-${date}`).props.style);
      expect(cell.borderColor).toBe(cell.backgroundColor);
    }

    await fireEvent.press(screen.getByTestId("calendar-day-2026-03-03"));
    expect(onSelectDay).toHaveBeenCalledWith(
      expect.objectContaining({ date: "2026-03-03" }),
    );
  });

  it("sizes cells by the column: web's 66pt cell on a wide grid, the narrow step on a phone", async () => {
    await render(
      <AppPreferencesTestProvider>
        <CalendarMonthGrid
          days={[
            createDay({ date: "2026-03-01", hasData: true }),
            createDay({ date: "2026-03-02", stateKey: "pre_fertile", isToday: true }),
          ]}
          onSelectDay={() => {}}
          weekdayLabels={WEEKDAYS}
        />
      </AppPreferencesTestProvider>,
    );
    const grid = screen.getByTestId("calendar-day-2026-03-01").parent!.parent!;
    const cellStyle = () => StyleSheet.flatten(screen.getByTestId("calendar-day-2026-03-01").props.style);
    const numberStyle = () => StyleSheet.flatten(screen.getByText("1").props.style);
    const markerRow = () =>
      StyleSheet.flatten(screen.getByTestId("calendar-marker-data-2026-03-01").parent!.props.style);

    // Phone: a 358pt grid gives ~44pt columns.
    await fireEvent(grid, "layout", { nativeEvent: { layout: { height: 300, width: 358, x: 0, y: 0 } } });
    expect(cellStyle()).toEqual(expect.objectContaining({ borderRadius: 12, minHeight: 44 }));
    expect(numberStyle()).toEqual(expect.objectContaining({ fontSize: 18, fontWeight: "500" }));
    expect(markerRow()).toEqual(expect.objectContaining({ bottom: 2, position: "absolute" }));

    // Tablet: the column outgrows the cap, so the cell stops at 66pt.
    await fireEvent(grid, "layout", { nativeEvent: { layout: { height: 600, width: 700, x: 0, y: 0 } } });
    expect(cellStyle()).toEqual(expect.objectContaining({ borderRadius: 16, minHeight: 66 }));
    expect(numberStyle()).toEqual(expect.objectContaining({ fontSize: 20 }));
    expect(markerRow()).toEqual(expect.objectContaining({ bottom: 7 }));
    // Today: a 2pt ring and a bold accent number.
    expect(StyleSheet.flatten(screen.getByTestId("calendar-today-2026-03-02").props.style)).toEqual(
      expect.objectContaining({ borderRadius: 15, borderWidth: 2 }),
    );
    expect(StyleSheet.flatten(screen.getByText("2").props.style)).toEqual(
      expect.objectContaining({ fontWeight: "700" }),
    );
  });

  it("rings the ovulation day's number with a dashed circle", async () => {
    await render(
      <AppPreferencesTestProvider>
        <CalendarMonthGrid
          days={[createDay({ date: "2026-03-05", stateKey: "ovulation" })]}
          onSelectDay={() => {}}
          weekdayLabels={WEEKDAYS}
        />
      </AppPreferencesTestProvider>,
    );

    expect(StyleSheet.flatten(screen.getByTestId("calendar-ovulation-ring").props.style)).toEqual(
      expect.objectContaining({ borderStyle: "dashed", borderWidth: 1.5, minWidth: 27 }),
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
