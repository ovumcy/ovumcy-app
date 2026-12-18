// Palette mirrors ovumcy-web's `:root` / `[data-theme="dark"]` tokens
// (web/src/css/input.css). Calendar, ribbon and phase colours are a separate
// family and keep their own values; `tokens.test.ts` measures the pairs below.
export const lightColors = {
  background: "#faf7f4",
  surface: "#fffefd",
  surfaceMuted: "#f6f1ee",
  surfaceStrong: "#f8f4f1",
  surfaceTint: "rgba(255, 254, 253, 0.9)",
  surfaceElevated: "#fffefd",
  text: "#332339",
  textMuted: "#6f6271",
  accent: "#783eb0",
  accentSecondary: "#d9c6ec",
  accentStrong: "#783eb0",
  // Accent as TEXT. Kept as its own token so a future fill retune cannot drop
  // text below 4.5:1 on the surfaces and the selection fill it sits on.
  accentText: "#783eb0",
  // The selected state's fill (web `--selection-surface`): chosen chip, active
  // tab. Never the only mark — the selection also carries a border or state.
  accentSoft: "#f4ecf9",
  // Text/icons on an `accent` fill. Light theme: white on violet; the dark
  // theme flips to a light fill with dark ink (web `--btn-primary-ink`).
  accentContrastText: "#ffffff",
  // A text field's whole boundary, so 3:1 against card and page (WCAG 1.4.11).
  borderField: "#8b7e8d",
  // Focus indicator for fields and custom controls.
  focusRing: "#783eb0",
  buttonSurfaceBorder: "#d9cfd7",
  destructiveBg: "rgba(252, 232, 229, 0.95)",
  destructiveBorder: "rgba(177, 86, 78, 0.4)",
  destructiveText: "#9b3d36",
  // Backdrop behind a modal dialog.
  scrim: "rgba(24, 16, 28, 0.5)",
  border: "#e2d8de",
  lineSoft: "#eae3e5",
  // Chart hairlines (ovumcy-web --chart-grid); the series is accentText and
  // the reference line borderField, as on web.
  chartGrid: "rgba(139, 126, 141, 0.2)",
  brand: "#5e2f8e",
  headerBg: "#fffefd",
  headerBorder: "#eae3e5",
  shadowSoft: "rgba(51, 35, 57, 0.06)",
  shadowStrong: "rgba(51, 35, 57, 0.14)",
  statusSuccessBg: "#e4f0e8",
  statusSuccessBorder: "rgba(114, 161, 131, 0.45)",
  statusSuccessBadgeBg: "rgba(255, 255, 255, 0.72)",
  statusSuccessText: "#4d6e57",
  statusErrorBg: "rgba(199, 117, 109, 0.16)",
  statusErrorBorder: "rgba(199, 117, 109, 0.45)",
  statusErrorBadgeBg: "rgba(255, 255, 255, 0.84)",
  statusErrorText: "#8d4b45",
  statusInfoBg: "rgba(255, 254, 253, 0.9)",
  statusInfoBorder: "#eae3e5",
  statusInfoBadgeBg: "rgba(255, 255, 255, 0.78)",
  toggleCardActiveBg: "#f4ecf9",
  toggleCardActiveBorder: "#783eb0",
  toggleCardBadgeBg: "rgba(255, 255, 255, 0.74)",
  toggleCardBadgeBorder: "rgba(139, 126, 141, 0.32)",
  toggleCardBadgeText: "#6f6271",
  toggleTrackIdleBg: "rgba(139, 126, 141, 0.18)",
  toggleTrackIdleBorder: "#8b7e8d",
  // Calendar cells (ovumcy-web --cal-* / --cal-line-*, stage 03).
  calendarPeriodBg: "rgba(199, 117, 109, 0.2)",
  calendarPeriodBorder: "#c25f55",
  calendarPredictedBg: "rgba(212, 165, 116, 0.08)",
  // Opaque amber stripe, 3:1 on the predicted fill (web darkened the hatch;
  // the predicted period stays amber here).
  calendarPredictedHatch: "#a8743a",
  calendarPredictedBorder: "#a8743a",
  calendarPreFertileBg: "rgba(255, 255, 255, 0.94)",
  calendarPreFertileBorder: "rgba(172, 136, 96, 0.56)",
  calendarFertilityEdgeBg: "rgba(217, 235, 198, 0.76)",
  calendarFertilityEdgeBorder: "#6f9156",
  calendarFertilityPeakBg: "rgba(142, 203, 134, 0.82)",
  calendarFertilityPeakBorder: "#55885a",
  calendarOvulationRing: "#5f8f69",
  calendarTentativeBg: "rgba(216, 216, 216, 0.14)",
  calendarTentativeBorder: "rgba(149, 149, 149, 0.78)",
  calendarTentativeDash: "rgba(120, 120, 120, 0.88)",
  calendarSexMarker: "#d34957",
  // Cycle card ring and ribbon (ovumcy-web --phase-* scoped to the Today
  // cycle card, --ribbon-phase withheld, --cal-fertile-ink): the mockup's
  // saturated fills, darkened to 3:1 on the card and on both tint glows.
  ribbonMenstrual: "#d65870",
  ribbonFollicular: "#5088c8",
  ribbonOvulation: "#28967a",
  ribbonLuteal: "#966ac4",
  // Withheld and fertile darkened the same way; the peak a deeper green than
  // the fertile run, so the fertile confidence tiers stay apart.
  ribbonWithheld: "#8d857c",
  ribbonFertile: "rgba(93, 133, 101, 0.9)",
  ribbonFertilePeak: "#3f7f37",
  // The cycle card's glows and botanical sprig (web --card-tint-*, --card-leaf).
  cycleCardTintWarm: "#ffeadf",
  cycleCardTintCool: "#f1e8f9",
  cycleCardLeaf: "#b583a4",
  // Mood-scale faces (decoration; each tile is named by its word).
  moodFaceVeryBad: "#e3d5f5",
  moodFaceBad: "#d3e4f7",
  moodFaceOkay: "#f6e3a1",
  moodFaceGood: "#ffd2ad",
  moodFaceGreat: "#f8c2d3",
  moodFaceInk: "#3b2a40",
  moodFaceCheek: "rgba(236, 120, 120, 0.55)",
  dangerCardBg: "#fff7f7",
  dangerCardBorder: "rgba(220, 38, 38, 0.22)",
  dangerTitle: "#b91c1c",
  dangerPanelBg: "rgba(255, 244, 244, 0.92)",
  dangerPanelBorder: "rgba(185, 28, 28, 0.12)",
};

export const darkColors = {
  background: "#18151d",
  surface: "#24202c",
  surfaceMuted: "#2c2735",
  surfaceStrong: "#2a2533",
  surfaceTint: "rgba(36, 32, 44, 0.9)",
  surfaceElevated: "#2a2533",
  text: "#f9f2fa",
  textMuted: "#bcb1c5",
  accent: "#d4adff",
  accentSecondary: "#6b5487",
  accentStrong: "#d4adff",
  accentText: "#d4adff",
  accentSoft: "#3a2e49",
  accentContrastText: "#2a1838",
  borderField: "#857a90",
  focusRing: "#d4adff",
  buttonSurfaceBorder: "#4a4054",
  destructiveBg: "rgba(105, 49, 49, 0.82)",
  destructiveBorder: "rgba(196, 108, 108, 0.58)",
  destructiveText: "#ffd3d0",
  scrim: "rgba(6, 4, 10, 0.6)",
  border: "#4a4054",
  lineSoft: "#3c3444",
  chartGrid: "rgba(169, 146, 184, 0.22)",
  brand: "#f1e4ff",
  headerBg: "#1d1a23",
  headerBorder: "#3c3444",
  shadowSoft: "rgba(6, 4, 10, 0.32)",
  shadowStrong: "rgba(6, 4, 10, 0.55)",
  statusSuccessBg: "#2c4a3a",
  statusSuccessBorder: "rgba(132, 189, 154, 0.52)",
  statusSuccessBadgeBg: "rgba(24, 40, 31, 0.9)",
  statusSuccessText: "#d8f4e2",
  statusErrorBg: "rgba(128, 59, 59, 0.42)",
  statusErrorBorder: "rgba(215, 119, 119, 0.5)",
  statusErrorBadgeBg: "rgba(54, 22, 22, 0.94)",
  statusErrorText: "#ffd7d4",
  statusInfoBg: "rgba(36, 32, 44, 0.9)",
  statusInfoBorder: "#3c3444",
  statusInfoBadgeBg: "rgba(29, 26, 35, 0.92)",
  toggleCardActiveBg: "#3a2e49",
  toggleCardActiveBorder: "#d4adff",
  toggleCardBadgeBg: "rgba(42, 37, 51, 0.9)",
  toggleCardBadgeBorder: "rgba(188, 177, 197, 0.28)",
  toggleCardBadgeText: "#f9f2fa",
  toggleTrackIdleBg: "rgba(133, 122, 144, 0.3)",
  toggleTrackIdleBorder: "#857a90",
  // Calendar cells (ovumcy-web --cal-* / --cal-line-*, stage 03).
  calendarPeriodBg: "rgba(222, 143, 136, 0.24)",
  calendarPeriodBorder: "rgba(222, 143, 136, 0.7)",
  calendarPredictedBg: "rgba(212, 165, 116, 0.08)",
  calendarPredictedHatch: "#93745a",
  calendarPredictedBorder: "rgba(210, 147, 92, 0.82)",
  calendarPreFertileBg: "rgba(39, 32, 52, 0.92)",
  calendarPreFertileBorder: "rgba(148, 126, 181, 0.62)",
  calendarFertilityEdgeBg: "rgba(92, 125, 86, 0.5)",
  calendarFertilityEdgeBorder: "rgba(110, 148, 109, 0.92)",
  calendarFertilityPeakBg: "rgba(78, 136, 79, 0.58)",
  calendarFertilityPeakBorder: "rgba(152, 212, 148, 0.78)",
  calendarOvulationRing: "rgba(137, 179, 154, 0.8)",
  calendarTentativeBg: "rgba(121, 121, 121, 0.18)",
  calendarTentativeBorder: "rgba(170, 170, 170, 0.72)",
  calendarTentativeDash: "rgba(209, 209, 209, 0.88)",
  calendarSexMarker: "#e87d88",
  // Cycle card ring and ribbon (see the light palette).
  ribbonMenstrual: "#f58da0",
  ribbonFollicular: "#8abcef",
  ribbonOvulation: "#5bc9ad",
  ribbonLuteal: "#bf9ae6",
  ribbonWithheld: "#807c87",
  ribbonFertile: "rgba(164, 203, 174, 0.9)",
  ribbonFertilePeak: "#98d494",
  cycleCardTintWarm: "#472d37",
  cycleCardTintCool: "#392e50",
  cycleCardLeaf: "#d4a1cb",
  // Mood-scale faces (decoration; each tile is named by its word).
  moodFaceVeryBad: "#e3d5f5",
  moodFaceBad: "#d3e4f7",
  moodFaceOkay: "#f6e3a1",
  moodFaceGood: "#ffd2ad",
  moodFaceGreat: "#f8c2d3",
  moodFaceInk: "#3b2a40",
  moodFaceCheek: "rgba(236, 120, 120, 0.55)",
  dangerCardBg: "rgba(72, 27, 35, 0.9)",
  dangerCardBorder: "rgba(248, 113, 113, 0.28)",
  dangerTitle: "#fca5a5",
  dangerPanelBg: "rgba(49, 23, 31, 0.92)",
  dangerPanelBorder: "rgba(248, 113, 113, 0.18)",
};

export type AppThemeColors = typeof lightColors;

// Web `--radius-card` (1.5rem), `--radius-control` (0.875rem), `--radius-pill`;
// the Today cycle card is rounder (28px, 23 at 640px and under).
export const radii = {
  card: 24,
  cycleCard: 28,
  cycleCardCompact: 23,
  control: 14,
  pill: 999,
} as const;

export const spacing = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
};

/**
 * Dynamic Type (OS font-scaling) policy — single source of truth.
 *
 * OS font scaling stays ENABLED everywhere. React Native's `allowFontScaling`
 * default (`true`) is never turned off in this app, so reading/body text
 * honours the user's system font-size preference in full and takes no cap at
 * all. These constants are the *only* exception: dense or fixed-geometry
 * surfaces cap `maxFontSizeMultiplier` so that a very large system font
 * degrades gracefully (shrinks/wraps inside its own box) instead of
 * overlapping neighbours or breaking a fixed grid. Caps are kept as generous
 * as each layout allows.
 *
 * Apply via `maxFontSizeMultiplier={fontScale.<tier>}` on the constrained
 * <Text>. Never disable `allowFontScaling` to "fix" a layout — cap it here
 * instead so the choice is visible, named, and consistent.
 */
export const fontScale = {
  /**
   * Fixed-geometry grids and focal figures whose container cannot grow with the
   * text: the calendar month-grid cells and weekday/today chrome, and the
   * dashboard cycle-hero number. The stats line charts draw SVG text, which
   * does not scale; their accessibility label carries the values. Tight, but still allows
   * a meaningful bump on top of the shrink-to-fit these surfaces already use.
   */
  dense: 1.3,
  /**
   * Compact single-line chrome — status/badge pills, toggle state chips, slider
   * value read-outs, and small secondary captions — that must stay on one line
   * without overlapping. Grows more than `dense` surfaces but stays bounded.
   */
  compact: 1.5,
} as const;
