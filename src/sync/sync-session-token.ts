import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import type { SyncSecretStore } from "../security/sync-secret-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import type { SyncPreferencesRecord, SyncSecretsRecord } from "./sync-contract";
import { normalizeSyncEndpoint } from "./sync-endpoint-policy";
import {
  readSyncSecretsRevision,
  readSyncWipeEpoch,
  writeSyncSecretsUnlessWiped,
} from "./sync-wipe-epoch";

/**
 * The sync session token and the address of the server that issued it. The
 * preferences name the server a request goes to, and they live in another
 * store: a caller can hold those of the previous server while the secrets
 * already hold the next one's token. This module is the only one that names
 * the token field, so no request pairs the two without comparing the address.
 */
export type SessionTokenFields = Required<
  Pick<SyncSecretsRecord, "authSessionToken" | "authSessionBaseURL">
>;

export const NO_SESSION_TOKEN: Readonly<SessionTokenFields> = {
  authSessionToken: null,
  authSessionBaseURL: null,
};

/** `baseURL` is the normalized address the token was issued at. */
export function bindSessionToken(
  token: string,
  baseURL: string | null,
): SessionTokenFields {
  return { authSessionToken: token, authSessionBaseURL: baseURL };
}

/** The token of `secrets` with its address, for a record rebuilt around it. */
export function sessionTokenFieldsOf(secrets: SyncSecretsRecord): SessionTokenFields {
  return {
    authSessionToken: secrets.authSessionToken,
    authSessionBaseURL: secrets.authSessionBaseURL ?? null,
  };
}

/** The normalized address `preferences` send to; null when they name none. */
export function sessionAddressOf(
  preferences: Pick<SyncPreferencesRecord, "mode" | "endpointInput">,
): string | null {
  const normalized = normalizeSyncEndpoint(preferences.mode, preferences.endpointInput);
  return normalized.ok ? normalized.endpoint.baseURL : null;
}

/**
 * The token, only when it was issued at `baseURL`. Null reads as "not
 * connected": the caller sends nothing, and clears nothing either, because the
 * token may belong to a sign-in whose preferences are still being written.
 */
export function readSessionTokenFor(
  secrets: SyncSecretsRecord | null,
  baseURL: string | null,
): string | null {
  return secrets?.authSessionToken &&
    baseURL &&
    secrets.authSessionBaseURL === baseURL
    ? secrets.authSessionToken
    : null;
}

export function holdsSessionToken(secrets: SyncSecretsRecord | null): boolean {
  return Boolean(secrets?.authSessionToken);
}

/**
 * True when the token is known to come from a server other than `baseURL`. A
 * token without an address, or no address to compare with, answers false.
 */
export function holdsSessionOfOtherServer(
  secrets: SyncSecretsRecord | null,
  baseURL: string | null,
): boolean {
  return Boolean(
    secrets?.authSessionToken &&
      secrets.authSessionBaseURL &&
      baseURL &&
      secrets.authSessionBaseURL !== baseURL,
  );
}

/**
 * True when the device is signed in to the connection `preferences` name: the
 * cloud's own session in managed mode, otherwise the own server's token. A
 * session of the other mode can be held beside it and never counts.
 */
export function holdsSessionFor(
  secrets: SyncSecretsRecord | null,
  preferences: SyncPreferencesRecord,
): boolean {
  if (preferences.mode === "managed") {
    return typeof secrets?.managedAuthSessionToken === "string";
  }
  return (
    holdsSessionToken(secrets) &&
    !holdsSessionOfOtherServer(secrets, sessionAddressOf(preferences))
  );
}

/** True when both send to the cloud, or both to the same own server. */
export function namesSameConnection(
  a: Pick<SyncPreferencesRecord, "mode" | "endpointInput">,
  b: Pick<SyncPreferencesRecord, "mode" | "endpointInput">,
): boolean {
  return a.mode === b.mode && sessionAddressOf(a) === sessionAddressOf(b);
}

export function isSameSyncTarget(
  a: Pick<SyncPreferencesRecord, "mode" | "normalizedEndpoint">,
  b: Pick<SyncPreferencesRecord, "mode" | "normalizedEndpoint">,
): boolean {
  return a.mode === b.mode && a.normalizedEndpoint === b.normalizedEndpoint;
}

/**
 * True when `stored` names another connection than `caller` does, by mode or
 * by server, and the device holds that one's session: a sign-in replaced the
 * connection the caller still shows.
 */
export function isReplacedByStoredSession(
  secrets: SyncSecretsRecord | null,
  caller: SyncPreferencesRecord,
  stored: SyncPreferencesRecord,
): boolean {
  if (stored.mode === "managed") {
    return caller.mode !== "managed" && Boolean(secrets?.managedAuthSessionToken);
  }
  return (
    (caller.mode !== stored.mode ||
      holdsSessionOfOtherServer(secrets, sessionAddressOf(caller))) &&
    readSessionTokenFor(secrets, sessionAddressOf(stored)) !== null
  );
}

export function digestStoredSessionToken(secrets: SyncSecretsRecord): string | null {
  return secrets.authSessionToken
    ? bytesToHex(sha256(utf8ToBytes(secrets.authSessionToken)))
    : null;
}

/**
 * Gives a token stored by a build that kept no address the one in
 * `storedPreferences`, the server that build sent it to. Returns `secrets`
 * itself when there is nothing to adopt.
 */
export function withAdoptedSessionAddress(
  secrets: SyncSecretsRecord | null,
  storedPreferences: SyncPreferencesRecord,
): SyncSecretsRecord | null {
  if (!secrets?.authSessionToken || secrets.authSessionBaseURL) {
    return secrets;
  }
  const authSessionBaseURL = sessionAddressOf(storedPreferences);
  return authSessionBaseURL === null ? secrets : { ...secrets, authSessionBaseURL };
}

const ADOPTION_ATTEMPTS = 3;

/**
 * Reads the stored preferences and secrets, and stores the address of a token
 * that has none (see `withAdoptedSessionAddress`). Only the stored preferences
 * count, never a caller's copy. A secrets write or clear that ran during the
 * read, a sign-in to another server included, leaves this one unwritten and
 * the pair is read again, so the adoption never puts an earlier record back.
 */
export async function readStoredSyncSession(
  storage: Pick<LocalAppStorage, "readSyncPreferencesRecord">,
  secretStore: SyncSecretStore,
): Promise<{ preferences: SyncPreferencesRecord; secrets: SyncSecretsRecord | null }> {
  for (let attempt = 1; ; attempt += 1) {
    const revision = readSyncSecretsRevision();
    const wipeEpoch = readSyncWipeEpoch();
    const [preferences, secrets] = await Promise.all([
      storage.readSyncPreferencesRecord(),
      secretStore.readSyncSecrets(),
    ]);
    const adopted = withAdoptedSessionAddress(secrets, preferences);
    if (adopted === null || adopted === secrets) {
      return { preferences, secrets };
    }
    if (
      revision === readSyncSecretsRevision() &&
      (await writeSyncSecretsUnlessWiped(secretStore, adopted, wipeEpoch).catch(
        () => false,
      ))
    ) {
      return { preferences, secrets: adopted };
    }
    if (attempt === ADOPTION_ATTEMPTS) {
      return { preferences, secrets };
    }
  }
}
