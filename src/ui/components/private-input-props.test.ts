import fs from "fs";
import path from "path";

import {
  healthTextInputProps,
  oneTimeCodeInputProps,
  recoveryPhraseInputProps,
} from "./private-input-props";

const SRC_ROOT = path.resolve(__dirname, "../..");
const PRESET_SPREAD =
  /\{\.\.\.(healthTextInputProps|recoveryPhraseInputProps|oneTimeCodeInputProps)\}/;
// Digit-only fields: a numeric keypad offers no word suggestions to learn.
// Phone and punctuation keyboards are not exempt: they keep the preset.
const NUMERIC_KEYBOARD = /keyboardType="(number-pad|decimal-pad|numeric)"/;
const NUMERIC_INPUT_MODE = /inputMode="(numeric|decimal)"/;
const ANY_KEYBOARD_TYPE = /keyboardType=/;
// The single wrapper allowed to forward `{...props}`; its call sites are
// checked individually.
const PROPS_FORWARDER = path.join("ui", "components", "AppTextInput.tsx");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name)
      ? [full]
      : [];
  });
}

type TextInputElement = { file: string; attributes: string };

function textInputElements(): TextInputElement[] {
  return sourceFiles(SRC_ROOT).flatMap((file) => {
    const source = fs.readFileSync(file, "utf8");
    return [
      ...source.matchAll(/<(?:AppTextInput|TextInput)\b([\s\S]*?)\/>/g),
    ].map((match) => ({
      attributes: match[1] ?? "",
      file: path.relative(SRC_ROOT, file),
    }));
  });
}

// What a free-text field must do to stay out of keyboard learning: spread a
// private preset, or at least switch autocorrect (Android: suggestions) off.
function violatesKeyboardLearning({
  attributes,
  file,
}: TextInputElement): boolean {
  // Passwords keep platform password-manager autofill. The one wrapper that
  // forwards `{...props}` is checked at each of its call sites instead.
  if (/\bsecureTextEntry\b/.test(attributes)) {
    return false;
  }
  if (/\{\.\.\.props\}/.test(attributes) && file === PROPS_FORWARDER) {
    return false;
  }
  const digitOnly = ANY_KEYBOARD_TYPE.test(attributes)
    ? NUMERIC_KEYBOARD.test(attributes)
    : NUMERIC_INPUT_MODE.test(attributes);
  if (digitOnly) {
    return false;
  }
  return (
    !PRESET_SPREAD.test(attributes) && !/autoCorrect=\{false\}/.test(attributes)
  );
}

describe("private text-input presets (SF-0017)", () => {
  it("turns off suggestions, spellcheck and autofill for health text", () => {
    expect(healthTextInputProps).toEqual({
      autoComplete: "off",
      autoCorrect: false,
      importantForAutofill: "noExcludeDescendants",
      spellCheck: false,
      textContentType: "none",
    });
  });

  it("keeps the locale keyboard for health text, never a password variant", () => {
    // A password keyboard variant drops non-Latin layouts, so notes in a
    // Cyrillic locale could not be typed.
    expect("keyboardType" in healthTextInputProps).toBe(false);
    expect("secureTextEntry" in healthTextInputProps).toBe(false);
  });

  it("adds no capitalization for recovery phrases and codes", () => {
    expect(recoveryPhraseInputProps).toEqual({
      ...healthTextInputProps,
      autoCapitalize: "none",
    });
  });

  it("marks TOTP fields as one-time codes on a number pad", () => {
    expect(oneTimeCodeInputProps).toMatchObject({
      autoComplete: "one-time-code",
      autoCorrect: false,
      keyboardType: "number-pad",
      spellCheck: false,
      textContentType: "oneTimeCode",
    });
  });

  it("finds the text inputs it checks", () => {
    const elements = textInputElements();
    expect(elements.length).toBeGreaterThan(20);
    expect(
      elements.filter(({ attributes }) => PRESET_SPREAD.test(attributes))
        .length,
    ).toBeGreaterThan(5);
  });

  it("lets no free-text input feed keyboard learning", () => {
    const offenders = textInputElements()
      .filter(violatesKeyboardLearning)
      .map(
        ({ attributes, file }) =>
          `${file}: ${attributes.trim().split("\n")[0]}`,
      );

    expect(offenders).toEqual([]);
  });

  it("flags a free-text input that only sets a label", () => {
    expect(
      violatesKeyboardLearning({
        attributes:
          ' accessibilityLabel="Notes" multiline onChangeText={setNotes} ',
        file: "probe.tsx",
      }),
    ).toBe(true);
    expect(
      violatesKeyboardLearning({
        attributes:
          ' accessibilityLabel="Notes" {...healthTextInputProps} multiline ',
        file: "probe.tsx",
      }),
    ).toBe(false);
  });
});
