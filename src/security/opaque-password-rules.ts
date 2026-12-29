import { utf8ToBytes } from "@noble/hashes/utils.js";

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

/** The bytes that go into OPAQUE: as typed after NFC, white space at the ends included. */
export function encodePassword(typed: string): Uint8Array {
  const bytes = utf8ToBytes(typed.normalize("NFC"));
  if (bytes.length <= MAX_BYTES) return bytes;
  bytes.fill(0);
  throw new OpaqueError("password-too-long");
}

const codePoints = (text: string): number => [...text].length;

/** Checks a password that is being set, never one that is typed to sign in. */
export function findNewPasswordProblem(
  typed: string,
  rules: Readonly<{
    /** The sign-in name after the server's normalisation. */
    normalizedName: string;
    /** The servers' list, in lower case. */
    commonPasswords: ReadonlySet<string>;
    /** For a change. After a reset nobody can compare. */
    currentPassword?: string;
  }>,
): NewPasswordProblem | null {
  const password = typed.normalize("NFC");
  // With the u flag only a surrogate without its partner matches.
  if (/[\uD800-\uDFFF]/u.test(password)) return "unpaired-surrogate";
  const trimmed = password.trim();
  if (codePoints(trimmed) < MIN_CODE_POINTS) return "too-short";
  if (utf8ToBytes(password).length > MAX_BYTES) return "too-long";
  if (rules.commonPasswords.has(trimmed.toLowerCase())) return "too-common";

  const lowered = password.toLowerCase();
  const compact = lowered.replace(/[\s_-]/g, "");
  const contains = (word: string) => lowered.includes(word) || compact.includes(word);
  if (contains(PRODUCT_NAME)) return "contains-product-name";
  const name = rules.normalizedName.normalize("NFC");
  if (codePoints(name) >= MIN_NAME_CODE_POINTS && contains(name)) return "contains-sign-in-name";
  if (password === rules.currentPassword?.normalize("NFC")) return "same-as-current";
  return null;
}
