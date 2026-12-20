import type { EntitlementTokenStore } from "../security/entitlement-token-store";
import {
  resolveEmbeddedEntitlementPublicKeys,
  verifyEntitlementToken,
} from "../security/entitlement-token";
import {
  createManagedCloudAPIClient,
  isManagedCloudTransportFailure,
  type ManagedCloudAPIClient,
  type ManagedCloudAPIErrorCode,
} from "../sync/managed-cloud-api-client";
import { readManagedSessionEpoch } from "../sync/managed-session-refresh-service";
import { MANAGED_CLOUD_AUTH_BASE_URL } from "../sync/sync-contract";

const MINT_REFUSALS_KEEPING_TOKEN: ReadonlySet<ManagedCloudAPIErrorCode> = new Set([
  "unauthorized",
  "rate_limited",
  "entitlements_not_configured",
  // Refused on this device before any request (pin set expired): no answer
  // about the plan, so the token is kept but not served.
  "app_update_required",
]);

/**
 * Token lifecycle for the purely-local premium gates.
 *
 * Flow (rollout phase 1, fail-closed):
 *  1. If a managed session token is available, POST /account/entitlements/token.
 *     - On success: verify the JWT for THIS request, and cache it in secure
 *       storage only once it verified (a bad mint never replaces a good
 *       cached token).
 *     - On a transport failure (network failure / server temporarily
 *       unavailable): keep the cached token (the offline grace — the signed
 *       24h `exp` bounds it) and verify that instead, reported as not
 *       fresh: the caller lets it narrow, never unlock. Any other refusal
 *       yields no token.
 *  2. Verify the chosen token against the embedded public keys + `now` +
 *     `expectedSub` (the active managed account id; empty -> no token). Only a token that passes
 *     verification yields entitlements; an expired token re-locks (the verifier
 *     rejects `exp <= now`), and the caller then falls back to the snapshot.
 *
 * This module NEVER throws to its callers — any failure resolves to
 * `unavailable` so the premium gate falls back to the billing-snapshot boolean.
 * A verified token is reported as `verified` even when its entitlement list is
 * empty: that is the issuer's answer (no local premium), not a missing token.
 */

// `fresh` is true only for a token minted in this load. A cached token is
// pre-lapse evidence at best: the caller may let it narrow a feature, never
// widen one over the billing answer.
export type VerifiedEntitlementsResult =
  | { status: "verified"; entitlements: ReadonlySet<string>; fresh: boolean }
  | { status: "unavailable" };

export type ResolveVerifiedEntitlementsInput = {
  store: EntitlementTokenStore;
  // The managed session bearer token; when absent we can't fetch a fresh token
  // and rely on whatever is cached.
  managedSessionToken: string | null;
  // The managed session epoch read before the caller read the session secrets
  // this load runs under; a session that ended since then gets no token
  // written back. Defaults to the epoch at entry.
  sessionEpoch?: number;
  // The active managed account id; bound into verification so a token minted
  // for another account is rejected. Empty -> no token is trusted.
  expectedSub: string;
  now: number;
  // Injected for tests; defaults to the real managed client against the
  // configured base URL.
  client?: ManagedCloudAPIClient;
  // Injected for tests; defaults to the embedded/production public-key map.
  publicKeysByKid?: Record<string, string>;
};

/**
 * Resolves the entitlement keys carried by a VERIFIED token, or `unavailable`
 * when no valid token exists (offline with an expired cache, no endpoint,
 * unknown kid, tamper, etc.). The caller overlays a verified set onto the
 * billing snapshot for the token-gated features and falls back to the snapshot
 * boolean only when the result is `unavailable`.
 */
export async function resolveVerifiedEntitlements(
  input: ResolveVerifiedEntitlementsInput,
): Promise<VerifiedEntitlementsResult> {
  const publicKeysByKid =
    input.publicKeysByKid ?? resolveEmbeddedEntitlementPublicKeys();
  const sessionEpoch = input.sessionEpoch ?? readManagedSessionEpoch();

  if (input.expectedSub.length === 0) {
    return { status: "unavailable" };
  }

  try {
    const loaded = await loadToken(input, sessionEpoch);
    if (!loaded) {
      return { status: "unavailable" };
    }

    const result = verifyEntitlementToken(loaded.token, {
      publicKeysByKid,
      now: input.now,
      expectedSub: input.expectedSub,
    });
    if (!result.valid) {
      return { status: "unavailable" };
    }
    if (loaded.fresh) {
      // The load resumed a microtask after its own epoch check: a sign-out in
      // between has already cleared the cache, and this write would revive it.
      if (sessionEpoch !== readManagedSessionEpoch()) {
        return { status: "unavailable" };
      }
      // Cache for offline use only a token that verified, so a bad mint never
      // replaces a good cached one; the signed exp bounds how long it stays
      // useful. A failed cache write costs only offline grace, never this
      // fresh token.
      await input.store
        .writeEntitlementToken({ token: loaded.token })
        .catch(() => undefined);
    }
    return {
      status: "verified",
      entitlements: new Set(result.entitlements),
      fresh: loaded.fresh,
    };
  } catch {
    // Defensive: any unexpected error must not break the gate; fall back.
    return { status: "unavailable" };
  }
}

/**
 * Picks the token to verify: a freshly fetched one when the endpoint answers,
 * otherwise the cached one (offline grace). Never writes the cache.
 * Returns null when neither source yields a token.
 */
async function loadToken(
  input: ResolveVerifiedEntitlementsInput,
  sessionEpoch: number,
): Promise<{ token: string; fresh: boolean } | null> {
  const client =
    input.client ?? createManagedCloudAPIClient(MANAGED_CLOUD_AUTH_BASE_URL);

  if (input.managedSessionToken) {
    if (sessionEpoch !== readManagedSessionEpoch()) {
      return null;
    }
    const fetched = await client.getEntitlementToken(input.managedSessionToken);
    if (sessionEpoch !== readManagedSessionEpoch()) {
      // The session ended while the mint was in flight: its sign-out already
      // cleared the cache, and writing this token back would revive it.
      return null;
    }
    if (fetched.ok) {
      return { token: fetched.result.token, fresh: true };
    }
    // Only a transport failure (no response, or the server's own temporary
    // unavailability) falls through to the cached token (offline grace). Any
    // other refusal — a lapsed plan, an unauthorized session, an absent
    // endpoint — is an answer and the gate falls back to the snapshot. A plan
    // or endpoint refusal also discards the cached token so no later offline
    // read can revive it. An unauthorized answer may only mean the bearer was
    // rotated mid-request, so it keeps the token; a managed session that is
    // really over ends in clearLocalSyncSession (disconnect, or the
    // unauthorized sign-out on settings load), which clears the token. A
    // throttle or an unconfigured signer says nothing about the plan (a lapsed
    // plan mints an empty list), so it keeps the token but does not serve it.
    if (!isManagedCloudTransportFailure(fetched.errorCode)) {
      if (!MINT_REFUSALS_KEEPING_TOKEN.has(fetched.errorCode)) {
        await input.store.clearEntitlementToken();
      }
      return null;
    }
  }

  const cached = await input.store.readEntitlementToken();
  return cached ? { token: cached.token, fresh: false } : null;
}

