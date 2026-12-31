import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { GIVEN_UP_BACKUP_DAYS } from "../sync/device-registry-state";
import { getDeviceCopy } from "./device-copy";
import { getJoinAccountCopy } from "./join-account-copy";
import { getPartnerCopy } from "./partner-copy";
import { getPhraseChangeCopy } from "./phrase-change-copy";
import { getRestartCopy } from "./restart-copy";
import { getSettingsCopy } from "./settings-copy";
import { getSignedDevicesCopy } from "./signed-devices-copy";
import { getSyncStateRunCopy } from "./sync-state-run-copy";

/** The texts that say which device they mean by its number. */
const NUMBERED = [
  "list.addedBy",
  "list.phraseBy",
  "list.removeNumberedLabel",
  "question.phraseSetBy",
];

function textsOf(value: object, path = ""): [string, string][] {
  return Object.entries(value).flatMap(([key, text]: [string, unknown]) =>
    typeof text === "string"
      ? [[`${path}${key}`, text] as [string, string]]
      : textsOf(text as object, `${path}${key}.`),
  );
}

describe.each(SUPPORTED_INTERFACE_LANGUAGES)("the texts of the device list in %s", (language) => {
  const copy = getSignedDevicesCopy(language);
  const { errors } = getSyncStateRunCopy(language);
  const texts = textsOf(copy);

  it("have a place for a number where the screen puts one, and nowhere else", () => {
    for (const [key, text] of texts) {
      expect([key, text.match(/%[sd]/g) ?? []]).toEqual([key, NUMBERED.includes(key) ? ["%d"] : []]);
    }
  });

  it("are all there, and none stands for two things", () => {
    expect(texts.filter(([, text]) => text.trim() === "")).toEqual([]);
    const { list, question, copy: copyTexts, result, failure } = copy;
    const { sessionsEnded, sessionsNeedCredentials, sessionsUnknown } = result;
    const meanings = [
      ...Object.values(list),
      ...Object.values(question.problems),
      question.stays,
      question.goes,
      question.phraseOwnNow,
      question.phraseOwnLater,
      question.phraseNotOwn,
      question.phraseLater,
      question.phraseNoPlace,
      ...Object.values(copyTexts),
      sessionsEnded,
      sessionsNeedCredentials,
      sessionsUnknown,
      ...Object.values(failure),
      ...Object.values(copy.phraseKey),
    ];
    expect(new Set(meanings).size).toBe(meanings.length);
  });

  it("promise before a removal no more than its result: only the new key shuts a device out", () => {
    const { question, confirm, result } = copy;
    const join = getJoinAccountCopy(language);
    const newKey = {
      en: /new key/,
      ru: /нов\S+ ключ/,
      es: /clave nueva/,
      de: /neuen? Schlüssel/,
      fr: /nouvelle clé/,
      it: /nuova chiave/,
      da: /ny(e)? nøgle/,
      ms: /kunci baharu/,
    }[language];
    const promises = [question.effect, confirm.removes, result.openEverywhere];
    for (const text of [...promises, join.leavesOut, join.confirm.leavesOut]) {
      expect(text).toMatch(newKey);
    }
  });

  it("are quoted by the messages that lead to them", () => {
    for (const code of [
      "recovery_key_refused",
      "recovery_key_refused_named",
      "recovery_key_refused_numbered",
      "removal_waiting",
      "device_list_full",
      "join_list_full",
      "join_list_full_diary_taken",
    ] as const) {
      expect(errors[code]).toContain(copy.openLabel);
      const isFull = code.includes("list_full");
      expect(errors[code].includes(copy.list.addTitle)).toBe(isFull);
      // The way on where no listed device is left.
      const { syncNowLabel, prepareLabel } = getSettingsCopy(language).account;
      expect(errors[code].includes(syncNowLabel)).toBe(isFull);
      // The only one of them that a person who is not signed in can meet.
      expect(errors[code].includes(prepareLabel)).toBe(code === "device_list_full");
      const places = code.endsWith("ed_named") || code.endsWith("_numbered") ? ["%s"] : [];
      expect(errors[code].match(/%[sd]/g) ?? []).toEqual(places);
    }
    expect(copy.signInOnly).toContain(copy.openLabel);
    // In quotes: another language's word can stand in the sentence without them.
    expect(copy.result.sessionsLeftOpen).toMatch(
      new RegExp(`[“„«]\\s?${getDeviceCopy(language).title}\\s?[”“»]`, "u"),
    );
    expect(copy.phraseKey.notice).toContain(copy.openLabel);
    expect(copy.question.partners).toContain(getPartnerCopy(language).title);
    expect(copy.list.addBody).toContain(getSettingsCopy(language).account.title);
  });

  it("run no two sentences together", () => {
    const all = [copy, getSyncStateRunCopy, getJoinAccountCopy, getPhraseChangeCopy, getRestartCopy]
      .map((one) => (typeof one === "function" ? one(language) : one))
      .flatMap((one) => textsOf(one));
    expect(all.filter(([, text]) => /\p{Ll}[.?!]\p{Lu}|[.?!] {2}/u.test(text))).toEqual([]);
  });

  it("say for how long the old backup is kept", () => {
    expect(copy.copy.kept).toContain(String(GIVEN_UP_BACKUP_DAYS));
  });
});

// A removed device keeps its sign-in where the server does not end it.
it.each([
  ["en", /does not always sign it out/, /may still arrive/],
  ["ru", /не всегда выходит из аккаунта/, /ещё может дойти/],
  ["es", /no siempre cierra su sesión/, /todavía puede llegar/],
  ["de", /nicht immer vom Konto abgemeldet/, /kann sie noch ankommen/],
  ["fr", /ne le déconnecte pas toujours/, /peut encore arriver/],
  ["it", /non sempre lo disconnette/, /può ancora arrivare/],
  ["da", /ikke altid logget ud/, /kan den stadig nå frem/],
  ["ms", /tidak semestinya melog keluar/, /masih boleh sampai/],
] as const)("promise no sign-out and no end of a removal that is on its way, in %s", (language, signIn, arrival) => {
  const { question, failure } = getSignedDevicesCopy(language);
  expect(question.signIn).toMatch(signIn);
  expect(failure.notConfirmed).toMatch(arrival);
  expect(failure.changedMeanwhile).toMatch(arrival);
});

it.each([
  ["en", /that this device makes/],
  ["ru", /которую это устройство сделает/],
  ["es", /que haga este dispositivo/],
  ["de", /die dieses Gerät/],
  ["fr", /que cet appareil fera/],
  ["it", /che questo dispositivo farà/],
  ["da", /som denne enhed laver/],
  ["ms", /oleh peranti ini/],
] as const)("promise after a new phrase only what this device can keep, in %s", (language, own) => {
  expect(getPhraseChangeCopy(language).result.inUse).toMatch(own);
});

// A device that has not seen a removal or a new phrase cannot notice that the server hides it.
it.each([
  ["en", /a dishonest server could hide this change/, /could still open the backups it makes/],
  ["ru", /нечестный сервер может скрыть/, /по-прежнему смогут открыть/],
  ["es", /un servidor deshonesto podría ocultarle este cambio/, /todavía podrían abrir/],
  ["de", /unehrlicher Server .* diese Änderung verschweigen/, /weiterhin öffnen/],
  ["fr", /un serveur malhonnête pourrait cacher ce changement/, /pourraient encore ouvrir/],
  ["it", /un server disonesto potrebbe nascondere questa modifica/, /potrebbero ancora aprire/],
  ["da", /en uærlig server skjule denne ændring/, /stadig åbne/],
  ["ms", /pelayan yang tidak jujur boleh menyembunyikan perubahan ini/, /masih boleh membuka/],
] as const)("say why every device that stays has to be opened, in %s", (language, hidden, open) => {
  const { openEverywhere, sessionsNeedCredentials } = getSignedDevicesCopy(language).result;
  expect(openEverywhere).toMatch(hidden);
  expect(openEverywhere).toMatch(open);
  // On the same card: it must not promise that the removed device opens no new backup.
  expect(sessionsNeedCredentials).not.toMatch(/backup|копи|copia|Sicherung|sauvegarde|sandaran/i);
});

it("use no word of the protocol in English", () => {
  const { errors } = getSyncStateRunCopy("en");
  const { recovery_key_refused, recovery_key_refused_named, recovery_key_refused_numbered } = errors;
  const texts = [
    ...textsOf(getSignedDevicesCopy("en")).map(([, text]) => text),
    recovery_key_refused,
    recovery_key_refused_named,
    recovery_key_refused_numbered,
    errors.removal_waiting,
  ];
  for (const text of texts) {
    expect(text).not.toMatch(/\b(epoch|registry|package|protocol|signature|session|envelope)s?\b/i);
  }
});
