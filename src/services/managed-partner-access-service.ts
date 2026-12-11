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
export async function acceptManagedPartnerInviteAsGuest(
  inviteToken: string,
): Promise<
  | { ok: true; value: ManagedCloudGuestPartnerAcceptResult }
  | { ok: false; errorCode: ManagedCloudAPIErrorCode }
> {
  const retryKey = guestAcceptRetryKeyFor(inviteToken);
  const client = createManagedCloudAPIClient(MANAGED_CLOUD_AUTH_BASE_URL);
  let result = await client.acceptPartnerInviteAsGuest(inviteToken, retryKey);
  // The accept consumes the invite: after a lost answer only the same token
  // with the same key reaches the guest account again (a fresh session, the
  // first one revoked), within the server's ten minutes.
  if (!result.ok && isLostGuestAcceptResponse(result.errorCode)) {
    result = await client.acceptPartnerInviteAsGuest(inviteToken, retryKey);
  }
  // A key stays only while the answer is still unknown, so the user's own
  // retry of the same invite resends it; any answer spends it.
  if (result.ok || !isLostGuestAcceptResponse(result.errorCode)) {
    pendingGuestAccept = null;
  }

  return result.ok
    ? { ok: true, value: result.result }
    : { ok: false, errorCode: result.errorCode };
}

// In memory only, never stored or logged: the key of the one accept whose
// answer was lost, with the invite token it was sent with.
let pendingGuestAccept: { inviteToken: string; retryKey: string } | null = null;

function guestAcceptRetryKeyFor(inviteToken: string): string {
  if (pendingGuestAccept?.inviteToken !== inviteToken) {
    pendingGuestAccept = { inviteToken, retryKey: createRetryKey() };
  }
  return pendingGuestAccept.retryKey;
}

// No answer, an unreadable one, or a server fault (a 5xx maps to
// `network_failed` on this call): the accept may have landed.
function isLostGuestAcceptResponse(errorCode: ManagedCloudAPIErrorCode): boolean {
  return errorCode === "network_failed" || errorCode === "invalid_response";
}

/** Test seam: forgets the key of an accept whose answer was lost. */
export function resetGuestAcceptRetryKeyForTests(): void {
  pendingGuestAccept = null;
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
