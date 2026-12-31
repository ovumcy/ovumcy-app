import { getDashboardCopy } from "../i18n/dashboard-copy";
import { getPregnancyCopy } from "../i18n/pregnancy-copy";
import { getShellCopy } from "../i18n/shell-copy";
import { getStatsCopy } from "../i18n/stats-copy";
import type { DayLogRecord } from "../models/day-log";
import type { PregnancyRecord } from "../models/pregnancy";
import type { PostpartumRecord } from "../models/postpartum";
import type { ScreeningResponse } from "../models/screening";
import { resolveCycleViews, type ProfileRecord } from "../models/profile";
import { FERTILITY_MINIMUM_CYCLES, STATS_MINIMUM_INSIGHTS_CYCLES } from "../models/stats";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { loadPregnancyModuleOwned } from "./pregnancy-entitlement-service";
import {
  buildPregnancyDashboardViewData,
  buildPregnancyStaleCardViewData,
  type PregnancyDashboardViewData,
  type PregnancyStaleCardViewData,
} from "./pregnancy-mode-service";
import {
  buildPostpartumDashboardViewData,
  buildPostpartumStaleCardViewData,
  type PostpartumDashboardViewData,
  type PostpartumStaleCardViewData,
} from "./postpartum-mode-service";
import {
  buildDayLogEditorViewData,
  type DayLogEditorViewData,
} from "./day-log-editor-service";
import {
  buildCycleHistorySummary,
  buildCurrentCycleProjection,
} from "./cycle-history-service";
import {
  isAwaitingFirstCycleAfterBirth,
  readLatestBirthDate,
  resolveLatestBirthDate,
} from "./cycle-postpartum-gate";
import {
  listCycleHistoryRecords,
  loadPregnancySpans,
  readPregnancyRecordsAfterSpans,
} from "./cycle-history-records";
import {
  calcOvulationDay,
  cutPeriodAtOvulation,
  predictFertileWindow,
} from "./cycle-prediction-policy";
import {
  buildDashboardCycleRibbon,
  resolveCurrentCycleFertileDays,
  resolveCurrentCycleStartWindow,
  resolveCycleUndeterminedEnd,
  type DashboardCycleRibbonViewData,
} from "./dashboard-cycle-ribbon-service";
import {
  buildPredictionExplanation,
  isPausedTestConcluded,
} from "./prediction-explanation-service";
import { resolveConfirmedCurrentCycleShift } from "./confirmed-current-cycle-shift";
import { filterKnownSymptomIDs } from "./symptom-policy";
import {
  addDays,
  diffLocalDays,
  formatLocalDate,
  parseLocalDate,
} from "./profile-settings-policy";
import {
  buildCurrentCycleAdvancedFertilitySummary,
  type CurrentCycleAdvancedFertilitySummaryViewData,
} from "./current-cycle-advanced-fertility-summary-service";

type DashboardCycleHeroPhaseKey =
  | "period"
  | "follicular"
  | "ovulation"
  | "unknown"
  | "luteal";

export type DashboardCycleHeroViewData = {
  state: "regular" | "approximate" | "facts_only" | "unknown" | "stale";
  title: string;
  value: string;
  detail: string;
  caption: string;
  // Web parity (dashboard.html:122, DisplayOvulationDate): the upcoming-ovulation
  // line the dashboard shows next to the next-period caption. Precomputed and
  // formatted here (never parsed by UI) — null hides the element entirely.
  // `projection.upcomingOvulationDate` is null/undefined on every
  // non-predictable path (pregnancy pause, unpredictable-cycle mode, no
  // resolvable anchor, or an uncalculable window) — see the doc comment on
  // that field in src/models/stats.ts — so hiding on that one falsy check is
  // sufficient and needs no separate gating here.
  upcomingOvulationLabel: string | null;
  progressPercent: number | null;
  currentTone: DashboardCycleHeroPhaseKey | "neutral";
  phaseSegments: {
    key: DashboardCycleHeroPhaseKey;
    startPercent: number;
    endPercent: number;
    tone: DashboardCycleHeroPhaseKey;
  }[];
  phaseCards: {
    key: DashboardCycleHeroPhaseKey;
    label: string;
    rangeLabel: string;
    tone: DashboardCycleHeroPhaseKey;
    active: boolean;
  }[];
  // Lower-case caption under the day number ("cycle day").
  dayCaption: string;
  // Eyebrow over the current phase name; shown only beside a drawn phase.
  forecastEyebrow: string;
  // The leaf chip under the phase name: today sits in the estimated fertile
  // window (web data-fertile-window). Null on every suppressed path.
  fertileWindowLabel: string | null;
  // The ring's outer fertile arc, as fractions of the cycle. Null when the
  // fertile window is withheld or no phase is drawn.
  fertileSegment: { startPercent: number; endPercent: number } | null;
  // The ring's scale (web DashboardCycleHeroRing.TickPath / WindowDots): the
  // days the ring spans, one tick each, and the cycle days inside that span
  // the next period may start on, drawn as dots instead of a phase arc. Null
  // when no phase is drawn.
  ringScale: { days: number; windowDays: number[] } | null;
  // The next-period row: a label and a "≈ date" value. Null when no date is
  // projected; `caption` then carries the reason as text.
  nextPeriod: { label: string; value: string } | null;
  // The collapsible map under the ring when the ribbon is off.
  cycleMapLabel: string;
  // Interface preference (web settings.interface.cycle_view): the ring hides,
  // the day number and phase cards stay.
  showRing: boolean;
  // Null when the ribbon preference is off or the cycle cannot be drawn.
  ribbon: DashboardCycleRibbonViewData | null;
};

// Additive pregnancy-mode discriminant. `mode` is a presentational switch
// only — absent/"cycle" renders the existing dashboard unchanged; "pregnancy"
// renders `pregnancyDashboard` instead of the cycle-oriented sections. The
// entry card appears in cycle mode when the pregnancy pause is active and no
// pregnancy record exists yet. All branching is decided here, never on screens.
export type PregnancyEntryCardViewData = {
  variant: "start_pregnancy" | "premium_locked";
  eyebrowLabel: string;
  title: string;
  description: string;
  ctaLabel: string;
};

export type DashboardViewData = {
  // "pregnancy" REPLACES the cycle surface; "postpartum" is ADDITIVE (the
  // postpartum cards render above the still-visible cycle journal/quick
  // actions, since bleeding/lochia logging matters postpartum). Absent/"cycle"
  // renders the existing dashboard unchanged.
  mode?: "cycle" | "pregnancy" | "postpartum";
  pregnancyEntryCard?: PregnancyEntryCardViewData;
  pregnancyDashboard?: PregnancyDashboardViewData;
  // Postpartum-mode view-data. Present only when an active postpartum
  // record renders and no active pregnancy takes precedence — see
  // buildPregnancySection.
  postpartumDashboard?: PostpartumDashboardViewData;
  // Compact card for an active postpartum record past the trackable window
  // (birth date > ~6 months ago). Cycle mode stays "cycle" alongside it,
  // mirroring the pregnancy staleCard.
  postpartumStaleCard?: PostpartumStaleCardViewData;
  // Compact card for an active pregnancy record stuck outside the trackable
  // GA window (today far past the due date) -- see buildPregnancySection.
  // Cycle mode ("mode" stays "cycle") renders normally alongside it.
  staleCard?: PregnancyStaleCardViewData;
  cycleHero: DashboardCycleHeroViewData;
  predictionExplanation: string;
  // Web parity (dashboard.html data-dashboard-prediction-disclaimer): a
  // persistent "estimates, not medical advice or contraception" disclaimer near
  // the prediction surfaces. Always present on the dashboard, which is the
  // owner's own-device surface (web gates on {{if .IsOwner}}; the partner shared
  // view is a separate screen and never reuses this view-data).
  predictionDisclaimer: string;
  // Web dashboard.temperature_shift_* (WEB-578): describes a confirmed thermal
  // shift after the fact, never a fertility status. Reads the calendar's
  // confirmed-day gate (resolveConfirmedCurrentCycleShift); the dashboard also
  // hides it after a birth with no cycle start since.
  temperatureShiftBanner?: { summary: string; qualifier: string };
  advancedFertilitySummary?: CurrentCycleAdvancedFertilitySummaryViewData;
  darkThemeToggleLabel: string;
  // Page heading row: the tab's name and today's weekday date.
  pageTitle: string;
  pageDateLabel: string;
  journal: {
    title: string;
  };
  // Contextual day-save confirmation shown after the today-journal autosaves,
  // ported from ovumcy-web's day-feedback policy. Computed for today from the
  // canonical projection (pregnancy pause included) plus the active-pregnancy
  // record — see resolveDaySaveMessage. loadDashboardScreenState swaps in the
  // plain saved label while the journal card edits yesterday.
  daySaveMessage: string;
  daySaveTone: "success" | "info";
};

export type DaySaveMessageKey =
  | "pregnancy_active"
  | "pregnancy_paused"
  | "pregnancy_concluded"
  | "self_care"
  | "fertile"
  | "neutral";

const DAY_SAVE_SELF_CARE_MAX_CYCLE_DAY = 3;

// Port of ovumcy-web's resolveDaySaveMessageKey (day_feedback_policy.go): the
// contextual save-confirmation message key. Priority: an active pregnancy
// record wins over everything (an app-only extension of the web policy — web
// has no pregnancy records), then the positive-pregnancy pause, then
// unpredictable-cycle mode stays neutral, then the first three cycle days
// offer a self-care nudge, then the fertile window, else neutral. The two
// pregnancy signals stay separate keys because their copy differs in cause
// ("while a pregnancy is tracked" vs "after a positive pregnancy test") — the
// same split buildDashboardViewData applies to predictionExplanation. A pause
// whose positive test belongs to an ended pregnancy (loss, birth, other) is
// its own key: naming the test right after a loss is the wrong framing. The
// pause is resolved once in buildCurrentCycleProjection and only READ here —
// never re-derived in the screen (SECURITY.md medical safety: every
// prediction surface honors suppression through the projection + record).
export function resolveDaySaveMessageKey(
  day: string,
  profile: ProfileRecord,
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  // True when an active pregnancy record exists. Checked BEFORE the day-log
  // pause: a period logged mid-pregnancy lifts the pause, and an
  // LMP/ultrasound-dated pregnancy never sets it, so without this leg a save
  // during a tracked pregnancy could claim "you are in your fertile window".
  hasActivePregnancy = false,
  pausedTestConcluded = false,
  // An active postpartum record with no cycle start after the birth: the
  // projection may still run from a pre-pregnancy start (an LMP-dated
  // pregnancy sets no day-log pause), so no cycle-phase message applies.
  postpartumAwaitingCycle = false,
): DaySaveMessageKey {
  if (hasActivePregnancy) {
    return "pregnancy_active";
  }
  if (postpartumAwaitingCycle) {
    return "pregnancy_concluded";
  }
  if (projection.isPregnancyPaused) {
    return pausedTestConcluded ? "pregnancy_concluded" : "pregnancy_paused";
  }
  if (profile.unpredictableCycle) {
    return "neutral";
  }
  if (projection.cycleAnchorDate) {
    const cycleDay = diffLocalDays(projection.cycleAnchorDate, day) + 1;
    if (cycleDay >= 1 && cycleDay <= DAY_SAVE_SELF_CARE_MAX_CYCLE_DAY) {
      return "self_care";
    }
    // The window is recomputed from the anchor, so it reads the projection's
    // fertility verdict (web FertilityProjectionSuppressed) instead of the
    // nulls the projection already carries: under the completed-cycle floor,
    // the stale band or bleeding outside the cycle start no fertile claim is made.
    const window = projection.fertilitySuppressed
      ? null
      : predictFertileWindow(
          projection.cycleAnchorDate,
          projection.predictionCycleLength,
          projection.lutealPhase,
          projection.irregularFertilityRange ?? null,
        );
    if (
      window &&
      window.fertilityStart &&
      window.fertilityEnd &&
      day >= window.fertilityStart &&
      day <= window.fertilityEnd
    ) {
      return "fertile";
    }
  }
  return "neutral";
}

// The three pregnancy texts say when to seek medical care, so they are shown as
// a note that stays; the banner takes a success away after a moment.
export function resolveDaySaveTone(key: DaySaveMessageKey): "success" | "info" {
  switch (key) {
    case "pregnancy_active":
    case "pregnancy_paused":
    case "pregnancy_concluded":
      return "info";
    default:
      return "success";
  }
}

export function resolveDaySaveMessage(key: DaySaveMessageKey, locale = "en"): string {
  const dashboardCopy = getDashboardCopy(locale);
  switch (key) {
    case "pregnancy_active":
      return dashboardCopy.saveMessagePregnancyActive;
    case "pregnancy_paused":
      return dashboardCopy.saveMessagePregnancyPaused;
    case "pregnancy_concluded":
      return dashboardCopy.saveMessagePregnancyConcluded;
    case "self_care":
      return dashboardCopy.saveMessageSelfCare;
    case "fertile":
      return dashboardCopy.saveMessageFertile;
    default:
      return dashboardCopy.saveMessageNeutral;
  }
}

// The day the journal card edits, relative to the screen's local civil date.
export type JournalEntryDay = "today" | "yesterday";

export type JournalEntrySwitchViewData = {
  groupLabel: string;
  selected: JournalEntryDay;
  // Named under the card title only while the entry is not today's: the page
  // heading already names today.
  entryDateLabel: string | null;
  options: readonly {
    day: JournalEntryDay;
    date: string;
    label: string;
    accessibilityLabel: string;
  }[];
};

export function resolveJournalEntryDate(
  now: Date,
  entryDay: JournalEntryDay,
): string {
  return formatLocalDate(entryDay === "yesterday" ? addDays(now, -1) : now);
}

export function buildJournalEntrySwitchViewData(
  now: Date,
  entryDay: JournalEntryDay,
  locale: string,
): JournalEntrySwitchViewData {
  const dashboardCopy = getDashboardCopy(locale);
  const yesterday = addDays(now, -1);
  const yesterdayLabel = formatPageDate(yesterday, locale);
  const todayLabel = formatPageDate(now, locale);
  return {
    groupLabel: dashboardCopy.entryDaySwitchLabel,
    selected: entryDay,
    entryDateLabel: entryDay === "yesterday" ? yesterdayLabel : null,
    // Time order, as on the web dashboard: yesterday first.
    options: [
      {
        day: "yesterday",
        date: formatLocalDate(yesterday),
        label: dashboardCopy.entryDayYesterday,
        accessibilityLabel: `${dashboardCopy.entryDayYesterday}, ${yesterdayLabel}`,
      },
      {
        day: "today",
        date: formatLocalDate(now),
        label: dashboardCopy.entryDayToday,
        accessibilityLabel: `${dashboardCopy.entryDayToday}, ${todayLabel}`,
      },
    ],
  };
}

export type LoadedDashboardState = {
  historyRecords: DayLogRecord[];
  profile: ProfileRecord;
  // Either medical-safety suppression signal: an ACTIVE pregnancy record or
  // the day-log pregnancy pause.
  predictionsSuppressed: boolean;
  // The journal card's record: today's, or yesterday's when that day is chosen.
  entry: DayLogRecord;
  entrySwitch: JournalEntrySwitchViewData;
  viewData: DashboardViewData;
  editorViewData: DayLogEditorViewData;
};

export async function loadDashboardScreenState(
  storage: LocalAppStorage,
  now: Date,
  locale = "en",
  options: {
    // The managed advancedFertility unlock: drives only the derived
    // current-cycle fertility summary. LH entry is the free profile setting.
    showAdvancedFertility?: boolean;
    entryDay?: JournalEntryDay;
  } = {},
  deps: {
    loadPregnancyModuleOwned?: () => Promise<boolean>;
  } = {},
): Promise<LoadedDashboardState> {
  const today = formatLocalDate(now);
  const entryDay = options.entryDay ?? "today";
  const entryDate = resolveJournalEntryDate(now, entryDay);
  const [
    profile,
    storedEntry,
    historyRecords,
    symptomRecords,
    activePregnancy,
    activePostpartum,
  ] = await Promise.all([
    storage.readProfileRecord(),
    storage.readDayLogRecord(entryDate),
    listCycleHistoryRecords(storage, now),
    storage.listSymptomRecords(),
    storage.readActivePregnancy(),
    storage.readActivePostpartum(),
  ]);
  // Screening responses are read ONLY when a postpartum record is active — the
  // only surface that consumes them today — so a plain cycle-mode or pregnancy
  // load never touches the most sensitive data class (privacy-minimal).
  const screeningResponses: ScreeningResponse[] = activePostpartum
    ? await storage.listScreeningResponses()
    : [];
  const filteredEntry: DayLogRecord = {
    ...storedEntry,
    symptomIDs: filterKnownSymptomIDs(symptomRecords, storedEntry.symptomIDs),
  };
  const pregnancyRead = await loadPregnancySpans(storage, historyRecords, now, "always", {
    activePregnancy,
    activePostpartum,
  });
  const history = buildCycleHistorySummary(
    profile,
    historyRecords,
    now,
    pregnancyRead.spans,
  );
  const latestBirthDate = await readLatestBirthDate(storage, pregnancyRead);
  // Pregnancy metrics (weightKg/bpSystolic/bpDiastolic) show while a
  // pregnancy or postpartum record is active, reusing the reads above.
  const editorPremiumOptions = {
    ...(activePregnancy || activePostpartum
      ? { showPregnancyMetrics: true as const }
      : {}),
  };

  // Pregnancy-module ownership is consulted ONLY when the pregnancy pause is
  // active and there is no pregnancy record yet — the sole state where the
  // entry card's locked/unlocked split matters. A plain cycle-mode load never
  // makes this check, and an existing record renders from local data (reading
  // logged data never re-checks ownership; see pregnancy-entitlement-service's
  // scope policy). The projection computed here for the short-circuit is
  // threaded into buildDashboardViewData so it is not recomputed.
  let pregnancyModeUnlocked = false;
  let projection: ReturnType<typeof buildCurrentCycleProjection> | undefined;
  let endedPregnancyRecords: PregnancyRecord[] = [];
  // An active postpartum record suppresses the pregnancy entry card entirely:
  // the owner is postpartum, so re-offering "start pregnancy" is wrong, and
  // rendering an existing postpartum record never re-checks the plan (reads
  // are never premium-gated — the lapse posture mirrors pregnancy).
  if (!activePregnancy && !activePostpartum) {
    projection = buildCurrentCycleProjection(profile, history, historyRecords, now);
    if (projection.isPregnancyPaused) {
      const loadUnlock = deps.loadPregnancyModuleOwned ?? loadPregnancyModuleOwned;
      // Both extra reads run ONLY in the paused-with-no-active-record state:
      // the pregnancy-record list drives the post-end entry-card suppression
      // and the ownership check splits locked/unlocked. A plain cycle-mode
      // load makes neither call.
      const [records, unlocked] = await Promise.all([
        readPregnancyRecordsAfterSpans(storage, pregnancyRead),
        loadUnlock(),
      ]);
      endedPregnancyRecords = records.filter(
        (record) => record.status === "ended",
      );
      pregnancyModeUnlocked = unlocked;
    }
  }
  const cycleProjection =
    projection ?? buildCurrentCycleProjection(profile, history, historyRecords, now);
  const editorViewData = buildDayLogEditorViewData(
    profile,
    entryDate,
    symptomRecords,
    filteredEntry.symptomIDs,
    locale,
    editorPremiumOptions,
    {
      historyRecords,
      now,
    },
  );
  const viewData = buildDashboardViewData(
    profile,
    historyRecords,
    history,
    now,
    locale,
    {
      showAdvancedFertilitySummary: options.showAdvancedFertility === true,
      activePregnancy,
      activePostpartum,
      screeningResponses,
      pregnancyModeUnlocked,
      endedPregnancyRecords,
      latestBirthDate,
      projection: cycleProjection,
    },
  );

  return {
    historyRecords,
    profile,
    predictionsSuppressed:
      activePregnancy?.status === "active" ||
      cycleProjection.isPregnancyPaused ||
      isAwaitingFirstCycleAfterBirth(
        profile,
        historyRecords,
        today,
        latestBirthDate,
      ),
    entry: filteredEntry,
    entrySwitch: buildJournalEntrySwitchViewData(now, entryDay, locale),
    // The phase-aware save message describes today; a save on yesterday gets
    // the plain one.
    viewData:
      entryDay === "today"
        ? viewData
        : {
            ...viewData,
            daySaveMessage: editorViewData.actions.savedLabel,
            daySaveTone: "success",
          },
    editorViewData,
  };
}

export function buildDashboardViewData(
  profile: ProfileRecord,
  historyRecords: DayLogRecord[],
  history: ReturnType<typeof buildCycleHistorySummary>,
  now: Date,
  locale = "en",
  options: {
    showAdvancedFertilitySummary?: boolean;
    activePregnancy?: PregnancyRecord | null;
    activePostpartum?: PostpartumRecord | null;
    // Screening responses for the postpartum dashboard's offer/history surfacing
    //. Consumed only in the active-postpartum branch of buildPregnancySection.
    screeningResponses?: readonly ScreeningResponse[];
    pregnancyModeUnlocked?: boolean;
    projection?: ReturnType<typeof buildCurrentCycleProjection>;
    // Ended pregnancy records, used only to suppress the "start pregnancy"
    // entry card after a pregnancy has concluded (see buildPregnancySection).
    endedPregnancyRecords?: PregnancyRecord[];
    // The latest recorded birth (resolveLatestBirthDate), whatever the
    // postpartum status. Absent/null: no birth-based suppression.
    latestBirthDate?: string | null;
  } = {},
): DashboardViewData {
  const dashboardCopy = getDashboardCopy(locale);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayValue = formatLocalDate(now);
  const projectedCycle =
    options.projection ??
    buildCurrentCycleProjection(profile, history, historyRecords, now);
  const todayLog =
    historyRecords.find((record) => record.date === todayValue) ?? null;
  const activePostpartumRecord = options.activePostpartum ?? null;
  // Cycle-return detection: a day-log cycle start dated AFTER the
  // postpartum birth date suggests cycles are returning. Computed HERE, where
  // profile/historyRecords already live (no new storage read) -- only when a
  // postpartum record is active, mirroring how screeningResponses is read
  // only in that same state. cycle-history-service.collectCycleStartDates
  // stays the SOLE owner of "what counts as a cycle start" (period clusters,
  // uncertain-day handling, profile.lastPeriodStart) -- never reimplemented
  // here; the result is threaded into the postpartum view-data builder, which
  // never reads day-log history itself.
  const hasNewCycleStart =
    activePostpartumRecord !== null &&
    !isAwaitingFirstCycleAfterBirth(
      profile,
      historyRecords,
      todayValue,
      activePostpartumRecord.startedAt,
    );
  const pregnancySection = buildPregnancySection(
    projectedCycle,
    options.activePregnancy ?? null,
    activePostpartumRecord,
    options.endedPregnancyRecords ?? [],
    options.pregnancyModeUnlocked ?? false,
    todayValue,
    todayLog,
    locale,
    options.screeningResponses ?? [],
    hasNewCycleStart,
  );
  // Medical-safety suppression (SECURITY.md), mirroring the stats/calendar
  // suppressPredictions flag: an ACTIVE pregnancy record hides current-cycle
  // predictions even when resolvePregnancyPause (cycle-history-service,
  // untouched) reports no pause -- a period logged mid-pregnancy lifts it, and
  // an LMP/ultrasound-dated pregnancy never sets it at all. ORed with the
  // day-log pause, so this only ever widens suppression.
  const hasActivePregnancy = options.activePregnancy?.status === "active";
  const suppressPredictions =
    hasActivePregnancy || projectedCycle.isPregnancyPaused;
  const cycleViews = resolveCycleViews(profile.showCycleRing, profile.showCycleRibbon);
  // The pause's positive test belongs to a pregnancy that has ended: an
  // active postpartum record means a birth, and an ended record dated on/after
  // the test covers a loss or other ending. The pause itself is unchanged;
  // only its wording drops the positive test.
  const latestBirthDate = resolveLatestBirthDate(
    [],
    [
      ...(options.latestBirthDate ? [{ startedAt: options.latestBirthDate }] : []),
      ...(activePostpartumRecord ? [activePostpartumRecord] : []),
    ],
  );
  const pausedTestConcluded =
    !hasActivePregnancy &&
    projectedCycle.isPregnancyPaused &&
    isPausedTestConcluded(projectedCycle, [
      ...(options.endedPregnancyRecords ?? []),
      ...(latestBirthDate !== null ? [{ endedAt: latestBirthDate }] : []),
    ]);
  // A recorded birth with no cycle start logged after it, whether or not
  // postpartum tracking is active: the cycle hero, explanation and fertility
  // summary read nothing from the projection, which may still be anchored
  // before the pregnancy. Widens suppression only. A positive test logged after
  // the birth is a new event and keeps its own pause wording.
  const postpartumAwaitingCycle =
    !hasActivePregnancy &&
    !(projectedCycle.isPregnancyPaused && !pausedTestConcluded) &&
    isAwaitingFirstCycleAfterBirth(profile, historyRecords, todayValue, latestBirthDate);
  const advancedFertilitySummary =
    options.showAdvancedFertilitySummary === true
      ? buildCurrentCycleAdvancedFertilitySummary(
          history,
          historyRecords,
          // A null anchor drops the current-cycle fertility signals (thermal
          // shift, LH peak, ovulation confirmation) while suppression holds --
          // the same lever stats-view-service pulls for its equivalent card.
          // Unpredictable mode shows recorded facts only, so it drops them too.
          suppressPredictions || postpartumAwaitingCycle || profile.unpredictableCycle
            ? null
            : projectedCycle.cycleAnchorDate,
          profile.temperatureUnit,
          locale,
        )
      : null;
  // A birth with no cycle start since may leave the anchor before the
  // pregnancy, so the running cycle has no temperatures of its own yet.
  const confirmedShift = postpartumAwaitingCycle
    ? null
    : resolveConfirmedCurrentCycleShift({
        profile,
        projection: projectedCycle,
        completedCycleCount: history.completedCycleCount,
        records: historyRecords,
        today,
        suppressPredictions,
      });

  const daySaveKey = resolveDaySaveMessageKey(
    formatLocalDate(now),
    profile,
    projectedCycle,
    hasActivePregnancy,
    pausedTestConcluded,
    postpartumAwaitingCycle,
  );

  return {
    mode: pregnancySection.mode,
    ...(pregnancySection.pregnancyEntryCard
      ? { pregnancyEntryCard: pregnancySection.pregnancyEntryCard }
      : {}),
    ...(pregnancySection.pregnancyDashboard
      ? { pregnancyDashboard: pregnancySection.pregnancyDashboard }
      : {}),
    ...(pregnancySection.postpartumDashboard
      ? { postpartumDashboard: pregnancySection.postpartumDashboard }
      : {}),
    ...(pregnancySection.postpartumStaleCard
      ? { postpartumStaleCard: pregnancySection.postpartumStaleCard }
      : {}),
    ...(pregnancySection.staleCard ? { staleCard: pregnancySection.staleCard } : {}),
    cycleHero: {
      ...buildDashboardCycleHero(
        profile,
        projectedCycle,
        history,
        locale,
        suppressPredictions,
        postpartumAwaitingCycle,
        today,
      ),
      showRing: cycleViews.showCycleRing,
      ribbon: cycleViews.showCycleRibbon
        ? buildDashboardCycleRibbon({
            profile,
            projection: projectedCycle,
            history,
            records: historyRecords,
            today,
            locale,
            suppressPredictions,
            postpartumAwaitingCycle,
          })
        : null,
    },
    // Blanked for an active record only: the day-log pause keeps its own
    // pregnancyPausedHint, whose "log a new period to resume" instruction is
    // right there and wrong while a pregnancy is actively tracked (same split
    // as stats-view-service).
    predictionExplanation: hasActivePregnancy
      ? ""
      : postpartumAwaitingCycle
        ? dashboardCopy.postpartumCycleHint
        : pausedTestConcluded
          ? dashboardCopy.pregnancyConcludedPausedHint
          : buildPredictionExplanation(profile, projectedCycle, locale),
    predictionDisclaimer: dashboardCopy.predictionDisclaimer,
    ...(confirmedShift
      ? {
          temperatureShiftBanner: {
            summary: `${dashboardCopy.temperatureShiftConfirmed(
              formatDisplayDate(confirmedShift.firstHighDate, locale),
            )} ${dashboardCopy.temperatureShiftReadingsAbove(
              confirmedShift.readingsAboveCoverline,
            )}`,
            qualifier: dashboardCopy.temperatureShiftQualifier,
          },
        }
      : {}),
    ...(advancedFertilitySummary ? { advancedFertilitySummary } : {}),
    darkThemeToggleLabel: dashboardCopy.darkThemeToggle,
    pageTitle: getShellCopy(locale).tabs.dashboard,
    pageDateLabel: formatPageDate(today, locale),
    journal: {
      title: dashboardCopy.todayEditor,
    },
    daySaveMessage: resolveDaySaveMessage(daySaveKey, locale),
    daySaveTone: resolveDaySaveTone(daySaveKey),
  };
}

// The single pregnancy/postpartum-mode branching point (architecture
// invariant: screens never branch on domain state). Precedence: an active,
// trackable pregnancy wins and produces the pregnancy dashboard; then an active
// postpartum record produces the (additive) postpartum dashboard; otherwise,
// when predictions are paused by a positive test and neither record exists, an
// entry card invites pregnancy setup (locked vs unlocked from the managed
// gate); otherwise nothing is added and the dashboard stays in plain cycle
// mode. An active pregnancy takes precedence over a stray active postpartum by
// being checked first.
function buildPregnancySection(
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  activePregnancy: PregnancyRecord | null,
  activePostpartum: PostpartumRecord | null,
  endedPregnancyRecords: PregnancyRecord[],
  pregnancyModeUnlocked: boolean,
  todayValue: string,
  todayLog: DayLogRecord | null,
  locale: string,
  screeningResponses: readonly ScreeningResponse[],
  // Cycle-return detection, computed by the caller -- see
  // buildDashboardViewData. Consumed only in the active-postpartum branch
  // below.
  hasNewCycleStart: boolean,
): {
  mode: "cycle" | "pregnancy" | "postpartum";
  pregnancyEntryCard?: PregnancyEntryCardViewData;
  pregnancyDashboard?: PregnancyDashboardViewData;
  postpartumDashboard?: PostpartumDashboardViewData;
  postpartumStaleCard?: PostpartumStaleCardViewData;
  staleCard?: PregnancyStaleCardViewData;
} {
  if (activePregnancy) {
    const pregnancyDashboard = buildPregnancyDashboardViewData(
      activePregnancy,
      todayValue,
      locale,
      todayLog,
    );
    if (pregnancyDashboard) {
      return { mode: "pregnancy", pregnancyDashboard };
    }

    // GA is null (outside the trackable window). A stale/past-window record
    // (today well past the due date) gets a compact fallback card instead of
    // silently vanishing; a malformed/future EDD (defensive) keeps the prior
    // silent cycle-mode fallback with no entry card — a pregnancy record
    // already exists, so re-offering "start pregnancy" would be wrong, but a
    // bogus date does not warrant a confident claim either. See
    // buildPregnancyStaleCardViewData.
    const staleCard = buildPregnancyStaleCardViewData(activePregnancy, todayValue, locale);
    return staleCard ? { mode: "cycle", staleCard } : { mode: "cycle" };
  }

  // Postpartum branch, beside the pregnancy one. Reads only the local
  // record — rendering an existing record is never premium-gated (lapse
  // posture mirrors pregnancy). A trackable record produces postpartum mode; a
  // past-window record gets a review/close card; a malformed/future birth date
  // falls back silently to cycle mode.
  if (activePostpartum) {
    const postpartumDashboard = buildPostpartumDashboardViewData(
      activePostpartum,
      todayValue,
      locale,
      screeningResponses,
      hasNewCycleStart,
    );
    if (postpartumDashboard) {
      return { mode: "postpartum", postpartumDashboard };
    }

    const postpartumStaleCard = buildPostpartumStaleCardViewData(
      activePostpartum,
      todayValue,
      locale,
    );
    return postpartumStaleCard
      ? { mode: "cycle", postpartumStaleCard }
      : { mode: "cycle" };
  }

  if (projection.isPregnancyPaused) {
    // Post-end suppression: resolvePregnancyPause still reports paused
    // because the positive test remains newer than every cycle start until the
    // next period is logged. But if that positive already belongs to a
    // pregnancy that has been concluded, re-offering "start pregnancy tracking"
    // would be wrong — and, after a loss, harmful. Suppress the entry card when
    // any ENDED record's endedAt is on/after the paused positive-test date. A
    // positive test dated AFTER the latest concluded pregnancy is a genuinely
    // new event and still shows the card. (Prediction-pause behaviour itself is
    // untouched — cycle-history-service is the sole owner of the pause.)
    if (isPausedTestConcluded(projection, endedPregnancyRecords)) {
      return { mode: "cycle" };
    }

    const pregnancyCopy = getPregnancyCopy(locale);
    return {
      mode: "cycle",
      pregnancyEntryCard: pregnancyModeUnlocked
        ? {
            variant: "start_pregnancy",
            eyebrowLabel: pregnancyCopy.entryCard.eyebrow,
            title: pregnancyCopy.entryCard.unlockedTitle,
            description: pregnancyCopy.entryCard.unlockedBody,
            ctaLabel: pregnancyCopy.entryCard.unlockedCta,
          }
        : {
            variant: "premium_locked",
            eyebrowLabel: pregnancyCopy.entryCard.eyebrow,
            title: pregnancyCopy.entryCard.lockedTitle,
            description: pregnancyCopy.entryCard.lockedBody,
            ctaLabel: pregnancyCopy.entryCard.lockedCta,
          },
    };
  }

  return { mode: "cycle" };
}

type DashboardCycleHeroCore = Omit<
  DashboardCycleHeroViewData,
  | "showRing"
  | "ribbon"
  | "dayCaption"
  | "forecastEyebrow"
  | "fertileWindowLabel"
  | "fertileSegment"
  | "ringScale"
  | "nextPeriod"
  | "cycleMapLabel"
>;

function buildDashboardCycleHero(
  profile: ProfileRecord,
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  history: ReturnType<typeof buildCycleHistorySummary>,
  locale: string,
  suppressPredictions: boolean,
  postpartumAwaitingCycle: boolean,
  today: Date,
): Omit<DashboardCycleHeroViewData, "showRing" | "ribbon"> {
  const dashboardCopy = getDashboardCopy(locale);
  const core = buildDashboardCycleHeroCore(
    profile,
    projection,
    history,
    locale,
    suppressPredictions,
    postpartumAwaitingCycle,
  );
  // Phase segments exist only on the fully projected, unsuppressed branch, so
  // the fertile chip and arc inherit every gate that branch passed.
  const phasesDrawn = core.phaseSegments.length > 0;
  const fertileDays = phasesDrawn
    ? resolveCurrentCycleFertileDays(projection, today)
    : null;
  const cycleLength = Math.max(projection.predictionCycleLength, 1);
  const startWindow = phasesDrawn ? resolveCurrentCycleStartWindow(projection, today) : null;
  const todayIsFertile =
    phasesDrawn &&
    (projection.currentPhase === "fertile" || projection.currentPhase === "ovulation");

  return {
    ...core,
    dayCaption: dashboardCopy.cycleHeroDayCaption,
    forecastEyebrow: dashboardCopy.forecastEyebrow,
    fertileWindowLabel: todayIsFertile ? dashboardCopy.fertileWindow : null,
    fertileSegment: fertileDays
      ? {
          startPercent: clampPercent((fertileDays.startDay - 1) / cycleLength),
          endPercent: clampPercent(fertileDays.endDay / cycleLength),
        }
      : null,
    ringScale: phasesDrawn
      ? { days: cycleLength, windowDays: ringWindowDays(startWindow, cycleLength) }
      : null,
    nextPeriod: buildDashboardNextPeriodRow(profile, projection, history, core, locale),
    cycleMapLabel: dashboardCopy.cycleMap,
  };
}

// The "≈ date" half of the hero caption, on the branches whose caption names a
// projected date. Every other branch keeps its caption as plain text.
function buildDashboardNextPeriodRow(
  profile: ProfileRecord,
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  history: ReturnType<typeof buildCycleHistorySummary>,
  core: DashboardCycleHeroCore,
  locale: string,
): DashboardCycleHeroViewData["nextPeriod"] {
  if (
    core.state === "unknown" ||
    core.state === "facts_only" ||
    core.caption.length === 0 ||
    (profile.irregularCycle && !history.hasReliableTrend) ||
    !projection.nextPeriodDate
  ) {
    return null;
  }
  const dashboardCopy = getDashboardCopy(locale);
  // Web formatLocalizedDate "daymonth": "≈ 30 дек — 1 янв".
  const startDate = projection.nextPeriodWindowStartDate;
  const endDate = projection.nextPeriodWindowEndDate;
  // Web DisplayNextPeriodStart..End: without a start window the row names the
  // first to last predicted period day.
  const [first, last] =
    core.state !== "stale" && startDate && endDate && startDate !== endDate
      ? [startDate, endDate]
      : predictedPeriodDays(projection.nextPeriodDate, projection, profile);
  const value =
    first !== last
      ? dashboardCopy.ovulationRange(
          formatCardDayMonth(first, locale),
          formatCardDayMonth(last, locale),
        )
      : formatCardDayMonth(first, locale);
  return { label: dashboardCopy.nextPeriod, value: `≈ ${value}` };
}

export function predictedPeriodDays(
  start: string,
  projection: { projectedPeriodLength?: number },
  profile: Pick<ProfileRecord, "periodLength">,
): [string, string] {
  const length = projection.projectedPeriodLength ?? profile.periodLength;
  const startDay = parseLocalDate(start);
  if (!startDay || !(length > 1)) {
    return [start, start];
  }
  return [start, formatLocalDate(addDays(startDay, length - 1))];
}

// The spoken form of the same days, full dates.
export function formatPredictedPeriodDays(
  start: string,
  projection: { projectedPeriodLength?: number },
  profile: Pick<ProfileRecord, "periodLength">,
  locale: string,
): string {
  const [first, last] = predictedPeriodDays(start, projection, profile);
  return first === last
    ? formatDisplayDate(first, locale)
    : formatDisplayDateRange(first, last, locale);
}

function formatPageDate(today: Date, locale: string): string {
  const label = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    weekday: "short",
  }).format(today);
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
}

function buildDashboardCycleHeroCore(
  profile: ProfileRecord,
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  history: ReturnType<typeof buildCycleHistorySummary>,
  locale: string,
  // Active pregnancy record OR the day-log pause — see buildDashboardViewData.
  suppressPredictions: boolean,
  postpartumAwaitingCycle: boolean,
): DashboardCycleHeroCore {
  const dashboardCopy = getDashboardCopy(locale);
  const statsCopy = getStatsCopy(locale);
  const cycleDayValue =
    projection.currentCycleDay !== null
      ? String(projection.currentCycleDay)
      : statsCopy.phaseLabels.unknown;
  const heroTitle = dashboardCopy.cycleHeroDayLabel;
  const upcomingOvulationLabel = buildDashboardUpcomingOvulationLabel(
    projection,
    dashboardCopy,
    locale,
    profile.unpredictableCycle,
  );

  if (suppressPredictions || postpartumAwaitingCycle) {
    // Checked BEFORE the stale branch below, which deliberately still surfaces
    // the running cycle's overdue next-period date, and before the anchor/cycle-day check
    // an active pregnancy would otherwise walk straight past. Reuses the blank
    // shape the day-log pause already lands on (a paused projection carries
    // currentCycleDay === null), with the upcoming-ovulation line dropped
    // explicitly -- an active pregnancy's projection may still carry one.
    // Suppression is not a missing cycle start, so the no-start prompt ("Add a
    // cycle start") would misread it; predictionExplanation carries the reason.
    return {
      state: "unknown",
      title: heroTitle,
      value: statsCopy.phaseLabels.unknown,
      // After a birth the first period is the expected next event, so the
      // block says that rather than a bare pause.
      detail: postpartumAwaitingCycle
        ? dashboardCopy.cycleHeroPostpartum
        : dashboardCopy.cycleHeroPaused,
      caption: "",
      upcomingOvulationLabel: null,
      progressPercent: null,
      currentTone: "neutral",
      phaseSegments: [],
      phaseCards: [],
    };
  }

  if (projection.isPredictionStale) {
    // Web parity (canRenderDashboardCycleHero=false when CycleDataStale): the
    // segmented hero is suppressed in favour of the text-first surface, but
    // predictions are NOT blanked. We surface the raw cycle day from the logged
    // anchor marked approximate ("~N", web dashboard.html stats.CurrentCycleDay
    // under CycleDataStale) — never the rolled day 1-7 — and a conservative
    // "log your period" hint, plus the running cycle's next-period date in
    // approximate wording, mirroring web's dashboard-stale status line. Past
    // the overdue gate the projection withholds that date and the caption
    // falls back to "unknown".
    // The producer sets rawCycleDay on every branch that can mark the data
    // stale (a logged anchor always exists there).
    const staleDayValue = `~${String(projection.rawCycleDay)}`;
    const staleCaption = projection.nextPeriodDate
      ? `${dashboardCopy.nextPeriod}: ${dashboardCopy.approximateDatePrefix} ${formatDisplayDate(
          projection.nextPeriodDate,
          locale,
        )}`
      : `${dashboardCopy.nextPeriod}: ${dashboardCopy.nextPeriodUnknown}`;
    return {
      state: "stale",
      title: heroTitle,
      value: staleDayValue,
      detail: resolveLateCycleNotice(profile, projection, history, dashboardCopy),
      caption: staleCaption,
      upcomingOvulationLabel,
      progressPercent: null,
      currentTone: "neutral",
      phaseSegments: [],
      phaseCards: [],
    };
  }

  if (profile.unpredictableCycle) {
    return {
      state: "facts_only",
      title: heroTitle,
      value: cycleDayValue,
      detail: dashboardCopy.cycleHeroFactsOnly,
      caption: "",
      upcomingOvulationLabel,
      progressPercent: null,
      currentTone: "neutral",
      phaseSegments: [],
      phaseCards: [],
    };
  }

  if (!projection.cycleAnchorDate || projection.currentCycleDay === null) {
    return {
      state: "unknown",
      title: heroTitle,
      value: statsCopy.phaseLabels.unknown,
      detail: dashboardCopy.cycleHeroWaiting,
      caption: dashboardCopy.nextPeriodPrompt,
      upcomingOvulationLabel,
      progressPercent: null,
      currentTone: "neutral",
      phaseSegments: [],
      phaseCards: [],
    };
  }

  if (profile.irregularCycle && !history.hasReliableTrend) {
    // Web parity: DisplayNextPeriodNeedsData (irregular && completedCycleCount<3)
    // forces canRenderDashboardCycleHero=false, so the segmented ring is
    // suppressed entirely. The text-first surface shows the cycle day plus the
    // approximate next-period date with the needs-more-cycles note as the
    // primary status — not an "approximate" ring in a falsely confident shape.
    return {
      state: "approximate",
      title: heroTitle,
      value: cycleDayValue,
      detail: dashboardCopy.cycleHeroApproximate,
      // The projection names no next period here (web PredictionsSuppressed
      // withholds both halves for an irregular cycle awaiting history), so the
      // caption says why instead of naming a date. (This branch is exactly
      // awaitingIrregularHistory: irregular and fewer than three completed.)
      caption: `${dashboardCopy.nextPeriod}: ${dashboardCopy.nextPeriodNeedsMoreCycles}`,
      upcomingOvulationLabel,
      progressPercent: null,
      currentTone: "neutral",
      phaseSegments: [],
      phaseCards: [],
    };
  }

  if (projection.fertilitySuppressed) {
    // Web FertilityProjectionSuppressed on the hero: the completed-cycle floor
    // or bleeding outside the cycle start withholds the phases past the
    // menstrual card (they spell out the withheld ovulation day), so no ring is
    // drawn; the next-period estimate stays, anchored on the recorded start.
    return {
      state: profile.irregularCycle ? "approximate" : "regular",
      title: heroTitle,
      value: cycleDayValue,
      detail: profile.irregularCycle
        ? dashboardCopy.cycleHeroApproximate
        : dashboardCopy.cycleHeroRegular(projection.predictionCycleLength),
      caption: buildDashboardCycleHeroCaption(profile, projection, history, locale),
      upcomingOvulationLabel,
      progressPercent: null,
      currentTone: "neutral",
      phaseSegments: [],
      phaseCards: [],
    };
  }

  const cyclePhases = buildDashboardCycleHeroPhases(profile, projection, history, locale);
  // A day logged as a period is one whatever card its number falls in (web
  // dashboardCycleHeroCurrentPhase); the ranges keep the day numbers.
  const currentTone =
    projection.currentPhase === "menstrual"
      ? "period"
      : resolveDashboardCycleHeroCurrentTone(cyclePhases, projection.currentCycleDay);
  return {
    state: profile.irregularCycle ? "approximate" : "regular",
    title: heroTitle,
    value: cycleDayValue,
    detail: profile.irregularCycle
      ? dashboardCopy.cycleHeroApproximate
      : dashboardCopy.cycleHeroRegular(projection.predictionCycleLength),
    caption: buildDashboardCycleHeroCaption(profile, projection, history, locale),
    upcomingOvulationLabel,
    progressPercent: resolveDashboardCycleHeroProgressPercent(projection),
    currentTone,
    phaseSegments: cyclePhases.map((phase) => ({
      key: phase.key,
      startPercent: phase.startPercent,
      endPercent: phase.endPercent,
      tone: phase.key,
    })),
    phaseCards: cyclePhases.map((phase) => ({
      key: phase.key,
      label: phase.label,
      rangeLabel: phase.rangeLabel,
      tone: phase.key,
      active: phase.key === currentTone,
    })),
  };
}

/**
 * App analog of web services.BuildLateCycleNotice (late_cycle_policy.go): the
 * stale band withholds the fertility half and the overdue gate withholds every
 * projected date, so the hero says which, or the measured excess over the
 * owner's own range. Without a personal range (web HasPersonalCycleRange, the
 * stats reliability threshold) no "usual range" is claimed. Excess counts whole
 * days run: on cycle day L+1 the cycle has run L days.
 */
export function resolveLateCycleNotice(
  profile: Pick<ProfileRecord, "unpredictableCycle">,
  projection: Pick<
    ReturnType<typeof buildCurrentCycleProjection>,
    "cycleDayLooksLong" | "rawCycleDay"
  >,
  history: Pick<ReturnType<typeof buildCycleHistorySummary>, "completedCycleCount" | "maxCycleLength">,
  dashboardCopy: ReturnType<typeof getDashboardCopy>,
): string {
  const copy = dashboardCopy.lateCycle;
  const hasPersonalRange =
    history.completedCycleCount >= STATS_MINIMUM_INSIGHTS_CYCLES &&
    !profile.unpredictableCycle &&
    history.maxCycleLength > 0;
  if (!hasPersonalRange) {
    return copy.noPersonalRange;
  }
  const excessDays = (projection.rawCycleDay ?? 0) - 1 - history.maxCycleLength;
  if (excessDays <= 0) {
    return projection.cycleDayLooksLong === true
      ? copy.predictionsPaused
      : copy.fertilityPaused;
  }
  return copy.beyondRange(excessDays);
}

function buildDashboardCycleHeroCaption(
  profile: ProfileRecord,
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  history: ReturnType<typeof buildCycleHistorySummary>,
  locale: string,
): string {
  const dashboardCopy = getDashboardCopy(locale);
  const rangeLabel = buildDashboardCycleHeroDateRange(projection, locale);

  // The caption is the hero's spoken next-period line; the visible row marks
  // the date "≈", so the caption says the estimate in words on every branch.
  if (rangeLabel) {
    return `${dashboardCopy.nextPeriod}: ${dashboardCopy.approximateDatePrefix} ${rangeLabel}`;
  }

  if (!projection.nextPeriodDate) {
    return "";
  }

  const nextPeriodValue = `${dashboardCopy.approximateDatePrefix} ${formatPredictedPeriodDays(
    projection.nextPeriodDate,
    projection,
    profile,
    locale,
  )}`;

  const suffix =
    profile.irregularCycle && !history.hasReliableTrend
      ? ` · ${dashboardCopy.nextPeriodNeedsMoreCycles}`
      : "";

  return `${dashboardCopy.nextPeriod}: ${nextPeriodValue}${suffix}`;
}

function buildDashboardUpcomingOvulationLabel(
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  dashboardCopy: ReturnType<typeof getDashboardCopy>,
  locale: string,
  unpredictableCycle: boolean,
): string | null {
  // Web prediction.explainer.awaiting_*: the completed-cycle floor names what
  // the fertility half is waiting for in place of an ovulation date. Unpredictable
  // mode and the overdue gate publish no projection to wait on, so they keep
  // their own surfaces.
  if (
    projection.fertilityAwaiting !== null &&
    !projection.awaitingIrregularHistory &&
    !projection.isPregnancyPaused &&
    !projection.cycleDayLooksLong &&
    !unpredictableCycle
  ) {
    return projection.fertilityAwaiting === "first_cycle"
      ? dashboardCopy.fertilityAwaitingFirstCycle
      : dashboardCopy.fertilityAwaitingMoreCycles(FERTILITY_MINIMUM_CYCLES);
  }

  // Web DashboardOvulationRange: an irregular cycle with a reliable trend shows
  // the ovulation as an explicit range instead of a single (false-precision) day.
  if (
    projection.upcomingOvulationWindowStartDate &&
    projection.upcomingOvulationWindowEndDate
  ) {
    return `${dashboardCopy.ovulation}: ${dashboardCopy.ovulationRange(
      formatDisplayDate(projection.upcomingOvulationWindowStartDate, locale),
      formatDisplayDate(projection.upcomingOvulationWindowEndDate, locale),
    )}`;
  }

  // Web dashboardNeedsOvulationData: too few cycles for a trustworthy ovulation
  // date, so surface the needs-more-cycles note rather than a concrete day.
  if (projection.upcomingOvulationNeedsMoreCycles) {
    return `${dashboardCopy.ovulation}: ${dashboardCopy.ovulationNeedsMoreCycles}`;
  }

  if (!projection.upcomingOvulationDate) {
    return null;
  }

  // Web DisplayOvulationExact: a short-cycle luteal clamp makes the date only
  // approximate, so append the "(approximate)" qualifier.
  const suffix =
    projection.upcomingOvulationExact === false
      ? ` ${dashboardCopy.ovulationApproximate}`
      : "";

  return `${dashboardCopy.ovulation}: ${formatDisplayDate(
    projection.upcomingOvulationDate,
    locale,
  )}${suffix}`;
}

function buildDashboardCycleHeroDateRange(
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  locale: string,
): string | null {
  const startDate = projection.nextPeriodWindowStartDate;
  const endDate = projection.nextPeriodWindowEndDate;

  if (!startDate || !endDate) {
    return null;
  }

  if (startDate === endDate) {
    return null;
  }

  return formatDisplayDateRange(startDate, endDate, locale);
}

function resolveDashboardCycleHeroProgressPercent(
  projection: ReturnType<typeof buildCurrentCycleProjection>,
): number | null {
  if (projection.currentCycleDay === null) {
    return null;
  }

  const denominator = Math.max(projection.predictionCycleLength, 1);
  // The centre of today's day, where the ring's ticks and window dots sit
  // (web dashboardCycleRingPoint: (index + 0.5) / ringDays).
  const normalized = (projection.currentCycleDay - 0.5) / denominator;

  return clampPercent(normalized);
}

function buildDashboardCycleHeroPhases(
  profile: ProfileRecord,
  projection: ReturnType<typeof buildCurrentCycleProjection>,
  history: ReturnType<typeof buildCycleHistorySummary>,
  locale: string,
): {
  key: DashboardCycleHeroPhaseKey;
  label: string;
  rangeLabel: string;
  startDay: number;
  endDay: number;
  startPercent: number;
  endPercent: number;
}[] {
  const dashboardCopy = getDashboardCopy(locale);
  const cycleLength = projection.predictionCycleLength;
  const { day: ovulationDay } = calcOvulationDay(
    cycleLength,
    projection.lutealPhase,
  );
  if (!ovulationDay) {
    return [];
  }

  // Web parity (dashboard_cycle_hero.go:54): the menstrual phase card spans the
  // rolling predictedPeriodLength(stats.AveragePeriodLength), not the configured
  // period length. The projection computes it once; the ?? fallback only guards
  // hand-built projection literals. The caller draws no phases while fertility is
  // withheld, so the cut names no withheld day.
  // Web draws no hero at all where the ovulation follows the period this
  // closely; the app keeps the cards, which are where it takes the phase name.
  const periodLength = cutPeriodAtOvulation(
    projection.projectedPeriodLength ?? profile.periodLength,
    ovulationDay,
  );
  // Same band the ribbon draws (web dashboardCycleHeroPhaseCards).
  const undeterminedEnd = resolveCycleUndeterminedEnd(projection, ovulationDay);

  const phaseRanges: {
    key: DashboardCycleHeroPhaseKey;
    label: string;
    startDay: number;
    endDay: number;
  }[] = [
    {
      key: "period",
      label: dashboardCopy.cycleHeroPhaseCards.period,
      startDay: 1,
      endDay: Math.min(periodLength, cycleLength),
    },
    {
      key: "follicular",
      label: dashboardCopy.cycleHeroPhaseCards.follicular,
      startDay: Math.min(periodLength + 1, cycleLength),
      endDay: Math.max(ovulationDay - 1, 0),
    },
    {
      key: "ovulation",
      label: dashboardCopy.cycleHeroPhaseCards.ovulation,
      startDay: ovulationDay,
      endDay: ovulationDay,
    },
    {
      key: "unknown",
      label: dashboardCopy.cycleHeroPhaseCards.unknown,
      startDay: ovulationDay + 1,
      endDay: undeterminedEnd,
    },
    {
      key: "luteal",
      label: dashboardCopy.cycleHeroPhaseCards.luteal,
      startDay: Math.max(ovulationDay, undeterminedEnd) + 1,
      endDay: cycleLength,
    },
  ];

  return phaseRanges
    .filter((phase) => phase.startDay >= 1 && phase.endDay >= phase.startDay)
    .map((phase) => ({
      key: phase.key,
      label: phase.label,
      rangeLabel: dashboardCopy.cycleHeroDayRange(phase.startDay, phase.endDay),
      startDay: phase.startDay,
      endDay: phase.endDay,
      startPercent: clampPercent((phase.startDay - 1) / cycleLength),
      endPercent: clampPercent(phase.endDay / cycleLength),
    }));
}

function resolveDashboardCycleHeroCurrentTone(
  phases: {
    key: DashboardCycleHeroPhaseKey;
    startDay: number;
    endDay: number;
  }[],
  currentCycleDay: number | null,
): DashboardCycleHeroViewData["currentTone"] {
  if (currentCycleDay === null) {
    return "neutral";
  }

  const activePhase = phases.find(
    (phase) =>
      currentCycleDay >= phase.startDay && currentCycleDay <= phase.endDay,
  );

  return activePhase?.key ?? "neutral";
}

function formatDisplayDate(value: string, locale: string): string {
  const parsed = parseLocalDate(value);
  if (!parsed) {
    return value;
  }

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
  }).format(parsed);
}

// The start-window days the ring spans; a window past the cycle's end shows
// on the ribbon only.
function ringWindowDays(
  startWindow: { startDay: number; endDay: number } | null,
  ringDays: number,
): number[] {
  const days: number[] = [];
  if (!startWindow) {
    return days;
  }
  const lastDay = Math.min(startWindow.endDay, ringDays);
  for (let day = startWindow.startDay; day <= lastDay; day += 1) {
    days.push(day);
  }
  return days;
}

// The cycle card's compact day and month (web LocalizedDateDayMonthWords):
// Russian drops the abbreviation's full stop ("30 дек", not "30 дек.").
function formatCardDayMonth(value: string, locale: string): string {
  const label = formatDisplayDate(value, locale);
  return locale.toLowerCase().startsWith("ru") ? label.replace(/\.$/, "") : label;
}

function formatDisplayDateRange(
  startValue: string,
  endValue: string,
  locale: string,
): string {
  return getDashboardCopy(locale).ovulationRange(
    formatDisplayDate(startValue, locale),
    formatDisplayDate(endValue, locale),
  );
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }

  return value;
}
