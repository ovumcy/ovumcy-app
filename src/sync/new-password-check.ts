import {
  checkNewPassword,
  type AcceptedPassword,
  type NewPasswordProblem,
} from "../security/opaque-password-rules";

// The rules for a new password, as the codes the screens show a sentence for.

export type NewPasswordErrorCode =
  | "password_too_short"
  | "password_too_long"
  | "password_unreadable_text"
  | "password_too_common"
  | "password_has_product_name"
  | "password_has_sign_in_name"
  // The code a server answers with for the same refusal.
  | "new_password_must_differ";

const ERROR_CODES: Record<NewPasswordProblem, NewPasswordErrorCode> = {
  "too-short": "password_too_short",
  "too-long": "password_too_long",
  "unpaired-surrogate": "password_unreadable_text",
  "too-common": "password_too_common",
  "contains-product-name": "password_has_product_name",
  "contains-sign-in-name": "password_has_sign_in_name",
  "same-as-current": "new_password_must_differ",
};

export function isNewPasswordErrorCode(code: string): code is NewPasswordErrorCode {
  return (Object.values(ERROR_CODES) as string[]).includes(code);
}

/**
 * Checks a password that is being set, never one that is typed to sign in or to
 * confirm an action. `signInNames` holds every spelling of the account's name
 * that the app knows, or one empty string where it knows none.
 */
export function checkNewSyncPassword(
  typed: string,
  rules: Readonly<{
    signInNames: readonly [string, ...string[]];
    currentPassword?: string;
  }>,
):
  | { ok: true; password: AcceptedPassword }
  | { ok: false; errorCode: NewPasswordErrorCode } {
  const { currentPassword } = rules;
  const current = currentPassword === undefined ? {} : { currentPassword };
  const [first, ...others] = rules.signInNames;
  let check = checkNewPassword(typed, { signInName: first, ...current });
  for (const signInName of others) {
    if (check.ok) {
      check = checkNewPassword(typed, { signInName, ...current });
    }
  }
  return check.ok ? check : { ok: false, errorCode: ERROR_CODES[check.problem] };
}
