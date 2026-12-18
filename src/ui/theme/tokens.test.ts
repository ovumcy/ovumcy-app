import { darkColors, lightColors } from "./tokens";

function channel(hex: string, offset: number): number {
  const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return (
    0.2126 * channel(hex, 1) +
    0.7152 * channel(hex, 3) +
    0.0722 * channel(hex, 5)
  );
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );
  return (light! + 0.05) / (dark! + 0.05);
}

describe("accentText token", () => {
  it.each([
    ["light", lightColors, [lightColors.surface, lightColors.accentSoft, lightColors.background]],
    ["dark", darkColors, [darkColors.surface, darkColors.accentSoft, darkColors.background]],
  ] as const)(
    "reaches 4.5:1 on the %s theme's surfaces and amber tint",
    (_name, colors, backgrounds) => {
      for (const background of backgrounds) {
        expect(contrast(colors.accentText, background)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

describe("accent text call sites", () => {
  // `accent`/`accentStrong`/`accentSecondary` are fills: as light-theme text
  // they measure 1.6–3.3:1. Text takes `accentText`, or `accentContrastText`
  // on an accent fill. Spinners count: non-text needs 3:1.
  it("never colour text with a fill-only accent token", () => {
    const { execFileSync } = require("node:child_process") as typeof import("node:child_process");
    const path = require("node:path") as typeof import("node:path");
    const root = path.resolve(__dirname, "..");
    const files = execFileSync("git", ["ls-files", "*.ts", "*.tsx"], { cwd: root, encoding: "utf8" })
      .split("\n")
      .filter((file) => file && !file.includes(".test."));
    const fs = require("node:fs") as typeof import("node:fs");
    const offenders = files.filter((file) =>
      /\bcolor(: |=\{)colors\.(accent|accentStrong|accentSecondary)\b/.test(
        fs.readFileSync(path.join(root, file), "utf8"),
      ),
    );
    expect(files.length).toBeGreaterThan(50);
    expect(offenders).toEqual([]);
  });

  it.each([lightColors, darkColors])("keeps text on an accent fill readable", (colors) => {
    expect(contrast(colors.accentContrastText, colors.accent)).toBeGreaterThanOrEqual(4.5);
  });
});

function flatten(color: string, backdrop: string): string {
  const match = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(color);
  if (!match) {
    return color;
  }
  const alpha = Number(match[4]);
  const mix = (index: number) => {
    const under = parseInt(backdrop.slice(1 + (index - 1) * 2, 3 + (index - 1) * 2), 16);
    const value = Math.round(Number(match[index]) * alpha + under * (1 - alpha));
    return value.toString(16).padStart(2, "0");
  };
  return `#${mix(1)}${mix(2)}${mix(3)}`;
}

describe.each([
  ["light", lightColors],
  ["dark", darkColors],
] as const)("%s palette contrast (WCAG 2.x)", (_name, colors) => {
  const readingSurfaces = [colors.background, colors.surface, colors.accentSoft];

  it("keeps body, muted and accent text at 4.5:1 on page, card and selection", () => {
    for (const background of readingSurfaces) {
      expect(contrast(colors.text, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.textMuted, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.accentText, background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("gives field borders and the focus ring 3:1 against page and card", () => {
    for (const background of [colors.background, colors.surface]) {
      expect(contrast(colors.borderField, background)).toBeGreaterThanOrEqual(3);
      expect(contrast(colors.focusRing, background)).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps status and destructive text readable on their own fills", () => {
    const pairs = [
      [colors.statusSuccessText, colors.statusSuccessBg],
      [colors.statusErrorText, colors.statusErrorBg],
      [colors.text, colors.statusInfoBg],
      [colors.destructiveText, colors.destructiveBg],
    ] as const;
    for (const [ink, fill] of pairs) {
      expect(contrast(ink, flatten(fill, colors.surface))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("marks a chosen tile and an on switch at 3:1 against card and selection", () => {
    for (const background of [colors.surface, colors.accentSoft]) {
      expect(contrast(colors.accent, background)).toBeGreaterThanOrEqual(3);
    }
  });

  // Calendar cells (web --cal-*): every fill sits on the card, so the alpha
  // fills are measured flattened onto `surface`.
  const calendarFills = [
    colors.calendarPeriodBg,
    colors.calendarPredictedBg,
    colors.calendarPreFertileBg,
    colors.calendarFertilityEdgeBg,
    colors.calendarFertilityPeakBg,
    colors.calendarTentativeBg,
  ].map((fill) => flatten(fill, colors.surface));

  it("keeps the day number readable on every calendar fill", () => {
    for (const fill of calendarFills) {
      expect(contrast(colors.text, fill)).toBeGreaterThanOrEqual(4.5);
      // Today's and the selected day's number: bold, 18pt+, so large text.
      expect(contrast(colors.accentText, fill)).toBeGreaterThanOrEqual(3);
    }
  });

  it("draws the predicted-period hatch stripe at 3:1 on the predicted fill", () => {
    const fill = flatten(colors.calendarPredictedBg, colors.surface);
    expect(contrast(colors.calendarPredictedHatch, fill)).toBeGreaterThanOrEqual(3);
  });

  it("draws calendar state edges and markers at 3:1 against the card", () => {
    for (const mark of [
      colors.calendarPeriodBorder,
      colors.calendarPredictedBorder,
      colors.calendarFertilityEdgeBorder,
      colors.calendarFertilityPeakBorder,
      colors.calendarOvulationRing,
      colors.calendarTentativeDash,
      colors.calendarSexMarker,
    ]) {
      expect(contrast(flatten(mark, colors.surface), colors.surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it("draws the chart series and baseline at 3:1 and keeps the grid a hairline", () => {
    expect(contrast(colors.accentText, colors.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.borderField, colors.surface)).toBeGreaterThanOrEqual(3);
    // The grid must never compete with the series it frames.
    expect(contrast(flatten(colors.chartGrid, colors.surface), colors.surface)).toBeLessThan(2);
  });

  it("draws mood-face features at 3:1 on every face", () => {
    for (const face of [
      colors.moodFaceVeryBad,
      colors.moodFaceBad,
      colors.moodFaceOkay,
      colors.moodFaceGood,
      colors.moodFaceGreat,
    ]) {
      expect(contrast(colors.moodFaceInk, face)).toBeGreaterThanOrEqual(3);
    }
  });

  // The Today cycle card (web stage 06 tails): its glows are measured stop by
  // stop, the plain card and each tint's full strength.
  const cycleCardStops = [colors.surface, colors.cycleCardTintWarm, colors.cycleCardTintCool];

  it("draws the cycle card's phase fills at 3:1 on the card and both glows", () => {
    for (const background of cycleCardStops) {
      for (const fill of [
        colors.ribbonMenstrual,
        colors.ribbonFollicular,
        colors.ribbonOvulation,
        colors.ribbonLuteal,
      ]) {
        expect(contrast(fill, background)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("draws the ribbon's withheld cells and fertile line at 3:1 on the card and both glows", () => {
    for (const background of cycleCardStops) {
      for (const fill of [
        colors.ribbonWithheld,
        colors.ribbonFertile,
        colors.ribbonFertilePeak,
      ]) {
        expect(contrast(flatten(fill, background), background)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("keeps the fertile peak a distinct tone from the fertile run", () => {
    expect(
      contrast(colors.ribbonFertilePeak, flatten(colors.ribbonFertile, colors.surface)),
    ).toBeGreaterThanOrEqual(1.2);
  });

  it("keeps the cycle card's text and start-window hatch at 4.5:1 on both glows", () => {
    for (const background of cycleCardStops) {
      expect(contrast(colors.text, background)).toBeGreaterThanOrEqual(4.5);
      // The hatch is drawn in the muted text colour straight on the card.
      expect(contrast(colors.textMuted, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.accentText, background)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
