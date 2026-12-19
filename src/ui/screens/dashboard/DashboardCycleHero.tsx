import { Feather } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import type { DashboardCycleHeroViewData } from "../../../services/dashboard-view-service";
import type { AppThemeColors } from "../../theme/tokens";
import { fontScale, radii, spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import { DashboardCycleRibbon } from "./DashboardCycleRibbon";

type DashboardCycleHeroProps = {
  viewData: DashboardCycleHeroViewData;
};

type PhaseTone = DashboardCycleHeroViewData["phaseSegments"][number]["tone"];

// The ring is drawn in the web ring's 120-unit viewBox
// (dashboard_cycle_hero_ring.go) and scaled to its box.
const RING_VIEWBOX = 120;
const RING_RADIUS = 48;
const RING_FERTILE_RADIUS = 55;
const RING_STROKE_WIDTH = 6.5;
// Two arcs are this far apart along the circle, in viewBox units; the round
// caps take the stroke width out of it, so the gap that shows is 3.5.
const RING_GAP = 10;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const RING_SIZE_BESIDE_RIBBON = 112;
const RING_SIZE_ALONE = 144;
// The web card stacks its cycle column once it is 16em wide or less, which a
// phone reaches at large text sizes. 32 stands in for the screen's gutters.
const STACK_AT_CARD_EMS = 16;
const SCREEN_GUTTERS = 32;
const BASE_FONT_SIZE = 16;
// The scale ticks start just inside the arcs (radius 48 less half the stroke);
// a longer tick every fifth day (web dashboardCycleRingTicks).
const RING_TICK_RADIUS = 42;
const RING_TICK_LENGTH = 1.6;
const RING_TICK_LENGTH_LONG = 2.8;
const RING_WINDOW_DOT_RADIUS = 1.9;
// Web's phone breakpoint: the card's radius and glows step down at 640px.
const COMPACT_CARD_WIDTH = 640;
// The glows, in points (web 5.5rem / 4.5rem at 3rem on a phone, 10rem / 8rem
// at 5rem wider), confined to the ring part of the card. With the ribbon off
// and the map closed they spread over the whole card (web tails 2: 85% x 22rem
// and 75% x 26rem at 12rem; 80% x 11rem and 75% x 13rem at 5rem on a phone).
const CARD_GLOWS = {
  compact: { warmRx: 0.7, warmRadius: 88, coolRx: 0.6, coolCentre: 48, coolRadius: 72 },
  wide: { warmRx: 0.7, warmRadius: 160, coolRx: 0.6, coolCentre: 80, coolRadius: 128 },
  spreadCompact: { warmRx: 0.8, warmRadius: 176, coolRx: 0.75, coolCentre: 80, coolRadius: 208 },
  spreadWide: { warmRx: 0.85, warmRadius: 352, coolRx: 0.75, coolCentre: 192, coolRadius: 416 },
} as const;
// The next-period row keeps its date at the far edge on a card 20em wide.
const SPLIT_ROW_AT_CARD_EMS = 20;
// Web tails 2: the ring-only day number is 3rem on a phone, a third of the ring.
const RING_VALUE_RATIO_ALONE = 1 / 3;
const RING_VALUE_RATIO_BESIDE_RIBBON = 0.29;

export function DashboardCycleHero({ viewData }: DashboardCycleHeroProps) {
  const styles = useThemedStyles(createStyles);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const activePhase = viewData.phaseCards.find((phaseCard) => phaseCard.active) ?? null;
  const showsRibbon = viewData.ribbon !== null;
  // The approximate qualifier is a safety reading of the phase, so it stays
  // in view; the regular cycle length moves into the map.
  const showsDetailUnderPhase = activePhase !== null && viewData.state === "approximate";
  const mapDetail =
    activePhase !== null && viewData.state === "regular" ? viewData.detail : "";
  // The map holds the phase grid (and the regular detail, which needs an active
  // phase). Without a grid the ovulation line explains what is withheld, so it
  // stays in view instead.
  const showsMap = !showsRibbon && viewData.phaseCards.length > 0;
  const { fontScale: osFontScale, width: windowWidth } = useWindowDimensions();
  const cardEms = (windowWidth - SCREEN_GUTTERS) / (BASE_FONT_SIZE * osFontScale);
  const isStacked = cardEms <= STACK_AT_CARD_EMS;
  const isRowSplit = cardEms >= SPLIT_ROW_AT_CARD_EMS;
  const ringSize = showsRibbon && !isStacked ? RING_SIZE_BESIDE_RIBBON : RING_SIZE_ALONE;
  const isCompact = windowWidth <= COMPACT_CARD_WIDTH;
  // The phase is read off the projected cycle; an unknown band names none.
  const showsForecastEyebrow = activePhase !== null && activePhase.key !== "unknown";

  return (
    <View
      style={[styles.card, isCompact ? styles.cardCompact : null]}
      testID="dashboard-cycle-hero"
    >
      <CycleCardDecor isCompact={isCompact} spread={!showsRibbon && !isMapOpen} />
      <View
        accessibilityLabel={buildDashboardCycleHeroAccessibilityLabel(viewData)}
        accessible
        style={styles.summary}
        testID="dashboard-cycle-hero-summary"
      >
        <View
          style={[styles.leadRow, isStacked ? styles.leadRowStacked : null]}
          testID="dashboard-cycle-hero-lead-row"
        >
          {viewData.showRing ? (
            <DashboardCycleRing
              size={ringSize}
              valueRatio={showsRibbon ? RING_VALUE_RATIO_BESIDE_RIBBON : RING_VALUE_RATIO_ALONE}
              viewData={viewData}
            />
          ) : (
            <View style={styles.leadPlain} testID="dashboard-cycle-hero-lead">
              <Text
                maxFontSizeMultiplier={fontScale.dense}
                numberOfLines={1}
                style={styles.leadValue}
                testID="dashboard-cycle-hero-value"
              >
                {resolveDisplayedHeroValue(viewData)}
              </Text>
              <Text maxFontSizeMultiplier={fontScale.dense} style={styles.dayCaption}>
                {viewData.dayCaption}
              </Text>
            </View>
          )}

          <View style={[styles.statusColumn, isStacked ? styles.statusColumnStacked : null]}>
            {activePhase ? (
              <>
                {showsForecastEyebrow ? (
                  <Text style={styles.eyebrow} testID="dashboard-cycle-hero-eyebrow">
                    {viewData.forecastEyebrow}
                  </Text>
                ) : null}
                <Text style={styles.phaseName} testID="dashboard-cycle-hero-phase">
                  {activePhase.label}
                </Text>
                {viewData.fertileWindowLabel ? (
                  <View style={styles.fertileChip} testID="dashboard-cycle-hero-fertile">
                    <Feather name="feather" size={14} style={styles.fertileChipIcon} />
                    <Text style={styles.fertileChipText}>{viewData.fertileWindowLabel}</Text>
                  </View>
                ) : null}
                {showsDetailUnderPhase ? (
                  <Text style={styles.mutedLine} testID="dashboard-cycle-hero-detail">
                    {viewData.detail}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text style={styles.statusHeadline} testID="dashboard-cycle-hero-detail">
                {viewData.detail}
              </Text>
            )}
          </View>
        </View>

        {viewData.ribbon ? (
          <>
            <View style={styles.divider} />
            <DashboardCycleRibbon viewData={viewData.ribbon} />
          </>
        ) : null}

        {viewData.nextPeriod || viewData.caption ? <View style={styles.divider} /> : null}

        {viewData.nextPeriod ? (
          <View
            style={[styles.nextPeriodRow, isRowSplit ? styles.nextPeriodRowSplit : null]}
            testID="dashboard-cycle-hero-next-period"
          >
            <View style={styles.nextPeriodLabelGroup}>
              <Feather name="droplet" size={16} style={styles.nextPeriodIcon} />
              <Text style={styles.nextPeriodLabel}>{viewData.nextPeriod.label}</Text>
            </View>
            <Text
              style={[
                styles.nextPeriodValue,
                isCompact ? styles.nextPeriodValueCompact : null,
                isRowSplit ? styles.nextPeriodValueSplit : null,
              ]}
              testID="dashboard-cycle-hero-next-period-value"
            >
              {viewData.nextPeriod.value}
            </Text>
          </View>
        ) : viewData.caption ? (
          <Text style={styles.caption} testID="dashboard-cycle-hero-caption">
            {viewData.caption}
          </Text>
        ) : null}

        {!showsMap && viewData.upcomingOvulationLabel ? (
          <Text style={styles.mutedLine} testID="dashboard-cycle-hero-upcoming-ovulation">
            {viewData.upcomingOvulationLabel}
          </Text>
        ) : null}
      </View>

      {showsMap ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: isMapOpen }}
            hitSlop={4}
            onPress={() => setIsMapOpen((current) => !current)}
            style={styles.mapToggle}
            testID="dashboard-cycle-map-toggle"
          >
            <Text style={styles.mapToggleLabel}>{viewData.cycleMapLabel}</Text>
            <Feather
              name={isMapOpen ? "chevron-up" : "chevron-down"}
              size={20}
              style={styles.mapToggleIcon}
            />
          </Pressable>
          {isMapOpen ? (
            <View style={styles.mapBody} testID="dashboard-cycle-map">
              <DashboardPhaseGrid phaseCards={viewData.phaseCards} />
              {mapDetail ? <Text style={styles.mutedLine}>{mapDetail}</Text> : null}
              {viewData.upcomingOvulationLabel ? (
                <Text
                  style={styles.mutedLine}
                  testID="dashboard-cycle-hero-upcoming-ovulation"
                >
                  {viewData.upcomingOvulationLabel}
                </Text>
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function DashboardCycleRing({
  size,
  valueRatio,
  viewData,
}: {
  size: number;
  valueRatio: number;
  viewData: DashboardCycleHeroViewData;
}) {
  const styles = useThemedStyles(createStyles);
  const ringDays = viewData.ringScale?.days ?? 0;
  const arcs = useMemo(
    () =>
      splitAroundStartWindow(viewData.phaseSegments, viewData.ringScale).flatMap((segment) => {
        const arc = resolveRingArc(segment.startPercent, segment.endPercent);
        const d = buildArcPath(arc.start, arc.end, RING_RADIUS);
        return d ? [{ d, key: segment.key, short: arc.short, tone: segment.tone }] : [];
      }),
    [viewData.phaseSegments, viewData.ringScale],
  );
  const ticks = useMemo(() => buildRingTicks(ringDays), [ringDays]);
  const windowDots = (viewData.ringScale?.windowDays ?? []).map((day) => ({
    day,
    ...resolveArcPoint((day - 0.5) / ringDays, RING_RADIUS),
  }));
  const fertileArc = viewData.fertileSegment
    ? buildArcPath(
        viewData.fertileSegment.startPercent,
        viewData.fertileSegment.endPercent,
        RING_FERTILE_RADIUS,
      )
    : null;
  const todayPoint =
    viewData.progressPercent !== null
      ? resolveArcPoint(viewData.progressPercent, RING_RADIUS)
      : null;
  const palette = StyleSheet.flatten(styles.ringPalette) as { color: string };

  return (
    <View
      style={[styles.ringShell, { height: size, width: size }]}
      testID="dashboard-cycle-hero-ring"
    >
      <Svg
        height={size}
        style={styles.ringSvg}
        viewBox={`0 0 ${String(RING_VIEWBOX)} ${String(RING_VIEWBOX)}`}
        width={size}
      >
        {/* The phases draw the ring; a track shows only where none is drawn,
            so an unknown day still sits in a ring. */}
        {arcs.length === 0 ? (
          <Circle
            cx={RING_VIEWBOX / 2}
            cy={RING_VIEWBOX / 2}
            fill="none"
            r={RING_RADIUS}
            stroke={resolveColor(styles.ringTrack)}
            strokeWidth={RING_STROKE_WIDTH}
            testID="dashboard-cycle-hero-ring-track"
          />
        ) : null}
        {ticks ? (
          <Path
            d={ticks}
            fill="none"
            opacity={0.36}
            stroke={resolveColor(styles.ringTicks)}
            strokeLinecap="round"
            strokeWidth={0.7}
            testID="dashboard-cycle-hero-ring-ticks"
          />
        ) : null}
        {arcs.map((segment) => (
          <Path
            d={segment.d}
            fill="none"
            key={segment.key}
            stroke={resolveArcStrokeColor(styles, segment.tone)}
            // An arc narrower than a round-capped dash and its gap is cut
            // square, so its caps cannot reach into a neighbour.
            strokeLinecap={segment.short ? "butt" : "round"}
            strokeWidth={RING_STROKE_WIDTH}
            testID={`dashboard-cycle-hero-arc-${segment.key}`}
          />
        ))}
        {fertileArc ? (
          <Path
            d={fertileArc}
            fill="none"
            stroke={resolveColor(styles.ringFertile)}
            strokeLinecap="round"
            strokeWidth={1.8}
            testID="dashboard-cycle-hero-fertile-arc"
          />
        ) : null}
        {/* The days the next period may start on: dots where the arcs leave
            the gap at 12 o'clock open. */}
        {windowDots.map((dot) => (
          <Circle
            cx={dot.x}
            cy={dot.y}
            fill={resolveColor(styles.phaseSegmentPeriod)}
            key={dot.day}
            r={RING_WINDOW_DOT_RADIUS}
            testID={`dashboard-cycle-hero-ring-window-${String(dot.day)}`}
          />
        ))}
        {todayPoint ? (
          <>
            <Circle
              cx={todayPoint.x}
              cy={todayPoint.y}
              fill={resolveColor(styles.ringToday)}
              r={4.5}
              stroke={palette.color}
              strokeWidth={1.2}
              testID="dashboard-cycle-hero-today-marker"
            />
            <Circle cx={todayPoint.x} cy={todayPoint.y} fill={palette.color} r={1.5} />
          </>
        ) : null}
      </Svg>
      {/* The inner edge of the arcs is 0.75 of the box wide; 0.72 keeps the
          caption ("день цикла") whole at the 112 pt size. */}
      <View style={[styles.ringCenter, { maxWidth: size * 0.72 }]}>
        <Text
          adjustsFontSizeToFit
          // The ring-only 48pt figure is already past 200% of body text; it grows
          // less so a two-line caption (it, da at 1.3) stays inside the arcs.
          maxFontSizeMultiplier={valueRatio === RING_VALUE_RATIO_ALONE ? 1.15 : fontScale.dense}
          minimumFontScale={0.7}
          numberOfLines={1}
          style={[
            styles.ringValue,
            { fontSize: Math.round(size * valueRatio), lineHeight: Math.round(size * valueRatio) + 6 },
          ]}
          testID="dashboard-cycle-hero-value"
        >
          {resolveDisplayedHeroValue(viewData)}
        </Text>
        {/* A long locale's caption wraps to a second centred line instead of
            being cut off inside the ring. */}
        <Text
          adjustsFontSizeToFit
          maxFontSizeMultiplier={fontScale.dense}
          minimumFontScale={0.8}
          numberOfLines={2}
          style={styles.dayCaption}
          testID="dashboard-cycle-hero-day-caption"
        >
          {viewData.dayCaption}
        </Text>
      </View>
    </View>
  );
}

// The mockup's card dressing: a peach glow top left, a lavender one on the
// right, the botanical sprig behind the text. Decoration only.
function CycleCardDecor({ isCompact, spread }: { isCompact: boolean; spread: boolean }) {
  const styles = useThemedStyles(createStyles);
  const glows = spread
    ? isCompact
      ? CARD_GLOWS.spreadCompact
      : CARD_GLOWS.spreadWide
    : isCompact
      ? CARD_GLOWS.compact
      : CARD_GLOWS.wide;
  const height = glows.coolCentre + glows.coolRadius;
  const warm = resolveColor(styles.cardTintWarm);
  const cool = resolveColor(styles.cardTintCool);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="dashboard-cycle-hero-decor"
    >
      <Svg
        height={height}
        style={styles.glow}
        testID={spread ? "dashboard-cycle-hero-glow-spread" : "dashboard-cycle-hero-glow"}
        width="100%"
      >
        <Defs>
          <RadialGradient
            cx={-0.05}
            cy={0}
            id="cycle-card-glow-warm"
            rx={glows.warmRx}
            ry={glows.warmRadius / height}
          >
            <Stop offset={0} stopColor={warm} stopOpacity={1} />
            <Stop offset={1} stopColor={warm} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient
            cx={1.05}
            cy={glows.coolCentre / height}
            id="cycle-card-glow-cool"
            rx={glows.coolRx}
            ry={glows.coolRadius / height}
          >
            <Stop offset={0} stopColor={cool} stopOpacity={1} />
            <Stop offset={1} stopColor={cool} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect fill="url(#cycle-card-glow-warm)" height="100%" width="100%" />
        <Rect fill="url(#cycle-card-glow-cool)" height="100%" width="100%" />
      </Svg>
      <View style={[styles.sprig, isCompact ? styles.sprigCompact : null]}>
        <Svg fill="none" height="100%" viewBox="0 0 180 225" width="100%">
          <Path
            d={SPRIG_LEAVES}
            stroke={resolveColor(styles.cardLeaf)}
            strokeWidth={1.1}
          />
          <Path d={SPRIG_VEINS} stroke={resolveColor(styles.cardLeaf)} strokeWidth={1.1} />
        </Svg>
      </View>
    </View>
  );
}

// Web dashboard.html .dashboard-cycle-sprig.
const SPRIG_LEAVES =
  "M196-5C152 24 104 78 67 183M126 64C81 64 58 105 24 107 57 116 97 96 126 64ZM152 35Q109-1 76 5C105 24 125 36 152 35ZM90 128Q152 124 174 76 120 83 90 128ZM110 84Q93 31 43 27 82 59 110 84ZM80 148Q122 139 130 217 109 174 80 148ZM102 101Q66 123 53 152 101 134 102 101Z";
const SPRIG_VEINS = "M126 64Q85 97 24 107M90 128Q150 100 174 76M152 35 76 5M110 84Q82 43 43 27M80 148 130 217";

function DashboardPhaseGrid({
  phaseCards,
}: {
  phaseCards: DashboardCycleHeroViewData["phaseCards"];
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.phaseGrid} testID="dashboard-cycle-hero-phase-grid">
      {phaseCards.map((phaseCard) => (
        <View
          key={phaseCard.key}
          style={[styles.phaseCard, phaseCard.active ? styles.phaseCardActive : null]}
          // Phase name and its day range are one fact; the coloured dot
          // beside them carries no separate meaning.
          accessibilityLabel={`${phaseCard.label}. ${phaseCard.rangeLabel}`}
          accessibilityState={{ selected: phaseCard.active }}
          accessible
          testID={`dashboard-cycle-hero-phase-card-${phaseCard.key}`}
        >
          <View style={styles.phaseCardHeader}>
            <View style={[styles.phaseDot, resolvePhaseDotStyle(styles, phaseCard.tone)]} />
            <Text maxFontSizeMultiplier={fontScale.dense} style={styles.phaseCardLabel}>
              {phaseCard.label}
            </Text>
          </View>
          <Text maxFontSizeMultiplier={fontScale.dense} style={styles.phaseCardRange}>
            {phaseCard.rangeLabel}
          </Text>
        </View>
      ))}
    </View>
  );
}

// The ring's centre fits a day number, not a word: "Unknown" and its
// translations broke mid-word there. A dash stands in visually (the web
// dashboard's no-data lead day); the summary's accessibility label keeps the word.
const HERO_UNKNOWN_DAY_GLYPH = "—";

function resolveDisplayedHeroValue(viewData: DashboardCycleHeroViewData): string {
  return viewData.state === "unknown" ? HERO_UNKNOWN_DAY_GLYPH : viewData.value;
}

function buildDashboardCycleHeroAccessibilityLabel(
  viewData: DashboardCycleHeroViewData,
): string {
  const activePhase = viewData.phaseCards.find((phaseCard) => phaseCard.active)?.label ?? "";

  return [
    // An unknown day reads as "Day: unknown", not as the capitalised value
    // glued onto the title ("Day Unknown").
    viewData.state === "unknown"
      ? `${viewData.title}: ${viewData.value.toLowerCase()}`
      : `${viewData.title} ${viewData.value}`,
    activePhase,
    viewData.fertileWindowLabel ?? "",
    viewData.detail,
    viewData.caption,
    viewData.upcomingOvulationLabel ?? "",
    viewData.ribbon?.accessibilityLabel ?? "",
  ]
    // A part that is a full sentence ("…when it starts.") keeps no full stop of
    // its own, or the join reads "starts.. Next period".
    .map((value) => value.trim().replace(/\.+$/, ""))
    .filter((value) => value.length > 0)
    .join(". ");
}

type RingSegment = DashboardCycleHeroViewData["phaseSegments"][number];

// The start-window days take no part in a phase arc (web
// dashboardCycleHeroRingFor): each phase is cut around them, so the gap at
// 12 o'clock opens up and reads "the cycle may end anywhere here".
function splitAroundStartWindow(
  segments: readonly RingSegment[],
  ringScale: DashboardCycleHeroViewData["ringScale"],
): RingSegment[] {
  const windowDays = new Set(ringScale?.windowDays ?? []);
  if (!ringScale || windowDays.size === 0) {
    return segments.filter((segment) => segment.endPercent > segment.startPercent);
  }
  const ringDays = ringScale.days;
  return segments.flatMap((segment) => {
    const runs: RingSegment[] = [];
    const firstDay = Math.round(segment.startPercent * ringDays) + 1;
    const lastDay = Math.round(segment.endPercent * ringDays);
    let runStart: number | null = null;
    for (let day = firstDay; day <= lastDay + 1; day += 1) {
      const drawn = day <= lastDay && !windowDays.has(day);
      if (drawn && runStart === null) {
        runStart = day;
      } else if (!drawn && runStart !== null) {
        runs.push({
          ...segment,
          key: runs.length === 0 ? segment.key : `${segment.key}-${String(runs.length + 1)}`,
          startPercent: (runStart - 1) / ringDays,
          endPercent: (day - 1) / ringDays,
        } as RingSegment);
        runStart = null;
      }
    }
    return runs;
  });
}

// Web dashboardCycleRingArc: an arc centred on its days, RING_GAP short of
// them; round caps add half the stroke to each end, so the gap that shows is
// RING_GAP less the stroke. An arc whose days are narrower than the gap (a
// cycle past ~60 days) is drawn square-capped instead, as long as the gap
// that should show leaves it, never longer than its days.
function resolveRingArc(startPercent: number, endPercent: number) {
  const span = (endPercent - startPercent) * RING_CIRCUMFERENCE;
  let dash = span - RING_GAP;
  let gap = RING_GAP;
  const short = dash < 0;
  if (short) {
    dash = Math.min(Math.max(span - (RING_GAP - RING_STROKE_WIDTH), 0.5), span);
    gap = span - dash;
  }
  const start = startPercent + gap / 2 / RING_CIRCUMFERENCE;
  return { end: start + dash / RING_CIRCUMFERENCE, short, start };
}

// One short tick per day just inside the arcs, a longer one every fifth day.
function buildRingTicks(ringDays: number): string | null {
  if (ringDays <= 0) {
    return null;
  }
  const parts: string[] = [];
  for (let index = 0; index < ringDays; index += 1) {
    const percent = (index + 0.5) / ringDays;
    const length = index % 5 === 0 ? RING_TICK_LENGTH_LONG : RING_TICK_LENGTH;
    const outer = resolveArcPoint(percent, RING_TICK_RADIUS);
    const inner = resolveArcPoint(percent, RING_TICK_RADIUS - length);
    parts.push(`M${outer.x.toFixed(2)} ${outer.y.toFixed(2)}L${inner.x.toFixed(2)} ${inner.y.toFixed(2)}`);
  }
  return parts.join("");
}

function buildArcPath(startPercent: number, endPercent: number, radius: number) {
  if (endPercent <= startPercent + 0.0001) {
    return null;
  }

  const start = resolveArcPoint(startPercent, radius);
  const end = resolveArcPoint(endPercent, radius);
  const largeArcFlag = endPercent - startPercent > 0.5 ? 1 : 0;

  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`;
}

function resolveArcPoint(percent: number, radius: number) {
  const angle = percent * Math.PI * 2 - Math.PI / 2;
  const center = RING_VIEWBOX / 2;

  return {
    x: center + Math.cos(angle) * radius,
    y: center + Math.sin(angle) * radius,
  };
}

function resolveColor(style: object): string {
  return String((StyleSheet.flatten(style) as { backgroundColor?: string }).backgroundColor);
}

function resolveArcStrokeColor(styles: ReturnType<typeof createStyles>, tone: PhaseTone) {
  switch (tone) {
    case "period":
      return resolveColor(styles.phaseSegmentPeriod);
    case "follicular":
      return resolveColor(styles.phaseSegmentFollicular);
    case "ovulation":
      return resolveColor(styles.phaseSegmentOvulation);
    case "unknown":
      return resolveColor(styles.phaseSegmentUnknown);
    default:
      return resolveColor(styles.phaseSegmentLuteal);
  }
}

function resolvePhaseDotStyle(styles: ReturnType<typeof createStyles>, tone: PhaseTone) {
  switch (tone) {
    case "period":
      return styles.phaseSegmentPeriod;
    case "follicular":
      return styles.phaseSegmentFollicular;
    case "ovulation":
      return styles.phaseSegmentOvulation;
    case "unknown":
      return styles.phaseSegmentUnknown;
    default:
      return styles.phaseSegmentLuteal;
  }
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    // The glows stay in the ring part of the card; every phase fill, the
    // hatch and the text keep their contrast on each glow's full strength too
    // (tokens.test.ts).
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: radii.cycleCard,
      borderWidth: 1,
      overflow: "hidden",
      gap: spacing.sm,
      paddingHorizontal: 20,
      paddingVertical: 20,
    },
    cardCompact: {
      borderRadius: radii.cycleCardCompact,
    },
    glow: {
      left: 0,
      position: "absolute",
      top: 0,
    },
    cardTintWarm: {
      backgroundColor: colors.cycleCardTintWarm,
    },
    cardTintCool: {
      backgroundColor: colors.cycleCardTintCool,
    },
    cardLeaf: {
      backgroundColor: colors.cycleCardLeaf,
    },
    sprig: {
      aspectRatio: 180 / 225,
      maxWidth: 272,
      opacity: 0.6,
      position: "absolute",
      right: 0,
      top: 0,
      width: "36%",
    },
    sprigCompact: {
      opacity: 0.5,
      width: "32%",
    },
    summary: {
      gap: spacing.md,
    },
    leadRow: {
      alignItems: "center",
      columnGap: spacing.md,
      flexDirection: "row",
      flexWrap: "wrap",
      rowGap: spacing.sm,
    },
    leadRowStacked: {
      alignItems: "center",
      flexDirection: "column",
    },
    leadPlain: {
      alignItems: "flex-start",
      minWidth: 96,
    },
    leadValue: {
      color: colors.text,
      fontSize: 64,
      fontWeight: "500",
      letterSpacing: -1.5,
      lineHeight: 70,
    },
    dayCaption: {
      color: colors.textMuted,
      fontSize: 13,
      fontWeight: "400",
      textAlign: "center",
    },
    statusColumn: {
      flexBasis: 150,
      flexGrow: 1,
      flexShrink: 1,
      gap: 6,
      minWidth: 0,
    },
    statusColumnStacked: {
      alignSelf: "stretch",
      flexBasis: "auto",
    },
    eyebrow: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: "500",
    },
    phaseName: {
      color: colors.text,
      fontSize: 24,
      fontWeight: "600",
      lineHeight: 30,
    },
    statusHeadline: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "600",
      lineHeight: 22,
    },
    fertileChip: {
      alignItems: "center",
      alignSelf: "flex-start",
      backgroundColor: colors.statusSuccessBg,
      borderRadius: radii.pill,
      flexDirection: "row",
      gap: 6,
      marginTop: 2,
      paddingHorizontal: 14,
      paddingVertical: 6,
    },
    fertileChipIcon: {
      color: colors.statusSuccessText,
    },
    fertileChipText: {
      color: colors.statusSuccessText,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: "700",
    },
    mutedLine: {
      color: colors.textMuted,
      fontSize: 15,
      lineHeight: 21,
    },
    divider: {
      backgroundColor: colors.lineSoft,
      height: 1,
    },
    nextPeriodRow: {
      alignItems: "center",
      columnGap: spacing.sm,
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      rowGap: 4,
    },
    nextPeriodLabelGroup: {
      alignItems: "center",
      flexDirection: "row",
      flexShrink: 1,
      gap: spacing.xs,
    },
    nextPeriodIcon: {
      color: colors.ribbonMenstrual,
    },
    nextPeriodLabel: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 15,
    },
    nextPeriodValue: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "700",
    },
    nextPeriodValueCompact: {
      fontSize: 15,
    },
    nextPeriodRowSplit: {
      flexWrap: "nowrap",
    },
    nextPeriodValueSplit: {
      flexShrink: 1,
      textAlign: "right",
    },
    caption: {
      color: colors.text,
      fontSize: 15,
      lineHeight: 21,
    },
    mapToggle: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      minHeight: 44,
    },
    mapToggleLabel: {
      color: colors.accentText,
      flexShrink: 1,
      fontSize: 16,
      fontWeight: "700",
    },
    mapToggleIcon: {
      color: colors.accentText,
    },
    mapBody: {
      gap: spacing.sm,
    },
    ringShell: {
      alignItems: "center",
      justifyContent: "center",
    },
    ringSvg: {
      position: "absolute",
    },
    ringCenter: {
      alignItems: "center",
    },
    ringValue: {
      color: colors.text,
      fontWeight: "500",
      letterSpacing: -1,
    },
    // Colours read by the SVG ring; the ribbon reads the same family.
    ringPalette: {
      color: colors.surface,
    },
    ringTrack: {
      backgroundColor: colors.lineSoft,
    },
    ringTicks: {
      backgroundColor: colors.textMuted,
    },
    ringToday: {
      backgroundColor: colors.text,
    },
    ringFertile: {
      backgroundColor: colors.ribbonFertile,
    },
    phaseSegmentPeriod: {
      backgroundColor: colors.ribbonMenstrual,
    },
    phaseSegmentFollicular: {
      backgroundColor: colors.ribbonFollicular,
    },
    phaseSegmentOvulation: {
      backgroundColor: colors.ribbonOvulation,
    },
    phaseSegmentLuteal: {
      backgroundColor: colors.ribbonLuteal,
    },
    phaseSegmentUnknown: {
      backgroundColor: colors.ribbonWithheld,
    },
    phaseGrid: {
      columnGap: spacing.xs,
      flexDirection: "row",
      flexWrap: "wrap",
      rowGap: spacing.xs,
    },
    phaseCard: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.lineSoft,
      borderRadius: radii.control,
      borderWidth: 1,
      flexBasis: "47%",
      flexGrow: 1,
      gap: 2,
      paddingHorizontal: spacing.sm,
      paddingVertical: 10,
    },
    phaseCardActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accent,
      borderWidth: 2,
    },
    phaseCardHeader: {
      alignItems: "center",
      flexDirection: "row",
      gap: 6,
    },
    phaseDot: {
      borderRadius: radii.pill,
      height: 10,
      width: 10,
    },
    phaseCardLabel: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: "600",
    },
    phaseCardRange: {
      color: colors.textMuted,
      fontSize: 13,
      paddingLeft: 16,
    },
  });
