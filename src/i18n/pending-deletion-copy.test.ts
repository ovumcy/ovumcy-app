import type { InterfaceLanguage } from "../models/profile";
import {
  selectPendingResetCopy,
  selectWaitingCopy,
  waitingKind,
  waitingWarning,
  withPendingResetTime,
} from "./pending-reset-copy";

const LANGUAGES: InterfaceLanguage[] = [
  "en",
  "de",
  "fr",
  "ru",
  "es",
  "it",
  "da",
  "ms",
];
const NOW = new Date("2027-01-02T12:00:00Z");
const LATER = { effectiveAt: "2027-01-05T10:00:00Z" };
const SOONER = { effectiveAt: "2027-01-04T10:00:00Z" };
const PAST = { effectiveAt: "2027-01-01T10:00:00Z" };
const UNREADABLE = { effectiveAt: null };

const en = selectPendingResetCopy("en");
const dateOf = (at: string | null, language: InterfaceLanguage = "en") =>
  withPendingResetTime("{time}", selectPendingResetCopy(language), at, language);

describe("waiting deletion copy", () => {
  it.each([
    [null, null, null],
    [LATER, null, "reset"],
    [null, LATER, "deletion"],
    [SOONER, LATER, "both"],
  ] as const)("names what waits: %o and %o", (reset, deletion, kind) => {
    expect(waitingKind(reset, deletion)).toBe(kind);
  });

  it("falls back to English for a language it does not know", () => {
    expect(selectWaitingCopy(en, "xx" as InterfaceLanguage, "both")).toEqual(
      selectWaitingCopy(en, "en", "both"),
    );
  });

  it("says nothing when nothing waits", () => {
    expect(waitingWarning(en, null, null, "en", NOW)).toBe("");
  });

  it.each(LANGUAGES)("dates each text that waits (%s)", (language) => {
    const copy = selectPendingResetCopy(language);
    const only = waitingWarning(copy, null, LATER, language, NOW);
    const both = waitingWarning(copy, SOONER, LATER, language, NOW);
    expect(only).toContain(dateOf(LATER.effectiveAt, language));
    expect(both).toContain(dateOf(LATER.effectiveAt, language));
    expect(both).toContain(dateOf(SOONER.effectiveAt, language));
    expect(only + both).not.toMatch(/\{/);
  });

  it.each(LANGUAGES.filter((language) => language !== "en"))(
    "translates every deletion text (%s)",
    (language) => {
      for (const kind of ["deletion", "both"] as const) {
        const english = selectWaitingCopy(en, "en", kind);
        const copy = selectWaitingCopy(selectPendingResetCopy(language), language, kind);
        for (const key of Object.keys(english) as (keyof typeof english)[]) {
          expect(copy[key]).not.toBe(english[key]);
        }
      }
    },
  );

  it("tells a deletion's date, who asked, the way out and that the phone keeps its data", () => {
    const text = waitingWarning(en, null, LATER, "en", NOW);
    expect(text).toContain("asked on the website to delete the account");
    expect(text).toContain(`will be deleted on: ${dateOf(LATER.effectiveAt)}`);
    expect(text).toContain("make a new recovery code");
    expect(text).toContain("The data on this phone stays.");
  });

  it.each([
    ["the reset first", SOONER, LATER],
    ["the deletion first", LATER, SOONER],
    ["a tie", LATER, LATER],
    ["an unreadable date", UNREADABLE, LATER],
  ])("never promises the deletion when both wait: %s", (_name, reset, deletion) => {
    const text = waitingWarning(en, reset, deletion, "en", NOW);
    expect(text).not.toContain("will be deleted");
    expect(text).toContain("Whichever comes first happens, and the other then does not.");
    expect(text).toContain("one cancel ends both");
  });

  it("says an unreadable date is unknown, never that nothing waits", () => {
    expect(waitingWarning(en, null, UNREADABLE, "en", NOW)).toContain(en.whenUnknown);
  });

  it("says a deletion past its date may happen at any moment", () => {
    expect(waitingWarning(en, null, PAST, "en", NOW)).toContain(
      "may be deleted at any moment",
    );
    expect(waitingWarning(en, PAST, LATER, "en", NOW)).toContain("at any moment");
  });
});
