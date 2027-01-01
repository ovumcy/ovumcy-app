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

describe("why a new password was refused", () => {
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
