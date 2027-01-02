import { clearManagedPartnerInviteToken } from "../security/managed-partner-invite-token-buffer";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { clearWipeScopeSecrets } from "../security/wipe-scope-secrets";
import { runMarkedWipe, type MarkedWipeStores } from "../services/interrupted-wipe-service";
import type { LocalReminderScheduler } from "../services/local-reminder-scheduler-contract";
import { rebuildLocalReminderScheduleFromStorage } from "../services/local-reminder-sync-service";
import { createPlatformLocalReminderScheduler } from "../services/platform-local-reminder-scheduler";
import { describeSubscriptionCountdown } from "../services/subscription-countdown-service";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import {
  createManagedCloudAPIClient,
  type ManagedCloudActiveSubscription,
  type ManagedCloudAPIClient,
  type ManagedCloudAPIErrorCode,
} from "./managed-cloud-api-client";
import {
  createSyncAPIClient,
  type SyncAPIClient,
  type SyncAPIErrorCode,
  type SyncRecoveryKeyStepUp,
} from "./sync-api-client";
import {
  normalizeSyncEndpoint,
  type NormalizeSyncEndpointErrorCode,
} from "./sync-endpoint-policy";
import {
  ensureFreshManagedSession,
  readManagedSessionEpoch,
} from "./managed-session-refresh-service";
import {
  MANAGED_CLOUD_AUTH_BASE_URL,
  type SyncMode,
  type SyncPreferencesRecord,
} from "./sync-contract";
import {
  holdsSessionOfOtherServer,
  holdsSessionToken,
  readSessionTokenFor,
  sessionAddressOf,
} from "./sync-session-token";

const UNBILLED_TRIAL_SOURCES: ReadonlySet<string> = new Set(["trial", "manual_admin"]);
// A failed renewal the store is still retrying (grace period, account hold):
// the subscription exists and charges once the payment goes through, even
// after its period end has passed.
const PAYMENT_RETRY_STATUSES: ReadonlySet<string> = new Set(["grace_period", "past_due"]);

type SyncAPIClientFactory = (baseURL: string) => SyncAPIClient;
type ManagedCloudAPIClientFactory = (baseURL: string) => ManagedCloudAPIClient;

/**
 * AccountDeletionViewModel is the pure, screen-agnostic decision the
 * "Delete account" UI renders off. It never touches storage or the network
 * itself — `buildAccountDeletionViewModel` derives it from already-loaded
 * state so the screen layer can stay presentational.
 */
export type AccountDeletionViewModel = {
  // mode mirrors the current sync preferences mode; the screen uses it only
  // to decide which backend name to show in copy (managed vs self-hosted),
  // never to branch business logic on its own.
  mode: SyncMode;
  // hasConnectedSession is true when there is a live session for the current
  // mode (a managed auth session in managed mode, a community auth session
  // in self-hosted mode). When false, deletion is local-only: no network
  // call happens and the flow reduces to the local wipe.
  hasConnectedSession: boolean;
  // requiresSubscriptionWarning is true when the managed billing snapshot
  // reports a subscription that deleting the account does not stop —
  // describeSubscriptionCountdown kind "active" or "canceling", or "trialing"
  // on a store-billed row, or any row in a payment retry ("grace_period",
  // "past_due") whatever its period end. A store intro-offer trial (Google Play reports its
  // free phase as "trialing" with source "google_play") converts to a paid
  // plan in the store, which account deletion never cancels. Only a trial
  // whose source carries no payment method — the server-granted signup trial
  // ("trial") or an operator-set row ("manual_admin") — skips the warning; an
  // empty or unrecognised source warns. The UI must show the store-neutral
  // cancellation warning and require a distinct, deliberate acknowledgment
  // before deleting.
  requiresSubscriptionWarning: boolean;
  // billingStatusUnknown is true when a connected managed account has no
  // confirmed billing answer: the live billing fetch failed, so the snapshot
  // is still "unknown" and carries no subscription. "Unknown" is never the
  // same as "no subscription" — the UI must show a could-not-confirm warning
  // and require the same deliberate acknowledgment. A confirmed answer
  // (active or inactive) is never unknown; self-hosted and signed-out states
  // have no managed billing to confirm, so they are never flagged. Nothing
  // outside the live billing result (sync capabilities, cached snapshots)
  // fills the gap.
  billingStatusUnknown: boolean;
};

/**
 * Builds the account-deletion view-model from already-loaded settings state.
 * Pure and synchronous by design: the screen controller already holds
 * `state.managedPremiumAccess.activeSubscription` (the same field
 * `describeSubscriptionCountdown` renders the plan countdown from) and
 * `state.hasSyncSession` from its one-time load via `loadSettingsScreenState`
 * — this function only makes the decision, matching how
 * `buildBackupSyncSetupPresentation` separates state-loading from
 * presentation.
 */
export function buildAccountDeletionViewModel(input: {
  hasConnectedSession: boolean;
  preferences: SyncPreferencesRecord;
  activeSubscription: ManagedCloudActiveSubscription | null;
  planStatus: "unknown" | "inactive" | "active";
  now: Date;
}): AccountDeletionViewModel {
  const subscription = input.activeSubscription;
  const countdown = describeSubscriptionCountdown(
    subscription,
    input.now.toISOString(),
  );

  return {
    mode: input.preferences.mode,
    hasConnectedSession: input.hasConnectedSession,
    requiresSubscriptionWarning:
      subscription !== null &&
      (countdown.kind === "active" ||
        countdown.kind === "canceling" ||
        PAYMENT_RETRY_STATUSES.has(subscription.status) ||
        (countdown.kind === "trialing" &&
          !UNBILLED_TRIAL_SOURCES.has(subscription.source))),
    billingStatusUnknown:
      input.preferences.mode === "managed" &&
      input.hasConnectedSession &&
      input.planStatus === "unknown" &&
      input.activeSubscription === null,
  };
}

export type DeleteOvumcyAccountErrorCode =
  | NormalizeSyncEndpointErrorCode
  | ManagedCloudAPIErrorCode
  | SyncAPIErrorCode
  | "generic";

export type DeleteOvumcyAccountResult =
  | { ok: true }
  | {
      ok: false;
      errorCode: DeleteOvumcyAccountErrorCode;
      /**
       * True when the server already erased the account and only the local
       * teardown failed. A retry must then call `finishLocalAccountDeletion`:
       * the session token is dead, so a second DELETE would read
       * `unauthorized` and abort before the wipe.
       */
      serverDeleted?: true;
      /**
       * True when the DELETE itself was sent and failed, not only the proof
       * before it: with an outcome the reply does not settle
       * (`isDeleteOutcomeUnknown`), the server may have erased the account anyway.
       */
      deleteSent?: true;
    };

/**
 * A sent DELETE whose failure leaves the server's outcome open: no reply, or
 * a server fault after which the erase may have committed. A later
 * `unauthorized` for the same account then may mean the account is gone.
 */
export function isDeleteOutcomeUnknown(
  result: DeleteOvumcyAccountResult,
): boolean {
  return (
    !result.ok &&
    result.deleteSent === true &&
    (result.errorCode === "network_failed" ||
      result.errorCode === "server_busy" ||
      result.errorCode === "invalid_response" ||
      result.errorCode === "proof_used" ||
      result.errorCode === "proof_expired" ||
      result.errorCode === "generic")
  );
}

/**
 * deleteOvumcyAccount runs the full destructive deletion in a strict order:
 *
 *   1. network:  call DELETE /account on the CONNECTED backend only
 *                (managed session in managed mode, community session in
 *                self-hosted mode). No session / local-only mode -> skip.
 *                A managed session is renewed first when it is about to
 *                expire; a dead refresh chain reads `unauthorized`.
 *                A failing call ABORTS here — nothing local is touched.
 *   2. secrets:  delete every wipe-scope SecureStore entry via
 *                `clearWipeScopeSecrets` — sync secrets in full, partner-share
 *                secrets, the entitlement token and the sync certificate pins
 *                (the same call `clearAllLocalSettingsData` makes — the
 *                account is gone, so unlike disconnect there is no reason to
 *                keep the local wrapped master key around), plus the pending
 *                managed partner invite buffer — mirroring the existing
 *                session-boundary invariant. Every clear is attempted; a
 *                failing one does not stop step 3 (the server account is
 *                already gone, so local health data must not outlive it), and
 *                the result is `generic`, so a failed secret wipe is reported,
 *                never a success.
 *   3. local:    wipe all local data via `storage.clearAllLocalData()`
 *                (the same danger-zone path settings uses; this already
 *                clears the managed billing cache table too, so no separate
 *                cache-clear call is needed here). No new schema/migration.
 *   4. reminders: rebuild the local reminder schedule from the wiped storage,
 *                which clears it, so no reminder planned from the deleted
 *                history fires. It runs after the wipe attempt whether the
 *                wipe or a secret clear failed (the data may already be gone),
 *                and never after an aborted server delete.
 *
 * The caller (screen controller) owns confirmation, the subscription
 * warning, and routing back to onboarding after a successful result — this
 * function is pure orchestration + decision logic so it stays unit-testable
 * without any UI.
 */
export async function deleteOvumcyAccount(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  wipeScopeSecretStores: MarkedWipeStores,
  preferences: SyncPreferencesRecord,
  // The password (+ TOTP code) the server re-confirms before erasing. Omitted
  // only for a managed guest-partner session, which has no password; a
  // self-hosted delete without it is refused before any request.
  stepUp?: SyncRecoveryKeyStepUp,
  apiClientFactory: SyncAPIClientFactory = createSyncAPIClient,
  managedClientFactory: ManagedCloudAPIClientFactory = createManagedCloudAPIClient,
  reminderScheduler: LocalReminderScheduler = createPlatformLocalReminderScheduler(),
  options: {
    now?: Date;
    /**
     * The caller loaded a connected session. A session of the saved mode that
     * is not held (a dead refresh chain clears it, or only the other mode's is
     * stored) then aborts as `unauthorized` instead of taking the local-only
     * path with the server account still alive.
     */
    expectsServerSession?: boolean;
    /** An abort before a DELETE with a password proof is sent keeps it from going out. */
    signal?: AbortSignal | undefined;
  } = {},
): Promise<DeleteOvumcyAccountResult> {
  // Read before the secrets: the confirmed step-up is for the session the
  // caller loaded, not one established while this runs.
  const sessionEpoch = readManagedSessionEpoch();
  const secrets = await secretStore.readSyncSecrets();
  const hadServerAccount =
    preferences.mode === "managed"
      ? Boolean(secrets?.managedAuthSessionToken)
      : holdsSessionToken(secrets);
  if (options.expectsServerSession && !hadServerAccount) {
    return { ok: false, errorCode: "unauthorized" };
  }

  if (preferences.mode === "managed" && secrets?.managedAuthSessionToken) {
    const session = await ensureFreshManagedSession(
      secretStore,
      options.now,
      managedClientFactory,
    );
    if (!session.ok) {
      return { ok: false, errorCode: "unauthorized" };
    }
    // The token may belong to a session established since; this deletion
    // and its step-up are the earlier account's.
    if (readManagedSessionEpoch() !== sessionEpoch) {
      return { ok: false, errorCode: "generic" };
    }
    const managedClient = managedClientFactory(MANAGED_CLOUD_AUTH_BASE_URL);
    const result = await managedClient.deleteAccount(
      session.sessionToken,
      stepUp,
      { signal: options.signal },
    );
    if (!result.ok) {
      const { errorCode } = result;
      return { ok: false, errorCode, ...(result.notSent ? {} : { deleteSent: true }) };
    }
  } else if (preferences.mode === "self_hosted" && hadServerAccount) {
    // Another server's session: the password typed for this one goes nowhere,
    // and the local data stays, since no server account was deleted.
    if (holdsSessionOfOtherServer(secrets, sessionAddressOf(preferences))) {
      return { ok: false, errorCode: "generic" };
    }
    // A bodiless DELETE is refused and still charged to the server's
    // per-account credential budget.
    if (!stepUp || stepUp.currentPassword.length === 0) {
      return { ok: false, errorCode: "invalid_current_password" };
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
      return { ok: false, errorCode: "generic" };
    }
    const client = apiClientFactory(baseURL);
    const { signal } = options;
    const result = await client.deleteAccount(sessionToken, stepUp, { signal });
    if (!result.ok) {
      const { errorCode } = result;
      return { ok: false, errorCode, ...(result.notSent ? {} : { deleteSent: true }) };
    }
  }
  // No session for the active mode (or genuinely local-only): nothing to
  // call on the server, proceed straight to the local teardown below.

  const local = await finishLocalAccountDeletion(
    storage,
    secretStore,
    wipeScopeSecretStores,
    reminderScheduler,
  );
  return !local.ok && hadServerAccount ? { ...local, serverDeleted: true } : local;
}

/**
 * finishLocalAccountDeletion is steps 2-4 of `deleteOvumcyAccount` alone. Call
 * it directly only to retry after a result with `serverDeleted`; any other
 * caller would wipe local data with the server account still alive.
 */
export async function finishLocalAccountDeletion(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  wipeScopeSecretStores: MarkedWipeStores,
  reminderScheduler: LocalReminderScheduler = createPlatformLocalReminderScheduler(),
): Promise<{ ok: true } | { ok: false; errorCode: "generic" }> {
  // Session boundary: same buffer cleared on disconnect and mode-switch
  // must not survive account deletion either. Secrets first, then the local
  // database, which is wiped even when a secret clear failed. Both run as one
  // wipe, so no sync flow writes into the database between them; one that is
  // ended half way is finished at the next start.
  const {
    result: { secretsCleared, localDataCleared },
    markCleared,
  } = await runMarkedWipe(wipeScopeSecretStores.wipeMarkStore, async () => {
    let secretsOk = true;
    try {
      await clearWipeScopeSecrets(secretStore, wipeScopeSecretStores);
    } catch {
      secretsOk = false;
    }
    clearManagedPartnerInviteToken();

    let localDataOk = true;
    try {
      await storage.clearAllLocalData();
    } catch {
      localDataOk = false;
    }
    return { secretsCleared: secretsOk, localDataCleared: localDataOk };
  });

  // Best effort and never throws: a partly failed wipe may still have removed
  // the history the reminders were planned from.
  await rebuildLocalReminderScheduleFromStorage(storage, reminderScheduler);

  if (!localDataCleared) {
    return { ok: false, errorCode: "generic" };
  }

  return secretsCleared && markCleared ? { ok: true } : { ok: false, errorCode: "generic" };
}
