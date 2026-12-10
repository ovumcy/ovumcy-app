// Buying an Ovumcy Cloud plan under the managed session, and handing the
// store's purchase over to the managed cloud. A purchase here grants nothing
// on the device: premium turns on only from the managed billing snapshot
// (docs/sync-trust-model.md, Purchase flows). The purchase token stays inside
// the handoff callback below: it goes from the store adapter straight into the
// managed API request body, and nothing here stores, logs or returns it. The
// store is reached only through `cloudSubscriptionStore`, never imported here.

import type {
  CloudSubscriptionBasePlanId,
  StoreHandoffResult,
} from "../billing/store-contract";
import type { SyncSecretStore } from "../security/sync-secret-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIErrorCode,
} from "../sync/managed-cloud-api-client";
import { callWithManagedSession } from "../sync/managed-session-call";
import type { ManagedCloudAPIClientFactory } from "../sync/managed-session-refresh-service";
import { MANAGED_CLOUD_AUTH_BASE_URL } from "../sync/sync-contract";
import {
  CLOUD_SUBSCRIPTION_PURCHASE_ENABLED,
  cloudSubscriptionStore,
  type CloudSubscriptionStore,
  type CloudSubscriptionStoreOptions,
} from "./cloud-subscription-service";
import { loadManagedBillingSnapshotWithSource } from "./managed-premium-features-service";

// "account_unconfirmed": no live billing snapshot carried the account's store
// reference, so the sheet did not open (the managed cloud would refuse a
// purchase without it).
export type CloudSubscriptionPurchaseResult =
  | "completed"
  | "cancelled"
  | "already_owned"
  | "account_unconfirmed"
  | "unavailable";

export type CloudPlanChangeResult =
  | "completed"
  | "cancelled"
  | "not_switchable"
  | "account_unconfirmed"
  | "unavailable";

// "skipped": switched off, no store, or no managed session — the store was not
// read. "none_owed": the store holds no unacknowledged cloud purchase.
export type CloudPurchaseHandoffStatus =
  | "skipped"
  | "none_owed"
  | "handed_over"
  | "bound_to_other_account"
  | "refused"
  | "retry_later";

type Options = CloudSubscriptionStoreOptions & { now?: Date };

export type CloudSubscriptionDeps = {
  storage: LocalAppStorage;
  secretStore: SyncSecretStore;
  managedClientFactory?: ManagedCloudAPIClientFactory;
};

// The reference comes only from a live snapshot: the offline-grace cache never
// holds it, and an older answer could name an account no longer signed in.
async function loadLiveStoreAccountRef(
  deps: CloudSubscriptionDeps,
  now: Date,
): Promise<string | null> {
  const preferences = await deps.storage.readSyncPreferencesRecord();
  const result = await loadManagedBillingSnapshotWithSource(
    deps.storage,
    deps.secretStore,
    preferences.mode,
    undefined,
    now,
    { liveOnly: true },
  );
  return result?.source === "live" ? result.billing.storeAccountRef : null;
}

async function writeHandoffOwed(
  storage: LocalAppStorage,
  owed: boolean,
): Promise<void> {
  await storage.updateManagedBillingCacheRecord((current) => {
    const next = { ...current };
    if (owed) {
      next.cloudPurchaseHandoffOwed = true;
    } else {
      delete next.cloudPurchaseHandoffOwed;
    }
    return next;
  });
}

async function openCloudSheet<T>(
  deps: CloudSubscriptionDeps,
  options: Options,
  open: (store: CloudSubscriptionStore, storeAccountRef: string) => Promise<T>,
): Promise<T | "account_unconfirmed" | "unavailable"> {
  const store = cloudSubscriptionStore(options);
  if (!store) {
    return "unavailable";
  }
  let storeAccountRef: string | null;
  try {
    storeAccountRef = await loadLiveStoreAccountRef(
      deps,
      options.now ?? new Date(),
    );
  } catch {
    storeAccountRef = null;
  }
  if (!storeAccountRef) {
    return "account_unconfirmed";
  }
  try {
    // Set before the sheet opens, so a purchase whose handoff never ran is
    // retried at the next launch.
    await writeHandoffOwed(deps.storage, true);
    return await open(store, storeAccountRef);
  } catch {
    return "unavailable";
  }
}

export function purchaseCloudSubscription(
  basePlanId: CloudSubscriptionBasePlanId,
  deps: CloudSubscriptionDeps,
  options: Options = {},
): Promise<CloudSubscriptionPurchaseResult> {
  return openCloudSheet(deps, options, (store, storeAccountRef) =>
    store.purchaseSubscription(basePlanId, storeAccountRef),
  );
}

/**
 * Replaces the store's cloud subscription with the yearly plan. Like a first
 * purchase, it grants nothing: the new purchase is handed over and premium
 * follows the snapshot. A "not_switchable" answer leaves the owed mark set;
 * the next handoff, which finds nothing owed, clears it.
 */
export function switchCloudSubscriptionToYearly(
  deps: CloudSubscriptionDeps,
  options: Options = {},
): Promise<CloudPlanChangeResult> {
  return openCloudSheet(deps, options, (store, storeAccountRef) =>
    store.switchSubscriptionToYearly(storeAccountRef),
  );
}

// A terminal verdict on the purchase itself: retrying the same token can never
// succeed, so it settles the owed mark like a completed handoff.
const TERMINAL_REFUSAL_CODES: ReadonlySet<ManagedCloudAPIErrorCode> = new Set<
  ManagedCloudAPIErrorCode
>(["purchase_bound_to_other_account", "purchase_not_verified"]);

// Only an explicit verdict on the purchase is a refusal; anything else —
// transport, rate limit, a pending purchase, the session — is retried later.
// `generic` counts as refused but is not terminal: the mark stays.
const REFUSING_ERROR_CODES: ReadonlySet<ManagedCloudAPIErrorCode> = new Set<
  ManagedCloudAPIErrorCode
>([...TERMINAL_REFUSAL_CODES, "generic"]);

/**
 * Hands every purchased, unacknowledged cloud purchase the store holds to the
 * managed cloud under the current managed session. Grants nothing: premium
 * follows only the billing snapshot the caller reads next. Never throws.
 */
export async function handOffCloudPurchases(
  deps: CloudSubscriptionDeps,
  options: Options = {},
): Promise<CloudPurchaseHandoffStatus> {
  const store = cloudSubscriptionStore(options);
  if (!store) {
    return "skipped";
  }
  try {
    const preferences = await deps.storage.readSyncPreferencesRecord();
    const secrets = await deps.secretStore.readSyncSecrets();
    if (preferences.mode !== "managed" || !secrets?.managedAuthSessionToken) {
      return "skipped";
    }

    const factory = deps.managedClientFactory ?? createManagedCloudAPIClient;
    let boundToOtherAccount = false;
    let terminalRefusal = false;
    const summary = await store.handOffSubscriptionPurchases(
      async (purchaseToken): Promise<StoreHandoffResult> => {
        const result = await callWithManagedSession(
          deps.secretStore,
          (sessionToken) =>
            factory(MANAGED_CLOUD_AUTH_BASE_URL).registerPlayPurchase(
              sessionToken,
              purchaseToken,
            ),
          {
            managedClientFactory: factory,
            ...(options.now ? { now: options.now } : {}),
          },
        );
        if (result.ok) {
          return "handed_over";
        }
        const errorCode = result.errorCode as ManagedCloudAPIErrorCode;
        if (errorCode === "purchase_bound_to_other_account") {
          boundToOtherAccount = true;
        }
        if (TERMINAL_REFUSAL_CODES.has(errorCode)) {
          terminalRefusal = true;
        }
        return REFUSING_ERROR_CODES.has(errorCode) ? "refused" : "retry_later";
      },
    );

    // A purchase still answered "retry later" (a pending one included) keeps
    // the mark, whatever the others answered.
    if (
      summary.owed === 0 ||
      (summary.retryLater === 0 && (summary.handedOver > 0 || terminalRefusal))
    ) {
      await writeHandoffOwed(deps.storage, false);
    }
    if (summary.owed === 0) {
      return "none_owed";
    }
    if (summary.handedOver > 0) {
      return "handed_over";
    }
    if (boundToOtherAccount) {
      return "bound_to_other_account";
    }
    return summary.refused > 0 ? "refused" : "retry_later";
  } catch {
    return "retry_later";
  }
}

/**
 * The launch task: reads the store only while a handoff is marked owed, so a
 * device that never bought starts no store client at launch. Never throws.
 */
export async function handOffOwedCloudPurchasesAtLaunch(
  deps: CloudSubscriptionDeps,
  options: Options = {},
): Promise<void> {
  if (!(options.enabled ?? CLOUD_SUBSCRIPTION_PURCHASE_ENABLED)) {
    return;
  }
  try {
    const record = await deps.storage.readManagedBillingCacheRecord();
    if (record.cloudPurchaseHandoffOwed !== true) {
      return;
    }
  } catch {
    return;
  }
  await handOffCloudPurchases(deps, options);
}
