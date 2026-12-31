import type { PendingPasswordReset } from "./pending-password-reset";

const runtimeEnv =
  typeof globalThis === "object" && "process" in globalThis
    ? (
        globalThis as {
          process?: {
            env?: Record<string, string | undefined>;
          };
        }
      ).process?.env
    : undefined;

const compileTimeSyncBaseURL =
  typeof process !== "undefined"
    ? process.env.EXPO_PUBLIC_OVUMCY_SYNC_BASE_URL
    : undefined;
const compileTimeManagedBaseURL =
  typeof process !== "undefined"
    ? process.env.EXPO_PUBLIC_OVUMCY_MANAGED_BASE_URL
    : undefined;

function resolvePublicBaseURL(
  compileTimeValue: string | undefined,
  runtimeKey: "EXPO_PUBLIC_OVUMCY_SYNC_BASE_URL" | "EXPO_PUBLIC_OVUMCY_MANAGED_BASE_URL",
  fallback: string,
): string {
  return compileTimeValue?.trim() || runtimeEnv?.[runtimeKey]?.trim() || fallback;
}

export const MANAGED_SYNC_BASE_URL =
  resolvePublicBaseURL(
    compileTimeSyncBaseURL,
    "EXPO_PUBLIC_OVUMCY_SYNC_BASE_URL",
    "https://sync.ovumcy.cloud",
  );
export const MANAGED_CLOUD_AUTH_BASE_URL =
  resolvePublicBaseURL(
    compileTimeManagedBaseURL,
    "EXPO_PUBLIC_OVUMCY_MANAGED_BASE_URL",
    "https://managed.ovumcy.cloud",
  );

export const SUPPORTED_SYNC_MODES = ["managed", "self_hosted"] as const;
export const SUPPORTED_SYNC_SETUP_STATUSES = [
  "not_configured",
  "local_ready",
  "connected",
] as const;

export type SyncMode = (typeof SUPPORTED_SYNC_MODES)[number];
export type SyncSetupStatus = (typeof SUPPORTED_SYNC_SETUP_STATUSES)[number];

export type NormalizedSyncEndpoint = {
  mode: SyncMode;
  baseURL: string;
  host: string;
  isLocalNetwork: boolean;
  isSecure: boolean;
  // pinnedSPKIFingerprints is the set of base64-encoded SHA-256 hashes of
  // leaf certificate Subject Public Key Info (SPKI) values that the connect
  // path will accept for this host. Multiple entries support graceful cert
  // rotation: include the current pin plus the next planned pin so a single
  // rotation does not brick installs that haven't received the next app
  // release.
  //
  // For `self_hosted` endpoints nothing fills the array today. It is meant for
  // the owner-entered fingerprint(s) from `cert-pin-store`: one entry, or a
  // second added by the operator's deployment runbook when they're about to
  // rotate so the app accepts both old and new during the cutover window.
  //
  // For `managed` endpoints the array is always null: the managed hosts are
  // pinned to the Let's Encrypt root keys by the platform TLS configs
  // generated from plugins/managed-cert-pins.js, which report nothing back
  // to JS (see `resolveManagedPinSet` in sync-endpoint-policy).
  //
  // Null (or absent) means no JS-side pin applies — for self-hosted, the
  // host is in the TOFU bootstrap window with no pin entered yet.
  pinnedSPKIFingerprints?: readonly string[] | null;
};

export type SyncPreferencesRecord = {
  mode: SyncMode;
  endpointInput: string;
  normalizedEndpoint: string;
  deviceLabel: string;
  setupStatus: SyncSetupStatus;
  preparedAt: string | null;
  lastRemoteGeneration: number | null;
  lastSyncedAt: string | null;
  // guestSessionExpiresAt is the ONLY local marker of "this device's managed
  // session was established via guest-partner accept" (see
  // `persistGuestPartnerSession`). Null for every non-guest session. Cleared
  // back to null the moment the account stops being a guest — a real
  // register/login/recover, a disconnect, or a successful `/account/upgrade`
  // — so it can never survive onto a non-guest session.
  //
  // It holds the moment this device loses access if it does nothing: the
  // refresh token's expiry when the accept produced one, the session's own
  // expiry when it did not.
  guestSessionExpiresAt: string | null;
  // guestSessionRenewable says whether that deadline is one the device can
  // push back on its own. True when the accept returned a refresh token, so
  // every use slides the deadline out and the guest is not in fact heading
  // for a lockout. False for a guest session with no renewal path at all —
  // an app build that predates refresh support, or a managed server with the
  // refresh TTLs set to 0.
  //
  // It exists to keep the "save your access" nudge honest: a countdown shown
  // to a device that renews would name a date that has already moved, and a
  // wrong date is worse than no date. Only the non-renewable case is actually
  // heading for a deadline, so only it gets the countdown. Always false when
  // guestSessionExpiresAt is null, which is what a non-guest session is.
  guestSessionRenewable: boolean;
  // accountId is the server account the rollback floor (lastRemoteGeneration)
  // and the local master key were last used with. Every connect, TOTP finalize
  // and recovery writes the account it signed in to; when that account differs
  // from this one (or this one is null), the floor and lastSyncedAt reset, so
  // the first upload probes the server again and asks before overwriting
  // another account's backup. A connect or TOTP finalize that differs from a
  // non-null value here also replaces the master key (see SyncSecretsRecord.
  // recoveryPhraseUnrevealed). A guest accept resets the floor but keeps this
  // value for a kept key; a disconnect keeps it: it is what the next sign-in is
  // compared against. Null when unknown (a record written before this field
  // existed, a device that never signed in, or a key set up while signed out).
  accountId: string | null;
  // restoreInProgress marks a device whose restore stopped partway. An earlier
  // build wiped first and wrote the records after, and left it set on a failure
  // or a kill; this build replaces the data in one step and never sets it.
  // Uploads refuse while it is set, so partial local data never replaces the
  // backup; a retried restore that completes clears it. Absent
  // (a record written before this field existed) reads as false.
  //
  // Only the restore sets or clears it: `writeSyncPreferencesRecord` keeps the
  // stored value and ignores this field unless the caller passes the flag
  // explicitly, so a write built from an in-memory copy cannot clear it.
  restoreInProgress?: boolean;
  // The explicit consent given before health data first left this device for
  // each optional destination: the revision of the consent text shown and when
  // it was accepted. Absent reads as no consent. Like restoreInProgress,
  // `writeSyncPreferencesRecord` keeps the stored value unless the caller
  // passes `options.dataSharingConsent`; only the consent service passes it.
  dataSharingConsent?: DataSharingConsentRecord;
  // The blob writes this device sent since its last confirmed upload, each
  // recorded before its PUT. A write whose reply was lost (and whose check
  // read failed too) leaves the server holding this device's own blob under a
  // generation the floor never learned; a later upload that finds a stored
  // blob matching one of these treats it as its own instead of another
  // device's. Kept like restoreInProgress: only the upload passes
  // `options.pendingBlobWrites`. Absent reads as none.
  pendingBlobWrites?: readonly SyncPendingBlobWrite[];
  // SF-0004: set when a restore found no backup on the server. The rollback
  // floor stays (a later restore of an older blob still asks), but the next
  // upload probes the server and asks before replacing any backup it finds, as
  // a never-synced device does. Cleared by a successful upload and by a
  // completed restore. Kept like restoreInProgress: only the upload and the
  // restore pass `options.probeBeforeUpload`. Absent reads as false; an older
  // build ignores the key.
  probeBeforeUpload?: boolean;
};

export type SyncPendingBlobWrite = {
  generation: number;
  checksumSHA256: string;
};

// Oldest dropped first. A server can only hold the latest write that landed,
// and a write reaches the PUT only after this attempt's earlier requests
// succeeded, so the list rarely grows past one or two.
export const SYNC_PENDING_BLOB_WRITES_LIMIT = 8;

export function normalizeSyncPendingBlobWrites(
  value: unknown,
): SyncPendingBlobWrite[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const writes: SyncPendingBlobWrite[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }
    const { generation, checksumSHA256 } = entry as Record<string, unknown>;
    if (
      typeof generation === "number" &&
      Number.isSafeInteger(generation) &&
      generation > 0 &&
      typeof checksumSHA256 === "string" &&
      checksumSHA256.length > 0
    ) {
      writes.push({ generation, checksumSHA256 });
    }
  }
  return writes.slice(-SYNC_PENDING_BLOB_WRITES_LIMIT);
}

export function withoutSyncPendingBlobWrite(
  writes: readonly SyncPendingBlobWrite[] | undefined,
  dropped: SyncPendingBlobWrite,
): SyncPendingBlobWrite[] {
  return (writes ?? []).filter(
    (write) =>
      write.generation !== dropped.generation ||
      write.checksumSHA256 !== dropped.checksumSHA256,
  );
}

// Like withDataSharingConsent: the key is omitted when no entry survives.
export function withSyncPendingBlobWrites<
  T extends { pendingBlobWrites?: readonly SyncPendingBlobWrite[] },
>(record: T, writes: unknown): T {
  const next = { ...record };
  delete next.pendingBlobWrites;
  const normalized = normalizeSyncPendingBlobWrites(writes);
  if (normalized.length > 0) {
    next.pendingBlobWrites = normalized;
  }
  return next;
}

// The key is omitted unless the flag is exactly true, so a record that never
// needed it stays byte-identical to one written before the field existed.
export function withProbeBeforeUpload<
  T extends { probeBeforeUpload?: boolean },
>(record: T, flag: unknown): T {
  const next = { ...record };
  delete next.probeBeforeUpload;
  if (flag === true) {
    next.probeBeforeUpload = true;
  }
  return next;
}

export const DATA_SHARING_CONSENT_PURPOSES = [
  "managed_sync",
  "self_hosted_sync",
  "partner_share",
] as const;
export type DataSharingConsentPurpose =
  (typeof DATA_SHARING_CONSENT_PURPOSES)[number];

export type DataSharingConsentGrant = {
  revision: string;
  givenAt: string;
};

export type DataSharingConsentRecord = Partial<
  Record<DataSharingConsentPurpose, DataSharingConsentGrant>
>;

export function normalizeDataSharingConsentRecord(
  value: unknown,
): DataSharingConsentRecord {
  if (typeof value !== "object" || value === null) {
    return {};
  }
  const source = value as Record<string, unknown>;
  const record: DataSharingConsentRecord = {};
  for (const purpose of DATA_SHARING_CONSENT_PURPOSES) {
    const grant = source[purpose];
    if (typeof grant !== "object" || grant === null) {
      continue;
    }
    const { revision, givenAt } = grant as Record<string, unknown>;
    if (
      typeof revision === "string" &&
      revision.length > 0 &&
      typeof givenAt === "string" &&
      givenAt.length > 0
    ) {
      record[purpose] = { revision, givenAt };
    }
  }
  return record;
}

// Returns a copy carrying `consent` normalized, with the key omitted when no
// grant survives, so a record without consent stays shaped as before the
// field existed.
export function withDataSharingConsent<
  T extends { dataSharingConsent?: DataSharingConsentRecord },
>(record: T, consent: unknown): T {
  const next = { ...record };
  delete next.dataSharingConsent;
  const normalized = normalizeDataSharingConsentRecord(consent);
  if (Object.keys(normalized).length > 0) {
    next.dataSharingConsent = normalized;
  }
  return next;
}

/**
 * The consent purposes that end with the sync relationship of `mode`: a
 * managed relationship also carries partner sharing, which runs only under the
 * managed account.
 */
export function resolveSyncModeConsentPurposes(
  mode: SyncMode,
): DataSharingConsentPurpose[] {
  return mode === "self_hosted"
    ? ["self_hosted_sync"]
    : ["managed_sync", "partner_share"];
}

export function withoutDataSharingConsent(
  consent: DataSharingConsentRecord | undefined,
  purposes: readonly DataSharingConsentPurpose[],
): DataSharingConsentRecord {
  const next = { ...consent };
  for (const purpose of purposes) {
    delete next[purpose];
  }
  return next;
}

/**
 * The consent record to store when `next` moves sync to another mode or
 * address, or undefined when no stored consent ends. A consent covers the
 * destination it was given for: a new one asks again before anything is sent.
 */
export function consentAfterDestinationChange(
  saved: SyncPreferencesRecord,
  next: Pick<SyncPreferencesRecord, "mode" | "normalizedEndpoint">,
): DataSharingConsentRecord | undefined {
  if (saved.mode === next.mode && saved.normalizedEndpoint === next.normalizedEndpoint) {
    return undefined;
  }
  const endedPurposes = resolveSyncModeConsentPurposes(saved.mode).filter(
    (purpose) => saved.dataSharingConsent?.[purpose] !== undefined,
  );
  return endedPurposes.length > 0
    ? withoutDataSharingConsent(saved.dataSharingConsent, endedPurposes)
    : undefined;
}

export type SyncAuthResult = {
  accountID: string;
  sessionToken: string;
  sessionExpiresAt: string;
  // refreshToken renews the session without the password. Only the managed
  // cloud issues these; a self-hosted community server has no refresh flow, so
  // its results leave both fields unset and its sessions stay long-lived.
  refreshToken?: string;
  refreshTokenExpiresAt?: string;
  // recoveryCode is the plaintext account-level recovery code. It is set only
  // on register responses; login and managed-bridge sessions never carry it.
  // The app surfaces it exactly once at sync setup and then forgets it.
  recoveryCode?: string;
  // totpChallenge is set ONLY on login responses when the account has TOTP
  // enabled on the server. When present, sessionToken is empty and the caller
  // must complete the challenge through `completeTOTPChallenge` before any
  // session can be used. Register responses never set this field.
  totpChallenge?: SyncTOTPChallengeHandoff;
};

// SyncTOTPChallengeHandoff is the wire shape of a pending TOTP login second
// factor. The challenge id is single-use, short-lived, and must travel via
// memory only — it never gets persisted alongside the password.
export type SyncTOTPChallengeHandoff = {
  challengeID: string;
  challengeExpiresAt: string;
};

// SyncTOTPEnrollmentStart carries the freshly generated TOTP secret to the
// caller. The plaintext base32 secret is surfaced exactly once (for manual
// entry); the provisioning URI embeds the same secret in an `otpauth://` URL
// that authenticator apps can ingest from a QR code.
export type SyncTOTPEnrollmentStart = {
  secretBase32: string;
  provisioningURI: string;
};

export type SyncForgotPasswordResult = {
  resetToken: string;
  resetTokenExpiresAt: string;
  // The account has TOTP on: the reset is immediate only with a current code.
  totpRequiredForImmediateReset?: true;
};

export type SyncPasswordResetResult = {
  recoveryCode: string;
  // Set when the reset did not take effect yet.
  pending?: PendingPasswordReset;
};

export type SyncRegenerateRecoveryCodeResult = {
  recoveryCode: string;
};

export type SyncCapabilityDocument = {
  mode: SyncMode;
  syncEnabled: boolean;
  recoverySupported: boolean;
  pushSupported: boolean;
  portalSupported: boolean;
  advancedCloudInsights: boolean;
  maxDevices: number;
  maxBlobBytes: number;
  // PUT /sync/rekey is offered; absent on servers that predate it.
  atomicRekey?: boolean;
  // PUT /sync/blob takes `expected_generation: 0` as "only while no blob is
  // stored"; servers that predate it refuse 0 with invalid_blob.
  blobCreateIfAbsent?: boolean;
  // The sync protocols the server takes for this account; absent on servers that
  // know only the first one. Protocol v2 sends nothing without a 2 in it.
  protocolVersions?: readonly number[];
};

export type SyncDeviceRecord = {
  deviceID: string;
  deviceLabel: string;
  createdAt: string;
  lastSeenAt: string;
};

export type SyncBlobRecord = {
  schemaVersion: number;
  generation: number;
  checksumSHA256: string;
  ciphertextBase64: string;
  ciphertextSize: number;
  updatedAt: string;
};

/**
 * What the person knows about the phrase of an account under protocol v2, by the hashes
 * of the entries that set it. It is not part of the record beside the keys, which is
 * full; `phrase-note.ts` says what a lost one means.
 */
export type PhraseNote = {
  /** The person knows on this device that this entry set the phrase in force. */
  known: string | null;
  /** A change begun here of which they have not been told how it ended. */
  attempt: string | null;
  /** The entry that `attempt` follows. While it is the newest one, the place is free. */
  follows: string | null;
  /**
   * The newest entry of the list that this device sent in the place of another one, until
   * the sessions of that one have ended. The phrase stays, so nothing else tells of it.
   */
  replacing?: string | undefined;
};

/** What of a note the person has been told. */
export type ToldPhrase = Pick<PhraseNote, "known" | "attempt">;

export type SyncDeviceIdentity = {
  deviceID: string;
  deviceLabel: string;
  createdAt: string;
};

export type WrappedSyncKeyMetadata = {
  algorithm: "xchacha20poly1305";
  kdf: "bip39_seed_hkdf_sha256";
  mnemonicWordCount: 12;
  wrapNonceHex: string;
  wrappedMasterKeyHex: string;
  phraseFingerprintHex: string;
};

export type EncryptedSyncEnvelope = {
  algorithm: "xchacha20poly1305";
  nonceHex: string;
  ciphertextHex: string;
};

export type SyncSecretsRecord = {
  device: SyncDeviceIdentity;
  masterKeyHex: string;
  wrappedKey: WrappedSyncKeyMetadata;
  authSessionToken: string | null;
  // The normalized address of the server that issued `authSessionToken`, in
  // managed mode the managed sync host. Written and cleared in the same write
  // as the token, which is sent only to this address. Absent on a record
  // stored before this field, until the first load adopts the address in the
  // stored preferences. Both are read through sync-session-token.ts alone.
  authSessionBaseURL?: string | null;
  managedAuthSessionToken: string | null;
  // managedAuthSessionExpiresAt is the ISO expiry the managed cloud stamped on
  // the current access session. It is what lets the app renew a short-lived
  // session before it lapses instead of discovering the expiry as a failed
  // request. Null on a legacy record, or when the server never reported one.
  managedAuthSessionExpiresAt: string | null;
  // managedRefreshToken renews the managed access session without asking for
  // the password again. It is a bearer secret with the same handling rules as
  // the session token — secure store only, never logged, never in a URL — and
  // is single-use: every renewal replaces it with its successor. Null when the
  // server did not issue one (an older managed deployment, or a session minted
  // before this device declared refresh support).
  managedRefreshToken: string | null;
  managedRefreshTokenExpiresAt: string | null;
  // Random tag of the managed session, minted at every session establish and
  // kept across refresh rotation. The offline-grace billing cache is served
  // only under the tag it was written with. Absent on a pre-tag record.
  managedSessionTag?: string;
  // The `retry_key` the current `managedRefreshToken` is (or was) sent with,
  // stored before the request: a lost response is resent with the same token
  // and key, which the server answers with a fresh pair instead of revoking
  // the family. Same handling rules as the refresh token; dropped with it.
  managedRefreshRetryKey?: string;
  // When `managedRefreshRetryKey` was made (ISO 8601). Past the server's
  // two-minute retry window the key is replaced, never resent. Absent on a
  // record stored before this field: such a key counts as expired.
  managedRefreshRetryKeyCreatedAt?: string;
  // Set, together with a new master key, when a sign-in to another account
  // replaced the key; cleared once its recovery phrase was shown and
  // acknowledged. Not a secret: the phrase itself is never written anywhere.
  // A process kill before the acknowledgement loses the in-memory phrase, and
  // this flag is what still tells the screen to offer a new phrase. Absent on
  // every other record (a key from setup or recovery has a known phrase).
  recoveryPhraseUnrevealed?: true;
};

export function normalizeSyncMode(
  value: string | null | undefined,
): SyncMode {
  return SUPPORTED_SYNC_MODES.includes(value as SyncMode)
    ? (value as SyncMode)
    : "managed";
}

export function normalizeSyncSetupStatus(
  value: string | null | undefined,
): SyncSetupStatus {
  return SUPPORTED_SYNC_SETUP_STATUSES.includes(value as SyncSetupStatus)
    ? (value as SyncSetupStatus)
    : "not_configured";
}

export function supportsInlineSyncAccountAuth(mode: SyncMode): boolean {
  return mode === "managed" || mode === "self_hosted";
}

export function createDefaultSyncPreferencesRecord(): SyncPreferencesRecord {
  return {
    mode: "managed",
    endpointInput: "",
    normalizedEndpoint: MANAGED_SYNC_BASE_URL,
    deviceLabel: "",
    setupStatus: "not_configured",
    preparedAt: null,
    lastRemoteGeneration: null,
    lastSyncedAt: null,
    guestSessionExpiresAt: null,
    guestSessionRenewable: false,
    accountId: null,
    restoreInProgress: false,
  };
}
