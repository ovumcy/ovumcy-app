import type { AcceptedPassword } from "../security/opaque-password-rules";

/** Skips the rules, for a test that is not about them. */
export const acceptedPassword = (typed: string) => typed as AcceptedPassword;
