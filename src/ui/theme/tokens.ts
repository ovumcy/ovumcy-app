export const lightColors = {
  background: "#fff9f0",
  surface: "#ffffff",
  surfaceMuted: "#fff4e8",
  surfaceStrong: "#fff8f0",
  surfaceTint: "rgba(255, 255, 255, 0.88)",
  surfaceElevated: "rgba(255, 255, 255, 0.95)",
  text: "#5a4a3a",
  textMuted: "#6f5f50",
  accent: "#d4a574",
  accentSecondary: "#e8c4a8",
  accentStrong: "#ba8350",
  // Amber for TEXT: `accentStrong` is 3.26:1 on white and 2.56:1 on
  // `accentSoft`, under the 4.5:1 floor; this shade clears it on every
  // surface and tint amber text sits on. Fills and borders keep `accentStrong`.
  accentText: "#8a5a2b",
  accentSoft: "#f4e1cd",
  // Fixed (non-themed) dark brown for text/icons on top of accent-colored
  // buttons. White text on `accent` measures ~2.2:1 (WCAG AA needs 4.5:1
  // for this font size); this shade clears >=5.2:1 against every accent
  // background used for button fills in both themes, including the web
  // gradient's lighter stop. Deliberately identical across light/dark so
  // it stays correct if `accent`/`accentStrong` are retuned independently.
  accentContrastText: "#3d2a1a",
  border: "#ecd9c6",
  lineSoft: "#ecd9c6",
  brand: "#4a3d6a",
  headerBg: "rgba(255, 249, 240, 0.9)",
  headerBorder: "#ecd9c6",
  bgGlowPrimary: "rgba(232, 196, 168, 0.44)",
  bgGlowSecondary: "rgba(212, 165, 116, 0.24)",
  bgStripes: "rgba(207, 167, 128, 0.1)",
  shadowSoft: "rgba(174, 126, 73, 0.16)",
  shadowStrong: "rgba(174, 126, 73, 0.22)",
  statusSuccessBg: "rgba(244, 225, 205, 0.86)",
  statusSuccessBorder: "rgba(186, 131, 80, 0.34)",
  statusSuccessBadgeBg: "rgba(255,255,255,0.72)",
  statusSuccessText: "#7d522b",
  statusErrorBg: "rgba(255, 244, 244, 0.96)",
  statusErrorBorder: "rgba(220, 38, 38, 0.22)",
  statusErrorBadgeBg: "rgba(255,255,255,0.84)",
  statusErrorText: "#b42318",
  statusInfoBg: "rgba(255, 244, 232, 0.82)",
  statusInfoBorder: "rgba(188, 165, 138, 0.24)",
  statusInfoBadgeBg: "rgba(255,255,255,0.78)",
  toggleCardActiveBg: "rgba(255, 240, 236, 0.96)",
  toggleCardActiveBorder: "rgba(199,117,109,0.52)",
  toggleCardBadgeBg: "rgba(255,255,255,0.74)",
  toggleCardBadgeBorder: "rgba(188,165,138,0.32)",
  toggleCardBadgeText: "#6f5f50",
  toggleTrackIdleBg: "rgba(218,205,189,0.36)",
  toggleTrackIdleBorder: "rgba(188,165,138,0.48)",
  calendarSelectedBorder: "rgba(186, 131, 80, 0.95)",
  calendarSelectedRing: "rgba(212, 165, 116, 0.56)",
  calendarPeriodBg: "rgba(199, 117, 109, 0.18)",
  calendarPeriodBorder: "rgba(199, 117, 109, 0.7)",
  calendarPredictedBg: "rgba(232, 196, 168, 0.34)",
  calendarPredictedBorder: "rgba(192, 140, 83, 0.92)",
  calendarPreFertileBg: "rgba(250, 244, 237, 0.98)",
  calendarPreFertileBorder: "rgba(145, 108, 67, 0.78)",
  calendarFertileBg: "rgba(184, 212, 193, 0.37)",
  calendarFertileBorder: "rgba(137, 170, 145, 0.7)",
  calendarFertilityEdgeBg: "#d6e5c8",
  calendarFertilityEdgeBorder: "rgba(126, 157, 103, 0.9)",
  calendarFertilityPeakBg: "#a9cfaa",
  calendarFertilityPeakBorder: "rgba(75, 131, 78, 0.92)",
  calendarOvulationBg: "#e4edd1",
  calendarOvulationBorder: "rgba(196, 147, 60, 0.96)",
  calendarTentativeBg: "rgba(216, 216, 216, 0.22)",
  calendarTentativeBorder: "rgba(126, 126, 126, 0.9)",
  calendarDataMarkerBg: "rgba(186, 131, 80, 0.92)",
  calendarOvulationMarkerBg: "#f4d58d",
  calendarOvulationDashBg: "rgba(149, 149, 149, 0.88)",
  // Cycle ribbon (ovumcy-web --ribbon-phase / --cal-fertile-*).
  ribbonMenstrual: "rgb(199, 117, 109)",
  ribbonFollicular: "rgb(160, 196, 232)",
  ribbonOvulation: "rgb(24, 152, 142)",
  ribbonLuteal: "rgb(183, 161, 212)",
  ribbonWithheld: "rgb(179, 174, 168)",
  ribbonFertile: "rgba(112, 155, 120, 0.9)",
  ribbonFertilePeak: "rgb(142, 203, 134)",
  dangerCardBg: "#fff7f7",
  dangerCardBorder: "rgba(220, 38, 38, 0.22)",
  dangerTitle: "#b91c1c",
  dangerPanelBg: "rgba(255, 244, 244, 0.92)",
  dangerPanelBorder: "rgba(185, 28, 28, 0.12)",
};

export const darkColors = {
  background: "#18141f",
  surface: "#241f2f",
  surfaceMuted: "#2b2439",
  surfaceStrong: "#2f283e",
  surfaceTint: "rgba(38, 31, 50, 0.82)",
  surfaceElevated: "rgba(46, 38, 60, 0.92)",
  text: "#efe6df",
  textMuted: "#cbbfb7",
  accent: "#d2935c",
  accentSecondary: "#a87a57",
  accentStrong: "#f0b57f",
  accentText: "#f0b57f",
  accentSoft: "#433024",
  // Same fixed shade as light theme — see the comment on lightColors.
  accentContrastText: "#3d2a1a",
  border: "#65547e",
  lineSoft: "rgba(116, 96, 145, 0.58)",
  brand: "#ece3ff",
  headerBg: "rgba(24, 20, 31, 0.9)",
  headerBorder: "rgba(101, 84, 126, 0.65)",
  bgGlowPrimary: "rgba(141, 104, 189, 0.18)",
  bgGlowSecondary: "rgba(226, 152, 109, 0.14)",
  bgStripes: "rgba(138, 118, 170, 0.13)",
  shadowSoft: "rgba(8, 5, 12, 0.45)",
  shadowStrong: "rgba(6, 4, 10, 0.6)",
  statusSuccessBg: "rgba(72, 52, 35, 0.92)",
  statusSuccessBorder: "rgba(240, 181, 127, 0.34)",
  statusSuccessBadgeBg: "rgba(41, 31, 23, 0.92)",
  statusSuccessText: "#ffd6b4",
  statusErrorBg: "rgba(83, 34, 34, 0.92)",
  statusErrorBorder: "rgba(255, 145, 145, 0.28)",
  statusErrorBadgeBg: "rgba(54, 22, 22, 0.94)",
  statusErrorText: "#ffd3d3",
  statusInfoBg: "rgba(52, 42, 66, 0.9)",
  statusInfoBorder: "rgba(123, 103, 150, 0.34)",
  statusInfoBadgeBg: "rgba(36, 29, 46, 0.92)",
  toggleCardActiveBg: "rgba(67, 48, 36, 0.94)",
  toggleCardActiveBorder: "rgba(240, 181, 127, 0.46)",
  toggleCardBadgeBg: "rgba(46, 38, 60, 0.9)",
  toggleCardBadgeBorder: "rgba(175, 153, 204, 0.28)",
  toggleCardBadgeText: "#efe6df",
  toggleTrackIdleBg: "rgba(93, 78, 119, 0.44)",
  toggleTrackIdleBorder: "rgba(175, 153, 204, 0.34)",
  calendarSelectedBorder: "rgba(240, 181, 127, 0.9)",
  calendarSelectedRing: "rgba(210, 147, 92, 0.62)",
  calendarPeriodBg: "rgba(130, 73, 70, 0.34)",
  calendarPeriodBorder: "rgba(222, 143, 136, 0.82)",
  calendarPredictedBg: "rgba(124, 97, 49, 0.28)",
  calendarPredictedBorder: "rgba(216, 176, 98, 0.82)",
  calendarPreFertileBg: "rgba(39, 32, 52, 0.92)",
  calendarPreFertileBorder: "rgba(148, 126, 181, 0.62)",
  calendarFertileBg: "rgba(69, 109, 88, 0.34)",
  calendarFertileBorder: "rgba(137, 179, 154, 0.8)",
  calendarFertilityEdgeBg: "rgba(92, 125, 86, 0.5)",
  calendarFertilityEdgeBorder: "rgba(145, 179, 131, 0.92)",
  calendarFertilityPeakBg: "rgba(78, 136, 79, 0.58)",
  calendarFertilityPeakBorder: "rgba(119, 210, 129, 0.9)",
  calendarOvulationBg: "rgba(84, 122, 79, 0.5)",
  calendarOvulationBorder: "rgba(239, 203, 139, 0.96)",
  calendarTentativeBg: "rgba(121, 121, 121, 0.18)",
  calendarTentativeBorder: "rgba(170, 170, 170, 0.72)",
  calendarDataMarkerBg: "rgba(240, 181, 127, 0.92)",
  calendarOvulationMarkerBg: "#efcb8b",
  calendarOvulationDashBg: "rgba(209, 209, 209, 0.88)",
  // Cycle ribbon (ovumcy-web --ribbon-phase / --cal-fertile-*).
  ribbonMenstrual: "rgb(222, 143, 136)",
  ribbonFollicular: "rgb(68, 110, 160)",
  ribbonOvulation: "rgb(92, 210, 192)",
  ribbonLuteal: "rgb(121, 96, 160)",
  ribbonWithheld: "rgb(112, 108, 118)",
  ribbonFertile: "rgba(164, 203, 174, 0.9)",
  ribbonFertilePeak: "rgb(152, 212, 148)",
  dangerCardBg: "rgba(72, 27, 35, 0.9)",
  dangerCardBorder: "rgba(248, 113, 113, 0.28)",
  dangerTitle: "#fca5a5",
  dangerPanelBg: "rgba(49, 23, 31, 0.92)",
  dangerPanelBorder: "rgba(248, 113, 113, 0.18)",
};

export type AppThemeColors = typeof lightColors;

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
   * text: the calendar month-grid cells and weekday/today chrome, the stats bar
   * chart columns, and the dashboard cycle-hero number. Tight, but still allows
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
