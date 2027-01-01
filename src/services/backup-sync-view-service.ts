import { formatSettingsLastSync } from "./settings-view-service";
import type { DeviceCopy } from "../i18n/device-copy";
import {
  supportsInlineSyncAccountAuth,
  type SyncCapabilityDocument,
  type SyncDeviceRecord,
  type SyncPreferencesRecord,
} from "../sync/sync-contract";
import type { SyncDeviceManagementErrorCode } from "../sync/sync-client-service";
import { isNewPasswordErrorCode } from "../sync/new-password-check";
import { isSyncProofErrorCode, SYNC_PROOF_ERROR_CODES } from "../sync/sync-proof-error";
import { shownDeviceLabel } from "../sync/sync-wire-device-label";
import type { ManagedCloudActiveSubscription } from "../sync/managed-cloud-api-client";
import type {
  LoadedSettingsState,
  SettingsViewData,
} from "./settings-view-service";

export type BackupSyncErrorScope =
  "local" | "account" | "sync" | "delete_account";

export type BackupSyncErrorPresentation = {
  accountMessage: string;
  deleteAccountMessage: string;
  deviceLabelMessage: string;
  endpointMessage: string;
  localMessage: string;
  loginMessage: string;
  passwordMessage: string;
  recoveryPhraseMessage: string;
  syncMessage: string;
};

export type BackupSyncSetupPresentation = {
  accountActionButtonsDisabled: boolean;
  accountActionsDisabled: boolean;
  accountStepTitle: string;
  actionLabel: string;
  // Set when the recovery action is disabled for a managed device with no
  // rollback floor (`shouldBlockManagedRecoveryAction`).
  actionBlockedHint: string | null;
  canShowSyncActions: boolean;
  endpointSummary: string;
  // guidanceMessage names the single next action (or current blocker) the owner
  // must resolve, so the screen never leaves them guessing why sync is locked.
  // It is one of the already-localized account strings, picked from the same
  // state inputs the steps use. guidanceComplete is true once backup is usable.
  guidanceComplete: boolean;
  guidanceMessage: string;
  guidanceStepNumber: number;
  hasManagedPlan: boolean;
  // A live billing answer said this signed-in account has no plan; false on a
  // failed or offline check, and on a Google Play account hold, so a
  // subscriber is never offered a second one.
  planConfirmedInactive: boolean;
  isManaged: boolean;
  // Why managed sync actions are locked for a signed-in account, or null when
  // they are not locked (`resolveManagedSyncBlockedMessage`).
  managedSyncBlockedMessage: string | null;
  lastSyncValue: string;
  localStepTitle: string;
  planMessage: string;
  // planCountdownMessage is the trial/subscription day countdown shown under the
  // plan banner, or "" when there is no managed subscription to count down
  // or a Google Play payment problem says it instead.
  planCountdownMessage: string;
  planStepTitle: string;
  storePlanManagement: StorePlanManagement;
  // Set exactly when storePlanManagement is "fix_payment".
  playPaymentProblem: PlayPaymentProblem | null;
  selectedModeLabel: string;
  shouldShowDisconnectOnly: boolean;
  shouldShowEndpointSummary: boolean;
  // shouldShowPrepareAction gates the local-step "create/regenerate recovery
  // phrase" affordance. False for a guest session (isGuestPartnerAccount):
  // guest accept already silently created local secrets purely to satisfy
  // the storage contract, so hasStoredSyncSecrets is true and this control
  // would otherwise render as REGENERATE and hand a guest a real, freshly
  // generated recovery phrase — contradicting docs/sync-trust-model.md's
  // "Guests never see a recovery phrase" invariant. See also the
  // defense-in-depth refusal in sync-setup-service.prepareSyncSetup.
  shouldShowPrepareAction: boolean;
  supportsInlineAccountAuth: boolean;
  syncStepTitle: string;
};

export function areSyncPreferencesEqual(
  left: SyncPreferencesRecord,
  right: SyncPreferencesRecord,
): boolean {
  return (
    left.mode === right.mode &&
    left.endpointInput === right.endpointInput &&
    left.normalizedEndpoint === right.normalizedEndpoint &&
    left.deviceLabel === right.deviceLabel &&
    left.setupStatus === right.setupStatus &&
    left.preparedAt === right.preparedAt &&
    left.lastRemoteGeneration === right.lastRemoteGeneration &&
    left.lastSyncedAt === right.lastSyncedAt &&
    left.guestSessionExpiresAt === right.guestSessionExpiresAt &&
    left.guestSessionRenewable === right.guestSessionRenewable
  );
}

// isGuestPartnerAccount is the single source of truth for "is this device's
// managed session a guest-partner one" — see
// SyncPreferencesRecord.guestSessionExpiresAt for why presence alone is a
// safe and sufficient marker (it is set only by persistGuestPartnerSession
// and cleared by every path that establishes or ends a non-guest session).
// Checks for a non-empty string rather than `!== null`: a record that never
// passed through the storage-layer normalizers (an older cached fixture, a
// hand-built test object, a pre-#118 persisted blob read some other way)
// can carry `undefined` here instead of `null`, and `undefined !== null` is
// true in JS — a strict-null check would misread that as guest mode.
export function isGuestPartnerAccount(
  preferences: SyncPreferencesRecord,
): boolean {
  return (
    typeof preferences.guestSessionExpiresAt === "string" &&
    preferences.guestSessionExpiresAt.length > 0
  );
}

// A connected managed account keeps its master key and rotates only the phrase
// that wraps it (PUT /account/recovery-key): a fresh local key would leave the
// backup under a key no stored package opens, and the managed sync host
// refuses a different package anyway (`managed_recovery_key_overwrite`).
// Rotation also needs proof that the local key opens this account's backup:
// a rollback floor, which only an upload or restore under this key raises and
// every sign-in to another account resets. A device signed in without phrase
// recovery has none, so its recovery action stays local and the remote
// package is never replaced.
export function shouldRotateManagedRecoveryPhrase(input: {
  hasStoredSyncSecrets: boolean;
  hasSyncSession: boolean;
  preferences: SyncPreferencesRecord;
}): boolean {
  return (
    input.hasStoredSyncSecrets &&
    input.hasSyncSession &&
    input.preferences.mode === "managed" &&
    !isGuestPartnerAccount(input.preferences) &&
    typeof input.preferences.lastRemoteGeneration === "number"
  );
}

// The same managed account without a floor: a regenerated local key would be
// refused by the managed sync host on the next upload, and rotation has no
// proof yet that the local key opens the backup. The recovery action stays
// disabled until an upload or restore raises the floor.
export function shouldBlockManagedRecoveryAction(input: {
  hasStoredSyncSecrets: boolean;
  hasSyncSession: boolean;
  preferences: SyncPreferencesRecord;
}): boolean {
  return (
    input.hasStoredSyncSecrets &&
    input.hasSyncSession &&
    input.preferences.mode === "managed" &&
    !isGuestPartnerAccount(input.preferences) &&
    typeof input.preferences.lastRemoteGeneration !== "number"
  );
}

const GUEST_SESSION_EXPIRY_NUDGE_THRESHOLD_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// resolveGuestSessionExpiryNudgeDays reduces the guest session's expiry
// timestamp plus the current time into a whole-day countdown the UI can
// render as a nudge, or null when no nudge should show: not a guest session,
// a session that renews itself, an unparseable timestamp, already expired
// (the nudge is moot once the session is dead — the natural "unauthorized"
// error path on the next attempt already communicates that), or still
// further than the threshold out. Days remaining rounds UP, matching
// describeSubscriptionCountdown's convention (a session expiring in 2h still
// reads as "1 day left").
//
// A renewable guest session gets no countdown at all. Its stored deadline is
// the refresh token's, which slides forward on every use, so a date named
// here would be one the device has already moved past needing — and naming a
// wrong date is worse than naming none. The standing "create an account"
// affordance stays visible either way; only the deadline is withheld.
export function resolveGuestSessionExpiryNudgeDays(
  guestSessionExpiresAt: string | null,
  nowISO: string,
  guestSessionRenewable: boolean = false,
): number | null {
  if (!guestSessionExpiresAt || guestSessionRenewable) {
    return null;
  }

  const expiresAtMs = Date.parse(guestSessionExpiresAt);
  const nowMs = Date.parse(nowISO);
  if (Number.isNaN(expiresAtMs) || Number.isNaN(nowMs)) {
    return null;
  }

  const remainingMs = expiresAtMs - nowMs;
  if (remainingMs <= 0) {
    return null;
  }

  const daysRemaining = Math.ceil(remainingMs / MS_PER_DAY);
  return daysRemaining <= GUEST_SESSION_EXPIRY_NUDGE_THRESHOLD_DAYS
    ? daysRemaining
    : null;
}

export function buildBackupSyncDirtyState(
  state: LoadedSettingsState | null,
): boolean {
  return state
    ? !areSyncPreferencesEqual(
        state.syncPreferences,
        state.savedSyncPreferences,
      )
    : false;
}

// Whether both states hold the same stored connection, sign-in included.
export function hasSameSyncTarget(
  left: LoadedSettingsState,
  right: LoadedSettingsState,
): boolean {
  const before = left.savedSyncPreferences;
  const after = right.savedSyncPreferences;
  return (
    left.hasSyncSession === right.hasSyncSession &&
    before.mode === after.mode &&
    before.endpointInput === after.endpointInput &&
    before.deviceLabel === after.deviceLabel
  );
}

// A reload under a server address or device name that is typed and not saved yet
// keeps them, unless the stored connection is another one by now.
export function keepUnsavedSyncDraft(
  shown: LoadedSettingsState | null,
  loaded: LoadedSettingsState,
): LoadedSettingsState {
  if (!shown || !hasSameSyncTarget(shown, loaded)) {
    return loaded;
  }
  const { mode, endpointInput, deviceLabel } = shown.syncPreferences;
  return {
    ...loaded,
    syncPreferences: { ...loaded.syncPreferences, mode, endpointInput, deviceLabel },
  };
}

export function revertBackupSyncDraftState(
  state: LoadedSettingsState,
): LoadedSettingsState {
  return {
    ...state,
    syncPreferences: state.savedSyncPreferences,
  };
}

export function buildBackupSyncSetupPresentation({
  activeSubscription = null,
  hasStoredSyncSecrets,
  hasSyncSession,
  isAuthenticating,
  isPreparing,
  isRecovering,
  isRestoring,
  isSyncing,
  locale,
  managedPlanStatus,
  managedRecoveryRotationLabel = null,
  managedRecoveryBlockedHint = null,
  notSetLabel,
  preferences,
  subscriptionCountdownMessage = "",
  subscriptionDaysRemaining = null,
  syncCapabilities,
  viewData,
}: {
  // Set when the recovery action rotates the managed phrase instead of
  // regenerating local keys (`shouldRotateManagedRecoveryPhrase`).
  managedRecoveryRotationLabel?: string | null;
  // Set when `shouldBlockManagedRecoveryAction` holds.
  managedRecoveryBlockedHint?: string | null;
  activeSubscription?: ManagedCloudActiveSubscription | null;
  hasStoredSyncSecrets: boolean;
  hasSyncSession: boolean;
  isAuthenticating: boolean;
  isPreparing: boolean;
  isRecovering: boolean;
  isRestoring: boolean;
  isSyncing: boolean;
  locale?: string;
  managedPlanStatus: ManagedPlanStatus;
  notSetLabel: string;
  preferences: SyncPreferencesRecord;
  subscriptionCountdownMessage?: string;
  // The countdown's whole days left in the subscription's period.
  subscriptionDaysRemaining?: number | null;
  syncCapabilities: SyncCapabilityDocument | null;
  viewData: SettingsViewData["account"];
}): BackupSyncSetupPresentation {
  const isManaged = preferences.mode === "managed";
  const supportsInlineAccountAuth = supportsInlineSyncAccountAuth(
    preferences.mode,
  );
  const hasManagedPlan = isManaged && managedPlanStatus === "active";
  const storePlanManagement = resolveStorePlanManagement(
    isManaged && hasSyncSession,
    managedPlanStatus,
    activeSubscription,
  );
  const playPaymentProblem =
    storePlanManagement === "fix_payment" && activeSubscription
      ? resolvePlayPaymentProblem(
          activeSubscription.status,
          managedPlanStatus,
          subscriptionDaysRemaining,
        )
      : null;
  // Managed sync follows the server's `sync_allowed` alone, not the plan
  // status; capabilities that are missing or failed to load keep it locked.
  const syncEnabled = isManaged
    ? syncCapabilities?.syncEnabled === true
    : syncCapabilities?.syncEnabled !== false;
  const managedSyncBlockedMessage =
    isManaged && hasSyncSession && !syncEnabled
      ? resolveManagedSyncBlockedMessage(
          managedPlanStatus,
          syncCapabilities,
          viewData,
        )
      : null;
  const accountActionsDisabled =
    isPreparing || isAuthenticating || isRecovering || isRestoring || isSyncing;
  const canShowSyncActions =
    hasStoredSyncSecrets && hasSyncSession && syncEnabled;
  const selectedModeLabel =
    viewData.modeOptions.find((option) => option.value === preferences.mode)
      ?.label ?? preferences.mode;
  const endpointSummary =
    preferences.mode === "managed"
      ? selectedModeLabel
      : preferences.endpointInput.trim() || notSetLabel;

  let planMessage = viewData.planSignInFirst;
  if (isManaged && hasSyncSession) {
    if (managedPlanStatus === "unknown") {
      planMessage = viewData.planCheckFailed;
    } else if (managedPlanStatus === "active") {
      planMessage = viewData.planActive;
    } else {
      planMessage = viewData.planInactive;
    }
  }

  const syncStepNumber = isManaged ? 4 : 3;
  let guidanceComplete = false;
  let guidanceMessage: string;
  let guidanceStepNumber: number;
  if (!hasStoredSyncSecrets) {
    guidanceStepNumber = 1;
    guidanceMessage = viewData.errors.syncNotPrepared;
  } else if (!hasSyncSession) {
    guidanceStepNumber = 2;
    guidanceMessage = isManaged
      ? viewData.accountStepHintManaged
      : viewData.accountStepHintSelfHosted;
  } else if (managedSyncBlockedMessage !== null) {
    guidanceStepNumber = 3;
    guidanceMessage = managedSyncBlockedMessage;
  } else if (canShowSyncActions) {
    guidanceStepNumber = syncStepNumber;
    guidanceMessage = viewData.status.connected;
    guidanceComplete = true;
  } else {
    guidanceStepNumber = syncStepNumber;
    guidanceMessage = viewData.status.connected;
  }

  return {
    guidanceComplete,
    guidanceMessage,
    guidanceStepNumber,
    accountActionButtonsDisabled:
      accountActionsDisabled || !hasStoredSyncSecrets,
    accountActionsDisabled,
    accountStepTitle: renumberStepTitle(viewData.accountStepTitle, 2),
    actionLabel:
      managedRecoveryRotationLabel ??
      (hasStoredSyncSecrets ? viewData.regenerateLabel : viewData.prepareLabel),
    actionBlockedHint: managedRecoveryBlockedHint,
    canShowSyncActions,
    endpointSummary,
    hasManagedPlan,
    // A guest holds no subscription: the managed cloud refuses its purchase.
    planConfirmedInactive:
      isManaged &&
      hasSyncSession &&
      !isGuestPartnerAccount(preferences) &&
      managedPlanStatus === "inactive" &&
      storePlanManagement !== "fix_payment",
    isManaged,
    managedSyncBlockedMessage,
    lastSyncValue: preferences.lastSyncedAt
      ? formatSettingsLastSync(preferences.lastSyncedAt, locale)
      : viewData.lastSyncNever,
    localStepTitle: renumberStepTitle(viewData.localStepTitle, 1),
    planMessage,
    planCountdownMessage:
      playPaymentProblem === null ? subscriptionCountdownMessage : "",
    planStepTitle: renumberStepTitle(viewData.planStepTitle, 3),
    playPaymentProblem,
    storePlanManagement,
    selectedModeLabel,
    shouldShowDisconnectOnly:
      !canShowSyncActions && hasStoredSyncSecrets && hasSyncSession,
    shouldShowEndpointSummary: preferences.mode === "self_hosted",
    shouldShowPrepareAction: !isGuestPartnerAccount(preferences),
    supportsInlineAccountAuth,
    syncStepTitle: renumberStepTitle(viewData.syncStepTitle, isManaged ? 4 : 3),
  };
}

type ManagedPlanStatus = "unknown" | "inactive" | "active";

// What the plan step offers a subscriber whose plan Google Play bills:
// "fix_payment" while Google Play could not take the payment, whatever the
// plan status; otherwise "switch_to_yearly" (with "Manage subscription") for an
// active monthly Play plan and "manage" alone for any other managed session.
// Every managed session gets at least the plain "Manage subscription" link
// (Play policy); only a live answer unlocks the switch or the payment fix.
// The link grants nothing.
export type StorePlanManagement =
  "switch_to_yearly" | "manage" | "fix_payment" | null;

// The managed cloud's names for Play's grace period (premium on) and account
// hold or pause (premium off).
const PLAY_PAYMENT_PROBLEM_STATUSES: readonly string[] = [
  "grace_period",
  "past_due",
];

export function resolveStorePlanManagement(
  isManagedWithSession: boolean,
  managedPlanStatus: ManagedPlanStatus,
  activeSubscription: Pick<
    ManagedCloudActiveSubscription,
    "source" | "billingInterval" | "status"
  > | null,
): StorePlanManagement {
  if (!isManagedWithSession) {
    return null;
  }
  // Play requires an always-reachable way to manage or cancel: any other
  // answer (unconfirmed, cached, inactive, non-Play) keeps the plain link,
  // which grants and gates nothing.
  if (
    managedPlanStatus === "unknown" ||
    activeSubscription?.source !== "google_play"
  ) {
    return "manage";
  }
  if (PLAY_PAYMENT_PROBLEM_STATUSES.includes(activeSubscription.status)) {
    return "fix_payment";
  }
  if (managedPlanStatus !== "active") {
    return "manage";
  }
  return activeSubscription.billingInterval === "month"
    ? "switch_to_yearly"
    : "manage";
}

export type PlayPaymentProblem =
  { kind: "grace"; daysRemaining: number | null } | { kind: "hold" };

// Whether premium is still on is the snapshot's answer, never the device
// clock's: the day count only fills in the grace message.
export function resolvePlayPaymentProblem(
  status: string,
  managedPlanStatus: ManagedPlanStatus,
  daysRemaining: number | null,
): PlayPaymentProblem {
  if (status === "past_due" || managedPlanStatus !== "active") {
    return { kind: "hold" };
  }
  return {
    kind: "grace",
    daysRemaining:
      daysRemaining !== null && daysRemaining > 0 ? daysRemaining : null,
  };
}

// The plan copy is reserved for an account the billing snapshot reports
// without an active plan; an active plan whose server refuses sync gets the
// "not included" copy, and an unconfirmed answer the check-failed copy.
export function resolveManagedSyncBlockedMessage(
  managedPlanStatus: ManagedPlanStatus,
  syncCapabilities: SyncCapabilityDocument | null,
  viewData: SettingsViewData["account"],
): string {
  if (managedPlanStatus === "inactive") {
    return viewData.syncBlockedNoPlan;
  }
  if (
    managedPlanStatus === "active" &&
    syncCapabilities?.syncEnabled === false
  ) {
    return viewData.status.syncNotIncluded;
  }
  return viewData.planCheckFailed;
}

export type BackupSyncDeviceListItemView = {
  deviceID: string;
  label: string;
  lastSeenText: string;
  isCurrentDevice: boolean;
};

/**
 * buildBackupSyncDeviceListView maps the raw device records into ready-to-render
 * items, preserving the server's oldest-first order. The server response has no
 * current-device marker, so the flag is derived here from the device id this
 * install registered under; a list without any current device is legitimate
 * (managed connect attaches no device — only recovery does).
 */
export function buildBackupSyncDeviceListView(
  devices: SyncDeviceRecord[],
  currentDeviceID: string,
  locale: string | undefined,
  copy: DeviceCopy,
): BackupSyncDeviceListItemView[] {
  return devices.map((device) => ({
    deviceID: device.deviceID,
    label: shownDeviceLabel(device.deviceLabel) || copy.fallbackDeviceLabel,
    lastSeenText: formatSettingsLastSync(device.lastSeenAt, locale),
    isCurrentDevice: device.deviceID === currentDeviceID,
  }));
}

export function resolveBackupSyncDeviceErrorMessage(
  errorCode: SyncDeviceManagementErrorCode,
  copy: DeviceCopy,
  retry?: { retryAfterSeconds: number | undefined; template: string },
  managedPlanStatus?: ManagedPlanStatus,
): string {
  if (errorCode === "rate_limited" && retry?.retryAfterSeconds !== undefined) {
    return `${copy.errors.rateLimited} ${retry.template.replace("%s", String(retry.retryAfterSeconds))}`;
  }
  if (isSyncProofErrorCode(errorCode)) return copy.errors.proof[errorCode];
  switch (errorCode) {
    case "sync_not_prepared":
    case "not_connected":
      return copy.errors.notConnected;
    case "unauthorized":
      return copy.errors.sessionEnded;
    case "sync_not_allowed":
      return managedPlanStatus === "active"
        ? copy.errors.syncNotIncluded
        : copy.errors.syncNotAllowed;
    case "device_not_found":
      return copy.errors.deviceNotFound;
    case "rate_limited":
      return copy.errors.rateLimited;
    case "network_failed":
      return copy.errors.networkFailed;
    default:
      return copy.errors.generic;
  }
}

export function formatBackupSyncLastSeen(
  value: string | null,
  locale: string | undefined,
  neverLabel: string,
): string {
  if (!value) {
    return neverLabel;
  }

  return formatSettingsLastSync(value, locale);
}

/**
 * The refusals of a device that does not hold the key its account's current
 * recovery phrase opens, and of one whose first backup has to name its own phrase.
 * Their messages point at the phrase field shown below them; signing in again does
 * not help while the device holds keys.
 */
export function needsCurrentRecoveryPhrase(errorCode: string | undefined): boolean {
  switch (errorCode) {
    case "managed_recovery_key_overwrite":
    case "managed_recovery_key_conflict":
    case "recovery_key_changed_elsewhere":
    case "rekey_server_unsupported":
    case "recovery_phrase_needed":
    // A refused restore: this device made its own phrase before it found the
    // backup.
    case "backup_from_other_phrase":
      return true;
    default:
      return needsPhraseToJoin(errorCode);
  }
}

/**
 * The refusals under protocol v2 that the account's phrase settles by adding this
 * device to the list, or by finishing that.
 */
export function needsPhraseToJoin(errorCode: string | undefined): boolean {
  switch (errorCode) {
    case "device_not_joined":
    case "device_removed":
    // Another device can have started over with a list that this one does not know.
    case "device_list_refused":
    case "join_unfinished":
    case "join_unfinished_diary_taken":
    // With the codes of all devices no new backup is needed, and the phrase goes on.
    case "join_backup_not_taken":
    case "join_backup_not_taken_diary_taken":
      return true;
    default:
      return false;
  }
}

export function resolveBackupSyncErrorMessage(
  errorCode: string,
  viewData: SettingsViewData["account"],
  managedPlanStatus?: ManagedPlanStatus,
): string {
  if (isNewPasswordErrorCode(errorCode)) {
    return viewData.errors.newPassword[errorCode];
  }
  if (isSyncProofErrorCode(errorCode)) return viewData.errors.proof[errorCode];
  switch (errorCode) {
    case "sign_in_rate_limited":
      return viewData.errors.proof.sign_in_rate_limited;
    case "login_required":
      return viewData.errors.loginRequired;
    case "account_id_invalid":
      return viewData.errors.accountIdInvalid;
    case "password_required":
      return viewData.errors.passwordRequired;
    case "login_invalid_length":
      return viewData.errors.loginInvalidLength;
    case "device_label_required":
      return viewData.errors.deviceLabelRequired;
    case "device_label_invalid_length":
      return viewData.errors.deviceLabelInvalidLength;
    case "registration_disabled":
      return viewData.errors.registrationDisabled;
    case "backup_too_large":
      return viewData.errors.backupTooLarge;
    case "server_busy":
      return viewData.errors.serverBusy;
    case "endpoint_required":
      return viewData.errors.endpointRequired;
    case "invalid_endpoint":
      return viewData.errors.invalidEndpoint;
    case "unsupported_scheme":
      return viewData.errors.unsupportedScheme;
    case "insecure_public_http":
      return viewData.errors.insecurePublicHttp;
    case "cleartext_not_permitted":
      return viewData.errors.cleartextNotPermitted;
    case "invalid_registration_input":
      return viewData.errors.invalidRegistrationInput;
    case "registration_failed":
      return viewData.errors.registrationFailed;
    case "registration_unconfirmed":
      return viewData.errors.registrationUnconfirmed;
    case "managed_registration_unconfirmed":
      return viewData.errors.managedRegistrationUnconfirmed;
    case "invalid_credentials":
      return viewData.errors.invalidCredentials;
    case "recovery_phrase_required":
      return viewData.errors.recoveryPhraseRequired;
    case "invalid_recovery_phrase":
      return viewData.errors.invalidRecoveryPhrase;
    case "recovery_not_available":
      return viewData.errors.recoveryNotAvailable;
    case "recovery_package_not_found":
      return viewData.errors.recoveryPackageNotFound;
    case "too_many_devices":
      return viewData.errors.tooManyDevices;
    case "sync_not_prepared":
      return viewData.errors.syncNotPrepared;
    case "sign_in_superseded":
    case "connection_replaced":
      return viewData.errors.signInSuperseded;
    case "restore_incomplete":
      return viewData.errors.restoreIncomplete;
    case "restore_failed":
      return viewData.errors.restoreFailed;
    case "sync_not_allowed":
      return managedPlanStatus === "active"
        ? viewData.status.syncNotIncluded
        : viewData.syncBlockedNoPlan;
    case "not_connected":
      return viewData.errors.notConnected;
    case "unauthorized":
      return viewData.errors.sessionEnded;
    case "blob_not_found":
      return viewData.errors.blobNotFound;
    case "remote_backup_changed":
      return viewData.errors.remoteBackupChanged;
    case "managed_recovery_key_overwrite":
      return viewData.errors.recoveryKeyChangedElsewhere;
    case "managed_recovery_key_conflict":
      return viewData.errors.recoveryKeyRotationConflict;
    // Self-hosted only; the managed text speaks of a phrase change.
    case "recovery_key_changed_elsewhere":
      return viewData.errors.recoveryKeyReplacedOnServer;
    case "rekey_server_unsupported":
      return viewData.errors.rekeyServerUnsupported;
    case "rate_limited":
      return viewData.errors.rateLimited;
    case "invalid_payload":
      return viewData.errors.invalidPayload;
    case "backup_from_newer_app":
      return viewData.errors.backupFromNewerApp;
    case "network_failed":
      return viewData.errors.networkFailed;
    case "deviceAuthUnavailable":
    case "device_auth_unavailable":
      return viewData.errors.deviceAuthUnavailable;
    case "deviceAuthUnavailableRecreateKeys":
      return viewData.errors.deviceAuthUnavailableRecreateKeys;
    case "deviceAuthUnavailableRestore":
      return viewData.errors.deviceAuthUnavailableRestore;
    case "deviceAuthUnavailableDisconnect":
      return viewData.errors.deviceAuthUnavailableDisconnect;
    case "deviceAuthUnavailableDeleteAccount":
      return viewData.errors.deviceAuthUnavailableDeleteAccount;
    case "deviceAuthFailed":
    case "device_auth_failed":
      return viewData.errors.deviceAuthFailed;
    case "recovery_export_unavailable":
      return viewData.errors.recoveryExportUnavailable;
    case "recovery_export_failed":
      return viewData.errors.recoveryExportFailed;
    case "stale_generation":
      return viewData.errors.staleGeneration;
    // Most often a device clock running ahead of the server's skew window.
    case "invalid_blob":
      return viewData.errors.invalidBlob;
    case "consent_required":
      return viewData.errors.consentRequired;
    case "sync_purge_unavailable":
      return viewData.errors.deleteAccountCleanupUnavailable;
    case "server_erased_local_incomplete":
      return viewData.errors.deleteAccountServerErased;
    default:
      return (
        (viewData.stateRun.errors as Partial<Record<string, string>>)[errorCode] ??
        viewData.errors.saveFailed
      );
  }
}

export function resolveBackupSyncConnectedStatusMessage(
  state: LoadedSettingsState,
  viewData: SettingsViewData["account"],
): string {
  if (
    state.syncPreferences.mode !== "managed" ||
    state.syncCapabilities?.syncEnabled === true
  ) {
    return viewData.status.connected;
  }
  const planStatus = state.managedPremiumAccess.planStatus;
  if (planStatus === "inactive") {
    return viewData.status.connectedNoPlan;
  }
  return resolveManagedSyncBlockedMessage(
    planStatus,
    state.syncCapabilities,
    viewData,
  );
}

const WAITING_CODES: ReadonlySet<string> = new Set([
  "rate_limited",
  "sign_in_rate_limited",
  "server_busy",
]);

const DELETE_ACCOUNT_PASS_THROUGH_CODES: ReadonlySet<string> = new Set([
  ...SYNC_PROOF_ERROR_CODES,
  "not_connected",
  "unauthorized",
  "network_failed",
  "sync_purge_unavailable",
  "server_erased_local_incomplete",
  "deviceAuthUnavailable",
  "deviceAuthUnavailableDeleteAccount",
  "deviceAuthFailed",
]);

/**
 * Another device wrote the name. As a function `$&` in it stays text, and between
 * U+2068 and U+2069 its direction does not move the sentence around it.
 */
export function withDeviceName(template: string, deviceName: string): string {
  return template.replace("%s", () => `\u2068${deviceName}\u2069`);
}

export function resolveBackupSyncErrorPresentation(
  errorCode: string | null | undefined,
  scope: BackupSyncErrorScope | null | undefined,
  viewData: SettingsViewData["account"],
  retryAfterSeconds?: number,
  managedPlanStatus?: ManagedPlanStatus,
  deviceName?: string,
): BackupSyncErrorPresentation {
  const emptyPresentation: BackupSyncErrorPresentation = {
    accountMessage: "",
    deleteAccountMessage: "",
    deviceLabelMessage: "",
    endpointMessage: "",
    localMessage: "",
    loginMessage: "",
    passwordMessage: "",
    recoveryPhraseMessage: "",
    syncMessage: "",
  };

  if (!errorCode) {
    return emptyPresentation;
  }

  const plainMessage = resolveBackupSyncErrorMessage(
    errorCode,
    viewData,
    managedPlanStatus,
  );
  const baseMessage =
    deviceName === undefined ? plainMessage : withDeviceName(plainMessage, deviceName);
  const message =
    retryAfterSeconds !== undefined && WAITING_CODES.has(errorCode)
      ? `${baseMessage} ${viewData.errors.retryInSeconds.replace("%s", String(retryAfterSeconds))}`
      : baseMessage;

  // delete_account errors (unauthorized, network_failed, or a rare/unmapped
  // server code) always render in the dedicated delete-account banner, never
  // in the shared account/sync banners used by login, connect, or restore.
  // sync_purge_unavailable joins the pass-through list: the server refused
  // the deletion on purpose (it cannot confirm the synced data would be
  // erased too), the account is fully intact, and the owner should retry
  // later — the generic "unable to delete" copy would hide all of that.
  // The device-auth codes pass through too: a retry cannot succeed without
  // device security, so the generic copy would loop the owner (APP-105).
  if (scope === "delete_account") {
    return {
      ...emptyPresentation,
      deleteAccountMessage: DELETE_ACCOUNT_PASS_THROUGH_CODES.has(errorCode)
        ? message
        : viewData.errors.deleteAccountFailed,
    };
  }

  switch (errorCode) {
    case "device_label_required":
    case "device_label_invalid_length":
      return {
        ...emptyPresentation,
        deviceLabelMessage: message,
      };
    case "endpoint_required":
    case "invalid_endpoint":
    case "unsupported_scheme":
    case "insecure_public_http":
    case "cleartext_not_permitted":
      return {
        ...emptyPresentation,
        endpointMessage: message,
      };
    case "login_required":
    case "account_id_invalid":
    case "login_invalid_length":
      return {
        ...emptyPresentation,
        loginMessage: message,
      };
    case "password_required":
      return {
        ...emptyPresentation,
        passwordMessage: message,
      };
    case "recovery_phrase_required":
    case "invalid_recovery_phrase":
      return {
        ...emptyPresentation,
        recoveryPhraseMessage: message,
      };
    default:
      if (scope === "local") {
        return {
          ...emptyPresentation,
          localMessage: message,
        };
      }
      if (scope === "account") {
        return {
          ...emptyPresentation,
          accountMessage: message,
        };
      }

      return {
        ...emptyPresentation,
        syncMessage: message,
      };
  }
}

function renumberStepTitle(title: string, stepNumber: number): string {
  return `${stepNumber}. ${title.replace(/^\d+\.\s*/u, "")}`;
}
