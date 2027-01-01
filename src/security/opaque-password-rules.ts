import { utf8ToBytes } from "@noble/hashes/utils.js";

import commonPasswords from "./common-passwords.json";
import { OpaqueError } from "./opaque-error";

// The password rules of section 2.6.1 of
// docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md. With OPAQUE the
// server never sees the password, so the app is the only place that can check it.

const MIN_CODE_POINTS = 12;
const MAX_BYTES = 1024;
const MIN_NAME_CODE_POINTS = 4;
const PRODUCT_NAME = "ovumcy";

export type NewPasswordProblem =
  | "too-short"
  | "too-long"
  | "unpaired-surrogate"
  | "too-common"
  | "contains-product-name"
  | "contains-sign-in-name"
  | "same-as-current";

declare const accepted: unique symbol;
/** A new password that passed the rules below. In the app only `checkNewPassword` gives one. */
export type AcceptedPassword = string & { readonly [accepted]: true };

export type NewPasswordCheck =
  | { ok: true; password: AcceptedPassword }
  | { ok: false; problem: NewPasswordProblem };

/** The bytes that go into OPAQUE: as typed after NFC, white space at the ends included. */
export function encodePassword(typed: string): Uint8Array {
  const bytes = utf8ToBytes(typed.normalize("NFC"));
  if (bytes.length <= MAX_BYTES) return bytes;
  bytes.fill(0);
  throw new OpaqueError("password-too-long");
}

const codePoints = (text: string): number => [...text].length;

/**
 * In lower case as the servers write it, with one form of the Greek sigma: a name can
 * end inside the password. `toLowerCase` makes two code points of İ, and the white
 * space of JavaScript has no U+0085.
 */
const fold = (text: string): string =>
  text
    .normalize("NFC")
    .replaceAll("İ", "i")
    .replaceAll("\u0085", " ")
    .toLowerCase()
    .replaceAll("ς", "σ");

type NewPasswordContext = Readonly<{
  signInName: string;
  /** For a change. After a reset nobody can compare. */
  currentPassword?: string;
}>;

function findProblem(typed: string, rules: NewPasswordContext): NewPasswordProblem | null {
  const password = typed.normalize("NFC");
  // With the u flag only a surrogate without its partner matches.
  if (/[\uD800-\uDFFF]/u.test(password)) return "unpaired-surrogate";
  const lowered = fold(password);
  const trimmed = lowered.trim();
  if (codePoints(trimmed) < MIN_CODE_POINTS) return "too-short";
  const bytes = utf8ToBytes(password);
  bytes.fill(0);
  if (bytes.length > MAX_BYTES) return "too-long";
  if (commonPasswords.includes(trimmed)) return "too-common";

  const compact = lowered.replace(/[\s_-]/g, "");
  const contains = (word: string) => lowered.includes(word) || compact.includes(word);
  if (contains(PRODUCT_NAME)) return "contains-product-name";
  const name = fold(rules.signInName).trim();
  if (codePoints(name) >= MIN_NAME_CODE_POINTS && contains(name)) return "contains-sign-in-name";
  if (password === rules.currentPassword?.normalize("NFC")) return "same-as-current";
  return null;
}

/** Checks a password that is being set, never one that is typed to sign in. */
export function checkNewPassword(typed: string, rules: NewPasswordContext): NewPasswordCheck {
  const problem = findProblem(typed, rules);
  return problem === null
    ? { ok: true, password: typed as AcceptedPassword }
    : { ok: false, problem };
}
