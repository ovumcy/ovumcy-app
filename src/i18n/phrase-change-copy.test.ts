import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { getPhraseChangeCopy } from "./phrase-change-copy";
import { getSignedDevicesCopy } from "./signed-devices-copy";
import { getSyncStateRunCopy } from "./sync-state-run-copy";

function textsOf(value: object, path = ""): [string, string][] {
  return Object.entries(value).flatMap(([key, text]: [string, unknown]) =>
    typeof text === "string"
      ? [[`${path}${key}`, text] as [string, string]]
      : textsOf(text as object, `${path}${key}.`),
  );
}

describe.each(SUPPORTED_INTERFACE_LANGUAGES)("the texts of a phrase change in %s", (language) => {
  const copy = getPhraseChangeCopy(language);
  const texts = textsOf(copy);

  it("are all there, with one place for the label of the button", () => {
    for (const [key, text] of texts) {
      expect(text.trim()).not.toBe("");
      const places = key === "waiting.howToEnd" ? ["%s"] : [];
      expect([key, text.match(/%[sd]/g) ?? []]).toEqual([key, places]);
    }
  });

  it("tell every outcome from the others", () => {
    const outcomes = [
      ...Object.values(copy.result),
      ...Object.values(copy.failure),
      ...Object.values(copy.credentials),
      ...Object.values(copy.first),
      copy.shown.notInUseYet,
      copy.shown.firstNotInUseYet,
      copy.shown.leavePrompt,
      copy.shown.firstLeavePrompt,
      copy.start.prompt,
      copy.waiting.prompt,
      copy.giveUp.prompt,
      copy.signedOutPrompt,
    ];
    expect(new Set(outcomes).size).toBe(outcomes.length);
  });

  it("quote the labels that are on the screens", () => {
    const { openLabel } = getSignedDevicesCopy(language);
    expect(copy.result.details).toContain(openLabel);
    const { errors } = getSyncStateRunCopy(language);
    expect(errors.phrase_change_waiting).toContain(openLabel);
    expect(errors.phrase_set_by_device_list).toContain(openLabel);
  });

  it("name twelve words, as many as a phrase has", () => {
    expect(copy.shown.write).toContain("12");
    expect(copy.credentials.phraseWrong).toContain("12");
  });
});

// A phrase that can still come into use is the only one that opens the backup then.
it.each([
  ["en", /\b(throw|delete|destroy|discard|tear)\b/i, /keep that unused phrase/],
  ["ru", /выбро|выкин|удалите (?!устройство)|уничтож|сотрите/i, /храните/i],
  ["es", /\b(tir[ae]|borr[ae]|elimin[ae]|destruy[ae])\b/i, /guard|conserv/i],
  ["de", /wegwerfen|vernicht|löschen|werfen Sie/i, /bewahren|behalten|aufbewahr/i],
  ["fr", /\b(jetez|détruisez|supprimez)\b/i, /conserv|gard/i],
  ["it", /\b(butt[ai]|elimin[ai]|cancell[ai]|distrugg[ai])\b/i, /conserv|tien/i],
  ["da", /\b(smid|slet|kassér|destruér)\b/i, /behold|gem/i],
  // "Buang peranti" removes a device.
  ["ms", /\b(buang(?! peranti)|padam|musnahkan)\b/i, /simpan/i],
] as const)("tells nobody to throw a phrase away, in %s", (language, thrownAway, kept) => {
  const { result, first, credentials } = getPhraseChangeCopy(language);
  const { errors } = getSyncStateRunCopy(language);
  const texts = [
    ...Object.values(result),
    ...Object.values(first),
    ...Object.values(credentials),
    errors.phrase_change_waiting,
    errors.phrase_changed_elsewhere,
  ];
  for (const text of texts) {
    expect(text).not.toMatch(thrownAway);
  }
  expect(result.keepUnused).toMatch(kept);
  expect(result.undecided).toMatch(language === "en" ? /Keep both/ : kept);
});

it("uses no word of the protocol in English", () => {
  const { errors } = getSyncStateRunCopy("en");
  const texts = [
    ...textsOf(getPhraseChangeCopy("en")).map(([, text]) => text),
    errors.phrase_change_waiting,
    errors.phrase_changed_elsewhere,
    errors.phrase_set_by_device_list,
    errors.first_backup_needed,
  ];
  for (const text of texts) {
    expect(text).not.toMatch(
      /\b(epoch|registry|entry|entries|package|protocol|signature|session|envelope|head|fingerprint)\b/i,
    );
  }
});
