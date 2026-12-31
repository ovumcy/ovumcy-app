import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { getRestartCopy } from "./restart-copy";
import { getSettingsCopy } from "./settings-copy";
import { getSyncStateRunCopy } from "./sync-state-run-copy";

function textsOf(value: object, path = ""): [string, string][] {
  return Object.entries(value).flatMap(([key, text]: [string, unknown]) =>
    typeof text === "string"
      ? [[`${path}${key}`, text] as [string, string]]
      : textsOf(text as object, `${path}${key}.`),
  );
}

const PLACES: Record<string, string> = {
  "question.listAfter": "%d",
  "question.savedOn": "%s",
  "question.wordLabel": "%s",
  "question.wordWrong": "%s",
  "failure.notNeeded": "%s",
  "failure.nothingThere": "%s",
  "waiting.howToEnd": "%s",
};

describe.each(SUPPORTED_INTERFACE_LANGUAGES)("the texts of a start-over in %s", (language) => {
  const copy = getRestartCopy(language);
  const texts = textsOf(copy);

  it("are all there, each with its places", () => {
    for (const [key, text] of texts) {
      expect(text.trim()).not.toBe("");
      expect([key, text.match(/%[sd]/g) ?? []]).toEqual([key, PLACES[key] ? [PLACES[key]] : []]);
    }
  });

  it("tell every state, warning and end from the others", () => {
    const { question, result, failure, news, credentials, firstBackup, offer, giveUp } = copy;
    const said = [question, result, failure, news, credentials, firstBackup, offer, giveUp]
      .flatMap((part) => textsOf(part))
      // The two ways to say "bring it back" are the title and its button.
      .filter(([key]) => !/^(titles|accept|title|label|earlierVersionLabel)/.test(key))
      .map(([, text]) => text);
    expect(new Set(said).size).toBe(said.length);
    expect(new Set(Object.values(question.titles)).size).toBe(3);
    expect(new Set(Object.values(question.accept)).size).toBe(4);
  });

  it("ask for one word in capitals that every keyboard of the language has", () => {
    const { word } = copy.question;
    expect(word).toMatch(language === "ru" ? /^[А-Я]{5,}$/ : /^[A-Z]{5,}$/);
    expect(word).toBe(word.toUpperCase());
  });

  it("quote the labels that are on the screens", () => {
    const { errors } = getSyncStateRunCopy(language);
    expect(errors.start_over_waiting).toContain(copy.waiting.finishLabel);
    const { cancelAction } = getSettingsCopy(language).common;
    for (const [, text] of texts.filter(([, one]) => one.includes("«Отмена»"))) {
      expect(text).toContain(cancelAction);
    }
  });

  it("name twelve words, as many as a phrase has", () => {
    expect(copy.credentials.phraseWrong).toContain("12");
    expect(copy.firstBackup.phraseWrong).toContain("12");
  });
});

// Whoever answers has read that the backup goes for good.
it.each([
  ["en", /for good/],
  ["ru", /навсегда/],
  ["es", /para siempre/],
  ["de", /endgültig/],
  ["fr", /définitivement/],
  ["it", /per sempre/],
  ["da", /for altid/],
  ["ms", /selama-lamanya/],
] as const)("says that a replaced backup is gone for good, in %s", (language, forGood) => {
  const { question } = getRestartCopy(language);
  for (const text of [question.erased, question.earlierVersion, question.confirmReplace]) {
    expect(text).toMatch(forGood);
  }
});

it("uses no word of the protocol in English", () => {
  const { errors } = getSyncStateRunCopy("en");
  const texts = [
    ...textsOf(getRestartCopy("en")).map(([, text]) => text),
    errors.start_over_waiting,
    errors.signed_out_before_join,
    errors.backup_from_earlier_version,
  ];
  for (const text of texts) {
    expect(text).not.toMatch(
      /\b(epoch|registry|entry|entries|chain|package|protocol|signature|session|envelope|head|fingerprint|blob)s?\b/i,
    );
  }
});
