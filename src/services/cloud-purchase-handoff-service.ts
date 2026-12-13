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
import type {
  LocalAppStorage,
  ManagedBillingCacheRecord,
} from "../storage/local/storage-contract";
import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIErrorCode,
} from "../sync/managed-cloud-api-client";
import { callWithManagedSession } from "../sync/managed-session-call";
import {
  readManagedSessionEpoch,
  type ManagedCloudAPIClientFactory,
} from "../sync/managed-session-refresh-service";
import { MANAGED_CLOUD_AUTH_BASE_URL } from "../sync/sync-contract";
import { readSyncWipeEpoch } from "../sync/sync-wipe-epoch";
import {
  CLOUD_SUBSCRIPTION_PURCHASE_ENABLED,
  cloudSubscriptionStore,
  type CloudSubscriptionStore,
  type CloudSubscriptionStoreOptions,
} from "./cloud-subscription-service";
import { isGuestPartnerAccount } from "./backup-sync-view-service";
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

const HOUR_MS = 60 * 60 * 1000;

// The launch check's pauses after a pass the server refused without a terminal
// verdict: 1 h, 6 h, then daily.
const HANDOFF_RETRY_PAUSES_MS: readonly number[] = [HOUR_MS, 6 * HOUR_MS, 24 * HOUR_MS];
const LONGEST_HANDOFF_RETRY_PAUSE_MS = 24 * HOUR_MS;

// The reference comes only from a live snapshot: the offline-grace cache never
// holds it, and an older answer could name an account no longer signed in.
// A guest's own reference is never used: the managed cloud refuses a guest's
// purchase, so a sheet opened under it would charge for nothing.
async function loadLiveStoreAccountRef(
  deps: CloudSubscriptionDeps,
  now: Date,
): Promise<string | null> {
  const preferences = await deps.storage.readSyncPreferencesRecord();
  if (isGuestPartnerAccount(preferences)) {
    return null;
  }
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

// Counts sheets opened in this process. A pass that overlapped one cannot
// tell whether the store read it made saw the new purchase, so it neither
// clears the mark nor sets a pause.
let sheetsOpened = 0;

// A new sheet drops an earlier refusal's pause: if the process dies before the
// sheet's own handoff, the next launch hands the new purchase over at once.
async function markHandoffOwed(storage: LocalAppStorage): Promise<void> {
  sheetsOpened += 1;
  await storage.updateManagedBillingCacheRecord((current) => {
    const next = { ...current, cloudPurchaseHandoffOwed: true as const };
    delete next.cloudPurchaseHandoffRetry;
    return next;
  });
}

// "settled": every owed purchase was handed over or terminally refused, or the
// store holds none. "refused": the server refused one without a terminal
// verdict, so the launch check pauses. "unsettled": anything else still owed.
// null: write nothing.
type HandoffPassOutcome = "settled" | "refused" | "unsettled";

// `decide` runs inside the queued update, so the fences it reads are those of
// the moment of the write.
async function writeHandoffPassOutcome(
  storage: LocalAppStorage,
  decide: () => HandoffPassOutcome | null,
  now: Date,
): Promise<void> {
  await storage.updateManagedBillingCacheRecord((current) => {
    const outcome = decide();
    if (outcome === null) {
      return null;
    }
    const next = { ...current };
    if (outcome === "settled") {
      delete next.cloudPurchaseHandoffOwed;
      delete next.cloudPurchaseHandoffRetry;
      return next;
    }
    next.cloudPurchaseHandoffOwed = true;
    if (outcome === "refused") {
      const attempts = (current.cloudPurchaseHandoffRetry?.attempts ?? 0) + 1;
      const pause =
        HANDOFF_RETRY_PAUSES_MS[attempts - 1] ?? LONGEST_HANDOFF_RETRY_PAUSE_MS;
      next.cloudPurchaseHandoffRetry = {
        attempts,
        nextAttemptAt: new Date(now.getTime() + pause).toISOString(),
      };
    }
    return next;
  });
}

// A pause longer than the longest one means the clock was wound back: due.
function isLaunchHandoffDue(record: ManagedBillingCacheRecord, now: Date): boolean {
  const retry = record.cloudPurchaseHandoffRetry;
  if (!retry) {
    return true;
  }
  const wait = Date.parse(retry.nextAttemptAt) - now.getTime();
  return wait <= 0 || wait > LONGEST_HANDOFF_RETRY_PAUSE_MS;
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
    await markHandoffOwed(deps.storage);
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
// `invalid_request`, `account_not_found` and `generic` (any other unrecognized
// 4xx) count as refused but are not terminal: the mark stays and the launch
// check pauses before asking again.
const REFUSING_ERROR_CODES: ReadonlySet<ManagedCloudAPIErrorCode> = new Set<
  ManagedCloudAPIErrorCode
>([...TERMINAL_REFUSAL_CODES, "invalid_request", "account_not_found", "generic"]);

type HandoffPass = {
  sheetsOpenedAtCreation: number;
  sessionEpochAtCreation: number;
  result: Promise<CloudPurchaseHandoffStatus>;
};

let latestPass: HandoffPass | null = null;

/**
 * Hands every purchased, unacknowledged cloud purchase the store holds to the
 * managed cloud under the current managed session. Grants nothing: premium
 * follows only the billing snapshot the caller reads next. Never throws.
 *
 * A call while a pass runs shares its answer (computed with that pass's deps
 * and options), so passes of one moment advance the pause once. After a new
 * sheet or a session change a fresh pass starts at once: the running one can
 * then neither clear the mark nor set a pause (see runHandoffPass).
 */
export function handOffCloudPurchases(
  deps: CloudSubscriptionDeps,
  options: Options = {},
): Promise<CloudPurchaseHandoffStatus> {
  const previous = latestPass;
  if (
    previous &&
    previous.sheetsOpenedAtCreation === sheetsOpened &&
    previous.sessionEpochAtCreation === readManagedSessionEpoch()
  ) {
    return previous.result;
  }
  const pass: HandoffPass = {
    sheetsOpenedAtCreation: sheetsOpened,
    sessionEpochAtCreation: readManagedSessionEpoch(),
    result: runHandoffPass(deps, options),
  };
  latestPass = pass;
  const release = () => {
    if (latestPass === pass) {
      latestPass = null;
    }
  };
  pass.result.then(release, release);
  return pass.result;
}

async function runHandoffPass(
  deps: CloudSubscriptionDeps,
  options: Options,
): Promise<CloudPurchaseHandoffStatus> {
  // Read before the session is: a pass whose session ended or was replaced
  // answers for the old account, so it neither clears the mark nor sets a
  // pause over the new session's reset.
  const sessionEpochAtStart = readManagedSessionEpoch();
  const wipeEpochAtStart = readSyncWipeEpoch();
  const sheetsOpenedAtStart = sheetsOpened;
  try {
    const store = cloudSubscriptionStore(options);
    if (!store) {
      return "skipped";
    }
    const preferences = await deps.storage.readSyncPreferencesRecord();
    const secrets = await deps.secretStore.readSyncSecrets();
    if (preferences.mode !== "managed" || !secrets?.managedAuthSessionToken) {
      return "skipped";
    }
    // The managed cloud refuses a guest's purchase with the same code as a
    // token Google does not know; read as terminal, it would settle the mark
    // over the owner's unregistered purchase.
    if (isGuestPartnerAccount(preferences)) {
      return "skipped";
    }
    // A purchase naming another account's reference is refused as
    // unverified too, yet stays owed to that account: the adapter hands over
    // only this account's purchases and counts the rest as retry later.
    const storeAccountRef = await loadLiveStoreAccountRef(
      deps,
      options.now ?? new Date(),
    );
    if (!storeAccountRef) {
      return "retry_later";
    }

    const factory = deps.managedClientFactory ?? createManagedCloudAPIClient;
    let boundToOtherAccount = false;
    let terminalRefusals = 0;
    let nonTerminalRefusals = 0;
    const summary = await store.handOffSubscriptionPurchases(
      async (purchaseToken): Promise<StoreHandoffResult> => {
        // The reference was read under this pass's session; under another
        // the token would reach an account it may not name.
        if (readManagedSessionEpoch() !== sessionEpochAtStart) {
          return "retry_later";
        }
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
        if (!REFUSING_ERROR_CODES.has(errorCode)) {
          return "retry_later";
        }
        if (TERMINAL_REFUSAL_CODES.has(errorCode)) {
          terminalRefusals += 1;
        } else {
          nonTerminalRefusals += 1;
        }
        return "refused";
      },
      storeAccountRef,
    );

    // Only a pass that ended every owed purchase settles the mark: one still
    // refused or answered "retry later" (a pending one included) keeps it, and
    // sets it when no mark was set (a purchase made outside this install's
    // sheets). A wipe since the pass began owns the record: nothing is written.
    const ended = summary.handedOver + terminalRefusals === summary.owed;
    await writeHandoffPassOutcome(
      deps.storage,
      () => {
        if (readSyncWipeEpoch() !== wipeEpochAtStart) {
          return null;
        }
        if (readManagedSessionEpoch() !== sessionEpochAtStart) {
          return ended ? null : "unsettled";
        }
        if (sheetsOpened !== sheetsOpenedAtStart) {
          return "unsettled";
        }
        return ended ? "settled" : nonTerminalRefusals > 0 ? "refused" : "unsettled";
      },
      options.now ?? new Date(),
    );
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
 * device that never bought starts no store client at launch, and not before
 * the pause a non-terminal refusal set has run out. Every other handoff (a
 * completed sheet, a plan check, sign-in) asks at once. Never throws.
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
    if (
      record.cloudPurchaseHandoffOwed !== true ||
      !isLaunchHandoffDue(record, options.now ?? new Date())
    ) {
      return;
    }
  } catch {
    return;
  }
  await handOffCloudPurchases(deps, options);
}
