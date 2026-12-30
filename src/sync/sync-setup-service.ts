import type { DeviceKeyStore } from "../security/device-key-store";
import type { EntitlementTokenStore } from "../security/entitlement-token-store";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { createSyncSecretsRecord } from "../security/sync-crypto";
// isGuestPartnerAccount is a pure predicate over SyncPreferencesRecord (see
// its doc comment in backup-sync-view-service.ts for why presence of
// guestSessionExpiresAt is the single source of truth for guest mode).
// Reusing it here — rather than re-deriving the same check locally — keeps
// this refusal from silently drifting out of sync with the guest-status
// check every other guest-aware surface uses. account-deletion-service.ts
// already imports a pure services-layer helper the same way.
import { isGuestPartnerAccount } from "../services/backup-sync-view-service";
import { clearAccountChangeRecoveryPhrase } from "./account-change-recovery-phrase";
import { dropConfirmedPhraseKeys } from "./confirmed-phrase-keys";
import { clearDeviceRegistry } from "./device-registry-clear";
import {
  deviceKeyStore as defaultDeviceKeyStore,
  entitlementTokenStore as defaultEntitlementTokenStore,
} from "./app-wipe-scope-secret-stores";
import {
  endManagedSessionRefresh,
  managedRefreshRetryKeyOf,
  managedSessionTagOf,
} from "./managed-session-refresh-service";
import { PROTOCOL_V2_ENABLED } from "./protocol-v2-switch";
import { isSyncDeviceLabelLengthValid } from "./sync-input-limits";
import {
  bindSessionToken,
  holdsSessionFor,
  NO_SESSION_TOKEN,
  readSessionTokenFor,
  readStoredSyncSession,
  withAdoptedSessionAddress,
} from "./sync-session-token";
import {
  clearStoredSyncSecrets,
  readSyncWipeEpoch,
  writeSyncSecretsUnlessWiped,
} from "./sync-wipe-epoch";
import {
  resetManagedBillingCacheAtSessionBoundary,
  type LocalAppStorage,
  type SyncPreferencesWriteOptions,
} from "../storage/local/storage-contract";
import {
  MANAGED_SYNC_BASE_URL,
  consentAfterDestinationChange,
  createDefaultSyncPreferencesRecord,
  withDataSharingConsent,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";
import {
  normalizeSyncEndpoint,
  type NormalizeSyncEndpointErrorCode,
} from "./sync-endpoint-policy";

export type LoadSyncSetupStateResult = {
  hasAuthSession: boolean;
  hasStoredSecrets: boolean;
  preferences: SyncPreferencesRecord;
};

export type PrepareSyncSetupErrorCode =
  // The caller's screen shows no session, and the device holds one.
  | "connection_replaced"
  | "endpoint_required"
  | "invalid_endpoint"
  | "unsupported_scheme"
  | "insecure_public_http"
  | "cleartext_not_permitted"
  | "device_label_required"
  | "device_label_invalid_length"
  // Defense-in-depth: a guest partner session must never receive a real
  // recovery phrase (docs/sync-trust-model.md "Guest Partner Access" —
  // "Guests never see a recovery phrase"). The UI already hides the
  // prepare/regenerate affordance for a guest session
  // (SettingsSyncSetupSection via buildBackupSyncSetupPresentation's
  // shouldShowPrepareAction), but this is the function that actually mints
  // and returns the phrase, so it refuses independently of the caller.
  | "guest_recovery_phrase_blocked"
  // Protocol v2: this device follows the signed list of the account it is
  // signed in to. A phrase made here alone would open nothing there; the
  // signed change of the phrase is the way (`changeSignedRecoveryPhrase`).
  | "phrase_set_by_device_list"
  | "generic";

export type SaveSyncPreferencesDraftErrorCode =
  | NormalizeSyncEndpointErrorCode
  | "device_label_invalid_length"
  // A material draft would clear stored sync secrets, and the caller did not
  // pass the confirm + device-auth result that destructive step needs.
  | "stored_secret_reset_unconfirmed"
  | "generic";

export type SaveSyncPreferencesDraftOptions = {
  // Set only after the user confirmed and passed device auth for removing the
  // stored sync keys; without it a material draft is refused, nothing cleared.
  allowStoredSecretReset?: boolean;
  deviceKeyStore?: Pick<DeviceKeyStore, "clearDeviceKeys">;
  entitlementTokenStore?: Pick<EntitlementTokenStore, "clearEntitlementToken">;
};

function resolveDraftNormalizedEndpoint(
  currentPreferences: SyncPreferencesRecord,
):
  | { ok: true; endpoint: string }
  | { ok: false; errorCode: NormalizeSyncEndpointErrorCode } {
  if (currentPreferences.mode !== "self_hosted") {
    return { ok: true, endpoint: MANAGED_SYNC_BASE_URL };
  }
  const endpointInput = currentPreferences.endpointInput.trim();
  if (endpointInput.length === 0) {
    return { ok: true, endpoint: "" };
  }
  const normalizedEndpoint = normalizeSyncEndpoint("self_hosted", endpointInput);
  if (!normalizedEndpoint.ok) {
    return normalizedEndpoint;
  }
  return { ok: true, endpoint: normalizedEndpoint.endpoint.baseURL };
}

/**
 * True when saving `currentPreferences` would clear the stored sync secrets:
 * secrets exist and the mode or normalized endpoint changes. An endpoint that
 * does not normalize is refused by the save itself, so it clears nothing.
 */
export function syncDraftClearsStoredSecrets(
  savedPreferences: SyncPreferencesRecord,
  currentPreferences: SyncPreferencesRecord,
  hasStoredSecrets: boolean,
): boolean {
  if (!hasStoredSecrets) {
    return false;
  }
  const endpoint = resolveDraftNormalizedEndpoint(currentPreferences);
  return (
    endpoint.ok &&
    (savedPreferences.mode !== currentPreferences.mode ||
      savedPreferences.normalizedEndpoint !== endpoint.endpoint)
  );
}

export async function loadSyncSetupState(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
): Promise<LoadSyncSetupStateResult> {
  const { preferences, secrets } = await readStoredSyncSession(storage, secretStore);

  return {
    hasAuthSession: holdsSessionFor(secrets, preferences),
    preferences,
    hasStoredSecrets: secrets !== null,
  };
}

export async function prepareSyncSetup(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  currentPreferences: SyncPreferencesRecord,
  now: Date,
  // Whether the caller's screen shows a session; false asks for the check below.
  callerShowsSession = true,
  deviceKeyStore: Pick<
    DeviceKeyStore,
    "clearDeviceKeys" | "readDeviceKeySeeds"
  > = defaultDeviceKeyStore,
): Promise<
  | {
      ok: true;
      preferences: SyncPreferencesRecord;
      recoveryPhrase: string;
      secrets: SyncSecretsRecord;
      // The session of the prepared mode and server outlived the new keys.
      retainsSession: boolean;
    }
  | {
      ok: false;
      errorCode: PrepareSyncSetupErrorCode;
    }
> {
  if (isGuestPartnerAccount(currentPreferences)) {
    return {
      ok: false,
      errorCode: "guest_recovery_phrase_blocked",
    };
  }

  const nextLabel = currentPreferences.deviceLabel.trim();
  if (nextLabel.length === 0) {
    return {
      ok: false,
      errorCode: "device_label_required",
    };
  }
  if (!isSyncDeviceLabelLengthValid(nextLabel)) {
    return {
      ok: false,
      errorCode: "device_label_invalid_length",
    };
  }

  const normalizedEndpoint = normalizeSyncEndpoint(
    currentPreferences.mode,
    currentPreferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return normalizedEndpoint;
  }

  const nextPreferences: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    ...currentPreferences,
    deviceLabel: nextLabel,
    endpointInput:
      currentPreferences.mode === "self_hosted"
        ? currentPreferences.endpointInput.trim()
        : "",
    normalizedEndpoint: normalizedEndpoint.endpoint.baseURL,
    preparedAt: now.toISOString(),
    setupStatus: "local_ready",
    lastRemoteGeneration: null,
    lastSyncedAt: null,
  };

  const wipeEpoch = readSyncWipeEpoch();
  try {
    const [existingSecrets, savedPreferences] = await Promise.all([
      secretStore.readSyncSecrets(),
      storage.readSyncPreferencesRecord(),
    ]);
    const adoptedSecrets = withAdoptedSessionAddress(existingSecrets, savedPreferences);
    // A sign-in that finished after the caller's screen was loaded: new keys
    // chosen on that screen would carry its session on unseen.
    if (!callerShowsSession && holdsSessionFor(adoptedSecrets, savedPreferences)) {
      return { ok: false, errorCode: "connection_replaced" };
    }
    const result = createSyncSecretsRecord(nextLabel, now);
    // New keys do not end the signed-in session: dropping its tokens without
    // a logout would leave the server session alive while every caller that
    // needs it (account deletion included) treats the device as signed out.
    // A self-hosted token is kept only for the server that issued it.
    const sameSelfHostedServer =
      savedPreferences.mode === "self_hosted" &&
      nextPreferences.mode === "self_hosted" &&
      savedPreferences.normalizedEndpoint === nextPreferences.normalizedEndpoint;
    const keptSessionToken = sameSelfHostedServer
      ? readSessionTokenFor(
          adoptedSecrets,
          normalizedEndpoint.endpoint.baseURL,
        )
      : null;
    // A new key serves the account of the session it keeps; with no session
    // left it is bound to none yet, so the next sign-in, to any account,
    // keeps it and the phrase revealed below stays the one that opens it. Only
    // the current mode's session counts: a token of the other mode can outlive
    // a disconnect.
    const retainsSession =
      nextPreferences.mode === "managed"
        ? (existingSecrets?.managedAuthSessionToken ?? null) !== null
        : keptSessionToken !== null;
    if (retainsSession && (await followsDeviceList(deviceKeyStore))) {
      return { ok: false, errorCode: "phrase_set_by_device_list" };
    }
    const secrets: SyncSecretsRecord = {
      ...result.record,
      ...(keptSessionToken
        ? bindSessionToken(keptSessionToken, normalizedEndpoint.endpoint.baseURL)
        : NO_SESSION_TOKEN),
      managedAuthSessionToken: existingSecrets?.managedAuthSessionToken ?? null,
      managedAuthSessionExpiresAt:
        existingSecrets?.managedAuthSessionExpiresAt ?? null,
      managedRefreshToken: existingSecrets?.managedRefreshToken ?? null,
      managedRefreshTokenExpiresAt:
        existingSecrets?.managedRefreshTokenExpiresAt ?? null,
      ...managedSessionTagOf(existingSecrets),
      ...managedRefreshRetryKeyOf(existingSecrets),
    };
    // A wipe during the reads must not get the pre-wipe session back.
    if (!(await writeSyncSecretsUnlessWiped(secretStore, secrets, wipeEpoch))) {
      return { ok: false, errorCode: "generic" };
    }
    dropConfirmedPhraseKeys();
    // The record above gave the device a new id, so its signing and sealing
    // keys go too. A failed delete does not fail the setup, which would hide
    // the only copy of the new phrase; keys left behind name the old id.
    await clearDeviceRegistry(deviceKeyStore, storage, "identity_gone").catch(() => undefined);
    const preparedPreferences: SyncPreferencesRecord = retainsSession
      ? nextPreferences
      : { ...nextPreferences, accountId: null };
    // Read again: a consent can be withdrawn while the keys are written.
    const keptConsent = consentAfterDestinationChange(
      await storage.readSyncPreferencesRecord(),
      preparedPreferences,
    );
    if (readSyncWipeEpoch() !== wipeEpoch) {
      return { ok: false, errorCode: "generic" };
    }
    // A new sync key can never finish a restore of the old backup, so an
    // unfinished-restore mark would block uploads for good. With the floor
    // reset, the fresh-install probe asks before overwriting a backup instead,
    // and no pending-write mark of the old floor may let it skip that.
    await storage.writeSyncPreferencesRecord(preparedPreferences, {
      restoreInProgress: false,
      pendingBlobWrites: [],
      ...(keptConsent ? { dataSharingConsent: keptConsent } : {}),
    });

    return {
      ok: true,
      preferences: preparedPreferences,
      recoveryPhrase: result.recoveryPhrase,
      secrets,
      retainsSession,
    };
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }
}

/** Also true when the keys cannot be read: then it cannot be ruled out. */
async function followsDeviceList(
  deviceKeyStore: Pick<DeviceKeyStore, "readDeviceKeySeeds">,
): Promise<boolean> {
  if (!PROTOCOL_V2_ENABLED) {
    return false;
  }
  const found = await deviceKeyStore.readDeviceKeySeeds();
  return found.status === "present"
    ? found.trust.trusted !== null || found.trust.pending !== null
    : found.status !== "absent";
}

export async function saveSyncPreferencesDraft(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  savedPreferences: SyncPreferencesRecord,
  currentPreferences: SyncPreferencesRecord,
  hasStoredSecrets: boolean,
  options: SaveSyncPreferencesDraftOptions = {},
): Promise<
  | {
      ok: true;
      preferences: SyncPreferencesRecord;
      hasStoredSecrets: boolean;
    }
  | {
      ok: false;
      errorCode: SaveSyncPreferencesDraftErrorCode;
    }
> {
  const nextMode = currentPreferences.mode;
  const nextDeviceLabel = currentPreferences.deviceLabel.trim();
  const nextEndpointInput =
    nextMode === "self_hosted" ? currentPreferences.endpointInput.trim() : "";
  // An empty label may still be saved as a draft; prepare requires one.
  if (nextDeviceLabel.length > 0 && !isSyncDeviceLabelLengthValid(nextDeviceLabel)) {
    return { ok: false, errorCode: "device_label_invalid_length" };
  }

  const draftEndpoint = resolveDraftNormalizedEndpoint(currentPreferences);
  if (!draftEndpoint.ok) {
    return draftEndpoint;
  }
  const nextNormalizedEndpoint = draftEndpoint.endpoint;

  // The device label is not material: the stored keys, session and rollback
  // floor stay valid under a new label, so a relabel is applied in place.
  const materialChange =
    savedPreferences.mode !== nextMode ||
    savedPreferences.normalizedEndpoint !== nextNormalizedEndpoint;

  const shouldResetPreparedState = hasStoredSecrets && materialChange;
  if (shouldResetPreparedState && options.allowStoredSecretReset !== true) {
    return { ok: false, errorCode: "stored_secret_reset_unconfirmed" };
  }
  const shouldRelabelStoredSecrets =
    hasStoredSecrets &&
    !shouldResetPreparedState &&
    nextDeviceLabel.length > 0 &&
    savedPreferences.deviceLabel.trim() !== nextDeviceLabel;
  const nextPreferences: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    mode: nextMode,
    endpointInput: nextEndpointInput,
    normalizedEndpoint: nextNormalizedEndpoint,
    deviceLabel: nextDeviceLabel,
    setupStatus: shouldResetPreparedState
      ? "not_configured"
      : savedPreferences.setupStatus,
    preparedAt: shouldResetPreparedState ? null : savedPreferences.preparedAt,
    lastRemoteGeneration: shouldResetPreparedState
      ? null
      : savedPreferences.lastRemoteGeneration,
    lastSyncedAt: shouldResetPreparedState ? null : savedPreferences.lastSyncedAt,
    accountId: shouldResetPreparedState ? null : savedPreferences.accountId,
    // A materially-changed draft (mode/endpoint) with existing secrets clears
    // local secrets below, ending any guest session context along with them;
    // otherwise this is a local-only save (device label, etc.) that must not
    // disturb an unrelated guest marker.
    guestSessionExpiresAt: shouldResetPreparedState
      ? null
      : savedPreferences.guestSessionExpiresAt,
  };

  const wipeEpoch = readSyncWipeEpoch();
  try {
    if (shouldResetPreparedState) {
      clearAccountChangeRecoveryPhrase();
      dropConfirmedPhraseKeys();
      // The reset ends any managed session with the keys: a refresh in flight
      // must not revive it, and its entitlement token must not outlive it.
      endManagedSessionRefresh();
      await (options.entitlementTokenStore ?? defaultEntitlementTokenStore).clearEntitlementToken();
      await clearDeviceRegistry(
        options.deviceKeyStore ?? defaultDeviceKeyStore,
        storage,
        "identity_gone",
      );
      await clearStoredSyncSecrets(secretStore);
      // Clearing sync secrets ends the managed session context (mode switch or
      // endpoint change): purge the billing-snapshot cache alongside, per the
      // same session-boundary invariant as the partner-invite buffer.
      await storage.updateManagedBillingCacheRecord(resetManagedBillingCacheAtSessionBoundary);
    } else if (shouldRelabelStoredSecrets) {
      // Only the local device identity is relabelled; no server device
      // record is renamed here.
      const storedSecrets = await secretStore.readSyncSecrets();
      if (
        storedSecrets &&
        !(await writeSyncSecretsUnlessWiped(
          secretStore,
          {
            ...storedSecrets,
            device: { ...storedSecrets.device, deviceLabel: nextDeviceLabel },
          },
          wipeEpoch,
        ))
      ) {
        return { ok: false, errorCode: "generic" };
      }
    }
    // Cleared secrets end the old backup relationship along with the floor;
    // see prepareSyncSetup for why the unfinished-restore mark goes too.
    const writeOptions: SyncPreferencesWriteOptions = {};
    if (shouldResetPreparedState) {
      writeOptions.restoreInProgress = false;
    }
    if (materialChange) {
      // Marks name blobs on the old target; none may match on the new one.
      writeOptions.pendingBlobWrites = [];
      const { dataSharingConsent } = await storage.readSyncPreferencesRecord();
      const keptConsent = consentAfterDestinationChange(
        withDataSharingConsent(savedPreferences, dataSharingConsent),
        nextPreferences,
      );
      if (keptConsent) {
        writeOptions.dataSharingConsent = keptConsent;
      }
    }
    // A wipe since the start leaves the reset store; the draft must not refill it.
    if (readSyncWipeEpoch() !== wipeEpoch) {
      return { ok: false, errorCode: "generic" };
    }
    await storage.writeSyncPreferencesRecord(
      nextPreferences,
      Object.keys(writeOptions).length > 0 ? writeOptions : undefined,
    );

    return {
      ok: true,
      preferences: nextPreferences,
      hasStoredSecrets: shouldResetPreparedState ? false : hasStoredSecrets,
    };
  } catch {
    return {
      ok: false,
      errorCode: "generic",
    };
  }
}
