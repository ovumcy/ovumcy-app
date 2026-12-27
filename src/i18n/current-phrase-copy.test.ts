import { getCurrentPhraseCopy, getRestorePhraseCopy } from "./current-phrase-copy";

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
