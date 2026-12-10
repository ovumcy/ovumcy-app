// The only file that imports the store library. Everything it returns is
// mapped onto the transport-free contract, so a library purchase object — and
// the purchase token inside it — never leaves this module.
//
// Only the functions imported below are used. The library also ships purchase
// verification and app-ownership helpers that call out over the network;
// importing any of them here breaks the no-telemetry boundary
// (store-client-import-boundary.test.ts pins the list).

import {
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  requestPurchase,
  type ErrorCode,
  type Purchase,
  type SubscriptionOffer,
} from "expo-iap";
import { Platform } from "react-native";

import {
  CLOUD_SUBSCRIPTION_BASE_PLAN_IDS,
  CLOUD_SUBSCRIPTION_PRODUCT_ID,
  type CloudSubscriptionBasePlanId,
  type StoreClient,
  type StoreHandoffCallback,
  type StoreHandoffResult,
  type StoreHandoffSummary,
  type StorePlanChangeOutcome,
  type StoreProduct,
  type StorePurchase,
  type StorePurchaseOutcome,
  type StorePurchaseState,
  type StoreSubscriptionPlan,
  type StoreSubscriptionPurchaseOutcome,
} from "./store-contract";

// A store that does not answer must not hold a screen: the dashboard awaits
// the ownership read, which the store serves from its on-device cache. This
// is the whole budget of one call — connecting, the read, and its one retry.
// The product lookup and the acknowledgment go to the network through the
// store, so they get three times as long.
export const STORE_CALL_TIMEOUT_MS = 5_000;
const NETWORK_CALL_TIMEOUT_FACTOR = 3;

const USER_CANCELLED: `${ErrorCode.UserCancelled}` = "user-cancelled";
const ALREADY_OWNED: `${ErrorCode.AlreadyOwned}` = "already-owned";

const TIMED_OUT = Symbol("store-call-timed-out");

function storeUnavailable(): Error {
  // Deliberately carries nothing from the library's error: its message can
  // quote store debug text.
  return new Error("store_unavailable");
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(TIMED_OUT), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function toState(purchase: Purchase): StorePurchaseState {
  if (purchase.purchaseState === "purchased") {
    return "purchased";
  }
  return purchase.purchaseState === "pending" ? "pending" : "unknown";
}

function productIdsOf(purchase: Purchase): string[] {
  return purchase.ids && purchase.ids.length > 0
    ? purchase.ids
    : [purchase.productId];
}

function isAcknowledged(purchase: Purchase): boolean {
  return (
    (purchase as { isAcknowledgedAndroid?: boolean | null })
      .isAcknowledgedAndroid === true
  );
}

// The store's base plan of a purchase, when it reports one; Play purchases
// often carry none.
function planIdOf(purchase: Purchase): unknown {
  return (purchase as { currentPlanId?: unknown }).currentPlanId;
}

function accountRefOf(purchase: Purchase): unknown {
  return (purchase as { obfuscatedAccountIdAndroid?: unknown })
    .obfuscatedAccountIdAndroid;
}

// Switch at once; the paid, unused rest of the current period is credited as
// time on the yearly plan (docs/sync-trust-model.md, Plan change).
const PLAN_CHANGE_REPLACEMENT_MODE = "with-time-proration";

function errorCodeOf(error: unknown): unknown {
  return typeof error === "object" && error !== null
    ? (error as { code?: unknown }).code
    : undefined;
}

// Play Billing's recurrence mode for the phase that renews until cancelled.
const INFINITE_RECURRING = 1;

type ChosenPlan = {
  plan: StoreSubscriptionPlan;
  offerToken: string;
  // The plain base plan, without a trial; null when the store returned none.
  baseOfferToken: string | null;
};

function phasesOf(offer: SubscriptionOffer) {
  return offer.pricingPhasesAndroid?.pricingPhaseList ?? [];
}

function hasFreePhase(offer: SubscriptionOffer): boolean {
  return phasesOf(offer).some((phase) => phase.priceAmountMicros === "0");
}

// Per base plan: the free-trial offer when the store returned one (it returns
// one only to an eligible account), otherwise the plain base plan. The shown
// price is the renewing phase, never the trial's zero.
function choosePlans(offers: readonly SubscriptionOffer[]): ChosenPlan[] {
  return CLOUD_SUBSCRIPTION_BASE_PLAN_IDS.flatMap((basePlanId) => {
    const candidates = offers.filter(
      (offer) =>
        offer.basePlanIdAndroid === basePlanId &&
        typeof offer.offerTokenAndroid === "string" &&
        offer.offerTokenAndroid !== "" &&
        phasesOf(offer).length > 0,
    );
    const trial = candidates.find(hasFreePhase);
    const base =
      candidates.find(
        (offer) => !hasFreePhase(offer) && phasesOf(offer).length === 1,
      ) ?? candidates.find((offer) => !hasFreePhase(offer));
    const priced = base ?? trial;
    const chosen = trial ?? base;
    if (!priced || !chosen) {
      return [];
    }
    const phases = phasesOf(priced);
    const renewing =
      phases.find((phase) => phase.recurrenceMode === INFINITE_RECURRING) ??
      phases[phases.length - 1]!;
    if (renewing.priceAmountMicros === "0" || renewing.formattedPrice === "") {
      return [];
    }
    return [
      {
        plan: {
          basePlanId,
          displayPrice: renewing.formattedPrice,
          freeTrial: trial !== undefined,
        },
        offerToken: chosen.offerTokenAndroid!,
        baseOfferToken: base?.offerTokenAndroid ?? null,
      },
    ];
  });
}

export function createStoreClient(
  options: { platformOS?: string; timeoutMs?: number } = {},
): StoreClient {
  // Google Play only. The App Store product does not exist yet, so iOS reads
  // as "store unavailable" instead of running an unverified purchase path.
  const supported = (options.platformOS ?? Platform.OS) === "android";
  const timeoutMs = options.timeoutMs ?? STORE_CALL_TIMEOUT_MS;
  let connection: Promise<void> | null = null;

  function connect(): Promise<void> {
    if (!supported) {
      return Promise.reject(storeUnavailable());
    }
    // A rejected connection is dropped by the caller that sees it reject, so
    // the next call connects again.
    connection ??= withTimeout(initConnection(), timeoutMs).then((ready) => {
      if (ready !== true) {
        throw storeUnavailable();
      }
    });
    return connection;
  }

  async function attempt<T>(operation: () => Promise<T>): Promise<T> {
    await connect();
    return operation();
  }

  // The billing service can drop a connection it reported as ready, so a
  // failed call is retried once on a fresh one. Both tries share one
  // deadline: that deadline, not a per-step one, is what a screen waits on.
  async function call<T>(
    operation: () => Promise<T>,
    limitMs: number = timeoutMs,
  ): Promise<T> {
    if (!supported) {
      throw storeUnavailable();
    }
    try {
      return await withTimeout(
        attempt(operation).catch(() => {
          connection = null;
          return attempt(operation);
        }),
        limitMs,
      );
    } catch {
      connection = null;
      throw storeUnavailable();
    }
  }

  const networkTimeoutMs = timeoutMs * NETWORK_CALL_TIMEOUT_FACTOR;

  async function loadCloudPlans(): Promise<ChosenPlan[]> {
    const products = await call(
      () =>
        fetchProducts({ skus: [CLOUD_SUBSCRIPTION_PRODUCT_ID], type: "subs" }),
      networkTimeoutMs,
    );
    const product = (products ?? []).find(
      (item) => item.id === CLOUD_SUBSCRIPTION_PRODUCT_ID,
    );
    const offers =
      product && "subscriptionOffers" in product
        ? (product.subscriptionOffers ?? [])
        : [];
    return choosePlans(offers);
  }

  // Like `purchase`, the sheet is neither retried nor timed.
  async function openSubscriptionSheet(
    offerToken: string,
    storeAccountRef: string,
    replacedToken: string | null,
  ): Promise<StoreSubscriptionPurchaseOutcome> {
    try {
      await connect();
      await requestPurchase({
        request: {
          google: {
            skus: [CLOUD_SUBSCRIPTION_PRODUCT_ID],
            subscriptionOffers: [
              { sku: CLOUD_SUBSCRIPTION_PRODUCT_ID, offerToken },
            ],
            obfuscatedAccountId: storeAccountRef,
            ...(replacedToken === null
              ? {}
              : {
                  purchaseToken: replacedToken,
                  subscriptionProductReplacementParams: {
                    oldProductId: CLOUD_SUBSCRIPTION_PRODUCT_ID,
                    replacementMode: PLAN_CHANGE_REPLACEMENT_MODE,
                  },
                }),
          },
        },
        type: "subs",
      });
      return "completed";
    } catch (error) {
      const code = errorCodeOf(error);
      if (code === USER_CANCELLED) {
        return "cancelled";
      }
      if (code === ALREADY_OWNED) {
        return "already_owned";
      }
      connection = null;
      throw storeUnavailable();
    }
  }

  return {
    supported,

    async loadProduct(productId: string): Promise<StoreProduct | null> {
      const products = await call(
        () => fetchProducts({ skus: [productId], type: "in-app" }),
        networkTimeoutMs,
      );
      const product = (products ?? []).find((item) => item.id === productId);
      return product
        ? { productId: product.id, displayPrice: product.displayPrice }
        : null;
    },

    async listPurchases(): Promise<readonly StorePurchase[]> {
      const purchases = await call(() => getAvailablePurchases());
      return purchases.flatMap((purchase) =>
        productIdsOf(purchase).map((productId) => ({
          productId,
          state: toState(purchase),
          acknowledged: isAcknowledged(purchase),
        })),
      );
    },

    // Not retried and not timed: the purchase sheet is the user's, and a
    // retry would open it a second time.
    async purchase(productId: string): Promise<StorePurchaseOutcome> {
      try {
        await connect();
        await requestPurchase({
          request: { google: { skus: [productId] } },
          type: "in-app",
        });
        return "completed";
      } catch (error) {
        if (errorCodeOf(error) === USER_CANCELLED) {
          return "cancelled";
        }
        connection = null;
        throw storeUnavailable();
      }
    },

    async acknowledge(productId: string): Promise<void> {
      const purchases = await call(() => getAvailablePurchases());
      const owed = purchases.find(
        (purchase) =>
          purchase.purchaseState === "purchased" &&
          !isAcknowledged(purchase) &&
          productIdsOf(purchase).includes(productId),
      );
      if (!owed) {
        return;
      }
      // Not consumable is the acknowledge path; consumable would consume the
      // purchase and let the store sell the product again.
      await call(
        () => finishTransaction({ purchase: owed, isConsumable: false }),
        networkTimeoutMs,
      );
    },

    async loadSubscriptionPlans(): Promise<readonly StoreSubscriptionPlan[]> {
      return (await loadCloudPlans()).map(({ plan }) => plan);
    },

    // Offers are re-read here so the sheet opens with an offer the store just
    // returned. Like `purchase`, the sheet itself is neither retried nor timed.
    async purchaseSubscription(
      basePlanId: CloudSubscriptionBasePlanId,
      storeAccountRef: string,
    ): Promise<StoreSubscriptionPurchaseOutcome> {
      // The managed cloud refuses a purchase that names no account reference,
      // so a sheet without one would only lead to a refund.
      if (storeAccountRef === "") {
        throw storeUnavailable();
      }
      const chosen = (await loadCloudPlans()).find(
        ({ plan }) => plan.basePlanId === basePlanId,
      );
      if (!chosen) {
        throw storeUnavailable();
      }
      return openSubscriptionSheet(chosen.offerToken, storeAccountRef, null);
    },

    // The store holds at most one cloud subscription per store account; that
    // purchase is the one replaced. Its token is passed to the store here and
    // goes nowhere else.
    async switchSubscriptionToYearly(
      storeAccountRef: string,
    ): Promise<StorePlanChangeOutcome> {
      if (storeAccountRef === "") {
        throw storeUnavailable();
      }
      const purchases = await call(() => getAvailablePurchases());
      const current = purchases.find(
        (purchase) =>
          purchase.purchaseState === "purchased" &&
          isAcknowledged(purchase) &&
          productIdsOf(purchase).includes(CLOUD_SUBSCRIPTION_PRODUCT_ID),
      );
      const replacedToken = current?.purchaseToken;
      if (
        !current ||
        typeof replacedToken !== "string" ||
        replacedToken === "" ||
        planIdOf(current) === "yearly" ||
        // Another Ovumcy account's purchase on this Google account: replacing
        // it would charge for a plan the managed cloud refuses to link here.
        accountRefOf(current) !== storeAccountRef
      ) {
        return "not_switchable";
      }
      // A plan change never carries a free-trial offer.
      const yearlyOfferToken = (await loadCloudPlans()).find(
        ({ plan }) => plan.basePlanId === "yearly",
      )?.baseOfferToken;
      if (!yearlyOfferToken) {
        throw storeUnavailable();
      }
      const outcome = await openSubscriptionSheet(
        yearlyOfferToken,
        storeAccountRef,
        replacedToken,
      );
      // Refused as already owned: the store account is on the yearly plan.
      return outcome === "already_owned" ? "not_switchable" : outcome;
    },

    // One purchase at a time, so a refusal or a slow answer for one token
    // never races another. The token goes to the callback and nowhere else:
    // the summary carries counts only, and a callback that throws is counted,
    // never rethrown, so its error cannot carry the token out.
    async handOffSubscriptionPurchases(
      handOff: StoreHandoffCallback,
      storeAccountRef: string,
    ): Promise<StoreHandoffSummary> {
      const purchases = await call(() => getAvailablePurchases());
      const cloud = purchases.filter(
        (purchase) =>
          !isAcknowledged(purchase) &&
          productIdsOf(purchase).includes(CLOUD_SUBSCRIPTION_PRODUCT_ID),
      );
      const owed = cloud.filter(
        (purchase) =>
          purchase.purchaseState === "purchased" &&
          storeAccountRef !== "" &&
          accountRefOf(purchase) === storeAccountRef,
      );
      // A pending purchase — or one in a state the adapter does not know —
      // cannot be handed over yet, but may be owed one once it settles; one
      // naming another account stays owed to that account. Both count as
      // retry later, without a callback.
      const heldBack = cloud.length - owed.length;
      const summary: StoreHandoffSummary = {
        owed: owed.length + heldBack,
        handedOver: 0,
        refused: 0,
        retryLater: heldBack,
      };
      for (const purchase of owed) {
        const token = purchase.purchaseToken;
        let result: StoreHandoffResult = "retry_later";
        if (typeof token === "string" && token !== "") {
          try {
            result = await handOff(token);
          } catch {
            result = "retry_later";
          }
        }
        if (result === "handed_over") {
          summary.handedOver += 1;
        } else if (result === "refused") {
          summary.refused += 1;
        } else {
          summary.retryLater += 1;
        }
      }
      return summary;
    },
  };
}

export const storeClient: StoreClient = createStoreClient();
