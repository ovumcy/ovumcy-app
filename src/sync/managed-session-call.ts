import type { SyncSecretStore } from "../security/sync-secret-store";
import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIErrorCode,
} from "./managed-cloud-api-client";
import {
  ensureFreshManagedSession,
  readManagedSessionEpoch,
  renewRejectedManagedSession,
  type ManagedCloudAPIClientFactory,
} from "./managed-session-refresh-service";
import type { NewPasswordErrorCode } from "./new-password-check";
import type { NotSent, ProofFailure } from "./sync-proof-error";

type ManagedCallResult =
  | { ok: true }
  // A call may also fail for a reason of the caller's own, before its request.
  | { ok: false; errorCode: ManagedCloudAPIErrorCode | NewPasswordErrorCode };

export type ManagedSessionCallFailure = NotSent &
  (
    | /** No managed session on this device. */
    { ok: false; errorCode: "no_session" }
    /** The session is gone and its credentials have been cleared: sign in again. */
    | { ok: false; errorCode: "session_expired" }
  );

export type ManagedSessionCallResult<R extends ManagedCallResult> =
  | R
  | ManagedSessionCallFailure;

const NEVER_SENT: ProofFailure<"unauthorized"> = {
  ok: false,
  errorCode: "unauthorized",
  notSent: true,
};

/**
 * callWithManagedSession runs one authorized managed-cloud call with a fresh
 * session token, and on a 401 renews the session and retries exactly once.
 * A call with a password proof runs again from its first step. An action that
 * must not run twice never comes here as `unauthorized` once it was sent: the
 * client tells it as `proof_used`, and it is not repeated.
 *
 * The wrapper owns the decision to end the session: it answers
 * `session_expired` only after the credentials were cleared (the refresh token
 * itself was refused, or a legacy session without one was rejected). An
 * `unauthorized` it passes through means the credentials were kept — the
 * refresh could not be completed, or the renewed token was refused too — so a
 * caller must not clear the session on it.
 */
export async function callWithManagedSession<R extends ManagedCallResult>(
  secretStore: SyncSecretStore,
  call: (sessionToken: string) => Promise<R>,
  options: {
    now?: Date;
    managedClientFactory?: ManagedCloudAPIClientFactory;
  } = {},
): Promise<ManagedSessionCallResult<R>> {
  const managedClientFactory =
    options.managedClientFactory ?? createManagedCloudAPIClient;
  // The retry belongs to the session lineage this call started under. A
  // sign-out moves the epoch, so after a sign-out and a sign-in to another
  // account the stored token is that account's, and a call rejected under
  // the first one is never replayed with it.
  const epoch = readManagedSessionEpoch();
  const session = await ensureFreshManagedSession(
    secretStore,
    options.now ?? new Date(),
    managedClientFactory,
  );
  if (!session.ok) {
    // An expiry clear can still be awaiting its write when another session
    // is stored: that one is live, so the expiry is not reported over it.
    if (
      session.errorCode === "session_expired" &&
      readManagedSessionEpoch() !== epoch &&
      (await secretStore.readSyncSecrets())?.managedAuthSessionToken
    ) {
      return NEVER_SENT as unknown as R;
    }
    return { ok: false, errorCode: session.errorCode };
  }
  // A refresh superseded by another session's establish hands back that
  // session's token: the call is never sent with it.
  if (readManagedSessionEpoch() !== epoch) {
    return NEVER_SENT as unknown as R;
  }

  const first = await call(session.sessionToken);
  if (!isUnauthorized(first)) {
    return first;
  }

  if (readManagedSessionEpoch() !== epoch) {
    return first;
  }
  const renewed = await renewRejectedManagedSession(
    secretStore,
    session.sessionToken,
    managedClientFactory,
  );
  if (renewed.ok) {
    // Checked again after the renewal, which may have read another account's
    // record.
    if (readManagedSessionEpoch() !== epoch) {
      return first;
    }
    return call(renewed.sessionToken);
  }
  if (renewed.errorCode === "refresh_unavailable") {
    return first;
  }
  // The renewal also reports an expiry when the session ended under it
  // without its own clear. If another session is stored by now, that one is
  // live, and callers answer session_expired by clearing whatever is stored.
  if (
    readManagedSessionEpoch() !== epoch &&
    (await secretStore.readSyncSecrets())?.managedAuthSessionToken
  ) {
    return first;
  }
  return { ok: false, errorCode: renewed.errorCode };
}

function isUnauthorized(result: ManagedCallResult): boolean {
  return !result.ok && result.errorCode === "unauthorized";
}
