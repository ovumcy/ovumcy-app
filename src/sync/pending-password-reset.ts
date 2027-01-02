/**
 * A recovery-code password reset the server accepted but holds back: Ovumcy
 * Cloud and a self-hosted server both delay it on an account with two-factor
 * on, unless a current TOTP code came with it.
 */
export type PendingPasswordReset = {
  // Null when the server's time is missing or unreadable.
  effectiveAt: string | null;
};

/**
 * Reads the state of a reset-password answer. The reset token is already spent
 * by then, so an odd value is never an error that would cost the recovery
 * code. A missing state is a server that predates the held reset and always
 * applies it at once; any state other than "completed" is never called done.
 */
export function readPasswordResetPending(raw: {
  reset_state?: unknown;
  effective_at?: unknown;
}): { pending?: PendingPasswordReset } {
  return raw.reset_state === undefined || raw.reset_state === "completed"
    ? {}
    : { pending: { effectiveAt: readableTimestamp(raw.effective_at) } };
}

/** Reads the held reset a session answer reports; absent when none waits. */
export function readSessionPendingReset(raw: {
  pending_password_reset_effective_at?: unknown;
}): { pendingPasswordReset?: PendingPasswordReset } {
  const effectiveAt = raw.pending_password_reset_effective_at;
  return effectiveAt === undefined || effectiveAt === null
    ? {}
    : { pendingPasswordReset: { effectiveAt: readableTimestamp(effectiveAt) } };
}

/**
 * A deletion of the Ovumcy Cloud account asked for with its recovery code and
 * still waiting. Only Ovumcy Cloud reports one.
 */
export type PendingAccountDeletion = {
  // Null when the server's time is missing or unreadable.
  effectiveAt: string | null;
};

/** Reads the waiting deletion a session answer reports; absent when none waits. */
export function readSessionPendingDeletion(raw: {
  pending_account_deletion_effective_at?: unknown;
}): { pendingAccountDeletion?: PendingAccountDeletion } {
  const effectiveAt = raw.pending_account_deletion_effective_at;
  return effectiveAt === undefined || effectiveAt === null
    ? {}
    : { pendingAccountDeletion: { effectiveAt: readableTimestamp(effectiveAt) } };
}

function readableTimestamp(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}
