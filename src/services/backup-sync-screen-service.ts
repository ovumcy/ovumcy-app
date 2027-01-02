import type { AcceptedPassword } from "../security/opaque-password-rules";
import type { SyncSecretStore } from "../security/sync-secret-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { readManagedEstablishCount } from "../sync/managed-session-refresh-service";
import {
  adoptCurrentRecoveryPhrase,
  answerForOpenPhrase,
  changeSignedRecoveryPhrase,
  clearLocalSyncSessionSince,
  connectSyncAccount,
  disconnectSyncAccount,
  finalizeSyncRecoveryAfterTOTP,
  finalizeSyncSessionAfterTOTP,
  keepPhraseNewsTold,
  makeFirstRecoveryPhrase,
  persistGuestPartnerSession,
  readSignedDevices,
  readSyncDeviceCode,
  readUntoldPhraseNews,
  recoverSyncAccess,
  removeSignedDevice,
  removeSyncDevice,
  restartSignedState,
  runSyncRestore,
  runSyncUpload,
  sendOwnRecoveryPackage,
  upgradeGuestPartnerAccount,
  type AccountKeyReplacementGuard,
  type AdoptCurrentRecoveryPhraseResult,
  type RestoreOlderBackupGuard,
  type StateJoinOptions,
  type SyncConnectErrorCode,
  type SyncRecoverErrorCode,
  type SyncRemoteSignOut,
  type SyncRunErrorCode,
  type UpgradeGuestPartnerAccountErrorCode,
  type UploadOverBackupGuard,
} from "../sync/sync-client-service";
import type { DeviceCodeResult } from "../sync/sync-state-code-run";
import { isGuestPartnerAccount } from "./backup-sync-view-service";
import type { JoinedAccount } from "../sync/sync-state-join-run";
import type { PhraseNews } from "../sync/sync-state-phrase-news";
import type { PhraseQuestions } from "../sync/sync-state-phrase-run";
import type {
  AskAboutCopy,
  AskAboutRemoval,
  AskBeforePhraseChange,
} from "../sync/sync-state-remove-run";
import type { AskBeforeRestart } from "../sync/sync-state-restart-run";
import type { SyncRecoveryKeyStepUp } from "../sync/sync-api-client";
import { countConfirmedPhraseDrops } from "../sync/confirmed-phrase-keys";
import { PROTOCOL_V2_ENABLED } from "../sync/protocol-v2-switch";
import { loadStatePhrase } from "../sync/sync-state-load";
import type { SyncSecretsStart } from "../sync/sync-secrets-start";
import { readSyncWipeEpoch } from "../sync/sync-wipe-epoch";
import type {
  SyncCapabilityDocument,
  SyncPreferencesRecord,
  ToldPhrase,
} from "../sync/sync-contract";
import type {
  ManagedCloudAPIErrorCode,
  ManagedCloudPartnerAccessGrant,
} from "../sync/managed-cloud-api-client";
import { holdsSessionFor } from "../sync/sync-session-token";
import {
  completeTOTPChallenge,
  type CompleteTOTPChallengeErrorCode,
} from "../sync/sync-totp-service";
import {
  prepareSyncSetup,
  saveSyncPreferencesDraft,
  syncDraftClearsStoredSecrets,
  type PrepareSyncSetupErrorCode,
  type SaveSyncPreferencesDraftErrorCode,
  type SaveSyncPreferencesDraftOptions,
} from "../sync/sync-setup-service";
import { handOffCloudPurchases } from "./cloud-purchase-handoff-service";
import {
  isDataSharingConsentCurrent,
  resolveSyncConsentPurpose,
} from "./data-sharing-consent-service";
import { loadLocalExportState } from "./export-service";
import {
  acceptManagedPartnerInviteAsGuest,
  spendGuestAcceptRetryKey,
} from "./managed-partner-access-service";
import { loadManagedBillingSnapshot } from "./managed-premium-features-service";
import { loadSettingsScreenState } from "./settings-state-service";
import {
  createEmptySettingsManagedPremiumAccess,
  createLoadedSettingsState,
  mapBillingSnapshotToManagedPremiumAccess,
  type LoadedSettingsState,
  type SettingsManagedPremiumAccess,
} from "./settings-view-service";

type SyncConnectScreenErrorCode = SyncConnectErrorCode;
type SyncRecoverScreenErrorCode = SyncRecoverErrorCode;
// restore_incomplete: the upload refused (sync_not_prepared) because a sync
// restore stopped partway; the screen names that instead of "prepare sync".
// consent_required: no current data-sharing consent for the sync destination;
// nothing was sent.
type SyncRunScreenErrorCode =
  | SyncRunErrorCode
  | "restore_incomplete"
  | "consent_required";

// After a managed connect (register/login/TOTP finalisation) the cloud plan
// status must be re-fetched from the billing snapshot. Reusing the pre-connect
// managedPremiumAccess leaves planStatus stuck at "unknown", which renders the
// cloud-plan step as "could not confirm" and keeps sync locked until the screen
// is reopened. For self-hosted mode loadManagedBillingSnapshot returns null and
// the prior access value is preserved.
async function resolveManagedPremiumAccessAfterConnect(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  fallback: SettingsManagedPremiumAccess,
): Promise<SettingsManagedPremiumAccess> {
  // Before the plan is read, so the snapshot below already answers for it.
  await handOffOwedPurchasesAfterSignIn(storage, secretStore, preferences);
  // The plan status decides whether sync upload/restore are offered — a
  // server-checked path — so it is read live-only, never from the cache.
  const billingSnapshot = await loadManagedBillingSnapshot(
    storage,
    secretStore,
    preferences.mode,
    undefined,
    new Date(),
    { liveOnly: true },
  );
  if (!billingSnapshot) {
    return fallback;
  }
  return mapBillingSnapshotToManagedPremiumAccess(billingSnapshot);
}

export async function prepareBackupSyncSetup(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  now: Date,
): Promise<
  | {
      ok: true;
      state: LoadedSettingsState;
      recoveryPhrase: string;
      regenerated: boolean;
    }
  | {
      ok: false;
      errorCode: PrepareSyncSetupErrorCode;
    }
> {
  const regenerated = currentState.hasStoredSyncSecrets;
  const result = await prepareSyncSetup(
    storage,
    secretStore,
    currentState.syncPreferences,
    now,
    currentState.hasSyncSession,
  );
  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      currentState.profile,
      result.preferences,
      true,
      result.retainsSession,
      currentState.symptomRecords,
      currentState.exportState,
      result.preferences,
      null,
      currentState.managedPremiumAccess,
    ),
    recoveryPhrase: result.recoveryPhrase,
    regenerated,
  };
}

// The draft on screen would remove this device's sync keys when saved: the
// caller must confirm + pass device auth before saving with allowStoredSecretReset.
export function backupSyncDraftClearsStoredSecrets(
  currentState: LoadedSettingsState,
): boolean {
  return syncDraftClearsStoredSecrets(
    currentState.savedSyncPreferences,
    currentState.syncPreferences,
    currentState.hasStoredSyncSecrets,
  );
}


export async function saveBackupSyncDraft(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  options: SaveSyncPreferencesDraftOptions = {},
): Promise<
  | {
      ok: true;
      state: LoadedSettingsState;
    }
  | {
      ok: false;
      errorCode: SaveSyncPreferencesDraftErrorCode;
    }
> {
  const result = await saveSyncPreferencesDraft(
    storage,
    secretStore,
    currentState.savedSyncPreferences,
    currentState.syncPreferences,
    currentState.hasStoredSyncSecrets,
    options,
  );
  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    state: createLoadedSettingsState(
      currentState.profile,
      result.preferences,
      result.hasStoredSecrets,
      currentState.hasSyncSession && result.hasStoredSecrets,
      currentState.symptomRecords,
      currentState.exportState,
      result.preferences,
      null,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function connectBackupSyncAccount(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  credentials: { login: string; password: string },
  mode: "register" | "login",
  now: Date,
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
): Promise<
  | {
      ok: true;
      state: LoadedSettingsState;
      connected: boolean;
      // recoveryCode is the plaintext account-level recovery code returned
      // exactly once at register. Undefined on login. Callers must surface it
      // immediately to the owner — the server never reissues the same code.
      recoveryCode?: string;
      // The managed Account ID generated with that recovery code; shown with
      // it once and never stored.
      accountLogin?: string;
      // The sign-in reached another account and replaced the sync key; the
      // screen offers the gated reveal of its phrase.
      accountKeyReset?: true;
    }
  | {
      // The password verified but the account has TOTP enabled. No session
      // is held yet. The caller must drive the challenge UI, call
      // `completeTOTPChallenge`, and then finalise the connection with the
      // returned session token. Until that happens, no secrets are persisted.
      ok: true;
      totpChallengeRequired: true;
      challengeID: string;
      challengeExpiresAt: string;
      preferences: SyncPreferencesRecord;
      accountID: string;
      start: SyncSecretsStart;
    }
  | {
      ok: false;
      errorCode: SyncConnectScreenErrorCode;
      // The only copy of a code issued by a register whose later steps failed.
      recoveryCode?: string;
      accountLogin?: string;
      retryAfterSeconds?: number;
    }
> {
  const result = await connectSyncAccount(
    storage,
    secretStore,
    currentState.savedSyncPreferences,
    credentials,
    mode,
    now,
    undefined,
    undefined,
    accountKeyReplacementGuard,
  );
  if (!result.ok) {
    return result;
  }

  if ("totpChallengeRequired" in result) {
    return {
      ok: true,
      totpChallengeRequired: true,
      challengeID: result.challengeID,
      challengeExpiresAt: result.challengeExpiresAt,
      preferences: result.preferences,
      accountID: result.accountID,
      start: result.start,
    };
  }

  const managedPremiumAccess = await resolveManagedPremiumAccessAfterConnect(
    storage,
    secretStore,
    result.preferences,
    currentState.managedPremiumAccess,
  );

  const success: {
    ok: true;
    state: LoadedSettingsState;
    connected: boolean;
    recoveryCode?: string;
    accountLogin?: string;
    accountKeyReset?: true;
  } = {
    ok: true,
    connected: true,
    state: createLoadedSettingsState(
      currentState.profile,
      result.preferences,
      currentState.hasStoredSyncSecrets,
      true,
      currentState.symptomRecords,
      currentState.exportState,
      result.preferences,
      result.capabilities,
      managedPremiumAccess,
    ),
  };
  if (result.recoveryCode) {
    success.recoveryCode = result.recoveryCode;
  }
  if (result.accountLogin) {
    success.accountLogin = result.accountLogin;
  }
  if (result.accountKeyReset) {
    success.accountKeyReset = true;
  }
  return success;
}

/**
 * acceptBackupSyncPartnerInviteAsGuest redeems a pending partner invite
 * through the unauthenticated guest endpoint and, on success, persists the
 * returned session exactly the way `connectBackupSyncAccount` persists a
 * normal managed register/login (`persistGuestPartnerSession` mirrors the
 * managed branch of `connectSyncAccount`) and refreshes the managed-plan
 * status the same way. The caller (the partner-access screen hook) is
 * responsible for the rest of the shared post-accept path — partner-share key
 * derivation/rotation and pending-invite-buffer clearing — via the SAME
 * `storeAcceptedManagedPartnerGrantKey` the logged-in accept flow already
 * uses; this function stays scoped to "redeem the invite + persist the
 * session" so that shared path is never duplicated.
 */
export function acceptBackupSyncPartnerInviteAsGuest(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  inviteToken: string,
  now: Date,
): Promise<GuestAcceptAndPersistOutcome> {
  // The retry key outlives the exchange until the session is persisted, so a
  // second accept of the same invite meanwhile would resend it and revoke the
  // session the first one is storing: it shares the first one's outcome.
  const inFlight = inFlightGuestAcceptsAndPersists.get(inviteToken);
  if (inFlight) {
    return inFlight;
  }
  const outcome = acceptAndPersistGuestPartnerSession(
    storage,
    secretStore,
    currentState,
    inviteToken,
    now,
  ).finally(() => {
    inFlightGuestAcceptsAndPersists.delete(inviteToken);
  });
  inFlightGuestAcceptsAndPersists.set(inviteToken, outcome);
  return outcome;
}

type GuestAcceptAndPersistOutcome =
  | {
      ok: true;
      state: LoadedSettingsState;
      grant: ManagedCloudPartnerAccessGrant;
    }
  | {
      ok: false;
      // sync_not_prepared: a local wipe landed, or a managed session
      // appeared, while the accept was in flight.
      errorCode: ManagedCloudAPIErrorCode | "sync_not_prepared";
    };

const inFlightGuestAcceptsAndPersists = new Map<
  string,
  Promise<GuestAcceptAndPersistOutcome>
>();

async function acceptAndPersistGuestPartnerSession(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  inviteToken: string,
  now: Date,
): Promise<GuestAcceptAndPersistOutcome> {
  const wipeEpoch = readSyncWipeEpoch();
  const sessionTokenAtStart =
    (await secretStore.readSyncSecrets())?.managedAuthSessionToken ?? null;
  const acceptResult = await acceptManagedPartnerInviteAsGuest(inviteToken);
  if (!acceptResult.ok) {
    return acceptResult;
  }

  const persisted = await persistGuestPartnerSession(
    storage,
    secretStore,
    currentState.savedSyncPreferences,
    {
      sessionToken: acceptResult.value.sessionToken,
      sessionExpiresAt: acceptResult.value.sessionExpiresAt,
      ...(acceptResult.value.refreshToken && acceptResult.value.refreshTokenExpiresAt
        ? {
            refreshToken: acceptResult.value.refreshToken,
            refreshTokenExpiresAt: acceptResult.value.refreshTokenExpiresAt,
          }
        : {}),
    },
    now,
    wipeEpoch,
    sessionTokenAtStart,
  );
  if (!persisted.ok) {
    return persisted;
  }
  spendGuestAcceptRetryKey(inviteToken);

  const managedPremiumAccess = await resolveManagedPremiumAccessAfterConnect(
    storage,
    secretStore,
    persisted.preferences,
    currentState.managedPremiumAccess,
  );

  return {
    ok: true,
    grant: acceptResult.value.grant,
    state: createLoadedSettingsState(
      currentState.profile,
      persisted.preferences,
      true,
      true,
      currentState.symptomRecords,
      currentState.exportState,
      persisted.preferences,
      persisted.capabilities,
      managedPremiumAccess,
    ),
  };
}

/**
 * upgradeBackupSyncGuestAccount wraps `upgradeGuestPartnerAccount` for the
 * screen: it always rebuilds `state` from the returned preferences, whether
 * the call succeeded or failed, because a failure can still legitimately
 * change local state (the `account_not_guest` race clears the local guest
 * marker exactly like success does — see `upgradeGuestPartnerAccount`). This
 * lets the caller apply `result.state` unconditionally and the "Keep your
 * access" affordance disappears the instant either outcome lands, without a
 * special case for that one error code.
 */
export async function upgradeBackupSyncGuestAccount(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  input: { password: AcceptedPassword },
  now: Date,
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
): Promise<
  | {
      ok: true;
      state: LoadedSettingsState;
      login: string;
      recoveryCode: string;
      accountKeyReset?: true;
    }
  | {
      ok: false;
      errorCode: UpgradeGuestPartnerAccountErrorCode;
      state: LoadedSettingsState;
      accountKeyReset?: true;
    }
> {
  const result = await upgradeGuestPartnerAccount(
    storage,
    secretStore,
    currentState.savedSyncPreferences,
    input,
    undefined,
    now,
    accountKeyReplacementGuard,
  );

  const nextState = createLoadedSettingsState(
    currentState.profile,
    result.preferences,
    currentState.hasStoredSyncSecrets,
    // "unauthorized" arrives only once the managed session has ended and its
    // credentials were cleared.
    currentState.hasSyncSession &&
      (result.ok || result.errorCode !== "unauthorized"),
    currentState.symptomRecords,
    currentState.exportState,
    result.preferences,
    currentState.syncCapabilities,
    currentState.managedPremiumAccess,
  );

  if (!result.ok) {
    return {
      ok: false,
      errorCode: result.errorCode,
      state: nextState,
      ...(result.accountKeyReset ? { accountKeyReset: true as const } : {}),
    };
  }

  return {
    ok: true,
    state: nextState,
    login: result.login,
    recoveryCode: result.recoveryCode,
    ...(result.accountKeyReset ? { accountKeyReset: true as const } : {}),
  };
}

/**
 * completeBackupSyncTOTPChallenge consumes the pending TOTP challenge issued
 * by `connectBackupSyncAccount` and finalises the sync setup with the freshly
 * issued session token. The challenge id travels via screen state only — it
 * is never persisted.
 *
 * The error surface keeps the TOTP-specific distinctions
 * (`totp_invalid_code` is retryable in place; `totp_challenge_invalid` means
 * the caller must restart from `connectBackupSyncAccount`) but collapses any
 * finalisation failure into the broader `SyncConnectScreenErrorCode` so the
 * UI can reuse the existing connect-error strings. `challengeSpent` marks a
 * finalisation failure after the code was accepted: the challenge is gone,
 * so the caller restarts from `connectBackupSyncAccount`.
 */
export async function completeBackupSyncTOTPChallenge(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  preferences: SyncPreferencesRecord,
  input: { challengeID: string; code: string; start: SyncSecretsStart },
  now: Date,
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
): Promise<
  | {
      ok: true;
      state: LoadedSettingsState;
      connected: boolean;
      accountKeyReset?: true;
    }
  | {
      ok: false;
      errorCode: CompleteTOTPChallengeErrorCode | SyncConnectScreenErrorCode;
      challengeSpent?: true;
      retryAfterSeconds?: number;
    }
> {
  const challengeResult = await completeTOTPChallenge(preferences, {
    challengeID: input.challengeID,
    code: input.code,
  });
  if (!challengeResult.ok) {
    return challengeResult;
  }

  const finalizeResult = await finalizeSyncSessionAfterTOTP(
    storage,
    secretStore,
    preferences,
    {
      sessionToken: challengeResult.auth.sessionToken,
      start: input.start,
      sessionExpiresAt: challengeResult.auth.sessionExpiresAt,
      accountID: challengeResult.auth.accountID,
      ...(challengeResult.auth.refreshToken
        ? {
            refreshToken: challengeResult.auth.refreshToken,
            refreshTokenExpiresAt: challengeResult.auth.refreshTokenExpiresAt,
          }
        : {}),
    },
    undefined,
    undefined,
    now,
    accountKeyReplacementGuard,
  );
  if (!finalizeResult.ok) {
    return { ...finalizeResult, challengeSpent: true };
  }

  const managedPremiumAccess = await resolveManagedPremiumAccessAfterConnect(
    storage,
    secretStore,
    finalizeResult.preferences,
    currentState.managedPremiumAccess,
  );

  return {
    ok: true,
    connected: true,
    state: createLoadedSettingsState(
      currentState.profile,
      finalizeResult.preferences,
      currentState.hasStoredSyncSecrets,
      true,
      currentState.symptomRecords,
      currentState.exportState,
      finalizeResult.preferences,
      finalizeResult.capabilities,
      managedPremiumAccess,
    ),
    ...(finalizeResult.accountKeyReset ? { accountKeyReset: true as const } : {}),
  };
}

export async function recoverBackupSyncAccess(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  credentials: { login: string; password: string },
  recoveryPhrase: string,
  now: Date,
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
  join?: StateJoinOptions,
): Promise<
  | RecoveredScreen
  | {
      ok: true;
      totpChallengeRequired: true;
      challengeID: string;
      challengeExpiresAt: string;
      start: SyncSecretsStart;
    }
  | UnrecoveredScreen
> {
  const result = await recoverSyncAccess(
    storage,
    secretStore,
    currentState.savedSyncPreferences,
    credentials,
    recoveryPhrase,
    now,
    undefined,
    undefined,
    accountKeyReplacementGuard,
    join,
  );
  return "totpChallengeRequired" in result
    ? result
    : showRecovery(storage, secretStore, currentState, result, now);
}

type RecoveredScreen = {
  ok: true;
  state: LoadedSettingsState;
  // Set by a join under protocol v2, for the screen to say how it ended.
  joinedAccount?: JoinedAccount;
};

type UnrecoveredScreen = {
  ok: false;
  errorCode: SyncRecoverScreenErrorCode;
  retryAfterSeconds?: number;
  deviceName?: string;
  // The device is signed in all the same: show this state beside the error.
  state?: LoadedSettingsState;
};

async function showRecovery(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  result: Exclude<
    Awaited<ReturnType<typeof recoverSyncAccess>>,
    { totpChallengeRequired: true }
  >,
  now: Date,
): Promise<RecoveredScreen | UnrecoveredScreen> {
  const stored = result.ok ? result : result.signedIn;
  if (stored) {
    await handOffOwedPurchasesAfterSignIn(storage, secretStore, stored.preferences);
  }
  if (!result.ok) {
    const { signedIn, ...failure } = result;
    return signedIn
      ? {
          ...failure,
          state: await readStateAfterJoin(storage, secretStore, currentState, signedIn.capabilities, now),
        }
      : failure;
  }
  const { joinedAccount } = result;
  return joinedAccount
    ? {
        ok: true,
        state: await readStateAfterJoin(storage, secretStore, currentState, result.capabilities, now),
        joinedAccount,
      }
    : { ok: true, state: buildRecoveredSettingsState(currentState, result) };
}

/**
 * A join can have replaced the diary, and the profile with it, as a restore does. One
 * that stopped can have done so because of a sign-out, so all of it is read again.
 */
async function readStateAfterJoin(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  capabilities: SyncCapabilityDocument | null,
  now: Date,
): Promise<LoadedSettingsState> {
  const profile = await storage.readProfileRecord();
  const symptomRecords = await storage.listSymptomRecords();
  const { state: exportState } = await loadLocalExportState(storage, now);
  const preferences = await storage.readSyncPreferencesRecord();
  const secrets = await secretStore.readSyncSecrets();
  return createLoadedSettingsState(
    profile,
    preferences,
    secrets !== null,
    holdsSessionFor(secrets, preferences),
    symptomRecords,
    exportState,
    preferences,
    capabilities,
    currentState.managedPremiumAccess,
  );
}

/**
 * completeBackupSyncRecoveryTOTPChallenge consumes the TOTP challenge
 * `recoverBackupSyncAccess` returned, then finishes the recovery with the
 * issued session (and, on managed, its refresh pair). The challenge id and the phrase travel via
 * screen state only — neither is persisted. `totp_challenge_invalid` means
 * the caller restarts from `recoverBackupSyncAccess`, and so does
 * `challengeSpent`: the code was accepted, so the challenge is gone, but the
 * recovery after it failed.
 */
export async function completeBackupSyncRecoveryTOTPChallenge(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  preferences: SyncPreferencesRecord,
  input: {
    challengeID: string;
    code: string;
    recoveryPhrase: string;
    start: SyncSecretsStart;
  },
  now: Date,
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
  join?: StateJoinOptions,
): Promise<
  | RecoveredScreen
  | (Omit<UnrecoveredScreen, "errorCode"> & {
      errorCode: CompleteTOTPChallengeErrorCode | SyncRecoverScreenErrorCode;
      challengeSpent?: true;
    })
> {
  const challengeResult = await completeTOTPChallenge(preferences, {
    challengeID: input.challengeID,
    code: input.code,
  });
  if (!challengeResult.ok) {
    return challengeResult;
  }

  const result = await finalizeSyncRecoveryAfterTOTP(
    storage,
    secretStore,
    preferences,
    {
      sessionToken: challengeResult.auth.sessionToken,
      recoveryPhrase: input.recoveryPhrase,
      start: input.start,
      sessionExpiresAt: challengeResult.auth.sessionExpiresAt,
      accountID: challengeResult.auth.accountID,
      ...(challengeResult.auth.refreshToken
        ? {
            refreshToken: challengeResult.auth.refreshToken,
            refreshTokenExpiresAt: challengeResult.auth.refreshTokenExpiresAt,
          }
        : {}),
    },
    now,
    undefined,
    undefined,
    accountKeyReplacementGuard,
    join,
  );
  const shown = await showRecovery(storage, secretStore, currentState, result, now);
  return shown.ok ? shown : { ...shown, challengeSpent: true };
}

// A managed sign-in (connect or recovery) hands over any store purchase still
// owed at once, whatever pause the launch check holds. Never throws.
async function handOffOwedPurchasesAfterSignIn(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
): Promise<void> {
  if (preferences.mode === "managed") {
    await handOffCloudPurchases({ storage, secretStore });
  }
}

/**
 * Gives the signed-in device its account's current key after the recovery
 * phrase changed elsewhere. Reaches the server only with a current consent for
 * the destination, like an upload.
 */
export async function adoptBackupSyncRecoveryPhrase(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  recoveryPhrase: string,
  isStillWanted: () => boolean,
  accountKeyReplacementGuard: AccountKeyReplacementGuard,
  join?: StateJoinOptions,
): Promise<
  // With `state` the device joined the account's list, or is signed in to it all the same.
  | (AdoptCurrentRecoveryPhraseResult & { state?: LoadedSettingsState })
  | { ok: false; errorCode: "consent_required"; retryAfterSeconds?: undefined; state?: undefined }
> {
  if (
    !isDataSharingConsentCurrent(
      await storage.readSyncPreferencesRecord(),
      resolveSyncConsentPurpose(currentState.savedSyncPreferences.mode),
    )
  ) {
    return { ok: false, errorCode: "consent_required" };
  }
  const result = await adoptCurrentRecoveryPhrase(
    storage,
    secretStore,
    currentState.savedSyncPreferences,
    recoveryPhrase,
    isStillWanted,
    accountKeyReplacementGuard,
    undefined,
    undefined,
    join,
  );
  // A joined account has its first backup, which is all that the keys would serve.
  if (result.ok && !result.joinedAccount) {
    // Without it the first backup under protocol v2 asks for the phrase.
    await confirmBackupSyncRecoveryPhrase(secretStore, recoveryPhrase).catch(() => undefined);
  }
  if (result.ok ? !result.joinedAccount : !result.signedIn) {
    return result;
  }
  const { syncCapabilities } = currentState;
  return {
    ...result,
    state: await readStateAfterJoin(storage, secretStore, currentState, syncCapabilities, new Date()),
  };
}

/**
 * Keeps the keys of a phrase the person wrote down or entered for the first backup
 * under protocol v2. With the switch off nothing is read or kept.
 */
export async function confirmBackupSyncRecoveryPhrase(
  secretStore: SyncSecretStore,
  recoveryPhrase: string,
): Promise<"confirmed" | "wrong_phrase" | "not_prepared"> {
  if (!PROTOCOL_V2_ENABLED) {
    return "not_prepared";
  }
  const dropsAtStart = countConfirmedPhraseDrops();
  const { confirmRecoveryPhrase } = await loadStatePhrase();
  return confirmRecoveryPhrase(secretStore, recoveryPhrase, dropsAtStart);
}

/**
 * Whether the screen offers the code of this device and the signed list of devices: only
 * a device in a list has them.
 */
export function offersBackupSyncDeviceCode({
  hasStoredSyncSecrets,
  hasSyncSession,
  savedSyncPreferences,
}: LoadedSettingsState): boolean {
  return (
    PROTOCOL_V2_ENABLED &&
    hasStoredSyncSecrets &&
    hasSyncSession &&
    !isGuestPartnerAccount(savedSyncPreferences)
  );
}

/** The code by which a device that joins the account keeps this one. A new one each time. */
export async function readBackupSyncDeviceCode(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  isScreenOpen: () => boolean,
): Promise<DeviceCodeResult> {
  return PROTOCOL_V2_ENABLED
    ? readSyncDeviceCode(storage, secretStore, currentState.savedSyncPreferences, { isScreenOpen })
    : { ok: false, errorCode: "sync_not_available_yet" };
}

/**
 * The signed list of the account's devices, a removal from it, and the answer for a
 * phrase that a removed device had set. The questions come from the run, and nothing is
 * sent without their answers.
 */
export function openBackupSyncSignedDevices(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  isScreenOpen: () => boolean,
) {
  const preferences = currentState.savedSyncPreferences;
  const source = { storage, secretStore, preferences, stateRun: { isScreenOpen } };
  return {
    read: () => readSignedDevices(source),
    remove: (
      deviceID: string,
      now: Date,
      questions: {
        askAboutRemoval: AskAboutRemoval;
        askAboutCopy: AskAboutCopy;
        phraseQuestions: PhraseQuestions;
      },
    ) => removeSignedDevice({ ...source, deviceID, now, ...questions }),
    /** Sets another recovery phrase, or finishes a change of it that still waits. */
    changePhrase: (
      now: Date,
      questions: {
        askBeforePhraseChange: AskBeforePhraseChange;
        askAboutCopy: AskAboutCopy;
        phraseQuestions: PhraseQuestions;
      },
    ) => changeSignedRecoveryPhrase({ ...source, now, ...questions }),
    /** Brings the backup back or starts over. What is there decides which. */
    restart: (
      now: Date,
      questions: { askBeforeRestart: AskBeforeRestart; phraseQuestions: PhraseQuestions },
    ) => restartSignedState({ ...source, now, ...questions }),
    /** Another phrase while the account has no backup: nothing is sent. */
    makeFirstPhrase: (showNewPhrase: PhraseQuestions["showNewPhrase"]) =>
      makeFirstRecoveryPhrase({ ...source, showNewPhrase }),
    /** Only once the person has read it. */
    keepPhraseNewsTold: (told: ToldPhrase) => keepPhraseNewsTold(source, told),
    answerForPhrase: (recoveryPhrase: string, setItMyself: boolean) =>
      answerForOpenPhrase({ ...source, recoveryPhrase, setItMyself }),
    /** Sends the key by which the phrase opens the backup from this device, once. */
    sendPhraseKey: () => sendOwnRecoveryPackage(source),
    /** Ends the sign-in of a device that has left the list. It changes no key. */
    endSession: (deviceID: string, stepUp: SyncRecoveryKeyStepUp) =>
      removeSyncDevice(storage, secretStore, preferences, deviceID, stepUp),
    /** Whether the diary here has a day in it. One that cannot be read counts as empty. */
    hasEntries: async () =>
      (await storage.readDayLogSummary().catch(() => ({ hasData: false }))).hasData,
  };
}

export type BackupSyncSignedDevices = ReturnType<typeof openBackupSyncSignedDevices>;

/** What this device knows of its recovery phrase and has not told yet. No server is asked. */
export function readBackupSyncPhraseNews(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
): Promise<PhraseNews | null> {
  return readUntoldPhraseNews({ storage, secretStore });
}

function buildRecoveredSettingsState(
  currentState: LoadedSettingsState,
  result: {
    preferences: SyncPreferencesRecord;
    capabilities: SyncCapabilityDocument;
  },
): LoadedSettingsState {
  return createLoadedSettingsState(
    currentState.profile,
    result.preferences,
    true,
    true,
    currentState.symptomRecords,
    currentState.exportState,
    result.preferences,
    result.capabilities,
    currentState.managedPremiumAccess,
  );
}

export async function uploadBackupSyncSnapshot(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  now: Date,
  // The controller supplies the destructive-confirm bridge; the decision of
  // WHEN to ask stays in runSyncUpload's policy (fresh install over an
  // existing remote backup). Absent guard = fail closed (never overwrite).
  uploadOverBackupGuard?: UploadOverBackupGuard,
  recoveryKeyStepUp?: SyncRecoveryKeyStepUp,
  isScreenOpen?: () => boolean,
): Promise<
  | {
      ok: true;
      state: LoadedSettingsState;
      hasReturnedPackage?: boolean | null | undefined;
      phraseNews?: PhraseNews | null | undefined;
    }
  | {
      ok: false;
      errorCode: SyncRunScreenErrorCode;
      retryAfterSeconds?: number;
      deviceName?: string;
    }
> {
  // SF-0031: the service refuses to start an upload without a current
  // consent for the destination, whichever caller reaches it; the screen's
  // prompt stays the way the user gives it.
  if (
    !isDataSharingConsentCurrent(
      await storage.readSyncPreferencesRecord(),
      resolveSyncConsentPurpose(currentState.savedSyncPreferences.mode),
    )
  ) {
    return { ok: false, errorCode: "consent_required" };
  }
  const result = await runSyncUpload(
    storage,
    secretStore,
    currentState.savedSyncPreferences,
    now,
    undefined,
    undefined,
    uploadOverBackupGuard,
    recoveryKeyStepUp,
    { isScreenOpen },
  );
  if (!result.ok) {
    if (
      result.errorCode === "sync_not_prepared" &&
      (await storage.readSyncPreferencesRecord()).restoreInProgress === true
    ) {
      return { ok: false, errorCode: "restore_incomplete" };
    }
    return result;
  }

  return {
    ok: true,
    hasReturnedPackage: result.hasReturnedPackage,
    phraseNews: result.phraseNews,
    state: createLoadedSettingsState(
      currentState.profile,
      result.preferences,
      currentState.hasStoredSyncSecrets,
      true,
      currentState.symptomRecords,
      currentState.exportState,
      result.preferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function restoreBackupSyncSnapshot(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  now: Date,
  restoreOlderBackupGuard?: RestoreOlderBackupGuard,
  isScreenOpen?: () => boolean,
): Promise<
  | {
      ok: true;
      state: LoadedSettingsState;
      entriesLeftOut: number;
      hasReturnedPackage?: boolean | null | undefined;
      phraseNews?: PhraseNews | null | undefined;
    }
  | {
      ok: false;
      errorCode: SyncRunScreenErrorCode;
      retryAfterSeconds?: number;
      deviceName?: string;
    }
> {
  const result = await runSyncRestore(
    storage,
    secretStore,
    currentState.savedSyncPreferences,
    undefined,
    undefined,
    undefined,
    restoreOlderBackupGuard,
    { isScreenOpen },
  );
  if (!result.ok) {
    return result;
  }

  const profile = await storage.readProfileRecord();
  const symptomRecords = await storage.listSymptomRecords();
  const exportResult = await loadLocalExportState(storage, now);

  return {
    ok: true,
    entriesLeftOut: result.entriesLeftOut,
    hasReturnedPackage: result.hasReturnedPackage,
    phraseNews: result.phraseNews,
    state: createLoadedSettingsState(
      profile,
      result.preferences,
      currentState.hasStoredSyncSecrets,
      true,
      symptomRecords,
      exportResult.state,
      result.preferences,
      currentState.syncCapabilities,
      currentState.managedPremiumAccess,
    ),
  };
}

export async function disconnectBackupSyncAccount(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  now: Date,
): Promise<{
  ok: true;
  state: LoadedSettingsState;
  // A session established during the disconnect stood; `state` is its.
  superseded: boolean;
  remoteSignOut: SyncRemoteSignOut;
}> {
  const result = await disconnectSyncAccount(
    storage,
    secretStore,
    currentState.savedSyncPreferences,
  );

  if (result.superseded) {
    const reloaded = await loadSettingsScreenState(storage, secretStore, now).catch(
      () => null,
    );
    const state =
      reloaded ??
      createLoadedSettingsState(
        currentState.profile,
        result.preferences,
        true,
        result.preferences.setupStatus === "connected",
        currentState.symptomRecords,
        currentState.exportState,
        result.preferences,
        null,
        createEmptySettingsManagedPremiumAccess(),
      );
    // An establish whose write never landed, or a session the reload's own
    // fenced sign-out ended, leaves nothing standing: a plain disconnect.
    return {
      ok: true,
      superseded: state.hasSyncSession,
      remoteSignOut: result.remoteSignOut,
      state,
    };
  }

  return {
    ok: true,
    superseded: false,
    remoteSignOut: result.remoteSignOut,
    state: createLoadedSettingsState(
      currentState.profile,
      result.preferences,
      currentState.hasStoredSyncSecrets,
      false,
      currentState.symptomRecords,
      currentState.exportState,
      result.preferences,
      null,
      createEmptySettingsManagedPremiumAccess(),
    ),
  };
}

// Read before the call whose unauthorized answer may end the session.
export function readBackupSyncSessionEpoch(): number {
  return readManagedEstablishCount();
}

export type UnauthorizedBackupSyncClear =
  | { outcome: "signed_out"; state: LoadedSettingsState }
  // A session established since the call stands; `state` is loaded for it.
  | { outcome: "superseded"; state: LoadedSettingsState }
  // The sign-out could not finish; `state` is the caller's, unchanged.
  | { outcome: "kept"; state: LoadedSettingsState };

export async function clearUnauthorizedBackupSyncSession(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentState: LoadedSettingsState,
  sinceEstablish: number,
  now: Date,
): Promise<UnauthorizedBackupSyncClear> {
  let nextPreferences: SyncPreferencesRecord;
  try {
    const result = await clearLocalSyncSessionSince(
      storage,
      secretStore,
      currentState.savedSyncPreferences,
      sinceEstablish,
    );
    if (!result.cleared) {
      const reloaded = await loadSettingsScreenState(
        storage,
        secretStore,
        now,
      ).catch(() => null);
      if (!reloaded) {
        // The old session's state is not shown as the new one's: the refusal
        // stands until the next load.
        return { outcome: "kept", state: currentState };
      }
      // The reload's own fenced sign-out may have ended the standing session.
      return {
        outcome: reloaded.hasSyncSession ? "superseded" : "signed_out",
        state: reloaded,
      };
    }
    nextPreferences = result.preferences;
  } catch {
    // A sign-out that cannot finish keeps the session; the caller still
    // reports the unauthorized answer, and the next load retries.
    return { outcome: "kept", state: currentState };
  }

  return {
    outcome: "signed_out",
    state: buildSignedOutBackupSyncState(currentState, nextPreferences),
  };
}

export function buildSignedOutBackupSyncState(
  currentState: LoadedSettingsState,
  nextPreferences: SyncPreferencesRecord,
): LoadedSettingsState {
  return createLoadedSettingsState(
    currentState.profile,
    nextPreferences,
    currentState.hasStoredSyncSecrets,
    false,
    currentState.symptomRecords,
    currentState.exportState,
    nextPreferences,
    null,
    createEmptySettingsManagedPremiumAccess(),
  );
}
