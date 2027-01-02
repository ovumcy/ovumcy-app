import type { AcceptedPassword } from "../security/opaque-password-rules";
import type { ProofPurposes } from "../security/opaque-sign-in";
import type { SignedObject } from "../security/protocol-v2-signed-object";
import type {
  SyncAuthResult,
  SyncBlobRecord,
  SyncCapabilityDocument,
  SyncDeviceRecord,
  SyncForgotPasswordResult,
  SyncPasswordResetResult,
  SyncRegenerateRecoveryCodeResult,
  SyncTOTPEnrollmentStart,
  WrappedSyncKeyMetadata,
} from "./sync-contract";
import {
  MAX_RESPONSE_BYTES,
  readBoundedResponseText,
} from "./bounded-response-body";
import {
  redirectRefusingFetch,
  responseLeftRequestOrigin,
  type RedirectRefusingFetch,
} from "./redirect-refusing-fetch";
import {
  appUpdateRequiredResponse,
  isAppUpdateRequiredResponse,
  isManagedPinSetExpired,
} from "./managed-pin-expiry";
import {
  readPasswordResetPending,
  readSessionPendingReset,
  type PendingPasswordReset,
} from "./pending-password-reset";
import {
  sendWithNewRecord,
  sendWithPasswordProof,
  type ProofRequest,
} from "./password-proof";
import { readProvenAnswer, type SyncProofErrorCode } from "./sync-proof-error";

export type SyncAPIErrorCode =
  // `app_update_required` among them: this build's TLS pin set is past its expiry, so
  // the app refuses the pinned official hosts until it is updated, or the server
  // stretches keys in a way that this build does not know.
  | SyncProofErrorCode
  | "invalid_registration_input"
  | "registration_failed"
  | "invalid_credentials"
  | "invalid_current_password"
  | "new_password_must_differ"
  | "weak_new_password"
  | "invalid_recovery_credentials"
  | "invalid_reset_token"
  | "rate_limited"
  // The server answered 503 without a key this client knows: overloaded or
  // briefly unavailable. Retry later, never automatically with the same
  // generation.
  | "server_busy"
  | "registration_disabled"
  // The account's capabilities have sync turned off (403).
  | "sync_disabled"
  | "unauthorized"
  | "invalid_device"
  | "too_many_devices"
  // 409 on an attach. The session belongs to another device id.
  | "session_device_bound"
  | "device_not_found"
  | "invalid_blob"
  | "invalid_recovery_package"
  // Managed sync host: a different package for a managed account is refused;
  // only Ovumcy Cloud's PUT /account/recovery-key rotates it.
  | "managed_recovery_key_overwrite"
  // PUT /sync/rekey (409): the stored package changed between the server's
  // read and its write, so another device replaced it.
  | "recovery_key_conflict"
  // POST /auth/recovery-code/regenerate (409): the code or the password hash
  // moved while the request ran. The session is live, nothing was written, and
  // the code itself may be unchanged: a sign-in that rehashes the password
  // causes it too.
  | "recovery_code_changed"
  | "stale_generation"
  // A request field the server does not know; on a blob PUT this marks a
  // server that predates `expected_generation`.
  | "invalid_json"
  | "blob_not_found"
  | "recovery_package_not_found"
  | "origin_not_allowed"
  | "no_pending_password_reset"
  | "totp_not_configured"
  | "totp_not_enabled"
  | "totp_enrollment_not_started"
  | "totp_enrollment_discarded"
  | "totp_already_enabled"
  | "totp_invalid_code"
  | "totp_replayed"
  | "totp_challenge_invalid"
  | "totp_secret_failed"
  | "network_failed"
  | "invalid_response"
  | "generic";

// Seconds from a 429/503 `Retry-After` header, when the server sent a usable
// delta-seconds value; the blob, login, register and device-removal callers
// show it.
export type SyncAPIFailure = {
  ok: false;
  errorCode: SyncAPIErrorCode;
  retryAfterSeconds?: number;
  /** The request never went out, or only the first step of it: nothing was done. */
  notSent?: true;
};

/** Keys that only the protocol 2 routes send. */
export type SyncStateErrorCode =
  | SyncAPIErrorCode
  // 404. No epoch key is stored for this device.
  | "delivery_not_found"
  // 409. The state moved, or does not fit the write: read it again.
  | "registry_conflict"
  | "blob_registry_mismatch"
  // 409. Another recovery package is stored than the one to be replaced, or none.
  | "recovery_package_conflict"
  // 409. A protocol 1 backup or package is there: only a start-over replaces it.
  | "start_over_required"
  // 409. The list lacks an entry that the managed service remembers.
  | "named_entry_missing"
  | "registry_last_places"
  | "registry_full"
  // 403. A managed account sends a permission of its service and no password; a
  // permission that ran out, was used, or names another phrase is refused.
  | "managed_account_step_up"
  | "state_permission_required"
  // 400. An entry of a later format than the server reads: update the server.
  | "registry_entry_unsupported"
  // 400 and 413. The request itself was refused; it does not succeed unchanged.
  // A missing or malformed checksum of the replaced backup is `invalid_state_write`
  // here, and `invalid_blob` for a backup alone in an account with a list.
  | "invalid_state_write"
  | "invalid_registry_entry"
  | "invalid_delivery"
  | "invalid_ciphertext"
  | "registry_entry_too_large"
  | "payload_too_large";

export type SyncStateFailure = {
  ok: false;
  errorCode: SyncStateErrorCode;
  retryAfterSeconds?: number;
  notSent?: true;
};

export type SyncRegistryHead = { seq: number; entryHash: string };

export type SyncBackupUpload = {
  schemaVersion: number;
  generation: number;
  checksumSHA256: string;
  ciphertextBase64: string;
};

/**
 * The backup at the server that a write replaces, as the server named it. The
 * checksum is the server's word until the bytes were compared with it.
 */
export type SyncStoredBackup = { generation: number; checksumSHA256: string };

export type SyncStateWrite = {
  operation: "append" | "start_over";
  entries: SignedObject[];
  deliveries: SignedObject[];
  recoveryPackage: SignedObject | null;
  blob: SyncBackupUpload | null;
  /** Hash of the newest entry there; null when the server holds no registry. */
  expectedEntry: string | null;
  /** Null when it holds no backup. */
  replaced: SyncStoredBackup | null;
  /** Only for a change of the recovery phrase and a start-over: no other write needs it. */
  authorization?: SyncStateAuthorization;
};

/**
 * Who the server believes that the account's owner is asking: a proof of the password on
 * a server that has its record, or the one-use permission of the managed service.
 */
export type SyncStateAuthorization = SyncRecoveryKeyStepUp | { permission: string };

/** The one state write without an entry: another recovery package for the same list. */
export type SyncPackageReplacement = {
  recoveryPackage: SignedObject;
  /** SHA-256 of the body of the stored package, in lowercase hex. */
  replaces: string;
  /** `signPackageReplacement` of the device that sealed the new one, in lowercase hex. */
  sig: string;
  /** Hash of the newest entry there. */
  expectedEntry: string;
  /** 0 when it holds no backup. */
  expectedGeneration: number;
};

/** The password is proven to the server and never sent. */
export type SyncRecoveryKeyStepUp = {
  currentPassword: string;
  code?: string;
};

export type SyncAccountSessionView = {
  /** The name to sign in with. */
  login?: string;
  twoFactorEnabled: boolean;
  // Present only while a delayed recovery-code reset waits on the account.
  pendingPasswordReset?: PendingPasswordReset;
};

/** An abort stops the action while it is not sent; afterwards its answer is still read. */
export type SyncActionOptions = { signal?: AbortSignal | undefined };

export type SyncAPIClient = {
  attachDevice(
    sessionToken: string,
    input: { deviceID: string; deviceLabel: string },
  ): Promise<
    | { ok: true; device: SyncDeviceRecord }
    | { ok: false; errorCode: SyncAPIErrorCode }
  >;
  // listDevices returns every device attached to the account (GET
  // /sync/devices), oldest first. The server does not mark the calling
  // device; callers compare against their own stored device id.
  listDevices(
    sessionToken: string,
  ): Promise<
    | { ok: true; devices: SyncDeviceRecord[] }
    | { ok: false; errorCode: SyncAPIErrorCode }
  >;
  // removeDevice detaches one device so its slot is freed (DELETE
  // /sync/devices/{device_id}, scoped to the authenticated account). Once
  // two-factor is on the server re-confirms the password and a current code;
  // removing the device a session is bound to also revokes that session.
  removeDevice(
    sessionToken: string,
    input: { deviceID: string },
    stepUp?: SyncRecoveryKeyStepUp,
    options?: SyncActionOptions,
  ): Promise<{ ok: true } | SyncAPIFailure>;
  getBlob(
    sessionToken: string,
  ): Promise<{ ok: true; blob: SyncBlobRecord } | SyncAPIFailure>;
  getCapabilities(
    sessionToken: string,
  ): Promise<
    | { ok: true; capabilities: SyncCapabilityDocument }
    | { ok: false; errorCode: SyncAPIErrorCode }
  >;
  getRecoveryKey(
    sessionToken: string,
  ): Promise<
    | { ok: true; recoveryKey: WrappedSyncKeyMetadata }
    | { ok: false; errorCode: SyncAPIErrorCode }
  >;
  getSession(
    sessionToken: string,
  ): Promise<
    | { ok: true; session: SyncAccountSessionView }
    | { ok: false; errorCode: SyncAPIErrorCode }
  >;
  // `deviceID` lets a person in while strangers have spent the limit of the name. Only
  // for the server that this device is attached to: another one would learn it.
  login(
    input: { login: string; password: string; deviceID?: string },
  ): Promise<{ ok: true; auth: SyncAuthResult } | SyncAPIFailure>;
  logout(
    sessionToken: string,
  ): Promise<{ ok: true } | { ok: false; errorCode: SyncAPIErrorCode }>;
  // deleteAccount permanently erases the self-hosted account's blobs and
  // registration (DELETE /account). The server re-confirms the password, and
  // a current TOTP code once two-factor is on, before it erases anything.
  deleteAccount(
    sessionToken: string,
    stepUp: SyncRecoveryKeyStepUp,
    options?: SyncActionOptions,
  ): Promise<{ ok: true } | SyncAPIFailure>;
  putBlob(
    sessionToken: string,
    input: {
      schemaVersion: number;
      generation: number;
      checksumSHA256: string;
      ciphertextBase64: string;
      // The generation the caller last saw stored; the write commits only
      // while it is still the stored one (409 stale_generation otherwise).
      expectedGeneration?: number;
    },
  ): Promise<{ ok: true; blob: SyncBlobRecord } | SyncAPIFailure>;
  // Protocol 2. One page of the signed device registry, oldest entry first. The
  // entries are as they came; `newest` is only what the server says.
  getRegistry(
    sessionToken: string,
    input: { fromSeq: number },
  ): Promise<
    | { ok: true; newest: SyncRegistryHead | null; entries: unknown[] }
    | SyncStateFailure
  >;
  // Protocol 2. The epoch key sealed to one device, as it came.
  getEpochDelivery(
    sessionToken: string,
    input: { deviceID: string },
  ): Promise<{ ok: true; delivery: unknown } | SyncStateFailure>;
  // Protocol 2. The epoch key sealed to the recovery phrase, as it came.
  getRecoveryPackage(
    sessionToken: string,
  ): Promise<{ ok: true; recoveryPackage: unknown } | SyncStateFailure>;
  // Protocol 2. PUT /sync/blob with a v5 envelope, on an account with a registry.
  putBackup(
    sessionToken: string,
    input: { blob: SyncBackupUpload; replaced: SyncStoredBackup | null },
  ): Promise<{ ok: true; blob: SyncBlobRecord } | SyncStateFailure>;
  // Protocol 2. POST /sync/state: all of it is stored, or nothing.
  writeState(
    sessionToken: string,
    input: SyncStateWrite,
  ): Promise<{ ok: true; newest: SyncRegistryHead; generation: number } | SyncStateFailure>;
  // Protocol 2. POST /sync/state without an entry. A server that predates this form
  // answers `invalid_json` and changes nothing.
  replaceRecoveryPackage(
    sessionToken: string,
    input: SyncPackageReplacement,
  ): Promise<{ ok: true; newest: SyncRegistryHead; generation: number } | SyncStateFailure>;
  // PUT /sync/rekey: the package and the blob sealed under it land in one
  // transaction or not at all. `expectedGeneration` is required; 0 means no
  // blob is stored yet. A differing package needs the step-up.
  rekey(
    sessionToken: string,
    input: {
      recoveryKey: WrappedSyncKeyMetadata;
      blob: {
        schemaVersion: number;
        generation: number;
        checksumSHA256: string;
        ciphertextBase64: string;
      };
      expectedGeneration: number;
    },
    stepUp?: SyncRecoveryKeyStepUp,
  ): Promise<{ ok: true; blob: SyncBlobRecord } | SyncAPIFailure>;
  // A package that differs from the stored one needs the step-up on a
  // community server; the same package is a no-op that needs none.
  putRecoveryKey(
    sessionToken: string,
    input: WrappedSyncKeyMetadata,
    stepUp?: SyncRecoveryKeyStepUp,
  ): Promise<{ ok: true; recoveryKey: WrappedSyncKeyMetadata } | SyncAPIFailure>;
  register(
    input: { login: string; password: AcceptedPassword },
  ): Promise<{ ok: true; auth: SyncAuthResult } | SyncAPIFailure>;
  // The server rotates the recovery code on success; `recoveryCode` is null
  // only from a server that predates the rotation.
  changePassword(
    sessionToken: string,
    input: { currentPassword: string; newPassword: AcceptedPassword; code?: string },
  ): Promise<{ ok: true; recoveryCode: string | null } | SyncAPIFailure>;
  forgotPassword(
    input: { login: string; recoveryCode: string },
  ): Promise<
    | { ok: true; result: SyncForgotPasswordResult }
    | { ok: false; errorCode: SyncAPIErrorCode }
  >;
  resetPassword(
    input: { resetToken: string; newPassword: AcceptedPassword; code?: string },
  ): Promise<{ ok: true; result: SyncPasswordResetResult } | SyncAPIFailure>;
  // DELETE /account/pending-reset: success revokes every session of the
  // account, the caller's included, and rotates the recovery code.
  cancelPendingPasswordReset(
    sessionToken: string,
    input: { currentPassword: string; code: string },
  ): Promise<{ ok: true; recoveryCode: string } | SyncAPIFailure>;
  regenerateRecoveryCode(
    sessionToken: string,
    input: { currentPassword: string; code?: string },
  ): Promise<
    | { ok: true; result: SyncRegenerateRecoveryCodeResult }
    | SyncAPIFailure
  >;
  startTOTPEnrollment(
    sessionToken: string,
    input: { currentPassword: string },
  ): Promise<
    | { ok: true; enrollment: SyncTOTPEnrollmentStart }
    | SyncAPIFailure
  >;
  verifyTOTPEnrollment(
    sessionToken: string,
    input: { code: string },
  ): Promise<
    | { ok: true; recoveryCode: string | null }
    | { ok: false; errorCode: SyncAPIErrorCode }
  >;
  disableTOTP(
    sessionToken: string,
    input: { currentPassword: string; code: string },
  ): Promise<{ ok: true } | SyncAPIFailure>;
  completeTOTPChallenge(
    input: { challengeID: string; code: string },
  ): Promise<
    | { ok: true; auth: SyncAuthResult }
    | SyncAPIFailure
  >;
};

type FetchLike = RedirectRefusingFetch;

// Every request is aborted at its deadline and reported as network_failed.
export const SYNC_REQUEST_TIMEOUT_MS = 30_000;
// A blob may reach the server's 16 MiB default cap, which a slow mobile link
// cannot move in 30 s.
export const SYNC_BLOB_TRANSFER_TIMEOUT_MS = 120_000;
// A page holds at most 1 MiB of entry bodies, in base64 with two signatures each.
export const MAX_REGISTRY_PAGE_BYTES = 4 << 20;

type ErrorPayload = {
  error?: string;
};

type RawSyncTOTPChallenge = {
  challenge_id: string;
  challenge_expires_at: string;
};

type RawSyncAuthResult = {
  account_id: string;
  session_token: string;
  session_expires_at: string;
  recovery_code?: string;
  totp_challenge?: RawSyncTOTPChallenge;
};

type RawSyncTOTPEnrollmentStart = {
  secret_base32: string;
  provisioning_uri: string;
};

type RawSyncStatusPayload = {
  status: string;
};

// recovery_code is absent on servers that predate rotation-on-enable.
type RawSyncTOTPEnabledPayload = {
  status: string;
  recovery_code?: string;
};

type RawSyncForgotPasswordResult = {
  reset_token: string;
  reset_token_expires_at: string;
  totp_required_for_immediate_reset?: unknown;
};

type RawSyncRecoveryCodePayload = {
  recovery_code: string;
};

type RawSyncPasswordResetPayload = {
  recovery_code: string;
  reset_state?: unknown;
  effective_at?: unknown;
};

type RawSyncChangePasswordResult = {
  status: string;
  recovery_code?: string;
};

type RawSyncCapabilityDocument = {
  mode: "managed" | "self_hosted";
  sync_enabled: boolean;
  recovery_supported: boolean;
  push_supported: boolean;
  portal_supported: boolean;
  advanced_cloud_insights: boolean;
  max_devices: number;
  max_blob_bytes: number;
  atomic_rekey?: boolean;
  blob_create_if_absent?: boolean;
  protocol_versions?: unknown;
};

type RawRekeyResult = {
  recovery_key: RawRecoveryKeyPackage;
  blob: RawSyncBlobRecord;
};

type RawSyncDeviceRecord = {
  device_id: string;
  device_label: string;
  created_at: string;
  last_seen_at: string;
};

type RawSyncDeviceListPayload = {
  devices: RawSyncDeviceRecord[];
};

type RawSyncBlobRecord = {
  schema_version: number;
  generation: number;
  checksum_sha256: string;
  ciphertext_base64: string;
  ciphertext_size: number;
  updated_at: string;
};

type RawSyncRegistryHead = {
  seq: number;
  entry_hash: string;
};

type RawSyncRegistryPage = {
  newest: RawSyncRegistryHead | null;
  entries: unknown[];
};

type RawSyncStateWritten = {
  newest: RawSyncRegistryHead;
  generation: number;
};

type RawRecoveryKeyPackage = {
  algorithm: "xchacha20poly1305";
  kdf: "bip39_seed_hkdf_sha256";
  mnemonic_word_count: number;
  wrap_nonce_hex: string;
  wrapped_master_key_hex: string;
  phrase_fingerprint_hex: string;
  updated_at: string;
};

/** `screenSignal`: once aborted, no action that needs the password goes out. */
export function createSyncAPIClient(
  baseURL: string,
  fetchImpl: FetchLike = redirectRefusingFetch,
  screenSignal?: AbortSignal,
): SyncAPIClient {
  const ofScreen = screenSignal === undefined ? {} : { signal: screenSignal };
  const normalizedBaseURL = baseURL.replace(/\/+$/, "");
  const send = ({ path, ...request }: Omit<ProofRequest, "body"> & { body?: string }) =>
    performFetch(fetchImpl, `${normalizedBaseURL}${path}`, request);

  /**
   * An action of the signed-in account. With a step-up it carries a proof of the
   * password, and the code beside it; without one it goes out as it is.
   */
  async function runAction<
    Answer extends { ok: true } | { ok: false; errorCode: SyncStateErrorCode },
  >(
    request: {
      purpose: Exclude<ProofPurposes["sync"], "sign-in">;
      method: ProofRequest["method"];
      path: string;
      sessionToken: string;
      body?: Record<string, unknown>;
      stepUp: SyncRecoveryKeyStepUp | null | undefined;
      newPassword?: AcceptedPassword;
      /** The identifier that the path names. */
      target?: string;
      timeoutMs?: number;
      signal?: AbortSignal | undefined;
    },
    read: (response: Response) => Promise<Answer>,
  ) {
    const { purpose, sessionToken, body, stepUp, newPassword, target, signal } = request;
    const { method, path, timeoutMs } = request;
    const action = { method, path, ...(timeoutMs === undefined ? {} : { timeoutMs }) };
    if (!stepUp) {
      const sent = body === undefined ? {} : { body: JSON.stringify(body) };
      return read(await send({ ...action, sessionToken, ...sent }));
    }
    const code = stepUp.code?.trim();
    const result = await sendWithPasswordProof<"sync">(send, {
      server: "sync",
      serverUrl: normalizedBaseURL,
      purpose,
      password: stepUp.currentPassword,
      ...(newPassword === undefined ? {} : { newPassword }),
      account: { sessionToken },
      ...(target === undefined ? {} : { target }),
      ...(signal === undefined ? ofScreen : { signal }),
      action: {
        ...action,
        buildBody: (registrationRecord) => ({
          ...body,
          ...(registrationRecord ? { registration_record: registrationRecord } : {}),
          ...(code ? { code } : {}),
        }),
      },
    });
    return readProvenAnswer(result, "invalid_current_password", read);
  }

  return {
    async register({ login, password }) {
      const result = await sendWithNewRecord(send, {
        newPassword: password,
        register: { login },
        action: {
          method: "POST",
          path: "/auth/register",
          buildBody: ({ ticket, registrationRecord }) => ({
            login,
            ticket,
            registration_record: registrationRecord,
          }),
        },
      });
      return readProvenAnswer(result, "invalid_credentials", readAuthResult);
    },

    async login({ login, password, deviceID }) {
      const result = await sendWithPasswordProof<"sync">(send, {
        server: "sync",
        serverUrl: normalizedBaseURL,
        purpose: "sign-in",
        password,
        account: { login, ...(deviceID ? { deviceID } : {}) },
        action: { method: "POST", path: "/auth/login", buildBody: () => ({ login }) },
      });
      return readProvenAnswer(result, "invalid_credentials", readAuthResult);
    },

    async logout(sessionToken) {
      return readNoPayload(await send({ method: "DELETE", path: "/auth/session", sessionToken }));
    },

    async deleteAccount(sessionToken, stepUp, options) {
      return runAction(
        {
          purpose: "delete-account",
          method: "DELETE",
          path: "/account",
          sessionToken,
          stepUp,
          signal: options?.signal,
        },
        readAccountDeleted,
      );
    },

    async changePassword(sessionToken, { newPassword, ...stepUp }) {
      return runAction(
        {
          purpose: "change-password",
          method: "POST",
          path: "/auth/change-password",
          sessionToken,
          stepUp,
          newPassword,
        },
        readAs(isRawSyncChangePasswordResult, (payload) => ({
          recoveryCode: payload.recovery_code?.trim() || null,
        })),
      );
    },

    async forgotPassword(input) {
      return requestJSON<RawSyncForgotPasswordResult>(
        fetchImpl,
        normalizedBaseURL,
        "/auth/forgot-password",
        {
          method: "POST",
          body: {
            login: input.login,
            recovery_code: input.recoveryCode,
          },
        },
        isRawSyncForgotPasswordResult,
      ).then((result) =>
        result.ok
          ? {
              ok: true,
              result: {
                resetToken: result.payload.reset_token,
                resetTokenExpiresAt: result.payload.reset_token_expires_at,
                ...(result.payload.totp_required_for_immediate_reset === true
                  ? { totpRequiredForImmediateReset: true as const }
                  : {}),
              },
            }
          : result,
      );
    },

    async resetPassword({ resetToken, newPassword, code }) {
      const result = await sendWithNewRecord(send, {
        newPassword,
        register: { reset_token: resetToken },
        ...ofScreen,
        action: {
          method: "POST",
          path: "/auth/reset-password",
          buildBody: ({ ticket, registrationRecord }) => ({
            reset_token: resetToken,
            ticket,
            registration_record: registrationRecord,
            ...(code === undefined ? {} : { code }),
          }),
        },
      });
      return readProvenAnswer(
        result,
        "invalid_credentials",
        readAs(isRawSyncRecoveryCodePayload, (payload: RawSyncPasswordResetPayload) => ({
          result: {
            recoveryCode: payload.recovery_code,
            ...readPasswordResetPending(payload),
          },
        })),
      );
    },

    async cancelPendingPasswordReset(sessionToken, stepUp) {
      return runAction(
        {
          purpose: "cancel-reset",
          method: "DELETE",
          path: "/account/pending-reset",
          sessionToken,
          stepUp,
        },
        // The old code is dead by now: a blank one must not read as a code.
        readAs(isRawFilledRecoveryCodePayload, (payload) => ({
          recoveryCode: payload.recovery_code,
        })),
      );
    },

    async regenerateRecoveryCode(sessionToken, stepUp) {
      return runAction(
        {
          purpose: "recovery-code",
          method: "POST",
          path: "/auth/recovery-code/regenerate",
          sessionToken,
          stepUp,
        },
        readAs(isRawSyncRecoveryCodePayload, (payload) => ({
          result: { recoveryCode: payload.recovery_code },
        })),
      );
    },

    async startTOTPEnrollment(sessionToken, stepUp) {
      return runAction(
        {
          purpose: "totp-enroll",
          method: "POST",
          path: "/auth/totp/enroll",
          sessionToken,
          stepUp,
        },
        readAs(isRawSyncTOTPEnrollmentStart, (payload) => ({
          enrollment: {
            secretBase32: payload.secret_base32,
            provisioningURI: payload.provisioning_uri,
          },
        })),
      );
    },

    async verifyTOTPEnrollment(sessionToken, input) {
      return requestJSON<RawSyncTOTPEnabledPayload>(
        fetchImpl,
        normalizedBaseURL,
        "/auth/totp/verify",
        {
          method: "POST",
          sessionToken,
          body: {
            code: input.code,
          },
        },
        isRawSyncTOTPEnabledPayload,
      ).then((result) =>
        result.ok
          ? {
              ok: true,
              recoveryCode: result.payload.recovery_code?.trim() || null,
            }
          : result,
      );
    },

    async disableTOTP(sessionToken, stepUp) {
      return runAction(
        {
          purpose: "totp-disable",
          method: "POST",
          path: "/auth/totp/disable",
          sessionToken,
          stepUp,
        },
        readAs(isRawSyncStatusPayload, () => ({})),
      );
    },

    async completeTOTPChallenge(input) {
      return requestJSON<RawSyncAuthResult>(
        fetchImpl,
        normalizedBaseURL,
        "/auth/totp/challenge",
        {
          method: "POST",
          body: {
            challenge_id: input.challengeID,
            code: input.code,
          },
        },
        isRawSyncAuthResult,
      ).then((result) =>
        result.ok
          ? { ok: true, auth: mapSyncAuthResult(result.payload) }
          : result,
      );
    },

    async getCapabilities(sessionToken) {
      return requestJSON<RawSyncCapabilityDocument>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/capabilities",
        {
          method: "GET",
          sessionToken,
        },
        isRawSyncCapabilities,
      ).then((result) =>
        result.ok
          ? { ok: true, capabilities: mapSyncCapabilities(result.payload) }
          : result,
      );
    },

    async getSession(sessionToken) {
      return requestJSON<RawSyncAccountSession>(
        fetchImpl,
        normalizedBaseURL,
        "/auth/session",
        {
          method: "GET",
          sessionToken,
        },
        isRawSyncAccountSession,
      ).then((result) =>
        result.ok
          ? {
              ok: true,
              session: {
                ...(typeof result.payload.login === "string"
                  ? { login: result.payload.login }
                  : {}),
                twoFactorEnabled: result.payload.totp_enabled ?? false,
                ...readSessionPendingReset(result.payload),
              },
            }
          : result,
      );
    },

    async attachDevice(sessionToken, input) {
      return requestJSON<RawSyncDeviceRecord>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/devices",
        {
          method: "POST",
          sessionToken,
          body: {
            device_id: input.deviceID,
            device_label: input.deviceLabel,
          },
        },
        isRawSyncDeviceRecord,
      ).then((result) =>
        result.ok
          ? { ok: true, device: mapSyncDeviceRecord(result.payload) }
          : result,
      );
    },

    async listDevices(sessionToken) {
      return requestJSON<RawSyncDeviceListPayload>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/devices",
        {
          method: "GET",
          sessionToken,
        },
        isRawSyncDeviceListPayload,
      ).then((result) =>
        result.ok
          ? {
              ok: true,
              devices: result.payload.devices.map(mapSyncDeviceRecord),
            }
          : result,
      );
    },

    async removeDevice(sessionToken, { deviceID }, stepUp, options) {
      return runAction(
        {
          purpose: "remove-device",
          method: "DELETE",
          path: `/sync/devices/${encodeURIComponent(deviceID)}`,
          target: deviceID,
          sessionToken,
          stepUp,
          signal: options?.signal,
        },
        readNoPayload,
      );
    },

    async getRecoveryKey(sessionToken) {
      return requestJSON<RawRecoveryKeyPackage>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/recovery-key",
        {
          method: "GET",
          sessionToken,
        },
        isRawRecoveryKeyPackage,
      ).then((result) =>
        result.ok
          ? { ok: true, recoveryKey: mapRecoveryKeyPackage(result.payload) }
          : result,
      );
    },

    async putRecoveryKey(sessionToken, input, stepUp) {
      return runAction(
        {
          purpose: "recovery-key",
          method: "PUT",
          path: "/sync/recovery-key",
          sessionToken,
          stepUp,
          body: buildRecoveryKeyPackage(input),
        },
        readAs(isRawRecoveryKeyPackage, (payload) => ({
          recoveryKey: mapRecoveryKeyPackage(payload),
        })),
      );
    },

    async putBlob(sessionToken, input) {
      return requestJSON<RawSyncBlobRecord>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/blob",
        {
          method: "PUT",
          sessionToken,
          body: {
            schema_version: input.schemaVersion,
            generation: input.generation,
            checksum_sha256: input.checksumSHA256,
            ciphertext_base64: input.ciphertextBase64,
            ...(input.expectedGeneration === undefined
              ? {}
              : { expected_generation: input.expectedGeneration }),
          },
          timeoutMs: SYNC_BLOB_TRANSFER_TIMEOUT_MS,
        },
        isRawSyncBlobRecord,
      ).then((result) =>
        result.ok ? { ok: true, blob: mapSyncBlobRecord(result.payload) } : result,
      );
    },

    async getRegistry(sessionToken, { fromSeq }) {
      const result = await requestJSON<RawSyncRegistryPage, SyncStateErrorCode>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/registry",
        {
          method: "GET",
          query: `?from_seq=${fromSeq}`,
          sessionToken,
          maxResponseBytes: MAX_REGISTRY_PAGE_BYTES,
        },
        isRawSyncRegistryPage,
        mapStateErrorKey,
      );
      if (!result.ok) {
        return result;
      }
      const { newest, entries } = result.payload;
      return { ok: true, newest: newest && mapRegistryHead(newest), entries };
    },

    async getEpochDelivery(sessionToken, { deviceID }) {
      const result = await requestJSON<Record<string, unknown>, SyncStateErrorCode>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/registry/delivery",
        {
          method: "GET",
          query: `?device_id=${encodeURIComponent(deviceID)}`,
          sessionToken,
        },
        isObject,
        mapStateErrorKey,
      );
      return result.ok ? { ok: true, delivery: result.payload } : result;
    },

    async getRecoveryPackage(sessionToken) {
      const result = await requestJSON<{ package: unknown }, SyncStateErrorCode>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/recovery-package",
        { method: "GET", sessionToken },
        isRawRecoveryPackage,
        mapStateErrorKey,
      );
      return result.ok ? { ok: true, recoveryPackage: result.payload.package } : result;
    },

    async putBackup(sessionToken, { blob, replaced }) {
      const result = await requestJSON<RawSyncBlobRecord, SyncStateErrorCode>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/blob",
        {
          method: "PUT",
          sessionToken,
          body: {
            schema_version: blob.schemaVersion,
            generation: blob.generation,
            checksum_sha256: blob.checksumSHA256,
            ciphertext_base64: blob.ciphertextBase64,
            expected_generation: replaced?.generation ?? 0,
            expected_checksum_sha256: replaced?.checksumSHA256 ?? null,
          },
          timeoutMs: SYNC_BLOB_TRANSFER_TIMEOUT_MS,
        },
        isRawSyncBlobRecord,
        mapStateErrorKey,
      );
      return result.ok ? { ok: true, blob: mapSyncBlobRecord(result.payload) } : result;
    },

    async writeState(sessionToken, input) {
      const { blob, replaced } = input;
      const { stepUp, permission } = readAuthorization(input.authorization);
      const result = await runAction(
        {
          purpose: "state-write",
          method: "POST",
          path: "/sync/state",
          sessionToken,
          stepUp,
          body: {
            operation: input.operation,
            entries: input.entries,
            deliveries: input.deliveries,
            recovery_package: input.recoveryPackage,
            blob: blob && {
              schema_version: blob.schemaVersion,
              generation: blob.generation,
              checksum_sha256: blob.checksumSHA256,
              ciphertext_base64: blob.ciphertextBase64,
            },
            expected_registry_hash: input.expectedEntry,
            expected_generation: replaced?.generation ?? 0,
            // The server refuses the field on a write that brings no backup.
            ...(blob && { expected_checksum_sha256: replaced?.checksumSHA256 ?? null }),
            ...(permission ? { permission } : {}),
          },
          timeoutMs: SYNC_BLOB_TRANSFER_TIMEOUT_MS,
        },
        (response) => readJSONAnswer(response, isRawSyncStateWritten, mapStateErrorKey),
      );
      return mapStateWritten(result);
    },

    async replaceRecoveryPackage(sessionToken, input) {
      const result = await requestJSON<RawSyncStateWritten, SyncStateErrorCode>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/state",
        {
          method: "POST",
          sessionToken,
          body: {
            operation: "append",
            entries: [],
            deliveries: [],
            recovery_package: input.recoveryPackage,
            package_replacement: { replaces: input.replaces, sig: input.sig },
            expected_registry_hash: input.expectedEntry,
            expected_generation: input.expectedGeneration,
          },
        },
        isRawSyncStateWritten,
        mapStateErrorKey,
      );
      return mapStateWritten(result);
    },

    async rekey(sessionToken, input, stepUp) {
      return runAction(
        {
          purpose: "rekey",
          method: "PUT",
          path: "/sync/rekey",
          sessionToken,
          stepUp,
          body: {
            recovery_key: buildRecoveryKeyPackage(input.recoveryKey),
            blob: {
              schema_version: input.blob.schemaVersion,
              generation: input.blob.generation,
              checksum_sha256: input.blob.checksumSHA256,
              ciphertext_base64: input.blob.ciphertextBase64,
            },
            expected_generation: input.expectedGeneration,
          },
          timeoutMs: SYNC_BLOB_TRANSFER_TIMEOUT_MS,
        },
        readAs(isRawRekeyResult, (payload) => ({ blob: mapSyncBlobRecord(payload.blob) })),
      );
    },

    async getBlob(sessionToken) {
      return requestJSON<RawSyncBlobRecord>(
        fetchImpl,
        normalizedBaseURL,
        "/sync/blob",
        {
          method: "GET",
          sessionToken,
          timeoutMs: SYNC_BLOB_TRANSFER_TIMEOUT_MS,
        },
        isRawSyncBlobRecord,
      ).then((result) =>
        result.ok ? { ok: true, blob: mapSyncBlobRecord(result.payload) } : result,
      );
    },
  };
}

const readAuthResult = (response: Response) =>
  readAs(isRawSyncAuthResult, (payload) => ({ auth: mapSyncAuthResult(payload) }))(response);

async function readNoPayload(response: Response): Promise<{ ok: true } | SyncAPIFailure> {
  return response.ok ? { ok: true } : readFailure(response);
}

// SF-0003: the account erase is accepted only on the documented answer, a 200
// carrying `{ "status": "account_deleted" }`. Any other 2xx (an HTML page from
// a catch-all proxy, an empty body) is not proof the account is gone, so the
// caller must not wipe local data on it.
async function readAccountDeleted(response: Response): Promise<{ ok: true } | SyncAPIFailure> {
  if (!response.ok) {
    return readFailure(response);
  }
  if (response.status !== 200) {
    return { ok: false, errorCode: "invalid_response" };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, errorCode: "invalid_response" };
  }
  if (!isAccountDeletedPayload(payload)) {
    return { ok: false, errorCode: "invalid_response" };
  }
  return { ok: true };
}

function isAccountDeletedPayload(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    (value as { status?: unknown }).status === "account_deleted"
  );
}

type RequestFailure<Code> = {
  ok: false;
  errorCode: Code;
  retryAfterSeconds?: number;
  notSent?: true;
};

async function requestJSON<T, Code extends SyncStateErrorCode = SyncAPIErrorCode>(
  fetchImpl: FetchLike,
  baseURL: string,
  path: string,
  options: {
    method: "GET" | "POST" | "PUT" | "DELETE";
    body?: unknown;
    sessionToken?: string;
    timeoutMs?: number;
    maxResponseBytes?: number;
    query?: string;
  },
  guard: (value: unknown) => value is T,
  mapKey: (key: unknown, status: number) => Code | SyncAPIErrorCode = mapServerErrorKey,
): Promise<{ ok: true; payload: T } | RequestFailure<Code | SyncAPIErrorCode>> {
  const { query, body, ...request } = options;
  const response = await performFetch(fetchImpl, `${baseURL}${path}${query ?? ""}`, {
    ...request,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return readJSONAnswer(response, guard, mapKey);
}

/** Reads an answer and gives its payload in the app's own form. */
function readAs<T, Result extends object>(
  guard: (value: unknown) => value is T,
  map: (payload: T) => Result,
): (response: Response) => Promise<({ ok: true } & Result) | SyncAPIFailure> {
  return async (response) => {
    const answer = await readJSONAnswer<T>(response, guard);
    return answer.ok ? { ok: true, ...map(answer.payload) } : answer;
  };
}

async function readJSONAnswer<T, Code extends SyncStateErrorCode = SyncAPIErrorCode>(
  response: Response,
  guard: (value: unknown) => value is T,
  mapKey: (key: unknown, status: number) => Code | SyncAPIErrorCode = mapServerErrorKey,
): Promise<{ ok: true; payload: T } | RequestFailure<Code | SyncAPIErrorCode>> {
  if (!response.ok) {
    return readFailure(response, mapKey);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, errorCode: "invalid_response" };
  }

  if (!guard(payload)) {
    return { ok: false, errorCode: "invalid_response" };
  }

  return { ok: true, payload };
}

async function performFetch(
  fetchImpl: FetchLike,
  url: string,
  options: {
    method: "GET" | "POST" | "PUT" | "DELETE";
    /** Goes out as it is: a proof covers exactly these bytes. */
    body?: string;
    sessionToken?: string;
    proof?: string;
    timeoutMs?: number;
    maxResponseBytes?: number;
  },
): Promise<Response> {
  if (isManagedPinSetExpired(url)) {
    return appUpdateRequiredResponse();
  }
  const headers = new Headers();
  headers.set("Accept", "application/json");
  if (options.sessionToken) {
    headers.set("Authorization", `Bearer ${options.sessionToken}`);
  }
  if (options.proof) {
    headers.set("Ovumcy-Proof", options.proof);
  }
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<Response>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(networkFailedResponse());
    }, options.timeoutMs ?? SYNC_REQUEST_TIMEOUT_MS);
  });

  const requestInit: RequestInit = {
    method: options.method,
    headers,
    // A 307/308 to another host would re-send the bearer token and the JSON
    // body there. The default fetchImpl enforces this natively; the origin
    // check below fails closed for any fetch that ignores it.
    redirect: "error",
    // Bearer-only API; expo/fetch would otherwise attach the native cookie jar.
    credentials: "omit",
    signal: controller.signal,
  };
  if (options.body !== undefined) {
    requestInit.body = options.body;
  }

  try {
    // The race settles on the deadline even if a fetch ignores the signal.
    return await Promise.race([
      fetchAndBuffer(
        fetchImpl,
        url,
        requestInit,
        () => controller.abort(),
        options.maxResponseBytes ?? MAX_RESPONSE_BYTES,
      ),
      timedOut,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// The body is read inside the deadline too: a server that sends headers and
// then stalls must not hold the caller past the timeout.
async function fetchAndBuffer(
  fetchImpl: FetchLike,
  url: string,
  requestInit: RequestInit,
  abort: () => void,
  maxResponseBytes: number,
): Promise<Response> {
  try {
    const response = await fetchImpl(url, requestInit);
    if (responseLeftRequestOrigin(url, response)) {
      abort();
      return networkFailedResponse();
    }
    // An oversize body is refused as an unusable response, like a foreign
    // origin.
    const body = await readBoundedResponseText(response, maxResponseBytes, abort);
    if (body === null) {
      return networkFailedResponse();
    }
    // Copied pair by pair: the platform Response may not accept another
    // implementation's Headers object as its init.
    const headers = new Headers();
    response.headers.forEach((value, name) => headers.append(name, value));
    return new Response(body === "" ? null : body, {
      status: response.status,
      headers,
    });
  } catch {
    return networkFailedResponse();
  }
}

function networkFailedResponse(): Response {
  return new Response(JSON.stringify({ error: "network_failed" }), {
    status: 599,
    headers: { "Content-Type": "application/json" },
  });
}

async function readErrorCode<Code extends string>(
  response: Response,
  mapKey: (key: unknown, status: number) => Code,
): Promise<Code | "network_failed"> {
  if (response.status === 599) {
    return "network_failed";
  }

  let key: unknown;
  try {
    key = ((await response.json()) as ErrorPayload)?.error;
  } catch {
    key = undefined;
  }
  return mapKey(key, response.status);
}

const MAX_RETRY_AFTER_SECONDS = 3600;

function readFailure(response: Response): Promise<SyncAPIFailure>;
function readFailure<Code extends string>(
  response: Response,
  mapKey: (key: unknown, status: number) => Code,
): Promise<RequestFailure<Code | SyncAPIErrorCode>>;
async function readFailure(
  response: Response,
  mapKey: (key: unknown, status: number) => string = mapServerErrorKey,
): Promise<RequestFailure<string>> {
  if (isAppUpdateRequiredResponse(response)) {
    return { ok: false, errorCode: "app_update_required" };
  }
  const errorCode = await readErrorCode(response, mapKey);
  const failure: RequestFailure<string> = { ok: false, errorCode };
  if (errorCode === "rate_limited" || errorCode === "server_busy") {
    const retryAfterSeconds = parseRetryAfterSeconds(response.headers.get("Retry-After"));
    if (retryAfterSeconds !== null) {
      failure.retryAfterSeconds = retryAfterSeconds;
    }
  }
  return failure;
}

// Only the delta-seconds form; an HTTP-date or an out-of-range value is
// ignored rather than read against the device clock.
export function parseRetryAfterSeconds(value: string | null): number | null {
  const trimmed = value?.trim() ?? "";
  if (!/^\d{1,5}$/.test(trimmed)) {
    return null;
  }
  const seconds = Number(trimmed);
  return seconds >= 1 && seconds <= MAX_RETRY_AFTER_SECONDS ? seconds : null;
}

// Every key the community server sends has a deliberate answer here; a key
// added later reads as `generic` until it is listed.
export function mapServerErrorKey(key: unknown, status: number): SyncAPIErrorCode {
  switch (key) {
    case "invalid_registration_input":
    case "registration_failed":
    case "registration_disabled":
    case "invalid_credentials":
    case "invalid_current_password":
    case "new_password_must_differ":
    case "weak_new_password":
    case "invalid_recovery_credentials":
    case "invalid_reset_token":
    case "rate_limited":
    case "unauthorized":
    case "invalid_device":
    case "too_many_devices":
    case "session_device_bound":
    case "device_not_found":
    case "invalid_blob":
    case "invalid_recovery_package":
    case "managed_recovery_key_overwrite":
    case "recovery_key_conflict":
    case "recovery_code_changed":
    case "stale_generation":
    case "invalid_json":
    case "blob_not_found":
    case "recovery_package_not_found":
    case "origin_not_allowed":
    case "sync_disabled":
    case "no_pending_password_reset":
    case "totp_not_configured":
    case "totp_not_enabled":
    case "totp_enrollment_not_started":
    case "totp_enrollment_discarded":
    case "totp_already_enabled":
    case "totp_invalid_code":
    case "totp_replayed":
    case "totp_challenge_invalid":
    case "totp_secret_failed":
    case "password_reset_required":
    case "proof_expired":
    case "proof_used":
    case "server_name_not_allowed":
      return key;
    case "not_ready":
      return "server_busy";
    // A server-side switch, not load: retrying later cannot succeed.
    case "managed_bridge_disabled":
      return "generic";
    // Requests this client never sends malformed (invalid_ciphertext,
    // unsupported_media_type, not_found), managed-bridge
    // and host checks it never reaches (host_not_allowed, managed_*)
    // and internal_error stay generic on purpose.
    default:
      return status === 503 ? "server_busy" : "generic";
  }
}

function readAuthorization(authorization: SyncStateAuthorization | undefined) {
  return authorization && "permission" in authorization
    ? { stepUp: null, permission: authorization.permission }
    : { stepUp: authorization, permission: undefined };
}

// Apart from the keys above, so that a protocol 1 request reads every answer as
// it did before protocol 2.
export function mapStateErrorKey(key: unknown, status: number): SyncStateErrorCode {
  switch (key) {
    case "delivery_not_found":
    case "registry_conflict":
    case "blob_registry_mismatch":
    case "recovery_package_conflict":
    case "start_over_required":
    case "named_entry_missing":
    case "registry_last_places":
    case "registry_full":
    case "managed_account_step_up":
    case "state_permission_required":
    case "registry_entry_unsupported":
    case "invalid_state_write":
    case "invalid_registry_entry":
    case "invalid_delivery":
    case "invalid_ciphertext":
    case "registry_entry_too_large":
    case "payload_too_large":
      return key;
    default:
      return mapServerErrorKey(key, status);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRawSyncRegistryHead(value: unknown): value is RawSyncRegistryHead {
  return (
    isObject(value) &&
    Number.isSafeInteger(value.seq) &&
    (value.seq as number) >= 0 &&
    typeof value.entry_hash === "string"
  );
}

function isRawSyncRegistryPage(value: unknown): value is RawSyncRegistryPage {
  return (
    isObject(value) &&
    (value.newest === null || isRawSyncRegistryHead(value.newest)) &&
    Array.isArray(value.entries)
  );
}

/** Whoever opens the package checks it. */
function isRawRecoveryPackage(value: unknown): value is { package: unknown } {
  return isObject(value) && isObject(value.package);
}

function isRawSyncStateWritten(value: unknown): value is RawSyncStateWritten {
  return (
    isObject(value) &&
    isRawSyncRegistryHead(value.newest) &&
    typeof value.generation === "number"
  );
}

function mapRegistryHead({ seq, entry_hash }: RawSyncRegistryHead): SyncRegistryHead {
  return { seq, entryHash: entry_hash };
}

function mapStateWritten(
  result: { ok: true; payload: RawSyncStateWritten } | SyncStateFailure,
): { ok: true; newest: SyncRegistryHead; generation: number } | SyncStateFailure {
  return result.ok
    ? {
        ok: true,
        newest: mapRegistryHead(result.payload.newest),
        generation: result.payload.generation,
      }
    : result;
}

function isRawSyncTOTPChallenge(value: unknown): value is RawSyncTOTPChallenge {
  return (
    isObject(value) &&
    typeof value.challenge_id === "string" &&
    typeof value.challenge_expires_at === "string"
  );
}

function isRawSyncAuthResult(value: unknown): value is RawSyncAuthResult {
  return (
    isObject(value) &&
    typeof value.account_id === "string" &&
    typeof value.session_token === "string" &&
    // SF-0005: an empty token is legitimate only beside a TOTP challenge.
    (value.totp_challenge !== undefined ||
      value.session_token.trim().length > 0) &&
    typeof value.session_expires_at === "string" &&
    (typeof value.recovery_code === "string" ||
      typeof value.recovery_code === "undefined") &&
    (typeof value.totp_challenge === "undefined" ||
      isRawSyncTOTPChallenge(value.totp_challenge))
  );
}

function isRawSyncTOTPEnrollmentStart(
  value: unknown,
): value is RawSyncTOTPEnrollmentStart {
  return (
    isObject(value) &&
    typeof value.secret_base32 === "string" &&
    typeof value.provisioning_uri === "string"
  );
}

function isRawSyncStatusPayload(value: unknown): value is RawSyncStatusPayload {
  return isObject(value) && typeof value.status === "string";
}

function isRawSyncTOTPEnabledPayload(
  value: unknown,
): value is RawSyncTOTPEnabledPayload {
  return (
    isObject(value) &&
    typeof value.status === "string" &&
    (typeof value.recovery_code === "string" ||
      typeof value.recovery_code === "undefined")
  );
}

function isRawSyncForgotPasswordResult(
  value: unknown,
): value is RawSyncForgotPasswordResult {
  return (
    isObject(value) &&
    typeof value.reset_token === "string" &&
    typeof value.reset_token_expires_at === "string"
  );
}

function isRawSyncRecoveryCodePayload(
  value: unknown,
): value is RawSyncRecoveryCodePayload {
  return isObject(value) && typeof value.recovery_code === "string";
}

function isRawFilledRecoveryCodePayload(value: unknown): value is RawSyncRecoveryCodePayload {
  return isRawSyncRecoveryCodePayload(value) && value.recovery_code.length > 0;
}

function isRawSyncChangePasswordResult(
  value: unknown,
): value is RawSyncChangePasswordResult {
  return (
    isObject(value) &&
    typeof value.status === "string" &&
    (typeof value.recovery_code === "string" ||
      typeof value.recovery_code === "undefined")
  );
}

type RawSyncAccountSession = {
  login?: unknown;
  // Optional so an older server that does not send it still validates; a
  // missing value maps to `false`.
  totp_enabled?: boolean;
  pending_password_reset_effective_at?: unknown;
};

function isRawSyncAccountSession(
  value: unknown,
): value is RawSyncAccountSession {
  return (
    isObject(value) &&
    (value.totp_enabled === undefined ||
      typeof value.totp_enabled === "boolean")
  );
}

function isRawSyncCapabilities(value: unknown): value is RawSyncCapabilityDocument {
  return (
    isObject(value) &&
    (value.mode === "managed" || value.mode === "self_hosted") &&
    typeof value.sync_enabled === "boolean" &&
    typeof value.recovery_supported === "boolean" &&
    typeof value.push_supported === "boolean" &&
    typeof value.portal_supported === "boolean" &&
    typeof value.advanced_cloud_insights === "boolean" &&
    typeof value.max_devices === "number" &&
    typeof value.max_blob_bytes === "number" &&
    (value.atomic_rekey === undefined || typeof value.atomic_rekey === "boolean") &&
    (value.blob_create_if_absent === undefined ||
      typeof value.blob_create_if_absent === "boolean")
  );
}

function isRawSyncDeviceRecord(value: unknown): value is RawSyncDeviceRecord {
  return (
    isObject(value) &&
    typeof value.device_id === "string" &&
    typeof value.device_label === "string" &&
    typeof value.created_at === "string" &&
    typeof value.last_seen_at === "string"
  );
}

function isRawSyncDeviceListPayload(
  value: unknown,
): value is RawSyncDeviceListPayload {
  return (
    isObject(value) &&
    Array.isArray(value.devices) &&
    value.devices.every(isRawSyncDeviceRecord)
  );
}

function isRawSyncBlobRecord(value: unknown): value is RawSyncBlobRecord {
  return (
    isObject(value) &&
    typeof value.schema_version === "number" &&
    typeof value.generation === "number" &&
    typeof value.checksum_sha256 === "string" &&
    typeof value.ciphertext_base64 === "string" &&
    typeof value.ciphertext_size === "number" &&
    typeof value.updated_at === "string"
  );
}

function isRawRekeyResult(value: unknown): value is RawRekeyResult {
  return (
    isObject(value) &&
    isRawRecoveryKeyPackage(value.recovery_key) &&
    isRawSyncBlobRecord(value.blob)
  );
}

function isRawRecoveryKeyPackage(value: unknown): value is RawRecoveryKeyPackage {
  return (
    isObject(value) &&
    value.algorithm === "xchacha20poly1305" &&
    value.kdf === "bip39_seed_hkdf_sha256" &&
    value.mnemonic_word_count === 12 &&
    typeof value.wrap_nonce_hex === "string" &&
    typeof value.wrapped_master_key_hex === "string" &&
    typeof value.phrase_fingerprint_hex === "string" &&
    typeof value.updated_at === "string"
  );
}

function mapSyncAuthResult(raw: RawSyncAuthResult): SyncAuthResult {
  const result: SyncAuthResult = {
    accountID: raw.account_id,
    sessionToken: raw.session_token,
    sessionExpiresAt: raw.session_expires_at,
  };
  if (typeof raw.recovery_code === "string" && raw.recovery_code.length > 0) {
    result.recoveryCode = raw.recovery_code;
  }
  if (raw.totp_challenge !== undefined) {
    result.totpChallenge = {
      challengeID: raw.totp_challenge.challenge_id,
      challengeExpiresAt: raw.totp_challenge.challenge_expires_at,
    };
  }
  return result;
}

function mapSyncCapabilities(
  raw: RawSyncCapabilityDocument,
): SyncCapabilityDocument {
  return {
    mode: raw.mode,
    syncEnabled: raw.sync_enabled,
    recoverySupported: raw.recovery_supported,
    pushSupported: raw.push_supported,
    portalSupported: raw.portal_supported,
    advancedCloudInsights: raw.advanced_cloud_insights,
    maxDevices: raw.max_devices,
    maxBlobBytes: raw.max_blob_bytes,
    ...(raw.atomic_rekey === true ? { atomicRekey: true } : {}),
    ...(raw.blob_create_if_absent === true ? { blobCreateIfAbsent: true } : {}),
    // An unusable list counts as none, so it never fails a run of protocol v1.
    ...(Array.isArray(raw.protocol_versions) && raw.protocol_versions.every(Number.isSafeInteger)
      ? { protocolVersions: raw.protocol_versions as number[] }
      : {}),
  };
}

function mapSyncDeviceRecord(raw: RawSyncDeviceRecord): SyncDeviceRecord {
  return {
    deviceID: raw.device_id,
    deviceLabel: raw.device_label,
    createdAt: raw.created_at,
    lastSeenAt: raw.last_seen_at,
  };
}

function mapSyncBlobRecord(raw: RawSyncBlobRecord): SyncBlobRecord {
  return {
    schemaVersion: raw.schema_version,
    generation: raw.generation,
    checksumSHA256: raw.checksum_sha256,
    ciphertextBase64: raw.ciphertext_base64,
    ciphertextSize: raw.ciphertext_size,
    updatedAt: raw.updated_at,
  };
}

/** Field by field: nothing else that the object holds goes out. */
function buildRecoveryKeyPackage(input: WrappedSyncKeyMetadata) {
  return {
    algorithm: input.algorithm,
    kdf: input.kdf,
    mnemonic_word_count: input.mnemonicWordCount,
    wrap_nonce_hex: input.wrapNonceHex,
    wrapped_master_key_hex: input.wrappedMasterKeyHex,
    phrase_fingerprint_hex: input.phraseFingerprintHex,
  };
}

function mapRecoveryKeyPackage(
  raw: RawRecoveryKeyPackage,
): WrappedSyncKeyMetadata {
  return {
    algorithm: raw.algorithm,
    kdf: raw.kdf,
    mnemonicWordCount: 12,
    wrapNonceHex: raw.wrap_nonce_hex,
    wrappedMasterKeyHex: raw.wrapped_master_key_hex,
    phraseFingerprintHex: raw.phrase_fingerprint_hex,
  };
}
