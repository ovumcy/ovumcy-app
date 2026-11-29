import goldenVectors from "./__fixtures__/cycle-prediction-golden-vectors.json";
import { predictCycleWindow, predictFertileWindow } from "./cycle-prediction-policy";

// Twin of ovumcy-web's TestIrregularRangeWindow_GoldenVectors over the shared
// fixture's `irregularRange` key (web irregularFertilityWindow).
describe("irregular range fertile window golden vectors (shared with ovumcy-web)", () => {
  for (const vector of goldenVectors.irregularRange.vectors) {
    it(vector.name, () => {
      const { lastPeriodStart, cycleLength, minCycleLength, maxCycleLength, lutealPhase } =
        vector.input;
      const window = predictFertileWindow(lastPeriodStart, cycleLength, lutealPhase, {
        maxCycleLength,
        minCycleLength,
      });

      expect({
        withheld: !window.calculable,
        windowStart: window.fertilityStart,
        windowEnd: window.fertilityEnd,
      }).toEqual(vector.expected);
      if (window.calculable) {
        expect(window.ovulationDate).toBe(
          predictCycleWindow(lastPeriodStart, cycleLength, lutealPhase).ovulationDate,
        );
      } else {
        expect(window.ovulationDate).toBeNull();
      }
    });
  }

  it("keeps the median window outside the range mode", () => {
    expect(predictFertileWindow("2026-03-01", 28, 14, null)).toEqual(
      predictCycleWindow("2026-03-01", 28, 14),
    );
  });
});
