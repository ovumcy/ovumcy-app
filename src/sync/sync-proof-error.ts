import type { PasswordProofProblem, PasswordProofResult } from "./password-proof";

/**
 * What can go wrong between the app and a server about a password, apart from a wrong
 * one. Every service and screen passes these on as they are: `isSyncProofErrorCode` comes
 * before its own list, and `i18n/sync-proof-copy.ts` has the sentences.
 */
export const SYNC_PROOF_ERROR_CODES = [
  // The account has no record yet: one reset with the recovery code makes it.
  "password_reset_required",
  // The server says that the proof came too late.
  "proof_expired",
  // The server has seen this proof before, so the action may have been done.
  "proof_used",
  // The password was right for the app, and the server refused the action all the same.
  "proof_refused",
  "server_not_proven",
  "server_name_not_allowed",
  // No such route, a page, or an answer of another form.
  "server_update_required",
  "stretching_unavailable",
  // The caller gave up before the action was sent.
  "cancelled",
  "app_update_required",
] as const;

export type SyncProofErrorCode = (typeof SYNC_PROOF_ERROR_CODES)[number];

export const isSyncProofErrorCode = (code: unknown): code is SyncProofErrorCode =>
  (SYNC_PROOF_ERROR_CODES as readonly unknown[]).includes(code);

type WrongPasswordCode = "invalid_credentials" | "invalid_current_password";

const PROBLEM_CODES: Record<
  Exclude<PasswordProofProblem, "password_wrong">,
  SyncProofErrorCode | "generic"
> = {
  server_not_proven: "server_not_proven",
  server_answer_unusable: "server_update_required",
  stretching_unavailable: "stretching_unavailable",
  app_too_old: "app_update_required",
  cancelled: "cancelled",
  failed: "generic",
};

/** `notSent`: the action never went out, so nothing was done at the server. */
export type NotSent = { notSent?: true };
export type ProofFailure<Code> = { ok: false; errorCode: Code } & NotSent;

/** For a service that hands a failure on under a code of its own. */
export const notSentOf = ({ notSent }: NotSent): NotSent => (notSent ? { notSent } : {});

/**
 * Reads the outcome of a request that proves or sets a password. `read` is what reads
 * the answer to the action without a proof, so both are read alike.
 */
export async function readProvenAnswer<
  Answer extends { ok: true } | { ok: false; errorCode: string },
>(
  result: PasswordProofResult,
  wrongPassword: WrongPasswordCode,
  read: (response: Response) => Promise<Answer>,
): Promise<Answer | ProofFailure<SyncProofErrorCode | WrongPasswordCode | "generic">> {
  const notSent = result.actionSent ? {} : { notSent: true as const };
  if (!result.ok) {
    const { problem } = result;
    const errorCode = problem === "password_wrong" ? wrongPassword : PROBLEM_CODES[problem];
    return { ok: false, errorCode, ...notSent };
  }
  const answer = await read(result.response);
  if (answer.ok) return answer;
  // Only the phone can say that a password is wrong: it finds out before the action is sent.
  if (answer.errorCode === "invalid_credentials" || answer.errorCode === "invalid_current_password") {
    return { ok: false, errorCode: "proof_refused", ...notSent };
  }
  return { ...answer, ...notSent };
}
