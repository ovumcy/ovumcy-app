import type { StoreClient } from "../billing/store-contract";
import {
  CLOUD_SUBSCRIPTION_PURCHASE_ENABLED,
  cloudSubscriptionStore,
  loadCloudSubscriptionPlans,
} from "./cloud-subscription-service";

jest.mock("../billing/store-client", () => ({ storeClient: { supported: false } }));

function createClient(overrides: Partial<StoreClient> = {}) {
  return {
    supported: true,
    loadProduct: jest.fn(),
    listPurchases: jest.fn(),
    purchase: jest.fn(),
    acknowledge: jest.fn(),
    loadSubscriptionPlans: jest
      .fn()
      .mockResolvedValue([
        { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: true },
      ]),
    purchaseSubscription: jest.fn().mockResolvedValue("completed"),
    switchSubscriptionToYearly: jest.fn().mockResolvedValue("completed"),
    handOffSubscriptionPurchases: jest
      .fn()
      .mockResolvedValue({ owed: 0, handedOver: 0, refused: 0, retryLater: 0 }),
    ...overrides,
  } satisfies StoreClient;
}

describe("cloud subscription service", () => {
  it("is switched on", () => {
    expect(CLOUD_SUBSCRIPTION_PURCHASE_ENABLED).toBe(true);
  });

  it("contacts no store while the purchase affordance is switched off", async () => {
    const client = createClient();

    await expect(loadCloudSubscriptionPlans({ client, enabled: false })).resolves.toEqual([]);
    expect(cloudSubscriptionStore({ client, enabled: false })).toBeNull();
    expect(client.loadSubscriptionPlans).not.toHaveBeenCalled();
  });

  it("contacts nothing where the build has no store", async () => {
    const client = createClient({ supported: false });

    await expect(loadCloudSubscriptionPlans({ client })).resolves.toEqual([]);
    expect(cloudSubscriptionStore({ client })).toBeNull();
    expect(client.loadSubscriptionPlans).not.toHaveBeenCalled();
  });

  it("uses the app's own store when none is passed", async () => {
    // The app's store in this test is a build without one.
    expect(cloudSubscriptionStore()).toBeNull();
    await expect(loadCloudSubscriptionPlans()).resolves.toEqual([]);
  });

  it("fails closed when the store errors", async () => {
    const client = createClient({
      loadSubscriptionPlans: jest.fn().mockRejectedValue(new Error("store_unavailable")),
    });

    await expect(loadCloudSubscriptionPlans({ client })).resolves.toEqual([]);
  });

  it("returns the store's plans", async () => {
    await expect(loadCloudSubscriptionPlans({ client: createClient() })).resolves.toEqual([
      { basePlanId: "yearly", displayPrice: "€34.99", freeTrial: true },
    ]);
  });

  it("hands the handoff service only the subscription operations", async () => {
    const client = createClient();
    const store = cloudSubscriptionStore({ client });
    const handOff = jest.fn();

    expect(Object.keys(store ?? {}).sort()).toEqual([
      "handOffSubscriptionPurchases",
      "purchaseSubscription",
      "switchSubscriptionToYearly",
    ]);
    await expect(store?.purchaseSubscription("monthly", "ref")).resolves.toBe("completed");
    await expect(store?.switchSubscriptionToYearly("ref")).resolves.toBe("completed");
    await store?.handOffSubscriptionPurchases(handOff, "ref");
    expect(client.purchaseSubscription).toHaveBeenCalledWith("monthly", "ref");
    expect(client.switchSubscriptionToYearly).toHaveBeenCalledWith("ref");
    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledWith(handOff, "ref");
    expect(client.purchase).not.toHaveBeenCalled();
    expect(client.acknowledge).not.toHaveBeenCalled();
  });
});
