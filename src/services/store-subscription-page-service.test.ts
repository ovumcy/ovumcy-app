import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  ANDROID_PACKAGE_NAME,
  STORE_SUBSCRIPTION_PAGE_URL,
  openStoreSubscriptionPage,
} from "./store-subscription-page-service";

const mockOpenURL = jest.fn();
jest.mock("expo-linking", () => ({
  openURL: (url: string) => mockOpenURL(url),
}));

describe("store subscription page", () => {
  beforeEach(() => {
    mockOpenURL.mockReset();
  });

  it("names the app's own package", () => {
    const appConfig = JSON.parse(
      readFileSync(join(__dirname, "..", "..", "app.json"), "utf8"),
    ) as { expo: { android: { package: string } } };

    expect(ANDROID_PACKAGE_NAME).toBe(appConfig.expo.android.package);
  });

  it("is Google Play's subscriptions page naming only the product and the package", () => {
    const url = new URL(STORE_SUBSCRIPTION_PAGE_URL);

    expect(`${url.origin}${url.pathname}`).toBe(
      "https://play.google.com/store/account/subscriptions",
    );
    expect([...url.searchParams.entries()]).toEqual([
      ["sku", "ovumcy_cloud"],
      ["package", "app.ovumcy.mobile"],
    ]);
  });

  it("opens the page and reports whether the platform did", async () => {
    mockOpenURL.mockResolvedValueOnce(true);
    await expect(openStoreSubscriptionPage()).resolves.toBe(true);
    expect(mockOpenURL).toHaveBeenCalledWith(STORE_SUBSCRIPTION_PAGE_URL);

    mockOpenURL.mockRejectedValueOnce(new Error("no handler"));
    await expect(openStoreSubscriptionPage()).resolves.toBe(false);
  });
});
