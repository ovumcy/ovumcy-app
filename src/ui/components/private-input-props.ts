import type { TextInputProps } from "react-native";

// SF-0017: keyboard learning and autofill must not see health notes or
// recovery secrets. Spread these on the input; account passwords are not
// covered here, they keep platform password-manager autofill.

// Free text about the user's health (day-log notes, custom symptom names,
// reminder labels, crisis contact). No autocorrect (on Android that also sets
// the no-suggestions input flag), no spellcheck, no autofill service and no
// content-type hint. The keyboard type stays the default one: a password
// variant would lock the keyboard to Latin letters in every locale.
export const healthTextInputProps = {
  autoComplete: "off",
  autoCorrect: false,
  importantForAutofill: "noExcludeDescendants",
  spellCheck: false,
  textContentType: "none",
} as const satisfies TextInputProps;

// Recovery phrase / recovery code entry: the same, without capitalization.
export const recoveryPhraseInputProps = {
  ...healthTextInputProps,
  autoCapitalize: "none",
} as const satisfies TextInputProps;

// Six-digit TOTP codes: one-time-code semantics, number pad (which does not
// learn), no spellcheck.
export const oneTimeCodeInputProps = {
  autoCapitalize: "none",
  autoComplete: "one-time-code",
  autoCorrect: false,
  keyboardType: "number-pad",
  spellCheck: false,
  textContentType: "oneTimeCode",
} as const satisfies TextInputProps;
