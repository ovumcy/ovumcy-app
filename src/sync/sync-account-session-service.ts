import type { SyncSecretStore } from "../security/sync-secret-store";
import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIClient,
} from "./managed-cloud-api-client";
import { callWithManagedSession } from "./managed-session-call";
import type {
  PendingAccountDeletion,
  PendingPasswordReset,
} from "./pending-password-reset";
import { createSyncAPIClient, type SyncAPIClient } from "./sync-api-client";
import {
  MANAGED_CLOUD_AUTH_BASE_URL,
  type SyncPreferencesRecord,
} from "./sync-contract";
import { normalizeSyncEndpoint } from "./sync-endpoint-policy";
import { readSessionTokenFor } from "./sync-session-token";

type SyncAPIClientFactory = (baseURL: string) => SyncAPIClient;
type ManagedCloudAPIClientFactory = (baseURL: string) => ManagedCloudAPIClient;

/**
 * describeSyncAccountTwoFactor fetches the connected account's current session
 * and reports whether TOTP two-factor is enabled, so the security screen can
 * show a live status instead of inferring it from a login challenge. It routes
 * to the managed or self-hosted server the same way the TOTP operations do.
 *
 * For a managed account the same read also returns the Account ID the
 * session reports, so the security screen can show it.
 *
 * Returns null when the answer is unknown — not connected, no session token, a
 * bad endpoint, or a failed/legacy response — and the caller treats null as
 * "don't claim a 2FA state" rather than guessing.
 */
export async function describeSyncAccountTwoFactor(
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<{
  twoFactorEnabled: boolean;
  accountLogin: string | null;
  // A delayed recovery-code reset is waiting on this account.
  pendingPasswordReset?: PendingPasswordReset;
  // A deletion of the Ovumcy Cloud account is waiting.
  pendingAccountDeletion?: PendingAccountDeletion;
} | null> {
  const secrets = await secretStore.readSyncSecrets();
  if (!secrets) {
    return null;
  }

  if (preferences.mode === "managed") {
    if (!secrets.managedAuthSessionToken) {
      return null;
    }
    const client = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    // SF-0010: through the renewing call path, never the raw stored token.
    const result = await callWithManagedSession(
      secretStore,
      (sessionToken) => client.getSession(sessionToken),
      { managedClientFactory },
    );
    // The managed Account ID is read live from the session and held in screen
    // memory only; it is never written to a store.
    return result.ok
      ? {
          twoFactorEnabled: result.session.twoFactorEnabled,
          accountLogin: result.session.login.length > 0 ? result.session.login : null,
          ...(result.session.pendingPasswordReset
            ? { pendingPasswordReset: result.session.pendingPasswordReset }
            : {}),
          ...(result.session.pendingAccountDeletion
            ? { pendingAccountDeletion: result.session.pendingAccountDeletion }
            : {}),
        }
      : null;
  }

  const normalizedEndpoint = normalizeSyncEndpoint(
    preferences.mode,
    preferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return null;
  }
  const { baseURL } = normalizedEndpoint.endpoint;
  const sessionToken = readSessionTokenFor(secrets, baseURL);
  if (!sessionToken) {
    return null;
  }
  const client = apiClientFactory(baseURL);
  const result = await client.getSession(sessionToken);
  return result.ok
    ? {
        twoFactorEnabled: result.session.twoFactorEnabled,
        accountLogin: null,
        ...(result.session.pendingPasswordReset
          ? { pendingPasswordReset: result.session.pendingPasswordReset }
          : {}),
      }
    : null;
}
