import type { LocalDateISO } from "./profile";

// Mood-screening domain model. Mental-health screening answers are a DISTINCT
// sensitive data class, handled more strictly than the rest of the health
// data: the full answer vector and the derived score live ONLY in the
// encrypted payload at the storage boundary — the sole plaintext is the
// completion `day` (for history ordering and the repeat-cadence query). A score
// is a screening SIGNAL, never a diagnosis; nothing in this model renders a
// verdict. Item text lives in the i18n copy catalog, not here (this layer is
// transport-free numbers only).
//
// Instruments:
// - phq9 — Patient Health Questionnaire-9, Drs. Robert L. Spitzer, Janet B.W.
//   Williams, Kurt Kroenke and colleagues, educational grant from Pfizer Inc.
//   (no permission required to reproduce, translate, display or distribute).
//   Nine items, 0-3 each, total 0-27; item 9 (index 8) asks about thoughts of
//   self-harm. Every NEW screening uses it.
// - epds — Edinburgh Postnatal Depression Scale, Cox J.L., Holden J.M.,
//   Sagovsky R. (1987). Ten items, 0-3 each, total 0-30; item 10 (index 9) is
//   the self-harm item. No longer offered (app use needs a licence the app does
//   not hold); kept ONLY so responses stored before the switch stay readable in
//   history, export, import and sync — never migrated, rewritten or deleted.
// For either instrument ANY non-zero self-harm answer raises selfHarmFlag
// regardless of the total.
export const SCREENING_INSTRUMENT_VALUES = ["epds", "phq9"] as const;
export type ScreeningInstrument = (typeof SCREENING_INSTRUMENT_VALUES)[number];

export const CURRENT_SCREENING_INSTRUMENT: ScreeningInstrument = "phq9";

export type ScreeningInstrumentSpec = {
  itemCount: number;
  maxScore: number;
  // Zero-based index of the self-harm item in `answers`.
  selfHarmItemIndex: number;
};

export const SCREENING_INSTRUMENT_SPECS: Readonly<
  Record<ScreeningInstrument, ScreeningInstrumentSpec>
> = {
  epds: { itemCount: 10, maxScore: 30, selfHarmItemIndex: 9 },
  phq9: { itemCount: 9, maxScore: 27, selfHarmItemIndex: 8 },
};

export const SCREENING_MIN_ANSWER = 0;
export const SCREENING_MAX_ANSWER = 3;

// Minimum days between screenings before the dashboard re-offers one. This is a
// gentle cadence floor so the offer is not nagging, NOT a clinical re-screen
// interval (it equals the PHQ-9 two-week recall window). The visibility logic
// that consumes it lives in screening-service.ts.
export const SCREENING_REPEAT_MIN_DAYS = 14;

// --- Record ------------------------------------------------------------------

export type ScreeningResponse = {
  id: string;
  // Completion day. The ONLY field mirrored to a plaintext column, and only for
  // history ordering + the repeat-cadence query; the answers/score never are.
  date: LocalDateISO;
  instrument: ScreeningInstrument;
  // Exactly the instrument's itemCount integers, each in
  // SCREENING_MIN_ANSWER..SCREENING_MAX_ANSWER.
  answers: number[];
  // Derived (sum of answers). Stored for history integrity even though it is
  // derivable — but recomputed on read; see sanitizeScreeningResponse.
  score: number;
  // Derived: answers[spec.selfHarmItemIndex] > 0.
  selfHarmFlag: boolean;
};

// --- Factory -----------------------------------------------------------------

export type CreateScreeningResponseInput = {
  date: LocalDateISO;
  answers: number[];
  // Defaults to CURRENT_SCREENING_INSTRUMENT; the questionnaire never passes
  // it. Accepted so fixtures can build pre-switch EPDS records.
  instrument?: ScreeningInstrument;
};

// Computes score + selfHarmFlag from answers and REJECTS invalid shapes by
// throwing. The questionnaire wizard guarantees a full set of valid answers
// before it can finish, so an invalid shape reaching here is a programming
// error that must fail loudly rather than silently persist a partial or garbage
// screening (a falsely-reassuring mental-health record is exactly the failure
// mode to avoid).
export function createScreeningResponse(
  input: CreateScreeningResponseInput,
): ScreeningResponse {
  const instrument = input.instrument ?? CURRENT_SCREENING_INSTRUMENT;
  if (!isScreeningInstrument(instrument)) {
    throw new Error("createScreeningResponse: unknown instrument");
  }
  if (typeof input.date !== "string" || !isValidLocalDateISO(input.date)) {
    throw new Error("createScreeningResponse: invalid completion date");
  }
  const spec = SCREENING_INSTRUMENT_SPECS[instrument];
  const answers = normalizeAnswers(input.answers, spec);
  if (!answers) {
    throw new Error(
      `createScreeningResponse: answers must be ${spec.itemCount} integers in 0-3`,
    );
  }
  return {
    id: createScreeningResponseID(),
    date: input.date,
    instrument,
    answers,
    score: sumAnswers(answers),
    selfHarmFlag: resolveSelfHarmFlag(answers, spec),
  };
}

let screeningResponseIDCounter = 0;

function createScreeningResponseID(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `screening_${globalThis.crypto.randomUUID()}`;
  }

  screeningResponseIDCounter += 1;
  return `screening_${Date.now().toString(36)}_${screeningResponseIDCounter.toString(36)}`;
}

// --- Sanitize (read / sync-restore / import validation) --------------------
//
// Contract mirrors sanitizePostpartumRecord: id/instrument/date/answers must be
// structurally valid or the whole record is rejected (null) — there is no
// "fall back to a default answer", because a fabricated screening answer is
// exactly the kind of silent data-loss/data-forgery this class must never do.
// The answer count is checked against the record's OWN instrument, so a stored
// EPDS record keeps its ten answers and is never coerced into PHQ-9.
//
// The one deliberate difference: score and selfHarmFlag are ALWAYS RECOMPUTED
// from the (validated) answers and any stored values are discarded. History
// integrity beats stored-value trust — a row whose stored score/flag disagrees
// with its answers (a drifted older write, or a tampered database file) must
// never surface a falsely-reassuring number. The answers are the source of
// truth; score/selfHarmFlag are a cache, corrected here.
export function sanitizeScreeningResponse(
  value: unknown,
): ScreeningResponse | null {
  if (!isRecordObject(value)) {
    return null;
  }

  const id = typeof value.id === "string" ? value.id.trim() : "";
  if (id === "") {
    return null;
  }

  const instrument = value.instrument;
  if (!isScreeningInstrument(instrument)) {
    return null;
  }

  const date = typeof value.date === "string" ? value.date : "";
  if (!isValidLocalDateISO(date)) {
    return null;
  }

  const spec = SCREENING_INSTRUMENT_SPECS[instrument];
  const answers = normalizeAnswers(value.answers, spec);
  if (!answers) {
    return null;
  }

  return {
    id,
    date,
    instrument,
    answers,
    score: sumAnswers(answers),
    selfHarmFlag: resolveSelfHarmFlag(answers, spec),
  };
}

// --- Internal helpers --------------------------------------------------------

function isScreeningInstrument(value: unknown): value is ScreeningInstrument {
  return SCREENING_INSTRUMENT_VALUES.includes(value as ScreeningInstrument);
}

// Validates and copies the answer vector: exactly spec.itemCount entries, each
// an integer in [SCREENING_MIN_ANSWER, SCREENING_MAX_ANSWER]. Wrong length,
// non-integer, or out-of-range → null (reject the whole record). Returns a
// fresh array so a sanitized record never aliases untrusted input.
function normalizeAnswers(
  value: unknown,
  spec: ScreeningInstrumentSpec,
): number[] | null {
  if (!Array.isArray(value) || value.length !== spec.itemCount) {
    return null;
  }

  const result: number[] = [];
  for (const raw of value) {
    if (
      typeof raw !== "number" ||
      !Number.isInteger(raw) ||
      raw < SCREENING_MIN_ANSWER ||
      raw > SCREENING_MAX_ANSWER
    ) {
      return null;
    }
    result.push(raw);
  }

  return result;
}

function sumAnswers(answers: readonly number[]): number {
  return answers.reduce((total, value) => total + value, 0);
}

// Number() only to satisfy noUncheckedIndexedAccess — normalizeAnswers
// guarantees the index exists before this is ever reached (a hypothetical
// missing answer becomes NaN and safely reads as "not flagged").
function resolveSelfHarmFlag(
  answers: readonly number[],
  spec: ScreeningInstrumentSpec,
): boolean {
  return Number(answers[spec.selfHarmItemIndex]) > 0;
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Minimal LocalDateISO shape + calendar-validity check, self-contained here
// because src/models must not depend on src/services (architecture layering).
// Mirrors sanitizePostpartumRecord's isValidLocalDateISO exactly (regex shape +
// Y/M/D roundtrip through the Date constructor, rejecting e.g. 2026-02-30).
function isValidLocalDateISO(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, month, day);

  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month &&
    parsed.getDate() === day
  );
}
