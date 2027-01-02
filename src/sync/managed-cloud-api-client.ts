import type {
  SyncAuthResult,
  SyncTOTPChallengeHandoff,
  SyncTOTPEnrollmentStart,
  WrappedSyncKeyMetadata,
} from "./sync-contract";
import {
  redirectRefusingFetch,
  responseLeftRequestOrigin,
  type RedirectRefusingFetch,
} from "./redirect-refusing-fetch";
import {
  MAX_RESPONSE_BYTES,
  readBoundedResponseText,
} from "./bounded-response-body";
import {
  appUpdateRequiredResponse,
  isAppUpdateRequiredResponse,
  isManagedPinSetExpired,
} from "./managed-pin-expiry";
import {
  readPasswordResetPending,
  readSessionPendingDeletion,
  readSessionPendingReset,
  type PendingAccountDeletion,
  type PendingPasswordReset,
} from "./pending-password-reset";
import { normalizeSyncEndpoint } from "./sync-endpoint-policy";
import {
  runsOnce,
  sendWithNewRecord,
  sendWithPasswordProof,
  type ProofRequest,
} from "./password-proof";
import { readProvenAnswer, type NotSent, type SyncProofErrorCode } from "./sync-proof-error";
import type { AcceptedPassword } from "../security/opaque-password-rules";
import type { ProofPurposes } from "../security/opaque-sign-in";

export type ManagedCloudAPIErrorCode =
  | SyncProofErrorCode
  // This build's TLS pin set is past its expiry; the app refuses the pinned
  // official hosts until it is updated.
  | "app_update_required"
  | "invalid_registration_input"
  | "registration_failed"
  | "account_not_guest"
  | "invalid_credentials"
  | "invalid_current_password"
  | "new_password_must_differ"
  | "weak_new_password"
  | "invalid_recovery_credentials"
  | "invalid_reset_token"
  | "rate_limited"
  | "invalid_partner_invite"
  | "invalid_partner_projection"
  | "partner_access_not_found"
  | "partner_projection_not_found"
  | "partner_access_unavailable"
  | "partner_invite_expired"
  | "partner_invite_not_found"
  | "partner_invite_limit_reached"
  | "partner_grant_limit_reached"
  | "partner_grant_rekeyed"
  | "payload_too_large"
  | "entitlements_not_configured"
  | "unauthorized"
  | "sync_not_allowed"
  | "sync_bridge_unavailable"
  | "sync_purge_unavailable"
  | "sync_account_not_found"
  // 409 at the state permission: the sync entitlement has ended.
  | "sync_account_lapsed"
  | "invalid_recovery_package"
  // 409 at recovery-key rotation: the stored package no longer carries the
  // expected fingerprint (another device rotated). Nothing was replaced.
  | "recovery_key_conflict"
  // 400 `invalid_json` at recovery-key rotation: a server that predates the
  // `expect_absent` field rejects it as unknown. Nothing was replaced and a
  // retry fails the same way until the service is updated.
  | "server_update_required"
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
  // 503 at recovery-key rotation: no sync bridge, nothing was replaced.
  | "sync_not_configured"
  // Store purchase handoff refusals (POST /account/billing/play/purchases).
  // 409: the purchase token is bound to another account, or Play still holds
  // the purchase as pending; 422: Play did not confirm the purchase; 503: the
  // managed cloud cannot reach Google Play.
  | "purchase_bound_to_other_account"
  | "purchase_pending"
  | "purchase_not_verified"
  | "billing_provider_unavailable"
  // 400 / 404 from the billing and entitlement routes: a malformed request, or
  // no managed account behind the session.
  | "invalid_request"
  | "account_not_found"
  | "network_failed"
  | "invalid_response"
  | "generic";

// Any refused call. `retryAfterSeconds` is a parseable 429 `Retry-After`.
export type ManagedCloudAPIFailure = {
  ok: false;
  errorCode: ManagedCloudAPIErrorCode;
  retryAfterSeconds?: number;
} & NotSent;

/** The state writes for which the managed service gives a permission. */
export type StatePermissionOperation = "phrase_change" | "start_over";

// A login/register refusal.
export type ManagedCloudAuthFailure = ManagedCloudAPIFailure;

// The managed API's cap on one partner projection ciphertext (2 MiB).
export const MANAGED_PARTNER_PROJECTION_MAX_CIPHERTEXT_BYTES = 2 * 1024 * 1024;
// The server reads at most 2 MiB of the whole JSON body, where the base64 text
// is ~4/3 of the ciphertext: the body, not the ciphertext, is the binding cap.
export const MANAGED_PARTNER_PROJECTION_MAX_BODY_BYTES = 2 * 1024 * 1024;

// A managed request that has not finished — headers and body — within this
// window is aborted and reported as `network_failed`.
export const MANAGED_CLOUD_REQUEST_TIMEOUT_MS = 30_000;

/**
 * True only when a failed managed call says "the server could not be asked"
 * rather than "the server answered no". `network_failed` is the synthetic
 * no-response outcome (thrown fetch, timeout, refused redirect: status 599);
 * a 502/503/504 without a recognized error body, including the server's
 * temporary-unavailability answer, is also mapped to `network_failed`. On the
 * offline-grace reads (billing snapshot, entitlement-token mint) a 500 is an
 * answer too. Every other code is an answer (4xx refusals, `unauthorized`, an
 * unparseable 4xx body), so offline-grace readers must treat it as a refusal
 * and fail closed.
 */
export function isManagedCloudTransportFailure(
  errorCode: ManagedCloudAPIErrorCode,
): boolean {
  return errorCode === "network_failed";
}

export type ManagedCloudEntitlement = {
  syncAllowed: boolean;
  source: string;
  updatedAt: string;
  effectiveAt: string;
  explanation: string;
};

export type ManagedCloudSessionView = {
  accountID: string;
  // Account ID in the server's grouped display form (xxxx-xxxx-xxxx-xxxx).
  login: string;
  sessionExpiresAt: string;
  entitlement: ManagedCloudEntitlement;
  twoFactorEnabled: boolean;
  // Present only while a delayed recovery-code reset waits on the account.
  pendingPasswordReset?: PendingPasswordReset;
  // Present only while a deletion asked for with the recovery code waits.
  pendingAccountDeletion?: PendingAccountDeletion;
};

export type ManagedCloudPremiumFeatures = {
  advancedInsights: boolean;
  advancedFertility: boolean;
  doctorPDF: boolean;
  extendedReports: boolean;
  partnerAccess: boolean;
  reminders: boolean;
};

export type ManagedCloudActiveSubscription = {
  planCode: string;
  planName: string;
  billingInterval: string;
  source: string;
  status: string;
  currency: string;
  amountMinor: number;
  displayAmount: string;
  currentPeriodStartsAt: string;
  currentPeriodEndsAt: string;
  cancelAtPeriodEnd: boolean;
};

export type ManagedCloudBillingOfferCopy = {
  title: string;
  body: string;
  cta: string;
};

// Action keeps `type`/`screen` as plain strings on purpose: the client stays
// structurally tolerant (a future action type must not break parsing), and
// `offers-service` narrows to the action kinds this app version understands.
export type ManagedCloudBillingOfferAction = {
  type: string;
  productId: string | null;
  basePlanId: string | null;
  offerId: string | null;
  screen: string | null;
};

export type ManagedCloudBillingOffer = {
  id: string;
  // kind is a plain string for the same forward tolerance as action.type;
  // known values today: "subscription_promo" | "announcement".
  kind: string;
  audience: string[];
  startsAt: string | null;
  endsAt: string | null;
  // copy maps a locale tag ("en", "ru", ...) to the offer strings; entries
  // with missing/invalid title/body/cta are dropped at parse time.
  copy: Record<string, ManagedCloudBillingOfferCopy>;
  action: ManagedCloudBillingOfferAction;
};

export type ManagedCloudBillingSnapshot = {
  hasActivePlan: boolean;
  premiumFeatures: ManagedCloudPremiumFeatures;
  // activeSubscription carries the current plan/trial details for display
  // (status, period end, price). Null when no subscription row exists.
  activeSubscription: ManagedCloudActiveSubscription | null;
  // offers carries billing-surface promos/announcements. Parsing is fully
  // tolerant (mirrors the null-tolerant partner-overview pattern): a missing
  // or malformed offers field yields [], malformed entries are dropped.
  offers: ManagedCloudBillingOffer[];
  // The managed cloud's opaque per-account reference, passed to the store as
  // the purchase's account. Accepted only as a UUID, otherwise null; never
  // derived on the device and never written to the offline-grace cache.
  storeAccountRef: string | null;
};

export type ManagedCloudEntitlementToken = {
  // token is the compact JWT (MLDSA65-Ed25519) the app verifies with
  // verifyEntitlementToken before trusting any entitlement claim.
  token: string;
  // expiresAt is the server-reported expiry (RFC3339). The authoritative expiry
  // is the signed `exp` claim inside the token; this mirror is informational.
  expiresAt: string;
};

export type ManagedCloudPartnerAccessLevel = "summary" | "full";

export type ManagedCloudPartnerInvite = {
  id: string;
  ownerAccountID: string;
  accessLevel: ManagedCloudPartnerAccessLevel;
  status: string;
  expiresAt: string;
  acceptedAt: string | null;
  acceptedAccountID: string | null;
  revokedAt: string | null;
  revokedReason: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type ManagedCloudPartnerAccessGrant = {
  id: string;
  ownerAccountID: string;
  partnerAccountID: string;
  accessLevel: ManagedCloudPartnerAccessLevel;
  sourceInviteID: string | null;
  acceptedAt: string;
  lastSeenAt: string | null;
  revokedAt: string | null;
  revokedReason: string;
  createdAt: string;
  updatedAt: string;
};

export type ManagedCloudPartnerAccessOverview = {
  owned: {
    invites: ManagedCloudPartnerInvite[];
    grants: ManagedCloudPartnerAccessGrant[];
  };
  sharedWithMe: ManagedCloudPartnerAccessGrant[];
};

export type ManagedCloudPartnerInviteIssueResult = {
  invite: ManagedCloudPartnerInvite;
  inviteURL: string;
};

export type ManagedCloudPartnerProjection = {
  grantID: string;
  accessLevel: ManagedCloudPartnerAccessLevel;
  schemaVersion: number;
  checksumSHA256: string;
  ciphertextBase64: string;
  ciphertextSize: number;
  createdAt: string;
  updatedAt: string;
};

export type ManagedCloudAuthResult =
  | ManagedCloudSignedIn
  // totpChallenge is set ONLY on login responses when the account has TOTP
  // enabled on the server. sessionToken is then empty and nobody has read an
  // entitlement: the caller must complete the challenge through
  // `completeTOTPChallenge` before any session can be used. Register
  // responses never set this field.
  | (ManagedCloudAuthFields & {
      totpChallenge: SyncTOTPChallengeHandoff;
      entitlement?: undefined;
    });

export type ManagedCloudSignedIn = ManagedCloudAuthFields & {
  entitlement: ManagedCloudEntitlement;
  totpChallenge?: undefined;
};

type ManagedCloudAuthFields = {
  accountID: string;
  login: string;
  sessionToken: string;
  sessionExpiresAt: string;
  // recoveryCode is the plaintext account-level recovery code surfaced only on
  // register responses. Login and managed-bridge sessions leave it unset.
  recoveryCode?: string;
  // refreshToken renews the session without the password. Present only when
  // the server supports refresh tokens and this client declared support; an
  // older managed deployment simply omits it and the session keeps the long
  // legacy lifetime. Single-use — each renewal returns its successor.
  refreshToken?: string;
  refreshTokenExpiresAt?: string;
};

// ManagedCloudGuestPartnerAcceptResult is the response shape of the
// unauthenticated guest-partner-accept endpoint. It deliberately does NOT
// mirror ManagedCloudAuthResult: a guest account has no login/password, so
// the server returns no `login`, no `sync_entitlement` (guest accounts carry
// none — see PartnerService.AcceptInviteAsGuest in the managed cloud), and no
// TOTP challenge (a brand-new guest account can never have TOTP enabled).
export type ManagedCloudGuestPartnerAcceptResult = {
  accountID: string;
  sessionToken: string;
  sessionExpiresAt: string;
  // Set only when the server issued a refresh token for this guest — the
  // short access session and the token that renews it always arrive together
  // or not at all. Absent means the session is the long-lived kind with no
  // renewal path, which is what a managed server with refresh disabled hands
  // back.
  refreshToken?: string;
  refreshTokenExpiresAt?: string;
  grant: ManagedCloudPartnerAccessGrant;
  invite: ManagedCloudPartnerInvite;
};

export type ManagedCloudForgotPasswordResult = {
  resetToken: string;
  resetTokenExpiresAt: string;
  // The account has TOTP on: the reset is immediate only with a current code.
  totpRequiredForImmediateReset?: true;
};

export type ManagedCloudPasswordResetResult = {
  recoveryCode: string;
  // Set when the reset did not take effect yet.
  pending?: PendingPasswordReset;
};

export type ManagedCloudRegenerateRecoveryCodeResult = {
  recoveryCode: string;
};

// ManagedCloudAccountUpgradeResult is the response shape of
// POST /account/upgrade (guest partner -> normal account). Bearer auth is
// the guest's EXISTING managed session — success never issues or revokes a
// session token, so unlike register/login there is no sessionToken field
// here. recoveryCode is plaintext and returned exactly once, never
// re-fetchable (mirrors the register-flow recovery code contract).
export type ManagedCloudAccountUpgradeResult = {
  accountID: string;
  login: string;
  recoveryCode: string;
};

export type ManagedCloudAPIClient = {
  // recoveryPhraseFingerprintHex is the fingerprint of the account's current
  // recovery phrase as managed last saw it (null: none known). A device holding
  // another phrase must not upload its recovery-key package (MNG-70).
  createSyncSession(
    sessionToken: string,
  ): Promise<
    | { ok: true; auth: SyncAuthResult; recoveryPhraseFingerprintHex: string | null }
    | ManagedCloudAPIFailure
  >;
  getBillingSnapshot(
    sessionToken: string,
  ): Promise<
    | { ok: true; billing: ManagedCloudBillingSnapshot }
    | ManagedCloudAPIFailure
  >;
  // registerPlayPurchase hands one Google Play subscription purchase token to
  // the managed cloud, which verifies and acknowledges it and answers with the
  // billing snapshot. The token goes into the request body only.
  registerPlayPurchase(
    sessionToken: string,
    purchaseToken: string,
  ): Promise<
    | { ok: true; billing: ManagedCloudBillingSnapshot }
    | ManagedCloudAPIFailure
  >;
  // getEntitlementToken fetches a signed entitlement token (JWT, MLDSA65-Ed25519) for the
  // purely-local premium gates. The managed server returns 503 when no signing
  // key is configured (pre-rollout) and may be entirely absent on older
  // servers; both surface as `ok: false` with an error code so the caller can
  // fall back to the billing-snapshot boolean without any behaviour change.
  getEntitlementToken(
    sessionToken: string,
  ): Promise<
    | { ok: true; result: ManagedCloudEntitlementToken }
    | ManagedCloudAPIFailure
  >;
  getPartnerAccess(
    sessionToken: string,
  ): Promise<
    | { ok: true; overview: ManagedCloudPartnerAccessOverview }
    | ManagedCloudAPIFailure
  >;
  getPartnerProjection(
    sessionToken: string,
    grantID: string,
  ): Promise<
    | { ok: true; projection: ManagedCloudPartnerProjection }
    | ManagedCloudAPIFailure
  >;
  getSession(
    sessionToken: string,
  ): Promise<
    | { ok: true; session: ManagedCloudSessionView }
    | ManagedCloudAPIFailure
  >;
  login(
    input: { login: string; password: string },
  ): Promise<{ ok: true; auth: ManagedCloudAuthResult } | ManagedCloudAuthFailure>;
  // DELETE /auth/session revokes the refresh family under either credential:
  // a live bearer or the refresh token in the body. Send every one held.
  logout(credentials: {
    sessionToken: string | null;
    refreshToken: string | null;
  }): Promise<{ ok: true } | ManagedCloudAPIFailure>;
  // deleteAccount permanently erases the managed account and all its data
  // (DELETE /account). It does NOT cancel the external app-store subscription
  // — the caller is responsible for surfacing that limitation to the owner
  // before calling this. A password account must pass `stepUp` (with `code`
  // once TOTP is on); a guest-partner account passes none and sends no body.
  deleteAccount(
    sessionToken: string,
    stepUp?: { currentPassword: string; code?: string },
    options?: { signal?: AbortSignal | undefined },
  ): Promise<{ ok: true } | ManagedCloudAPIFailure>;
  issuePartnerInvite(
    sessionToken: string,
    input: {
      accessLevel: ManagedCloudPartnerAccessLevel;
    },
  ): Promise<
    | { ok: true; result: ManagedCloudPartnerInviteIssueResult }
    | ManagedCloudAPIFailure
  >;
  register(
    input: { password: AcceptedPassword },
  ): Promise<{ ok: true; auth: ManagedCloudAuthResult } | ManagedCloudAuthFailure>;
  changePassword(
    sessionToken: string,
    input: { currentPassword: string; newPassword: AcceptedPassword },
  ): Promise<{ ok: true } | ManagedCloudAPIFailure>;
  forgotPassword(
    input: { login: string; recoveryCode: string },
  ): Promise<
    | { ok: true; result: ManagedCloudForgotPasswordResult }
    | ManagedCloudAPIFailure
  >;
  resetPassword(
    input: { resetToken: string; newPassword: AcceptedPassword; code?: string },
  ): Promise<
    | { ok: true; result: ManagedCloudPasswordResetResult }
    | ManagedCloudAPIFailure
  >;
  // DELETE /account/pending-reset: success revokes every session of the
  // account, the caller's included, and voids the recovery code. The new code
  // is not returned.
  cancelPendingPasswordReset(
    sessionToken: string,
    input: { currentPassword: string },
  ): Promise<{ ok: true } | ManagedCloudAPIFailure>;
  regenerateRecoveryCode(
    sessionToken: string,
    input: { currentPassword: string; code?: string },
  ): Promise<
    | { ok: true; result: ManagedCloudRegenerateRecoveryCodeResult }
    | ManagedCloudAPIFailure
  >;
  // PUT /account/recovery-key: the package wraps the SAME master key under a
  // new phrase. `sync_bridge_unavailable` (502), `network_failed` and
  // `invalid_response` mean the replacement may already be applied. With
  // `expectedPhraseFingerprintHex` the server replaces only the package that
  // carries it (`recovery_key_conflict` otherwise); with `expectAbsent` it
  // stores the package only while none is stored. The same package re-sent is
  // accepted whatever the expectation.
  replaceRecoveryKey(
    sessionToken: string,
    input: {
      currentPassword: string;
      code?: string;
      recoveryKeyPackage: WrappedSyncKeyMetadata;
    } & (
      | { expectedPhraseFingerprintHex?: string; expectAbsent?: never }
      | { expectedPhraseFingerprintHex?: never; expectAbsent: true }
    ),
  ): Promise<{ ok: true } | ManagedCloudAPIFailure>;
  // Protocol 2 (POST /account/state-permission): one use, some minutes, and only for a
  // state write that brings in the phrase with this key id. Nothing is changed by it,
  // and a new one replaces the last. Any refusal after the credentials were found right
  // has spent the one-time code.
  issueStatePermission(
    sessionToken: string,
    input: {
      currentPassword: string;
      code?: string;
      operation: StatePermissionOperation;
      /** `buildRecoveryKeyId` of the phrase that is in force afterwards. */
      recoveryKeyID: string;
    },
  ): Promise<{ ok: true; permission: string } | ManagedCloudAPIFailure>;
  startTOTPEnrollment(
    sessionToken: string,
    input: { currentPassword: string },
  ): Promise<
    | { ok: true; enrollment: SyncTOTPEnrollmentStart }
    | ManagedCloudAPIFailure
  >;
  // The server rotates the account recovery code when it enables two-factor;
  // `recoveryCode` is null only when it issued none.
  verifyTOTPEnrollment(
    sessionToken: string,
    input: { code: string },
  ): Promise<
    | { ok: true; recoveryCode: string | null }
    | ManagedCloudAPIFailure
  >;
  disableTOTP(
    sessionToken: string,
    input: { currentPassword: string; code: string },
  ): Promise<{ ok: true } | ManagedCloudAPIFailure>;
  completeTOTPChallenge(
    input: { challengeID: string; code: string },
  ): Promise<
    | { ok: true; auth: ManagedCloudSignedIn }
    | ManagedCloudAPIFailure
  >;
  // refreshSession exchanges a refresh token for a fresh access session and a
  // rotated successor token. It carries no bearer header on purpose: the
  // access session it replaces has usually expired already. `unauthorized`
  // means the refresh chain is dead — the owner must sign in again — and the
  // server has already revoked the whole family, so retrying is pointless.
  // `retryKey` makes a resend of the same token after a lost response a retry
  // rather than a replay.
  refreshSession(
    refreshToken: string,
    retryKey?: string,
  ): Promise<
    | { ok: true; auth: ManagedCloudAuthResult }
    | ManagedCloudAPIFailure
  >;
  acceptPartnerInvite(
    sessionToken: string,
    inviteToken: string,
  ): Promise<
    | {
        ok: true;
        invite: ManagedCloudPartnerInvite;
        grant: ManagedCloudPartnerAccessGrant;
      }
    | ManagedCloudAPIFailure
  >;
  // acceptPartnerInviteAsGuest redeems a pending invite WITHOUT an existing
  // session (POST /auth/partner/invites/accept, no Authorization header sent):
  // the managed cloud atomically provisions a brand-new guest account and
  // issues it a session in the same call. Reachable only with a valid pending
  // invite token — an unknown/expired/already-used token yields the same
  // error keys acceptPartnerInvite returns and creates no account. `retryKey`
  // makes a resend of the same token after a lost answer reissue the guest
  // session instead of answering `invalid_partner_invite`.
  acceptPartnerInviteAsGuest(
    inviteToken: string,
    retryKey?: string,
  ): Promise<
    | { ok: true; result: ManagedCloudGuestPartnerAcceptResult }
    | ManagedCloudAPIFailure
  >;
  // upgradeGuestAccount converts the caller's existing guest-partner account
  // into a normal one (POST /account/upgrade). Bearer auth is the guest's
  // CURRENT session token — unlike register/login this never issues a new
  // session; the existing one stays valid. `account_not_guest` (409) means
  // the account was already upgraded (or was never a guest); the caller
  // hides the upgrade affordance when it sees that code.
  upgradeGuestAccount(
    sessionToken: string,
    input: { password: AcceptedPassword },
  ): Promise<
    | { ok: true; result: ManagedCloudAccountUpgradeResult }
    | ManagedCloudAPIFailure
  >;
  revokePartnerInvite(
    sessionToken: string,
    inviteID: string,
  ): Promise<
    | { ok: true; invite: ManagedCloudPartnerInvite }
    | ManagedCloudAPIFailure
  >;
  revokePartnerGrant(
    sessionToken: string,
    grantID: string,
  ): Promise<
    | { ok: true; grant: ManagedCloudPartnerAccessGrant }
    | ManagedCloudAPIFailure
  >;
  upsertPartnerProjection(
    sessionToken: string,
    grantID: string,
    input: {
      schemaVersion: number;
      checksumSHA256: string;
      ciphertextBase64: string;
      ciphertextSize: number;
      // The invite the ciphertext's K_grant was derived under, taken from the
      // key record at encryption time — never re-read from a fresh listing.
      sourceInviteID: string;
    },
  ): Promise<
    | { ok: true; projection: ManagedCloudPartnerProjection }
    | {
        ok: false;
        errorCode: ManagedCloudAPIErrorCode;
        // Seconds from a parseable `Retry-After` on a 429; absent otherwise.
        retryAfterSeconds?: number;
      }
  >;
};

type FetchLike = RedirectRefusingFetch;

type RawSyncAuthResult = {
  account_id: string;
  session_token: string;
  session_expires_at: string;
};

type RawManagedSyncSessionResult = RawSyncAuthResult & {
  recovery_phrase_fingerprint_hex?: string | null;
};

type RawManagedCloudTOTPChallenge = {
  challenge_id: string;
  challenge_expires_at: string;
};

type RawManagedCloudEntitlement = {
  sync_allowed: boolean;
  source: string;
  updated_at: string;
  effective_at: string;
  explanation: string;
};

type RawManagedCloudAuthResult = RawSyncAuthResult & {
  login: string;
  recovery_code?: string;
  refresh_token?: string;
  refresh_token_expires_at?: string;
} & (
    | { sync_entitlement: RawManagedCloudEntitlement; totp_challenge?: undefined }
    // Services before this omission sent an empty entitlement beside a challenge.
    | {
        totp_challenge: RawManagedCloudTOTPChallenge;
        sync_entitlement?: RawManagedCloudEntitlement;
      }
  );

type RawManagedCloudTOTPEnrollmentStart = {
  secret_base32: string;
  provisioning_uri: string;
};

type RawManagedCloudStatusPayload = {
  status: string;
};

type RawManagedCloudStatePermission = {
  permission: string;
};

type RawManagedCloudTOTPEnabledPayload = {
  status: string;
  recovery_code?: string;
};

type RawManagedCloudForgotPasswordResult = {
  reset_token: string;
  reset_token_expires_at: string;
  totp_required_for_immediate_reset?: unknown;
};

type RawManagedCloudRecoveryCodePayload = {
  recovery_code: string;
};

// The state fields are read leniently: by the time this answer arrives the
// reset token is spent, so an odd value must not cost the recovery code.
type RawManagedCloudPasswordResetPayload = {
  recovery_code: string;
  reset_state?: unknown;
  effective_at?: unknown;
};

type RawManagedCloudChangePasswordResult = {
  status: string;
};

type RawManagedCloudSessionView = {
  account_id: string;
  login: string;
  session_expires_at: string;
  sync_entitlement: RawManagedCloudEntitlement;
  // Optional so an older server that does not yet send it still validates;
  // a missing value maps to `false`.
  totp_enabled?: boolean;
  pending_password_reset_effective_at?: unknown;
  pending_account_deletion_effective_at?: unknown;
};

type RawManagedCloudActiveSubscription = {
  plan_code?: string;
  plan_name?: string;
  billing_interval?: string;
  source?: string;
  status?: string;
  currency?: string;
  amount_minor?: number;
  display_amount?: string;
  current_period_starts_at?: string;
  current_period_ends_at?: string;
  cancel_at_period_end?: boolean;
};

type RawManagedCloudBillingSnapshot = {
  has_active_plan?: boolean;
  premium_features?: {
    advanced_fertility?: boolean;
    advanced_insights?: boolean;
    doctor_pdf?: boolean;
    extended_reports?: boolean;
    partner_access?: boolean;
    reminders?: boolean;
  };
  active_subscription?: RawManagedCloudActiveSubscription | null;
  // offers stays `unknown`: the guard never validates it, mapBillingOffers
  // absorbs any malformed shape instead of failing the whole snapshot.
  offers?: unknown;
  // Validated by mapStoreAccountRef, never by the guard.
  store_account_ref?: unknown;
};

type RawManagedCloudEntitlementToken = {
  token: string;
  expires_at: string;
};

type RawManagedCloudPartnerInvite = {
  id: string;
  owner_account_id: string;
  access_level: ManagedCloudPartnerAccessLevel;
  status: string;
  expires_at: string;
  accepted_at?: string | null;
  accepted_account_id?: string | null;
  revoked_at?: string | null;
  revoked_reason?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

type RawManagedCloudPartnerAccessGrant = {
  id: string;
  owner_account_id: string;
  partner_account_id: string;
  access_level: ManagedCloudPartnerAccessLevel;
  source_invite_id?: string | null;
  accepted_at: string;
  last_seen_at?: string | null;
  revoked_at?: string | null;
  revoked_reason?: string;
  created_at: string;
  updated_at: string;
};

type RawManagedCloudPartnerAccessOverview = {
  owned: {
    invites: RawManagedCloudPartnerInvite[] | null;
    grants: RawManagedCloudPartnerAccessGrant[] | null;
  };
  shared_with_me: RawManagedCloudPartnerAccessGrant[] | null;
};

type RawManagedCloudPartnerInviteIssueResult = {
  invite: RawManagedCloudPartnerInvite;
  invite_url: string;
};

type RawManagedCloudPartnerInviteAcceptResult = {
  invite: RawManagedCloudPartnerInvite;
  grant: RawManagedCloudPartnerAccessGrant;
};

type RawManagedCloudGuestPartnerAcceptResult = {
  account_id: string;
  session_token: string;
  session_expires_at: string;
  refresh_token?: string;
  refresh_token_expires_at?: string;
  grant: RawManagedCloudPartnerAccessGrant;
  invite: RawManagedCloudPartnerInvite;
};

type RawManagedCloudAccountUpgradeResult = {
  account_id: string;
  login: string;
  recovery_code: string;
};

type RawManagedCloudPartnerProjection = {
  grant_id: string;
  access_level: ManagedCloudPartnerAccessLevel;
  schema_version: number;
  checksum_sha256: string;
  ciphertext_base64: string;
  ciphertext_size: number;
  created_at: string;
  updated_at: string;
};

type ErrorPayload = {
  error?: string;
};

/** `screenSignal`: once aborted, no action that needs the password goes out. */
export function createManagedCloudAPIClient(
  baseURL: string,
  fetchImpl: FetchLike = redirectRefusingFetch,
  screenSignal?: AbortSignal,
): ManagedCloudAPIClient {
  const ofScreen = screenSignal === undefined ? {} : { signal: screenSignal };
  const normalizedBaseURL = baseURL.replace(/\/+$/, "");
  const isPermitted = isPermittedManagedBaseURL(normalizedBaseURL);
  if (!isPermitted) {
    fetchImpl = refuseManagedBaseURL;
  }
  // A proof is made for the name in the address, so a refused address ends before it, like
  // every other request to one.
  const prove: typeof sendWithPasswordProof<"account"> = isPermitted
    ? sendWithPasswordProof
    : async () => ({ ok: true, response: networkFailedResponse(), actionSent: false });
  const send = ({ path, ...request }: Omit<ProofRequest, "body"> & { body?: string }) =>
    performFetch(fetchImpl, `${normalizedBaseURL}${path}`, request);

  /** An action of the signed-in account, with a proof of the password and the code beside it. */
  async function runAction<Answer extends CloudAnswer>(
    request: {
      purpose: Exclude<ProofPurposes["account"], "sign-in">;
      method: ProofRequest["method"];
      path: string;
      sessionToken: string;
      body?: Record<string, unknown>;
      stepUp: { currentPassword: string; code?: string };
      newPassword?: AcceptedPassword;
      signal?: AbortSignal | undefined;
    },
    read: (response: Response) => Promise<Answer>,
  ) {
    const { purpose, method, path, sessionToken, body, stepUp, newPassword, signal } = request;
    const code = stepUp.code?.trim();
    const result = await prove(send, {
      server: "account",
      serverUrl: normalizedBaseURL,
      purpose,
      password: stepUp.currentPassword,
      ...(newPassword === undefined ? {} : { newPassword }),
      account: { sessionToken },
      ...(signal === undefined ? ofScreen : { signal }),
      action: {
        method,
        path,
        buildBody: (registrationRecord) => ({
          ...body,
          ...(registrationRecord ? { registration_record: registrationRecord } : {}),
          ...(code ? { code } : {}),
        }),
      },
    });
    const answer = await readProvenAnswer(result, "invalid_current_password", read);
    return runsOnce(purpose) ? withoutRepeat(answer) : answer;
  }

  /**
   * Sets the password of a new account or of a guest's. The server draws the Account ID.
   * One that somebody else got meanwhile was refused before anything was stored, so the
   * request begins again once, with the next one.
   */
  async function setPassword<Answer extends CloudAnswer>(
    request: {
      path: string;
      newPassword: AcceptedPassword;
      sessionToken?: string;
      body?: Record<string, unknown>;
    },
    read: (response: Response) => Promise<Answer>,
  ) {
    const { path, newPassword, sessionToken, body } = request;
    const run = async () =>
      withoutRepeat(
        await readProvenAnswer(
          await sendWithNewRecord(send, {
            newPassword,
            ...(sessionToken === undefined ? {} : { sessionToken }),
            register: {},
            isNamedByServer: true,
            action: {
              method: "POST",
              path,
              buildBody: ({ login, ticket, registrationRecord }) => ({
                ...body,
                login,
                ticket,
                registration_record: registrationRecord,
              }),
            },
          }),
          "invalid_credentials",
          read,
        ),
      );
    const first = await run();
    return !first.ok && first.errorCode === "registration_failed" ? run() : first;
  }

  return {
    async register({ password }) {
      return setPassword(
        { path: "/auth/register", newPassword: password, body: REFRESH_SUPPORTED },
        readAuthResult,
      );
    },

    async login({ login, password }) {
      const result = await prove(send, {
        server: "account",
        serverUrl: normalizedBaseURL,
        purpose: "sign-in",
        password,
        account: { login },
        action: {
          method: "POST",
          path: "/auth/login",
          buildBody: () => ({ login, ...REFRESH_SUPPORTED }),
        },
      });
      return readProvenAnswer(result, "invalid_credentials", readAuthResult);
    },

    async logout({ sessionToken, refreshToken }) {
      return requestNoPayload(fetchImpl, normalizedBaseURL, "/auth/session", {
        method: "DELETE",
        ...(sessionToken ? { sessionToken } : {}),
        ...(refreshToken ? { body: { refresh_token: refreshToken } } : {}),
      });
    },

    async deleteAccount(sessionToken, stepUp, options) {
      if (stepUp === undefined) {
        // A guest has no password to prove.
        return readAccountDeleted(await send({ method: "DELETE", path: "/account", sessionToken }));
      }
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

    async changePassword(sessionToken, { newPassword, currentPassword }) {
      return runAction(
        {
          purpose: "change-password",
          method: "POST",
          path: "/auth/change-password",
          sessionToken,
          stepUp: { currentPassword },
          newPassword,
        },
        readAs(isRawManagedCloudChangePasswordResult, () => ({})),
      );
    },

    async forgotPassword(input) {
      return requestJSON<RawManagedCloudForgotPasswordResult>(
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
        isRawManagedCloudForgotPasswordResult,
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
          : failureOf(result),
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
        readAs(
          isRawManagedCloudPasswordResetPayload,
          (payload: RawManagedCloudPasswordResetPayload) => ({
            result: {
              recoveryCode: payload.recovery_code,
              ...readPasswordResetPending(payload),
            },
          }),
        ),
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
        readStatus("pending_reset_cancelled"),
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
        readAs(isRawManagedCloudRecoveryCodePayload, (payload) => ({
          result: { recoveryCode: payload.recovery_code },
        })),
      );
    },

    async replaceRecoveryKey(sessionToken, input) {
      const recoveryKeyPackage = {
        algorithm: input.recoveryKeyPackage.algorithm,
        kdf: input.recoveryKeyPackage.kdf,
        mnemonic_word_count: input.recoveryKeyPackage.mnemonicWordCount,
        wrap_nonce_hex: input.recoveryKeyPackage.wrapNonceHex,
        wrapped_master_key_hex: input.recoveryKeyPackage.wrappedMasterKeyHex,
        phrase_fingerprint_hex: input.recoveryKeyPackage.phraseFingerprintHex,
      };
      return runAction(
        {
          purpose: "recovery-key",
          method: "PUT",
          path: "/account/recovery-key",
          sessionToken,
          stepUp: input,
          body: {
            recovery_key_package: recoveryKeyPackage,
            ...(input.expectedPhraseFingerprintHex === undefined
              ? {}
              : { expected_phrase_fingerprint_hex: input.expectedPhraseFingerprintHex }),
            ...(input.expectAbsent === true ? { expect_absent: true } : {}),
          },
        },
        readStatus("recovery_key_replaced", "server_update_required"),
      );
    },

    async issueStatePermission(sessionToken, { operation, recoveryKeyID, ...stepUp }) {
      return runAction(
        {
          purpose: "state-permission",
          method: "POST",
          path: "/account/state-permission",
          sessionToken,
          stepUp,
          body: { operation, recovery_key_id: recoveryKeyID },
        },
        readAs(
          isRawManagedCloudStatePermission,
          ({ permission }) => ({ permission }),
          "server_update_required",
        ),
      );
    },

    async startTOTPEnrollment(sessionToken, { currentPassword }) {
      return runAction(
        {
          purpose: "totp-enroll",
          method: "POST",
          path: "/auth/totp/enroll",
          sessionToken,
          stepUp: { currentPassword },
        },
        readAs(isRawManagedCloudTOTPEnrollmentStart, (payload) => ({
          enrollment: {
            secretBase32: payload.secret_base32,
            provisioningURI: payload.provisioning_uri,
          },
        })),
      );
    },

    async verifyTOTPEnrollment(sessionToken, input) {
      return requestJSON<RawManagedCloudTOTPEnabledPayload>(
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
        isRawManagedCloudTOTPEnabledPayload,
      ).then((result) =>
        result.ok
          ? {
              ok: true,
              recoveryCode: result.payload.recovery_code?.trim() || null,
            }
          : failureOf(result),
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
        readAs(isRawManagedCloudStatusPayload, () => ({})),
      );
    },

    async completeTOTPChallenge(input) {
      return requestJSON<RawManagedCloudAuthResult>(
        fetchImpl,
        normalizedBaseURL,
        "/auth/totp/challenge",
        {
          method: "POST",
          body: {
            challenge_id: input.challengeID,
            code: input.code,
            refresh_supported: true,
          },
        },
        isRawManagedCloudAuthResult,
      ).then(
        (result): { ok: true; auth: ManagedCloudSignedIn } | ManagedCloudAPIFailure => {
          if (!result.ok) {
            return failureOf(result);
          }
          const auth = mapAuthResult(result.payload);
          // A second challenge would bring no session, only an empty token.
          return auth.totpChallenge === undefined
            ? { ok: true, auth }
            : { ok: false, errorCode: "invalid_response" };
        },
      );
    },

    async refreshSession(refreshToken, retryKey) {
      return requestJSON<RawManagedCloudAuthResult>(
        fetchImpl,
        normalizedBaseURL,
        "/auth/refresh",
        {
          method: "POST",
          body: {
            refresh_token: refreshToken,
            ...(retryKey ? { retry_key: retryKey } : {}),
          },
        },
        isRawManagedCloudAuthResult,
      ).then(
        (
          result,
        ):
          | { ok: true; auth: ManagedCloudAuthResult }
          | ManagedCloudAPIFailure => {
          if (!result.ok) {
            return failureOf(result);
          }
          const auth = mapAuthResult(result.payload);
          // SF-0005: a refresh always rotates, so an answer without a
          // successor refresh token (or with a challenge instead of a session)
          // is malformed; accepting it would null the stored refresh token.
          if (
            auth.refreshToken === undefined ||
            auth.totpChallenge !== undefined
          ) {
            return { ok: false, errorCode: "invalid_response" };
          }
          return { ok: true, auth };
        },
      );
    },

    async getSession(sessionToken) {
      return requestJSON<RawManagedCloudSessionView>(
        fetchImpl,
        normalizedBaseURL,
        "/auth/session",
        {
          method: "GET",
          sessionToken,
        },
        isRawManagedCloudSessionView,
      ).then((result) =>
        result.ok
          ? { ok: true, session: mapSessionView(result.payload) }
          : failureOf(result),
      );
    },

    async createSyncSession(sessionToken) {
      return requestJSON<RawManagedSyncSessionResult>(
        fetchImpl,
        normalizedBaseURL,
        "/auth/sync-session",
        {
          method: "POST",
          sessionToken,
        },
        isRawManagedSyncSessionResult,
      ).then((result) =>
        result.ok
          ? {
              ok: true,
              auth: mapSyncAuthResult(result.payload),
              recoveryPhraseFingerprintHex:
                result.payload.recovery_phrase_fingerprint_hex ?? null,
            }
          : failureOf(result),
      );
    },

    async getBillingSnapshot(sessionToken) {
      return requestJSON<RawManagedCloudBillingSnapshot>(
        fetchImpl,
        normalizedBaseURL,
        "/account/billing",
        {
          method: "GET",
          sessionToken,
        },
        isRawManagedCloudBillingSnapshot,
        GRACE_READ,
      ).then((result) =>
        result.ok
          ? { ok: true, billing: mapBillingSnapshot(result.payload) }
          : failureOf(result),
      );
    },

    // A write: an unrecognized 5xx stays a transport failure (the purchase may
    // have been recorded), which the caller retries; the handoff is idempotent
    // by token.
    async registerPlayPurchase(sessionToken, purchaseToken) {
      return requestJSON<RawManagedCloudBillingSnapshot>(
        fetchImpl,
        normalizedBaseURL,
        "/account/billing/play/purchases",
        {
          method: "POST",
          sessionToken,
          body: {
            // The only product the handoff takes: CLOUD_SUBSCRIPTION_PRODUCT_ID.
            product_id: "ovumcy_cloud",
            purchase_token: purchaseToken,
          },
        },
        // A handoff answer must state the plan: an empty object would read as
        // "handed over" and settle the owed mark for nothing.
        (value): value is RawManagedCloudBillingSnapshot =>
          isRawManagedCloudBillingSnapshot(value) &&
          typeof value.has_active_plan === "boolean",
      ).then((result) =>
        result.ok
          ? { ok: true, billing: mapBillingSnapshot(result.payload) }
          : failureOf(result),
      );
    },

    async getEntitlementToken(sessionToken) {
      return requestJSON<RawManagedCloudEntitlementToken>(
        fetchImpl,
        normalizedBaseURL,
        "/account/entitlements/token",
        {
          method: "POST",
          sessionToken,
        },
        isRawManagedCloudEntitlementToken,
        GRACE_READ,
      ).then((result) =>
        result.ok
          ? {
              ok: true,
              result: {
                token: result.payload.token,
                expiresAt: result.payload.expires_at,
              },
            }
          : failureOf(result),
      );
    },

    async getPartnerAccess(sessionToken) {
      return requestJSON<RawManagedCloudPartnerAccessOverview>(
        fetchImpl,
        normalizedBaseURL,
        "/account/partner/access",
        {
          method: "GET",
          sessionToken,
        },
        isRawManagedCloudPartnerAccessOverview,
      ).then((result) =>
        result.ok
          ? { ok: true, overview: mapPartnerAccessOverview(result.payload) }
          : failureOf(result),
      );
    },

    async getPartnerProjection(sessionToken, grantID) {
      return requestJSON<RawManagedCloudPartnerProjection>(
        fetchImpl,
        normalizedBaseURL,
        `/account/partner/grants/${encodeURIComponent(grantID)}/projection`,
        {
          method: "GET",
          sessionToken,
        },
        isRawManagedCloudPartnerProjection,
      ).then((result) =>
        result.ok
          ? { ok: true, projection: mapPartnerProjection(result.payload) }
          : failureOf(result),
      );
    },

    async issuePartnerInvite(sessionToken, input) {
      return requestJSON<RawManagedCloudPartnerInviteIssueResult>(
        fetchImpl,
        normalizedBaseURL,
        "/account/partner/invites",
        {
          method: "POST",
          sessionToken,
          body: {
            access_level: input.accessLevel,
          },
        },
        isRawManagedCloudPartnerInviteIssueResult,
      ).then((result) =>
        result.ok
          ? { ok: true, result: mapPartnerInviteIssueResult(result.payload) }
          : failureOf(result),
      );
    },

    async acceptPartnerInvite(sessionToken, inviteToken) {
      return requestJSON<RawManagedCloudPartnerInviteAcceptResult>(
        fetchImpl,
        normalizedBaseURL,
        "/account/partner/invites/accept",
        {
          method: "POST",
          sessionToken,
          body: { invite_token: inviteToken },
        },
        isRawManagedCloudPartnerInviteAcceptResult,
      ).then((result) =>
        result.ok
          ? {
              ok: true,
              invite: mapPartnerInvite(result.payload.invite),
              grant: mapPartnerAccessGrant(result.payload.grant),
            }
          : failureOf(result),
      );
    },

    async acceptPartnerInviteAsGuest(inviteToken, retryKey) {
      // Deliberately no `sessionToken` in the request options: performFetch
      // only sets an Authorization header when one is supplied, so this call
      // reaches the unauthenticated /auth/... endpoint with no bearer, the
      // same way register/login do.
      return requestJSON<RawManagedCloudGuestPartnerAcceptResult>(
        fetchImpl,
        normalizedBaseURL,
        "/auth/partner/invites/accept",
        {
          method: "POST",
          // Declaring refresh support matters most on this endpoint: a guest
          // account has no password to fall back on, so without it the device
          // holds a link-minted bearer good for the full SESSION_TTL.
          body: {
            invite_token: inviteToken,
            refresh_supported: true,
            ...(retryKey ? { retry_key: retryKey } : {}),
          },
        },
        isRawManagedCloudGuestPartnerAcceptResult,
      ).then((result) =>
        result.ok
          ? { ok: true, result: mapGuestPartnerAcceptResult(result.payload) }
          : failureOf(result),
      );
    },

    async upgradeGuestAccount(sessionToken, { password }) {
      return setPassword(
        { path: "/account/upgrade", newPassword: password, sessionToken },
        readAs(isRawManagedCloudAccountUpgradeResult, (payload) => ({
          result: {
            accountID: payload.account_id,
            login: payload.login,
            recoveryCode: payload.recovery_code,
          },
        })),
      );
    },

    async revokePartnerInvite(sessionToken, inviteID) {
      return requestJSON<RawManagedCloudPartnerInvite>(
        fetchImpl,
        normalizedBaseURL,
        `/account/partner/invites/${encodeURIComponent(inviteID)}`,
        {
          method: "DELETE",
          sessionToken,
        },
        isRawManagedCloudPartnerInvite,
      ).then((result) =>
        result.ok
          ? { ok: true, invite: mapPartnerInvite(result.payload) }
          : failureOf(result),
      );
    },

    async revokePartnerGrant(sessionToken, grantID) {
      return requestJSON<RawManagedCloudPartnerAccessGrant>(
        fetchImpl,
        normalizedBaseURL,
        `/account/partner/grants/${encodeURIComponent(grantID)}`,
        {
          method: "DELETE",
          sessionToken,
        },
        isRawManagedCloudPartnerAccessGrant,
      ).then((result) =>
        result.ok
          ? { ok: true, grant: mapPartnerAccessGrant(result.payload) }
          : failureOf(result),
      );
    },

    async upsertPartnerProjection(sessionToken, grantID, input) {
      // The server refuses a larger ciphertext; refuse locally and send nothing.
      if (input.ciphertextSize > MANAGED_PARTNER_PROJECTION_MAX_CIPHERTEXT_BYTES) {
        return { ok: false, errorCode: "payload_too_large" };
      }
      const body = {
        schema_version: input.schemaVersion,
        checksum_sha256: input.checksumSHA256,
        ciphertext_base64: input.ciphertextBase64,
        ciphertext_size: input.ciphertextSize,
        source_invite_id: input.sourceInviteID,
      };
      if (
        new TextEncoder().encode(JSON.stringify(body)).byteLength >
        MANAGED_PARTNER_PROJECTION_MAX_BODY_BYTES
      ) {
        return { ok: false, errorCode: "payload_too_large" };
      }
      return requestJSON<RawManagedCloudPartnerProjection>(
        fetchImpl,
        normalizedBaseURL,
        `/account/partner/grants/${encodeURIComponent(grantID)}/projection`,
        {
          method: "PUT",
          sessionToken,
          body,
        },
        isRawManagedCloudPartnerProjection,
      ).then((result) =>
        result.ok
          ? { ok: true, projection: mapPartnerProjection(result.payload) }
          : result,
      );
    },
  };
}

// The managed base URL is build-time configuration, so it gets the rule an
// owner-entered self-hosted endpoint gets: an explicit https URL, or plaintext
// http only to a local-network host (the `local` EAS profile points a release
// build at an emulator-host server). Anything else would put passwords and
// bearer tokens on the wire in the clear, so the client never sends a request.
function isPermittedManagedBaseURL(baseURL: string): boolean {
  try {
    new URL(baseURL);
  } catch {
    return false;
  }
  return normalizeSyncEndpoint("self_hosted", baseURL).ok;
}

// Rejects without touching the network; `fetchAndBuffer` maps the rejection to
// `network_failed`, the same outcome as any request that never reached a server.
const refuseManagedBaseURL: FetchLike = () =>
  Promise.reject(new Error("managed base URL refused"));

// Declaring refresh support is what makes the server issue a short access session with a
// renewable refresh token instead of a long-lived one.
const REFRESH_SUPPORTED = { refresh_supported: true };

type CloudAnswer = { ok: true } | ManagedCloudAPIFailure;

/**
 * For an action that must not run twice. `callWithManagedSession` renews the session after
 * `unauthorized` and repeats the call. That is right while the action was not sent. Once it
 * was, the refusal does not prove that nothing was done, so it is told as `proof_used`: it
 * may have been done, look before you repeat it.
 */
function withoutRepeat<Answer extends CloudAnswer>(
  answer: Answer | ManagedCloudAPIFailure,
): Answer | ManagedCloudAPIFailure {
  return !answer.ok && answer.errorCode === "unauthorized" && !answer.notSent
    ? { ok: false, errorCode: "proof_used" }
    : answer;
}

async function readAuthResult(
  response: Response,
): Promise<{ ok: true; auth: ManagedCloudAuthResult } | ManagedCloudAuthFailure> {
  const result = await readJSONAnswer(response, isRawManagedCloudAuthResult);
  return result.ok ? { ok: true, auth: mapAuthResult(result.payload) } : result;
}

/** Reads an answer and gives its payload in the app's own form. */
function readAs<T, Result extends object>(
  guard: (value: unknown) => value is T,
  map: (payload: T) => Result,
  invalidJSONCode?: "server_update_required",
): (response: Response) => Promise<({ ok: true } & Result) | ManagedCloudAPIFailure> {
  return async (response) => {
    const answer = await readJSONAnswer(
      response,
      guard,
      SERVER_FAULT_IS_TRANSPORT,
      invalidJSONCode,
    );
    return answer.ok ? { ok: true, ...map(answer.payload) } : answer;
  };
}

/** Takes the answer for done only with this status. */
const readStatus = (status: string, invalidJSONCode?: "server_update_required") =>
  readAs(
    (value: unknown): value is RawManagedCloudStatusPayload =>
      isRawManagedCloudStatusPayload(value) && value.status === status,
    () => ({}),
    invalidJSONCode,
  );

async function requestNoPayload(
  fetchImpl: FetchLike,
  baseURL: string,
  path: string,
  options: {
    method: "DELETE";
    body?: unknown;
    sessionToken?: string;
  },
): Promise<{ ok: true } | ManagedCloudAPIFailure> {
  const response = await performFetch(
    fetchImpl,
    `${baseURL}${path}`,
    withSerializedBody(options),
  );
  if (!response.ok) {
    return readFailure(response, SERVER_FAULT_IS_TRANSPORT);
  }

  return { ok: true };
}

// SF-0003: the account erase is accepted only on the documented answer, a 200
// carrying `{ "status": "account_deleted" }`. Any other 2xx is not proof the
// account is gone, so the caller must not wipe local data on it.
async function readAccountDeleted(
  response: Response,
): Promise<{ ok: true } | ManagedCloudAPIFailure> {
  if (!response.ok) {
    return readFailure(response, SERVER_FAULT_IS_TRANSPORT);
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
  const deleted =
    typeof payload === "object" &&
    payload !== null &&
    !Array.isArray(payload) &&
    (payload as { status?: unknown }).status === "account_deleted";
  return deleted ? { ok: true } : { ok: false, errorCode: "invalid_response" };
}

async function requestJSON<T>(
  fetchImpl: FetchLike,
  baseURL: string,
  path: string,
  options: {
    method: "GET" | "POST" | "PUT" | "DELETE";
    body?: unknown;
    sessionToken?: string;
  },
  guard: (value: unknown) => value is T,
  serverFault: ServerFaultClass = SERVER_FAULT_IS_TRANSPORT,
): Promise<
  | { ok: true; payload: T }
  | ManagedCloudAPIFailure
> {
  return readJSONAnswer(
    await performFetch(fetchImpl, `${baseURL}${path}`, withSerializedBody(options)),
    guard,
    serverFault,
  );
}

const withSerializedBody = <Options extends { body?: unknown }>({ body, ...rest }: Options) => ({
  ...rest,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

async function readJSONAnswer<T>(
  response: Response,
  guard: (value: unknown) => value is T,
  serverFault: ServerFaultClass = SERVER_FAULT_IS_TRANSPORT,
  // What a 400 `invalid_json` means on this route; unset, it is `generic`.
  invalidJSONCode?: "server_update_required",
): Promise<{ ok: true; payload: T } | ManagedCloudAPIFailure> {
  if (!response.ok) {
    return readFailure(response, serverFault, invalidJSONCode);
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

async function readFailure(
  response: Response,
  serverFault: ServerFaultClass,
  invalidJSONCode?: "server_update_required",
): Promise<ManagedCloudAPIFailure> {
  const retryAfterSeconds =
    response.status === 429
      ? parseRetryAfterSeconds(response.headers.get("Retry-After"))
      : null;
  return {
    ok: false,
    errorCode: await readErrorCode(response, serverFault, invalidJSONCode),
    ...(retryAfterSeconds === null ? {} : { retryAfterSeconds }),
  };
}

// Narrows a refused result to its failure, keeping the server's wait.
function failureOf(result: ManagedCloudAPIFailure): ManagedCloudAPIFailure {
  return {
    ok: false,
    errorCode: result.errorCode,
    ...(result.retryAfterSeconds === undefined
      ? {}
      : { retryAfterSeconds: result.retryAfterSeconds }),
  };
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
    }, options.timeoutMs ?? MANAGED_CLOUD_REQUEST_TIMEOUT_MS);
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

async function readErrorCode(
  response: Response,
  serverFault: ServerFaultClass,
  invalidJSONCode?: "server_update_required",
): Promise<ManagedCloudAPIErrorCode> {
  if (isAppUpdateRequiredResponse(response)) {
    return "app_update_required";
  }
  if (response.status === 599) {
    return "network_failed";
  }

  try {
    const payload = (await response.json()) as ErrorPayload;
    switch (payload?.error) {
      case "invalid_registration_input":
      case "registration_failed":
      case "account_not_guest":
      case "invalid_credentials":
      case "invalid_current_password":
      case "new_password_must_differ":
      case "weak_new_password":
      case "invalid_recovery_credentials":
      case "invalid_reset_token":
      case "rate_limited":
      case "invalid_partner_invite":
      case "partner_access_not_found":
      case "partner_access_unavailable":
      case "partner_invite_expired":
      case "partner_invite_not_found":
      case "partner_invite_limit_reached":
      case "partner_grant_limit_reached":
      case "partner_grant_rekeyed":
      case "invalid_partner_projection":
      case "partner_projection_not_found":
      case "payload_too_large":
      case "entitlements_not_configured":
      case "unauthorized":
      case "sync_not_allowed":
      case "sync_bridge_unavailable":
      case "sync_purge_unavailable":
      case "sync_account_not_found":
      case "sync_account_lapsed":
      case "invalid_recovery_package":
      case "recovery_key_conflict":
      case "origin_not_allowed":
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
      case "sync_not_configured":
      case "purchase_bound_to_other_account":
      case "purchase_pending":
      case "purchase_not_verified":
      case "billing_provider_unavailable":
      case "invalid_request":
      case "account_not_found":
      case "password_reset_required":
      case "proof_expired":
      case "proof_used":
        return payload.error;
      // The service has no sign-in keys, or does not know its own name: a fault of its
      // own, not a connection that failed, and nobody here can change an address.
      case "opaque_not_configured":
      case "server_name_not_allowed":
        return "generic";
      case "invalid_json":
        return invalidJSONCode !== undefined && response.status === 400
          ? invalidJSONCode
          : unrecognizedErrorCode(response.status, serverFault);
      default:
        return unrecognizedErrorCode(response.status, serverFault);
    }
  } catch {
    return unrecognizedErrorCode(response.status, serverFault);
  }
}

// How an unrecognized 500 (the API's `internal_error`, a crash page) is read.
// For an offline-grace read it is a live server answer and fails closed as
// `generic`, so a server fault never opens the grace. Everywhere else it stays
// a transport failure: a write that faulted may or may not have committed, and
// its caller's "unconfirmed" path (logout retry, rotation resend) depends on it.
type ServerFaultClass = "answer" | "transport";
const GRACE_READ: ServerFaultClass = "answer";
const SERVER_FAULT_IS_TRANSPORT: ServerFaultClass = "transport";

// A gateway or temporary-unavailability status (502/503/504) without a
// recognized error body means the API could not be asked: always a transport
// failure, so offline-grace readers keep the bounded cache. A bare 413 (a proxy
// rejecting the body before the API sees it) is the same too-large refusal the
// API itself names.
function unrecognizedErrorCode(
  status: number,
  serverFault: ServerFaultClass,
): ManagedCloudAPIErrorCode {
  if (status === 413) {
    return "payload_too_large";
  }
  if (status === 502 || status === 503 || status === 504) {
    return "network_failed";
  }
  return status >= 500 && serverFault === "transport" ? "network_failed" : "generic";
}

// Delta-seconds only; an HTTP-date, junk or zero yields null and the caller
// falls back to its own default back-off. A longer wait is shown as an hour.
const MAX_RETRY_AFTER_SECONDS = 3600;

function parseRetryAfterSeconds(value: string | null): number | null {
  const trimmed = value?.trim() ?? "";
  if (!/^\d{1,9}$/.test(trimmed)) {
    return null;
  }
  const seconds = Number(trimmed);
  return seconds < 1 ? null : Math.min(seconds, MAX_RETRY_AFTER_SECONDS);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isUsableToken(value: string): boolean {
  return value.trim().length > 0;
}

function isNullableArrayOf(
  value: unknown,
  itemGuard: (item: unknown) => boolean,
): boolean {
  // The managed API serializes an empty list field as JSON `null` (a Go nil
  // slice), so treat null/undefined as an empty array instead of rejecting the
  // whole payload.
  return (
    value === null ||
    value === undefined ||
    (Array.isArray(value) && value.every(itemGuard))
  );
}

function isRawManagedCloudEntitlement(
  value: unknown,
): value is RawManagedCloudEntitlement {
  return (
    isObject(value) &&
    typeof value.sync_allowed === "boolean" &&
    typeof value.source === "string" &&
    typeof value.updated_at === "string" &&
    typeof value.effective_at === "string" &&
    typeof value.explanation === "string"
  );
}

function isRawManagedCloudTOTPChallenge(
  value: unknown,
): value is RawManagedCloudTOTPChallenge {
  return (
    isObject(value) &&
    typeof value.challenge_id === "string" &&
    typeof value.challenge_expires_at === "string"
  );
}

function isRawManagedCloudAuthResult(
  value: unknown,
): value is RawManagedCloudAuthResult {
  return (
    isObject(value) &&
    typeof value.account_id === "string" &&
    typeof value.login === "string" &&
    typeof value.session_token === "string" &&
    // SF-0005: an empty token is legitimate only beside a TOTP challenge.
    (value.totp_challenge !== undefined ||
      isUsableToken(value.session_token)) &&
    typeof value.session_expires_at === "string" &&
    // Until the code is entered the service reads no entitlement, and sends none.
    ((value.totp_challenge !== undefined && value.sync_entitlement === undefined) ||
      isRawManagedCloudEntitlement(value.sync_entitlement)) &&
    (typeof value.recovery_code === "string" ||
      typeof value.recovery_code === "undefined") &&
    (typeof value.totp_challenge === "undefined" ||
      isRawManagedCloudTOTPChallenge(value.totp_challenge))
  );
}

function isRawManagedCloudTOTPEnrollmentStart(
  value: unknown,
): value is RawManagedCloudTOTPEnrollmentStart {
  return (
    isObject(value) &&
    typeof value.secret_base32 === "string" &&
    typeof value.provisioning_uri === "string"
  );
}

function isRawManagedCloudStatusPayload(
  value: unknown,
): value is RawManagedCloudStatusPayload {
  return isObject(value) && typeof value.status === "string";
}

function isRawManagedCloudStatePermission(
  value: unknown,
): value is RawManagedCloudStatePermission {
  return isObject(value) && typeof value.permission === "string" && value.permission !== "";
}

function isRawManagedCloudTOTPEnabledPayload(
  value: unknown,
): value is RawManagedCloudTOTPEnabledPayload {
  return (
    isObject(value) &&
    typeof value.status === "string" &&
    (typeof value.recovery_code === "string" ||
      typeof value.recovery_code === "undefined")
  );
}

function isRawManagedCloudForgotPasswordResult(
  value: unknown,
): value is RawManagedCloudForgotPasswordResult {
  return (
    isObject(value) &&
    typeof value.reset_token === "string" &&
    typeof value.reset_token_expires_at === "string"
  );
}

function isRawManagedCloudRecoveryCodePayload(
  value: unknown,
): value is RawManagedCloudRecoveryCodePayload {
  return isObject(value) && typeof value.recovery_code === "string";
}

function isRawManagedCloudPasswordResetPayload(
  value: unknown,
): value is RawManagedCloudPasswordResetPayload {
  return isObject(value) && typeof value.recovery_code === "string";
}

function isRawManagedCloudChangePasswordResult(
  value: unknown,
): value is RawManagedCloudChangePasswordResult {
  return isObject(value) && typeof value.status === "string";
}

function isRawManagedCloudSessionView(
  value: unknown,
): value is RawManagedCloudSessionView {
  return (
    isObject(value) &&
    typeof value.account_id === "string" &&
    typeof value.login === "string" &&
    typeof value.session_expires_at === "string" &&
    isRawManagedCloudEntitlement(value.sync_entitlement) &&
    (value.totp_enabled === undefined ||
      typeof value.totp_enabled === "boolean")
  );
}

function isRawManagedCloudBillingSnapshot(
  value: unknown,
): value is RawManagedCloudBillingSnapshot {
  if (!isObject(value)) {
    return false;
  }

  if (
    typeof value.has_active_plan !== "boolean" &&
    typeof value.has_active_plan !== "undefined"
  ) {
    return false;
  }

  const features = value.premium_features;
  if (typeof features === "undefined") {
    return true;
  }

  return (
    isObject(features) &&
    (typeof features.doctor_pdf === "boolean" ||
      typeof features.doctor_pdf === "undefined") &&
    (typeof features.advanced_fertility === "boolean" ||
      typeof features.advanced_fertility === "undefined") &&
    (typeof features.advanced_insights === "boolean" ||
      typeof features.advanced_insights === "undefined") &&
    (typeof features.extended_reports === "boolean" ||
      typeof features.extended_reports === "undefined") &&
    (typeof features.partner_access === "boolean" ||
      typeof features.partner_access === "undefined") &&
    (typeof features.reminders === "boolean" ||
      typeof features.reminders === "undefined")
  );
}

function isRawManagedCloudEntitlementToken(
  value: unknown,
): value is RawManagedCloudEntitlementToken {
  return (
    isObject(value) &&
    typeof value.token === "string" &&
    value.token.length > 0 &&
    typeof value.expires_at === "string"
  );
}

function isPartnerAccessLevel(
  value: unknown,
): value is ManagedCloudPartnerAccessLevel {
  return value === "summary" || value === "full";
}

function isRawManagedCloudPartnerInvite(
  value: unknown,
): value is RawManagedCloudPartnerInvite {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    typeof value.owner_account_id === "string" &&
    isPartnerAccessLevel(value.access_level) &&
    typeof value.status === "string" &&
    typeof value.expires_at === "string" &&
    (typeof value.accepted_at === "string" ||
      value.accepted_at === null ||
      typeof value.accepted_at === "undefined") &&
    (typeof value.accepted_account_id === "string" ||
      value.accepted_account_id === null ||
      typeof value.accepted_account_id === "undefined") &&
    (typeof value.revoked_at === "string" ||
      value.revoked_at === null ||
      typeof value.revoked_at === "undefined") &&
    (typeof value.revoked_reason === "string" ||
      typeof value.revoked_reason === "undefined") &&
    typeof value.created_by === "string" &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string"
  );
}

function isRawManagedCloudPartnerAccessGrant(
  value: unknown,
): value is RawManagedCloudPartnerAccessGrant {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    typeof value.owner_account_id === "string" &&
    typeof value.partner_account_id === "string" &&
    isPartnerAccessLevel(value.access_level) &&
    (typeof value.source_invite_id === "string" ||
      value.source_invite_id === null ||
      typeof value.source_invite_id === "undefined") &&
    typeof value.accepted_at === "string" &&
    (typeof value.last_seen_at === "string" ||
      value.last_seen_at === null ||
      typeof value.last_seen_at === "undefined") &&
    (typeof value.revoked_at === "string" ||
      value.revoked_at === null ||
      typeof value.revoked_at === "undefined") &&
    (typeof value.revoked_reason === "string" ||
      typeof value.revoked_reason === "undefined") &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string"
  );
}

function isRawManagedCloudPartnerProjection(
  value: unknown,
): value is RawManagedCloudPartnerProjection {
  return (
    isObject(value) &&
    typeof value.grant_id === "string" &&
    isPartnerAccessLevel(value.access_level) &&
    typeof value.schema_version === "number" &&
    typeof value.checksum_sha256 === "string" &&
    typeof value.ciphertext_base64 === "string" &&
    typeof value.ciphertext_size === "number" &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string"
  );
}

function isRawManagedCloudPartnerAccessOverview(
  value: unknown,
): value is RawManagedCloudPartnerAccessOverview {
  return (
    isObject(value) &&
    isObject(value.owned) &&
    isNullableArrayOf(value.owned.invites, isRawManagedCloudPartnerInvite) &&
    isNullableArrayOf(value.owned.grants, isRawManagedCloudPartnerAccessGrant) &&
    isNullableArrayOf(value.shared_with_me, isRawManagedCloudPartnerAccessGrant)
  );
}

function isRawManagedCloudPartnerInviteIssueResult(
  value: unknown,
): value is RawManagedCloudPartnerInviteIssueResult {
  return (
    isObject(value) &&
    typeof value.invite_url === "string" &&
    isRawManagedCloudPartnerInvite(value.invite)
  );
}

function isRawManagedCloudPartnerInviteAcceptResult(
  value: unknown,
): value is RawManagedCloudPartnerInviteAcceptResult {
  return (
    isObject(value) &&
    isRawManagedCloudPartnerInvite(value.invite) &&
    isRawManagedCloudPartnerAccessGrant(value.grant)
  );
}

function isRawManagedCloudGuestPartnerAcceptResult(
  value: unknown,
): value is RawManagedCloudGuestPartnerAcceptResult {
  return (
    isObject(value) &&
    typeof value.account_id === "string" &&
    typeof value.session_token === "string" &&
    isUsableToken(value.session_token) &&
    typeof value.session_expires_at === "string" &&
    isRawManagedCloudPartnerAccessGrant(value.grant) &&
    isRawManagedCloudPartnerInvite(value.invite)
  );
}

function isRawManagedCloudAccountUpgradeResult(
  value: unknown,
): value is RawManagedCloudAccountUpgradeResult {
  return (
    isObject(value) &&
    typeof value.account_id === "string" &&
    typeof value.login === "string" &&
    typeof value.recovery_code === "string"
  );
}

function isRawSyncAuthResult(value: unknown): value is RawSyncAuthResult {
  return (
    isObject(value) &&
    typeof value.account_id === "string" &&
    typeof value.session_token === "string" &&
    isUsableToken(value.session_token) &&
    typeof value.session_expires_at === "string"
  );
}

// A malformed fingerprint is a broken contract, not an absent one: reading it
// as "none known" would let a stale phrase through.
function isRawManagedSyncSessionResult(
  value: unknown,
): value is RawManagedSyncSessionResult {
  if (!isRawSyncAuthResult(value)) {
    return false;
  }
  const fingerprint = (value as { recovery_phrase_fingerprint_hex?: unknown })
    .recovery_phrase_fingerprint_hex;
  return (
    fingerprint === undefined ||
    fingerprint === null ||
    (typeof fingerprint === "string" && /^[0-9a-f]{16}$/.test(fingerprint))
  );
}

function mapEntitlement(
  raw: RawManagedCloudEntitlement,
): ManagedCloudEntitlement {
  return {
    syncAllowed: raw.sync_allowed,
    source: raw.source,
    updatedAt: raw.updated_at,
    effectiveAt: raw.effective_at,
    explanation: raw.explanation,
  };
}

function mapAuthResult(raw: RawManagedCloudAuthResult): ManagedCloudAuthResult {
  const result: ManagedCloudAuthResult = {
    accountID: raw.account_id,
    login: raw.login,
    sessionToken: raw.session_token,
    sessionExpiresAt: raw.session_expires_at,
    ...(raw.totp_challenge === undefined
      ? { entitlement: mapEntitlement(raw.sync_entitlement) }
      : {
          totpChallenge: {
            challengeID: raw.totp_challenge.challenge_id,
            challengeExpiresAt: raw.totp_challenge.challenge_expires_at,
          },
        }),
  };
  if (typeof raw.recovery_code === "string" && raw.recovery_code.length > 0) {
    result.recoveryCode = raw.recovery_code;
  }
  // Both refresh fields travel together; a response carrying only one is
  // treated as carrying neither rather than storing half a credential.
  if (
    typeof raw.refresh_token === "string" &&
    raw.refresh_token.length > 0 &&
    typeof raw.refresh_token_expires_at === "string" &&
    raw.refresh_token_expires_at.length > 0
  ) {
    result.refreshToken = raw.refresh_token;
    result.refreshTokenExpiresAt = raw.refresh_token_expires_at;
  }
  return result;
}

function mapSessionView(raw: RawManagedCloudSessionView): ManagedCloudSessionView {
  return {
    accountID: raw.account_id,
    login: raw.login,
    sessionExpiresAt: raw.session_expires_at,
    entitlement: mapEntitlement(raw.sync_entitlement),
    twoFactorEnabled: raw.totp_enabled ?? false,
    ...readSessionPendingReset(raw),
    ...readSessionPendingDeletion(raw),
  };
}

function mapActiveSubscription(
  raw: RawManagedCloudActiveSubscription | null | undefined,
): ManagedCloudActiveSubscription | null {
  if (!isObject(raw)) {
    return null;
  }
  // Require the two fields the trial/plan UI actually reads. Without a status
  // and a period end there is nothing useful to display, so treat as absent
  // rather than rendering a half-empty card.
  if (
    typeof raw.status !== "string" ||
    typeof raw.current_period_ends_at !== "string"
  ) {
    return null;
  }
  return {
    planCode: typeof raw.plan_code === "string" ? raw.plan_code : "",
    planName: typeof raw.plan_name === "string" ? raw.plan_name : "",
    billingInterval:
      typeof raw.billing_interval === "string" ? raw.billing_interval : "",
    source: typeof raw.source === "string" ? raw.source : "",
    status: raw.status,
    currency: typeof raw.currency === "string" ? raw.currency : "",
    amountMinor: typeof raw.amount_minor === "number" ? raw.amount_minor : 0,
    displayAmount:
      typeof raw.display_amount === "string" ? raw.display_amount : "",
    currentPeriodStartsAt:
      typeof raw.current_period_starts_at === "string"
        ? raw.current_period_starts_at
        : "",
    currentPeriodEndsAt: raw.current_period_ends_at,
    cancelAtPeriodEnd: raw.cancel_at_period_end === true,
  };
}

function mapBillingSnapshot(
  raw: RawManagedCloudBillingSnapshot,
): ManagedCloudBillingSnapshot {
  const features = isObject(raw.premium_features) ? raw.premium_features : {};

  return {
    hasActivePlan: raw.has_active_plan === true,
    premiumFeatures: {
      advancedFertility: features.advanced_fertility === true,
      advancedInsights: features.advanced_insights === true,
      doctorPDF: features.doctor_pdf === true,
      extendedReports: features.extended_reports === true,
      partnerAccess: features.partner_access === true,
      reminders: features.reminders === true,
    },
    activeSubscription: mapActiveSubscription(raw.active_subscription),
    offers: mapBillingOffers(raw.offers),
    storeAccountRef: mapStoreAccountRef(raw.store_account_ref),
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Only a UUID is passed to the store; anything else (absent from an older
// server, malformed) reads as "no reference", and no purchase sheet opens.
function mapStoreAccountRef(raw: unknown): string | null {
  return typeof raw === "string" && UUID_PATTERN.test(raw) ? raw : null;
}

// mapBillingOffers is the tolerant boundary for the offers contract: the
// server side is built in parallel against this shape, so a missing/invalid
// offers field maps to [] and each malformed entry is dropped — never an
// error that would take down the whole billing snapshot.
function mapBillingOffers(raw: unknown): ManagedCloudBillingOffer[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const offers: ManagedCloudBillingOffer[] = [];
  for (const entry of raw) {
    const offer = mapBillingOffer(entry);
    if (offer) {
      offers.push(offer);
    }
  }
  return offers;
}

function mapBillingOffer(raw: unknown): ManagedCloudBillingOffer | null {
  if (!isObject(raw)) {
    return null;
  }
  if (typeof raw.id !== "string" || raw.id.length === 0) {
    return null;
  }
  if (typeof raw.kind !== "string" || raw.kind.length === 0) {
    return null;
  }
  if (!isObject(raw.action) || typeof raw.action.type !== "string") {
    return null;
  }

  return {
    id: raw.id,
    kind: raw.kind,
    audience: Array.isArray(raw.audience)
      ? raw.audience.filter((item): item is string => typeof item === "string")
      : [],
    startsAt: typeof raw.startsAt === "string" ? raw.startsAt : null,
    endsAt: typeof raw.endsAt === "string" ? raw.endsAt : null,
    copy: mapBillingOfferCopy(raw.copy),
    action: {
      type: raw.action.type,
      productId:
        typeof raw.action.productId === "string" ? raw.action.productId : null,
      basePlanId:
        typeof raw.action.basePlanId === "string" ? raw.action.basePlanId : null,
      offerId: typeof raw.action.offerId === "string" ? raw.action.offerId : null,
      screen: typeof raw.action.screen === "string" ? raw.action.screen : null,
    },
  };
}

function mapBillingOfferCopy(
  raw: unknown,
): Record<string, ManagedCloudBillingOfferCopy> {
  if (!isObject(raw)) {
    return {};
  }

  const copy: Record<string, ManagedCloudBillingOfferCopy> = {};
  for (const [locale, entry] of Object.entries(raw)) {
    if (
      isObject(entry) &&
      typeof entry.title === "string" &&
      typeof entry.body === "string" &&
      typeof entry.cta === "string"
    ) {
      copy[locale] = {
        title: entry.title,
        body: entry.body,
        cta: entry.cta,
      };
    }
  }
  return copy;
}

function mapPartnerInvite(
  raw: RawManagedCloudPartnerInvite,
): ManagedCloudPartnerInvite {
  return {
    id: raw.id,
    ownerAccountID: raw.owner_account_id,
    accessLevel: raw.access_level,
    status: raw.status,
    expiresAt: raw.expires_at,
    acceptedAt: raw.accepted_at ?? null,
    acceptedAccountID: raw.accepted_account_id ?? null,
    revokedAt: raw.revoked_at ?? null,
    revokedReason: raw.revoked_reason ?? "",
    createdBy: raw.created_by,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

function mapPartnerAccessGrant(
  raw: RawManagedCloudPartnerAccessGrant,
): ManagedCloudPartnerAccessGrant {
  return {
    id: raw.id,
    ownerAccountID: raw.owner_account_id,
    partnerAccountID: raw.partner_account_id,
    accessLevel: raw.access_level,
    sourceInviteID: raw.source_invite_id ?? null,
    acceptedAt: raw.accepted_at,
    lastSeenAt: raw.last_seen_at ?? null,
    revokedAt: raw.revoked_at ?? null,
    revokedReason: raw.revoked_reason ?? "",
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

function mapPartnerProjection(
  raw: RawManagedCloudPartnerProjection,
): ManagedCloudPartnerProjection {
  return {
    grantID: raw.grant_id,
    accessLevel: raw.access_level,
    schemaVersion: raw.schema_version,
    checksumSHA256: raw.checksum_sha256,
    ciphertextBase64: raw.ciphertext_base64,
    ciphertextSize: raw.ciphertext_size,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

function mapPartnerAccessOverview(
  raw: RawManagedCloudPartnerAccessOverview,
): ManagedCloudPartnerAccessOverview {
  return {
    owned: {
      invites: (raw.owned.invites ?? []).map(mapPartnerInvite),
      grants: (raw.owned.grants ?? []).map(mapPartnerAccessGrant),
    },
    sharedWithMe: (raw.shared_with_me ?? []).map(mapPartnerAccessGrant),
  };
}

function mapPartnerInviteIssueResult(
  raw: RawManagedCloudPartnerInviteIssueResult,
): ManagedCloudPartnerInviteIssueResult {
  return {
    invite: mapPartnerInvite(raw.invite),
    inviteURL: raw.invite_url,
  };
}

function mapGuestPartnerAcceptResult(
  raw: RawManagedCloudGuestPartnerAcceptResult,
): ManagedCloudGuestPartnerAcceptResult {
  const result: ManagedCloudGuestPartnerAcceptResult = {
    accountID: raw.account_id,
    sessionToken: raw.session_token,
    sessionExpiresAt: raw.session_expires_at,
    grant: mapPartnerAccessGrant(raw.grant),
    invite: mapPartnerInvite(raw.invite),
  };
  // Both refresh fields travel together; a response carrying only one is
  // treated as carrying neither rather than storing half a credential. Same
  // rule as mapAuthResult.
  if (
    typeof raw.refresh_token === "string" &&
    raw.refresh_token.length > 0 &&
    typeof raw.refresh_token_expires_at === "string" &&
    raw.refresh_token_expires_at.length > 0
  ) {
    result.refreshToken = raw.refresh_token;
    result.refreshTokenExpiresAt = raw.refresh_token_expires_at;
  }
  return result;
}

function mapSyncAuthResult(raw: RawSyncAuthResult): SyncAuthResult {
  return {
    accountID: raw.account_id,
    sessionToken: raw.session_token,
    sessionExpiresAt: raw.session_expires_at,
  };
}
