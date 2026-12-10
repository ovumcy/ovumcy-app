// The store side of an Ovumcy Cloud plan: the plans the store offers, and the
// two store operations the handoff service drives (the purchase sheet and the
// walk over purchases still owed a handoff). Nothing here touches managed
// billing, a sync session or storage — that is the handoff service's
// (`cloud-purchase-handoff-service`), so this module stays in the store
// purchase chain's exact import list. A purchase grants nothing on the device:
// premium turns on only from the managed billing snapshot
// (docs/sync-trust-model.md, Purchase flows).

import { storeClient } from "../billing/store-client";
import type {
  StoreClient,
  StoreSubscriptionPlan,
} from "../billing/store-contract";

// While off, neither the plan step nor the handoff contacts the store.
export const CLOUD_SUBSCRIPTION_PURCHASE_ENABLED = true;

export type CloudSubscriptionStoreOptions = {
  client?: StoreClient;
  enabled?: boolean;
};

// Only the two subscription operations: the one-time purchase and the
// acknowledgment stay out of reach of the handoff service.
export type CloudSubscriptionStore = Pick<
  StoreClient,
  | "purchaseSubscription"
  | "switchSubscriptionToYearly"
  | "handOffSubscriptionPurchases"
>;

function storeIfEnabled(options: CloudSubscriptionStoreOptions): StoreClient | null {
  const client = options.client ?? storeClient;
  const enabled = options.enabled ?? CLOUD_SUBSCRIPTION_PURCHASE_ENABLED;
  return enabled && client.supported ? client : null;
}

/** Null when switched off or without a store: the caller contacts nothing. */
export function cloudSubscriptionStore(
  options: CloudSubscriptionStoreOptions = {},
): CloudSubscriptionStore | null {
  const client = storeIfEnabled(options);
  if (!client) {
    return null;
  }
  return {
    purchaseSubscription: (basePlanId, storeAccountRef) =>
      client.purchaseSubscription(basePlanId, storeAccountRef),
    switchSubscriptionToYearly: (storeAccountRef) =>
      client.switchSubscriptionToYearly(storeAccountRef),
    handOffSubscriptionPurchases: (handOff, storeAccountRef) =>
      client.handOffSubscriptionPurchases(handOff, storeAccountRef),
  };
}

/** Empty when switched off, without a store, or when the store fails. */
export async function loadCloudSubscriptionPlans(
  options: CloudSubscriptionStoreOptions = {},
): Promise<readonly StoreSubscriptionPlan[]> {
  const client = storeIfEnabled(options);
  if (!client) {
    return [];
  }
  try {
    return await client.loadSubscriptionPlans();
  } catch {
    return [];
  }
}
