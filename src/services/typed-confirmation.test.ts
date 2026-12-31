import { getRestartCopy } from "../i18n/restart-copy";
import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import { isTypedWord } from "./typed-confirmation";

it.each(SUPPORTED_INTERFACE_LANGUAGES)("takes the word as a keyboard types it in %s", (language) => {
  const { word } = getRestartCopy(language).question;
  const lower = word.toLowerCase();
  // A keyboard capitalizes the first letter and leaves a space behind.
  for (const typed of [word, lower, ` ${word[0]}${lower.slice(1)} `]) {
    expect(isTypedWord(typed, word)).toBe(true);
  }
  for (const typed of ["", " ", word.slice(1), `${word} ${word}`, `${word}.`, "yes"]) {
    expect(isTypedWord(typed, word)).toBe(false);
  }
});
