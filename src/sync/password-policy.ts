// Single source of truth for the sync/managed account password minimum length.
//
// Both backends reject a password shorter than this at hash time (see
// SECURITY.md, "Network and Sync"): the community server and the managed cloud
// each trim the password and require at least SYNC_MIN_PASSWORD_LENGTH
// characters, folding the weak-password case into `invalid_registration_input`
// on register and surfacing `weak_new_password` on change/reset. Mirroring the
// rule here lets the client catch a short password before submit and show a
// specific "at least N characters" message instead of a generic server error.
//
// The count is over Unicode code points of the trimmed value, matching the
// rune count both servers apply; the server stays the final arbiter.
export const SYNC_MIN_PASSWORD_LENGTH = 12;

export function isPasswordTooShort(password: string): boolean {
  return [...password.trim()].length < SYNC_MIN_PASSWORD_LENGTH;
}

// Released community servers stop at bcrypt's input ceiling, counted in UTF-8
// bytes of the untrimmed value. Newer ones take more, but a server does not
// say which limit it applies, so self-hosted keeps the lower one.
export const SYNC_MAX_PASSWORD_BYTES = 72;

// Ovumcy Cloud counts characters (code points) of the untrimmed value.
export const MANAGED_MAX_PASSWORD_LENGTH = 256;

export type PasswordTooLongErrorCode =
  | "password_too_long"
  | "managed_password_too_long";

/**
 * Names the limit a new password breaks, or null when it fits. Both servers
 * answer an over-long password only as a weak one, so the client says it. A
 * sign-in is never checked: an existing password is the server's call.
 */
export function passwordTooLongError(
  password: string,
  mode: "managed" | "self_hosted",
): PasswordTooLongErrorCode | null {
  if (mode === "managed") {
    return [...password].length > MANAGED_MAX_PASSWORD_LENGTH
      ? "managed_password_too_long"
      : null;
  }
  return utf8ByteLength(password) > SYNC_MAX_PASSWORD_BYTES
    ? "password_too_long"
    : null;
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}
