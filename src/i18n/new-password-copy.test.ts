import { selectAccountSecurityCopy } from "./account-security-copy";
import { getNewPasswordCopy } from "./new-password-copy";
import { getPartnerCopy } from "./partner-copy";
import { getSettingsCopy } from "./settings-copy";

const LANGUAGES = ["en", "ru", "de", "es", "fr", "it", "da", "ms"] as const;
const CODES = [
  "new_password_must_differ",
  "password_has_product_name",
  "password_has_sign_in_name",
  "password_too_common",
  "password_too_long",
  "password_too_short",
  "password_unreadable_text",
] as const;

type Code = (typeof CODES)[number];

// Words that only the sentence for that reason may hold.
const IN_EVERY_LANGUAGE = {
  password_has_product_name: "Ovumcy",
  password_has_sign_in_name: "ID",
  password_too_short: "12",
};
const WORDS: Record<
  (typeof LANGUAGES)[number],
  Record<Exclude<Code, keyof typeof IN_EVERY_LANGUAGE>, string>
> = {
  en: {
    new_password_must_differ: "current",
    password_too_common: "common",
    password_too_long: "too long",
    password_unreadable_text: "stored",
  },
  ru: {
    new_password_must_differ: "текущего",
    password_too_common: "распространён",
    password_too_long: "длинный",
    password_unreadable_text: "сохранить",
  },
  de: {
    new_password_must_differ: "aktuellen",
    password_too_common: "verbreitet",
    password_too_long: "zu lang",
    password_unreadable_text: "gespeichert",
  },
  es: {
    new_password_must_differ: "actual",
    password_too_common: "común",
    password_too_long: "demasiado larga",
    password_unreadable_text: "guardar",
  },
  fr: {
    new_password_must_differ: "actuel",
    password_too_common: "courant",
    password_too_long: "trop long",
    password_unreadable_text: "enregistré",
  },
  it: {
    new_password_must_differ: "corrente",
    password_too_common: "comune",
    password_too_long: "troppo lunga",
    password_unreadable_text: "salvato",
  },
  da: {
    new_password_must_differ: "nuværende",
    password_too_common: "almindelig",
    password_too_long: "for lang",
    password_unreadable_text: "gemmes",
  },
  ms: {
    new_password_must_differ: "semasa",
    password_too_common: "biasa",
    password_too_long: "terlalu panjang",
    password_unreadable_text: "disimpan",
  },
};

describe("why a new password was refused", () => {
  it.each(LANGUAGES)("gives each reason its own sentence in %s", (language) => {
    const copy = getNewPasswordCopy(language);
    const words: Record<Code, string> = { ...IN_EVERY_LANGUAGE, ...WORDS[language] };

    for (const code of CODES) {
      const holders = CODES.filter((other) => copy[other].includes(words[code]));
      expect({ code, holders }).toEqual({ code, holders: [code] });
    }
  });

  it.each(LANGUAGES)("has its own seven sentences in %s", (language) => {
    const copy = getNewPasswordCopy(language);

    expect(Object.keys(copy).sort()).toEqual(CODES);
    expect(new Set(CODES.map((code) => copy[code].trim())).size).toBe(7);
    for (const code of CODES) {
      expect(copy[code].trim()).not.toBe("");
      if (language !== "en") {
        expect(copy[code]).not.toBe(getNewPasswordCopy("en")[code]);
      }
    }
  });

  // Some locales spread English under their own keys, so a missing one would
  // pass the type check and read as English.
  it.each(LANGUAGES)("reaches all three catalogs in %s", (language) => {
    const copy = getNewPasswordCopy(language);

    expect(getSettingsCopy(language).account.errors.newPassword).toBe(copy);
    expect(selectAccountSecurityCopy(language).errors.newPassword).toBe(copy);
    expect(getPartnerCopy(language).guestUpgrade.errors.newPassword).toBe(copy);
  });
});
