import { darkColors, lightColors } from "../theme/tokens";
import { ribbonPhaseFill } from "./cycle-ribbon-primitives";

describe("ribbonPhaseFill", () => {
  it.each([
    ["menstrual", "ribbonMenstrual"],
    ["follicular", "ribbonFollicular"],
    ["ovulation", "ribbonOvulation"],
    ["luteal", "ribbonLuteal"],
    ["unknown", "ribbonWithheld"],
    ["withheld", "ribbonWithheld"],
  ] as const)("names %s with the shared %s token in both themes", (phase, token) => {
    expect(ribbonPhaseFill(lightColors, phase)).toBe(lightColors[token]);
    expect(ribbonPhaseFill(darkColors, phase)).toBe(darkColors[token]);
  });

  it("paints nothing past the cycle's own end", () => {
    expect(ribbonPhaseFill(lightColors, "beyond")).toBe("transparent");
  });
});
