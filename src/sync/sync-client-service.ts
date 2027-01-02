import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import {
  buildSyncPayloadAad,
  createRecoveredSyncSecretsRecord,
  createSyncSecretsRecord,
  decryptSyncSnapshotPayload,
  encryptSyncPayload,
  isSnapshotSealedWithKey,
  isValidRecoveryPhrase,
  isValidSyncGeneration,
  unwrapMasterKeyWithRecoveryPhrase,
  wrapMasterKeyWithRecoveryPhrase,
} from "../security/sync-crypto";
import type { SyncSecretStore } from "../security/sync-secret-store";
import {
  resetManagedBillingCacheAtSessionBoundary,
  type LocalAppStorage,
} from "../storage/local/storage-contract";
import {
  normalizeSyncEndpoint,
  type NormalizeSyncEndpointErrorCode,
} from "./sync-endpoint-policy";
import {
  bindSessionToken,
  holdsSessionFor,
  holdsSessionOfOtherServer,
  holdsSessionToken,
  isReplacedByStoredSession,
  isSameSyncTarget,
  namesSameConnection,
  NO_SESSION_TOKEN,
  readSessionTokenFor,
  sessionAddressOf,
  sessionTokenFieldsOf,
} from "./sync-session-token";
import {
  applyManagedAuthResultToSecrets,
  clearManagedSessionFromSecrets,
  endManagedSessionRefresh,
  isSessionEstablishedSince,
  readManagedEstablishCount,
  keepManagedSessionOf,
  settleInFlightManagedRefresh,
  writeNewManagedSession,
  writeNewSelfHostedSession,
} from "./managed-session-refresh-service";
import {
  callWithManagedSession,
  type ManagedSessionCallFailure,
} from "./managed-session-call";
import type { EntitlementTokenStore } from "../security/entitlement-token-store";
import {
  clearAccountChangeRecoveryPhrase,
  holdAccountChangeRecoveryPhrase,
} from "./account-change-recovery-phrase";
import { exceedsBlobUploadLimit } from "./bounded-response-body";
import {
  readSyncRestoreEpoch,
  readSyncWipeEpoch,
  runSyncRestoreWrite,
  whenSyncSecretsSettled,
  writeSyncSecretsUnlessWiped,
} from "./sync-wipe-epoch";
import {
  changeSyncSecretsSince,
  readSyncSecretsRefusal,
  readSyncSecretsStart,
  replacesStartKey,
  type SyncSecretsRefusal,
  type SyncSecretsStart,
} from "./sync-secrets-start";
import {
  deviceKeyStore as defaultDeviceKeyStore,
  entitlementTokenStore as defaultEntitlementTokenStore,
} from "./app-wipe-scope-secret-stores";
import type { DeviceKeyStore } from "../security/device-key-store";
import { dropConfirmedPhraseKeys } from "./confirmed-phrase-keys";
import { clearDeviceRegistry } from "./device-registry-clear";
import { PROTOCOL_V2_ENABLED } from "./protocol-v2-switch";
import { settleRestoreWithoutBackup } from "./sync-missing-backup";
import type { ListedDevice } from "../security/protocol-v2-device-names";
import type { DeviceCodeResult } from "./sync-state-code-run";
import type { AskToJoin, JoinedAccount } from "./sync-state-join-run";
import type { FirstPhraseResult } from "./sync-state-first-phrase";
import type { PhraseNews } from "./sync-state-phrase-news";
import type { PhraseQuestions } from "./sync-state-phrase-run";
import {
  loadStateCodeRun,
  loadStateFirstPhrase,
  loadStateJoinRun,
  loadStateRemoveRun,
  loadStateRestartRun,
  loadStateRun,
} from "./sync-state-load";
import type {
  StateDevicesResult,
  StatePackageResult,
  StatePhraseAnswerResult,
  StatePhraseChangeInput,
  StatePhraseChangeResult,
  StateRemovalInput,
  StateRemovalResult,
} from "./sync-state-remove-run";
import type { StateRestartInput, StateRestartResult } from "./sync-state-restart-run";
import type { StateRunInput } from "./sync-state-run";
import type { LeftSessions } from "./sync-state-sessions";
import { wireDeviceLabel } from "./sync-wire-device-label";
import type { PartnerShareSecretStore } from "../security/partner-share-secret-store";
import { partnerShareSecretStore as defaultPartnerShareSecretStore } from "./app-partner-share-service";
import { clearGuestAcceptRetryKey } from "./guest-accept-retry-key";
import { clearPendingManagedRecoveryRotation } from "./managed-recovery-rotation-service";
import { normalizeManagedAccountId } from "./managed-account-id";
import { checkNewSyncPassword, type NewPasswordErrorCode } from "./new-password-check";
import type { AcceptedPassword } from "../security/opaque-password-rules";
import {
  isSyncDeviceLabelLengthValid,
  isSyncLoginLengthValid,
} from "./sync-input-limits";
import type {
  EncryptedSyncEnvelope,
  SyncBlobRecord,
  SyncCapabilityDocument,
  SyncDeviceRecord,
  SyncPendingBlobWrite,
  SyncPreferencesRecord,
  SyncSecretsRecord,
  SyncSetupStatus,
  ToldPhrase,
} from "./sync-contract";
import {
  MANAGED_CLOUD_AUTH_BASE_URL,
  MANAGED_SYNC_BASE_URL,
  consentAfterDestinationChange,
  createDefaultSyncPreferencesRecord,
  normalizeSyncPendingBlobWrites,
} from "./sync-contract";
import type { LocalReminderScheduler } from "../services/local-reminder-scheduler-contract";
import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIClient,
  type ManagedCloudAPIErrorCode,
  type ManagedCloudAuthFailure,
  type ManagedCloudSignedIn,
} from "./managed-cloud-api-client";
import {
  createSyncAPIClient,
  type SyncAPIClient,
  type SyncAPIErrorCode,
  type SyncAPIFailure,
  type SyncActionOptions,
  type SyncRecoveryKeyStepUp,
} from "./sync-api-client";
import { isSyncProofErrorCode, type SyncProofErrorCode } from "./sync-proof-error";
import {
  buildSyncSnapshot,
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  restoreSyncSnapshot,
  snapshotNeedsNewerApp,
  SyncRestoreSupersededError,
  SyncSnapshotFromNewerAppError,
  SYNC_SNAPSHOT_SCHEMA_VERSION,
} from "./sync-snapshot-service";

export type SyncConnectErrorCode =
  | NormalizeSyncEndpointErrorCode
  | SyncProofErrorCode
  | "sync_not_prepared"
  | "login_required"
  | "account_id_invalid"
  | "password_required"
  | NewPasswordErrorCode
  | "login_invalid_length"
  | "device_label_invalid_length"
  | "sync_not_allowed"
  | "invalid_registration_input"
  | "registration_failed"
  | "registration_disabled"
  // A self-hosted register got no readable answer: the account may exist, and
  // its login and password then sign in.
  | "registration_unconfirmed"
  // The same for a managed register. The Account ID was in the lost answer, so
  // that account cannot be signed in to and a second try makes another one.
  | "managed_registration_unconfirmed"
  | "invalid_credentials"
  | "unauthorized"
  | "too_many_devices"
  | "rate_limited"
  // The limit of the sign-in itself: another password or a reset does not help.
  | "sign_in_rate_limited"
  | "network_failed"
  // The sign-in would replace a key bound to another account, and the
  // replacement was not confirmed; nothing was stored.
  | "account_key_replacement_declined"
  // The device's key or its sign-in changed while the server was asked; the
  // late answer stored nothing.
  | "sign_in_superseded"
  | "generic";

export type SyncRecoverErrorCode =
  | NormalizeSyncEndpointErrorCode
  | SyncProofErrorCode
  | "device_label_required"
  | "device_label_invalid_length"
  | "recovery_phrase_required"
  | "invalid_recovery_phrase"
  | "recovery_not_available"
  | "recovery_package_not_found"
  | "login_required"
  | "account_id_invalid"
  | "password_required"
  | "sync_not_allowed"
  | "invalid_credentials"
  | "unauthorized"
  | "too_many_devices"
  | "rate_limited"
  // The limit of the sign-in itself: another password or a reset does not help.
  | "sign_in_rate_limited"
  | "network_failed"
  // A local wipe landed while the recovery awaited the server.
  | "sync_not_prepared"
  | "account_key_replacement_declined"
  | "sign_in_superseded"
  // Under protocol v2 the recovery opens the backup too.
  | SyncRunErrorCode;

/**
 * Refusals that only a run of protocol v2 gives. None of them changed a thing,
 * apart from the unfinished joins.
 */
export type SyncStateRunErrorCode =
  // The entered phrase opens nothing here, or no longer does.
  | "phrase_of_other_account"
  | "phrase_replaced"
  // The server shows another list than the one this phone follows, so the phrase
  // may be right all the same.
  | "other_list_shown"
  // The phrase is right, and what was stored for it holds no key to the backup.
  // `_named` and `_numbered` say in `deviceName` which device made it.
  | "recovery_key_refused"
  | "recovery_key_refused_named"
  | "recovery_key_refused_numbered"
  // The list takes no further entry at all.
  | "device_list_full"
  | "join_declined"
  // The device is signed in, and asks for the phrase again to get into the list.
  // Its diary is the earlier one, or already the one of the backup.
  | "join_unfinished"
  | "join_unfinished_diary_taken"
  // The same stop where the phrase alone does not finish it. Leaving devices out needs a
  // new backup, and the account takes none: only a join that keeps them all goes on.
  | "join_backup_not_taken"
  | "join_backup_not_taken_diary_taken"
  // Another change took the last place of the list after the question.
  | "join_list_full"
  | "join_list_full_diary_taken"
  // The server offers no protocol 2: an own server needs an update, the cloud
  // is not ready for it.
  | "sync_server_update_required"
  | "sync_not_available_yet"
  // The server says it holds a backup or a recovery package of protocol 1. The
  // bytes were not opened.
  | "backup_from_earlier_version"
  // The first backup names the phrase, and this process does not hold it.
  | "recovery_phrase_needed"
  // The account was set up, or can still be, under a phrase confirmed earlier.
  | "other_recovery_phrase_valid"
  // The account has a list of devices, and this phone has not joined it.
  | "device_not_joined"
  // Another device has taken this phone off the list.
  | "device_removed"
  // The phone is listed, and what came for it holds no key to the newest backup.
  | "device_key_missing"
  // Another device sealed a wrong key for this phone; `_named` brings `deviceName`.
  | "device_key_wrong"
  | "device_key_wrong_named"
  // The server lacks entries of the list that this phone has seen, or all of it.
  | "device_list_shortened"
  // The list, or the backup, is not what this phone's list allows.
  | "device_list_refused"
  | "backup_refused"
  // The list or the backup changed during the run: try again.
  | "sync_state_changed"
  // A removal agreed to earlier waits, and only the person can say how it goes on.
  | "removal_waiting"
  // The same for a new recovery phrase: until it is decided both phrases are kept.
  | "phrase_change_waiting"
  // The same for a start-over, which `restartSignedState` finishes.
  | "start_over_waiting"
  // Another device set a new phrase first. The one shown here opens nothing.
  | "phrase_changed_elsewhere"
  // The list keeps its last places for removals: the phrase changes only with one.
  | "phrase_needs_removal"
  // No first backup has made a list yet, so there is no phrase in use to change.
  | "first_backup_needed"
  // The list, or the keys on this phone, are of a version this build cannot read.
  | "sync_data_from_newer_app"
  // The keys or the list on this phone cannot be read or stored.
  | "device_state_unavailable"
  | "out_of_memory";

export type SyncRunErrorCode =
  | SyncProofErrorCode
  | "sync_not_prepared"
  // The caller's screen shows a connection the device no longer uses; nothing
  // was sent.
  | "connection_replaced"
  | "not_connected"
  | "sync_not_allowed"
  | "unauthorized"
  | "blob_not_found"
  | "invalid_blob"
  | "stale_generation"
  // The server holds a backup this device has not seen (another device
  // uploaded since); the upload refused to overwrite it. Restore first.
  | "remote_backup_changed"
  | "invalid_payload"
  // The backup does not open under this device's key, and the account stores
  // another key package: it was made with another recovery phrase.
  | "backup_from_other_phrase"
  | "upload_over_backup_declined"
  | "restore_older_backup_declined"
  // The backup holds a record kind this build cannot read; nothing was wiped.
  | "backup_from_newer_app"
  // The upload would replace the server's recovery-key package, which a
  // community server allows only after the account password (and a current
  // TOTP code when 2FA is on). The caller prompts and retries with the step-up.
  | "recovery_key_step_up_required"
  | "recovery_key_code_required"
  | "invalid_current_password"
  | "totp_invalid_code"
  | "totp_replayed"
  | "recovery_key_step_up_rate_limited"
  // The managed account's recovery phrase was rotated (on another device, or
  // by an unconfirmed rotation here) and this device holds the old package.
  | "managed_recovery_key_overwrite"
  // Self-hosted: this device has uploaded under its key before, and the
  // server now stores a different package, so another device replaced it;
  // or a PUT /sync/rekey found the package replaced mid-write (409).
  | "recovery_key_changed_elsewhere"
  // Self-hosted: the upload would replace a different stored package, and the
  // server lacks PUT /sync/rekey, so package and blob cannot land together.
  | "rekey_server_unsupported"
  // The encrypted snapshot exceeds the server's advertised maxBlobBytes.
  | "backup_too_large"
  | SyncStateRunErrorCode
  | "rate_limited"
  | "server_busy"
  | "network_failed"
  | "generic";

export type SyncDeviceManagementErrorCode =
  | SyncProofErrorCode
  | "sync_not_prepared"
  | "not_connected"
  | "sync_not_allowed"
  | "unauthorized"
  | "device_not_found"
  // Community server with two-factor on: removal needs the password and a
  // current code; the caller prompts and retries with them.
  | "device_step_up_required"
  | "invalid_current_password"
  | "totp_invalid_code"
  | "totp_replayed"
  | "rate_limited"
  | "network_failed"
  | "generic";

// Seconds the server asked the caller to wait (a 429/503 `Retry-After`).
export type SyncRetryAfter = { retryAfterSeconds?: number };

function withRetryAfter<T extends { ok: false }>(
  failure: T,
  source: SyncAPIFailure | ManagedCloudAuthFailure | { ok: false },
): T & SyncRetryAfter {
  return "retryAfterSeconds" in source && source.retryAfterSeconds !== undefined
    ? { ...failure, retryAfterSeconds: source.retryAfterSeconds }
    : failure;
}

/**
 * Data-loss guard policy for `runSyncUpload`: a device that has never
 * uploaded or restored (lastRemoteGeneration === null) while the server
 * already holds a backup blob is about to overwrite that backup with a
 * possibly near-empty local database (fresh install → connect → upload
 * before restore). The wall-clock generation scheme does not protect here
 * because a fresh device's clock exceeds the stored generation.
 */
export function requiresUploadOverBackupConfirmation(input: {
  lastRemoteGeneration: number | null;
  remoteBackupExists: boolean;
}): boolean {
  return input.lastRemoteGeneration === null && input.remoteBackupExists;
}

/**
 * The rollback floor only proves something about the account it was raised
 * under. A sign-in to any other account, or to one whose id is unknown, starts
 * the floor over, so the next upload probes the server and asks before it
 * overwrites that account's backup.
 */
export function bindSyncPreferencesToAccount(
  preferences: SyncPreferencesRecord,
  accountId: string | null | undefined,
): SyncPreferencesRecord {
  const signedInAccountId =
    typeof accountId === "string" && accountId.length > 0 ? accountId : null;
  if (signedInAccountId !== null && preferences.accountId === signedInAccountId) {
    return preferences;
  }
  return {
    ...preferences,
    accountId: signedInAccountId,
    lastRemoteGeneration: null,
    lastSyncedAt: null,
  };
}

/**
 * An unfinished-restore mark protects the backup of the account the restore
 * read. It is dropped only on a sign-in to a known, different account; an
 * unknown signed-in id may be the same account, so the mark stays.
 */
function restoreMarkWriteOptions(
  preferences: SyncPreferencesRecord,
  accountId: string | null | undefined,
): { restoreInProgress: false } | undefined {
  const storedAccountId =
    typeof preferences.accountId === "string" && preferences.accountId.length > 0
      ? preferences.accountId
      : null;
  const signedInAccountId =
    typeof accountId === "string" && accountId.length > 0 ? accountId : null;
  return storedAccountId !== null &&
    signedInAccountId !== null &&
    storedAccountId !== signedInAccountId
    ? { restoreInProgress: false }
    : undefined;
}

async function writeSignedInPreferences(
  storage: LocalAppStorage,
  signedInPreferences: SyncPreferencesRecord,
  preferences: SyncPreferencesRecord,
  accountId: string | null | undefined,
  wipeEpoch: number,
): Promise<SyncPreferencesRecord | null> {
  // The stored record, not the caller's copy, holds the account the mark was
  // raised under; the copy is the fallback when storage cannot be read.
  const stored =
    (await storage.readSyncPreferencesRecord().catch(() => null)) ?? preferences;
  // Null when a wipe landed during the read: the reset store stays empty.
  if (readSyncWipeEpoch() !== wipeEpoch) {
    return null;
  }
  const sameConnection = namesSameConnection(stored, signedInPreferences);
  // A rename during the sign-in keeps the key, so it stands.
  const nextPreferences =
    sameConnection && stored.deviceLabel.trim().length > 0
      ? { ...signedInPreferences, deviceLabel: stored.deviceLabel }
      : signedInPreferences;
  // The consent was given for the destination the stored record names.
  const keptConsent = sameConnection
    ? undefined
    : consentAfterDestinationChange(stored, nextPreferences);
  // With no floor left the next upload probes and may skip its overwrite
  // confirm for a blob matching a mark, so no mark may predate the reset.
  const options = {
    ...restoreMarkWriteOptions(stored, accountId),
    ...(nextPreferences.lastRemoteGeneration === null ? { pendingBlobWrites: [] } : {}),
    ...(keptConsent ? { dataSharingConsent: keptConsent } : {}),
  };
  if (Object.keys(options).length > 0) {
    await storage.writeSyncPreferencesRecord(nextPreferences, options);
  } else {
    await storage.writeSyncPreferencesRecord(nextPreferences);
  }
  return nextPreferences;
}

// The stored record names the account the key serves; the caller's copy may
// predate a binding, and is the fallback when storage cannot be read.
async function readKeyAccountPreferences(
  storage: LocalAppStorage,
  preferences: SyncPreferencesRecord,
): Promise<SyncPreferencesRecord> {
  const stored = await storage.readSyncPreferencesRecord().catch(() => null);
  return stored !== null && isSyncKeyBoundToAccount(stored) ? stored : preferences;
}

type AccountKeyedSecrets = {
  secrets: SyncSecretsRecord;
  // The new key's phrase, for the gated reveal only; null when the key stays.
  recoveryPhrase: string | null;
};

/**
 * A sync key serves one account. A sign-in to an account other than the one
 * the stored key was last used with replaces the master key, recovery phrase
 * and device identity before anything of them is stored there, so the new account
 * never receives the old key's ciphertext, recovery package or device id. (The
 * sign-in itself names that device, to the server that already knows it:
 * `readDeviceKnownAt`.) A
 * key bound to no account yet (fresh setup, a record written before the
 * binding existed) stays. Recovery never comes here: it adopts the account's
 * own key.
 */
function keySecretsForAccount(
  secrets: SyncSecretsRecord,
  preferences: SyncPreferencesRecord,
  accountId: string | null | undefined,
  now: Date,
): AccountKeyedSecrets {
  const storedAccountId =
    typeof preferences.accountId === "string" && preferences.accountId.length > 0
      ? preferences.accountId
      : null;
  const signedInAccountId =
    typeof accountId === "string" && accountId.length > 0 ? accountId : null;
  if (storedAccountId === null || storedAccountId === signedInAccountId) {
    return { secrets, recoveryPhrase: null };
  }
  const fresh = createSyncSecretsRecord(secrets.device.deviceLabel, now);
  return {
    secrets: { ...fresh.record, recoveryPhraseUnrevealed: true },
    recoveryPhrase: fresh.recoveryPhrase,
  };
}

// The record a sign-in stores before its own session goes on it: the one held
// now, or on an account change the new key around that record's sessions and
// device name. `current` is null only where the sign-in started without keys,
// which every sign-in refuses first.
function keyedRecordOver(
  keyed: AccountKeyedSecrets,
  current: SyncSecretsRecord | null,
): SyncSecretsRecord {
  const held = current as SyncSecretsRecord;
  return keyed.recoveryPhrase === null
    ? held
    : {
        ...keepManagedSessionOf(keyed.secrets, held),
        ...sessionTokenFieldsOf(held),
        device: { ...keyed.secrets.device, deviceLabel: held.device.deviceLabel },
      };
}

/**
 * The device that this phone already is at `baseURL`, by which the server tells its
 * sign-in from a stranger's. Any other address learns nothing of it.
 */
async function readDeviceKnownAt(
  storage: LocalAppStorage,
  secrets: SyncSecretsRecord | null,
  baseURL: string,
): Promise<{ deviceID?: string }> {
  // The caller's preferences can hold an address that was only typed.
  const stored = await storage.readSyncPreferencesRecord().catch(() => null);
  const isKnown =
    stored?.mode === "self_hosted" &&
    Boolean(stored.accountId) &&
    stored.normalizedEndpoint === baseURL;
  return secrets && isKnown ? { deviceID: secrets.device.deviceID } : {};
}

function supersededCode(
  refusal: SyncSecretsRefusal,
): "sync_not_prepared" | "sign_in_superseded" {
  return refusal === "wiped" ? "sync_not_prepared" : "sign_in_superseded";
}

/**
 * `other_account`: the stored key may serve another account. `same_account`: a
 * phrase brings the signed-in account another key than the one held.
 */
export type KeyReplacementReason = "other_account" | "same_account";

export type AccountKeyReplacementGuard = {
  // Confirm plus device auth. Resolving false (the safe dismissal answer)
  // leaves the stored key and session untouched.
  confirmAccountKeyReplacement: (reason: KeyReplacementReason) => Promise<boolean>;
};

// Without a guard a replacement is refused: no caller may replace a key
// bound to another account unasked.
async function isAccountKeyReplacementConfirmed(
  guard: AccountKeyReplacementGuard | undefined,
  reason: KeyReplacementReason = "other_account",
): Promise<boolean> {
  return guard ? (await guard.confirmAccountKeyReplacement(reason)) === true : false;
}

// A key bound to an account is replaced by any account the device has not
// synced with; registration and the guest upgrade always reach such an
// account, so they ask before the server acts.
function isSyncKeyBoundToAccount(preferences: SyncPreferencesRecord): boolean {
  return typeof preferences.accountId === "string" && preferences.accountId.length > 0;
}

// A key used before the account binding existed names no account, so a
// connection or a sync it served counts as another account's. A guest session
// is the exception: its minted key encrypted nothing, a guest cannot sync.
function mayServeAnotherAccount(
  preferences: SyncPreferencesRecord,
  accountId: string | undefined,
): boolean {
  if (isSyncKeyBoundToAccount(preferences)) {
    return preferences.accountId !== accountId;
  }
  return (
    (preferences.setupStatus === "connected" &&
      preferences.guestSessionExpiresAt === null) ||
    preferences.lastRemoteGeneration !== null ||
    preferences.lastSyncedAt !== null
  );
}

// Recovery adopts the signed-in account's own key, so it drops a key that may
// serve any other account (an unnamed one counts as other), or another key of
// this account. One question covers both. Asked after the phrase opened the
// package and before the device attach; null means go on. The stored record is
// read too: the caller's copy may predate a sign-in.
async function confirmRecoveryKeyAdoption(
  storage: LocalAppStorage,
  preferences: SyncPreferencesRecord,
  accountId: string | undefined,
  guard: AccountKeyReplacementGuard | undefined,
  start: SyncSecretsStart,
  masterKeyHex: string,
): Promise<{ ok: false; errorCode: SyncRecoverErrorCode } | null> {
  const stored = await storage.readSyncPreferencesRecord().catch(() => null);
  const servesAnother =
    mayServeAnotherAccount(preferences, accountId) ||
    (stored !== null && mayServeAnotherAccount(stored, accountId));
  if (!servesAnother && !replacesStartKey(start, masterKeyHex)) {
    return null;
  }
  if (
    !(await isAccountKeyReplacementConfirmed(
      guard,
      servesAnother ? "other_account" : "same_account",
    ))
  ) {
    return { ok: false, errorCode: "account_key_replacement_declined" };
  }
  if (readSyncWipeEpoch() !== start.wipeEpoch) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  return null;
}

// Called right after the keyed secrets are written, so the phrase is held for
// exactly the key the device now uses.
async function settleNewAccountKey(
  storage: LocalAppStorage,
  keyed: AccountKeyedSecrets,
): Promise<{ accountKeyReset?: true }> {
  if (keyed.recoveryPhrase === null) {
    return {};
  }
  holdAccountChangeRecoveryPhrase(keyed.recoveryPhrase, keyed.secrets.masterKeyHex);
  await forgetReplacedDevice(storage);
  return { accountKeyReset: true };
}

// The stored secrets name a new device id, so the list and the keys of the old
// one are of no use. The sign-in stands without it: a run of protocol v2 finds
// keys of another id and removes them before it makes new ones.
async function forgetReplacedDevice(storage: LocalAppStorage): Promise<void> {
  dropConfirmedPhraseKeys();
  if (PROTOCOL_V2_ENABLED) {
    await clearDeviceRegistry(defaultDeviceKeyStore, storage, "identity_gone").catch(
      () => undefined,
    );
  }
}

export type UploadOverBackupGuard = {
  // Invoked only when the policy above fires. Resolving false (the safe
  // dismissal answer) aborts the upload with "upload_over_backup_declined".
  // `probe` names what the probe found (a stored backup's generation and
  // checksum, or none), so a caller that remembers an answer can tell a
  // changed server state from the one that was confirmed.
  // `other_phone`: the diary here is not based on the stored backup, which can
  // hold records another phone saved since.
  // `lost_diary`: the same, where the records on this device were lost with its
  // local database.
  // `earlier_phrase`: the first backup waits since before the recovery phrase
  // changed, and opens with the earlier phrase alone.
  confirmUploadOverExistingBackup: (
    probe?: string,
    reason?: "other_phone" | "lost_diary" | "earlier_phrase",
  ) => Promise<boolean>;
  // Protocol v2 only. A change of the recovery phrase, or a start-over (`isStartOver`),
  // was begun here and is not finished. Only `true` gives it up: the earlier phrase then
  // stays in force, and the devices of `removes` stay in the list. The one shown for the
  // change opens nothing; `canStillArrive` of the news says whether only the server's
  // word stands for that.
  // Without it the upload ends with "phrase_change_waiting" or "start_over_waiting".
  confirmGivingUpPhraseChange?: (input: {
    removes: readonly ListedDevice[];
    isStartOver: boolean;
  }) => Promise<boolean>;
};

/**
 * Rollback guard policy for `runSyncRestore`: `lastRemoteGeneration` is the
 * device's floor — the highest generation it has uploaded or restored. A blob
 * whose sealed generation is below it, or a legacy blob that seals none, may
 * be an older backup the server is replaying. A device without a floor has
 * nothing to compare against.
 */
function requiresRestoreOlderBackupConfirmation(input: {
  rollbackFloor: number | null;
  sealedGeneration: number | null;
}): boolean {
  if (input.rollbackFloor === null) {
    return false;
  }
  return input.sealedGeneration === null || input.sealedGeneration < input.rollbackFloor;
}

export type RestoreOlderBackupGuard = {
  // Invoked only when the policy above fires. Resolving false (the safe
  // dismissal answer) aborts the restore with "restore_older_backup_declined".
  confirmRestoreOlderBackup: () => Promise<boolean>;
};

type SyncAPIClientFactory = (baseURL: string) => SyncAPIClient;
type ManagedCloudAPIClientFactory = (baseURL: string) => ManagedCloudAPIClient;

export type ConnectSyncAccountResult =
  | {
      ok: true;
      capabilities: SyncCapabilityDocument;
      preferences: SyncPreferencesRecord;
      // recoveryCode is the plaintext account-level recovery code returned by
      // the server exactly once at register. It is undefined on login (the
      // server never reissues an existing recovery code). The caller is
      // expected to surface it once to the owner and then forget it.
      recoveryCode?: string;
      // The managed Account ID (grouped display form) the server generated at
      // register, set alongside recoveryCode so both are shown in one reveal.
      // Memory only: never written to a store.
      accountLogin?: string;
      // Set when the sign-in reached another account and replaced the sync
      // key; its phrase waits in the account-change buffer, never here.
      accountKeyReset?: true;
    }
  | {
      // totpChallengeRequired indicates the password verified but the account
      // has TOTP enabled. The connection is NOT established yet. The caller
      // owns the challenge id (memory-only) and must drive the user through
      // `completeTOTPChallenge` then call `finalizeSyncTOTPLogin` with the
      // resulting session token to finish setup.
      ok: true;
      totpChallengeRequired: true;
      challengeID: string;
      challengeExpiresAt: string;
      preferences: SyncPreferencesRecord;
      accountID: string;
      // For finalizeSyncSessionAfterTOTP: what this sign-in started from.
      start: SyncSecretsStart;
    }
  | {
      ok: false;
      errorCode: SyncConnectErrorCode;
      // Set when register created the account but a later step failed: the
      // only copy of the recovery code, to be shown like a successful one.
      recoveryCode?: string;
      // The managed Account ID issued with that recovery code; without it the
      // new account cannot be signed in to. Memory only.
      accountLogin?: string;
      retryAfterSeconds?: number;
    };

export async function connectSyncAccount(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  credentials: { login: string; password: string },
  mode: "register" | "login",
  now: Date,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
): Promise<ConnectSyncAccountResult> {
  // A managed registration carries no identifier: the server generates the
  // Account ID. Every other path needs the typed login, and a managed sign-in
  // needs it in the Account ID shape.
  let login = credentials.login.trim();
  if (!(preferences.mode === "managed" && mode === "register")) {
    if (login.length === 0) {
      return { ok: false, errorCode: "login_required" };
    }
    if (preferences.mode === "managed") {
      const accountId = normalizeManagedAccountId(login);
      if (accountId === null) {
        return { ok: false, errorCode: "account_id_invalid" };
      }
      login = accountId;
    }
  }
  if (credentials.password.length === 0) {
    return { ok: false, errorCode: "password_required" };
  }
  // A new password is checked here, so that the person is told why instead of
  // getting the server's invalid_registration_input. A sign-in is exempt: an
  // account from before can hold a password these rules refuse.
  let newPassword: AcceptedPassword | null = null;
  if (mode === "register") {
    // A managed Account ID is issued by this request, so there is no name yet.
    const check = checkNewSyncPassword(credentials.password, {
      signInNames: [preferences.mode === "managed" ? "" : login],
    });
    if (!check.ok) {
      return { ok: false, errorCode: check.errorCode };
    }
    newPassword = check.password;
  }
  // The managed cloud generates its own identifier, so only a self-hosted
  // login is length-checked here.
  if (
    mode === "register" &&
    preferences.mode === "self_hosted" &&
    !isSyncLoginLengthValid(login)
  ) {
    return { ok: false, errorCode: "login_invalid_length" };
  }

  const normalizedEndpoint = normalizeSyncEndpoint(
    preferences.mode,
    preferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return normalizedEndpoint;
  }

  const { start, secrets } = await readSyncSecretsStart(secretStore);
  const { wipeEpoch } = start;
  if (!secrets) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  // A declined registration must not create the account, so it asks first.
  const replacementConfirmed = mode === "register" && isSyncKeyBoundToAccount(preferences);
  if (
    replacementConfirmed &&
    !(await isAccountKeyReplacementConfirmed(accountKeyReplacementGuard))
  ) {
    return { ok: false, errorCode: "account_key_replacement_declined" };
  }
  // A wipe during the prompt ends the sign-in before the server hears more.
  if (readSyncWipeEpoch() !== wipeEpoch) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  const confirmKeyReplacement = async (keyed: AccountKeyedSecrets): Promise<boolean> =>
    keyed.recoveryPhrase === null ||
    replacementConfirmed ||
    (await isAccountKeyReplacementConfirmed(accountKeyReplacementGuard));

  if (preferences.mode === "managed") {
    const managedClient = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const authResult =
      newPassword !== null
        ? await managedClient.register({ password: newPassword })
        : await managedClient.login({
            login,
            password: credentials.password,
          });
    if (!authResult.ok) {
      return withRetryAfter(
        {
          ok: false,
          errorCode:
            mode === "register" && !authResult.notSent && isAnswerLost(authResult.errorCode)
              ? "managed_registration_unconfirmed"
              : mapManagedConnectAPIError(authResult.errorCode),
        },
        authResult,
      );
    }

    // Login may legitimately succeed at the password layer and then defer the
    // session until the TOTP second factor is satisfied. The server returns an
    // empty session_token + a totp_challenge handoff. We must NOT persist the
    // empty token; the caller drives the challenge UI and finalises later.
    if (authResult.auth.totpChallenge) {
      return {
        ok: true,
        totpChallengeRequired: true,
        challengeID: authResult.auth.totpChallenge.challengeID,
        challengeExpiresAt: authResult.auth.totpChallenge.challengeExpiresAt,
        accountID: authResult.auth.accountID,
        preferences,
        start,
      };
    }

    const keyed = keySecretsForAccount(
      secrets,
      preferences,
      authResult.auth.accountID,
      now,
    );
    if (!(await confirmKeyReplacement(keyed))) {
      return { ok: false, errorCode: "account_key_replacement_declined" };
    }
    // A register has already created the account: its recovery code and
    // Account ID are issued once, so they still reach the caller.
    const failAfterRefusal = (refusal: SyncSecretsRefusal) => {
      const { recoveryCode, login: issuedLogin } = authResult.auth;
      const errorCode = supersededCode(refusal);
      if (!recoveryCode) {
        return { ok: false as const, errorCode };
      }
      return {
        ok: false as const,
        errorCode,
        recoveryCode,
        ...(issuedLogin.length > 0 ? { accountLogin: issuedLogin } : {}),
      };
    };
    // Before the billing cache is dropped: it may be the standing session's.
    const refusedEarly = await readSyncSecretsRefusal(secretStore, start);
    if (refusedEarly) {
      return failAfterRefusal(refusedEarly);
    }
    // New managed session (possibly a different account): drop billing-cache
    // state derived under the previous session BEFORE the new session is
    // stored, so a stop in between never leaves the previous account's
    // snapshot readable as this session's offline grace. The post-connect
    // billing refresh repopulates it.
    await storage.updateManagedBillingCacheRecord(resetManagedBillingCacheAtSessionBoundary);
    const refusal = await changeSyncSecretsSince(
      secretStore,
      start,
      (current) =>
        applyManagedAuthResultToSecrets(
          { ...keyedRecordOver(keyed, current), ...NO_SESSION_TOKEN },
          authResult.auth,
        ),
      writeNewManagedSession,
    );
    if (refusal) {
      return failAfterRefusal(refusal);
    }
    const keyReset = await settleNewAccountKey(storage, keyed);

    const signedInPreferences: SyncPreferencesRecord = {
      ...bindSyncPreferencesToAccount(preferences, authResult.auth.accountID),
      normalizedEndpoint: normalizedEndpoint.endpoint.baseURL,
      setupStatus: "connected",
      // A real register/login/TOTP-finalized session is never a guest —
      // clear any stale marker left by an earlier guest-partner session on
      // this device (see SyncPreferencesRecord.guestSessionExpiresAt).
      guestSessionExpiresAt: null,
      guestSessionRenewable: false,
    };
    const nextPreferences = await writeSignedInPreferences(
      storage,
      signedInPreferences,
      preferences,
      authResult.auth.accountID,
      wipeEpoch,
    );
    if (!nextPreferences) {
      return failAfterRefusal("wiped");
    }
    await discardPreviousSessionBillingCache(storage);

    const success: {
      ok: true;
      capabilities: SyncCapabilityDocument;
      preferences: SyncPreferencesRecord;
      recoveryCode?: string;
      accountLogin?: string;
      accountKeyReset?: true;
    } = {
      ok: true,
      capabilities: buildManagedCapabilitiesDocument(
        authResult.auth.entitlement.syncAllowed,
      ),
      preferences: nextPreferences,
      ...keyReset,
    };
    if (authResult.auth.recoveryCode) {
      success.recoveryCode = authResult.auth.recoveryCode;
      if (authResult.auth.login.length > 0) {
        success.accountLogin = authResult.auth.login;
      }
    }
    return success;
  }

  const { baseURL } = normalizedEndpoint.endpoint;
  const client = apiClientFactory(baseURL);
  const authResult =
    newPassword !== null
      ? await client.register({ login, password: newPassword })
      : await client.login({
          login,
          password: credentials.password,
          ...(await readDeviceKnownAt(storage, secrets, baseURL)),
        });
  if (!authResult.ok) {
    return withRetryAfter(
      {
        ok: false,
        errorCode:
          mode === "register" && !authResult.notSent && isAnswerLost(authResult.errorCode)
            ? "registration_unconfirmed"
            : mode === "login" && authResult.errorCode === "rate_limited"
              ? "sign_in_rate_limited"
              : mapConnectAPIError(authResult.errorCode),
      },
      authResult,
    );
  }

  // See managed branch above for the rationale: TOTP-enabled login defers the
  // real session until the caller completes the challenge, so we bail out
  // before any device/blob/recovery-key handshake runs against an empty token.
  if (authResult.auth.totpChallenge) {
    return {
      ok: true,
      totpChallengeRequired: true,
      challengeID: authResult.auth.totpChallenge.challengeID,
      challengeExpiresAt: authResult.auth.totpChallenge.challengeExpiresAt,
      accountID: authResult.auth.accountID,
      preferences,
      start,
    };
  }

  // The account exists from here on and the server never reissues its
  // recovery code, so a later failure still hands the code to the caller.
  const issuedRecoveryCode = authResult.auth.recoveryCode;
  const failAfterRegister = (errorCode: SyncConnectErrorCode): ConnectSyncAccountResult =>
    issuedRecoveryCode
      ? { ok: false, errorCode, recoveryCode: issuedRecoveryCode }
      : { ok: false, errorCode };

  const capabilitiesResult = await client.getCapabilities(authResult.auth.sessionToken);
  if (!capabilitiesResult.ok) {
    return failAfterRegister(mapConnectAPIError(capabilitiesResult.errorCode));
  }

  const keyed = keySecretsForAccount(secrets, preferences, authResult.auth.accountID, now);
  if (!(await confirmKeyReplacement(keyed))) {
    return failAfterRegister("account_key_replacement_declined");
  }
  const refusedBeforeAttach = await readSyncSecretsRefusal(secretStore, start);
  if (refusedBeforeAttach) {
    return failAfterRegister(supersededCode(refusedBeforeAttach));
  }
  const attachDeviceResult = await client.attachDevice(authResult.auth.sessionToken, {
    deviceID: keyed.secrets.device.deviceID,
    deviceLabel: wireDeviceLabel(keyed.secrets.device.deviceLabel),
  });
  if (!attachDeviceResult.ok) {
    return failAfterRegister(mapConnectAPIError(attachDeviceResult.errorCode));
  }

  // Only a fresh account stores its package here. On login the stored package
  // may guard an existing backup, so the upload replaces it after the
  // overwrite confirm and the step-up prompt. Protocol v2 stores its own package
  // with the first list, and a server that holds a protocol 1 package takes none.
  if (mode === "register" && !PROTOCOL_V2_ENABLED) {
    const refusedBeforePackage = await readSyncSecretsRefusal(secretStore, start);
    if (refusedBeforePackage) {
      await releaseRefusedDevice(
        client,
        authResult.auth.sessionToken,
        secretStore,
        keyed.secrets,
        normalizedEndpoint.endpoint.baseURL,
        refusedBeforePackage,
      );
      return failAfterRegister(supersededCode(refusedBeforePackage));
    }
    const syncedRecoveryKey = await syncRecoveryKeyIfSupported(
      client,
      authResult.auth.sessionToken,
      capabilitiesResult.capabilities,
      keyed.secrets.wrappedKey,
      { currentPassword: credentials.password },
    );
    // A step-up refusal does not fail the connect: the next upload prompts.
    if (!syncedRecoveryKey.ok && !isRecoveryKeyStepUpCode(syncedRecoveryKey.errorCode)) {
      await releaseAttachedDevice(client, authResult.auth.sessionToken, keyed.secrets);
      return failAfterRegister(mapConnectAPIError(syncedRecoveryKey.errorCode));
    }
  }

  const refusal = await changeSyncSecretsSince(
    secretStore,
    start,
    (current) => ({
      ...keyedRecordOver(keyed, current),
      ...bindSessionToken(
        authResult.auth.sessionToken,
        normalizedEndpoint.endpoint.baseURL,
      ),
    }),
    writeNewSelfHostedSession,
  );
  if (refusal) {
    await releaseRefusedDevice(
      client,
      authResult.auth.sessionToken,
      secretStore,
      keyed.secrets,
      normalizedEndpoint.endpoint.baseURL,
      refusal,
    );
    return failAfterRegister(supersededCode(refusal));
  }
  const keyReset = await settleNewAccountKey(storage, keyed);

  const signedInPreferences: SyncPreferencesRecord = {
    ...bindSyncPreferencesToAccount(preferences, authResult.auth.accountID),
    normalizedEndpoint: normalizedEndpoint.endpoint.baseURL,
    setupStatus: "connected",
    // Self-hosted community sync has no guest-partner concept; clear any
    // stale marker carried over from a prior managed guest session.
    guestSessionExpiresAt: null,
    guestSessionRenewable: false,
  };
  const nextPreferences = await writeSignedInPreferences(
    storage,
    signedInPreferences,
    preferences,
    authResult.auth.accountID,
    wipeEpoch,
  );
  if (!nextPreferences) {
    await releaseAttachedDevice(client, authResult.auth.sessionToken, keyed.secrets);
    return failAfterRegister("sync_not_prepared");
  }

  const success: {
    ok: true;
    capabilities: SyncCapabilityDocument;
    preferences: SyncPreferencesRecord;
    recoveryCode?: string;
    accountKeyReset?: true;
  } = {
    ok: true,
    capabilities: capabilitiesResult.capabilities,
    preferences: nextPreferences,
    ...keyReset,
  };
  if (authResult.auth.recoveryCode) {
    success.recoveryCode = authResult.auth.recoveryCode;
  }
  return success;
}

/**
 * finalizeSyncSessionAfterTOTP completes a sync setup whose initial login was
 * deferred by a TOTP challenge. After the UI runs
 * `completeTOTPChallenge` (from sync-totp-service) and obtains a real
 * session token, this helper takes over the rest of the connect handshake:
 *
 * - for managed: pulls the latest session/entitlement, persists the managed
 *   session token, and writes connected preferences;
 * - for self-hosted: getCapabilities + attachDevice + recovery-key sync,
 *   then persists the session token and connected preferences.
 *
 * The function deliberately mirrors the post-auth tail of `connectSyncAccount`
 * so both entry points (password-only login and post-TOTP login) leave the
 * local state in the same shape.
 */
export async function finalizeSyncSessionAfterTOTP(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  // The refresh fields are optional so a caller that only has the session
  // token still compiles; a managed login that received a refresh token passes
  // it through here, or the finalized session would silently lose the ability
  // to renew itself and expire in hours.
  input: {
    sessionToken: string;
    // What the password step started from. The screen always passes it; without
    // it a key replaced between the password and the code goes unnoticed.
    start?: SyncSecretsStart;
    sessionExpiresAt?: string;
    refreshToken?: string;
    refreshTokenExpiresAt?: string;
    // The self-hosted account the challenge signed in to; managed reads it
    // from the session. Absent, the rollback floor starts over.
    accountID?: string;
  },
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  now: Date = new Date(),
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
): Promise<
  | {
      ok: true;
      capabilities: SyncCapabilityDocument;
      preferences: SyncPreferencesRecord;
      // As on connectSyncAccount: the sign-in replaced the sync key.
      accountKeyReset?: true;
    }
  | ({
      ok: false;
      errorCode: SyncConnectErrorCode;
    } & SyncRetryAfter)
> {
  if (input.sessionToken.length === 0) {
    return { ok: false, errorCode: "unauthorized" };
  }

  const normalizedEndpoint = normalizeSyncEndpoint(
    preferences.mode,
    preferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return normalizedEndpoint;
  }

  const { start: startNow, secrets } = await readSyncSecretsStart(secretStore);
  const start = input.start ?? startNow;
  const { wipeEpoch } = start;
  if (!secrets) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }

  if (preferences.mode === "managed") {
    const managedClient = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    // The completeTOTPChallenge response collapsed entitlement to satisfy the
    // unified SyncAuthResult shape. Re-read the session here so we persist the
    // managed capabilities document with the right syncAllowed flag.
    const sessionResult = await managedClient.getSession(input.sessionToken);
    if (!sessionResult.ok) {
      return withRetryAfter(
        { ok: false, errorCode: mapManagedConnectAPIError(sessionResult.errorCode) },
        sessionResult,
      );
    }

    const keyed = keySecretsForAccount(
      secrets,
      preferences,
      sessionResult.session.accountID,
      now,
    );
    if (
      keyed.recoveryPhrase !== null &&
      !(await isAccountKeyReplacementConfirmed(accountKeyReplacementGuard))
    ) {
      return { ok: false, errorCode: "account_key_replacement_declined" };
    }
    const refusedEarly = await readSyncSecretsRefusal(secretStore, start);
    if (refusedEarly) {
      return { ok: false, errorCode: supersededCode(refusedEarly) };
    }
    // Same session-boundary purge as the password-only connect path, before
    // the new session is stored.
    await storage.updateManagedBillingCacheRecord(resetManagedBillingCacheAtSessionBoundary);
    const refusal = await changeSyncSecretsSince(
      secretStore,
      start,
      (current) => ({
        ...keyedRecordOver(keyed, current),
        ...NO_SESSION_TOKEN,
        managedAuthSessionToken: input.sessionToken,
        managedAuthSessionExpiresAt: input.sessionExpiresAt ?? null,
        managedRefreshToken: input.refreshToken ?? null,
        managedRefreshTokenExpiresAt: input.refreshTokenExpiresAt ?? null,
      }),
      writeNewManagedSession,
    );
    if (refusal) {
      return { ok: false, errorCode: supersededCode(refusal) };
    }
    const keyReset = await settleNewAccountKey(storage, keyed);

    const signedInPreferences: SyncPreferencesRecord = {
      ...bindSyncPreferencesToAccount(preferences, sessionResult.session.accountID),
      normalizedEndpoint: normalizedEndpoint.endpoint.baseURL,
      setupStatus: "connected",
      // A real register/login/TOTP-finalized session is never a guest —
      // clear any stale marker left by an earlier guest-partner session on
      // this device (see SyncPreferencesRecord.guestSessionExpiresAt).
      guestSessionExpiresAt: null,
      guestSessionRenewable: false,
    };
    const nextPreferences = await writeSignedInPreferences(
      storage,
      signedInPreferences,
      preferences,
      sessionResult.session.accountID,
      wipeEpoch,
    );
    if (!nextPreferences) {
      return { ok: false, errorCode: "sync_not_prepared" };
    }
    await discardPreviousSessionBillingCache(storage);

    return {
      ok: true,
      capabilities: buildManagedCapabilitiesDocument(
        sessionResult.session.entitlement.syncAllowed,
      ),
      preferences: nextPreferences,
      ...keyReset,
    };
  }

  const client = apiClientFactory(normalizedEndpoint.endpoint.baseURL);
  const capabilitiesResult = await client.getCapabilities(input.sessionToken);
  if (!capabilitiesResult.ok) {
    return withRetryAfter(
      { ok: false, errorCode: mapConnectAPIError(capabilitiesResult.errorCode) },
      capabilitiesResult,
    );
  }

  const keyed = keySecretsForAccount(secrets, preferences, input.accountID, now);
  if (
    keyed.recoveryPhrase !== null &&
    !(await isAccountKeyReplacementConfirmed(accountKeyReplacementGuard))
  ) {
    return { ok: false, errorCode: "account_key_replacement_declined" };
  }
  const refusedBeforeAttach = await readSyncSecretsRefusal(secretStore, start);
  if (refusedBeforeAttach) {
    return { ok: false, errorCode: supersededCode(refusedBeforeAttach) };
  }
  const attachDeviceResult = await client.attachDevice(input.sessionToken, {
    deviceID: keyed.secrets.device.deviceID,
    deviceLabel: wireDeviceLabel(keyed.secrets.device.deviceLabel),
  });
  if (!attachDeviceResult.ok) {
    return withRetryAfter(
      { ok: false, errorCode: mapConnectAPIError(attachDeviceResult.errorCode) },
      attachDeviceResult,
    );
  }

  // A TOTP challenge only follows a login, so the package is left to the
  // upload, as on a login connect.
  const refusal = await changeSyncSecretsSince(
    secretStore,
    start,
    (current) => ({
      ...keyedRecordOver(keyed, current),
      ...bindSessionToken(input.sessionToken, normalizedEndpoint.endpoint.baseURL),
    }),
    writeNewSelfHostedSession,
  );
  if (refusal) {
    await releaseRefusedDevice(
      client,
      input.sessionToken,
      secretStore,
      keyed.secrets,
      normalizedEndpoint.endpoint.baseURL,
      refusal,
    );
    return { ok: false, errorCode: supersededCode(refusal) };
  }
  const keyReset = await settleNewAccountKey(storage, keyed);

  const signedInPreferences: SyncPreferencesRecord = {
    ...bindSyncPreferencesToAccount(preferences, input.accountID),
    normalizedEndpoint: normalizedEndpoint.endpoint.baseURL,
    setupStatus: "connected",
    // Self-hosted community sync has no guest-partner concept; clear any
    // stale marker carried over from a prior managed guest session.
    guestSessionExpiresAt: null,
    guestSessionRenewable: false,
  };
  const nextPreferences = await writeSignedInPreferences(
    storage,
    signedInPreferences,
    preferences,
    input.accountID,
    wipeEpoch,
  );
  if (!nextPreferences) {
    await releaseAttachedDevice(client, input.sessionToken, keyed.secrets);
    return { ok: false, errorCode: "sync_not_prepared" };
  }

  return {
    ok: true,
    capabilities: capabilitiesResult.capabilities,
    preferences: nextPreferences,
    ...keyReset,
  };
}

// True when the store holds a managed session other than the one a guest
// accept started with. No capture (undefined) means no check.
function managedSessionAppearedSince(
  secrets: SyncSecretsRecord | null,
  tokenAtStart: string | null | undefined,
): boolean {
  if (tokenAtStart === undefined) {
    return false;
  }
  const current = secrets?.managedAuthSessionToken ?? null;
  return current !== null && current !== tokenAtStart;
}

/**
 * persistGuestPartnerSession persists the session minted by the
 * unauthenticated guest-partner-accept endpoint using the same mechanics as
 * a normal managed connect (see the managed branch of `connectSyncAccount`
 * above): the session token replaces `managedAuthSessionToken` in the
 * secure-storage-backed `SyncSecretsRecord` (never the sync session token, which
 * is reserved for self-hosted community sync), preferences are forced to
 * managed/connected, and the managed-billing cache is reset for the new
 * account boundary — identical to what a fresh managed register/login does.
 *
 * Unlike `connectSyncAccount`, there is no prior "prepare local sync" step to
 * require here: a guest account is reachable only through a single-use
 * invite link and must accept in one tap with no form, so when the device
 * has no local sync secrets yet this generates a fresh `SyncSecretsRecord`
 * (the same generator `prepareSyncSetup` uses internally) instead of failing
 * closed with `sync_not_prepared`. A device that already prepared local sync
 * (or is already managed-connected) keeps its existing device/master-key
 * material untouched — this only ever overwrites the auth-session fields on
 * top of an existing record, so it can never silently regenerate keys out
 * from under an already-set-up device.
 *
 * The `guestSessionExpiresAt` preference is the ONLY local marker that this
 * device's managed session is a guest one (see the field's doc comment on
 * `SyncPreferencesRecord`), and it records the moment this device loses
 * access if it does nothing.
 *
 * A guest that declared refresh support gets a short access session plus a
 * refresh token, exactly like any other managed client, so the refresh
 * material is persisted and `ensureFreshManagedSession` renews it with no
 * special-casing. That deadline is the refresh token's, and it slides
 * forward on every use — `guestSessionRenewable` records that, so the "save
 * your access" nudge withholds a countdown it would otherwise name wrongly.
 * A guest without refresh material keeps the long session and the accurate
 * countdown it has always had.
 */
export async function persistGuestPartnerSession(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  input: {
    sessionToken: string;
    sessionExpiresAt: string;
    refreshToken?: string;
    refreshTokenExpiresAt?: string;
  },
  now: Date,
  // Captured by the caller before the accept request went out.
  wipeEpoch: number = readSyncWipeEpoch(),
  // The managed session token the device held when the accept started (null
  // for none), also captured before the request. A different token in the
  // store now belongs to a session that appeared meanwhile, which a guest
  // accept never replaces. Left undefined, no such check is made.
  sessionTokenAtStart?: string | null,
): Promise<
  | {
      ok: true;
      capabilities: SyncCapabilityDocument;
      preferences: SyncPreferencesRecord;
    }
  | { ok: false; errorCode: "sync_not_prepared" }
> {
  const existingSecrets = await secretStore.readSyncSecrets();
  if (managedSessionAppearedSince(existingSecrets, sessionTokenAtStart)) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  const baseSecrets: SyncSecretsRecord =
    existingSecrets ?? createSyncSecretsRecord("", now).record;

  // Both refresh fields arrive together or not at all (the client mapper
  // enforces that), so one check decides whether this session renews. The
  // check has to be the narrowing expression itself rather than a precomputed
  // boolean: through a boolean the compiler cannot see the fields are set,
  // and the `?? null` it would then demand is a branch nothing can reach.
  //
  // Either shape is written whole, nulls included: refresh material left over
  // from an earlier owner session on this device must never survive into a
  // guest one — inheriting it would let the guest session mint sessions for
  // somebody else's account.
  const refreshFields =
    input.refreshToken && input.refreshTokenExpiresAt
      ? {
          managedAuthSessionExpiresAt: input.sessionExpiresAt,
          managedRefreshToken: input.refreshToken,
          managedRefreshTokenExpiresAt: input.refreshTokenExpiresAt,
        }
      : {
          managedAuthSessionExpiresAt: null,
          managedRefreshToken: null,
          managedRefreshTokenExpiresAt: null,
        };

  // New account boundary (a guest account is always freshly minted): drop
  // any billing-cache state derived under a previous session before the guest
  // session is stored, same as a normal managed connect.
  if (readSyncWipeEpoch() !== wipeEpoch) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  await storage.updateManagedBillingCacheRecord(resetManagedBillingCacheAtSessionBoundary);
  // Read again after the awaits above: a sign-in that landed in the meantime
  // owns the record now, and its session is not this accept's to replace.
  if (
    sessionTokenAtStart !== undefined &&
    managedSessionAppearedSince(await secretStore.readSyncSecrets(), sessionTokenAtStart)
  ) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  if (
    !(await writeNewManagedSession(
      secretStore,
      {
        ...baseSecrets,
        ...NO_SESSION_TOKEN,
        managedAuthSessionToken: input.sessionToken,
        ...refreshFields,
      },
      wipeEpoch,
    ))
  ) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }

  const nextPreferences: SyncPreferencesRecord = {
    // A guest account is always freshly minted, so the floor of the previous
    // account never carries over. The kept key stays bound to the account it
    // served (a guest has no sync entitlement, so it uploads nothing with it):
    // a later sign-in to any other account still replaces it. A key minted
    // here served no account yet.
    ...preferences,
    accountId: existingSecrets ? preferences.accountId : null,
    lastRemoteGeneration: null,
    lastSyncedAt: null,
    mode: "managed",
    endpointInput: "",
    normalizedEndpoint: MANAGED_SYNC_BASE_URL,
    setupStatus: "connected",
    // The deadline this device faces if it does nothing: the refresh token's
    // when there is one to renew with, the session's own when there is not.
    guestSessionExpiresAt:
      refreshFields.managedRefreshTokenExpiresAt ?? input.sessionExpiresAt,
    guestSessionRenewable: refreshFields.managedRefreshToken !== null,
  };
  const keptConsent = consentAfterDestinationChange(
    await storage.readSyncPreferencesRecord(),
    nextPreferences,
  );
  if (readSyncWipeEpoch() !== wipeEpoch) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  await storage.writeSyncPreferencesRecord(nextPreferences, {
    pendingBlobWrites: [],
    ...(keptConsent ? { dataSharingConsent: keptConsent } : {}),
  });
  await discardPreviousSessionBillingCache(storage);

  return {
    ok: true,
    // Guest partner accounts carry no sync entitlement by construction
    // (server-side SyncEntitlement.SyncAllowed=false — see
    // PartnerService.AcceptInviteAsGuest in the managed cloud) — never
    // inferred from a client guess, and the guest endpoint's response has no
    // entitlement field to read one from anyway.
    capabilities: buildManagedCapabilitiesDocument(false),
    preferences: nextPreferences,
  };
}

export type UpgradeGuestPartnerAccountErrorCode =
  | SyncProofErrorCode
  | "unauthorized"
  | "account_not_guest"
  | "invalid_registration_input"
  | "registration_failed"
  | "rate_limited"
  | "network_failed"
  | "account_key_replacement_declined"
  | "generic";

export type UpgradeGuestPartnerAccountResult =
  | {
      ok: true;
      accountID: string;
      // The Account ID the account now signs in with (grouped display form),
      // shown with the recovery code and never stored.
      login: string;
      // recoveryCode is the plaintext account-level recovery code, returned
      // exactly once by the server (same contract as the register-flow
      // code) and never re-fetchable. The caller must surface it once and
      // then forget it.
      recoveryCode: string;
      preferences: SyncPreferencesRecord;
      // As on connectSyncAccount: the key last served another account and was
      // replaced; its phrase waits in the account-change buffer.
      accountKeyReset?: true;
    }
  | {
      ok: false;
      errorCode: UpgradeGuestPartnerAccountErrorCode;
      // preferences is always returned (even on failure) so the caller can
      // refresh its state in one place: it differs from the input only when
      // errorCode is "account_not_guest", where guestSessionExpiresAt has
      // just been cleared — see below.
      preferences: SyncPreferencesRecord;
      // Only with "account_not_guest": binding to the upgraded account
      // replaced a key that served another one, as on a success.
      accountKeyReset?: true;
    };

/**
 * upgradeGuestPartnerAccount converts the guest-partner account behind this
 * device's CURRENT managed session into a normal password account with a server-generated Account ID
 * (POST /account/upgrade). Bearer auth is the stored managed session, renewed
 * and retried once on a 401 like every managed call; unlike
 * connectSyncAccount/persistGuestPartnerSession the upgrade itself never
 * issues or revokes a session, so it writes no secrets of its own — the same
 * managed session keeps authenticating every subsequent call after it succeeds.
 *
 * On success the local `guestSessionExpiresAt` marker is cleared so the
 * "Keep your access" CTA and expiry nudge disappear immediately, without
 * waiting for the next getSession() focus-load to notice. The same clear
 * also happens on `account_not_guest` (409): that code means the account
 * was already upgraded (on this device or another one) or was never a
 * guest in the first place — a benign convergence with server truth, not a
 * failure worth retrying, so the local marker is brought in line with it
 * right away instead of lingering until the next reload. The device binds to
 * the session's account exactly as on a success, so a retry after a lost
 * success reply does not leave the old key bound; when that account cannot
 * be read, nothing is written and the session read's error is returned, so
 * the retry stays offered.
 *
 * A success binds the device to the upgraded account like a sign-in: a key
 * last used with another account is replaced (its phrase goes to the gated
 * account-change reveal), and a key minted at the guest accept, bound to no
 * account, stays and is bound to this one.
 */
export async function upgradeGuestPartnerAccount(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  input: { password: AcceptedPassword },
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  now: Date = new Date(),
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
): Promise<UpgradeGuestPartnerAccountResult> {
  const wipeEpoch = readSyncWipeEpoch();
  const secrets = await secretStore.readSyncSecrets();
  if (!secrets?.managedAuthSessionToken) {
    return { ok: false, errorCode: "unauthorized", preferences };
  }
  // The upgrade cannot be undone, so a key bound to another account is
  // confirmed for replacement before the server is asked.
  if (
    isSyncKeyBoundToAccount(await readKeyAccountPreferences(storage, preferences)) &&
    !(await isAccountKeyReplacementConfirmed(accountKeyReplacementGuard))
  ) {
    return { ok: false, errorCode: "account_key_replacement_declined", preferences };
  }
  if (readSyncWipeEpoch() !== wipeEpoch) {
    return { ok: false, errorCode: "unauthorized", preferences };
  }

  const managedClient = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
  const credentials = { password: input.password };
  const result = await callWithManagedSession(
    secretStore,
    (sessionToken) => managedClient.upgradeGuestAccount(sessionToken, credentials),
    { managedClientFactory },
  );

  // A wipe during the request ended this device's session: nothing is written
  // back, and the screen treats it like any ended session.
  if (readSyncWipeEpoch() !== wipeEpoch) {
    return { ok: false, errorCode: "unauthorized", preferences };
  }

  if (!result.ok) {
    if (isManagedSessionEnded(result.errorCode)) {
      return { ok: false, errorCode: "unauthorized", preferences };
    }
    if (result.errorCode === "account_not_guest") {
      // A retry after a lost reply to an upgrade that landed: the session now
      // belongs to the upgraded account, so the device binds to it as on a
      // success.
      const sessionResult = await callWithManagedSession(
        secretStore,
        (sessionToken) => managedClient.getSession(sessionToken),
        { managedClientFactory },
      );
      if (readSyncWipeEpoch() !== wipeEpoch) {
        return { ok: false, errorCode: "unauthorized", preferences };
      }
      // Clearing the marker without the binding would hide the retry for good
      // and leave the old key bound, so an unread session keeps both as they are.
      if (!sessionResult.ok) {
        if (isManagedSessionEnded(sessionResult.errorCode)) {
          return { ok: false, errorCode: "unauthorized", preferences };
        }
        return {
          ok: false,
          errorCode: mapManagedSessionCallError(
            sessionResult.errorCode,
            mapUpgradeGuestPartnerAccountAPIError,
          ),
          preferences,
        };
      }
      const bound = await bindUpgradedGuestAccount(
        storage,
        secretStore,
        preferences,
        sessionResult.session.accountID,
        now,
        wipeEpoch,
      );
      if (bound === null) {
        return { ok: false, errorCode: "unauthorized", preferences };
      }
      return {
        ok: false,
        errorCode: "account_not_guest",
        preferences: bound.preferences,
        ...bound.keyReset,
      };
    }

    return {
      ok: false,
      errorCode: mapManagedSessionCallError(
        result.errorCode,
        mapUpgradeGuestPartnerAccountAPIError,
      ),
      preferences,
    };
  }

  const accountID = result.result.accountID;
  const bound = await bindUpgradedGuestAccount(
    storage,
    secretStore,
    preferences,
    accountID,
    now,
    wipeEpoch,
  );
  if (bound === null) {
    return { ok: false, errorCode: "unauthorized", preferences };
  }

  return {
    ok: true,
    accountID,
    login: result.result.login,
    recoveryCode: result.result.recoveryCode,
    preferences: bound.preferences,
    ...bound.keyReset,
  };
}

// Null when a wipe landed: the caller reports the ended session.
async function bindUpgradedGuestAccount(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  accountID: string,
  now: Date,
  wipeEpoch: number,
): Promise<{ preferences: SyncPreferencesRecord; keyReset: { accountKeyReset?: true } } | null> {
  // Re-read: the call may have renewed the session, and its tokens go over to
  // the new key.
  const currentSecrets = await secretStore.readSyncSecrets();
  const keyAccount = await readKeyAccountPreferences(storage, preferences);
  if (readSyncWipeEpoch() !== wipeEpoch) {
    return null;
  }
  let keyReset: { accountKeyReset?: true } = {};
  if (currentSecrets) {
    const keyed = keySecretsForAccount(currentSecrets, keyAccount, accountID, now);
    if (keyed.recoveryPhrase !== null) {
      if (
        !(await writeSyncSecretsUnlessWiped(
          secretStore,
          keyedRecordOver(keyed, currentSecrets),
          wipeEpoch,
        ))
      ) {
        return null;
      }
      keyReset = await settleNewAccountKey(storage, keyed);
    }
  }

  const nextPreferences = await writeSignedInPreferences(
    storage,
    {
      ...bindSyncPreferencesToAccount(preferences, accountID),
      guestSessionExpiresAt: null,
      guestSessionRenewable: false,
    },
    preferences,
    accountID,
    wipeEpoch,
  );
  return nextPreferences && { preferences: nextPreferences, keyReset };
}

function mapUpgradeGuestPartnerAccountAPIError(
  errorCode: ManagedCloudAPIErrorCode,
): UpgradeGuestPartnerAccountErrorCode {
  if (isSyncProofErrorCode(errorCode)) return errorCode;
  switch (errorCode) {
    case "unauthorized":
    case "invalid_registration_input":
    case "registration_failed":
    case "rate_limited":
    case "network_failed":
      return errorCode;
    default:
      return "generic";
  }
}

export async function loadConnectedSyncCapabilities(
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<
  | {
      ok: true;
      capabilities: SyncCapabilityDocument;
    }
  | {
      ok: false;
      errorCode: SyncConnectErrorCode;
    }
> {
  if (preferences.mode === "managed") {
    const secrets = await secretStore.readSyncSecrets();
    if (!secrets?.managedAuthSessionToken) {
      return {
        ok: false,
        errorCode: "unauthorized",
      };
    }

    const managedClient = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const sessionResult = await callWithManagedSession(
      secretStore,
      (sessionToken) => managedClient.getSession(sessionToken),
      { managedClientFactory },
    );
    if (!sessionResult.ok) {
      if (isManagedSessionEnded(sessionResult.errorCode)) {
        await clearSyncSessionToken(secretStore);
        return { ok: false, errorCode: "unauthorized" };
      }
      return {
        ok: false,
        errorCode: mapManagedSessionCallError(
          sessionResult.errorCode,
          mapManagedConnectAPIError,
        ),
      };
    }

    if (!sessionResult.session.entitlement.syncAllowed) {
      await clearSyncSessionToken(secretStore);
    }

    return {
      ok: true,
      capabilities: buildManagedCapabilitiesDocument(
        sessionResult.session.entitlement.syncAllowed,
      ),
    };
  }

  const prepared = await readPreparedSyncContext(secretStore, preferences);
  if (!prepared.ok) {
    return {
      ok: false,
      errorCode: mapPreparedContextToConnectError(prepared.errorCode),
    };
  }

  const client = apiClientFactory(prepared.baseURL);
  const capabilitiesResult = await client.getCapabilities(prepared.sessionToken);
  if (!capabilitiesResult.ok) {
    return {
      ok: false,
      errorCode: mapConnectAPIError(capabilitiesResult.errorCode),
    };
  }

  return {
    ok: true,
    capabilities: capabilitiesResult.capabilities,
  };
}

export async function recoverSyncAccess(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  credentials: { login: string; password: string },
  recoveryPhrase: string,
  now: Date,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
  join?: StateJoinOptions,
): Promise<
  | RecoverSyncAccessSuccess
  | {
      // The password verified but the account has TOTP on.
      // Nothing is stored yet; the caller completes the challenge and calls
      // `finalizeSyncRecoveryAfterTOTP` with the issued token and the phrase.
      ok: true;
      totpChallengeRequired: true;
      challengeID: string;
      challengeExpiresAt: string;
      start: SyncSecretsStart;
    }
  | RecoverSyncAccessFailure
> {
  let login = credentials.login.trim();
  if (login.length === 0) {
    return { ok: false, errorCode: "login_required" };
  }
  if (preferences.mode === "managed") {
    const accountId = normalizeManagedAccountId(login);
    if (accountId === null) {
      return { ok: false, errorCode: "account_id_invalid" };
    }
    login = accountId;
  }
  if (credentials.password.length === 0) {
    return { ok: false, errorCode: "password_required" };
  }
  if (preferences.deviceLabel.trim().length === 0) {
    return { ok: false, errorCode: "device_label_required" };
  }
  if (!isSyncDeviceLabelLengthValid(preferences.deviceLabel)) {
    return { ok: false, errorCode: "device_label_invalid_length" };
  }

  const normalizedRecoveryPhrase = recoveryPhrase.trim();
  if (normalizedRecoveryPhrase.length === 0) {
    return { ok: false, errorCode: "recovery_phrase_required" };
  }
  if (!isValidRecoveryPhrase(normalizedRecoveryPhrase)) {
    return { ok: false, errorCode: "invalid_recovery_phrase" };
  }

  const normalizedEndpoint = normalizeSyncEndpoint(
    preferences.mode,
    preferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return normalizedEndpoint;
  }

  const { start, secrets } = await readSyncSecretsStart(secretStore);
  if (preferences.mode === "managed") {
    const managedClient = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const authResult = await managedClient.login({
      login,
      password: credentials.password,
    });
    if (!authResult.ok) {
      return withRetryAfter(
        { ok: false, errorCode: mapManagedRecoverAPIError(authResult.errorCode) },
        authResult,
      );
    }
    // A deferred login carries no entitlement verdict yet; the resume reads it
    // from the post-challenge session.
    if (authResult.auth.totpChallenge) {
      return {
        ok: true,
        totpChallengeRequired: true,
        challengeID: authResult.auth.totpChallenge.challengeID,
        challengeExpiresAt: authResult.auth.totpChallenge.challengeExpiresAt,
        start,
      };
    }
    if (!authResult.auth.entitlement.syncAllowed) {
      return {
        ok: false,
        errorCode: "sync_not_allowed",
      };
    }

    return completeManagedRecovery(
      storage,
      secretStore,
      preferences,
      managedClient,
      apiClientFactory,
      normalizedEndpoint.endpoint.baseURL,
      authResult.auth,
      normalizedRecoveryPhrase,
      now,
      start,
      accountKeyReplacementGuard,
      join,
    );
  }

  const { baseURL } = normalizedEndpoint.endpoint;
  const client = apiClientFactory(baseURL);
  const authResult = await client.login({
    login,
    password: credentials.password,
    ...(await readDeviceKnownAt(storage, secrets, baseURL)),
  });
  if (!authResult.ok) {
    return withRetryAfter(
      {
        ok: false,
        errorCode:
          authResult.errorCode === "rate_limited"
            ? "sign_in_rate_limited"
            : mapRecoverAPIError(authResult.errorCode),
      },
      authResult,
    );
  }

  // The deferred login carries an empty session token; nothing may run on it.
  if (authResult.auth.totpChallenge) {
    return {
      ok: true,
      totpChallengeRequired: true,
      challengeID: authResult.auth.totpChallenge.challengeID,
      challengeExpiresAt: authResult.auth.totpChallenge.challengeExpiresAt,
      start,
    };
  }

  return completeCommunityRecovery(
    storage,
    secretStore,
    preferences,
    client,
    normalizedEndpoint.endpoint.baseURL,
    authResult.auth.sessionToken,
    authResult.auth.accountID,
    normalizedRecoveryPhrase,
    now,
    start,
    accountKeyReplacementGuard,
    join,
  );
}

async function completeManagedRecovery(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  managedClient: ManagedCloudAPIClient,
  apiClientFactory: SyncAPIClientFactory,
  baseURL: string,
  managedAuth: ManagedCloudSignedIn,
  normalizedRecoveryPhrase: string,
  now: Date,
  start: SyncSecretsStart,
  accountKeyReplacementGuard: AccountKeyReplacementGuard | undefined,
  join: StateJoinOptions | undefined,
): Promise<RecoverSyncAccessSuccess | RecoverSyncAccessFailure> {
  const syncSessionResult = await managedClient.createSyncSession(
    managedAuth.sessionToken,
  );
  if (!syncSessionResult.ok) {
    return withRetryAfter(
      {
        ok: false,
        errorCode: mapManagedRecoverAPIError(syncSessionResult.errorCode),
      },
      syncSessionResult,
    );
  }

  const client = apiClientFactory(baseURL);
  const signIn: ManagedRecoverySignIn = {
    storage,
    secretStore,
    preferences,
    client,
    baseURL,
    managedAuth,
    sessionToken: syncSessionResult.auth.sessionToken,
    now,
    start,
  };
  if (PROTOCOL_V2_ENABLED) {
    const joined = await recoverIntoList(
      { ...signIn, managedClient, accountId: managedAuth.accountID },
      normalizedRecoveryPhrase,
      join,
      (secrets) => storeManagedRecovery(signIn, secrets, true),
    );
    if (joined) {
      return joined;
    }
  }
  const recoveryKeyResult = await client.getRecoveryKey(
    syncSessionResult.auth.sessionToken,
  );
  if (!recoveryKeyResult.ok) {
    return withRetryAfter(
      { ok: false, errorCode: mapRecoverAPIError(recoveryKeyResult.errorCode) },
      recoveryKeyResult,
    );
  }

  let recoveredSecrets: SyncSecretsRecord;
  try {
    recoveredSecrets = createRecoveredSyncSecretsRecord(
      normalizedRecoveryPhrase,
      recoveryKeyResult.recoveryKey,
      preferences.deviceLabel,
      now,
    );
  } catch {
    return {
      ok: false,
      errorCode: "invalid_recovery_phrase",
    };
  }

  const adoption = await confirmRecoveryKeyAdoption(
    storage,
    preferences,
    managedAuth.accountID,
    accountKeyReplacementGuard,
    start,
    recoveredSecrets.masterKeyHex,
  );
  return adoption ?? storeManagedRecovery(signIn, recoveredSecrets);
}

type RecoverySignIn = {
  storage: LocalAppStorage;
  secretStore: SyncSecretStore;
  preferences: SyncPreferencesRecord;
  client: SyncAPIClient;
  baseURL: string;
  sessionToken: string;
  now: Date;
  start: SyncSecretsStart;
};
type ManagedRecoverySignIn = RecoverySignIn & { managedAuth: ManagedCloudSignedIn };

type RecoverSyncAccessFailure = {
  ok: false;
  errorCode: SyncRecoverErrorCode;
  // With `device_key_wrong_named`: what the list calls that device.
  deviceName?: string;
  // The device is signed in all the same: a join under protocol v2 stopped later.
  signedIn?: RecoverSyncAccessSuccess;
} & SyncRetryAfter;

/**
 * The recovery with the password under protocol v2. Null where the account has
 * neither a list nor a backup: only a package of protocol 1 can be there then.
 */
async function recoverIntoList(
  signIn: RecoverySignIn & { accountId: string | null; managedClient?: ManagedCloudAPIClient },
  recoveryPhrase: string,
  join: StateJoinOptions | undefined,
  store: (secrets: SyncSecretsRecord) => Promise<RecoverSyncAccessSuccess | RecoverSyncAccessFailure>,
): Promise<RecoverSyncAccessSuccess | RecoverSyncAccessFailure | null> {
  const { storage, secretStore, preferences, client, baseURL, sessionToken, accountId } = signIn;
  const held = await secretStore.readSyncSecrets();
  const { runStateJoin } = await loadStateJoinRun();
  const base = stateRunInput(
    storage,
    secretStore,
    preferences,
    () => client,
    signIn.managedClient ? () => signIn.managedClient! : createManagedCloudAPIClient,
    join,
  );
  let isStored = false;
  const result = await runStateJoin<RecoverSyncAccessSuccess, RecoverSyncAccessFailure>({
    ...base,
    connect: async () =>
      isStored ? base.connect(accountId) : { ok: true, baseURL, sessionToken, secrets: held },
    signInOver: { start: signIn.start, secrets: held },
    accountId,
    recoveryPhrase,
    deviceLabel: preferences.deviceLabel,
    now: signIn.now,
    askToJoin: join?.askToJoin,
    reminderScheduler: join?.reminderScheduler,
    store: async (identity) => {
      // Without an identity the device is in the list already, by the keys of `held`.
      const { device, masterKeyHex, wrappedKey } = identity ?? held!;
      const stored = await store({
        device,
        masterKeyHex,
        wrappedKey,
        ...NO_SESSION_TOKEN,
        managedAuthSessionToken: null,
        managedAuthSessionExpiresAt: null,
        managedRefreshToken: null,
        managedRefreshTokenExpiresAt: null,
      });
      isStored = stored.ok;
      return stored;
    },
  });
  if (!result.ok) {
    return result;
  }
  return result.status === "no_list"
    ? null
    : { ...result.signedIn, joinedAccount: result.account };
}

async function storeManagedRecovery(
  signIn: ManagedRecoverySignIn,
  recoveredSecrets: SyncSecretsRecord,
  // Under protocol v2: the sign-in joins the account's list.
  joins = false,
): Promise<RecoverSyncAccessSuccess | RecoverSyncAccessFailure> {
  const {
    storage,
    secretStore,
    preferences,
    client,
    baseURL,
    managedAuth,
    sessionToken,
    now,
    start,
  } = signIn;
  const { wipeEpoch } = start;
  const refusedBeforeAttach = await readSyncSecretsRefusal(secretStore, start);
  if (refusedBeforeAttach) {
    return { ok: false, errorCode: supersededCode(refusedBeforeAttach) };
  }

  const capabilities = buildManagedCapabilitiesDocument(
    managedAuth.entitlement.syncAllowed,
  );
  const attachDeviceResult = await client.attachDevice(sessionToken, {
    deviceID: recoveredSecrets.device.deviceID,
    deviceLabel: wireDeviceLabel(recoveredSecrets.device.deviceLabel),
  });
  if (!attachDeviceResult.ok) {
    return withRetryAfter(
      { ok: false, errorCode: mapRecoverAPIError(attachDeviceResult.errorCode) },
      attachDeviceResult,
    );
  }

  // A list has a package of its own, and the server takes no other beside it.
  if (!joins) {
    await syncRecoveryKeyIfSupported(
      client,
      sessionToken,
      capabilities,
      recoveredSecrets.wrappedKey,
    );
  }

  // Recovery establishes a fresh managed session context as well: purge the
  // previous session's billing cache before the recovered session is stored.
  const refusedEarly = await readSyncSecretsRefusal(secretStore, start);
  if (refusedEarly) {
    await releaseRecoveredDevice(signIn, recoveredSecrets, joins, refusedEarly);
    return { ok: false, errorCode: supersededCode(refusedEarly) };
  }
  await storage.updateManagedBillingCacheRecord(resetManagedBillingCacheAtSessionBoundary);
  const refusal = await changeSyncSecretsSince(
    secretStore,
    start,
    () =>
      applyManagedAuthResultToSecrets(
        {
          ...recoveredSecrets,
          ...bindSessionToken(sessionToken, baseURL),
        },
        managedAuth,
      ),
    writeNewManagedSession,
  );
  if (refusal) {
    await releaseRecoveredDevice(signIn, recoveredSecrets, joins, refusal);
    return { ok: false, errorCode: supersededCode(refusal) };
  }
  await settleRecoveredDevice(storage, joins);

  const signedInPreferences: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    ...bindSyncPreferencesToAccount(preferences, managedAuth.accountID),
    deviceLabel: preferences.deviceLabel.trim(),
    endpointInput: "",
    normalizedEndpoint: baseURL,
    setupStatus: "connected",
    preparedAt: now.toISOString(),
    lastRemoteGeneration: null,
    lastSyncedAt: null,
    // Recovery authenticates with a real password (the managed login)
    // — a guest account has none, so this path can never actually
    // be reached for a guest. Clear defensively so a stale marker carried
    // in `...preferences` can never survive onto this freshly recovered
    // session.
    guestSessionExpiresAt: null,
    guestSessionRenewable: false,
  };
  const nextPreferences = await writeSignedInPreferences(
    storage,
    signedInPreferences,
    preferences,
    managedAuth.accountID,
    wipeEpoch,
  );
  if (!nextPreferences) {
    await releaseRecoveredDevice(signIn, recoveredSecrets, joins, "wiped");
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  await discardPreviousSessionBillingCache(storage);

  return {
    ok: true,
    capabilities,
    preferences: nextPreferences,
  };
}

async function releaseRecoveredDevice(
  { client, sessionToken, secretStore, baseURL }: RecoverySignIn,
  secrets: SyncSecretsRecord,
  joins: boolean,
  refusal: SyncSecretsRefusal,
): Promise<void> {
  if (joins) {
    // It can have been attached before, and another sign-in can still use it.
    await releaseRefusedDevice(client, sessionToken, secretStore, secrets, baseURL, refusal);
  } else {
    await releaseAttachedDevice(client, sessionToken, secrets);
  }
}

// A join gives up the earlier list itself, and may go on in it.
async function settleRecoveredDevice(
  storage: LocalAppStorage,
  joins: boolean,
): Promise<void> {
  if (joins) {
    dropConfirmedPhraseKeys();
  } else {
    await forgetReplacedDevice(storage);
  }
}

type RecoverSyncAccessSuccess = {
  ok: true;
  capabilities: SyncCapabilityDocument;
  preferences: SyncPreferencesRecord;
  // Set by a join under protocol v2, for the screen to say how it ended.
  joinedAccount?: JoinedAccount;
};

/**
 * finalizeSyncRecoveryAfterTOTP finishes a phrase recovery whose login
 * `recoverSyncAccess` deferred for a TOTP challenge. The caller completes the
 * challenge (`completeTOTPChallenge` in sync-totp-service) and passes the
 * issued session token with the phrase, both held in memory only. A managed
 * resume also passes the session expiry and refresh pair; without them the
 * recovered session cannot renew.
 */
export async function finalizeSyncRecoveryAfterTOTP(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  input: {
    sessionToken: string;
    recoveryPhrase: string;
    // As on finalizeSyncSessionAfterTOTP.
    start?: SyncSecretsStart;
    sessionExpiresAt?: string;
    refreshToken?: string;
    refreshTokenExpiresAt?: string;
    // The self-hosted account the challenge signed in to; managed reads it
    // from the session.
    accountID?: string;
  },
  now: Date,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
  join?: StateJoinOptions,
): Promise<RecoverSyncAccessSuccess | RecoverSyncAccessFailure> {
  if (input.sessionToken.length === 0) {
    return { ok: false, errorCode: "unauthorized" };
  }
  if (preferences.deviceLabel.trim().length === 0) {
    return { ok: false, errorCode: "device_label_required" };
  }
  if (!isSyncDeviceLabelLengthValid(preferences.deviceLabel)) {
    return { ok: false, errorCode: "device_label_invalid_length" };
  }
  const normalizedRecoveryPhrase = input.recoveryPhrase.trim();
  if (normalizedRecoveryPhrase.length === 0) {
    return { ok: false, errorCode: "recovery_phrase_required" };
  }
  if (!isValidRecoveryPhrase(normalizedRecoveryPhrase)) {
    return { ok: false, errorCode: "invalid_recovery_phrase" };
  }
  const normalizedEndpoint = normalizeSyncEndpoint(
    preferences.mode,
    preferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return normalizedEndpoint;
  }

  const start = input.start ?? (await readSyncSecretsStart(secretStore)).start;
  if (preferences.mode === "managed") {
    const managedClient = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    // The challenge answer carries no entitlement; the session read is the
    // first verdict on whether this account may sync.
    const sessionResult = await managedClient.getSession(input.sessionToken);
    if (!sessionResult.ok) {
      return withRetryAfter(
        { ok: false, errorCode: mapManagedRecoverAPIError(sessionResult.errorCode) },
        sessionResult,
      );
    }
    const session = sessionResult.session;
    if (!session.entitlement.syncAllowed) {
      return { ok: false, errorCode: "sync_not_allowed" };
    }
    const managedAuth: ManagedCloudSignedIn = {
      accountID: session.accountID,
      login: session.login,
      sessionToken: input.sessionToken,
      sessionExpiresAt: input.sessionExpiresAt || session.sessionExpiresAt,
      entitlement: session.entitlement,
      ...(input.refreshToken !== undefined
        ? { refreshToken: input.refreshToken }
        : {}),
      ...(input.refreshTokenExpiresAt !== undefined
        ? { refreshTokenExpiresAt: input.refreshTokenExpiresAt }
        : {}),
    };
    return completeManagedRecovery(
      storage,
      secretStore,
      preferences,
      managedClient,
      apiClientFactory,
      normalizedEndpoint.endpoint.baseURL,
      managedAuth,
      normalizedRecoveryPhrase,
      now,
      start,
      accountKeyReplacementGuard,
      join,
    );
  }

  return completeCommunityRecovery(
    storage,
    secretStore,
    preferences,
    apiClientFactory(normalizedEndpoint.endpoint.baseURL),
    normalizedEndpoint.endpoint.baseURL,
    input.sessionToken,
    input.accountID,
    normalizedRecoveryPhrase,
    now,
    start,
    accountKeyReplacementGuard,
    join,
  );
}

async function completeCommunityRecovery(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  client: SyncAPIClient,
  baseURL: string,
  sessionToken: string,
  accountID: string | undefined,
  normalizedRecoveryPhrase: string,
  now: Date,
  start: SyncSecretsStart,
  accountKeyReplacementGuard: AccountKeyReplacementGuard | undefined,
  join: StateJoinOptions | undefined,
): Promise<RecoverSyncAccessSuccess | RecoverSyncAccessFailure> {
  const capabilitiesResult = await client.getCapabilities(sessionToken);
  if (!capabilitiesResult.ok) {
    return withRetryAfter(
      { ok: false, errorCode: mapRecoverAPIError(capabilitiesResult.errorCode) },
      capabilitiesResult,
    );
  }
  if (!capabilitiesResult.capabilities.recoverySupported) {
    return {
      ok: false,
      errorCode: "recovery_not_available",
    };
  }

  const signIn: CommunityRecoverySignIn = {
    storage,
    secretStore,
    preferences,
    client,
    baseURL,
    sessionToken,
    accountID,
    capabilities: capabilitiesResult.capabilities,
    now,
    start,
  };
  if (PROTOCOL_V2_ENABLED) {
    const joined = await recoverIntoList(
      { ...signIn, accountId: accountID ?? null },
      normalizedRecoveryPhrase,
      join,
      (secrets) => storeCommunityRecovery(signIn, secrets, true),
    );
    if (joined) {
      return joined;
    }
  }
  const recoveryKeyResult = await client.getRecoveryKey(sessionToken);
  if (!recoveryKeyResult.ok) {
    return withRetryAfter(
      { ok: false, errorCode: mapRecoverAPIError(recoveryKeyResult.errorCode) },
      recoveryKeyResult,
    );
  }

  let recoveredSecrets: SyncSecretsRecord;
  try {
    recoveredSecrets = createRecoveredSyncSecretsRecord(
      normalizedRecoveryPhrase,
      recoveryKeyResult.recoveryKey,
      preferences.deviceLabel,
      now,
    );
  } catch {
    return {
      ok: false,
      errorCode: "invalid_recovery_phrase",
    };
  }

  const adoption = await confirmRecoveryKeyAdoption(
    storage,
    preferences,
    accountID,
    accountKeyReplacementGuard,
    start,
    recoveredSecrets.masterKeyHex,
  );
  return adoption ?? storeCommunityRecovery(signIn, recoveredSecrets);
}

type CommunityRecoverySignIn = RecoverySignIn & {
  accountID: string | undefined;
  capabilities: SyncCapabilityDocument;
};

async function storeCommunityRecovery(
  signIn: CommunityRecoverySignIn,
  recoveredSecrets: SyncSecretsRecord,
  // Under protocol v2: the sign-in joins the account's list.
  joins = false,
): Promise<RecoverSyncAccessSuccess | RecoverSyncAccessFailure> {
  const {
    storage,
    secretStore,
    preferences,
    client,
    baseURL,
    sessionToken,
    accountID,
    capabilities,
    now,
    start,
  } = signIn;
  const { wipeEpoch } = start;
  const refusedBeforeAttach = await readSyncSecretsRefusal(secretStore, start);
  if (refusedBeforeAttach) {
    return { ok: false, errorCode: supersededCode(refusedBeforeAttach) };
  }

  const attachDeviceResult = await client.attachDevice(sessionToken, {
    deviceID: recoveredSecrets.device.deviceID,
    deviceLabel: wireDeviceLabel(recoveredSecrets.device.deviceLabel),
  });
  if (!attachDeviceResult.ok) {
    return withRetryAfter(
      { ok: false, errorCode: mapRecoverAPIError(attachDeviceResult.errorCode) },
      attachDeviceResult,
    );
  }

  const refusal = await changeSyncSecretsSince(
    secretStore,
    start,
    () => ({ ...recoveredSecrets, ...bindSessionToken(sessionToken, baseURL) }),
    writeNewSelfHostedSession,
  );
  if (refusal) {
    await releaseRecoveredDevice(signIn, recoveredSecrets, joins, refusal);
    return { ok: false, errorCode: supersededCode(refusal) };
  }
  await settleRecoveredDevice(storage, joins);

  const signedInPreferences: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    ...bindSyncPreferencesToAccount(preferences, accountID),
    deviceLabel: preferences.deviceLabel.trim(),
    endpointInput:
      preferences.mode === "self_hosted" ? preferences.endpointInput.trim() : "",
    normalizedEndpoint: baseURL,
    setupStatus: "connected",
    preparedAt: now.toISOString(),
    lastRemoteGeneration: null,
    lastSyncedAt: null,
    // Community-sync recovery authenticates with a real password; a guest
    // account has none, so clear defensively (same reasoning as the managed
    // recovery branch above).
    guestSessionExpiresAt: null,
    guestSessionRenewable: false,
  };
  const nextPreferences = await writeSignedInPreferences(
    storage,
    signedInPreferences,
    preferences,
    accountID,
    wipeEpoch,
  );
  if (!nextPreferences) {
    await releaseRecoveredDevice(signIn, recoveredSecrets, joins, "wiped");
    return { ok: false, errorCode: "sync_not_prepared" };
  }

  return {
    ok: true,
    capabilities,
    preferences: nextPreferences,
  };
}

export type AdoptCurrentRecoveryPhraseErrorCode =
  | SyncRunErrorCode
  | "recovery_phrase_required"
  // The phrase does not open the package the signed-in account stores.
  | "invalid_recovery_phrase"
  | "recovery_package_not_found"
  | "account_key_replacement_declined"
  // The phrase opens the account's key package, but that key does not open the
  // stored backup.
  | "backup_key_mismatch"
  // The account's backup or key package was replaced since the key was checked
  // against them; nothing was stored.
  | "backup_changed_meanwhile"
  // The key, its package or the sign-in changed while the server was asked, or
  // the screen was closed; nothing was stored.
  | "sign_in_superseded";

// Snapshot versions 1 to 3 were once sealed to the device that wrote them.
const LAST_DEVICE_BOUND_SCHEMA_VERSION = 3;

// Null: the account stores no backup.
type BackupVersion = Pick<SyncBlobRecord, "generation" | "checksumSHA256"> | null;

type AdoptionCheckFailure = {
  ok: false;
  errorCode: AdoptCurrentRecoveryPhraseErrorCode;
} & SyncRetryAfter;

/**
 * Opens the stored backup with a key the device does not hold yet, in memory
 * only: the content is dropped unread. An account without a backup passes,
 * there is nothing the key could fail to open.
 */
async function checkKeyOpensBackup(
  client: SyncAPIClient,
  sessionToken: string,
  masterKeyHex: string,
  deviceID: string,
): Promise<{ ok: true; backup: BackupVersion } | AdoptionCheckFailure> {
  const blobResult = await client.getBlob(sessionToken);
  if (!blobResult.ok) {
    return blobResult.errorCode === "blob_not_found"
      ? { ok: true, backup: null }
      : withRetryAfter(
          { ok: false, errorCode: mapRunAPIError(blobResult.errorCode) },
          blobResult,
        );
  }
  const { schemaVersion, generation, checksumSHA256, ciphertextBase64 } = blobResult.blob;
  const passed = { ok: true, backup: { generation, checksumSHA256 } } as const;
  const damaged = { ok: false, errorCode: "invalid_payload" } as const;
  if (!isValidSyncGeneration(generation)) {
    return damaged;
  }

  try {
    const ciphertextBytes = toByteArray(ciphertextBase64);
    const envelope = decodeEncryptedEnvelope(ciphertextBytes);
    try {
      decryptSyncSnapshotPayload(
        masterKeyHex,
        envelope,
        schemaVersion,
        generation,
        deviceID,
      ).payload.fill(0);
      return passed;
    } catch {
      // Not opened: what follows finds out why.
    }
    if (schemaVersion > SYNC_SNAPSHOT_SCHEMA_VERSION) {
      return { ok: false, errorCode: "backup_from_newer_app" };
    }
    if (bytesToHex(sha256(ciphertextBytes)) !== checksumSHA256.toLowerCase()) {
      return damaged;
    }
    if (!isSnapshotSealedWithKey(masterKeyHex, envelope)) {
      return { ok: false, errorCode: "backup_key_mismatch" };
    }
    // The right key: a backup that only the phone it was written on can open
    // is no reason to refuse it, a damaged one is.
    return schemaVersion <= LAST_DEVICE_BOUND_SCHEMA_VERSION ? passed : damaged;
  } catch {
    return damaged;
  }
}

/**
 * Null while the account still stores this package and, when given, the backup
 * the key was checked against. `findSuperseded` is asked after each request.
 */
async function refuseIfAccountMovedOn(
  client: SyncAPIClient,
  sessionToken: string,
  wrappedKey: SyncSecretsRecord["wrappedKey"],
  findSuperseded: () => Promise<AdoptionCheckFailure | null>,
  checked?: { backup: BackupVersion },
): Promise<AdoptionCheckFailure | null> {
  if (checked) {
    const blobResult = await client.getBlob(sessionToken);
    const superseded = await findSuperseded();
    if (superseded) {
      return superseded;
    }
    if (!blobResult.ok && blobResult.errorCode !== "blob_not_found") {
      return withRetryAfter(
        { ok: false, errorCode: mapRunAPIError(blobResult.errorCode) },
        blobResult,
      );
    }
    const backup = blobResult.ok ? blobResult.blob : null;
    if (
      backup?.generation !== checked.backup?.generation ||
      backup?.checksumSHA256 !== checked.backup?.checksumSHA256
    ) {
      return { ok: false, errorCode: "backup_changed_meanwhile" };
    }
  }
  const packageResult = await client.getRecoveryKey(sessionToken);
  const superseded = await findSuperseded();
  if (superseded) {
    return superseded;
  }
  if (!packageResult.ok && packageResult.errorCode !== "recovery_package_not_found") {
    return withRetryAfter(
      { ok: false, errorCode: mapRunAPIError(packageResult.errorCode) },
      packageResult,
    );
  }
  return packageResult.ok && isSameRecoveryKeyPackage(packageResult.recoveryKey, wrappedKey)
    ? null
    : { ok: false, errorCode: "backup_changed_meanwhile" };
}

/**
 * Gives a signed-in device the key its account's current recovery phrase
 * opens, after the package was replaced elsewhere. Another key than the held
 * one has to open the stored backup before the person is asked, and the same
 * backup and package have to be stored after the answer. It only reads from the
 * server and changes the key and its package alone: the session, the device
 * identity and the rollback floor stay, so the next upload still refuses a
 * backup another device stored meanwhile. The phrase lives in this call only.
 */
export async function adoptCurrentRecoveryPhrase(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  recoveryPhrase: string,
  // False once the screen that asked is closed: a late answer stores nothing.
  isStillWanted: () => boolean,
  accountKeyReplacementGuard?: AccountKeyReplacementGuard,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  join?: StateJoinOptions,
): Promise<AdoptCurrentRecoveryPhraseResult> {
  const phrase = recoveryPhrase.trim();
  if (phrase.length === 0) {
    return { ok: false, errorCode: "recovery_phrase_required" };
  }
  if (!isValidRecoveryPhrase(phrase)) {
    return { ok: false, errorCode: "invalid_recovery_phrase" };
  }
  if (PROTOCOL_V2_ENABLED) {
    const joined = await joinSignedInAccount(
      stateRunInput(storage, secretStore, preferences, apiClientFactory, managedClientFactory, {
        ...join,
        isScreenOpen: isStillWanted,
      }),
      phrase,
      join,
    );
    if (joined) {
      return joined;
    }
  }

  const { start, secrets: held } = await readSyncSecretsStart(secretStore);
  if (!held) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  const stored = await storage.readSyncPreferencesRecord();
  if (!namesSameConnection(stored, preferences)) {
    return { ok: false, errorCode: "connection_replaced" };
  }
  // Asked before the first request to the sync server, after every one and
  // after the question: a sign-in, key or screen that is gone gets no further
  // request there and no verdict on the phrase.
  const findSuperseded = async (): Promise<AdoptionCheckFailure | null> => {
    const current = await secretStore.readSyncSecrets();
    const refused = await readSyncSecretsRefusal(secretStore, start);
    return refused || !holdsSessionFor(current, stored) || !isStillWanted()
      ? { ok: false, errorCode: supersededCode(refused ?? "superseded") }
      : null;
  };
  const prepared = await readPreparedSyncContext(
    secretStore,
    preferences,
    apiClientFactory,
    managedClientFactory,
    stored.accountId,
    isStillWanted,
  );
  if (!prepared.ok) {
    return prepared;
  }
  const supersededByPreparing = await findSuperseded();
  if (supersededByPreparing) {
    return supersededByPreparing;
  }

  const client = apiClientFactory(prepared.baseURL);
  const packageResult = await client.getRecoveryKey(prepared.sessionToken);
  const supersededByPackage = await findSuperseded();
  if (supersededByPackage) {
    return supersededByPackage;
  }
  let masterKeyHex: string;
  let wrappedKey: SyncSecretsRecord["wrappedKey"];
  if (packageResult.ok) {
    wrappedKey = packageResult.recoveryKey;
    try {
      masterKeyHex = unwrapMasterKeyWithRecoveryPhrase(phrase, wrappedKey);
    } catch {
      return { ok: false, errorCode: "invalid_recovery_phrase" };
    }
  } else if (packageResult.errorCode !== "recovery_package_not_found") {
    return withRetryAfter(
      { ok: false, errorCode: mapRunAPIError(packageResult.errorCode) },
      packageResult,
    );
  } else if (prepared.managedPhraseFingerprintHex) {
    // The sync host erases a lapsed account, package and backup, while the
    // cloud still names its current phrase: that phrase then wraps this key.
    masterKeyHex = held.masterKeyHex;
    wrappedKey = wrapMasterKeyWithRecoveryPhrase(phrase, masterKeyHex);
    if (wrappedKey.phraseFingerprintHex !== prepared.managedPhraseFingerprintHex) {
      return { ok: false, errorCode: "invalid_recovery_phrase" };
    }
  } else {
    return { ok: false, errorCode: "recovery_package_not_found" };
  }
  const capabilitiesResult = await client.getCapabilities(prepared.sessionToken);
  const supersededByCapabilities = await findSuperseded();
  if (supersededByCapabilities) {
    return supersededByCapabilities;
  }
  if (!capabilitiesResult.ok) {
    return withRetryAfter(
      { ok: false, errorCode: mapRunAPIError(capabilitiesResult.errorCode) },
      capabilitiesResult,
    );
  }
  // A rotated phrase wraps the same key; only another key is a replacement.
  if (masterKeyHex !== held.masterKeyHex) {
    const { sessionToken } = prepared;
    const checked = await checkKeyOpensBackup(
      client,
      sessionToken,
      masterKeyHex,
      held.device.deviceID,
    );
    const supersededByCheck = await findSuperseded();
    if (supersededByCheck) {
      return supersededByCheck;
    }
    if (!checked.ok) {
      // A key change between the two reads pairs the old package with the new
      // backup, which is no verdict on the phrase.
      const movedOn =
        checked.errorCode === "backup_key_mismatch"
          ? await refuseIfAccountMovedOn(client, sessionToken, wrappedKey, findSuperseded)
          : null;
      return movedOn ?? checked;
    }
    const adoption = await confirmRecoveryKeyAdoption(
      storage,
      stored,
      stored.accountId ?? undefined,
      accountKeyReplacementGuard,
      start,
      masterKeyHex,
    );
    if (adoption) {
      return {
        ok: false,
        errorCode:
          adoption.errorCode === "account_key_replacement_declined"
            ? adoption.errorCode
            : "sync_not_prepared",
      };
    }
    // The question may have stood open for long.
    const outdated =
      (await findSuperseded()) ??
      (await refuseIfAccountMovedOn(
        client,
        sessionToken,
        wrappedKey,
        findSuperseded,
        checked,
      ));
    if (outdated) {
      return outdated;
    }
  }

  // A server that predates both preconditions takes the next backup over one
  // another device stored meanwhile. The refused package stood in the way until
  // now, so the upload has to probe and ask; marked before the key is stored.
  const { atomicRekey, blobCreateIfAbsent } = capabilitiesResult.capabilities;
  if (atomicRekey !== true && blobCreateIfAbsent !== true) {
    const marked = await storage.updateSyncPreferencesRecord((latest) =>
      namesSameConnection(latest, stored) &&
      latest.accountId === stored.accountId &&
      readSyncWipeEpoch() === start.wipeEpoch &&
      isStillWanted()
        ? { record: latest, options: { probeBeforeUpload: true } }
        : null,
    );
    if (!marked) {
      return { ok: false, errorCode: "sign_in_superseded" };
    }
  }

  const refusal = await changeSyncSecretsSince(secretStore, start, (current) => {
    // A phrase change here keeps the key, so only its package tells it apart.
    if (
      !current ||
      current.wrappedKey?.wrappedMasterKeyHex !== held.wrappedKey?.wrappedMasterKeyHex ||
      !holdsSessionFor(current, stored) ||
      !isStillWanted()
    ) {
      return null;
    }
    const { recoveryPhraseUnrevealed: _settled, ...rest } = current;
    return { ...rest, masterKeyHex, wrappedKey };
  });
  if (refusal) {
    return { ok: false, errorCode: supersededCode(refusal) };
  }
  // Phrases still waiting to be shown or sent belong to the replaced package.
  clearAccountChangeRecoveryPhrase();
  clearPendingManagedRecoveryRotation();
  dropConfirmedPhraseKeys();
  return { ok: true };
}

export type AdoptCurrentRecoveryPhraseResult =
  | {
      ok: true;
      // Set by a join under protocol v2, which can have replaced the diary too.
      preferences?: SyncPreferencesRecord;
      joinedAccount?: JoinedAccount;
    }
  | ({
      ok: false;
      errorCode: AdoptCurrentRecoveryPhraseErrorCode;
      deviceName?: string;
      // The new identity is stored all the same: a join stopped later.
      signedIn?: { preferences: SyncPreferencesRecord };
    } & SyncRetryAfter);

/**
 * The phrase on a device that is signed in, under protocol v2: it joins the list of
 * its account. The session goes on as it is; it stays bound to the device id it was
 * attached with, which the list does not look at. Null as in `recoverIntoList`.
 */
async function joinSignedInAccount(
  input: StateRunInput,
  recoveryPhrase: string,
  join: StateJoinOptions | undefined,
): Promise<AdoptCurrentRecoveryPhraseResult | null> {
  const { storage, secretStore } = input;
  const { start, secrets: held } = await readSyncSecretsStart(secretStore);
  if (!held) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  const { runStateJoin } = await loadStateJoinRun();
  const result = await runStateJoin<
    { ok: true; preferences: SyncPreferencesRecord },
    { ok: false; errorCode: "sync_not_prepared" | "sign_in_superseded" }
  >({
    ...input,
    recoveryPhrase,
    deviceLabel: held.device.deviceLabel,
    now: new Date(),
    askToJoin: join?.askToJoin,
    reminderScheduler: join?.reminderScheduler,
    store: async (identity) => {
      const refusal =
        identity &&
        (await changeSyncSecretsSince(secretStore, start, (current) => {
          // A phrase change keeps the key, so only its package tells it apart.
          if (current?.wrappedKey.wrappedMasterKeyHex !== held.wrappedKey.wrappedMasterKeyHex) {
            return null;
          }
          const { recoveryPhraseUnrevealed: _settled, ...rest } = current;
          return { ...rest, ...identity };
        }));
      if (refusal) {
        return { ok: false, errorCode: supersededCode(refusal) };
      }
      if (identity) {
        clearAccountChangeRecoveryPhrase();
        clearPendingManagedRecoveryRotation();
        dropConfirmedPhraseKeys();
      }
      return { ok: true, preferences: await storage.readSyncPreferencesRecord() };
    },
  });
  if (!result.ok) {
    return result;
  }
  return result.status === "no_list"
    ? null
    : {
        ok: true,
        preferences: result.signedIn.preferences,
        joinedAccount: result.account,
      };
}

function mapPreparedContextToConnectError(
  errorCode: SyncRunErrorCode,
): SyncConnectErrorCode {
  switch (errorCode) {
    case "sync_not_prepared":
      return "sync_not_prepared";
    case "unauthorized":
      return "unauthorized";
    case "network_failed":
      return "network_failed";
    default:
      return "generic";
  }
}

/** What only a run of protocol v2 takes from its caller. */
export type StateRunOptions = {
  // A run whose screen was closed sends nothing more.
  isScreenOpen?: (() => boolean) | undefined;
  deviceKeyStore?: DeviceKeyStore;
};

/** What a phrase needs under protocol v2; without the question it replaces nothing. */
export type StateJoinOptions = StateRunOptions & {
  askToJoin?: AskToJoin;
  reminderScheduler?: LocalReminderScheduler;
};

function stateRunInput(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  apiClientFactory: SyncAPIClientFactory,
  managedClientFactory: ManagedCloudAPIClientFactory,
  { isScreenOpen = () => true, deviceKeyStore = defaultDeviceKeyStore }: StateRunOptions = {},
): StateRunInput {
  return {
    storage,
    secretStore,
    keyStore: deviceKeyStore,
    preferences,
    connect: (accountId) =>
      readPreparedSyncContext(
        secretStore,
        preferences,
        apiClientFactory,
        managedClientFactory,
        accountId,
        isScreenOpen,
      ),
    createClient: apiClientFactory,
    authorizePhraseChange: (request) =>
      preferences.mode === "managed"
        ? requestStatePermission(secretStore, managedClientFactory, request)
        : Promise.resolve({ ok: true, authorization: request.stepUp }),
    isScreenOpen,
  };
}

/** The sync server knows no password of a cloud account: its own service checks it. */
async function requestStatePermission(
  secretStore: SyncSecretStore,
  managedClientFactory: ManagedCloudAPIClientFactory,
  { operation, recoveryKeyID, stepUp }: Parameters<StateRunInput["authorizePhraseChange"]>[0],
): ReturnType<StateRunInput["authorizePhraseChange"]> {
  const managedClient = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
  const result = await callWithManagedSession(
    secretStore,
    (sessionToken) =>
      managedClient.issueStatePermission(sessionToken, { ...stepUp, operation, recoveryKeyID }),
    { managedClientFactory },
  );
  if (result.ok) {
    return { ok: true, authorization: { permission: result.permission } };
  }
  switch (result.errorCode) {
    case "invalid_current_password":
    case "totp_invalid_code":
    case "totp_replayed":
      return { ok: false, errorCode: result.errorCode };
    case "sync_account_lapsed":
      return { ok: false, errorCode: "sync_not_allowed" };
    case "server_update_required":
      return { ok: false, errorCode: "sync_not_available_yet" };
    default:
      return withRetryAfter(
        {
          ok: false,
          errorCode: await mapManagedSessionRunFailure(secretStore, result.errorCode),
        },
        result,
      );
  }
}

const NOT_AVAILABLE = { ok: false, errorCode: "sync_not_available_yet" } as const;

/** Where a run of the device list works, for `StateRunOptions` and the test clients. */
type DeviceRunSource = {
  storage: LocalAppStorage;
  secretStore: SyncSecretStore;
  preferences: SyncPreferencesRecord;
  stateRun?: StateRunOptions;
  apiClientFactory?: SyncAPIClientFactory;
  managedClientFactory?: ManagedCloudAPIClientFactory;
};

function deviceRunInput({
  storage,
  secretStore,
  preferences,
  stateRun,
  apiClientFactory = createSyncAPIClient,
  managedClientFactory = createManagedCloudAPIClient,
}: DeviceRunSource): StateRunInput {
  return stateRunInput(
    storage,
    secretStore,
    preferences,
    apiClientFactory,
    managedClientFactory,
    stateRun,
  );
}

/** The signed list of devices, with who let each one in. Only under protocol v2. */
export async function readSignedDevices(source: DeviceRunSource): Promise<StateDevicesResult> {
  if (!PROTOCOL_V2_ENABLED) {
    return NOT_AVAILABLE;
  }
  const { runStateDevices } = await loadStateRemoveRun();
  return runStateDevices(deviceRunInput(source));
}

/**
 * Takes a device out of the signed list, with a new key for those who stay. Only under
 * protocol v2; `removeSyncDevice` ends a session and changes no key.
 */
export async function removeSignedDevice(
  source: DeviceRunSource & Omit<StateRemovalInput, keyof StateRunInput>,
): Promise<StateRemovalResult> {
  if (!PROTOCOL_V2_ENABLED) {
    return NOT_AVAILABLE;
  }
  const { deviceID, now, askAboutRemoval, askAboutCopy, phraseQuestions } = source;
  const { runStateRemoval } = await loadStateRemoveRun();
  const questions = { askAboutRemoval, askAboutCopy, phraseQuestions };
  return runStateRemoval({ ...deviceRunInput(source), deviceID, now, ...questions });
}

/**
 * Sets a new recovery phrase, with a new key for every listed device. Whoever knows only
 * the earlier phrase opens nothing that a device which knows of the change writes from
 * then on. Only under protocol v2.
 */
export async function changeSignedRecoveryPhrase(
  source: DeviceRunSource & Omit<StatePhraseChangeInput, keyof StateRunInput>,
): Promise<StatePhraseChangeResult> {
  if (!PROTOCOL_V2_ENABLED) {
    return NOT_AVAILABLE;
  }
  const { now, askBeforePhraseChange, askAboutCopy, phraseQuestions } = source;
  const { runStatePhraseChange } = await loadStateRemoveRun();
  const questions = { askBeforePhraseChange, askAboutCopy, phraseQuestions };
  return runStatePhraseChange({ ...deviceRunInput(source), now, ...questions });
}

/**
 * Another phrase before the first backup, for a person who does not have the one that
 * this device was set up with. Only while the server holds nothing, and only under
 * protocol v2.
 */
export async function makeFirstRecoveryPhrase(
  source: DeviceRunSource & Pick<PhraseQuestions, "showNewPhrase">,
): Promise<FirstPhraseResult> {
  if (!PROTOCOL_V2_ENABLED) {
    return NOT_AVAILABLE;
  }
  const { runStateFirstPhrase } = await loadStateFirstPhrase();
  return runStateFirstPhrase({ ...deviceRunInput(source), showNewPhrase: source.showNewPhrase });
}

/** The news of the last run that the person has not seen yet. It asks no server. */
export async function readUntoldPhraseNews({
  storage,
  secretStore,
  stateRun,
}: Pick<DeviceRunSource, "storage" | "secretStore" | "stateRun">): Promise<PhraseNews | null> {
  if (!PROTOCOL_V2_ENABLED) {
    return null;
  }
  const { readKnownPhraseNews } = await loadStateRemoveRun();
  return readKnownPhraseNews({
    keyStore: stateRun?.deviceKeyStore ?? defaultDeviceKeyStore,
    storage,
    secretStore,
  });
}

/**
 * For an account whose state at the server is lost, shortened or replaced: puts this
 * device's list and backup back, or starts over with a new phrase where that is the only
 * way left. Only under protocol v2.
 */
export async function restartSignedState(
  source: DeviceRunSource & Omit<StateRestartInput, keyof StateRunInput>,
): Promise<StateRestartResult> {
  if (!PROTOCOL_V2_ENABLED) {
    return { ...NOT_AVAILABLE };
  }
  const { now, askBeforeRestart, phraseQuestions } = source;
  const { runStateRestart } = await loadStateRestartRun();
  return runStateRestart({ ...deviceRunInput(source), now, askBeforeRestart, phraseQuestions });
}

/** Stores that the person has seen `PhraseNews.told`, so that it does not come again. */
export async function keepPhraseNewsTold(
  { storage, stateRun }: Pick<DeviceRunSource, "storage" | "stateRun">,
  told: ToldPhrase,
): Promise<boolean> {
  if (!PROTOCOL_V2_ENABLED) {
    return false;
  }
  const { keepStatePhraseNews } = await loadStateRemoveRun();
  const keyStore = stateRun?.deviceKeyStore ?? defaultDeviceKeyStore;
  return keepStatePhraseNews({ keyStore, storage }, told);
}

/** Answers for a phrase that a removed device had set. Only under protocol v2. */
export async function answerForOpenPhrase(
  source: DeviceRunSource & { recoveryPhrase: string; setItMyself: boolean },
): Promise<StatePhraseAnswerResult> {
  if (!PROTOCOL_V2_ENABLED) {
    return NOT_AVAILABLE;
  }
  const { recoveryPhrase, setItMyself } = source;
  const { runStatePhraseAnswer } = await loadStateRemoveRun();
  return runStatePhraseAnswer({ ...deviceRunInput(source), recoveryPhrase, setItMyself });
}

/** Sends this device's own recovery package once more. Only under protocol v2. */
export async function sendOwnRecoveryPackage(
  source: DeviceRunSource,
): Promise<StatePackageResult> {
  if (!PROTOCOL_V2_ENABLED) {
    return NOT_AVAILABLE;
  }
  const { runStatePackage } = await loadStateRemoveRun();
  return runStatePackage(deviceRunInput(source));
}

/** The code by which another device keeps this one. Only for a build with protocol v2. */
export async function readSyncDeviceCode(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  stateRun?: StateRunOptions,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<DeviceCodeResult> {
  const { runOwnDeviceCode } = await loadStateCodeRun();
  return runOwnDeviceCode(
    stateRunInput(
      storage,
      secretStore,
      preferences,
      apiClientFactory,
      managedClientFactory,
      stateRun,
    ),
  );
}

export async function runSyncUpload(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  now: Date,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  uploadOverBackupGuard?: UploadOverBackupGuard,
  // Held only for this call; never stored or logged.
  recoveryKeyStepUp?: SyncRecoveryKeyStepUp,
  stateRun?: StateRunOptions,
): Promise<
  | {
      ok: true;
      preferences: SyncPreferencesRecord;
      /** Only under protocol v2, as `phraseNews`: see `StateDevicesResult`. */
      hasReturnedPackage?: boolean | null;
      phraseNews?: PhraseNews | null;
      leftSessions?: LeftSessions;
    }
  | {
      ok: false;
      errorCode: SyncRunErrorCode;
      retryAfterSeconds?: number;
      deviceName?: string;
    }
> {
  if (PROTOCOL_V2_ENABLED) {
    const { runStateUpload } = await loadStateRun();
    return runStateUpload({
      ...stateRunInput(
        storage,
        secretStore,
        preferences,
        apiClientFactory,
        managedClientFactory,
        stateRun,
      ),
      now,
      uploadOverBackupGuard,
    });
  }
  // A restore that stopped partway left local data incomplete; uploading it
  // would replace the backup. The stored flag is read rather than the
  // caller's copy, which may predate the restore.
  const wipeEpoch = readSyncWipeEpoch();
  const restoreEpoch = readSyncRestoreEpoch();
  const storedPreferences = await storage.readSyncPreferencesRecord();
  if (
    storedPreferences.restoreInProgress === true ||
    Number.isNaN(restoreEpoch)
  ) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  if (!namesSameConnection(storedPreferences, preferences)) {
    return { ok: false, errorCode: "connection_replaced" };
  }

  const prepared = await readPreparedSyncContext(
    secretStore,
    preferences,
    apiClientFactory,
    managedClientFactory,
    storedPreferences.accountId,
  );
  if (!prepared.ok) {
    return prepared;
  }

  const client = apiClientFactory(prepared.baseURL);

  // Fresh-install guard: probe the server for an existing backup before this
  // never-synced device is allowed to overwrite it. The probe runs only when
  // lastRemoteGeneration is null, so steady-state uploads pay no extra
  // request. Fail closed on probe errors other than "no blob yet": if the
  // remote state is unknown, overwriting is exactly the risk being guarded.
  // undefined = not probed; null = the server holds no blob.
  let remoteBlob: SyncBlobRecord | null | undefined;
  let overwriteNeedsConfirm = false;
  const storedIsSameTarget = isSameSyncTarget(storedPreferences, preferences);
  const ownPendingWrites = storedIsSameTarget
    ? normalizeSyncPendingBlobWrites(storedPreferences.pendingBlobWrites)
    : [];
  // A floor reset stored since the caller read its copy (a sign-in, a guest
  // accept) makes this a never-synced device again, so either copy without a
  // floor probes. An unusable floor counts as none: it sets no precondition.
  // A restore that found no backup left the floor in place and the stored
  // probe flag instead (SF-0004): the probe and the confirm below follow, the
  // floor still sets the write's precondition where the server holds no blob,
  // and no pending-write mark or last-synced time exempts the stored blob from
  // the confirm or from the retry after a refused write.
  const probeFlag = storedIsSameTarget && storedPreferences.probeBeforeUpload === true;
  const exemptingWrites = probeFlag ? [] : ownPendingWrites;
  const neverSynced =
    readRollbackFloor(preferences) === null ||
    (storedIsSameTarget && readRollbackFloor(storedPreferences) === null) ||
    probeFlag;
  if (neverSynced) {
    const remoteBlobResult = await client.getBlob(prepared.sessionToken);
    if (!remoteBlobResult.ok && remoteBlobResult.errorCode !== "blob_not_found") {
      return withRetryAfter(
        { ok: false, errorCode: mapRunAPIError(remoteBlobResult.errorCode) },
        remoteBlobResult,
      );
    }
    remoteBlob = remoteBlobResult.ok ? remoteBlobResult.blob : null;
    // Confirming would replace a backup in a format this build cannot read.
    if (remoteBlob !== null && remoteBlob.schemaVersion > SYNC_SNAPSHOT_SCHEMA_VERSION) {
      return { ok: false, errorCode: "backup_from_newer_app" };
    }
    // Marks are dropped by every floor reset outside upload and restore (a
    // sign-in that leaves no floor, a guest accept, a new key), so a blob
    // matching one was sealed from this database since that reset.
    overwriteNeedsConfirm =
      requiresUploadOverBackupConfirmation({
        lastRemoteGeneration: null,
        remoteBackupExists: remoteBlobResult.ok,
      }) &&
      !(remoteBlob !== null && isOwnPendingWrite(remoteBlob, exemptingWrites));
  }

  const snapshot = await buildSyncSnapshot(storage, now);
  // A wipe or a restore that started before or during the snapshot read leaves
  // a reset or half-written database; sealing it would replace the backup.
  if (
    readSyncWipeEpoch() !== wipeEpoch ||
    readSyncRestoreEpoch() !== restoreEpoch
  ) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  const payload = encodeSyncSnapshot(snapshot);
  // Above every write still pending, so a retry against one of them moves
  // forward; a mark further ahead than the server's write ceiling (sealed
  // under a clock since corrected, and refused) is ignored, as a probed
  // generation is.
  const generation = ownPendingWrites.reduce(
    (highest, write) =>
      write.generation + 1 <= now.getTime() + PROBED_GENERATION_AHEAD_LIMIT_MS
        ? Math.max(highest, write.generation + 1)
        : highest,
    nextRemoteGeneration(preferences, now, remoteBlob?.generation),
  );
  if (!isValidSyncGeneration(generation)) {
    return { ok: false, errorCode: "stale_generation" };
  }
  const encryptedEnvelope = encryptSyncPayload(
    prepared.secrets.masterKeyHex,
    payload,
    buildSyncPayloadAad(SYNC_SNAPSHOT_SCHEMA_VERSION, generation),
  );
  const ciphertextBytes = encodeEncryptedEnvelope(encryptedEnvelope);
  const checksumSHA256 = bytesToHex(sha256(ciphertextBytes));

  const capabilitiesResult = await client.getCapabilities(prepared.sessionToken);
  if (!capabilitiesResult.ok) {
    // Fail closed: without the capabilities the recovery-key package cannot be
    // kept in step with the blob, so a new-key blob could land under the old
    // package.
    return withRetryAfter(
      { ok: false, errorCode: mapRunAPIError(capabilitiesResult.errorCode) },
      capabilitiesResult,
    );
  }
  const capabilities = capabilitiesResult.capabilities;
  if (
    readSyncWipeEpoch() !== wipeEpoch ||
    readSyncRestoreEpoch() !== restoreEpoch
  ) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  if (exceedsBlobUploadLimit(ciphertextBytes.length, capabilities.maxBlobBytes)) {
    return { ok: false, errorCode: "backup_too_large" };
  }
  // SF-0004: under the probe flag "no backup" does not prove the account
  // empty. Only create-if-absent makes the write refuse a backup that is
  // there after all; without it (no floor, a floor that matches, a server
  // that predates the precondition, a rewrite after a refused one) the write
  // can replace it, so the user decides first.
  if (probeFlag && remoteBlob === null && capabilities.blobCreateIfAbsent !== true) {
    overwriteNeedsConfirm = true;
  }

  // Asked only once the refusals that need no write have passed, and before
  // the first write to the server (the recovery-key package below).
  if (overwriteNeedsConfirm) {
    const confirmed = uploadOverBackupGuard
      ? await uploadOverBackupGuard.confirmUploadOverExistingBackup(
          remoteBlob == null
            ? "none"
            : `${remoteBlob.generation}:${remoteBlob.checksumSHA256}`,
        )
      : false;
    if (!confirmed) {
      return { ok: false, errorCode: "upload_over_backup_declined" };
    }
    // The snapshot was sealed before the dialog: a wipe or restore meanwhile
    // makes it stale, and a new target or account was not what was confirmed.
    // The epochs are compared after the read, so one that moves during it
    // counts too.
    const afterConfirm = await storage.readSyncPreferencesRecord().catch(() => null);
    if (
      readSyncWipeEpoch() !== wipeEpoch ||
      readSyncRestoreEpoch() !== restoreEpoch ||
      !afterConfirm ||
      !isSameSyncTarget(afterConfirm, storedPreferences) ||
      afterConfirm.accountId !== storedPreferences.accountId
    ) {
      return { ok: false, errorCode: "sync_not_prepared" };
    }
  }

  const blobInput: BlobPutInput = {
    schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
    generation,
    checksumSHA256,
    ciphertextBase64: fromByteArray(ciphertextBytes),
  };
  // Before the first write to the server: a blob that lands unrecognised later
  // reads as another device's, and the user is sent to restore over newer
  // local edits.
  const marked = await recordPendingBlobWrite(storage, preferences, blobInput, wipeEpoch);
  if (marked === "wiped" || marked === "other_target") {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  if (marked === "failed") {
    return { ok: false, errorCode: "generic" };
  }

  // The step-up is a community-server check; a managed sync host is not the
  // auth host and never receives the password or code.
  const syncedRecoveryKey =
    preferences.mode === "self_hosted"
      ? await syncRecoveryKeyBeforeBlob(
          client,
          prepared.sessionToken,
          capabilities,
          prepared.secrets.wrappedKey,
          {
            generation,
            rollbackFloor: readRollbackFloor(preferences),
            remoteBlob,
          },
          recoveryKeyStepUp,
        )
      : await putRecoveryKeyWithoutStepUp(
          client,
          prepared.sessionToken,
          capabilities,
          prepared.secrets.wrappedKey,
          prepared.managedPhraseFingerprintHex ?? null,
        );
  if (!syncedRecoveryKey.ok) {
    // No blob was sent, so the mark could only evict a real lost write's
    // from the capped list.
    await storage
      .dropSyncPendingBlobWrite({ generation, checksumSHA256 })
      .catch(() => undefined);
    const errorCode = syncedRecoveryKey.errorCode;
    if (
      errorCode === "recovery_key_changed_elsewhere" ||
      errorCode === "rekey_server_unsupported"
    ) {
      return { ok: false, errorCode };
    }
    return withRetryAfter(
      {
        ok: false,
        errorCode:
          preferences.mode === "self_hosted" && isRecoveryKeyStepUpCode(errorCode)
            ? errorCode
            : mapRunAPIError(errorCode as SyncAPIErrorCode),
      },
      syncedRecoveryKey,
    );
  }

  const rekeyExpectedGeneration =
    "rekeyExpectedGeneration" in syncedRecoveryKey &&
    typeof syncedRecoveryKey.rekeyExpectedGeneration === "number"
      ? syncedRecoveryKey.rekeyExpectedGeneration
      : undefined;
  // Only the atomic rekey has written nothing yet. On the other paths the
  // package may already be on the server, and its blob (sealed before any
  // wipe) must follow, or the new key's package would sit beside the old
  // key's blob and the phrase could no longer open the backup.
  if (rekeyExpectedGeneration !== undefined && readSyncWipeEpoch() !== wipeEpoch) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  const putBlobResult =
    rekeyExpectedGeneration !== undefined
      ? await rekeyComparingGeneration(
          client,
          prepared.sessionToken,
          prepared.secrets.wrappedKey,
          blobInput,
          rekeyExpectedGeneration,
          recoveryKeyStepUp,
        )
      : await putBlobComparingGeneration(
          client,
          prepared.sessionToken,
          blobInput,
          expectedBlobGeneration(
            remoteBlob,
            probeFlag
              ? higherFloor(
                  readRollbackFloor(storedPreferences),
                  readRollbackFloor(preferences),
                )
              : readRollbackFloor(preferences),
            capabilities,
            probeFlag,
          ),
          probeFlag ? null : preferences.lastSyncedAt,
          capabilities,
          exemptingWrites,
        );
  if (!putBlobResult.ok) {
    const blobErrorCode = putBlobResult.errorCode;
    if (isBlobWriteProvenNotLanded(blobErrorCode)) {
      await storage
        .dropSyncPendingBlobWrite({ generation, checksumSHA256 })
        .catch(() => undefined);
    }
    if (
      blobErrorCode === "remote_backup_changed" ||
      blobErrorCode === "recovery_key_changed_elsewhere" ||
      isRecoveryKeyStepUpCode(blobErrorCode)
    ) {
      return { ok: false, errorCode: blobErrorCode };
    }
    return withRetryAfter(
      { ok: false, errorCode: mapRunAPIError(blobErrorCode) },
      putBlobResult,
    );
  }

  // Keys recreated during the write: this backup is under the old one, and its
  // floor beside the new one would refuse every later upload.
  const heldAfterWrite = await secretStore.readSyncSecrets().catch(() => null);
  if (heldAfterWrite?.masterKeyHex !== prepared.secrets.masterKeyHex) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }

  // The floor is the generation this device sealed, never the server's echo,
  // and never below a floor stored meanwhile (a restore that ran during the
  // write). The stored record keeps any binding written since the start.
  // The check and the write are one storage operation, so a sign-in landing
  // meanwhile is written after this, never overwritten by it.
  let latestRead = false;
  let nextPreferences: SyncPreferencesRecord | null;
  try {
    nextPreferences = await storage.updateSyncPreferencesRecord((latest) => {
      latestRead = true;
      // The target or account changed during the write: the stored record
      // belongs to the new one, which must not inherit this write's floor or
      // status. The kept mark lets the next upload recognise the landed blob.
      if (
        !isSameSyncTarget(latest, preferences) ||
        latest.accountId !== storedPreferences.accountId ||
        readSyncWipeEpoch() !== wipeEpoch
      ) {
        return null;
      }
      return {
        record: buildSyncedPreferences(
          latest,
          Math.max(generation, readRollbackFloor(latest) ?? generation),
          putBlobResult.blob.updatedAt,
          "connected",
        ),
        // Cleared only by an upload that probed under the flag: a flag set
        // while this write was in flight belongs to a later restore.
        // A restore that began and met a missing backup meanwhile re-set the
        // flag, so a moved restore epoch keeps it too.
        options:
          probeFlag && readSyncRestoreEpoch() === restoreEpoch
            ? { pendingBlobWrites: [], probeBeforeUpload: false }
            : { pendingBlobWrites: [] },
      };
    });
  } catch (error) {
    // An unreadable record proves neither target nor account: write nothing.
    if (!latestRead) {
      return { ok: false, errorCode: "sync_not_prepared" };
    }
    throw error;
  }
  if (!nextPreferences) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }

  return { ok: true, preferences: nextPreferences };
}

// Recorded before the upload writes anything, so a lost reply (or a process
// killed mid-write) still leaves the device able to recognise the blob as its
// own. Only this exact ciphertext matches a mark; one whose blob was never
// sent is dropped, as it would only evict others from the capped list.
async function recordPendingBlobWrite(
  storage: LocalAppStorage,
  preferences: SyncPreferencesRecord,
  input: BlobPutInput,
  wipeEpoch: number,
): Promise<"recorded" | "other_target" | "wiped" | "failed"> {
  try {
    const stored = await storage.readSyncPreferencesRecord();
    if (readSyncWipeEpoch() !== wipeEpoch) {
      return "wiped";
    }
    // The caller's copy predates a target change: nothing goes to the old one.
    if (!isSameSyncTarget(stored, preferences)) {
      return "other_target";
    }
    await storage.appendSyncPendingBlobWrite({
      generation: input.generation,
      checksumSHA256: input.checksumSHA256,
    });
    return readSyncWipeEpoch() === wipeEpoch ? "recorded" : "wiped";
  } catch {
    return "failed";
  }
}

export async function runSyncRestore(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  reminderScheduler?: LocalReminderScheduler,
  restoreOlderBackupGuard?: RestoreOlderBackupGuard,
  stateRun?: StateRunOptions,
): Promise<
  | {
      ok: true;
      preferences: SyncPreferencesRecord;
      entriesLeftOut: number;
      /** Only under protocol v2, as `phraseNews`: see `StateDevicesResult`. */
      hasReturnedPackage?: boolean | null;
      phraseNews?: PhraseNews | null;
      leftSessions?: LeftSessions;
    }
  | {
      ok: false;
      errorCode: SyncRunErrorCode;
      retryAfterSeconds?: number;
      deviceName?: string;
    }
> {
  if (PROTOCOL_V2_ENABLED) {
    const { runStateRestore } = await loadStateRun();
    return runStateRestore({
      ...stateRunInput(
        storage,
        secretStore,
        preferences,
        apiClientFactory,
        managedClientFactory,
        stateRun,
      ),
      reminderScheduler,
    });
  }
  const wipeEpoch = readSyncWipeEpoch();
  // The stored record holds the account the key serves; the caller's copy
  // may predate a binding.
  const storedPreferences =
    (await storage.readSyncPreferencesRecord().catch(() => null)) ?? preferences;
  if (!namesSameConnection(storedPreferences, preferences)) {
    return { ok: false, errorCode: "connection_replaced" };
  }
  const prepared = await readPreparedSyncContext(
    secretStore,
    preferences,
    apiClientFactory,
    managedClientFactory,
    storedPreferences.accountId,
  );
  if (!prepared.ok) {
    return prepared;
  }

  const client = apiClientFactory(prepared.baseURL);
  const blobResult = await client.getBlob(prepared.sessionToken);
  if (!blobResult.ok) {
    if (blobResult.errorCode === "blob_not_found") {
      if (readSyncWipeEpoch() !== wipeEpoch) {
        return { ok: false, errorCode: "sync_not_prepared" };
      }
      try {
        await settleRestoreWithoutBackup(
          storage,
          preferences,
          storedPreferences.accountId,
          wipeEpoch,
        );
      } catch {
        return { ok: false, errorCode: "sync_not_prepared" };
      }
    }
    return withRetryAfter(
      { ok: false, errorCode: mapRunAPIError(blobResult.errorCode) },
      blobResult,
    );
  }

  const reportedGeneration = blobResult.blob.generation;
  if (!isValidSyncGeneration(reportedGeneration)) {
    return { ok: false, errorCode: "invalid_blob" };
  }
  // The envelope's version is plaintext metadata bound into the AAD; a newer
  // one cannot decrypt here, so say so instead of "unreadable".
  if (blobResult.blob.schemaVersion > SYNC_SNAPSHOT_SCHEMA_VERSION) {
    return { ok: false, errorCode: "backup_from_newer_app" };
  }

  let encryptedEnvelope: EncryptedSyncEnvelope;
  let opened: { payload: Uint8Array; sealedGeneration: number | null };
  try {
    encryptedEnvelope = decodeEncryptedEnvelope(
      toByteArray(blobResult.blob.ciphertextBase64),
    );
  } catch {
    return { ok: false, errorCode: "invalid_payload" };
  }
  try {
    opened = decryptSyncSnapshotPayload(
      prepared.secrets.masterKeyHex,
      encryptedEnvelope,
      blobResult.blob.schemaVersion,
      reportedGeneration,
      prepared.secrets.device.deviceID,
    );
  } catch {
    // Names the reason, which also decides whether the phrase field is offered.
    // Nothing is written, and an answer that does not show another package
    // leaves the backup unreadable as before.
    const packageResult = await client.getRecoveryKey(prepared.sessionToken);
    return {
      ok: false,
      errorCode:
        packageResult.ok &&
        !isSameRecoveryKeyPackage(
          packageResult.recoveryKey,
          prepared.secrets.wrappedKey,
        )
          ? "backup_from_other_phrase"
          : "invalid_payload",
    };
  }

  let snapshot;
  try {
    snapshot = decodeSyncSnapshot(opened.payload);
  } catch (error) {
    return {
      ok: false,
      errorCode:
        error instanceof SyncSnapshotFromNewerAppError
          ? "backup_from_newer_app"
          : "invalid_payload",
    };
  }
  // Before the older-backup confirm and any write: restoring would wipe the
  // device and then drop records this build cannot read.
  if (snapshotNeedsNewerApp(snapshot)) {
    return { ok: false, errorCode: "backup_from_newer_app" };
  }

  // The stored record, not the caller's copy: an upload since the screen load
  // raised the floor, and the lower copy would let an older backup through.
  const floorSource = isSameSyncTarget(storedPreferences, preferences)
    ? storedPreferences
    : preferences;
  const rollbackFloor = higherFloor(
    readRollbackFloor(floorSource),
    readRollbackFloor(preferences),
  );
  // A stored floor that is present but not a valid generation cannot be
  // compared, so it asks rather than reading as "no floor".
  const floorUnreadable =
    (floorSource.lastRemoteGeneration !== null &&
      readRollbackFloor(floorSource) === null) ||
    (rollbackFloor === null && preferences.lastRemoteGeneration !== null);
  if (
    floorUnreadable ||
    requiresRestoreOlderBackupConfirmation({
      rollbackFloor,
      sealedGeneration: opened.sealedGeneration,
    })
  ) {
    const confirmed = restoreOlderBackupGuard
      ? await restoreOlderBackupGuard.confirmRestoreOlderBackup()
      : false;
    if (!confirmed) {
      return { ok: false, errorCode: "restore_older_backup_declined" };
    }
  }

  // Re-read after the confirm: a write while it was open (an upload's floor,
  // a binding) is kept, and the floor never moves below the stored one.
  const latest = await storage.readSyncPreferencesRecord().catch(() => null);
  // A new sync target saved while the confirm was open: the backup read here
  // belongs to the old one, so nothing is restored over the new setup.
  if (
    latest &&
    (!isSameSyncTarget(latest, storedPreferences) ||
      latest.accountId !== storedPreferences.accountId)
  ) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  const retained =
    latest && isSameSyncTarget(latest, preferences) ? latest : floorSource;
  const restoredFloor = nextRollbackFloor(
    rollbackFloor,
    opened.sealedGeneration,
    reportedGeneration,
  );
  const nextPreferences: SyncPreferencesRecord = {
    ...buildSyncedPreferences(
      retained,
      Math.max(restoredFloor, readRollbackFloor(retained) ?? restoredFloor),
      blobResult.blob.updatedAt,
      "connected",
    ),
    restoreInProgress: false,
  };
  if (readSyncWipeEpoch() !== wipeEpoch) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }
  let entriesLeftOut: number;
  try {
    entriesLeftOut = await runSyncRestoreWrite(() =>
      restoreSyncSnapshot(
        storage,
        snapshot,
        nextPreferences,
        reminderScheduler,
        retained,
        wipeEpoch,
      ),
    );
  } catch (error) {
    if (error instanceof SyncRestoreSupersededError) {
      return { ok: false, errorCode: "sync_not_prepared" };
    }
    throw error;
  }

  return { ok: true, preferences: nextPreferences, entriesLeftOut };
}

/**
 * listSyncDevices returns every device attached to the sync account plus the
 * id of the device this install registered under, so callers can mark "this
 * device" themselves — the server response carries no such marker. Works in
 * both modes through the same prepared-session resolution as upload/restore
 * (managed mode mints a bridged sync session first). The current device may
 * legitimately be absent from the list: managed connect does not attach a
 * device (only recovery does), and another device may have removed this one.
 */
export async function listSyncDevices(
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
): Promise<
  | {
      ok: true;
      devices: SyncDeviceRecord[];
      currentDeviceID: string;
    }
  | ({
      ok: false;
      errorCode: SyncDeviceManagementErrorCode;
    } & SyncRetryAfter)
> {
  const prepared = await readPreparedSyncContext(
    secretStore,
    preferences,
    apiClientFactory,
    managedClientFactory,
  );
  if (!prepared.ok) {
    return withRetryAfter(
      {
        ok: false,
        errorCode: mapPreparedContextToDeviceManagementError(prepared.errorCode),
      },
      prepared,
    );
  }

  const client = apiClientFactory(prepared.baseURL);
  const listResult = await client.listDevices(prepared.sessionToken);
  if (!listResult.ok) {
    return withRetryAfter(
      { ok: false, errorCode: mapDeviceManagementAPIError(listResult.errorCode) },
      listResult,
    );
  }

  return {
    ok: true,
    devices: listResult.devices,
    currentDeviceID: prepared.secrets.device.deviceID,
  };
}

/**
 * removeSyncDevice detaches one device from the account so its slot is freed.
 * Once two-factor is on, a community server re-confirms the password and a
 * current code: a removal sent without them answers
 * `device_step_up_required`, and the caller prompts and retries. The step-up
 * is never sent to a managed sync host.
 *
 * Removing the device this install registered under revokes the community
 * session bound to it, so the local session is cleared with it and the
 * returned `preferences` carry the signed-out state. The distinct
 * confirmation for that case is owned by the caller.
 */
export async function removeSyncDevice(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  deviceID: string,
  // Held only for this call; never stored or logged.
  stepUp?: SyncRecoveryKeyStepUp,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  // Self-hosted: an abort before the removal is sent keeps it from going out.
  options: SyncActionOptions = {},
): Promise<
  | {
      ok: true;
      removedCurrentDevice: boolean;
      // Set when the removal ended this device's session.
      preferences: SyncPreferencesRecord | null;
    }
  | {
      ok: false;
      errorCode: SyncDeviceManagementErrorCode;
      retryAfterSeconds?: number;
    }
> {
  const sinceEstablish = readManagedEstablishCount();
  const prepared = await readPreparedSyncContext(
    secretStore,
    preferences,
    apiClientFactory,
    managedClientFactory,
  );
  if (!prepared.ok) {
    return withRetryAfter(
      {
        ok: false,
        errorCode: mapPreparedContextToDeviceManagementError(prepared.errorCode),
      },
      prepared,
    );
  }

  const selfHosted = preferences.mode === "self_hosted";
  const client = apiClientFactory(prepared.baseURL);
  const removeResult =
    selfHosted && stepUp
      ? await client.removeDevice(prepared.sessionToken, { deviceID }, stepUp, options)
      : await client.removeDevice(prepared.sessionToken, { deviceID });
  if (!removeResult.ok) {
    if (
      selfHosted &&
      !stepUp &&
      removeResult.errorCode === "invalid_current_password"
    ) {
      return { ok: false, errorCode: "device_step_up_required" };
    }
    return withRetryAfter(
      {
        ok: false,
        errorCode: mapDeviceManagementAPIError(removeResult.errorCode, selfHosted),
      },
      removeResult,
    );
  }

  const removedCurrentDevice = deviceID === prepared.secrets.device.deviceID;
  let signedOutPreferences: SyncPreferencesRecord | null = null;
  if (removedCurrentDevice && selfHosted) {
    try {
      const signedOut = await clearLocalSyncSessionSince(
        storage,
        secretStore,
        preferences,
        sinceEstablish,
      );
      signedOutPreferences = signedOut.cleared ? signedOut.preferences : null;
    } catch {
      // The server already removed the device; the revoked session fails its
      // next call and is cleared there.
    }
  }
  return { ok: true, removedCurrentDevice, preferences: signedOutPreferences };
}

function mapPreparedContextToDeviceManagementError(
  errorCode: SyncRunErrorCode,
): SyncDeviceManagementErrorCode {
  switch (errorCode) {
    case "app_update_required":
    case "sync_not_prepared":
    case "not_connected":
    case "sync_not_allowed":
    case "unauthorized":
    case "rate_limited":
    case "network_failed":
      return errorCode;
    case "server_busy":
      return "network_failed";
    default:
      return "generic";
  }
}

function mapDeviceManagementAPIError(
  errorCode: SyncAPIErrorCode,
  selfHosted = false,
): SyncDeviceManagementErrorCode {
  if (isSyncProofErrorCode(errorCode)) return errorCode;
  switch (errorCode) {
    case "unauthorized":
    case "device_not_found":
    case "rate_limited":
    case "network_failed":
      return errorCode;
    case "invalid_current_password":
    case "totp_invalid_code":
    case "totp_replayed":
      return selfHosted ? errorCode : "generic";
    case "sync_disabled":
      return "sync_not_allowed";
    case "server_busy":
      return "network_failed";
    default:
      // invalid_device: an empty id cannot come from the rendered list.
      return "generic";
  }
}

export async function disconnectSyncAccount(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  remoteTimeoutMs: number = DISCONNECT_REMOTE_TIMEOUT_MS,
  partnerShareSecretStore: Pick<
    PartnerShareSecretStore,
    "clearPartnerShareSecrets"
  > = defaultPartnerShareSecretStore,
): Promise<{
  ok: true;
  preferences: SyncPreferencesRecord;
  // A session established during the disconnect, or one that had replaced the
  // caller's connection, stood; `preferences` are its.
  superseded: boolean;
  remoteSignOut: SyncRemoteSignOut;
}> {
  // A session established while this runs is not the one being signed out.
  const sinceEstablish = readManagedEstablishCount();
  // The local wipe below must not wait on a slow or hanging server.
  const confirmed = await settleWithin(
    revokeRemoteSessions(
      storage,
      secretStore,
      preferences,
      apiClientFactory,
      managedClientFactory,
    ),
    remoteTimeoutMs,
  );

  // Spared too: a session of the connection the stored preferences name and the
  // caller's do not, as the caller still shows the one that session replaced.
  const [heldSecrets, storedPreferences] = await Promise.all([
    secretStore.readSyncSecrets(),
    readStoredPreferences(storage, preferences),
  ]);
  if (isReplacedByStoredSession(heldSecrets, preferences, storedPreferences)) {
    return {
      ok: true,
      preferences: storedPreferences,
      superseded: true,
      remoteSignOut: "unconfirmed",
    };
  }

  // An explicit disconnect ends the device's partner sharing with the managed
  // session; cleared before the session, so a failed clear keeps both. An
  // unauthorized sign-out keeps the keys: the same account signs back in.
  if (
    preferences.mode === "managed" &&
    readManagedEstablishCount() === sinceEstablish
  ) {
    await partnerShareSecretStore.clearPartnerShareSecrets();
  }

  const signedOut = await clearLocalSyncSessionSince(
    storage,
    secretStore,
    preferences,
    sinceEstablish,
  );

  return {
    ok: true,
    preferences: signedOut.preferences,
    superseded: !signedOut.cleared,
    remoteSignOut: confirmed === true ? "confirmed" : "unconfirmed",
  };
}

// The local session is cleared either way. "unconfirmed": no answer in time, a
// refusal or a transport failure, so a server session may stay live until it
// expires.
export type SyncRemoteSignOut = "confirmed" | "unconfirmed";

const DISCONNECT_REMOTE_TIMEOUT_MS = 10_000;

async function revokeRemoteSessions(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  apiClientFactory: SyncAPIClientFactory,
  managedClientFactory: ManagedCloudAPIClientFactory,
): Promise<boolean> {
  const managed = preferences.mode === "managed";
  // The caller stops waiting after its timeout while this keeps running: a
  // session established meanwhile is not the one being signed out, so it is
  // never revoked here. A read that an establish outran still returned the
  // earlier record, whose session is signed out as asked.
  const establishCount = readManagedEstablishCount();
  if (managed) {
    // A renewal in flight rotates the refresh token: revoke what it wrote,
    // not the token it spent.
    await settleInFlightManagedRefresh();
  }
  const [secrets, storedPreferences] = await Promise.all([
    secretStore.readSyncSecrets(),
    readStoredPreferences(storage, preferences),
  ]);
  if (
    isSessionEstablishedSince(establishCount, secrets) ||
    isReplacedByStoredSession(secrets, preferences, storedPreferences)
  ) {
    return false;
  }

  const revocations: Promise<boolean>[] = [];
  if (holdsSessionToken(secrets)) {
    const baseURL = sessionAddressOf(preferences);
    const sessionToken = readSessionTokenFor(secrets, baseURL);
    revocations.push(
      baseURL && sessionToken
        ? apiClientFactory(baseURL).logout(sessionToken).then(isSignOutConfirmed)
        : Promise.resolve(false),
    );
  }
  const managedCredentials = {
    sessionToken: secrets?.managedAuthSessionToken || null,
    refreshToken: secrets?.managedRefreshToken || null,
  };
  if (managed && (managedCredentials.sessionToken || managedCredentials.refreshToken)) {
    revocations.push(
      revokeManagedSession(
        managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL),
        managedCredentials,
        establishCount,
      ),
    );
  }
  const outcomes = await Promise.all(revocations);
  return outcomes.every(Boolean);
}

// A 401 means the server holds no live session under that credential.
function isSignOutConfirmed(
  result: { ok: true } | { ok: false; errorCode: string },
): boolean {
  return result.ok || result.errorCode === "unauthorized";
}

async function revokeManagedSession(
  managedClient: ManagedCloudAPIClient,
  credentials: { sessionToken: string | null; refreshToken: string | null },
  sinceEstablish: number,
): Promise<boolean> {
  const result = await managedClient.logout(credentials);
  // A 5xx means the logout rolled back and the family is still live. No
  // resend once any session was established since the revoke began: a spent
  // refresh token's logout revokes every sync session of its account, a new
  // same-account one included.
  if (!result.ok && result.errorCode === "network_failed") {
    if (readManagedEstablishCount() !== sinceEstablish) {
      return false;
    }
    return isSignOutConfirmed(await managedClient.logout(credentials));
  }
  return isSignOutConfirmed(result);
}

async function settleWithin<T>(
  work: Promise<T>,
  timeoutMs: number,
): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work.catch(() => undefined),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function clearLocalSyncSession(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  entitlementTokenStore: Pick<
    EntitlementTokenStore,
    "clearEntitlementToken"
  > = defaultEntitlementTokenStore,
): Promise<SyncPreferencesRecord> {
  return (
    await clearLocalSyncSessionUnlessSuperseded(
      storage,
      secretStore,
      preferences,
      entitlementTokenStore,
      null,
    )
  ).preferences;
}

/**
 * clearLocalSyncSessionSince ends the local session the caller acted on, read
 * as of `sinceEstablish` (`readManagedEstablishCount` before its call), and
 * leaves alone a managed session established after it: a 401 or a server-side
 * revoke of the earlier session never signs the new one out. A session of the
 * other sync mode that the stored preferences name stands too: a managed
 * caller then loses only its own credentials, a self-hosted one nothing.
 * `cleared` is false when such a session stood; `preferences` are then the
 * stored ones.
 */
export async function clearLocalSyncSessionSince(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  sinceEstablish: number,
  entitlementTokenStore: Pick<
    EntitlementTokenStore,
    "clearEntitlementToken"
  > = defaultEntitlementTokenStore,
): Promise<{ preferences: SyncPreferencesRecord; cleared: boolean }> {
  return clearLocalSyncSessionUnlessSuperseded(
    storage,
    secretStore,
    preferences,
    entitlementTokenStore,
    sinceEstablish,
  );
}

async function readStoredPreferences(
  storage: LocalAppStorage,
  fallback: SyncPreferencesRecord,
): Promise<SyncPreferencesRecord> {
  return (await storage.readSyncPreferencesRecord().catch(() => null)) ?? fallback;
}

async function keepNewerSession(
  storage: LocalAppStorage,
  fallback: SyncPreferencesRecord,
): Promise<{ preferences: SyncPreferencesRecord; cleared: false }> {
  return {
    preferences: await readStoredPreferences(storage, fallback),
    cleared: false,
  };
}

async function clearLocalSyncSessionUnlessSuperseded(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  entitlementTokenStore: Pick<EntitlementTokenStore, "clearEntitlementToken">,
  sinceEstablish: number | null,
): Promise<{ preferences: SyncPreferencesRecord; cleared: boolean }> {
  // Any establish since counts, its write landed or not: telling a cleared
  // one apart would need a read that an establish in flight can outrun.
  const superseded = () =>
    sinceEstablish !== null && readManagedEstablishCount() !== sinceEstablish;
  if (superseded()) {
    return keepNewerSession(storage, preferences);
  }
  if (preferences.mode === "managed") {
    endManagedSessionRefresh();
  }
  const wipeEpoch = readSyncWipeEpoch();
  const [heldSecrets, preferencesAtStart] = await Promise.all([
    secretStore.readSyncSecrets(),
    readStoredPreferences(storage, preferences),
  ]);
  let secrets = heldSecrets;
  const nextManagedAuthSessionToken =
    preferences.mode === "managed" ? null : secrets?.managedAuthSessionToken ?? null;
  // Checked before anything is dropped: an establish during the read keeps
  // its rotation candidate and entitlement token. The token delete is
  // issued in this same step, ahead of any token a later establish caches.
  if (superseded()) {
    return keepNewerSession(storage, preferences);
  }
  const otherModeStands =
    preferencesAtStart.mode !== preferences.mode &&
    isReplacedByStoredSession(heldSecrets, preferences, preferencesAtStart);
  if (otherModeStands && preferences.mode !== "managed") {
    return { preferences: preferencesAtStart, cleared: false };
  }
  clearPendingManagedRecoveryRotation();
  dropConfirmedPhraseKeys();
  clearGuestAcceptRetryKey();
  if (preferences.mode === "managed") {
    // The cached entitlement token belongs to the managed session that ends
    // here; cleared before the session itself, so no offline read under a
    // later session can revive it.
    await entitlementTokenStore.clearEntitlementToken();
    if (superseded()) {
      return keepNewerSession(storage, preferences);
    }
    // A write that landed during the token delete (a key rotation, a
    // partner-key update) must survive the clear.
    secrets = await secretStore.readSyncSecrets();
    if (superseded()) {
      return keepNewerSession(storage, preferences);
    }
  }
  if (secrets) {
    const base =
      preferences.mode === "managed"
        ? clearManagedSessionFromSecrets(secrets)
        : secrets;
    const written = await writeSyncSecretsUnlessWiped(
      secretStore,
      {
        ...base,
        // An own server's token stands when only the cloud session ends here.
        ...(otherModeStands ? {} : NO_SESSION_TOKEN),
        managedAuthSessionToken: nextManagedAuthSessionToken,
      },
      wipeEpoch,
    );
    if (!written) {
      return { preferences: createDefaultSyncPreferencesRecord(), cleared: true };
    }
  }

  const nextHasManagedCloudSession =
    preferences.mode === "managed" &&
    typeof nextManagedAuthSessionToken === "string" &&
    nextManagedAuthSessionToken.length > 0;
  // The stored record, not the caller's copy: an upload that finished while
  // this clear ran has raised the rollback floor, and a stale copy would
  // lower it again.
  const storedPreferences = await readStoredPreferences(storage, preferences);
  // A record of the other mode is not the ended session's: it stays as it is.
  const recordOfOtherMode = storedPreferences.mode !== preferences.mode;
  const signedOutPreferences: SyncPreferencesRecord = {
    ...storedPreferences,
    setupStatus: nextHasManagedCloudSession
      ? "connected"
      : secrets
        ? "local_ready"
        : "not_configured",
    // Disconnect/unauthorized-clear ends the session boundary; a later
    // reconnect on this device always goes through connect/recover/guest
    // accept, each of which sets this field to its own correct value. Clear
    // it here so a stale guest marker never survives past this boundary.
    guestSessionExpiresAt: null,
    guestSessionRenewable: false,
  };
  const nextPreferences = recordOfOtherMode ? storedPreferences : signedOutPreferences;
  if (superseded()) {
    return keepNewerSession(storage, preferences);
  }
  // A Clear local data since the secrets write already reset the record.
  if (readSyncWipeEpoch() !== wipeEpoch) {
    return { preferences: createDefaultSyncPreferencesRecord(), cleared: true };
  }
  if (!recordOfOtherMode) {
    await storage.writeSyncPreferencesRecord(nextPreferences);
  }

  // Session boundary: the cached billing snapshot (and dismissed offer ids)
  // belong to the managed account context that just ended — same invariant
  // as the pending partner-invite buffer.
  await storage.updateManagedBillingCacheRecord(resetManagedBillingCacheAtSessionBoundary);

  return { preferences: nextPreferences, cleared: !otherModeStands };
}

// Second half of the new-session purge: a billing load of the previous session
// that passed its session check before the first reset can still cache its
// snapshot until the new session is stored.
async function discardPreviousSessionBillingCache(
  storage: LocalAppStorage,
): Promise<void> {
  await storage.updateManagedBillingCacheRecord(resetManagedBillingCacheAtSessionBoundary);
}

async function readPreparedSyncContext(
  secretStore: SyncSecretStore,
  preferences: SyncPreferencesRecord,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  // The account the stored key serves; upload and restore pass the stored
  // record's, which a caller's stale copy cannot hide.
  boundAccountId: string | null = preferences.accountId,
  // Asked between the two cloud requests: a screen closed during the first one
  // sends no request for a sync session.
  isStillWanted: () => boolean = () => true,
): Promise<
  | {
      ok: true;
      baseURL: string;
      // Issued at `baseURL`, the only address it may be sent to.
      sessionToken: string;
      secrets: SyncSecretsRecord;
      // Managed only: the mint's phrase fingerprint (MNG-70), never persisted.
      managedPhraseFingerprintHex?: string | null;
    }
  | ({
      ok: false;
      errorCode: SyncRunErrorCode;
    } & SyncRetryAfter)
> {
  const wipeEpoch = readSyncWipeEpoch();
  const normalizedEndpoint = normalizeSyncEndpoint(
    preferences.mode,
    preferences.endpointInput,
  );
  if (!normalizedEndpoint.ok) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }

  const secrets = await secretStore.readSyncSecrets();
  if (!secrets) {
    return { ok: false, errorCode: "sync_not_prepared" };
  }

  if (preferences.mode === "managed") {
    if (!secrets.managedAuthSessionToken) {
      return { ok: false, errorCode: "not_connected" };
    }

    const managedClient = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const sessionResult = await callWithManagedSession(
      secretStore,
      (sessionToken) => managedClient.getSession(sessionToken),
      { managedClientFactory },
    );
    if (!sessionResult.ok) {
      return {
        ok: false,
        errorCode: await mapManagedSessionRunFailure(
          secretStore,
          sessionResult.errorCode,
        ),
      };
    }
    if (!sessionResult.session.entitlement.syncAllowed) {
      await clearSyncSessionToken(secretStore);
      return { ok: false, errorCode: "sync_not_allowed" };
    }
    // A guest upgrade whose reply was lost could leave the key bound to the
    // pre-upgrade account. It never syncs under another account's session:
    // the session ends, and signing back in replaces the key behind the
    // account-change confirm.
    if (boundAccountId !== null && boundAccountId !== sessionResult.session.accountID) {
      await clearSyncSessionToken(secretStore);
      return { ok: false, errorCode: "unauthorized" };
    }
    if (!isStillWanted()) {
      return { ok: false, errorCode: "sync_not_prepared" };
    }

    const minted = { underSessionToken: "" };
    const syncSessionResult = await callWithManagedSession(
      secretStore,
      (sessionToken) => {
        minted.underSessionToken = sessionToken;
        return managedClient.createSyncSession(sessionToken);
      },
      { managedClientFactory },
    );
    if (!syncSessionResult.ok) {
      return withRetryAfter(
        {
          ok: false,
          errorCode: await mapManagedSessionRunFailure(
            secretStore,
            syncSessionResult.errorCode,
          ),
        },
        syncSessionResult,
      );
    }

    // Re-read: a renewal inside either call rotated the managed tokens, and a
    // write from the record read above would put the spent pair back. A record
    // no longer on the minting session belongs to a sign-out or another account.
    const current = await secretStore.readSyncSecrets();
    if (
      !current?.managedAuthSessionToken ||
      current.managedAuthSessionToken !== minted.underSessionToken
    ) {
      return { ok: false, errorCode: "not_connected" };
    }
    // An own server's token stays: its connection was stored since the caller
    // read the cloud's.
    const nextSecrets = holdsSessionOfOtherServer(current, normalizedEndpoint.endpoint.baseURL)
      ? current
      : {
          ...current,
          ...bindSessionToken(
            syncSessionResult.auth.sessionToken,
            normalizedEndpoint.endpoint.baseURL,
          ),
        };
    if (!(await writeSyncSecretsUnlessWiped(secretStore, nextSecrets, wipeEpoch))) {
      return { ok: false, errorCode: "not_connected" };
    }

    return {
      ok: true,
      baseURL: normalizedEndpoint.endpoint.baseURL,
      sessionToken: syncSessionResult.auth.sessionToken,
      secrets: nextSecrets,
      managedPhraseFingerprintHex: syncSessionResult.recoveryPhraseFingerprintHex,
    };
  }

  const { baseURL } = normalizedEndpoint.endpoint;
  const sessionToken = readSessionTokenFor(secrets, baseURL);
  if (!sessionToken) {
    return { ok: false, errorCode: "not_connected" };
  }

  return { ok: true, baseURL, sessionToken, secrets };
}

type ManagedSessionEndedCode = ManagedSessionCallFailure["errorCode"];

function isManagedSessionEnded(
  errorCode: ManagedCloudAPIErrorCode | ManagedSessionEndedCode,
): errorCode is ManagedSessionEndedCode {
  return errorCode === "session_expired" || errorCode === "no_session";
}

// callWithManagedSession passes a 401 through only with the credentials kept,
// and callers answer "unauthorized" by ending the local session.
function mapManagedSessionCallError<C>(
  errorCode: ManagedCloudAPIErrorCode,
  mapAPIError: (errorCode: ManagedCloudAPIErrorCode) => C,
): C | "generic" {
  return errorCode === "unauthorized" ? "generic" : mapAPIError(errorCode);
}

async function mapManagedSessionRunFailure(
  secretStore: SyncSecretStore,
  errorCode: ManagedCloudAPIErrorCode | ManagedSessionEndedCode,
): Promise<SyncRunErrorCode> {
  if (errorCode === "no_session") {
    return "not_connected";
  }
  if (errorCode === "session_expired") {
    await clearSyncSessionToken(secretStore);
    return "unauthorized";
  }
  return mapManagedSessionCallError(errorCode, mapManagedRunAPIError);
}

const CLOUD_SESSION_ADDRESS = sessionAddressOf({ mode: "managed", endpointInput: "" });

// In managed mode the sync session is minted from the managed session, so it
// ends with it or with the sync entitlement.
async function clearSyncSessionToken(secretStore: SyncSecretStore): Promise<void> {
  const wipeEpoch = readSyncWipeEpoch();
  const current = await secretStore.readSyncSecrets();
  if (
    current &&
    holdsSessionToken(current) &&
    !holdsSessionOfOtherServer(current, CLOUD_SESSION_ADDRESS)
  ) {
    dropConfirmedPhraseKeys();
    await writeSyncSecretsUnlessWiped(
      secretStore,
      { ...current, ...NO_SESSION_TOKEN },
      wipeEpoch,
    );
  }
}

function buildSyncedPreferences(
  preferences: SyncPreferencesRecord,
  generation: number,
  syncedAt: string,
  setupStatus: SyncSetupStatus,
): SyncPreferencesRecord {
  return {
    ...preferences,
    setupStatus,
    lastRemoteGeneration: generation,
    lastSyncedAt: syncedAt,
  };
}

// A device attached for a sign-in that then failed locally holds a slot no
// install can use. Freeing it is best-effort: an account with two-factor on
// refuses the removal without a step-up, and the slot stays for manual removal.
async function releaseAttachedDevice(
  client: Pick<SyncAPIClient, "removeDevice">,
  sessionToken: string,
  secrets: Pick<SyncSecretsRecord, "device">,
): Promise<void> {
  try {
    await client.removeDevice(sessionToken, { deviceID: secrets.device.deviceID });
  } catch {
    // Best-effort: the sign-in already failed and reports its own error.
  }
}

// As above for a sign-in the device refused. A superseding sign-in to the same
// server under the same key uses the same device, which then stays attached.
async function releaseRefusedDevice(
  client: Pick<SyncAPIClient, "removeDevice">,
  sessionToken: string,
  secretStore: SyncSecretStore,
  attached: Pick<SyncSecretsRecord, "device">,
  baseURL: string,
  refusal: SyncSecretsRefusal,
): Promise<void> {
  if (refusal === "superseded") {
    // The count that refused moves before the other sign-in's write lands.
    await whenSyncSecretsSettled();
    const held = await secretStore.readSyncSecrets();
    if (
      held?.device.deviceID === attached.device.deviceID &&
      readSessionTokenFor(held, baseURL) !== null
    ) {
      return;
    }
  }
  await releaseAttachedDevice(client, sessionToken, attached);
}

function higherFloor(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

function readRollbackFloor(preferences: SyncPreferencesRecord): number | null {
  return isValidSyncGeneration(preferences.lastRemoteGeneration)
    ? preferences.lastRemoteGeneration
    : null;
}

/**
 * The floor never moves down, and only a sealed generation raises it. A
 * legacy blob's generation is server-chosen: it never moves an existing
 * floor, and on a device with none it is capped at the current time, so a
 * forged value cannot push later uploads past what the server accepts.
 */
function nextRollbackFloor(
  rollbackFloor: number | null,
  sealedGeneration: number | null,
  reportedGeneration: number,
): number {
  if (sealedGeneration !== null) {
    return rollbackFloor === null
      ? sealedGeneration
      : Math.max(rollbackFloor, sealedGeneration);
  }
  return rollbackFloor ?? Math.min(reportedGeneration, Date.now());
}

// How far ahead of this device's clock a probed server generation may pull the
// next one: the server's own write ceiling. A larger value is ignored, so a
// hostile server cannot inflate the floor this device seals.
const PROBED_GENERATION_AHEAD_LIMIT_MS = 15 * 60 * 1000;

function nextRemoteGeneration(
  preferences: SyncPreferencesRecord,
  now: Date,
  probedRemoteGeneration?: number,
): number {
  const nowGeneration = now.getTime();
  const floor = readRollbackFloor(preferences);
  let generation = floor === null ? nowGeneration : Math.max(nowGeneration, floor + 1);
  // With no floor (new keys while connected, a fresh install) the probed blob
  // is the only ordering reference: a write at or below it is refused.
  if (
    isValidSyncGeneration(probedRemoteGeneration) &&
    probedRemoteGeneration + 1 <= nowGeneration + PROBED_GENERATION_AHEAD_LIMIT_MS
  ) {
    generation = Math.max(generation, probedRemoteGeneration + 1);
  }
  return generation;
}

type BlobPutInput = Parameters<SyncAPIClient["putBlob"]>[1];

// The precondition for a plain blob PUT. Unprobed (undefined): the device's
// rollback floor. Probed: the stored generation, or, on an empty account, 0 =
// "only while none is stored" where the server offers it, so a second device
// racing the first upload gets 409 instead of replacing it. A server without
// `blobCreateIfAbsent` refuses 0 as invalid_blob, so it gets none. After a
// restore that found no backup (`floorSetsPrecondition`) the floor stays the
// precondition on such a server, never "none": a missing answer may have been
// transient, and a blob another device wrote meanwhile is then refused.
function expectedBlobGeneration(
  remoteBlob: SyncBlobRecord | null | undefined,
  rollbackFloor: number | null,
  capabilities: Pick<SyncCapabilityDocument, "blobCreateIfAbsent">,
  floorSetsPrecondition: boolean,
): number | undefined {
  if (remoteBlob === undefined) {
    return rollbackFloor ?? undefined;
  }
  if (remoteBlob !== null) {
    return remoteBlob.generation;
  }
  if (capabilities.blobCreateIfAbsent === true) {
    return 0;
  }
  return floorSetsPrecondition ? (rollbackFloor ?? undefined) : undefined;
}

/**
 * Writes the blob only while the server still stores the generation this
 * device last read or wrote, so another device's newer backup is never
 * overwritten blind. A 409 or a lost reply is reconciled with a GET:
 * - the stored blob is this attempt's own (same generation and checksum):
 *   the write landed and its reply was lost;
 * - the stored blob is the one this device last synced (same server
 *   timestamp) under another generation, as after a confirmed older
 *   restore, or one of this device's earlier writes whose reply was lost
 *   (`ownPendingWrites`): retry once against it;
 * - anything else came from another device: refuse with
 *   `remote_backup_changed`.
 * A server that predates `expected_generation` rejects the unknown field
 * with 400 invalid_json; the write is retried once without it, but only when
 * the capabilities do not show a server that knows the field (`atomicRekey`,
 * `blobCreateIfAbsent`): there an invalid_json has another cause, and the
 * retry would drop the precondition.
 */
async function putBlobComparingGeneration(
  client: SyncAPIClient,
  sessionToken: string,
  input: BlobPutInput,
  expectedGeneration: number | undefined,
  lastSyncedAt: string | null,
  capabilities: Pick<SyncCapabilityDocument, "atomicRekey" | "blobCreateIfAbsent">,
  ownPendingWrites: readonly SyncPendingBlobWrite[],
): Promise<
  | { ok: true; blob: SyncBlobRecord }
  | SyncAPIFailure
  | { ok: false; errorCode: "remote_backup_changed" }
> {
  const first = await client.putBlob(
    sessionToken,
    expectedGeneration === undefined ? input : { ...input, expectedGeneration },
  );
  if (first.ok) {
    return first;
  }
  const serverKnowsPrecondition =
    capabilities.atomicRekey === true || capabilities.blobCreateIfAbsent === true;
  if (
    first.errorCode === "invalid_json" &&
    expectedGeneration !== undefined &&
    !serverKnowsPrecondition
  ) {
    const legacy = await client.putBlob(sessionToken, input);
    if (legacy.ok || legacy.errorCode !== "stale_generation") {
      return reconcileAmbiguousPut(client, sessionToken, input, legacy);
    }
    return reconcileStalePut(
      client,
      sessionToken,
      input,
      undefined,
      lastSyncedAt,
      capabilities,
      ownPendingWrites,
    );
  }
  if (first.errorCode !== "stale_generation") {
    return reconcileAmbiguousPut(client, sessionToken, input, first);
  }
  return reconcileStalePut(
    client,
    sessionToken,
    input,
    expectedGeneration,
    lastSyncedAt,
    capabilities,
    ownPendingWrites,
  );
}

/**
 * PUT /sync/rekey stores the package and the blob in one transaction, so a
 * refused write leaves the stored pair as it was and nothing is put back.
 * A 409 means the stored blob moved since it was read: another device wrote.
 * A lost reply is reconciled like a plain put: a stored blob with this
 * attempt's generation and checksum landed, and its package with it.
 */
async function rekeyComparingGeneration(
  client: SyncAPIClient,
  sessionToken: string,
  wrappedKey: SyncSecretsRecord["wrappedKey"],
  input: BlobPutInput,
  expectedGeneration: number,
  stepUp: SyncRecoveryKeyStepUp | undefined,
): Promise<
  | { ok: true; blob: SyncBlobRecord }
  | SyncAPIFailure
  | {
      ok: false;
      errorCode:
        | RecoveryKeyStepUpErrorCode
        | "remote_backup_changed"
        | "recovery_key_changed_elsewhere";
    }
> {
  const result = await client.rekey(
    sessionToken,
    { recoveryKey: wrappedKey, blob: input, expectedGeneration },
    stepUp,
  );
  if (result.ok) {
    return result;
  }
  if (result.errorCode === "stale_generation") {
    return { ok: false, errorCode: "remote_backup_changed" };
  }
  if (result.errorCode === "recovery_key_conflict") {
    return { ok: false, errorCode: "recovery_key_changed_elsewhere" };
  }
  if (isOutcomeOpen(result.errorCode)) {
    return reconcileAmbiguousPut(client, sessionToken, input, result);
  }
  const errorCode = mapRecoveryKeyWriteError(result.errorCode, stepUp);
  if (errorCode !== result.errorCode && isRecoveryKeyStepUpCode(errorCode)) {
    return { ok: false, errorCode };
  }
  return result;
}

async function reconcileStalePut(
  client: SyncAPIClient,
  sessionToken: string,
  input: BlobPutInput,
  expectedGeneration: number | undefined,
  lastSyncedAt: string | null,
  capabilities: Pick<SyncCapabilityDocument, "blobCreateIfAbsent">,
  ownPendingWrites: readonly SyncPendingBlobWrite[],
): Promise<
  | { ok: true; blob: SyncBlobRecord }
  | SyncAPIFailure
  | { ok: false; errorCode: "remote_backup_changed" }
> {
  const stored = await client.getBlob(sessionToken);
  if (!stored.ok) {
    // The server lost the blob this device's floor names (a purged and
    // re-created account, a store restored empty): that precondition can
    // never match again, so write once as a first upload would.
    if (stored.errorCode === "blob_not_found" && expectedGeneration !== undefined) {
      const created = await client.putBlob(
        sessionToken,
        capabilities.blobCreateIfAbsent === true
          ? { ...input, expectedGeneration: 0 }
          : input,
      );
      if (created.ok || created.errorCode !== "stale_generation") {
        return reconcileAmbiguousPut(client, sessionToken, input, created);
      }
      return { ok: false, errorCode: "remote_backup_changed" };
    }
    // The remote state is unknown, not proven to be another device's.
    return stored;
  }
  if (isSameBlob(stored.blob, input)) {
    return stored;
  }
  if (
    expectedGeneration !== undefined &&
    ((lastSyncedAt !== null && stored.blob.updatedAt === lastSyncedAt) ||
      isOwnPendingWrite(stored.blob, ownPendingWrites)) &&
    stored.blob.generation < input.generation
  ) {
    const retried = await client.putBlob(sessionToken, {
      ...input,
      expectedGeneration: stored.blob.generation,
    });
    if (retried.ok || retried.errorCode !== "stale_generation") {
      return reconcileAmbiguousPut(client, sessionToken, input, retried);
    }
  }
  return { ok: false, errorCode: "remote_backup_changed" };
}

// Every blob-step write runs before the next one only after a definite refusal
// (stale_generation, invalid_json), and an ambiguous answer is passed on as
// itself unless the blob is seen stored, so a final code naming a refusal means
// no write of this blob landed. Anything else — a lost reply, a 5xx read as
// generic, an unreadable 2xx, a proof the server had seen before — may have
// landed and keeps the mark.
function isBlobWriteProvenNotLanded(errorCode: string): boolean {
  if (isSyncProofErrorCode(errorCode)) return errorCode !== "proof_used";
  switch (errorCode) {
    case "rate_limited":
    case "sync_disabled":
    case "unauthorized":
    case "invalid_blob":
    case "stale_generation":
    case "invalid_json":
    case "origin_not_allowed":
    case "managed_recovery_key_overwrite":
    case "recovery_key_conflict":
    case "remote_backup_changed":
    case "recovery_key_changed_elsewhere":
      return true;
    default:
      return isRecoveryKeyStepUpCode(errorCode as RecoveryKeyStepUpErrorCode);
  }
}

const isOutcomeOpen = (errorCode: SyncAPIErrorCode): boolean =>
  errorCode === "network_failed" || errorCode === "server_busy" || errorCode === "proof_used";

// A network failure, a 5xx or a proof that the server had seen before leaves the
// write's outcome unknown; the stored blob says whether it landed.
async function reconcileAmbiguousPut(
  client: SyncAPIClient,
  sessionToken: string,
  input: BlobPutInput,
  result: { ok: true; blob: SyncBlobRecord } | SyncAPIFailure,
): Promise<{ ok: true; blob: SyncBlobRecord } | SyncAPIFailure> {
  if (result.ok || !isOutcomeOpen(result.errorCode)) {
    return result;
  }
  const stored = await client.getBlob(sessionToken);
  return stored.ok && isSameBlob(stored.blob, input) ? stored : result;
}

function isSameBlob(blob: SyncBlobRecord, input: BlobPutInput): boolean {
  return (
    blob.generation === input.generation &&
    blob.checksumSHA256.toLowerCase() === input.checksumSHA256.toLowerCase()
  );
}

function isOwnPendingWrite(
  blob: Pick<SyncBlobRecord, "generation" | "checksumSHA256">,
  ownPendingWrites: readonly SyncPendingBlobWrite[],
): boolean {
  return ownPendingWrites.some(
    (write) =>
      write.generation === blob.generation &&
      write.checksumSHA256.toLowerCase() === blob.checksumSHA256.toLowerCase(),
  );
}

function encodeEncryptedEnvelope(envelope: EncryptedSyncEnvelope): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(envelope));
}

function decodeEncryptedEnvelope(ciphertextBytes: Uint8Array): EncryptedSyncEnvelope {
  const parsed = JSON.parse(new TextDecoder().decode(ciphertextBytes)) as Partial<EncryptedSyncEnvelope>;
  if (
    parsed?.algorithm !== "xchacha20poly1305" ||
    typeof parsed.nonceHex !== "string" ||
    typeof parsed.ciphertextHex !== "string"
  ) {
    throw new Error("invalid_encrypted_envelope");
  }

  return parsed as EncryptedSyncEnvelope;
}

function isAnswerLost(errorCode: SyncAPIErrorCode | ManagedCloudAPIErrorCode): boolean {
  return (
    errorCode === "network_failed" ||
    errorCode === "invalid_response" ||
    errorCode === "proof_used"
  );
}

function mapConnectAPIError(errorCode: SyncAPIErrorCode): SyncConnectErrorCode {
  if (isSyncProofErrorCode(errorCode)) return errorCode;
  switch (errorCode) {
    case "invalid_registration_input":
    case "registration_failed":
    case "registration_disabled":
    case "invalid_credentials":
    case "unauthorized":
    case "too_many_devices":
    case "rate_limited":
    case "network_failed":
      return errorCode;
    case "sync_disabled":
      return "sync_not_allowed";
    // The device id is generated locally, so the label is what failed.
    case "invalid_device":
      return "device_label_invalid_length";
    case "server_busy":
      return "network_failed";
    default:
      return "generic";
  }
}

function mapManagedConnectAPIError(
  errorCode: ManagedCloudAPIErrorCode,
): SyncConnectErrorCode {
  if (isSyncProofErrorCode(errorCode)) return errorCode;
  switch (errorCode) {
    case "invalid_registration_input":
    case "registration_failed":
    case "invalid_credentials":
    case "unauthorized":
    case "sync_not_allowed":
    case "rate_limited":
    case "network_failed":
      return errorCode;
    case "sync_bridge_unavailable":
      return "network_failed";
    default:
      return "generic";
  }
}

function mapRecoverAPIError(errorCode: SyncAPIErrorCode): SyncRecoverErrorCode {
  if (isSyncProofErrorCode(errorCode)) return errorCode;
  switch (errorCode) {
    case "invalid_credentials":
    case "unauthorized":
    case "too_many_devices":
    case "rate_limited":
    case "network_failed":
    case "recovery_package_not_found":
      return errorCode;
    case "sync_disabled":
      return "sync_not_allowed";
    case "invalid_device":
      return "device_label_invalid_length";
    case "server_busy":
      return "network_failed";
    default:
      return "generic";
  }
}

function mapManagedRecoverAPIError(
  errorCode: ManagedCloudAPIErrorCode,
): SyncRecoverErrorCode {
  if (isSyncProofErrorCode(errorCode)) return errorCode;
  switch (errorCode) {
    case "invalid_credentials":
    case "unauthorized":
    case "sync_not_allowed":
    case "rate_limited":
    case "network_failed":
      return errorCode;
    case "sync_bridge_unavailable":
      return "network_failed";
    default:
      return "generic";
  }
}

function mapRunAPIError(errorCode: SyncAPIErrorCode): SyncRunErrorCode {
  if (isSyncProofErrorCode(errorCode)) return errorCode;
  switch (errorCode) {
    case "unauthorized":
    case "invalid_blob":
    case "stale_generation":
    case "blob_not_found":
    case "rate_limited":
    case "server_busy":
    case "network_failed":
    case "managed_recovery_key_overwrite":
      return errorCode;
    case "sync_disabled":
      return "sync_not_allowed";
    default:
      return "generic";
  }
}

function mapManagedRunAPIError(
  errorCode: ManagedCloudAPIErrorCode,
): SyncRunErrorCode {
  if (isSyncProofErrorCode(errorCode)) return errorCode;
  switch (errorCode) {
    case "unauthorized":
    case "sync_not_allowed":
    case "rate_limited":
    case "network_failed":
      return errorCode;
    // The managed cloud answered but could not mint a sync session: the server
    // is reachable, so the device must not read as offline.
    case "sync_bridge_unavailable":
      return "server_busy";
    default:
      return "generic";
  }
}

type RecoveryKeyStepUpErrorCode =
  | "recovery_key_step_up_required"
  | "recovery_key_code_required"
  | "invalid_current_password"
  | "totp_invalid_code"
  | "totp_replayed"
  | "recovery_key_step_up_rate_limited";

function isRecoveryKeyStepUpCode(
  code: SyncAPIErrorCode | RecoveryKeyStepUpErrorCode,
): code is RecoveryKeyStepUpErrorCode {
  switch (code) {
    case "recovery_key_step_up_required":
    case "recovery_key_code_required":
    case "invalid_current_password":
    case "totp_invalid_code":
    case "totp_replayed":
    case "recovery_key_step_up_rate_limited":
      return true;
    default:
      return false;
  }
}

// A community server re-verifies the account before it replaces a stored
// package (the same package is a no-op). Without a step-up its refusal means
// "ask for one", not "wrong"; with one it judges what was sent. Managed
// sessions are exempt server-side, so they never see these answers.
async function syncRecoveryKeyIfSupported(
  client: SyncAPIClient,
  sessionToken: string,
  capabilities: SyncCapabilityDocument,
  wrappedKey: SyncSecretsRecord["wrappedKey"],
  stepUp?: SyncRecoveryKeyStepUp,
): Promise<
  | { ok: true }
  | { ok: false; errorCode: SyncAPIErrorCode | RecoveryKeyStepUpErrorCode }
> {
  if (!capabilities.recoverySupported) {
    return { ok: true };
  }

  const recoveryKeyResult = await client.putRecoveryKey(
    sessionToken,
    wrappedKey,
    stepUp,
  );
  if (recoveryKeyResult.ok) {
    return { ok: true };
  }
  return withRetryAfter(
    {
      ok: false,
      errorCode: mapRecoveryKeyWriteError(recoveryKeyResult.errorCode, stepUp),
    },
    recoveryKeyResult,
  );
}

function mapRecoveryKeyWriteError(
  errorCode: SyncAPIErrorCode,
  stepUp: SyncRecoveryKeyStepUp | undefined,
): SyncAPIErrorCode | RecoveryKeyStepUpErrorCode {
  const codeSent = (stepUp?.code?.trim() ?? "").length > 0;
  switch (errorCode) {
    case "invalid_current_password":
      return stepUp ? errorCode : "recovery_key_step_up_required";
    case "totp_invalid_code":
    case "totp_replayed":
      return !stepUp
        ? "recovery_key_step_up_required"
        : codeSent
          ? errorCode
          : "recovery_key_code_required";
    // The step-up bucket answers 429 after repeated wrong passwords.
    case "rate_limited":
      return stepUp ? "recovery_key_step_up_rate_limited" : errorCode;
    default:
      return errorCode;
  }
}

/**
 * Keeps the recovery-key package in step with the blob. A server that offers
 * PUT /sync/rekey gets no package write here: the caller sends the package
 * with the blob in one transaction. On an older server the package write
 * lands only when the blob after it can still be accepted, so a failed upload
 * never leaves the old backup under a package that wraps a new key. An
 * unchanged package is not rewritten. A different stored package is
 * replaced only by a device that has not uploaded under its key yet (the
 * fresh-install overwrite confirm and the step-up still gate it), and only
 * through PUT /sync/rekey: a package written ahead of a blob the server then
 * refuses would leave the old backup under a package that wraps a new key. A
 * device that has uploaded holds the key it published, so a different
 * package there was replaced elsewhere and must be recovered, not overwritten.
 */
async function syncRecoveryKeyBeforeBlob(
  client: SyncAPIClient,
  sessionToken: string,
  capabilities: SyncCapabilityDocument,
  wrappedKey: SyncSecretsRecord["wrappedKey"],
  upload: {
    generation: number;
    rollbackFloor: number | null;
    // undefined = not probed yet; null = the server holds no blob.
    remoteBlob: SyncBlobRecord | null | undefined;
  },
  stepUp?: SyncRecoveryKeyStepUp,
): Promise<
  | { ok: true }
  // The package is still to be written, with the blob, via PUT /sync/rekey.
  | { ok: true; rekeyExpectedGeneration: number }
  | {
      ok: false;
      errorCode:
        | SyncAPIErrorCode
        | RecoveryKeyStepUpErrorCode
        | "recovery_key_changed_elsewhere"
        | "rekey_server_unsupported";
    }
> {
  if (!capabilities.recoverySupported) {
    return { ok: true };
  }

  const stored = await client.getRecoveryKey(sessionToken);
  if (stored.ok) {
    if (isSameRecoveryKeyPackage(stored.recoveryKey, wrappedKey)) {
      return { ok: true };
    }
    if (upload.rollbackFloor !== null) {
      return { ok: false, errorCode: "recovery_key_changed_elsewhere" };
    }
  } else if (stored.errorCode !== "recovery_package_not_found") {
    return withRetryAfter({ ok: false, errorCode: stored.errorCode }, stored);
  }

  let remoteBlob = upload.remoteBlob;
  if (remoteBlob === undefined) {
    const remoteBlobResult = await client.getBlob(sessionToken);
    if (!remoteBlobResult.ok && remoteBlobResult.errorCode !== "blob_not_found") {
      return withRetryAfter(
        { ok: false, errorCode: remoteBlobResult.errorCode },
        remoteBlobResult,
      );
    }
    remoteBlob = remoteBlobResult.ok ? remoteBlobResult.blob : null;
  }
  // The server accepts only a strictly higher generation.
  if (remoteBlob !== null && upload.generation <= remoteBlob.generation) {
    return { ok: false, errorCode: "stale_generation" };
  }
  if (capabilities.atomicRekey === true) {
    // A device that has synced expects its own floor, as a plain blob PUT
    // does, so a blob another device wrote since is refused, not replaced.
    // A server found holding no blob gets 0, "only while none is stored":
    // the floor would name a blob it lost and be refused on every attempt.
    return {
      ok: true,
      rekeyExpectedGeneration:
        upload.remoteBlob === undefined &&
        upload.rollbackFloor !== null &&
        remoteBlob !== null
          ? upload.rollbackFloor
          : (remoteBlob?.generation ?? 0),
    };
  }
  if (stored.ok) {
    return { ok: false, errorCode: "rekey_server_unsupported" };
  }

  const written = await syncRecoveryKeyIfSupported(
    client,
    sessionToken,
    capabilities,
    wrappedKey,
    stepUp,
  );
  if (!written.ok) {
    return written;
  }
  return { ok: true };
}

// Mirrors the server's normalisation before its whole-package no-op check.
function isSameRecoveryKeyPackage(
  stored: SyncSecretsRecord["wrappedKey"],
  local: SyncSecretsRecord["wrappedKey"],
): boolean {
  const normalize = (value: string) => value.trim().toLowerCase();
  return (
    normalize(stored.algorithm) === normalize(local.algorithm) &&
    normalize(stored.kdf) === normalize(local.kdf) &&
    stored.mnemonicWordCount === local.mnemonicWordCount &&
    normalize(stored.wrapNonceHex) === normalize(local.wrapNonceHex) &&
    normalize(stored.wrappedMasterKeyHex) === normalize(local.wrappedMasterKeyHex) &&
    normalize(stored.phraseFingerprintHex) === normalize(local.phraseFingerprintHex)
  );
}

// expectedPhraseFingerprintHex is the fingerprint the managed mint named for
// the account's current phrase (MNG-70), carried here in memory only. A device
// holding another phrase was rotated past: it uploads nothing and gets the
// managed phrase-change message (enter the current phrase below it), and the
// sync server refuses the same first put with recovery_key_conflict for builds
// that skip this check.
async function putRecoveryKeyWithoutStepUp(
  client: SyncAPIClient,
  sessionToken: string,
  capabilities: SyncCapabilityDocument,
  wrappedKey: SyncSecretsRecord["wrappedKey"],
  expectedPhraseFingerprintHex: string | null,
): Promise<{ ok: true } | { ok: false; errorCode: SyncAPIErrorCode }> {
  if (!capabilities.recoverySupported) {
    return { ok: true };
  }
  if (
    expectedPhraseFingerprintHex !== null &&
    expectedPhraseFingerprintHex !==
      wrappedKey.phraseFingerprintHex.trim().toLowerCase()
  ) {
    return { ok: false, errorCode: "managed_recovery_key_overwrite" };
  }
  const result = await client.putRecoveryKey(sessionToken, wrappedKey);
  if (!result.ok && result.errorCode === "recovery_key_conflict") {
    return { ok: false, errorCode: "managed_recovery_key_overwrite" };
  }
  return result.ok
    ? { ok: true }
    : withRetryAfter({ ok: false, errorCode: result.errorCode }, result);
}

function buildManagedCapabilitiesDocument(
  syncAllowed: boolean,
): SyncCapabilityDocument {
  return {
    mode: "managed",
    syncEnabled: syncAllowed,
    recoverySupported: true,
    pushSupported: false,
    portalSupported: false,
    advancedCloudInsights: false,
    maxDevices: 5,
    maxBlobBytes: 16 << 20,
  };
}
