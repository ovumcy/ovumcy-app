// The on-device note that a purchase of the pregnancy module was begun
// (docs/sync-trust-model.md, Purchase flows). The store refunds a purchase the
// app has not acknowledged for three days, and the acknowledgment starts only
// with a read of the store, so a payment that ends after the sheet closed, or
// after the app was killed, needs a read at a later launch. The note is a bare
// boolean and never ownership: only the store's own record answers that.

import type { StoreClient } from "../billing/store-contract";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import {
  purchasePregnancyModule,
  settlePregnancyModulePurchase,
  type PregnancyPurchaseResult,
} from "./pregnancy-purchase-service";

// Counts purchases begun in this process. A launch check that overlapped one
// cannot tell whether its store read saw the new purchase, so it leaves the
// note alone.
let purchasesBegun = 0;

/**
 * Buys the module with the note set before the sheet opens; a note that cannot
 * be stored opens no sheet. A cancelled sheet with nothing in the store clears
 * it. Every other answer keeps it, "owned" included: the acknowledgment was
 * only started, and the next launch sees whether the store holds it.
 */
export async function buyPregnancyModule(
  storage: LocalAppStorage,
  client?: StoreClient,
): Promise<PregnancyPurchaseResult> {
  purchasesBegun += 1;
  const begun = purchasesBegun;
  try {
    await storage.updateManagedBillingCacheRecord((current) => ({
      ...current,
      modulePurchaseBegun: true,
    }));
  } catch {
    return "unavailable";
  }
  const result = await purchasePregnancyModule(client);
  if (result === "cancelled") {
    await clearNote(storage, begun);
  }
  return result;
}

/**
 * The launch task: reads the store only while the note is set, which also
 * starts the acknowledgment a paid purchase owes. The note is cleared once the
 * store holds the purchase as acknowledged, or holds none; a pending or not yet
 * acknowledged purchase and an unreadable store keep it. Never throws.
 */
export async function settleBegunModulePurchaseAtLaunch(
  storage: LocalAppStorage,
  client?: StoreClient,
): Promise<void> {
  const begunAtStart = purchasesBegun;
  try {
    const record = await storage.readManagedBillingCacheRecord();
    if (record.modulePurchaseBegun !== true) {
      return;
    }
  } catch {
    return;
  }
  if (await settlePregnancyModulePurchase(client)) {
    await clearNote(storage, begunAtStart);
  }
}

// Best effort: a note left behind costs one more store read at launch.
async function clearNote(
  storage: LocalAppStorage,
  begunWhenRead: number,
): Promise<void> {
  try {
    await storage.updateManagedBillingCacheRecord((current) => {
      if (
        current.modulePurchaseBegun !== true ||
        purchasesBegun !== begunWhenRead
      ) {
        return null;
      }
      const next = { ...current };
      delete next.modulePurchaseBegun;
      return next;
    });
  } catch {
    // Kept for the next launch.
  }
}
