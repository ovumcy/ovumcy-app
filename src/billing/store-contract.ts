// Transport-free store contract. Services and screens see only these types;
// the store library is imported in exactly one adapter (store-client.native).
//
// Two things are absent on purpose:
// - a consume operation — the products sold through this contract are a
//   non-consumable and a subscription, and consuming the non-consumable would
//   let the store sell it again while erasing the purchase that proves
//   ownership;
// - the purchase and offer tokens — no type here carries them, so they cannot
//   reach storage, logs or a route. The one way a subscription's purchase
//   token leaves the adapter is as the argument of the handoff callback
//   (`handOffSubscriptionPurchases`), which passes it straight to the managed
//   cloud's request body (docs/sync-trust-model.md, Purchase flows).

export const PREGNANCY_MODULE_PRODUCT_ID = "pregnancy_module";

// The Ovumcy Cloud subscription. Premium never follows from a purchase of it
// on the device: only the managed billing snapshot turns premium on.
export const CLOUD_SUBSCRIPTION_PRODUCT_ID = "ovumcy_cloud";

// The only base plans the app offers; any other plan the store returns is
// dropped.
export const CLOUD_SUBSCRIPTION_BASE_PLAN_IDS = ["monthly", "yearly"] as const;

export type CloudSubscriptionBasePlanId =
  (typeof CLOUD_SUBSCRIPTION_BASE_PLAN_IDS)[number];

export type StoreSubscriptionPlan = {
  basePlanId: CloudSubscriptionBasePlanId;
  // The recurring price, formatted by the store; shown verbatim.
  displayPrice: string;
  // True only when the store returned a free-trial offer for this store
  // account on this base plan.
  freeTrial: boolean;
};

export type StoreProduct = {
  productId: string;
  // Formatted by the store in the store account's currency; shown verbatim.
  displayPrice: string;
};

// "pending" is a purchase the store has not charged yet (a deferred payment
// method); it is not ownership. "unknown" is any state the adapter does not
// recognize and is treated like "pending" by every caller.
export type StorePurchaseState = "purchased" | "pending" | "unknown";

export type StorePurchase = {
  productId: string;
  state: StorePurchaseState;
  acknowledged: boolean;
};

// "completed" means the store's purchase sheet ended without a cancel — the
// purchase may still be pending, so callers re-read `listPurchases` instead of
// treating this as ownership.
export type StorePurchaseOutcome = "completed" | "cancelled";

// "already_owned" is the store refusing the sheet because this store account
// already holds the subscription; the purchase it holds may still be owed a
// handoff, so callers point at a plan check instead of reporting an error.
export type StoreSubscriptionPurchaseOutcome =
  | StorePurchaseOutcome
  | "already_owned";

// "not_switchable" is a store account holding no purchased cloud subscription
// the store could replace with the yearly plan: none, a pending one, one the
// managed cloud has not acknowledged yet, or one already on the yearly plan.
// No sheet opened.
export type StorePlanChangeOutcome = StorePurchaseOutcome | "not_switchable";

// What the handoff callback answers for one purchase. It says nothing else
// about the purchase: no token, no plan.
export type StoreHandoffResult = "handed_over" | "refused" | "retry_later";

// Counts only. `owed` is the number of unacknowledged subscription purchases
// the store holds. The callback ran once for each purchased one; a pending one
// is counted as `retryLater` without a callback.
export type StoreHandoffSummary = {
  owed: number;
  handedOver: number;
  refused: number;
  retryLater: number;
};

/**
 * Receives one purchase token and passes it straight to the managed cloud.
 * It must not store, log, or return the token, and must not throw it in an
 * error; a rejection counts as "retry later".
 */
export type StoreHandoffCallback = (
  purchaseToken: string,
) => Promise<StoreHandoffResult>;

/**
 * Every method rejects when the store cannot be reached or answers with an
 * error; callers treat any rejection as "store unavailable" and fail closed.
 */
export type StoreClient = {
  /**
   * Whether this build has a store wired at all. Where it has none, a
   * purchase affordance stays absent instead of leading to a dead end.
   */
  readonly supported: boolean;
  /** Resolves `null` when the store does not sell this product here. */
  loadProduct(productId: string): Promise<StoreProduct | null>;
  /** The store account's current one-time purchases, pending ones included. */
  listPurchases(): Promise<readonly StorePurchase[]>;
  purchase(productId: string): Promise<StorePurchaseOutcome>;
  /**
   * Acknowledges the purchased, not yet acknowledged purchase of this product.
   * A no-op when there is none.
   */
  acknowledge(productId: string): Promise<void>;
  /**
   * The allowlisted base plans of the cloud subscription the store sells this
   * account, in allowlist order. Empty when the store sells none of them.
   */
  loadSubscriptionPlans(): Promise<readonly StoreSubscriptionPlan[]>;
  /**
   * Opens the store's sheet for this base plan, with its free-trial offer when
   * the store returns one, naming `storeAccountRef` (the managed cloud's
   * opaque per-account reference) as the purchase's account. Never
   * acknowledges: that is the managed cloud's.
   */
  purchaseSubscription(
    basePlanId: CloudSubscriptionBasePlanId,
    storeAccountRef: string,
  ): Promise<StoreSubscriptionPurchaseOutcome>;
  /**
   * Opens the store's sheet that replaces this store account's purchased
   * cloud subscription with the yearly plan (`with-time-proration`), naming
   * `storeAccountRef` like `purchaseSubscription`. The replaced purchase's
   * token is read and used inside the adapter only. Never acknowledges: the
   * new purchase is handed over like a first one.
   */
  switchSubscriptionToYearly(
    storeAccountRef: string,
  ): Promise<StorePlanChangeOutcome>;
  /**
   * Calls `handOff` once per purchased, unacknowledged cloud subscription
   * purchase the store holds that names `storeAccountRef`, one at a time. One
   * naming another reference, or none, is owed to no account signed in here:
   * it counts as retry later without a callback. Never acknowledges.
   */
  handOffSubscriptionPurchases(
    handOff: StoreHandoffCallback,
    storeAccountRef: string,
  ): Promise<StoreHandoffSummary>;
};
