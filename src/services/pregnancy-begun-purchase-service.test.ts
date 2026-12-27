import type { StoreClient, StorePurchase } from "../billing/store-contract";
import {
  createDefaultManagedBillingCacheRecord,
  type ManagedBillingCacheRecord,
} from "../storage/local/storage-contract";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import {
  buyPregnancyModule,
  settleBegunModulePurchaseAtLaunch,
} from "./pregnancy-begun-purchase-service";

const BEGUN: ManagedBillingCacheRecord = {
  ...createDefaultManagedBillingCacheRecord(),
  modulePurchaseBegun: true,
};
const unavailable = () => Promise.reject(new Error("store_unavailable"));

function createStorage(record = createDefaultManagedBillingCacheRecord()) {
  let stored: ManagedBillingCacheRecord = record;
  const storage = createLocalAppStorageMock({
    readManagedBillingCacheRecord: jest.fn(async () => stored),
    writeManagedBillingCacheRecord: jest.fn(async (next) => {
      stored = next;
    }),
  });
  return { storage, isNoted: () => stored.modulePurchaseBegun === true };
}

function createClient(purchases: StorePurchase[] = []) {
  return {
    supported: true,
    loadProduct: jest.fn(),
    listPurchases: jest.fn(async () => purchases),
    purchase: jest.fn().mockResolvedValue("completed"),
    acknowledge: jest.fn().mockResolvedValue(undefined),
    loadSubscriptionPlans: jest.fn(),
    purchaseSubscription: jest.fn(),
    switchSubscriptionToYearly: jest.fn(),
    handOffSubscriptionPurchases: jest.fn(),
  } satisfies { [K in keyof StoreClient]: unknown };
}

function module(overrides: Partial<StorePurchase> = {}): StorePurchase {
  return {
    productId: "pregnancy_module",
    state: "purchased",
    acknowledged: false,
    ...overrides,
  };
}

describe("buyPregnancyModule", () => {
  it.each([
    ["owned", [module()]],
    ["pending", [module({ state: "pending" })]],
  ] as const)(
    "notes the purchase before the sheet opens and keeps the note while it is unsettled (%s)",
    async (result, purchases) => {
      const { storage, isNoted } = createStorage();
      const client = createClient([...purchases]);
      let notedAtSheet = false;
      client.purchase.mockImplementation(async () => {
        notedAtSheet = isNoted();
        return "completed";
      });

      await expect(buyPregnancyModule(storage, client)).resolves.toBe(result);
      expect(notedAtSheet).toBe(true);
      expect(isNoted()).toBe(true);
    },
  );

  it("opens no sheet when the note cannot be stored", async () => {
    const { storage } = createStorage();
    jest.mocked(storage.writeManagedBillingCacheRecord).mockRejectedValue(new Error("full"));
    const client = createClient();

    await expect(buyPregnancyModule(storage, client)).resolves.toBe("unavailable");
    expect(client.purchase).not.toHaveBeenCalled();
  });

  it("clears the note on a cancelled sheet with no purchase behind it", async () => {
    const { storage, isNoted } = createStorage();
    const client = createClient();
    client.purchase.mockResolvedValue("cancelled");

    await expect(buyPregnancyModule(storage, client)).resolves.toBe("cancelled");
    expect(isNoted()).toBe(false);
  });

  it("keeps the note when the sheet failed: the payment may still land", async () => {
    const { storage, isNoted } = createStorage();
    const client = createClient();
    client.purchase.mockImplementation(unavailable);

    await expect(buyPregnancyModule(storage, client)).resolves.toBe("unavailable");
    expect(isNoted()).toBe(true);
  });
});

describe("settleBegunModulePurchaseAtLaunch", () => {
  it("acknowledges at launch a payment that ended after the app was closed", async () => {
    const { storage, isNoted } = createStorage();
    const pending = createClient([module({ state: "pending" })]);
    await buyPregnancyModule(storage, pending);
    expect(pending.acknowledge).not.toHaveBeenCalled();

    const charged = createClient([module()]);
    await settleBegunModulePurchaseAtLaunch(storage, charged);
    expect(charged.acknowledge.mock.calls).toEqual([["pregnancy_module"]]);
    expect(isNoted()).toBe(true);

    await settleBegunModulePurchaseAtLaunch(
      storage,
      createClient([module({ acknowledged: true })]),
    );
    expect(isNoted()).toBe(false);
  });

  it("reads no store at launch while no purchase was begun", async () => {
    const { storage } = createStorage();
    const client = createClient([module()]);

    await settleBegunModulePurchaseAtLaunch(storage, client);
    expect(client.listPurchases).not.toHaveBeenCalled();

    jest.mocked(storage.readManagedBillingCacheRecord).mockRejectedValue(new Error("io"));
    await expect(
      settleBegunModulePurchaseAtLaunch(storage, client),
    ).resolves.toBeUndefined();
    expect(client.listPurchases).not.toHaveBeenCalled();
  });

  it.each([
    ["the payment is pending", async () => [module({ state: "pending" })]],
    ["the store cannot be read", unavailable],
  ])("keeps the note at launch when %s", async (_name, listPurchases) => {
    const { storage, isNoted } = createStorage(BEGUN);
    const client = { ...createClient(), listPurchases: jest.fn(listPurchases) };

    await settleBegunModulePurchaseAtLaunch(storage, client);
    expect(client.listPurchases).toHaveBeenCalledTimes(1);
    expect(isNoted()).toBe(true);
  });

  it.each([
    ["the store holds no purchase", []],
    ["the store holds only another product", [module({ productId: "ovumcy_cloud" })]],
  ])("clears the note at launch when %s", async (_name, purchases) => {
    const { storage, isNoted } = createStorage(BEGUN);
    const client = createClient(purchases);

    await settleBegunModulePurchaseAtLaunch(storage, client);
    expect(client.acknowledge).not.toHaveBeenCalled();
    expect(isNoted()).toBe(false);
  });

  it("leaves the note to a purchase begun during the launch check", async () => {
    const { storage, isNoted } = createStorage(BEGUN);
    let answer: (purchases: StorePurchase[]) => void = () => undefined;
    const slow = {
      ...createClient(),
      listPurchases: jest.fn(
        () =>
          new Promise<StorePurchase[]>((resolve) => {
            answer = resolve;
          }),
      ),
    };

    const check = settleBegunModulePurchaseAtLaunch(storage, slow);
    await buyPregnancyModule(storage, createClient([module({ state: "pending" })]));
    answer([]);
    await check;

    expect(isNoted()).toBe(true);
  });
});
