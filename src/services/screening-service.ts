import {
  buildCrisisSupportViewData,
  type CrisisSupportViewData,
} from "../i18n/crisis-copy";
import { resolveCopyLanguage } from "../i18n/runtime";
import { getScreeningCopy } from "../i18n/screening-copy";
import type { PostpartumRecord } from "../models/postpartum";
import type { LocalDateISO } from "../models/profile";
import {
  CURRENT_SCREENING_INSTRUMENT,
  SCREENING_INSTRUMENT_SPECS,
  SCREENING_REPEAT_MIN_DAYS,
  type ScreeningInstrument,
  type ScreeningResponse,
} from "../models/screening";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { diffLocalDays, parseLocalDate } from "./profile-settings-policy";

// Mood-screening product logic: the dashboard offer cadence, the PHQ-9
// questionnaire view-data, scoring + banding, and the neutral per-band result
// copy incl. the self-harm-item crisis-support override. All view-data assembly
// lives here so the screens stay presentational (architecture invariant).
// Scores are screening SIGNALS, never diagnoses — this module never renders a
// verdict. New screenings are always CURRENT_SCREENING_INSTRUMENT (PHQ-9);
// stored EPDS responses surface only in history (date + instrument + score).

// Standard PHQ-9 severity cut-points (Kroenke, Spitzer & Williams 2001): 5, 10,
// 15, 20. Encoded as thresholds only; the wording per band lives in
// screening-copy.ts and never names a severity or a diagnosis — the band only
// selects which supportive message to show.
export const PHQ9_MILD_THRESHOLD = 5;
export const PHQ9_MODERATE_THRESHOLD = 10;
export const PHQ9_MODERATELY_SEVERE_THRESHOLD = 15;
export const PHQ9_SEVERE_THRESHOLD = 20;

export type ScreeningBand =
  | "minimal"
  | "mild"
  | "moderate"
  | "moderatelySevere"
  | "severe";

// Instrument abbreviations as published; not translated.
const SCREENING_INSTRUMENT_LABELS: Readonly<Record<ScreeningInstrument, string>> = {
  epds: "EPDS",
  phq9: "PHQ-9",
};

// --- Scoring ----------------------------------------------------------------

export type ScreeningScore = {
  score: number;
  selfHarmFlag: boolean;
  band: ScreeningBand;
};

// Scores a CURRENT_SCREENING_INSTRUMENT answer vector (the only instrument a
// new screening can produce).
export function scoreScreening(answers: readonly number[]): ScreeningScore {
  const spec = SCREENING_INSTRUMENT_SPECS[CURRENT_SCREENING_INSTRUMENT];
  const score = answers.reduce((total, value) => total + value, 0);
  const selfHarmFlag = (answers[spec.selfHarmItemIndex] ?? 0) > 0;
  return { score, selfHarmFlag, band: resolveScreeningBand(score) };
}

export function resolveScreeningBand(score: number): ScreeningBand {
  if (score >= PHQ9_SEVERE_THRESHOLD) {
    return "severe";
  }
  if (score >= PHQ9_MODERATELY_SEVERE_THRESHOLD) {
    return "moderatelySevere";
  }
  if (score >= PHQ9_MODERATE_THRESHOLD) {
    return "moderate";
  }
  if (score >= PHQ9_MILD_THRESHOLD) {
    return "mild";
  }
  return "minimal";
}
// --- Dashboard offer --------------------------------------------------------

export type ScreeningOfferViewData = {
  visible: boolean;
  title: string;
  body: string;
  ctaLabel: string;
};

// The postpartum-dashboard offer card. Visible when there is an ACTIVE
// postpartum record AND (no screening yet OR the most recent one is at least
// SCREENING_REPEAT_MIN_DAYS old). The offer is surfaced ONLY in active
// postpartum for now — mood screening has no cycle/pregnancy entry point yet.
//
// Dismissal is deliberately NOT modeled here: the screen keeps a "dismissed
// this session" flag in local state only, with no persistence, so the card
// reappears on the next visit. That is an intentional gentle-persistent nudge
// for a sensitive but easy-to-avoid check-in — the service always reports the
// cadence-truthful `visible`, and the screen may choose to hide it for the
// current session.
export function buildScreeningOfferViewData(
  postpartumRecord: PostpartumRecord | null,
  responses: readonly ScreeningResponse[],
  today: LocalDateISO,
  language: string,
): ScreeningOfferViewData {
  const copy = getScreeningCopy(language);
  const base = {
    title: copy.offer.title,
    body: copy.offer.body,
    ctaLabel: copy.offer.ctaLabel,
  };

  if (!postpartumRecord || postpartumRecord.status !== "active") {
    return { visible: false, ...base };
  }

  return { visible: isScreeningDue(responses, today), ...base };
}

function isScreeningDue(
  responses: readonly ScreeningResponse[],
  today: LocalDateISO,
): boolean {
  if (!parseLocalDate(today)) {
    // A malformed "today" cannot be reasoned about; fail closed to not-due
    // rather than nudging on bad input.
    return false;
  }

  // A check-in dated after today (imported, synced, or written before the
  // clock moved back) must not hold the offer back until that future date.
  const latest = resolveLatestResponse(responses, today);
  if (!latest) {
    // No screening on record yet -> the first offer is always due.
    return true;
  }

  const daysSince = diffLocalDays(latest.date, today);
  return daysSince >= SCREENING_REPEAT_MIN_DAYS;
}

function resolveLatestResponse(
  responses: readonly ScreeningResponse[],
  onOrBefore?: LocalDateISO,
): ScreeningResponse | null {
  let latest: ScreeningResponse | null = null;
  for (const response of responses) {
    if (!parseLocalDate(response.date)) {
      continue;
    }
    if (onOrBefore !== undefined && response.date > onOrBefore) {
      continue;
    }
    if (!latest || response.date.localeCompare(latest.date) > 0) {
      latest = response;
    }
  }
  return latest;
}

/// --- Questionnaire ----------------------------------------------------------

export type ScreeningQuestionOption = {
  label: string;
  // The 0-3 score this option contributes; what the wizard records into
  // answers[index]. Never shown to the owner.
  value: number;
};

export type ScreeningQuestionViewData = {
  index: number;
  question: string;
  options: ScreeningQuestionOption[];
};

export type ScreeningQuestionnaireViewData = {
  intro: {
    title: string;
    body: string;
    // The PHQ-9 stem ("Over the last 2 weeks, how often…"); the question step
    // repeats it above every item, since the items read as fragments of it.
    instruction: string;
    privacyNote: string;
    attribution: string;
    startCta: string;
  };
  flow: {
    progress: (current: number, total: number) => string;
    next: string;
    back: string;
  };
  questions: ScreeningQuestionViewData[];
  disclaimer: string;
};

// Every PHQ-9 item shares one frequency scale, published in ascending score
// order (Not at all = 0 … Nearly every day = 3), so an option's score is its
// position.
export function buildScreeningQuestionnaireViewData(
  language: string,
): ScreeningQuestionnaireViewData {
  const copy = getScreeningCopy(language);
  const options: ScreeningQuestionOption[] = copy.options.map(
    (label, value) => ({ label, value }),
  );

  const questions: ScreeningQuestionViewData[] = copy.items.map(
    (question, index) => ({
      index,
      question,
      options: options.map((option) => ({ ...option })),
    }),
  );

  return {
    intro: {
      title: copy.intro.title,
      body: copy.intro.body,
      instruction: copy.intro.instruction,
      privacyNote: copy.intro.privacyNote,
      attribution: copy.intro.attribution,
      startCta: copy.intro.startCta,
    },
    flow: {
      progress: copy.flow.progress,
      next: copy.flow.next,
      back: copy.flow.back,
    },
    questions,
    disclaimer: copy.disclaimer,
  };
}

// --- Result -----------------------------------------------------------------

export type ScreeningResultViewData = {
  title: string;
  scoreCaption: string;
  band: ScreeningBand;
  bandTitle: string;
  bandBody: string;
  // Present ONLY when the self-harm flag is raised (PHQ-9 item 9 > 0), regardless of
  // the total/band. The screen renders the shared CrisisSupportCard above the
  // band copy — calm and visually distinct, overriding the band message's
  // prominence — carrying the fixed guidance plus the owner's personal support
  // contact (upgraded from the interim inline urgent-support block). It
  // is NEVER premium-gated. Null when the flag is clear.
  crisisSupport: CrisisSupportViewData | null;
  disclaimer: string;
  doneCta: string;
  // Message the screen surfaces only if the finish-time persist failed. The
  // result (incl. any urgent-support guidance) is always shown regardless of
  // persistence — safety guidance must not depend on a successful write.
  saveError: string;
};

export function buildScreeningResultViewData(
  result: ScreeningScore,
  language: string,
  // The owner's personal crisis contact, threaded from the profile by the
  // screen. Defaults to empty so callers that do not surface a contact still get
  // the fixed guidance. NEVER premium-gated — the crisis block is built purely
  // from copy + the local profile, no billing read.
  crisisContact: { name: string; phone: string } = { name: "", phone: "" },
): ScreeningResultViewData {
  const copy = getScreeningCopy(language);
  const band = copy.bands[result.band];

  return {
    title: copy.result.title,
    scoreCaption: copy.result.scoreCaption(result.score),
    band: result.band,
    bandTitle: band.title,
    bandBody: band.body,
    crisisSupport: result.selfHarmFlag
      ? buildCrisisSupportViewData(language, crisisContact.name, crisisContact.phone)
      : null,
    disclaimer: copy.result.disclaimer,
    doneCta: copy.result.doneCta,
    saveError: copy.result.saveError,
  };
}

// --- History (date + instrument + score — answers never surface) -----------

export type ScreeningHistoryRowViewData = {
  id: string;
  date: LocalDateISO;
  instrument: ScreeningInstrument;
  score: number;
  label: string;
};

// The label always names the instrument and its maximum: a stored EPDS total
// (of 30) and a PHQ-9 total (of 27) are different scales and must never read
// as one comparable series.
function scoreParts(response: ScreeningResponse) {
  return {
    instrument: SCREENING_INSTRUMENT_LABELS[response.instrument],
    maxScore: SCREENING_INSTRUMENT_SPECS[response.instrument].maxScore,
  };
}

// Display-only: the stored response date stays YYYY-MM-DD. Both callers drop
// unparseable dates first, so the passthrough is a type guard only.
function formatCheckInDate(value: string, language: string): string {
  const parsed = parseLocalDate(value);
  /* istanbul ignore if -- unreachable: callers filter out unparseable dates */
  if (!parsed) {
    return value;
  }

  return new Intl.DateTimeFormat(resolveCopyLanguage(language), {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(parsed);
}

export type ScreeningHistoryViewData = {
  title: string;
  empty: string;
  hasEntries: boolean;
  rows: ScreeningHistoryRowViewData[];
  backCta: string;
};

// The full history list. Deliberately surfaces DATE + INSTRUMENT + SCORE only — the per-item
// answers never appear in any history UI (a past self-harm answer must not be
// re-exposed in a casual list view).
export function buildScreeningHistoryViewData(
  responses: readonly ScreeningResponse[],
  language: string,
): ScreeningHistoryViewData {
  const copy = getScreeningCopy(language);

  const rows: ScreeningHistoryRowViewData[] = [...responses]
    .filter((response) => parseLocalDate(response.date) !== null)
    .sort((left, right) => right.date.localeCompare(left.date))
    .map((response) => {
      const { instrument, maxScore } = scoreParts(response);
      return {
        id: response.id,
        date: response.date,
        instrument: response.instrument,
        score: response.score,
        label: copy.history.rowLabel(
          formatCheckInDate(response.date, language),
          instrument,
          response.score,
          maxScore,
        ),
      };
    });

  return {
    title: copy.history.title,
    empty: copy.history.empty,
    hasEntries: rows.length > 0,
    rows,
    backCta: copy.history.backCta,
  };
}

export type ScreeningHistorySummaryViewData = {
  // Dashboard row when at least one response exists ("Last check-in: {date},
  // PHQ-9 {n} of 27"), navigating to the history list. Date + instrument +
  // score only.
  label: string;
  openCtaLabel: string;
};

export function buildScreeningHistorySummaryViewData(
  responses: readonly ScreeningResponse[],
  language: string,
  today: LocalDateISO,
): ScreeningHistorySummaryViewData | null {
  // Matches the offer cadence, which ignores check-ins after today; with only
  // future-dated ones the row still shows one so the history stays reachable.
  const latest =
    resolveLatestResponse(responses, today) ?? resolveLatestResponse(responses);
  if (!latest) {
    return null;
  }

  const copy = getScreeningCopy(language);
  const { instrument, maxScore } = scoreParts(latest);
  return {
    label: copy.history.lastCheckInLabel(
      formatCheckInDate(latest.date, language),
      instrument,
      latest.score,
      maxScore,
    ),
    openCtaLabel: copy.history.openCta,
  };
}

// --- Delete (hard delete of the screening data class) -----------------------

export type DeleteScreeningDataResult =
  | { ok: true }
  | { ok: false; errorCode: "generic" };

// Hard-delete of the whole screening data class. Mirrors
// postpartum-mode-service.deleteAllPostpartumData's result shape: destructive
// and gated in the UI behind device auth + an explicit confirm dialog. The
// storage method removes ONLY screening_responses — mental-health screening is
// a SEPARATE sensitive class, never deleted as a side effect of the postpartum
// (or any other) delete.
export async function deleteAllScreeningData(
  storage: LocalAppStorage,
): Promise<DeleteScreeningDataResult> {
  try {
    await storage.deleteAllScreeningData();
    return { ok: true };
  } catch {
    return { ok: false, errorCode: "generic" };
  }
}
