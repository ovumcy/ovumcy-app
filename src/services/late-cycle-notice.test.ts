import { getDashboardCopy } from "../i18n/dashboard-copy";
import { resolveLateCycleNotice } from "./dashboard-view-service";

// Parity pins for web services.BuildLateCycleNotice (late_cycle_policy.go).
describe("resolveLateCycleNotice", () => {
  const copy = getDashboardCopy("en");
  const predictable = { unpredictableCycle: false };
  const range = { completedCycleCount: 3, maxCycleLength: 30 };

  it("claims no usual range below the stats reliability threshold", () => {
    expect(
      resolveLateCycleNotice(
        predictable,
        { rawCycleDay: 60, cycleDayLooksLong: true },
        { completedCycleCount: 2, maxCycleLength: 30 },
        copy,
      ),
    ).toBe(copy.lateCycle.noPersonalRange);
  });

  it("claims no usual range in unpredictable mode", () => {
    expect(
      resolveLateCycleNotice(
        { unpredictableCycle: true },
        { rawCycleDay: 60, cycleDayLooksLong: true },
        range,
        copy,
      ),
    ).toBe(copy.lateCycle.noPersonalRange);
  });

  it("words only the fertility half as waiting before the overdue gate", () => {
    expect(
      resolveLateCycleNotice(predictable, { rawCycleDay: 31, cycleDayLooksLong: false }, range, copy),
    ).toBe(copy.lateCycle.fertilityPaused);
  });

  it("words every prediction as waiting once the overdue gate fires inside the range", () => {
    expect(
      resolveLateCycleNotice(predictable, { rawCycleDay: 31, cycleDayLooksLong: true }, range, copy),
    ).toBe(copy.lateCycle.predictionsPaused);
  });

  it("counts whole days run past the range: day L+1 is not yet longer", () => {
    expect(
      resolveLateCycleNotice(predictable, { rawCycleDay: 31, cycleDayLooksLong: true }, range, copy),
    ).not.toContain("longer");
    expect(
      resolveLateCycleNotice(predictable, { rawCycleDay: 32, cycleDayLooksLong: true }, range, copy),
    ).toBe("This cycle is 1 day longer than your usual range.");
    expect(
      resolveLateCycleNotice(predictable, { rawCycleDay: 40, cycleDayLooksLong: true }, range, copy),
    ).toBe("This cycle is 9 days longer than your usual range.");
  });

  it("never counts days past the range without a known cycle day", () => {
    expect(
      resolveLateCycleNotice(predictable, { rawCycleDay: null, cycleDayLooksLong: false }, range, copy),
    ).toBe(copy.lateCycle.fertilityPaused);
  });
});
