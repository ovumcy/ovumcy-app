import type { SyncSecretStore } from "../security/sync-secret-store";
import type { ManagedCloudAPIErrorCode } from "../sync/managed-cloud-api-client";
import { callWithManagedSession } from "../sync/managed-session-call";
import type { SyncMode } from "../sync/sync-contract";

type PartnerCallResult =
  | { ok: true }
  | { ok: false; errorCode: ManagedCloudAPIErrorCode };

/**
 * Runs one authorized partner call under a fresh managed session: the token is
 * renewed before the call when its lifetime is spent, and a 401 renews it and
 * retries once. A device with no managed session answers `not_connected`
 * without a request; a session that ended (credentials cleared) answers
 * `unauthorized`, the code every partner caller already treats as a dead
 * session.
 */
export async function callPartnerWithManagedSession<R extends PartnerCallResult>(
  secretStore: SyncSecretStore,
  syncMode: SyncMode,
  call: (sessionToken: string) => Promise<R>,
): Promise<R | { ok: false; errorCode: "not_connected" | "unauthorized" }> {
  if (syncMode !== "managed") {
    return { ok: false, errorCode: "not_connected" };
  }
  const secrets = await secretStore.readSyncSecrets();
  if (!secrets?.managedAuthSessionToken?.trim()) {
    return { ok: false, errorCode: "not_connected" };
  }

  const result = await callWithManagedSession(secretStore, call);
  if (!result.ok && result.errorCode === "no_session") {
    return { ok: false, errorCode: "not_connected" };
  }
  if (!result.ok && result.errorCode === "session_expired") {
    return { ok: false, errorCode: "unauthorized" };
  }
  return result as R | { ok: false; errorCode: "not_connected" | "unauthorized" };
}
