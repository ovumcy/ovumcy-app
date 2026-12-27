import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { getCurrentPhraseCopy, getRestorePhraseCopy } from "./current-phrase-copy";
import { getSettingsCopy } from "./settings-copy";

// An upload would replace the very backup the phrase was entered for.
it.each([
  ["en", /restore/i, /upload|send/i],
  ["ru", /восстанов/i, /отправ|загруз/i],
  ["es", /restaur/i, /sub(ir|e|as)\b|env[ií]/i],
  ["de", /wiederherstell|stellen .* wieder her/i, /hochlad|laden/i],
  ["fr", /restaur/i, /envoy/i],
  ["it", /ripristin/i, /caric/i],
  ["da", /gendan/i, /upload|send/i],
  ["ms", /pulih/i, /muat naik|hantar/i],
] as const)("below a refused restore the next step is a restore, in %s", (language, restore, upload) => {
  const copy = getRestorePhraseCopy(language);
  for (const text of [copy.acceptedStatus, copy.errors.superseded]) {
    expect(text).toMatch(restore);
    expect(text).not.toMatch(upload);
  }
  const { acceptedStatus, replaceKeyPrompt, errors } = getCurrentPhraseCopy(language);
  expect(acceptedStatus).toMatch(upload);
  expect(copy.replaceKeyPrompt).not.toBe(replaceKeyPrompt);
  expect(copy.errors.failed).toBe(errors.failed);
});

it.each(SUPPORTED_INTERFACE_LANGUAGES)(
  "a key that does not open the backup, a damaged one and a failed connection read differently, in %s",
  (language) => {
    const settings = getSettingsCopy(language);
    for (const { errors } of [getCurrentPhraseCopy(language), getRestorePhraseCopy(language)]) {
      const texts = [
        errors.wrongPhrase,
        errors.superseded,
        errors.failed,
        errors.backupNotOpened,
        errors.backupUnreadable,
        errors.backupChanged,
        settings.account.errors.networkFailed,
      ];
      expect(new Set(texts).size).toBe(texts.length);
      // The way on names the controls as the screens do.
      expect(errors.useAnyway).toContain("JSON");
      expect(errors.useAnyway).toContain(settings.account.recoverAccessLabel);
      expect(errors.useAnyway).toContain(settings.danger.clearTitle);
    }
  },
);
