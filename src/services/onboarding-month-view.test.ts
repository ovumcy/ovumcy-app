import {
  buildOnboardingMonthView,
  monthKeyOf,
  shiftMonthKey,
} from "./onboarding-month-view";

describe("onboarding month view", () => {
  it("keys a month by its first day and shifts across years", () => {
    expect(monthKeyOf("2026-12-17")).toBe("2026-12-01");
    expect(shiftMonthKey("2026-12-01", 1)).toBe("2027-01-01");
    expect(shiftMonthKey("2026-01-01", -1)).toBe("2025-12-01");
    expect(shiftMonthKey("not-a-date", 1)).toBe("not-a-date");
  });

  it("lays out a Monday-first month with only the range selectable", () => {
    const view = buildOnboardingMonthView("2026-12-01", "2026-10-18", "2026-12-17", 1, "ru");

    expect(view.title).toBe("Декабрь 2026");
    expect(view.weekdays[0]).toBe("Пн");
    expect(view.weekdays).toHaveLength(7);
    // 1 December 2026 is a Tuesday: one leading blank in a Monday-first week.
    expect(view.weeks[0]?.[0]).toBeNull();
    expect(view.weeks[0]?.[1]).toMatchObject({ value: "2026-12-01", day: 1, selectable: true });
    const cells = view.weeks.flat().filter((cell) => cell !== null);
    expect(cells).toHaveLength(31);
    expect(cells.find((cell) => cell.value === "2026-12-17")).toMatchObject({
      isToday: true,
      selectable: true,
    });
    expect(cells.find((cell) => cell.value === "2026-12-18")?.selectable).toBe(false);
    expect(view.weeks.every((week) => week.length === 7)).toBe(true);
    expect(view.canGoPrevious).toBe(true);
    expect(view.canGoNext).toBe(false);
  });

  it("stops navigation at the month holding the earliest allowed date", () => {
    const view = buildOnboardingMonthView("2026-10-01", "2026-10-18", "2026-12-17", 0, "en");

    expect(view.title).toBe("October 2026");
    expect(view.weekdays[0]).toBe("Sun");
    expect(view.canGoPrevious).toBe(false);
    expect(view.canGoNext).toBe(true);
    const cells = view.weeks.flat().filter((cell) => cell !== null);
    expect(cells.find((cell) => cell.value === "2026-10-17")?.selectable).toBe(false);
    expect(cells.find((cell) => cell.value === "2026-10-18")?.selectable).toBe(true);
  });

  it("falls back to the max date's month for an unparsable key", () => {
    const view = buildOnboardingMonthView("garbage", "2026-10-18", "2026-12-17", 0, "");

    expect(view.monthKey).toBe("2026-12-01");
  });

  it("renders an empty, non-navigable month when no date parses", () => {
    const view = buildOnboardingMonthView("garbage", "x", "y", 0, "en");

    expect(view).toMatchObject({ weeks: [], weekdays: [], canGoNext: false, canGoPrevious: false });
  });
});
