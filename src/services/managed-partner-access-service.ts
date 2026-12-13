import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIErrorCode,
  type ManagedCloudGuestPartnerAcceptResult,
  type ManagedCloudPartnerAccessLevel,
  type ManagedCloudPartnerAccessOverview,
  type ManagedCloudPartnerAccessGrant,
  type ManagedCloudPartnerInvite,
  type ManagedCloudPartnerInviteIssueResult,
} from "../sync/managed-cloud-api-client";
import { MANAGED_CLOUD_AUTH_BASE_URL, type SyncMode } from "../sync/sync-contract";
import { createRetryKey } from "../security/sync-crypto";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { callPartnerWithManagedSession } from "./managed-partner-session";

export type ManagedPartnerAccessResult<T> =
  | { ok: true; value: T }
  | { ok: false; errorCode: ManagedCloudAPIErrorCode | "not_connected" };

export async function loadManagedPartnerAccess(
  secretStore: SyncSecretStore,
  syncMode: SyncMode,
): Promise<ManagedPartnerAccessResult<ManagedCloudPartnerAccessOverview>> {
  const client = createManagedCloudAPIClient(MANAGED_CLOUD_AUTH_BASE_URL);
  const result = await callPartnerWithManagedSession(
    secretStore,
    syncMode,
    (sessionToken) => client.getPartnerAccess(sessionToken),
  );

  return result.ok
    ? { ok: true, value: result.overview }
    : { ok: false, errorCode: result.errorCode };
}

export async function issueManagedPartnerInvite(
  secretStore: SyncSecretStore,
  syncMode: SyncMode,
  input: {
    accessLevel: ManagedCloudPartnerAccessLevel;
  },
): Promise<ManagedPartnerAccessResult<ManagedCloudPartnerInviteIssueResult>> {
  const client = createManagedCloudAPIClient(MANAGED_CLOUD_AUTH_BASE_URL);
  const result = await callPartnerWithManagedSession(
    secretStore,
    syncMode,
    (sessionToken) => client.issuePartnerInvite(sessionToken, input),
  );

  return result.ok
    ? { ok: true, value: result.result }
    : { ok: false, errorCode: result.errorCode };
}

export async function acceptManagedPartnerInvite(
  secretStore: SyncSecretStore,
  syncMode: SyncMode,
  inviteToken: string,
): Promise<
  ManagedPartnerAccessResult<{
    invite: ManagedCloudPartnerInvite;
    grant: ManagedCloudPartnerAccessGrant;
  }>
> {
  const client = createManagedCloudAPIClient(MANAGED_CLOUD_AUTH_BASE_URL);
  const result = await callPartnerWithManagedSession(
    secretStore,
    syncMode,
    (sessionToken) => client.acceptPartnerInvite(sessionToken, inviteToken),
  );

  return result.ok
    ? {
        ok: true,
        value: {
          invite: result.invite,
          grant: result.grant,
        },
      }
    : { ok: false, errorCode: result.errorCode };
}

/**
 * acceptManagedPartnerInviteAsGuest redeems a pending invite through the
 * unauthenticated guest endpoint — unlike every other function in this file,
 * it takes no `secretStore`/`syncMode` because there is no existing managed
 * session to read; the whole point is that a device with none can still
 * accept in one tap. The server atomically provisions a fresh guest account
 * and issues it a session, so the returned session token is the caller's cue
 * to persist it exactly like a normal managed login (see
 * `persistGuestPartnerSession` in `src/sync/sync-client-service.ts`).
 *
 * Error keys mirror `acceptManagedPartnerInvite` exactly
 * (`partner_invite_not_found`, `partner_invite_expired`,
 * `partner_access_unavailable`, `invalid_partner_invite`, `rate_limited`) —
 * there is no `not_connected` variant because this call has no session
 * precondition to fail.
 */
type GuestAcceptOutcome =
  | { ok: true; value: ManagedCloudGuestPartnerAcceptResult }
  | { ok: false; errorCode: ManagedCloudAPIErrorCode };

let inFlightGuestAccept: {
  inviteToken: string;
  outcome: Promise<GuestAcceptOutcome>;
} | null = null;

export function acceptManagedPartnerInviteAsGuest(
  inviteToken: string,
): Promise<GuestAcceptOutcome> {
  // One accept per invite at a time: a second one would carry the same key and,
  // as a retry, revoke the session the first is about to hand back.
  if (inFlightGuestAccept?.inviteToken === inviteToken) {
    return inFlightGuestAccept.outcome;
  }
  const outcome: Promise<GuestAcceptOutcome> = exchangeGuestAccept(inviteToken).finally(() => {
    if (inFlightGuestAccept?.outcome === outcome) {
      inFlightGuestAccept = null;
    }
  });
  inFlightGuestAccept = { inviteToken, outcome };
  return outcome;
}

async function exchangeGuestAccept(inviteToken: string): Promise<GuestAcceptOutcome> {
  const retryKey = guestAcceptRetryKeyFor(inviteToken);
  const client = createManagedCloudAPIClient(MANAGED_CLOUD_AUTH_BASE_URL);
  let result = await client.acceptPartnerInviteAsGuest(inviteToken, retryKey);
  // The accept consumes the invite: after a lost answer only the same token
  // with the same key reaches the guest account again (a fresh session, the
  // first one revoked), within the server's ten minutes.
  if (!result.ok && isLostGuestAcceptResponse(result.errorCode)) {
    result = await client.acceptPartnerInviteAsGuest(inviteToken, retryKey);
  }
  return result.ok
    ? { ok: true, value: result.result }
    : { ok: false, errorCode: result.errorCode };
}

// The server honours a retry for ten minutes after the accept; the key is made
// before it, so counting from the key's creation stays inside that window.
const GUEST_ACCEPT_RETRY_WINDOW_MS = 10 * 60 * 1000;

// In memory only, never stored or logged: the key of the one accept whose
// answer was lost, with the invite token it was sent with.
let pendingGuestAccept: {
  inviteToken: string;
  retryKey: string;
  createdAtMs: number;
} | null = null;

function guestAcceptRetryKeyFor(inviteToken: string): string {
  const nowMs = Date.now();
  const elapsedMs = nowMs - (pendingGuestAccept?.createdAtMs ?? nowMs);
  if (
    pendingGuestAccept?.inviteToken !== inviteToken ||
    elapsedMs < 0 ||
    elapsedMs >= GUEST_ACCEPT_RETRY_WINDOW_MS
  ) {
    const minted = { inviteToken, retryKey: createRetryKey(), createdAtMs: nowMs };
    pendingGuestAccept = minted;
    // Past the window the server no longer honours it; drop it from memory.
    const expiry: unknown = setTimeout(() => {
      if (pendingGuestAccept === minted) {
        pendingGuestAccept = null;
      }
    }, GUEST_ACCEPT_RETRY_WINDOW_MS);
    // Node (tests, tooling) would otherwise stay alive for the window.
    (expiry as { unref?: () => void }).unref?.();
  }
  return pendingGuestAccept.retryKey;
}

/**
 * Forgets the kept key: a wipe or a disconnect ends whatever this device was
 * signed in to, and the key would sign it in to a guest account again.
 */
export function clearGuestAcceptRetryKey(): void {
  pendingGuestAccept = null;
}

// No answer, an unreadable one, or a server fault (a 5xx maps to
// `network_failed` on this call): the accept may have landed.
function isLostGuestAcceptResponse(errorCode: ManagedCloudAPIErrorCode): boolean {
  return errorCode === "network_failed" || errorCode === "invalid_response";
}

/**
 * Spends the kept key once the caller has persisted the session the accept
 * returned. Until then the key stays: a refusal says nothing about an earlier
 * send that landed (a rate limit is answered before the invite is read), and a
 * session that never reached secure storage is recovered only by resending
 * this key — the invite itself is already consumed.
 */
export function spendGuestAcceptRetryKey(inviteToken: string): void {
  if (pendingGuestAccept?.inviteToken === inviteToken) {
    pendingGuestAccept = null;
  }
}

/** Test seam: forgets the key of an accept whose answer was lost. */
export function resetGuestAcceptRetryKeyForTests(): void {
  pendingGuestAccept = null;
  inFlightGuestAccept = null;
}

export async function revokeManagedPartnerInvite(
  secretStore: SyncSecretStore,
  syncMode: SyncMode,
  inviteID: string,
): Promise<ManagedPartnerAccessResult<ManagedCloudPartnerInvite>> {
  const client = createManagedCloudAPIClient(MANAGED_CLOUD_AUTH_BASE_URL);
  const result = await callPartnerWithManagedSession(
    secretStore,
    syncMode,
    (sessionToken) => client.revokePartnerInvite(sessionToken, inviteID),
  );

  return result.ok
    ? { ok: true, value: result.invite }
    : { ok: false, errorCode: result.errorCode };
}

export async function revokeManagedPartnerGrant(
  secretStore: SyncSecretStore,
  syncMode: SyncMode,
  grantID: string,
): Promise<ManagedPartnerAccessResult<ManagedCloudPartnerAccessGrant>> {
  const client = createManagedCloudAPIClient(MANAGED_CLOUD_AUTH_BASE_URL);
  const result = await callPartnerWithManagedSession(
    secretStore,
    syncMode,
    (sessionToken) => client.revokePartnerGrant(sessionToken, grantID),
  );

  return result.ok
    ? { ok: true, value: result.grant }
    : { ok: false, errorCode: result.errorCode };
}
