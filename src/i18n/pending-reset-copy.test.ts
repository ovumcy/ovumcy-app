import type { InterfaceLanguage } from "../models/profile";
import {
  pendingResetWarning,
  selectPendingResetCopy,
  withPendingResetTime,
  type PendingResetCopy,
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
const TIMED: (keyof PendingResetCopy)[] = [
  "heldMessage",
  "warningMessage",
  "overdueWarningMessage",
];

describe("pending-reset copy", () => {
  it.each(LANGUAGES)("carries {time} exactly in the timed texts (%s)", (language) => {
    const copy = selectPendingResetCopy(language);
    for (const [key, text] of Object.entries(copy)) {
      expect(text.trim().length).toBeGreaterThan(0);
      expect(text.split("{time}").length - 1).toBe(
        TIMED.includes(key as keyof PendingResetCopy) ? 1 : 0,
      );
    }
  });

  it.each(LANGUAGES.filter((language) => language !== "en"))(
    "translates every text (%s)",
    (language) => {
      const en = selectPendingResetCopy("en");
      const copy = selectPendingResetCopy(language);
      for (const key of Object.keys(en) as (keyof PendingResetCopy)[]) {
        expect(copy[key]).not.toBe(en[key]);
      }
    },
  );

  it("falls back to English for a language it does not know", () => {
    expect(selectPendingResetCopy("xx" as InterfaceLanguage)).toBe(
      selectPendingResetCopy("en"),
    );
  });

  it.each(LANGUAGES)("names the year of the reset, or says it is unknown (%s)", (language) => {
    const copy = selectPendingResetCopy(language);
    expect(
      withPendingResetTime(
        copy.heldMessage,
        copy,
        "2031-05-10T12:00:00.000Z",
        language,
      ),
    ).toContain("2031");
    expect(
      withPendingResetTime(copy.heldMessage, copy, null, language),
    ).toContain(copy.whenUnknown);
  });

  it.each([
    ["before its time", "2031-05-10T12:00:00.001Z", "warningMessage"],
    ["at its time", "2031-05-10T12:00:00.000Z", "overdueWarningMessage"],
    ["after its time", "2031-05-01T12:00:00.000Z", "overdueWarningMessage"],
    ["with an unknown time", null, "warningMessage"],
  ] as const)("warns about a waiting reset %s", (_case, effectiveAt, key) => {
    const copy = selectPendingResetCopy("en");
    expect(
      pendingResetWarning(copy, effectiveAt, "en", new Date("2031-05-10T12:00:00.000Z")),
    ).toBe(withPendingResetTime(copy[key], copy, effectiveAt, "en"));
  });
});
