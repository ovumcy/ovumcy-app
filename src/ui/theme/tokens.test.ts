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
