import { useFocusEffect } from "expo-router";
import {
  useCallback,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

import { syncSecretStore as defaultSyncSecretStore } from "../../../sync/app-sync-service";
import { waitingKind, type WaitingKind } from "../../../i18n/pending-reset-copy";
import type {
  PendingAccountDeletion,
  PendingPasswordReset,
} from "../../../sync/pending-password-reset";
import {
  cancelPendingPasswordReset,
  changeSyncAccountPassword,
  isSyncSessionOver,
  regenerateSyncAccountRecoveryCode,
  requestSyncPasswordReset,
  resetSyncAccountPassword,
  type CancelPendingPasswordResetErrorCode,
  type ChangeSyncPasswordErrorCode,
  type RegenerateSyncRecoveryCodeErrorCode,
  type RequestSyncPasswordResetErrorCode,
  type ResetSyncPasswordErrorCode,
} from "../../../sync/sync-account-recovery-service";
import { readManagedEstablishCount } from "../../../sync/managed-session-refresh-service";
import { clearLocalSyncSessionSince } from "../../../sync/sync-client-service";
import { clearManagedPartnerInviteToken } from "../../../security/managed-partner-invite-token-buffer";
import type {
  SyncPreferencesRecord,
  SyncTOTPEnrollmentStart,
} from "../../../sync/sync-contract";
import { createManagedCloudAPIClient } from "../../../sync/managed-cloud-api-client";
import { createSyncAPIClient } from "../../../sync/sync-api-client";
import { readStoredSyncSession } from "../../../sync/sync-session-token";
import {
  disableTOTP,
  startTOTPEnrollment,
  verifyTOTPEnrollment,
  type DisableTOTPErrorCode,
  type StartTOTPEnrollmentErrorCode,
  type VerifyTOTPEnrollmentErrorCode,
} from "../../../sync/sync-totp-service";
import { describeSyncAccountTwoFactor } from "../../../sync/sync-account-session-service";
import type { SyncSecretStore } from "../../../security/sync-secret-store";
import type { LocalAppStorage } from "../../../storage/local/storage-contract";
import { appStorage } from "../../../services/app-bootstrap-service";
import { useScreenSignal } from "../backup-sync/useScreenSignal";

export type SyncAccountSecurityStatus = "idle" | "submitting" | "success";

export type SyncAccountSecurityForgotStage =
  | "credentials"
  | "new_password"
  | "completed"
  | "held"; // accepted, but takes effect only later

// A reset that no longer waits is an outcome, not an error.
export type PendingResetCancelErrorCode = Exclude<
  CancelPendingPasswordResetErrorCode,
  "no_pending_password_reset"
>;

export type PendingResetCancelOutcome =
  | "cancelled"
  | "cancelled_signed_out"
  | "cancelled_new_code" // self-hosted: the new recovery code is on screen
  | "nothing_pending"
  | "voided_old_code"; // ended by another change; its recovery code still works

export type SyncAccountSecurityTOTPMode = "enable" | "disable";

export type SyncAccountSecurityTOTPStage =
  | "idle"
  | "enrolling" // captured password, waiting for user to add secret + enter code
  | "verifying" // submitting code
  | "completed";

// UI-only: 2FA turned on but the rotated recovery code never reached the screen.
export type TOTPRecoveryCodeLostErrorCode = "totp_recovery_code_lost";

// UI-only: a sent regenerate got no readable answer. Both servers rotate the
// code before answering, so the previous code may already be dead.
export type RegenerateResponseLostErrorCode = "regenerate_response_lost";

const REGENERATE_RESPONSE_MAY_BE_LOST_CODES: ReadonlySet<RegenerateSyncRecoveryCodeErrorCode> =
  new Set(["network_failed", "generic", "proof_used"]);

// UI-only: a sent password change got no readable answer. A self-hosted server
// rotates the recovery code with the password, so both may have changed; Ovumcy
// Cloud changes the password alone.
export type ChangePasswordResponseLostErrorCode =
  | "change_password_response_lost"
  | "managed_change_password_response_lost";

const CHANGE_PASSWORD_RESPONSE_MAY_BE_LOST_CODES: ReadonlySet<ChangeSyncPasswordErrorCode> =
  new Set(["network_failed", "generic", "proof_used"]);

// UI-only: a sent reset got no readable answer. Both servers replace the
// password and the recovery code before answering.
export type ResetPasswordResponseLostErrorCode = "reset_password_response_lost";

const RESET_PASSWORD_RESPONSE_MAY_BE_LOST_CODES: ReadonlySet<ResetSyncPasswordErrorCode> =
  new Set(["network_failed", "generic", "proof_used"]);

const RESPONSE_MAY_BE_LOST_CODES: ReadonlySet<VerifyTOTPEnrollmentErrorCode> =
  new Set(["network_failed", "generic", "totp_already_enabled"]);

export type SyncAccountSecurityControllerOptions = {
  storage?: LocalAppStorage;
  syncSecretStore?: SyncSecretStore;
};

// A rate_limited error disables the form's submit, and only an edit or a new
// attempt may lift it; other errors stay visible until the next submit.
function clearRateLimitOnEdit<E extends string>(
  setValue: (value: string) => void,
  setError: Dispatch<SetStateAction<E | null>>,
) {
  return (value: string) => {
    setValue(value);
    setError((current) => (current === "rate_limited" ? null : current));
  };
}

function onSameServer(a: SyncPreferencesRecord, b: SyncPreferencesRecord): boolean {
  return a.mode === b.mode && a.endpointInput === b.endpointInput;
}

export function useSyncAccountSecurityController({
  storage = appStorage,
  syncSecretStore = defaultSyncSecretStore,
}: SyncAccountSecurityControllerOptions = {}) {
  const [preferences, setPreferences] = useState<SyncPreferencesRecord | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  // Live "is 2FA currently on" for this account: null = unknown (not connected
  // or the server could not be reached), true/false = the server's answer.
  const [twoFactorEnabled, setTwoFactorEnabled] = useState<boolean | null>(
    null,
  );
  // The managed Account ID from the live session read; screen memory only,
  // null for self-hosted or when the read failed.
  const [accountLogin, setAccountLogin] = useState<string | null>(null);

  // The establish count the shown account was read under, and its preferences.
  // The count moves when a sign-in stores another session, possibly of another
  // account; the sign-in stores its preferences a moment later.
  const shownAccount = useRef<{
    session: number;
    preferences: SyncPreferencesRecord;
  } | null>(null);
  const checkingSession = useRef(false);
  // For the reset token on the form: a try of it may have been carried out.
  const mayResetBeDone = useRef(false);
  const mayChangeBeDone = useRef(false);
  const readScreenSignal = useScreenSignal();
  const createClientOfScreen = (baseURL: string) =>
    createSyncAPIClient(baseURL, undefined, readScreenSignal());
  const createCloudClientOfScreen = (baseURL: string) =>
    createManagedCloudAPIClient(baseURL, undefined, readScreenSignal());
  const loadSequence = useRef(0);
  // An action was refused because of that; nothing was sent.
  const [sessionChanged, setSessionChanged] = useState(false);

  // A delayed reset the live session read reported on this account.
  const [pendingReset, setPendingReset] =
    useState<PendingPasswordReset | null>(null);
  // A deletion of the Cloud account waiting beside it; one cancel ends both.
  const [pendingDeletion, setPendingDeletion] =
    useState<PendingAccountDeletion | null>(null);
  // What the outcome speaks of, kept after it stopped waiting.
  const [cancelResetOutcomeKind, setCancelResetOutcomeKind] =
    useState<WaitingKind>("reset");
  const [cancelResetPassword, setCancelResetPassword] = useState("");
  const [cancelResetCode, setCancelResetCode] = useState("");
  const [cancelResetSubmitting, setCancelResetSubmitting] = useState(false);
  const [cancelResetErrorCode, setCancelResetErrorCode] =
    useState<PendingResetCancelErrorCode | null>(null);
  const [cancelResetOutcome, setCancelResetOutcome] =
    useState<PendingResetCancelOutcome | null>(null);

  // Change password
  const [changeCurrentPassword, setChangeCurrentPassword] = useState("");
  const [changeNewPassword, setChangeNewPassword] = useState("");
  const [changeStatus, setChangeStatus] =
    useState<SyncAccountSecurityStatus>("idle");
  const [changeErrorCode, setChangeErrorCode] = useState<
    ChangeSyncPasswordErrorCode | ChangePasswordResponseLostErrorCode | null
  >(null);
  const [changeCode, setChangeCode] = useState("");
  // Set when the server refused the change for a TOTP code, so the field
  // stays reachable even when the two-factor status could not be read.
  const [changeCodeDemanded, setChangeCodeDemanded] = useState(false);

  // Forgot password (two-stage)
  const [forgotLogin, setForgotLogin] = useState("");
  const [forgotRecoveryCode, setForgotRecoveryCode] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotStage, setForgotStage] =
    useState<SyncAccountSecurityForgotStage>("credentials");
  const [forgotStatus, setForgotStatus] =
    useState<SyncAccountSecurityStatus>("idle");
  const [forgotResetToken, setForgotResetToken] = useState("");
  const [forgotResetTokenExpiresAt, setForgotResetTokenExpiresAt] =
    useState("");
  const [forgotErrorCode, setForgotErrorCode] = useState<
    | RequestSyncPasswordResetErrorCode
    | ResetSyncPasswordErrorCode
    | ResetPasswordResponseLostErrorCode
    | null
  >(null);
  // The account has two-factor on: a current code makes the reset
  // immediate, an empty field leaves it held.
  const [forgotCodeVisible, setForgotCodeVisible] = useState(false);
  const [forgotCode, setForgotCode] = useState("");
  const [forgotHeld, setForgotHeld] =
    useState<PendingPasswordReset | null>(null);
  // A successful reset revokes every session, so this device is now signed out.
  // The screen surfaces an explicit "reconnect with your new password" notice
  // off this flag; without it the next security action would silently fail with
  // not_connected.
  const [forgotSignedOut, setForgotSignedOut] = useState(false);

  // A recovery-code regeneration revokes every session, this device's included
  // (an older self-hosted server keeps them). Set when the local session was
  // cleared, so the screen asks for a new sign-in once the code is
  // acknowledged.
  const [regenerateSignedOut, setRegenerateSignedOut] = useState(false);

  // Regenerate recovery code
  const [regeneratePassword, setRegeneratePassword] = useState("");
  const [regenerateCode, setRegenerateCode] = useState("");
  // Set when the server refused the rotation for a TOTP code, so the field
  // stays reachable even when the two-factor status could not be read.
  const [regenerateCodeDemanded, setRegenerateCodeDemanded] = useState(false);
  const [regenerateStatus, setRegenerateStatus] =
    useState<SyncAccountSecurityStatus>("idle");
  const [regenerateErrorCode, setRegenerateErrorCode] = useState<
    RegenerateSyncRecoveryCodeErrorCode | RegenerateResponseLostErrorCode | null
  >(null);

  // Shared reveal modal (used by reset-password and regenerate flows)
  const [revealedRecoveryCode, setRevealedRecoveryCode] = useState("");
  // True when the revealed code came from completing TOTP enrollment, which
  // silently replaced the code from registration or the last regeneration.
  const [revealedRecoveryCodeFromTOTP, setRevealedRecoveryCodeFromTOTP] =
    useState(false);
  // True when the revealed code came from a password change, which replaced
  // the previous code on the server.
  const [
    revealedRecoveryCodeFromPasswordChange,
    setRevealedRecoveryCodeFromPasswordChange,
  ] = useState(false);
  // True when the revealed code belongs to a held reset and is not valid yet.
  const [revealedRecoveryCodeHeld, setRevealedRecoveryCodeHeld] =
    useState(false);

  // Two-factor authentication (TOTP)
  const [totpMode, setTotpMode] =
    useState<SyncAccountSecurityTOTPMode>("enable");
  const [totpStage, setTotpStage] =
    useState<SyncAccountSecurityTOTPStage>("idle");
  const [totpEnrollPassword, setTotpEnrollPassword] = useState("");
  const [totpEnrollment, setTotpEnrollment] =
    useState<SyncTOTPEnrollmentStart | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState("");
  const [totpDisablePassword, setTotpDisablePassword] = useState("");
  const [totpDisableCode, setTotpDisableCode] = useState("");
  const [totpStatus, setTotpStatus] =
    useState<SyncAccountSecurityStatus>("idle");
  const [totpErrorCode, setTotpErrorCode] = useState<
    | StartTOTPEnrollmentErrorCode
    | VerifyTOTPEnrollmentErrorCode
    | DisableTOTPErrorCode
    | TOTPRecoveryCodeLostErrorCode
    | null
  >(null);

  // What the latest session read says waits; null or an older server's answer
  // clears it.
  const showWaiting = useCallback(
    (status: Awaited<ReturnType<typeof describeSyncAccountTwoFactor>>) => {
      setPendingReset(status?.pendingPasswordReset ?? null);
      setPendingDeletion(status?.pendingAccountDeletion ?? null);
    },
    [],
  );
  const loadAccount = useCallback(async () => {
    loadSequence.current += 1;
    const sequence = loadSequence.current;
    const session = readManagedEstablishCount();
    // A link can open this screen before any other load has given a token
    // stored by an earlier build its address.
    await readStoredSyncSession(storage, syncSecretStore).catch(() => undefined);
    const loaded = await storage.readSyncPreferencesRecord();
    if (sequence !== loadSequence.current) {
      return;
    }
    const shown = shownAccount.current;
    const serverChanged = shown !== null && !onSameServer(shown.preferences, loaded);
    if (serverChanged) {
      // The reset is sent to the server in the preferences, so what was typed
      // for, or issued by, the previous one must not reach this one.
      setForgotLogin("");
      setForgotRecoveryCode("");
      setForgotNewPassword("");
      setForgotResetToken("");
      setForgotResetTokenExpiresAt("");
      setForgotCode("");
      setForgotCodeVisible(false);
      setForgotErrorCode(null);
      setForgotHeld(null);
      setForgotStage("credentials");
      setForgotStatus("idle");
    }
    if (shown !== null && (serverChanged || shown.session !== session)) {
      // Read and typed for the previous session. On the same server the reset
      // form stays, as it names its own account. A revealed recovery code is
      // shown only once and always stays.
      setTwoFactorEnabled(null);
      setAccountLogin(null);
      showWaiting(null);
      setCancelResetPassword("");
      setCancelResetCode("");
      setCancelResetErrorCode(null);
      setCancelResetOutcome(null);
      setChangeCurrentPassword("");
      setChangeNewPassword("");
      setChangeCode("");
      setChangeCodeDemanded(false);
      setChangeErrorCode(null);
      setChangeStatus("idle");
      setForgotSignedOut(false);
      setRegeneratePassword("");
      setRegenerateCode("");
      setRegenerateCodeDemanded(false);
      setRegenerateErrorCode(null);
      setRegenerateSignedOut(false);
      setRegenerateStatus("idle");
      setTotpMode("enable");
      setTotpStage("idle");
      setTotpEnrollPassword("");
      setTotpEnrollment(null);
      setTotpVerifyCode("");
      setTotpDisablePassword("");
      setTotpDisableCode("");
      setTotpErrorCode(null);
      setTotpStatus("idle");
    }
    shownAccount.current = { session, preferences: loaded };
    setPreferences(loaded);
    setIsLoading(false);
    const status = await describeSyncAccountTwoFactor(syncSecretStore, loaded);
    if (sequence !== loadSequence.current) {
      return;
    }
    // An unreadable answer for a connected session changes nothing: it is no
    // evidence that a held reset or deletion is gone.
    if (status || loaded.setupStatus !== "connected") {
      setTwoFactorEnabled(status ? status.twoFactorEnabled : null);
      setAccountLogin(status ? status.accountLogin : null);
      showWaiting(status);
    }
    return status;
  }, [storage, syncSecretStore, showWaiting]);

  // A link can open another screen on top of this one, where another account
  // signs in, and come back to it.
  useFocusEffect(
    useCallback(() => {
      setSessionChanged(false);
      void loadAccount();
      return () => {
        loadSequence.current += 1;
      };
    }, [loadAccount]),
  );

  // Every action below runs under the stored session, so one stored since the
  // shown account was read ends the action before anything is sent.
  async function refuseForNewSession(): Promise<boolean> {
    if (checkingSession.current) {
      return true;
    }
    checkingSession.current = true;
    try {
      const stored = await storage.readSyncPreferencesRecord();
      const shown = shownAccount.current;
      if (
        shown?.session === readManagedEstablishCount() &&
        onSameServer(shown.preferences, stored)
      ) {
        setSessionChanged(false);
        return false;
      }
      setSessionChanged(true);
      await loadAccount();
      return true;
    } finally {
      checkingSession.current = false;
    }
  }

  // An answer can arrive after the screen moved to another server. The
  // preferences it returns, or a reset token it carries, would then send the
  // next request, with this account's secrets, to the wrong one.
  function stillShowsServerOf(sentWith: SyncPreferencesRecord): boolean {
    const shown = shownAccount.current;
    return shown !== null && onSameServer(shown.preferences, sentWith);
  }

  function adoptPreferences(
    sentWith: SyncPreferencesRecord,
    answered: SyncPreferencesRecord,
  ) {
    if (stillShowsServerOf(sentWith)) {
      setPreferences(answered);
    }
  }

  // Ovumcy Cloud takes no code on this route, so the field is self-hosted only.
  const changeCodeVisible =
    preferences !== null &&
    preferences.mode !== "managed" &&
    (twoFactorEnabled === true || changeCodeDemanded);

  async function handleChangePassword() {
    if (!preferences || (await refuseForNewSession())) {
      return;
    }
    setChangeErrorCode(null);
    setChangeStatus("submitting");
    const sessionEpoch = readManagedEstablishCount();
    const result = await changeSyncAccountPassword(
      syncSecretStore,
      preferences,
      changeCodeVisible
        ? {
            currentPassword: changeCurrentPassword,
            newPassword: changeNewPassword,
            code: changeCode,
          }
        : {
            currentPassword: changeCurrentPassword,
            newPassword: changeNewPassword,
          },
      createClientOfScreen,
      createCloudClientOfScreen,
    );
    // The old password is refused after a change that went through unseen.
    const wasChangedUnseen =
      mayChangeBeDone.current &&
      !result.ok &&
      result.errorCode === "invalid_current_password";
    if (result.ok) {
      mayChangeBeDone.current = false;
      setChangeStatus("success");
      // The server voids a held reset on any credential change.
      dropPendingReset(sessionEpoch, Boolean(result.recoveryCode));
      setChangeCurrentPassword("");
      setChangeNewPassword("");
      setChangeCode("");
      if (result.recoveryCode) {
        setRevealedRecoveryCode(result.recoveryCode);
        setRevealedRecoveryCodeFromTOTP(false);
        setRevealedRecoveryCodeFromPasswordChange(true);
        setRevealedRecoveryCodeHeld(false);
      }
      return;
    }
    if (result.errorCode === "proof_expired" && !result.notSent) {
      mayChangeBeDone.current = true;
    }
    if (
      result.errorCode === "totp_invalid_code" ||
      result.errorCode === "totp_replayed"
    ) {
      setChangeCodeDemanded(true);
      setChangeCode("");
    }
    // No code was sent, so the server is asking for one, not judging one.
    setChangeErrorCode(
      result.errorCode === "totp_invalid_code" && !changeCodeVisible
        ? "totp_code_required"
        : wasChangedUnseen ||
            (!result.notSent && CHANGE_PASSWORD_RESPONSE_MAY_BE_LOST_CODES.has(result.errorCode))
          ? preferences.mode === "managed"
            ? "managed_change_password_response_lost"
            : "change_password_response_lost"
          : result.errorCode,
    );
    setChangeStatus("idle");
  }

  async function handleRequestReset() {
    if (!preferences) {
      return;
    }
    setForgotErrorCode(null);
    setForgotStatus("submitting");
    const result = await requestSyncPasswordReset(preferences, {
      login: forgotLogin,
      recoveryCode: forgotRecoveryCode,
    });
    if (!stillShowsServerOf(preferences)) {
      return;
    }
    if (result.ok) {
      mayResetBeDone.current = false;
      setForgotResetToken(result.resetToken);
      setForgotResetTokenExpiresAt(result.resetTokenExpiresAt);
      setForgotCodeVisible(result.totpRequiredForImmediateReset === true);
      setForgotCode("");
      setForgotStage("new_password");
      setForgotStatus("idle");
      setForgotRecoveryCode("");
    } else {
      setForgotErrorCode(result.errorCode);
      setForgotStatus("idle");
    }
  }

  async function handleSubmitResetPassword() {
    if (!preferences) {
      return;
    }
    const sessionEpoch = readManagedEstablishCount();
    setForgotErrorCode(null);
    setForgotStatus("submitting");
    const result = await resetSyncAccountPassword(
      storage,
      syncSecretStore,
      preferences,
      {
        login: forgotLogin,
        resetToken: forgotResetToken,
        newPassword: forgotNewPassword,
        ...(forgotCodeVisible && forgotCode.trim().length > 0
          ? { code: forgotCode }
          : {}),
      },
      createClientOfScreen,
      createCloudClientOfScreen,
    );
    if (result.ok) {
      adoptPreferences(preferences, result.preferences);
      setRevealedRecoveryCode(result.recoveryCode);
      setRevealedRecoveryCodeFromTOTP(false);
      setRevealedRecoveryCodeFromPasswordChange(false);
      setRevealedRecoveryCodeHeld(result.pending !== undefined);
      setForgotHeld(result.pending ?? null);
      setForgotCode("");
      setForgotCodeVisible(false);
      setForgotStage(result.pending ? "held" : "completed");
      setForgotStatus("success");
      setForgotSignedOut(result.signedOut);
      // A revoked session's invite goes even when its local clear failed.
      if (result.signedOut || result.sessionRevoked) {
        clearManagedPartnerInviteToken();
      }
      setForgotResetToken("");
      setForgotResetTokenExpiresAt("");
      setForgotNewPassword("");
      setForgotLogin("");
      if (result.signedOut || result.sessionRevoked) {
        showWaiting(null);
      } else if (readManagedEstablishCount() === sessionEpoch) {
        // The form may have named this account: its held reset was replaced.
        // A session stored since is not read: its token may be another server's.
        const status = await describeSyncAccountTwoFactor(
          syncSecretStore,
          result.preferences,
        ).catch(() => null);
        if (status) {
          showWaiting(status);
        }
      }
    } else {
      const isAnswerLost =
        !result.notSent && RESET_PASSWORD_RESPONSE_MAY_BE_LOST_CODES.has(result.errorCode);
      if (isAnswerLost || result.errorCode === "proof_expired") {
        mayResetBeDone.current = true;
      }
      // A reset token works once, so one refused after an unsettled try was most
      // likely spent by that try.
      const wasSpentUnseen =
        result.errorCode === "invalid_reset_token" && mayResetBeDone.current;
      setForgotErrorCode(
        isAnswerLost || wasSpentUnseen ? "reset_password_response_lost" : result.errorCode,
      );
      setForgotStatus("idle");
    }
  }

  function handleCancelForgot() {
    setForgotStage("credentials");
    setForgotHeld(null);
    setForgotResetToken("");
    setForgotResetTokenExpiresAt("");
    setForgotNewPassword("");
    setForgotCode("");
    setForgotCodeVisible(false);
    setForgotErrorCode(null);
    setForgotStatus("idle");
    setForgotSignedOut(false);
  }

  // The signed-in account's held reset and deletion are gone: any credential
  // change ends both. The forgot card follows only if it shows that same reset:
  // the form may have named another account. Unless the recovery code was
  // replaced too, whoever holds it can ask again. `sessionEpoch` is read before
  // the change was sent: what waits on an account signed in since stays.
  function dropPendingReset(sessionEpoch: number, recoveryCodeReplaced: boolean) {
    if (readManagedEstablishCount() !== sessionEpoch) {
      return;
    }
    const waited = waitingKind(pendingReset, pendingDeletion);
    showWaiting(null);
    setCancelResetPassword("");
    setCancelResetCode("");
    setCancelResetErrorCode(null);
    if (recoveryCodeReplaced) {
      setCancelResetOutcome(null);
    } else if (waited) {
      setCancelResetOutcomeKind(waited);
      setCancelResetOutcome("voided_old_code");
    }
    if (
      pendingReset &&
      forgotHeld &&
      instantOf(pendingReset) === instantOf(forgotHeld)
    ) {
      handleCancelForgot();
    }
  }

  async function handleCancelPendingReset() {
    if (!preferences || cancelResetSubmitting || (await refuseForNewSession())) {
      return;
    }
    setCancelResetErrorCode(null);
    setCancelResetSubmitting(true);
    const waited = waitingKind(pendingReset, pendingDeletion) ?? "reset";
    const sessionEpoch = readManagedEstablishCount();
    const result = await cancelPendingPasswordReset(
      storage,
      syncSecretStore,
      preferences,
      { currentPassword: cancelResetPassword, code: cancelResetCode },
      createClientOfScreen,
      createCloudClientOfScreen,
    );
    setCancelResetSubmitting(false);
    // Shown only once, so it is revealed whoever is signed in by now.
    if (result.ok && result.recoveryCode !== null) {
      setRevealedRecoveryCode(result.recoveryCode);
      setRevealedRecoveryCodeFromTOTP(false);
      setRevealedRecoveryCodeFromPasswordChange(false);
      setRevealedRecoveryCodeHeld(false);
    }
    if (readManagedEstablishCount() !== sessionEpoch) {
      // The answer speaks of an account that is no longer the one shown.
      await loadAccount().catch(() => undefined);
      return;
    }
    if (result.ok) {
      adoptPreferences(preferences, result.preferences);
      dropPendingReset(sessionEpoch, true);
      setCancelResetOutcomeKind(waited);
      setCancelResetOutcome(
        result.recoveryCode !== null
          ? "cancelled_new_code"
          : result.signedOut || result.sessionRevoked
            ? "cancelled_signed_out"
            : "cancelled",
      );
      if (result.signedOut || result.sessionRevoked) {
        clearManagedPartnerInviteToken();
        setTwoFactorEnabled(null);
        setAccountLogin(null);
      }
      return;
    }
    if (result.errorCode === "no_pending_password_reset") {
      dropPendingReset(sessionEpoch, false);
      setCancelResetOutcomeKind(waited);
      setCancelResetOutcome("nothing_pending");
      return;
    }
    if (
      result.errorCode === "totp_invalid_code" ||
      result.errorCode === "totp_replayed"
    ) {
      setCancelResetCode("");
    }
    setCancelResetErrorCode(result.errorCode);
  }

  // After an answer that was lost: read the account again. A cancel that went
  // through ended this session, so a session that is over asks for a sign-in.
  // Any other failed read leaves the warning and its "not known" message.
  async function handleLookAgain() {
    const waited = waitingKind(pendingReset, pendingDeletion);
    if (
      !preferences ||
      !waited ||
      cancelResetSubmitting ||
      (await refuseForNewSession())
    ) {
      return;
    }
    const sessionEpoch = readManagedEstablishCount();
    setCancelResetSubmitting(true);
    const status = await loadAccount().catch(() => null);
    const isOver =
      !status &&
      (await isSyncSessionOver(
        syncSecretStore,
        preferences,
        createClientOfScreen,
      ).catch(() => false));
    setCancelResetSubmitting(false);
    if (readManagedEstablishCount() !== sessionEpoch) {
      // What was read may belong to either account.
      await loadAccount().catch(() => undefined);
      return;
    }
    if (isOver) {
      // The load hides what waits once the device counts as signed out, but
      // nothing has said that it is gone.
      setPendingReset(pendingReset);
      setPendingDeletion(pendingDeletion);
      setCancelResetErrorCode("unauthorized");
      return;
    }
    if (!status) {
      return;
    }
    setCancelResetErrorCode(null);
    if (!status.pendingPasswordReset && !status.pendingAccountDeletion) {
      dropPendingReset(sessionEpoch, false);
      setCancelResetOutcomeKind(waited);
      setCancelResetOutcome("nothing_pending");
    }
  }

  const regenerateCodeVisible =
    preferences !== null &&
    (twoFactorEnabled === true || regenerateCodeDemanded);

  async function handleRegenerate() {
    if (!preferences || (await refuseForNewSession())) {
      return;
    }
    setRegenerateErrorCode(null);
    setRegenerateSignedOut(false);
    setRegenerateStatus("submitting");
    const sessionEpoch = readManagedEstablishCount();
    const result = await regenerateSyncAccountRecoveryCode(
      storage,
      syncSecretStore,
      preferences,
      regenerateCodeVisible
        ? { currentPassword: regeneratePassword, code: regenerateCode }
        : { currentPassword: regeneratePassword },
      createClientOfScreen,
      createCloudClientOfScreen,
    );
    if (result.ok) {
      // The code is revealed first; the sign-out notice shows once it is
      // acknowledged.
      adoptPreferences(preferences, result.preferences);
      setRevealedRecoveryCode(result.recoveryCode);
      setRevealedRecoveryCodeFromTOTP(false);
      setRevealedRecoveryCodeFromPasswordChange(false);
      setRevealedRecoveryCodeHeld(false);
      dropPendingReset(sessionEpoch, true);
      setRegenerateSignedOut(result.signedOut);
      // A revoked session's invite goes even when its local clear failed.
      if (result.signedOut || result.sessionRevoked) {
        clearManagedPartnerInviteToken();
      }
      setRegenerateStatus("success");
      setRegeneratePassword("");
      setRegenerateCode("");
      // Only now that the code is on the screen: this asks the server.
      const ended = await result.endRevokedSession?.();
      if (ended) {
        adoptPreferences(preferences, ended.preferences);
        setRegenerateSignedOut(ended.signedOut);
        if (ended.signedOut || ended.sessionRevoked) {
          clearManagedPartnerInviteToken();
        }
      }
    } else {
      if (
        result.errorCode === "totp_invalid_code" ||
        result.errorCode === "totp_replayed"
      ) {
        setRegenerateCodeDemanded(true);
      }
      // No code was sent, so the server is asking for one, not judging one.
      setRegenerateErrorCode(
        result.errorCode === "totp_invalid_code" && !regenerateCodeVisible
          ? "totp_code_required"
          : !result.notSent && REGENERATE_RESPONSE_MAY_BE_LOST_CODES.has(result.errorCode)
            ? "regenerate_response_lost"
            : result.errorCode,
      );
      setRegenerateStatus("idle");
    }
  }

  function handleTOTPModeChange(nextMode: SyncAccountSecurityTOTPMode) {
    setTotpMode(nextMode);
    setTotpErrorCode(null);
    setTotpStatus("idle");
    setTotpStage("idle");
    setTotpEnrollment(null);
    setTotpEnrollPassword("");
    setTotpVerifyCode("");
    setTotpDisablePassword("");
    setTotpDisableCode("");
  }

  async function handleStartTOTPEnrollment() {
    if (!preferences || (await refuseForNewSession())) {
      return;
    }
    setTotpErrorCode(null);
    setTotpStatus("submitting");
    const result = await startTOTPEnrollment(
      syncSecretStore,
      preferences,
      { currentPassword: totpEnrollPassword },
      createClientOfScreen,
      createCloudClientOfScreen,
    );
    if (!result.ok) {
      setTotpErrorCode(result.errorCode);
      setTotpStatus("idle");
      return;
    }
    setTotpEnrollment(result.enrollment);
    setTotpStage("enrolling");
    setTotpStatus("idle");
    setTotpEnrollPassword("");
  }

  async function handleVerifyTOTPEnrollment() {
    if (!preferences || (await refuseForNewSession())) {
      return;
    }
    setTotpErrorCode(null);
    setTotpStatus("submitting");
    const result = await verifyTOTPEnrollment(syncSecretStore, preferences, {
      code: totpVerifyCode,
    });
    if (!result.ok) {
      setTotpErrorCode(result.errorCode);
      if (result.errorCode === "totp_enrollment_not_started") {
        setTotpStatus("idle");
        setTotpStage("idle");
        setTotpEnrollment(null);
        setTotpVerifyCode("");
        return;
      }
      // Both servers enable 2FA and rotate the recovery code before they
      // answer, so a lost or unreadable response can leave the account with a
      // code this device never saw.
      if (RESPONSE_MAY_BE_LOST_CODES.has(result.errorCode)) {
        const status = await describeSyncAccountTwoFactor(
          syncSecretStore,
          preferences,
        );
        if (status?.twoFactorEnabled) {
          setTwoFactorEnabled(true);
          setTotpErrorCode("totp_recovery_code_lost");
          setTotpStage("idle");
          setTotpEnrollment(null);
          setTotpVerifyCode("");
        }
      }
      // Stays "submitting" through the re-check so verify cannot be re-sent.
      setTotpStatus("idle");
      return;
    }
    setTotpStage("completed");
    setTotpStatus("success");
    setTotpVerifyCode("");
    setTotpEnrollment(null);
    if (result.recoveryCode) {
      setRevealedRecoveryCode(result.recoveryCode);
      setRevealedRecoveryCodeFromTOTP(true);
      setRevealedRecoveryCodeFromPasswordChange(false);
      setRevealedRecoveryCodeHeld(false);
    }
    const status = await describeSyncAccountTwoFactor(syncSecretStore, preferences);
    setTwoFactorEnabled(status ? status.twoFactorEnabled : twoFactorEnabled);
  }

  async function handleDisableTOTP() {
    if (!preferences || (await refuseForNewSession())) {
      return;
    }
    setTotpErrorCode(null);
    setTotpStatus("submitting");
    const sessionEpoch = readManagedEstablishCount();
    const result = await disableTOTP(
      syncSecretStore,
      preferences,
      { currentPassword: totpDisablePassword, code: totpDisableCode },
      createClientOfScreen,
      createCloudClientOfScreen,
    );
    if (!result.ok) {
      setTotpErrorCode(result.errorCode);
      if (result.errorCode === "totp_already_disabled") {
        setTotpMode("enable");
        setTotpDisablePassword("");
        setTotpDisableCode("");
        setRegenerateCodeDemanded(false);
        setChangeCodeDemanded(false);
        const status = await describeSyncAccountTwoFactor(
          syncSecretStore,
          preferences,
        );
        setTwoFactorEnabled(status ? status.twoFactorEnabled : false);
      }
      setTotpStatus("idle");
      return;
    }
    // Both servers revoke every session of the account on disable, this
    // device's included, so the local session goes with them.
    let standingTwoFactor: boolean | null = false;
    let standingPreferences: SyncPreferencesRecord | null = null;
    dropPendingReset(sessionEpoch, false);
    try {
      const signedOut = await clearLocalSyncSessionSince(
        storage,
        syncSecretStore,
        preferences,
        sessionEpoch,
      );
      if (signedOut.cleared) {
        // As on a sign-out: a buffered invite must not be redeemed under the
        // next account on this device.
        clearManagedPartnerInviteToken();
      } else {
        standingPreferences = signedOut.preferences;
      }
      adoptPreferences(preferences, signedOut.preferences);
    } catch {
      // Two-factor is already off on the server; the stale session fails its
      // next call and is cleared there. The invite goes now, whatever the
      // clear left.
      clearManagedPartnerInviteToken();
    }
    if (standingPreferences) {
      // A session established since stands, possibly of another account:
      // its own two-factor status is shown, not the disabled one's.
      const status = await describeSyncAccountTwoFactor(
        syncSecretStore,
        standingPreferences,
      ).catch(() => null);
      standingTwoFactor = status ? status.twoFactorEnabled : null;
      setAccountLogin(status ? status.accountLogin : null);
      showWaiting(status);
    }
    setTotpStage("completed");
    setTotpStatus("success");
    setTotpDisablePassword("");
    setTotpDisableCode("");
    setRegenerateCodeDemanded(false);
    setChangeCodeDemanded(false);
    setTwoFactorEnabled(standingTwoFactor);
  }

  function handleCancelTOTPEnrollment() {
    setTotpStage("idle");
    setTotpEnrollment(null);
    setTotpVerifyCode("");
    setTotpErrorCode(null);
    setTotpStatus("idle");
  }

  function handleAcknowledgeRecoveryCode() {
    setRevealedRecoveryCode("");
    setRevealedRecoveryCodeFromTOTP(false);
    setRevealedRecoveryCodeFromPasswordChange(false);
    setRevealedRecoveryCodeHeld(false);
    // After acknowledging a regenerate-issued code, the success flag stays
    // long enough to show a confirmation banner if the screen still wants it;
    // we reset it explicitly so the form is ready for further changes.
    if (regenerateStatus === "success") {
      setRegenerateStatus("idle");
    }
  }

  return {
    isLoading,
    preferences,
    sessionChanged,

    // held reset waiting on the signed-in account
    pendingReset,
    cancelResetPassword,
    setCancelResetPassword: clearRateLimitOnEdit(
      setCancelResetPassword,
      setCancelResetErrorCode,
    ),
    cancelResetCode,
    setCancelResetCode: clearRateLimitOnEdit(
      setCancelResetCode,
      setCancelResetErrorCode,
    ),
    cancelResetSubmitting,
    cancelResetErrorCode,
    cancelResetOutcome,
    cancelResetOutcomeKind,
    pendingDeletion,
    handleLookAgain,
    handleCancelPendingReset,

    forgotCodeVisible,
    forgotCode,
    setForgotCode: clearRateLimitOnEdit(setForgotCode, setForgotErrorCode),
    forgotHeld,
    revealedRecoveryCodeHeld,

    // change password
    changeCurrentPassword,
    setChangeCurrentPassword: clearRateLimitOnEdit(
      setChangeCurrentPassword,
      setChangeErrorCode,
    ),
    changeNewPassword,
    setChangeNewPassword: clearRateLimitOnEdit(
      setChangeNewPassword,
      setChangeErrorCode,
    ),
    changeCode,
    setChangeCode: clearRateLimitOnEdit(setChangeCode, setChangeErrorCode),
    changeCodeVisible,
    changeStatus,
    changeErrorCode,
    handleChangePassword,

    // forgot password
    forgotLogin,
    setForgotLogin: clearRateLimitOnEdit(setForgotLogin, setForgotErrorCode),
    forgotRecoveryCode,
    setForgotRecoveryCode: clearRateLimitOnEdit(
      setForgotRecoveryCode,
      setForgotErrorCode,
    ),
    forgotNewPassword,
    setForgotNewPassword: clearRateLimitOnEdit(
      setForgotNewPassword,
      setForgotErrorCode,
    ),
    forgotStage,
    forgotStatus,
    forgotErrorCode,
    forgotSignedOut,
    forgotResetTokenExpiresAt,
    handleRequestReset,
    handleSubmitResetPassword,
    handleCancelForgot,

    // regenerate
    regenerateSignedOut,
    regeneratePassword,
    setRegeneratePassword: clearRateLimitOnEdit(
      setRegeneratePassword,
      setRegenerateErrorCode,
    ),
    regenerateCode,
    setRegenerateCode: clearRateLimitOnEdit(
      setRegenerateCode,
      setRegenerateErrorCode,
    ),
    regenerateCodeVisible,
    regenerateStatus,
    regenerateErrorCode,
    handleRegenerate,

    // reveal
    revealedRecoveryCode,
    revealedRecoveryCodeFromTOTP,
    revealedRecoveryCodeFromPasswordChange,
    handleAcknowledgeRecoveryCode,

    // account identity
    accountLogin,
    isManaged: preferences?.mode === "managed",

    // two-factor
    twoFactorEnabled,
    totpMode,
    handleTOTPModeChange,
    totpStage,
    totpEnrollPassword,
    setTotpEnrollPassword: clearRateLimitOnEdit(
      setTotpEnrollPassword,
      setTotpErrorCode,
    ),
    totpEnrollment,
    totpVerifyCode,
    setTotpVerifyCode: clearRateLimitOnEdit(setTotpVerifyCode, setTotpErrorCode),
    totpDisablePassword,
    setTotpDisablePassword: clearRateLimitOnEdit(
      setTotpDisablePassword,
      setTotpErrorCode,
    ),
    totpDisableCode,
    setTotpDisableCode: clearRateLimitOnEdit(
      setTotpDisableCode,
      setTotpErrorCode,
    ),
    totpStatus,
    totpErrorCode,
    handleStartTOTPEnrollment,
    handleVerifyTOTPEnrollment,
    handleDisableTOTP,
    handleCancelTOTPEnrollment,
  };
}

function instantOf(reset: PendingPasswordReset): number {
  return new Date(reset.effectiveAt ?? 0).getTime();
}
