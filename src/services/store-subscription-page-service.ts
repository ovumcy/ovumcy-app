// "Manage subscription": Google Play's own subscriptions page, opened by the
// OS. The address names only the product and the app's package — no account
// reference, login or token — and opening it starts no store client
// (docs/sync-trust-model.md, Subscription door).

import { openURL } from "expo-linking";

import { CLOUD_SUBSCRIPTION_PRODUCT_ID } from "../billing/store-contract";

// Must match `android.package` in app.json.
export const ANDROID_PACKAGE_NAME = "app.ovumcy.mobile";

export const STORE_SUBSCRIPTION_PAGE_URL =
  "https://play.google.com/store/account/subscriptions" +
  `?sku=${CLOUD_SUBSCRIPTION_PRODUCT_ID}&package=${ANDROID_PACKAGE_NAME}`;

/** Resolves `false` when the platform refuses to open the page. */
export async function openStoreSubscriptionPage(): Promise<boolean> {
  try {
    await openURL(STORE_SUBSCRIPTION_PAGE_URL);
    return true;
  } catch {
    return false;
  }
}
