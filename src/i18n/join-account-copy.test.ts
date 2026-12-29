import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { getJoinAccountCopy } from "./join-account-copy";

/** Every text with a place for something, and what stands there. */
const PLACES: Record<string, "%s" | "%d"> = {
  device: "%d",
  deviceName: "%s",
  codesHint: "%s",
  codeKeeps: "%d",
  codeRepeated: "%d",
};

function textsOf(value: object, path = ""): [string, string][] {
  return Object.entries(value).flatMap(([key, text]: [string, unknown]) =>
    typeof text === "string"
      ? [[`${path}${key}`, text] as [string, string]]
      : textsOf(text as object, `${path}${key}.`),
  );
}

describe.each(SUPPORTED_INTERFACE_LANGUAGES)("the texts of a join in %s", (language) => {
  const copy = getJoinAccountCopy(language);
  const texts = textsOf(copy);

  it("have a place for a name or a number where the screen puts one, and nowhere else", () => {
    for (const [key, text] of texts) {
      expect([key, text.match(/%[sd]/g) ?? []]).toEqual([key, PLACES[key] ? [PLACES[key]] : []]);
    }
  });

  it("are all there, and none stands for two things", () => {
    expect(texts.filter(([, text]) => text.trim() === "")).toEqual([]);
    const { diary, problems, leavesOut, leavesOldPlace, joined, ownCode } = copy;
    const meanings = [
      ...Object.values(diary),
      ...Object.values(problems),
      leavesOut,
      leavesOldPlace,
      copy.waitingLeavesOut,
      copy.waitingLeavesOutNobody,
      joined.stillListed,
      joined.otherBackup,
      ownCode.notListed,
      ownCode.changeWaiting,
      ownCode.earlierList,
      ownCode.failed,
    ];
    expect(new Set(meanings).size).toBe(meanings.length);
    expect(copy.deviceStays).not.toBe(copy.deviceLeftOut);
  });
});

// The words of a loss, in the first sentence of each text that announces one.
it.each([
  ["en", /will be lost/, /not a password/],
  ["ru", /пропадёт/, /не пароль/],
  ["es", /se perderá/, /no es una contraseña/],
  ["de", /geht verloren/, /kein Passwort/],
  ["fr", /sera perdu/, /pas un mot de passe/],
  ["it", /andrà perso/, /non è una password/],
  ["da", /går tabt/, /ikke en adgangskode/],
  ["ms", /akan hilang/, /bukan kata laluan/],
] as const)("the loss of the diary comes first in %s, and a code is no password", (language, loss, noPassword) => {
  const { diary, confirm, codesHint, ownCode } = getJoinAccountCopy(language);
  for (const text of [diary.replaced, confirm.replaced]) {
    expect(text.split(/[.,]/)[0]).toMatch(loss);
  }
  expect(diary.kept).not.toMatch(loss);
  expect(diary.uploaded).not.toMatch(loss);
  expect(codesHint).toMatch(noPassword);
  expect(ownCode.noPassword).toMatch(noPassword);
});
