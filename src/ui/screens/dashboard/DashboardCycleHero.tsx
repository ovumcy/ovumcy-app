import { Feather } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import type { DashboardCycleHeroViewData } from "../../../services/dashboard-view-service";
import type { AppThemeColors } from "../../theme/tokens";
import { fontScale, radii, spacing } from "../../theme/tokens";
import { useThemedStyles } from "../../theme/useThemedStyles";
import { DashboardCycleRibbon } from "./DashboardCycleRibbon";

type DashboardCycleHeroProps = {
  viewData: DashboardCycleHeroViewData;
};

type PhaseTone = DashboardCycleHeroViewData["phaseSegments"][number]["tone"];

const RING_SIZE = 136;
const RING_STROKE_WIDTH = 8;
const RING_RADIUS = RING_SIZE / 2 - 14;
const RING_FERTILE_RADIUS = RING_RADIUS + 9;
// Each phase arc gives up this much of the circle at both ends, so the phases
// read as separate segments.
const RING_SEGMENT_GAP = 0.012;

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
  // Beside the phase grid the ovulation line is forecast detail; without one it
  // explains what is withheld, so it stays in view.
  const showsUpcomingInMap = !showsRibbon && viewData.phaseCards.length > 0;
  const hasMapContent =
    !showsRibbon && (viewData.phaseCards.length > 0 || mapDetail.length > 0);

  return (
    <View style={styles.card} testID="dashboard-cycle-hero">
      <View
        accessibilityLabel={buildDashboardCycleHeroAccessibilityLabel(viewData)}
        accessible
        style={styles.summary}
        testID="dashboard-cycle-hero-summary"
      >
        <View style={styles.leadRow}>
          {viewData.showRing ? (
            <DashboardCycleRing viewData={viewData} />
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

          <View style={styles.statusColumn}>
            {activePhase ? (
              <>
                <Text style={styles.eyebrow}>{viewData.forecastEyebrow}</Text>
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
          <View style={styles.nextPeriodRow} testID="dashboard-cycle-hero-next-period">
            <View style={styles.nextPeriodLabelGroup}>
              <Feather name="droplet" size={16} style={styles.nextPeriodIcon} />
              <Text style={styles.nextPeriodLabel}>{viewData.nextPeriod.label}</Text>
            </View>
            <Text style={styles.nextPeriodValue} testID="dashboard-cycle-hero-next-period-value">
              {viewData.nextPeriod.value}
            </Text>
          </View>
        ) : viewData.caption ? (
          <Text style={styles.caption} testID="dashboard-cycle-hero-caption">
            {viewData.caption}
          </Text>
        ) : null}

        {!showsUpcomingInMap && viewData.upcomingOvulationLabel ? (
          <Text style={styles.mutedLine} testID="dashboard-cycle-hero-upcoming-ovulation">
            {viewData.upcomingOvulationLabel}
          </Text>
        ) : null}
      </View>

      {hasMapContent ? (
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
              {viewData.phaseCards.length > 0 ? (
                <DashboardPhaseGrid phaseCards={viewData.phaseCards} />
              ) : null}
              {mapDetail ? <Text style={styles.mutedLine}>{mapDetail}</Text> : null}
              {showsUpcomingInMap && viewData.upcomingOvulationLabel ? (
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

function DashboardCycleRing({ viewData }: { viewData: DashboardCycleHeroViewData }) {
  const styles = useThemedStyles(createStyles);
  const arcs = useMemo(
    () =>
      viewData.phaseSegments.flatMap((segment) => {
        const length = segment.endPercent - segment.startPercent;
        const gap = length > RING_SEGMENT_GAP * 3 ? RING_SEGMENT_GAP : 0;
        const d = buildArcPath(
          segment.startPercent + gap,
          segment.endPercent - gap,
          RING_RADIUS,
        );
        return d ? [{ d, key: segment.key, tone: segment.tone }] : [];
      }),
    [viewData.phaseSegments],
  );
  const fertileArc = viewData.fertileSegment
    ? buildArcPath(
        viewData.fertileSegment.startPercent,
        viewData.fertileSegment.endPercent,
        RING_FERTILE_RADIUS,
      )
    : null;
  const ovulationMarkerPercent = resolveOvulationMarkerPercent(
    viewData.phaseSegments,
    viewData.currentTone,
  );
  const todayPoint =
    viewData.progressPercent !== null
      ? resolveArcPoint(viewData.progressPercent, RING_RADIUS)
      : null;
  const ovulationPoint =
    ovulationMarkerPercent !== null
      ? resolveArcPoint(ovulationMarkerPercent, RING_RADIUS)
      : null;
  const palette = StyleSheet.flatten(styles.ringPalette) as { color: string };

  return (
    <View style={styles.ringShell} testID="dashboard-cycle-hero-ring">
      <Svg
        height={RING_SIZE}
        style={styles.ringSvg}
        viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
        width={RING_SIZE}
      >
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          fill="none"
          r={RING_RADIUS}
          stroke={resolveColor(styles.ringTrack)}
          strokeWidth={RING_STROKE_WIDTH}
        />
        {arcs.map((segment) => (
          <Path
            d={segment.d}
            fill="none"
            key={segment.key}
            stroke={resolveArcStrokeColor(styles, segment.tone)}
            strokeLinecap="round"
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
            strokeWidth={2.5}
            testID="dashboard-cycle-hero-fertile-arc"
          />
        ) : null}
        {ovulationPoint ? (
          <Circle
            cx={ovulationPoint.x}
            cy={ovulationPoint.y}
            fill={resolveColor(styles.phaseSegmentOvulation)}
            r={5}
            stroke={palette.color}
            strokeWidth={2}
            testID="dashboard-cycle-hero-ovulation-marker"
          />
        ) : null}
        {todayPoint ? (
          <>
            <Circle
              cx={todayPoint.x}
              cy={todayPoint.y}
              fill={resolveColor(styles.ringToday)}
              r={7.5}
              stroke={palette.color}
              strokeWidth={2.5}
              testID="dashboard-cycle-hero-today-marker"
            />
            <Circle cx={todayPoint.x} cy={todayPoint.y} fill={palette.color} r={2.5} />
          </>
        ) : null}
      </Svg>
      <View style={styles.ringCenter}>
        <Text
          adjustsFontSizeToFit
          maxFontSizeMultiplier={fontScale.dense}
          minimumFontScale={0.7}
          numberOfLines={1}
          style={styles.ringValue}
          testID="dashboard-cycle-hero-value"
        >
          {resolveDisplayedHeroValue(viewData)}
        </Text>
        <Text
          adjustsFontSizeToFit
          maxFontSizeMultiplier={fontScale.dense}
          minimumFontScale={0.8}
          numberOfLines={1}
          style={styles.dayCaption}
        >
          {viewData.dayCaption}
        </Text>
      </View>
    </View>
  );
}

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
  const center = RING_SIZE / 2;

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

function resolveOvulationMarkerPercent(
  phaseSegments: DashboardCycleHeroViewData["phaseSegments"],
  currentTone: DashboardCycleHeroViewData["currentTone"],
): number | null {
  if (currentTone === "ovulation") {
    return null;
  }

  const ovulationSegment = phaseSegments.find((segment) => segment.key === "ovulation");

  if (!ovulationSegment) {
    return null;
  }

  return Math.max(
    0,
    Math.min(1, (ovulationSegment.startPercent + ovulationSegment.endPercent) / 2),
  );
}

const createStyles = (colors: AppThemeColors) =>
  StyleSheet.create({
    // No tint behind the ribbon and legend: their cells keep 3:1 against the
    // plain card surface in both themes.
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.lineSoft,
      borderRadius: radii.card,
      borderWidth: 1,
      gap: spacing.sm,
      paddingHorizontal: 20,
      paddingVertical: 20,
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
      fontWeight: "500",
    },
    statusColumn: {
      flexBasis: 150,
      flexGrow: 1,
      flexShrink: 1,
      gap: 6,
      minWidth: 0,
    },
    eyebrow: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: "500",
    },
    phaseName: {
      color: colors.text,
      fontSize: 24,
      fontWeight: "700",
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
      paddingHorizontal: spacing.sm,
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
      height: RING_SIZE,
      justifyContent: "center",
      width: RING_SIZE,
    },
    ringSvg: {
      position: "absolute",
    },
    ringCenter: {
      alignItems: "center",
      maxWidth: RING_RADIUS * 2 - RING_STROKE_WIDTH * 2,
    },
    ringValue: {
      color: colors.text,
      fontSize: 42,
      fontWeight: "500",
      letterSpacing: -1,
      lineHeight: 48,
    },
    // Colours read by the SVG ring; the ribbon reads the same family.
    ringPalette: {
      color: colors.surface,
    },
    ringTrack: {
      backgroundColor: colors.lineSoft,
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
