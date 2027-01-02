import type { SyncSecretStore } from "../security/sync-secret-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIClient,
  type ManagedCloudAPIErrorCode,
  type ManagedCloudAPIFailure,
} from "./managed-cloud-api-client";
import type { PendingPasswordReset } from "./pending-password-reset";
import {
  callWithManagedSession,
  type ManagedSessionCallFailure,
} from "./managed-session-call";
import { readManagedEstablishCount } from "./managed-session-refresh-service";
import { normalizeManagedAccountId } from "./managed-account-id";
import { clearLocalSyncSessionSince } from "./sync-client-service";
import {
  createSyncAPIClient,
  type SyncAPIClient,
  type SyncAPIErrorCode,
} from "./sync-api-client";
import {
  isSyncProofErrorCode,
  notSentOf,
  type NotSent,
  type SyncProofErrorCode,
} from "./sync-proof-error";
import {
  MANAGED_CLOUD_AUTH_BASE_URL,
  type SyncPreferencesRecord,
} from "./sync-contract";
import {
  normalizeSyncEndpoint,
  type NormalizeSyncEndpointErrorCode,
} from "./sync-endpoint-policy";
import { readSessionTokenFor, sessionAddressOf } from "./sync-session-token";
import {
  checkNewSyncPassword,
  isNewPasswordErrorCode,
  type NewPasswordErrorCode,
} from "./new-password-check";
import { isTOTPCodeFormat } from "./sync-totp-service";
import { readSyncWipeEpoch } from "./sync-wipe-epoch";

export type ChangeSyncPasswordErrorCode =
  | NormalizeSyncEndpointErrorCode
  | SyncProofErrorCode
  | "not_connected"
  | "current_password_required"
  | "new_password_required"
  | NewPasswordErrorCode
  | "invalid_current_password"
  | "weak_new_password"
  | "totp_code_required"
  | "totp_invalid_code"
  | "totp_replayed"
  | "totp_not_configured"
  | "unauthorized"
  | "rate_limited"
  | "network_failed"
  | "generic";

export type RequestSyncPasswordResetErrorCode =
  | NormalizeSyncEndpointErrorCode
  | "login_required"
  | "account_id_invalid"
  | "recovery_code_required"
  | "invalid_recovery_credentials"
  | "rate_limited"
  | "network_failed"
  | "generic";

export type ResetSyncPasswordErrorCode =
  | NormalizeSyncEndpointErrorCode
  | SyncProofErrorCode
  | "reset_token_required"
  | "new_password_required"
  | NewPasswordErrorCode
  | "invalid_reset_token"
  | "weak_new_password"
  | "totp_invalid_code"
  | "totp_replayed"
  | "totp_not_configured"
  | "rate_limited"
  | "network_failed"
  | "generic";

export type CancelPendingPasswordResetErrorCode =
  | SyncProofErrorCode
  | "not_connected"
  | "current_password_required"
  | "invalid_current_password"
  | "no_pending_password_reset"
  | "totp_code_required"
  | "totp_invalid_code"
  | "totp_replayed"
  | "totp_not_configured"
  | "unauthorized"
  | "rate_limited"
  // Refused, or never sent: nothing was cancelled.
  | "generic"
  // No readable answer: the cancel may already have been applied.
  | "response_lost";

export type RegenerateSyncRecoveryCodeErrorCode =
  | NormalizeSyncEndpointErrorCode
  | SyncProofErrorCode
  | "not_connected"
  | "current_password_required"
  | "invalid_current_password"
  | "totp_code_required"
  | "totp_invalid_code"
  | "totp_replayed"
  | "totp_not_configured"
  | "totp_secret_failed"
  // Community server only: another request won; nothing was written.
  | "recovery_code_changed"
  | "unauthorized"
  | "rate_limited"
  | "network_failed"
  | "generic";

type SyncAPIClientFactory = (baseURL: string) => SyncAPIClient;
type ManagedCloudAPIClientFactory = (baseURL: string) => ManagedCloudAPIClient;

/**
 * Changes the account password on whichever backend the current sync setup
 * points at. The current session stays valid (backends preserve the caller's
 * session and revoke every other session of the account), so no local secret
 * rewrite is needed on success.
 *
 * A community server also rotates the recovery code and returns the new one
 * (`recoveryCode`, null from a server that predates the rotation); the old
 * code stops working, so the caller shows the new one once. `code` is the
 * current TOTP code that server requires once two-factor is on; it is sent
 * only when given and never to Ovumcy Cloud.
 */
export async function changeSyncAccountPassword(
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  input: { currentPassword: string; newPassword: string; code?: string },
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<
  | { ok: true; recoveryCode: string | null }
  | ({ ok: false; errorCode: ChangeSyncPasswordErrorCode } & NotSent)
> {
  if (input.currentPassword.length === 0) {
    return { ok: false, errorCode: "current_password_required" };
  }
  if (input.newPassword.length === 0) {
    return { ok: false, errorCode: "new_password_required" };
  }
  // Checked before the network, where the server would only answer
  // weak_new_password. The empty check above goes first, so a blank field
  // still reads "required". The sign-in name is not known here: the server is
  // asked for it below. It never sees the password, so nobody else compares them.
  const checkWith = (...signInNames: [string, ...string[]]) =>
    checkNewSyncPassword(input.newPassword, {
      signInNames,
      currentPassword: input.currentPassword,
    });
  const check = checkWith("");
  if (!check.ok) {
    return { ok: false, errorCode: check.errorCode };
  }
  const code = preferences.mode === "managed" ? undefined : input.code?.trim();
  if (code === "") {
    return { ok: false, errorCode: "totp_code_required" };
  }
  if (code !== undefined && !isTOTPCodeFormat(code)) {
    return { ok: false, errorCode: "totp_invalid_code" };
  }

  const secrets = await secretStore.readSyncSecrets();
  if (!secrets) {
    return { ok: false, errorCode: "not_connected" };
  }

  if (preferences.mode === "managed") {
    if (!secrets.managedAuthSessionToken) {
      return { ok: false, errorCode: "not_connected" };
    }
    const client = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const result = await callWithManagedSession<
      { ok: true } | ManagedCloudAPIFailure | (NotSent & { ok: false; errorCode: NewPasswordErrorCode })
    >(
      secretStore,
      // In one call, so that the name and the change belong to the same session.
      async (sessionToken) => {
        const session = await client.getSession(sessionToken);
        if (!session.ok) {
          return { ...session, notSent: true };
        }
        const login = session.session.login.trim();
        if (!login) {
          return { ok: false, errorCode: "server_update_required", notSent: true };
        }
        const named = checkWith(normalizeManagedAccountId(login) ?? login, login);
        if (!named.ok) {
          return { ...named, notSent: true };
        }
        return client.changePassword(sessionToken, {
          currentPassword: input.currentPassword,
          newPassword: named.password,
        });
      },
      { managedClientFactory },
    );
    if (!result.ok) {
      return {
        ok: false,
        errorCode: isNewPasswordErrorCode(result.errorCode)
          ? result.errorCode
          : mapManagedChangePasswordError(result.errorCode),
        ...notSentOf(result),
      };
    }
    return { ok: true, recoveryCode: null };
  }

  const normalizedEndpoint = normalizeSyncEndpoint(
    preferences.mode,
    preferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return normalizedEndpoint;
  }
  const { baseURL } = normalizedEndpoint.endpoint;
  const sessionToken = readSessionTokenFor(secrets, baseURL);
  if (!sessionToken) {
    return { ok: false, errorCode: "not_connected" };
  }
  const client = apiClientFactory(baseURL);
  // The server never sees the password, so nobody else compares it with the name.
  const session = await client.getSession(sessionToken);
  if (!session.ok) {
    const errorCode = mapCommunityChangePasswordError(session.errorCode);
    return { ok: false, errorCode, notSent: true };
  }
  const login = session.session.login?.trim();
  if (!login) {
    return { ok: false, errorCode: "server_update_required", notSent: true };
  }
  const namedCheck = checkWith(login);
  if (!namedCheck.ok) {
    return { ok: false, errorCode: namedCheck.errorCode };
  }
  const result = await client.changePassword(sessionToken, {
    currentPassword: input.currentPassword,
    newPassword: namedCheck.password,
    ...(code === undefined ? {} : { code }),
  });
  if (!result.ok) {
    return {
      ok: false,
      errorCode: mapCommunityChangePasswordError(result.errorCode),
      ...notSentOf(result),
    };
  }
  return { ok: true, recoveryCode: result.recoveryCode };
}

/**
 * Exchanges the account-level recovery code for a short-lived reset token.
 * Does NOT require a logged-in session — this is exactly the flow for owners
 * who lost their password. The caller carries the returned reset token to the
 * subsequent new-password screen.
 */
export async function requestSyncPasswordReset(
  preferences: SyncPreferencesRecord,
  input: { login: string; recoveryCode: string },
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<
  | {
      ok: true;
      resetToken: string;
      resetTokenExpiresAt: string;
      // The account has TOTP on: without a current code the reset is held.
      totpRequiredForImmediateReset?: true;
    }
  | { ok: false; errorCode: RequestSyncPasswordResetErrorCode }
> {
  let identifier = input.login.trim();
  if (identifier.length === 0) {
    return { ok: false, errorCode: "login_required" };
  }
  if (preferences.mode === "managed") {
    const accountId = normalizeManagedAccountId(identifier);
    if (accountId === null) {
      return { ok: false, errorCode: "account_id_invalid" };
    }
    identifier = accountId;
  }
  if (input.recoveryCode.trim().length === 0) {
    return { ok: false, errorCode: "recovery_code_required" };
  }

  if (preferences.mode === "managed") {
    const client = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const result = await client.forgotPassword({
      login: identifier,
      recoveryCode: input.recoveryCode,
    });
    if (!result.ok) {
      return {
        ok: false,
        errorCode: mapManagedForgotPasswordError(result.errorCode),
      };
    }
    return {
      ok: true,
      resetToken: result.result.resetToken,
      resetTokenExpiresAt: result.result.resetTokenExpiresAt,
      ...(result.result.totpRequiredForImmediateReset
        ? { totpRequiredForImmediateReset: true as const }
        : {}),
    };
  }

  const normalizedEndpoint = normalizeSyncEndpoint(
    preferences.mode,
    preferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return normalizedEndpoint;
  }
  const client = apiClientFactory(normalizedEndpoint.endpoint.baseURL);
  const result = await client.forgotPassword({
    login: identifier,
    recoveryCode: input.recoveryCode,
  });
  if (!result.ok) {
    return {
      ok: false,
      errorCode: mapCommunityForgotPasswordError(result.errorCode),
    };
  }
  return {
    ok: true,
    resetToken: result.result.resetToken,
    resetTokenExpiresAt: result.result.resetTokenExpiresAt,
    ...(result.result.totpRequiredForImmediateReset
      ? { totpRequiredForImmediateReset: true as const }
      : {}),
  };
}

/**
 * Consumes a reset token to rotate password + recovery code. The backend
 * revokes every session of the reset account, but the form may have named
 * another account than this device's, and the answer names none. So this
 * device's own session is probed afterwards: only when the probe shows it
 * revoked are its access and refresh credentials cleared and a connected setup
 * dropped to `local_ready`, so the next connect forces a fresh login. A live
 * session, no stored session, or a probe that failed in transport leaves
 * everything as it was; a dead token kept that way is cleared by the next
 * authorized call's own 401 handling.
 *
 * Both servers hold the reset of an account with TOTP on unless `code`, a
 * current TOTP code, comes with it. A held reset (`pending`) changed nothing
 * yet: no session is probed or cleared, and the returned recovery code is
 * valid only once it takes effect. `code` is sent only when given: a server
 * that predates the held reset rejects a body field it does not know.
 */
export async function resetSyncAccountPassword(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  // `login` is what was typed to ask for the reset.
  input: { login: string; resetToken: string; newPassword: string; code?: string },
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<
  | {
      ok: true;
      recoveryCode: string;
      preferences: SyncPreferencesRecord;
      // True only when the reset revoked this device's own session and it
      // was cleared here.
      signedOut: boolean;
      // The reset revoked this device's session but the local clear failed
      // partway: whatever is left of it is dead.
      sessionRevoked?: true;
      // The reset waits; the old password and recovery code still stand.
      pending?: PendingPasswordReset;
    }
  | ({ ok: false; errorCode: ResetSyncPasswordErrorCode } & NotSent)
> {
  if (input.resetToken.trim().length === 0) {
    return { ok: false, errorCode: "reset_token_required" };
  }
  if (input.newPassword.length === 0) {
    return { ok: false, errorCode: "new_password_required" };
  }
  // The same rules as a change, before the single-use reset token is spent.
  // Ovumcy Cloud looks for the Account ID in any spelling, so both go in.
  const login = input.login.trim();
  const check = checkNewSyncPassword(input.newPassword, {
    signInNames:
      preferences.mode === "managed"
        ? [normalizeManagedAccountId(login) ?? login, login]
        : [login],
  });
  if (!check.ok) {
    return { ok: false, errorCode: check.errorCode };
  }

  const wipeEpoch = readSyncWipeEpoch();
  const sinceEstablish = readManagedEstablishCount();
  let recoveryCode: string;
  let ownSessionRevoked: boolean;
  const code = input.code?.trim() || undefined;
  if (code !== undefined && !isTOTPCodeFormat(code)) {
    return { ok: false, errorCode: "totp_invalid_code" };
  }
  const body = {
    resetToken: input.resetToken,
    newPassword: check.password,
    ...(code === undefined ? {} : { code }),
  };
  const held = async (heldCode: string, pending: PendingPasswordReset) => ({
    ok: true as const,
    recoveryCode: heldCode,
    // A Clear local data during the call leaves the wipe's preferences.
    preferences:
      readSyncWipeEpoch() === wipeEpoch
        ? preferences
        : ((await storage.readSyncPreferencesRecord().catch(() => null)) ??
          preferences),
    signedOut: false,
    pending,
  });
  if (preferences.mode === "managed") {
    const client = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const result = await client.resetPassword(body);
    if (!result.ok) {
      return {
        ok: false,
        errorCode: mapManagedResetPasswordError(result.errorCode),
        ...notSentOf(result),
      };
    }
    recoveryCode = result.result.recoveryCode;
    if (result.result.pending) {
      return held(recoveryCode, result.result.pending);
    }
    ownSessionRevoked = await isManagedSessionRevoked(
      secretStore,
      client,
      managedClientFactory,
    );
  } else {
    const normalizedEndpoint = normalizeSyncEndpoint(
      preferences.mode,
      preferences.endpointInput,
    );
    if (!normalizedEndpoint.ok) {
      return normalizedEndpoint;
    }
    const { baseURL } = normalizedEndpoint.endpoint;
    const client = apiClientFactory(baseURL);
    const result = await client.resetPassword(body);
    if (!result.ok) {
      return {
        ok: false,
        errorCode: mapCommunityResetPasswordError(result.errorCode),
        ...notSentOf(result),
      };
    }
    recoveryCode = result.result.recoveryCode;
    if (result.result.pending) {
      return held(recoveryCode, result.result.pending);
    }
    // A session stored since the reset began may be another server's: its token
    // is not sent to this one.
    ownSessionRevoked =
      readManagedEstablishCount() === sinceEstablish &&
      (await isCommunitySessionRevoked(secretStore, client, baseURL));
  }

  // A Clear local data during the reset already dropped the session and the
  // setup; writing the start-captured copies would put pre-wipe state back.
  // The server applied the reset, so its recovery code is still returned, with
  // the preferences the wipe left rather than the pre-wipe copy.
  const afterWipe = async () => ({
    ok: true as const,
    recoveryCode,
    preferences:
      (await storage.readSyncPreferencesRecord().catch(() => null)) ?? preferences,
    signedOut: false,
  });
  // A session established since the reset began is not the one it revoked.
  const keptOrWiped = () =>
    readSyncWipeEpoch() !== wipeEpoch || readManagedEstablishCount() !== sinceEstablish;
  if (!ownSessionRevoked) {
    return { ok: true, recoveryCode, preferences, signedOut: false };
  }
  if (keptOrWiped()) {
    return afterWipe();
  }

  // The shared sign-out: a managed reset also drops the session's cached
  // entitlement token and billing snapshot; a self-hosted reset ends only the
  // sync session and keeps a managed cloud session that is not its own.
  try {
    const storedPreferences =
      (await storage.readSyncPreferencesRecord().catch(() => null)) ??
      preferences;
    // A switch to the other sync mode since the reset began: the standing
    // session is not the one the reset revoked.
    if (keptOrWiped() || storedPreferences.mode !== preferences.mode) {
      return afterWipe();
    }
    const signedOut = await clearLocalSyncSessionSince(
      storage,
      secretStore,
      storedPreferences,
      sinceEstablish,
    );
    if (readSyncWipeEpoch() !== wipeEpoch) {
      return afterWipe();
    }
    return {
      ok: true,
      recoveryCode,
      preferences: signedOut.preferences,
      signedOut: signedOut.cleared,
    };
  } catch {
    // The code is never lost to a local failure; the revoked session fails
    // its next call and is cleared there.
    return { ok: true, recoveryCode, preferences, signedOut: false, sessionRevoked: true };
  }
}

// Revoked = the stored access token is refused and so is its refresh (the
// session wrapper clears the managed credentials and answers `session_expired`
// only then). A 200, possibly after a renewal, means another account was reset.
async function isManagedSessionRevoked(
  secretStore: SyncSecretStore,
  client: ManagedCloudAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory,
): Promise<boolean> {
  const secrets = await secretStore.readSyncSecrets();
  if (!secrets?.managedAuthSessionToken) {
    return false;
  }
  const probe = await callWithManagedSession(
    secretStore,
    (sessionToken) => client.getSession(sessionToken),
    { managedClientFactory },
  );
  return !probe.ok && probe.errorCode === "session_expired";
}

async function isCommunitySessionRevoked(
  secretStore: SyncSecretStore,
  client: SyncAPIClient,
  baseURL: string,
): Promise<boolean> {
  const sessionToken = readSessionTokenFor(await secretStore.readSyncSecrets(), baseURL);
  if (!sessionToken) {
    return false;
  }
  const probe = await client.getSession(sessionToken);
  return !probe.ok && probe.errorCode === "unauthorized";
}

/**
 * Whether a session read that just failed did so because the session is over.
 * For Ovumcy Cloud that read has already cleared the refused credentials; a
 * self-hosted server is asked once more. False when it is not known.
 */
export async function isSyncSessionOver(
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
): Promise<boolean> {
  const secrets = await secretStore.readSyncSecrets();
  if (preferences.mode === "managed") {
    return !secrets?.managedAuthSessionToken;
  }
  const baseURL = sessionAddressOf(preferences);
  if (!baseURL || !readSessionTokenFor(secrets, baseURL)) {
    return true;
  }
  return isCommunitySessionRevoked(secretStore, apiClientFactory(baseURL), baseURL);
}

/**
 * Rotates the account-level recovery code. Requires an authenticated session
 * and the current password as a re-confirmation step (defense against a
 * hijacked session silently rotating the code and locking the legitimate
 * owner out of the recovery surface). Ovumcy Cloud revokes every session and
 * refresh token of the account on a regeneration, this device's included, so
 * a managed success clears the local managed session and reports `signedOut`;
 * if that local clear fails the code is still returned, with `signedOut:
 * false`.
 *
 * A self-hosted server revokes every session too, but an older version of it
 * keeps them, and its answer does not say which it did. So a self-hosted
 * success leaves the session in place and hands back `endRevokedSession`,
 * which asks the server. It is a separate step because that question can run
 * into the request timeout: show the code first, then call it.
 *
 * `code` is the current TOTP code: both servers require it once the account
 * has two-factor on, because a recovery-code reset clears TOTP. It is sent
 * only when given — both servers reject a body field they do not know.
 */
export async function regenerateSyncAccountRecoveryCode(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  input: { currentPassword: string; code?: string },
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<
  | {
      ok: true;
      recoveryCode: string;
      preferences: SyncPreferencesRecord;
      // True only when the managed session the server revoked was cleared
      // from this device.
      signedOut: boolean;
      // The local clear of the revoked session failed partway.
      sessionRevoked?: true;
      // Self-hosted only. Null when the server still honours the session or
      // could not be asked; a dead session is then cleared by the next call
      // the server refuses.
      endRevokedSession?: () => Promise<RevokedSessionSignOut | null>;
    }
  | ({ ok: false; errorCode: RegenerateSyncRecoveryCodeErrorCode } & NotSent)
> {
  if (input.currentPassword.length === 0) {
    return { ok: false, errorCode: "current_password_required" };
  }

  const code = input.code?.trim();
  if (code === "") {
    return { ok: false, errorCode: "totp_code_required" };
  }
  if (code !== undefined && !isTOTPCodeFormat(code)) {
    return { ok: false, errorCode: "totp_invalid_code" };
  }
  const body =
    code === undefined
      ? { currentPassword: input.currentPassword }
      : { currentPassword: input.currentPassword, code };

  // Before the secrets are read: a sign-in or a wipe after this point means the
  // session on the device is no longer the one this call uses.
  const wipeEpoch = readSyncWipeEpoch();
  const sessionEpoch = readManagedEstablishCount();
  const secrets = await secretStore.readSyncSecrets();
  if (!secrets) {
    return { ok: false, errorCode: "not_connected" };
  }

  if (preferences.mode === "managed") {
    if (!secrets.managedAuthSessionToken) {
      return { ok: false, errorCode: "not_connected" };
    }
    const client = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const result = await callWithManagedSession(
      secretStore,
      (sessionToken) => client.regenerateRecoveryCode(sessionToken, body),
      { managedClientFactory },
    );
    if (!result.ok) {
      return {
        ok: false,
        errorCode: mapManagedRegenerateError(result.errorCode),
        ...notSentOf(result),
      };
    }
    return {
      ok: true,
      recoveryCode: result.result.recoveryCode,
      ...(await signOutRevokedSession(
        storage,
        secretStore,
        preferences,
        wipeEpoch,
        sessionEpoch,
      )),
    };
  }

  const normalizedEndpoint = normalizeSyncEndpoint(
    preferences.mode,
    preferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return normalizedEndpoint;
  }
  const { baseURL } = normalizedEndpoint.endpoint;
  const sessionToken = readSessionTokenFor(secrets, baseURL);
  if (!sessionToken) {
    return { ok: false, errorCode: "not_connected" };
  }
  const client = apiClientFactory(baseURL);
  const result = await client.regenerateRecoveryCode(
    sessionToken,
    body,
  );
  if (!result.ok) {
    return {
      ok: false,
      errorCode: mapCommunityRegenerateError(result.errorCode),
      ...notSentOf(result),
    };
  }
  return {
    ok: true,
    recoveryCode: result.result.recoveryCode,
    preferences,
    signedOut: false,
    endRevokedSession: async () => {
      const probe = await client.getSession(sessionToken);
      if (probe.ok || probe.errorCode !== "unauthorized") {
        return null;
      }
      return signOutRevokedSession(
        storage,
        secretStore,
        preferences,
        wipeEpoch,
        sessionEpoch,
      );
    },
  };
}

// "unauthorized" means the session ended and its credentials were cleared
// (`session_expired`); a 401 callWithManagedSession passes through kept them,
// so it reads as "generic": callers end the local session on "unauthorized".
type ManagedSessionCallErrorCode =
  | ManagedCloudAPIErrorCode
  | ManagedSessionCallFailure["errorCode"];

function mapManagedChangePasswordError(
  code: ManagedSessionCallErrorCode,
): ChangeSyncPasswordErrorCode {
  if (isSyncProofErrorCode(code)) return code;
  switch (code) {
    case "no_session":
      return "not_connected";
    case "session_expired":
      return "unauthorized";
    case "invalid_current_password":
    case "new_password_must_differ":
    case "weak_new_password":
    case "rate_limited":
    case "network_failed":
      return code;
    default:
      return "generic";
  }
}

function mapCommunityChangePasswordError(
  code: SyncAPIErrorCode,
): ChangeSyncPasswordErrorCode {
  if (isSyncProofErrorCode(code)) return code;
  switch (code) {
    case "invalid_current_password":
    case "new_password_must_differ":
    case "weak_new_password":
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_not_configured":
    case "unauthorized":
    case "rate_limited":
    case "network_failed":
      return code;
    default:
      return "generic";
  }
}

type RevokedSessionSignOut = {
  preferences: SyncPreferencesRecord;
  // True only when the revoked session was cleared from this device.
  signedOut: boolean;
  // The local clear of the revoked session failed partway.
  sessionRevoked?: true;
};

// Never throws: a local failure must not cost the caller a recovery code, and
// the revoked session fails its next call and is cleared there.
async function signOutRevokedSession(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  wipeEpoch: number,
  sessionEpoch: number,
): Promise<RevokedSessionSignOut> {
  if (readSyncWipeEpoch() !== wipeEpoch) {
    // A Clear local data during the call already dropped the session.
    return {
      preferences:
        (await storage.readSyncPreferencesRecord().catch(() => null)) ??
        preferences,
      signedOut: false,
    };
  }
  try {
    // The caller's copy dates from the screen load; a sync write since then
    // (a raised rollback floor) must survive the sign-out.
    const storedPreferences =
      (await storage.readSyncPreferencesRecord().catch(() => null)) ??
      preferences;
    if (storedPreferences.mode !== preferences.mode) {
      // A switch to the other sync mode since the call began: the standing
      // session is not the one the server revoked.
      return { preferences: storedPreferences, signedOut: false };
    }
    const signedOut = await clearLocalSyncSessionSince(
      storage,
      secretStore,
      storedPreferences,
      sessionEpoch,
    );
    return {
      preferences: signedOut.preferences,
      signedOut: signedOut.cleared,
    };
  } catch {
    return { preferences, signedOut: false, sessionRevoked: true };
  }
}

/**
 * Cancels the delayed recovery-code reset waiting on the signed-in account.
 * Both servers also replace the recovery code and revoke every session, this
 * device's included, so a success signs this device out. A self-hosted server
 * also demands the current TOTP `code` and returns the new recovery code;
 * Ovumcy Cloud takes only the password and does not show the new code
 * (`recoveryCode: null`).
 */
export async function cancelPendingPasswordReset(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  input: { currentPassword: string; code?: string },
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<
  | ({ ok: true; recoveryCode: string | null } & RevokedSessionSignOut)
  | { ok: false; errorCode: CancelPendingPasswordResetErrorCode }
> {
  const { currentPassword } = input;
  if (currentPassword.length === 0) {
    return { ok: false, errorCode: "current_password_required" };
  }
  const wipeEpoch = readSyncWipeEpoch();
  const sessionEpoch = readManagedEstablishCount();
  const secrets = await secretStore.readSyncSecrets();
  let recoveryCode: string | null = null;

  if (preferences.mode === "managed") {
    if (!secrets?.managedAuthSessionToken) {
      return { ok: false, errorCode: "not_connected" };
    }
    const client = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const result = await callWithManagedSession(
      secretStore,
      (sessionToken) =>
        client.cancelPendingPasswordReset(sessionToken, { currentPassword }),
      { managedClientFactory },
    );
    if (!result.ok) {
      return {
        ok: false,
        errorCode: mapManagedCancelPendingResetError(result.errorCode, result),
      };
    }
  } else {
    const code = input.code?.trim() ?? "";
    if (code.length === 0) {
      return { ok: false, errorCode: "totp_code_required" };
    }
    if (!isTOTPCodeFormat(code)) {
      return { ok: false, errorCode: "totp_invalid_code" };
    }
    const baseURL = sessionAddressOf(preferences);
    const sessionToken = readSessionTokenFor(secrets, baseURL);
    if (!baseURL || !sessionToken) {
      return { ok: false, errorCode: "not_connected" };
    }
    const client = apiClientFactory(baseURL);
    const result = await client.cancelPendingPasswordReset(sessionToken, {
      currentPassword,
      code,
    });
    if (!result.ok) {
      return {
        ok: false,
        errorCode: mapSentCancelError(result.errorCode, result),
      };
    }
    recoveryCode = result.recoveryCode;
  }

  return {
    ok: true,
    recoveryCode,
    ...(await signOutRevokedSession(
      storage,
      secretStore,
      preferences,
      wipeEpoch,
      sessionEpoch,
    )),
  };
}

function mapCancelPendingResetError(
  code: ManagedSessionCallErrorCode | SyncAPIErrorCode,
): CancelPendingPasswordResetErrorCode {
  switch (code) {
    case "invalid_current_password":
    case "no_pending_password_reset":
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_not_configured":
    case "rate_limited":
      return code;
    case "unauthorized":
      return "unauthorized";
    default:
      return "response_lost";
  }
}

function mapSentCancelError(
  code: ManagedCloudAPIErrorCode | SyncAPIErrorCode,
  { notSent }: NotSent,
): CancelPendingPasswordResetErrorCode {
  // The server has seen this cancel before, so it may have carried it out.
  if (code === "proof_used") return "response_lost";
  if (isSyncProofErrorCode(code)) return code;
  const mapped = mapCancelPendingResetError(code);
  return notSent && mapped === "response_lost" ? "generic" : mapped;
}

function mapManagedCancelPendingResetError(
  code: ManagedSessionCallErrorCode,
  failure: NotSent,
): CancelPendingPasswordResetErrorCode {
  switch (code) {
    case "no_session":
      return "not_connected";
    case "session_expired":
      return "unauthorized";
    case "unauthorized":
      // Passed through with the credentials kept: the session still stands.
      return "generic";
    default:
      return mapSentCancelError(code, failure);
  }
}

function mapManagedForgotPasswordError(
  code: ManagedCloudAPIErrorCode,
): RequestSyncPasswordResetErrorCode {
  switch (code) {
    case "invalid_recovery_credentials":
    case "rate_limited":
    case "network_failed":
      return code;
    default:
      return "generic";
  }
}

function mapCommunityForgotPasswordError(
  code: SyncAPIErrorCode,
): RequestSyncPasswordResetErrorCode {
  switch (code) {
    case "invalid_recovery_credentials":
    case "rate_limited":
    case "network_failed":
      return code;
    default:
      return "generic";
  }
}

function mapManagedResetPasswordError(
  code: ManagedCloudAPIErrorCode,
): ResetSyncPasswordErrorCode {
  if (isSyncProofErrorCode(code)) return code;
  switch (code) {
    case "invalid_reset_token":
    case "weak_new_password":
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_not_configured":
    case "rate_limited":
    case "network_failed":
      return code;
    default:
      return "generic";
  }
}

function mapCommunityResetPasswordError(
  code: SyncAPIErrorCode,
): ResetSyncPasswordErrorCode {
  if (isSyncProofErrorCode(code)) return code;
  switch (code) {
    case "invalid_reset_token":
    case "weak_new_password":
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_not_configured":
    case "rate_limited":
    case "network_failed":
      return code;
    default:
      return "generic";
  }
}

function mapManagedRegenerateError(
  code: ManagedSessionCallErrorCode,
): RegenerateSyncRecoveryCodeErrorCode {
  if (isSyncProofErrorCode(code)) return code;
  switch (code) {
    case "no_session":
      return "not_connected";
    case "session_expired":
      return "unauthorized";
    case "invalid_current_password":
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_not_configured":
    case "totp_secret_failed":
    case "rate_limited":
    case "network_failed":
      return code;
    default:
      return "generic";
  }
}

function mapCommunityRegenerateError(
  code: SyncAPIErrorCode,
): RegenerateSyncRecoveryCodeErrorCode {
  if (isSyncProofErrorCode(code)) return code;
  switch (code) {
    case "recovery_code_changed":
    case "invalid_current_password":
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_not_configured":
    case "totp_secret_failed":
    case "unauthorized":
    case "rate_limited":
    case "network_failed":
      return code;
    default:
      return "generic";
  }
}
