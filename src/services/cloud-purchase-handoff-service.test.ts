import type { StoreClient, StoreHandoffCallback } from "../billing/store-contract";
import type { SyncSecretStore } from "../security/sync-secret-store";
import {
  createDefaultManagedBillingCacheRecord,
  type LocalAppStorage,
  type ManagedBillingCacheRecord,
} from "../storage/local/storage-contract";
import * as sessionCall from "../sync/managed-session-call";
import { endManagedSessionRefresh } from "../sync/managed-session-refresh-service";
import { advanceSyncWipeEpoch } from "../sync/sync-wipe-epoch";
import {
  handOffCloudPurchases,
  handOffOwedCloudPurchasesAtLaunch,
  purchaseCloudSubscription,
  switchCloudSubscriptionToYearly,
} from "./cloud-purchase-handoff-service";
import * as premium from "./managed-premium-features-service";

jest.mock("./managed-premium-features-service");
jest.mock("../sync/managed-session-call");
// The app's own store, used when a call passes none: a build without a store.
jest.mock("../billing/store-client", () => ({ storeClient: { supported: false } }));

describe("cloud purchase handoff service on the app's own store", () => {
  it("contacts nothing where the build has no store", async () => {
    const { deps } = createDeps(OWED);

    await expect(purchaseCloudSubscription("yearly", deps)).resolves.toBe("unavailable");
    await expect(switchCloudSubscriptionToYearly(deps)).resolves.toBe("unavailable");
    await expect(handOffCloudPurchases(deps)).resolves.toBe("skipped");
    await expect(handOffOwedCloudPurchasesAtLaunch(deps)).resolves.toBeUndefined();
    expect(mockLoadBilling).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();
  });
});

const mockLoadBilling = jest.mocked(premium.loadManagedBillingSnapshotWithSource);
const mockCall = jest.mocked(sessionCall.callWithManagedSession);

const REF = "0f8fad5b-d9cb-469f-a165-70867728950e";
const TOKEN = "play-purchase-token-secret";
const OWED: ManagedBillingCacheRecord = {
  snapshot: null,
  dismissedOfferIDs: [],
  cloudPurchaseHandoffOwed: true,
};

function createClient(overrides: Partial<StoreClient> = {}) {
  return {
    supported: true,
    loadProduct: jest.fn(),
    listPurchases: jest.fn(),
    purchase: jest.fn(),
    acknowledge: jest.fn(),
    loadSubscriptionPlans: jest.fn(),
    purchaseSubscription: jest.fn().mockResolvedValue("completed"),
    switchSubscriptionToYearly: jest.fn().mockResolvedValue("completed"),
    handOffSubscriptionPurchases: jest.fn(
      async (handOff: StoreHandoffCallback) => {
        const result = await handOff(TOKEN);
        return {
          owed: 1,
          handedOver: result === "handed_over" ? 1 : 0,
          refused: result === "refused" ? 1 : 0,
          retryLater: result === "retry_later" ? 1 : 0,
        };
      },
    ),
    ...overrides,
  } satisfies StoreClient;
}

function createDeps(record: ManagedBillingCacheRecord = createDefaultManagedBillingCacheRecord()) {
  let stored = record;
  const storage = {
    readSyncPreferencesRecord: jest.fn().mockResolvedValue({ mode: "managed" }),
    readManagedBillingCacheRecord: jest.fn(async () => stored),
    writeManagedBillingCacheRecord: jest.fn(async (next: ManagedBillingCacheRecord) => {
      stored = next;
    }),
    updateManagedBillingCacheRecord: jest.fn(
      async (update: (current: ManagedBillingCacheRecord) => ManagedBillingCacheRecord | null) => {
        const next = update(await storage.readManagedBillingCacheRecord());
        if (next !== null) {
          await storage.writeManagedBillingCacheRecord(next);
        }
        return next ?? stored;
      },
    ),
  } as unknown as LocalAppStorage;
  const secretStore = {
    readSyncSecrets: jest.fn().mockResolvedValue({ managedAuthSessionToken: "s" }),
  } as unknown as SyncSecretStore;
  return { deps: { storage, secretStore }, current: () => stored };
}

function liveBilling(storeAccountRef: string | null, source: "live" | "cache" = "live") {
  mockLoadBilling.mockResolvedValue({
    billing: {
      hasActivePlan: false,
      premiumFeatures: premium.EMPTY_MANAGED_PREMIUM_FEATURES,
      activeSubscription: null,
      offers: [],
      storeAccountRef,
    },
    source,
  } as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  liveBilling(REF);
});

describe("cloud purchase handoff service", () => {
  it("contacts no store while switched off", async () => {
    const client = createClient();
    const { deps } = createDeps(OWED);

    await expect(
      purchaseCloudSubscription("yearly", deps, { client, enabled: false }),
    ).resolves.toBe("unavailable");
    await expect(handOffCloudPurchases(deps, { client, enabled: false })).resolves.toBe("skipped");
    expect(client.purchaseSubscription).not.toHaveBeenCalled();
    expect(client.handOffSubscriptionPurchases).not.toHaveBeenCalled();
    expect(mockLoadBilling).not.toHaveBeenCalled();
  });

  it("opens the sheet with a live snapshot's reference and marks the handoff owed first", async () => {
    liveBilling(REF);
    const { deps, current } = createDeps();
    const client = createClient({
      purchaseSubscription: jest.fn(async () => {
        expect(current().cloudPurchaseHandoffOwed).toBe(true);
        return "completed" as const;
      }),
    });

    await expect(purchaseCloudSubscription("yearly", deps, { client })).resolves.toBe("completed");
    expect(client.purchaseSubscription).toHaveBeenCalledWith("yearly", REF);
    expect(mockLoadBilling).toHaveBeenCalledWith(
      deps.storage, deps.secretStore, "managed", undefined, expect.any(Date), { liveOnly: true },
    );
  });

  it.each([
    ["no reference", () => liveBilling(null)],
    ["a cached snapshot", () => liveBilling(REF, "cache")],
    ["no snapshot", () => mockLoadBilling.mockResolvedValue(null)],
    ["a failed snapshot read", () => mockLoadBilling.mockRejectedValue(new Error("boom"))],
  ])("does not open the sheet with %s", async (_name, arrange) => {
    arrange();
    const { deps, current } = createDeps();
    const client = createClient();

    await expect(purchaseCloudSubscription("yearly", deps, { client })).resolves.toBe(
      "account_unconfirmed",
    );
    expect(client.purchaseSubscription).not.toHaveBeenCalled();
    expect(current().cloudPurchaseHandoffOwed).toBeUndefined();
  });

  it("opens no sheet under a guest session", async () => {
    const { deps, current } = createDeps();
    jest.mocked(deps.storage.readSyncPreferencesRecord).mockResolvedValue({
      mode: "managed",
      guestSessionExpiresAt: "2027-01-10T00:00:00.000Z",
    } as never);
    const client = createClient();

    await expect(purchaseCloudSubscription("yearly", deps, { client })).resolves.toBe(
      "account_unconfirmed",
    );
    await expect(switchCloudSubscriptionToYearly(deps, { client })).resolves.toBe(
      "account_unconfirmed",
    );
    expect(client.purchaseSubscription).not.toHaveBeenCalled();
    expect(client.switchSubscriptionToYearly).not.toHaveBeenCalled();
    expect(mockLoadBilling).not.toHaveBeenCalled();
    expect(current().cloudPurchaseHandoffOwed).toBeUndefined();
  });

  it("passes the store's already-owned answer through", async () => {
    liveBilling(REF);
    const { deps } = createDeps();
    const client = createClient({ purchaseSubscription: jest.fn().mockResolvedValue("already_owned") });

    await expect(purchaseCloudSubscription("monthly", deps, { client })).resolves.toBe("already_owned");
  });

  it("fails closed when the store errors", async () => {
    liveBilling(REF);
    const { deps } = createDeps();
    const client = createClient({
      purchaseSubscription: jest.fn().mockRejectedValue(new Error("store_unavailable")),
    });

    await expect(purchaseCloudSubscription("monthly", deps, { client })).resolves.toBe("unavailable");
  });

  it("switches to yearly under a live snapshot's reference, marking the handoff owed first", async () => {
    liveBilling(REF);
    const { deps, current } = createDeps();
    const client = createClient({
      switchSubscriptionToYearly: jest.fn(async () => {
        expect(current().cloudPurchaseHandoffOwed).toBe(true);
        return "completed" as const;
      }),
    });

    await expect(switchCloudSubscriptionToYearly(deps, { client })).resolves.toBe("completed");
    expect(client.switchSubscriptionToYearly).toHaveBeenCalledWith(REF);
    expect(client.purchaseSubscription).not.toHaveBeenCalled();
  });

  it.each([
    ["not_switchable", jest.fn().mockResolvedValue("not_switchable")],
    ["cancelled", jest.fn().mockResolvedValue("cancelled")],
    ["unavailable", jest.fn().mockRejectedValue(new Error("store_unavailable"))],
  ])("answers %s for the store's plan-change outcome", async (expected, switchSubscriptionToYearly) => {
    liveBilling(REF);
    const { deps } = createDeps();

    await expect(
      switchCloudSubscriptionToYearly(deps, { client: createClient({ switchSubscriptionToYearly }) }),
    ).resolves.toBe(expected);
  });

  it("opens no plan-change sheet without a live reference or while switched off", async () => {
    liveBilling(REF, "cache");
    const { deps, current } = createDeps();
    const client = createClient();

    await expect(switchCloudSubscriptionToYearly(deps, { client })).resolves.toBe(
      "account_unconfirmed",
    );
    await expect(
      switchCloudSubscriptionToYearly(deps, { client, enabled: false }),
    ).resolves.toBe("unavailable");
    expect(client.switchSubscriptionToYearly).not.toHaveBeenCalled();
    expect(current().cloudPurchaseHandoffOwed).toBeUndefined();
  });

  it("hands the token straight to the managed API and clears the mark on success", async () => {
    const registerPlayPurchase = jest.fn().mockResolvedValue({ ok: true, billing: {} });
    mockCall.mockImplementation(async (_store, call) => call("session"));
    const { deps, current } = createDeps(OWED);
    const client = createClient();
    const now = new Date("2026-11-30T12:00:00.000Z");

    await expect(
      handOffCloudPurchases(
        { ...deps, managedClientFactory: () => ({ registerPlayPurchase }) as never },
        { client, now },
      ),
    ).resolves.toBe("handed_over");
    expect(registerPlayPurchase).toHaveBeenCalledWith("session", TOKEN);
    expect(mockCall).toHaveBeenCalledWith(
      deps.secretStore,
      expect.any(Function),
      expect.objectContaining({ now }),
    );
    expect(current().cloudPurchaseHandoffOwed).toBeUndefined();
    // The snapshot the handoff answered is not written here: premium follows
    // only the plan check that reads the snapshot next.
    expect(current().snapshot).toBeNull();
    // The mark is a bare boolean: no storage write carries the token.
    expect(
      JSON.stringify(jest.mocked(deps.storage.writeManagedBillingCacheRecord).mock.calls),
    ).not.toContain(TOKEN);
  });

  it.each([
    ["purchase_bound_to_other_account", "bound_to_other_account"],
    ["purchase_not_verified", "refused"],
  ])("clears the mark and grants nothing on the terminal refusal %s", async (errorCode, status) => {
    mockCall.mockResolvedValue({ ok: false, errorCode } as never);
    const { deps, current } = createDeps(OWED);

    await expect(handOffCloudPurchases(deps, { client: createClient() })).resolves.toBe(status);
    expect(current().cloudPurchaseHandoffOwed).toBeUndefined();
    expect(current().snapshot).toBeNull();
  });

  it.each([
    ["generic", "refused"],
    ["invalid_request", "refused"],
    ["account_not_found", "refused"],
    ["network_failed", "retry_later"],
    ["billing_provider_unavailable", "retry_later"],
    ["purchase_pending", "retry_later"],
    ["rate_limited", "retry_later"],
  ])("keeps the mark and grants nothing on %s", async (errorCode, status) => {
    mockCall.mockResolvedValue({ ok: false, errorCode } as never);
    const { deps, current } = createDeps(OWED);

    await expect(handOffCloudPurchases(deps, { client: createClient() })).resolves.toBe(status);
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(current().snapshot).toBeNull();
  });

  it.each([
    ["a handoff", { ok: true, billing: {} }],
    ["a terminal refusal", { ok: false, errorCode: "purchase_not_verified" }],
  ])("keeps the mark after %s while another purchase is still retried later", async (_label, answer) => {
    mockCall.mockResolvedValue(answer as never);
    const { deps, current } = createDeps(OWED);
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn(async (handOff: StoreHandoffCallback) => {
        const result = await handOff(TOKEN);
        return {
          owed: 2,
          handedOver: result === "handed_over" ? 1 : 0,
          refused: result === "refused" ? 1 : 0,
          retryLater: 1,
        };
      }),
    });

    await handOffCloudPurchases(deps, { client });
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
  });

  it("keeps the mark when the store walk fails", async () => {
    const { deps, current } = createDeps(OWED);
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn().mockRejectedValue(new Error("store_unavailable")),
    });

    await expect(handOffCloudPurchases(deps, { client })).resolves.toBe("retry_later");
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
  });

  it("clears the mark when the store holds no unacknowledged purchase", async () => {
    const { deps, current } = createDeps(OWED);
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn().mockResolvedValue({ owed: 0, handedOver: 0, refused: 0, retryLater: 0 }),
    });

    await expect(handOffCloudPurchases(deps, { client })).resolves.toBe("none_owed");
    expect(current().cloudPurchaseHandoffOwed).toBeUndefined();
  });

  it.each([
    ["no managed session", (deps: ReturnType<typeof createDeps>["deps"]) =>
      jest.mocked(deps.secretStore.readSyncSecrets).mockResolvedValue(null)],
    ["a self-hosted mode", (deps: ReturnType<typeof createDeps>["deps"]) =>
      jest.mocked(deps.storage.readSyncPreferencesRecord).mockResolvedValue({ mode: "self_hosted" } as never)],
  ])("reads no store with %s", async (_name, arrange) => {
    const { deps } = createDeps(OWED);
    arrange(deps);
    const client = createClient();

    await expect(handOffCloudPurchases(deps, { client })).resolves.toBe("skipped");
    expect(client.handOffSubscriptionPurchases).not.toHaveBeenCalled();
  });

  it("reads no store and keeps the mark under a guest session", async () => {
    const { deps, current } = createDeps(OWED);
    jest.mocked(deps.storage.readSyncPreferencesRecord).mockResolvedValue({
      mode: "managed",
      guestSessionExpiresAt: "2027-01-10T00:00:00.000Z",
    } as never);
    const client = createClient();

    await expect(handOffCloudPurchases(deps, { client })).resolves.toBe("skipped");
    await handOffOwedCloudPurchasesAtLaunch(deps, { client });
    expect(client.handOffSubscriptionPurchases).not.toHaveBeenCalled();
    expect(mockLoadBilling).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();
    expect(current()).toEqual(OWED);
  });

  it.each([
    ["no live snapshot", () => mockLoadBilling.mockResolvedValue(null)],
    ["a snapshot without a reference", () => liveBilling(null)],
    ["the offline-grace cache", () => liveBilling(REF, "cache")],
    ["a failed snapshot read", () => mockLoadBilling.mockRejectedValue(new Error("boom"))],
  ])("reads no store and keeps the mark with %s", async (_name, arrange) => {
    arrange();
    const { deps, current } = createDeps(OWED);
    const client = createClient();

    await expect(handOffCloudPurchases(deps, { client })).resolves.toBe("retry_later");
    expect(client.handOffSubscriptionPurchases).not.toHaveBeenCalled();
    expect(current()).toEqual(OWED);
  });

  it("hands over only under the live account's reference", async () => {
    mockCall.mockResolvedValue({ ok: true } as never);
    const { deps } = createDeps(OWED);
    const client = createClient();

    await expect(handOffCloudPurchases(deps, { client })).resolves.toBe("handed_over");
    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledWith(expect.any(Function), REF);
    expect(mockLoadBilling).toHaveBeenCalledWith(
      deps.storage,
      deps.secretStore,
      "managed",
      undefined,
      expect.any(Date),
      { liveOnly: true },
    );
  });

  it.each([
    ["kept", OWED],
    ["set", createDefaultManagedBillingCacheRecord()],
  ])("leaves the mark %s over a purchase owed to another account", async (_name, record) => {
    const { deps, current } = createDeps(record);
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn().mockResolvedValue({ owed: 1, handedOver: 0, refused: 0, retryLater: 1 }),
    });

    await expect(handOffCloudPurchases(deps, { client })).resolves.toBe("retry_later");
    expect(mockCall).not.toHaveBeenCalled();
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(current().cloudPurchaseHandoffRetry).toBeUndefined();
  });

  it.each([
    ["the mark unset", createDefaultManagedBillingCacheRecord(), {}],
    ["the flag off", OWED, { enabled: false }],
  ])("touches no store at launch with %s", async (_name, record, options) => {
    const { deps } = createDeps(record);
    const client = createClient();

    await handOffOwedCloudPurchasesAtLaunch(deps, { client, ...options });
    expect(client.handOffSubscriptionPurchases).not.toHaveBeenCalled();
    expect(client.purchaseSubscription).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();
  });

  it("touches no store at launch when the mark cannot be read", async () => {
    const { deps } = createDeps(OWED);
    jest.mocked(deps.storage.readManagedBillingCacheRecord).mockRejectedValue(new Error("io"));
    const client = createClient();

    await expect(handOffOwedCloudPurchasesAtLaunch(deps, { client })).resolves.toBeUndefined();
    expect(client.handOffSubscriptionPurchases).not.toHaveBeenCalled();
  });

  it("hands the owed purchase over at launch while the mark is set", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "network_failed" } as never);
    const { deps, current } = createDeps(OWED);
    const client = createClient();

    await handOffOwedCloudPurchasesAtLaunch(deps, { client });
    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledTimes(1);
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
  });
});

describe("cloud purchase handoff retry pauses", () => {
  const T0 = new Date("2026-12-10T12:00:00.000Z");
  const at = (ms: number) => new Date(T0.getTime() + ms).toISOString();
  const HOUR = 60 * 60 * 1000;

  function twoPurchaseClient() {
    return createClient({
      handOffSubscriptionPurchases: jest.fn(async (handOff: StoreHandoffCallback) => {
        const results = [await handOff("token-a"), await handOff("token-b")];
        return {
          owed: 2,
          handedOver: results.filter((r) => r === "handed_over").length,
          refused: results.filter((r) => r === "refused").length,
          retryLater: results.filter((r) => r === "retry_later").length,
        };
      }),
    });
  }

  it("pauses the launch check 1 h, then 6 h, then daily after refusals without a terminal verdict", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "generic" } as never);
    const { deps, current } = createDeps(OWED);
    const client = createClient();

    const pauses: (string | undefined)[] = [];
    for (let pass = 0; pass < 4; pass += 1) {
      await expect(handOffCloudPurchases(deps, { client, now: T0 })).resolves.toBe("refused");
      pauses.push(current().cloudPurchaseHandoffRetry?.nextAttemptAt);
    }

    expect(pauses).toEqual([at(HOUR), at(6 * HOUR), at(24 * HOUR), at(24 * HOUR)]);
    expect(current().cloudPurchaseHandoffRetry?.attempts).toBe(4);
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(JSON.stringify(current())).not.toContain(TOKEN);
  });

  it("keeps the mark after a handoff while another purchase is refused without a terminal verdict", async () => {
    mockCall
      .mockResolvedValueOnce({ ok: true, billing: {} } as never)
      .mockResolvedValueOnce({ ok: false, errorCode: "generic" } as never);
    const { deps, current } = createDeps(OWED);

    await expect(
      handOffCloudPurchases(deps, { client: twoPurchaseClient(), now: T0 }),
    ).resolves.toBe("handed_over");
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(current().cloudPurchaseHandoffRetry).toEqual({ attempts: 1, nextAttemptAt: at(HOUR) });
  });

  it("settles the mark once every purchase was handed over or terminally refused", async () => {
    mockCall
      .mockResolvedValueOnce({ ok: true, billing: {} } as never)
      .mockResolvedValueOnce({ ok: false, errorCode: "purchase_not_verified" } as never);
    const { deps, current } = createDeps({
      ...OWED,
      cloudPurchaseHandoffRetry: { attempts: 2, nextAttemptAt: at(-HOUR) },
    });

    await handOffCloudPurchases(deps, { client: twoPurchaseClient(), now: T0 });
    expect(current()).not.toHaveProperty("cloudPurchaseHandoffOwed");
    expect(current()).not.toHaveProperty("cloudPurchaseHandoffRetry");
  });

  it.each([
    ["a refusal without a terminal verdict", "generic", { attempts: 1, nextAttemptAt: "2026-12-10T13:00:00.000Z" }],
    ["a server it could not reach", "network_failed", undefined],
  ])("marks the handoff owed again after %s once a session boundary reset the mark", async (_label, errorCode, retry) => {
    mockCall.mockResolvedValue({ ok: false, errorCode } as never);
    const { deps, current } = createDeps();

    await handOffCloudPurchases(deps, { client: createClient(), now: T0 });
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(current().cloudPurchaseHandoffRetry).toEqual(retry);
  });

  it("leaves the pause as it was after a pass that could not reach the server", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "network_failed" } as never);
    const retry = { attempts: 2, nextAttemptAt: at(-HOUR) };
    const { deps, current } = createDeps({ ...OWED, cloudPurchaseHandoffRetry: retry });

    await handOffCloudPurchases(deps, { client: createClient(), now: T0 });
    expect(current().cloudPurchaseHandoffRetry).toEqual(retry);
  });

  it("hands over at once on a plan check or sign-in while the launch check is paused", async () => {
    mockCall.mockResolvedValue({ ok: true, billing: {} } as never);
    const { deps, current } = createDeps({
      ...OWED,
      cloudPurchaseHandoffRetry: { attempts: 1, nextAttemptAt: at(HOUR) },
    });
    const client = createClient();

    await expect(handOffCloudPurchases(deps, { client, now: T0 })).resolves.toBe("handed_over");
    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledTimes(1);
    expect(current()).not.toHaveProperty("cloudPurchaseHandoffRetry");
  });

  it("waits out the pause at launch, then hands over", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "network_failed" } as never);
    const { deps } = createDeps({
      ...OWED,
      cloudPurchaseHandoffRetry: { attempts: 1, nextAttemptAt: at(HOUR) },
    });
    const client = createClient();

    await handOffOwedCloudPurchasesAtLaunch(deps, { client, now: new Date(at(HOUR - 1)) });
    expect(client.handOffSubscriptionPurchases).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();

    await handOffOwedCloudPurchasesAtLaunch(deps, { client, now: new Date(at(HOUR)) });
    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledTimes(1);
  });

  it("drops an earlier refusal's pause when a new sheet opens", async () => {
    liveBilling(REF);
    const { deps, current } = createDeps({
      ...OWED,
      cloudPurchaseHandoffRetry: { attempts: 3, nextAttemptAt: at(24 * HOUR) },
    });
    const client = createClient({ purchaseSubscription: jest.fn(async () => "cancelled" as const) });

    await purchaseCloudSubscription("yearly", deps, { client });
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(current()).not.toHaveProperty("cloudPurchaseHandoffRetry");
  });

  it.each([
    ["clear the mark", undefined, 0],
    ["set a pause", "generic", 1],
  ])("does not %s from a pass a new sheet overlapped", async (_label, errorCode, owed) => {
    liveBilling(REF);
    mockCall.mockResolvedValue({ ok: false, errorCode } as never);
    const { deps, current } = createDeps();
    const sheetClient = createClient({ purchaseSubscription: jest.fn(async () => "cancelled" as const) });
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn(async (handOff: StoreHandoffCallback) => {
        await purchaseCloudSubscription("yearly", deps, { client: sheetClient });
        const refused = owed > 0 && (await handOff("token-a")) === "refused" ? 1 : 0;
        return { owed, handedOver: 0, refused, retryLater: 0 };
      }),
    });

    await handOffCloudPurchases(deps, { client, now: T0 });
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(current()).not.toHaveProperty("cloudPurchaseHandoffRetry");
  });

  function gatedClient() {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    let running = 0;
    const overlaps: number[] = [];
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn(async (handOff: StoreHandoffCallback) => {
        running += 1;
        overlaps.push(running);
        await gate;
        const result = await handOff(TOKEN);
        running -= 1;
        return {
          owed: 1,
          handedOver: result === "handed_over" ? 1 : 0,
          refused: result === "refused" ? 1 : 0,
          retryLater: result === "retry_later" ? 1 : 0,
        };
      }),
    });
    return { client, open, overlaps };
  }

  it("advances the pause once when a launch check, a plan check and sign-in hand over at once", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "generic" } as never);
    const { deps, current } = createDeps(OWED);
    const { client, open } = gatedClient();

    const passes = [
      handOffOwedCloudPurchasesAtLaunch(deps, { client, now: T0 }),
      handOffCloudPurchases(deps, { client, now: T0 }),
      handOffCloudPurchases(deps, { client, now: T0 }),
    ];
    open();
    await Promise.all(passes);

    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledTimes(1);
    expect(current().cloudPurchaseHandoffRetry).toEqual({ attempts: 1, nextAttemptAt: at(HOUR) });
    await expect(passes[1]).resolves.toBe("refused");
    await expect(passes[2]).resolves.toBe("refused");
  });

  it("runs a fresh pass when a sheet opened since the running one started", async () => {
    liveBilling(REF);
    mockCall.mockResolvedValue({ ok: false, errorCode: "generic" } as never);
    const { deps, current } = createDeps(OWED);
    const { client, open } = gatedClient();
    const sheetClient = createClient({ purchaseSubscription: jest.fn(async () => "completed" as const) });

    const running = handOffCloudPurchases(deps, { client, now: T0 });
    await purchaseCloudSubscription("yearly", deps, { client: sheetClient });
    const afterSheet = handOffCloudPurchases(deps, { client, now: T0 });
    open();
    await Promise.all([running, afterSheet]);

    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledTimes(2);
    // The overlapped pass sets no pause; only the one after the sheet does.
    expect(current().cloudPurchaseHandoffRetry).toEqual({ attempts: 1, nextAttemptAt: at(HOUR) });
  });

  it("lets only a sign-in's own pass set the pause, not one the session change overtook", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "generic" } as never);
    const { deps, current } = createDeps(OWED);
    const { client, open } = gatedClient();

    const running = handOffCloudPurchases(deps, { client, now: T0 });
    endManagedSessionRefresh();
    const afterSignIn = handOffCloudPurchases(deps, { client, now: T0 });
    open();
    await Promise.all([running, afterSignIn]);

    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledTimes(2);
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(current().cloudPurchaseHandoffRetry).toEqual({ attempts: 1, nextAttemptAt: at(HOUR) });
  });

  it("neither clears the mark nor sets a pause from a pass whose session ended", async () => {
    mockCall.mockResolvedValue({ ok: true, billing: {} } as never);
    const { deps, current } = createDeps(OWED);
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn(async (handOff: StoreHandoffCallback) => {
        endManagedSessionRefresh();
        await handOff(TOKEN);
        return { owed: 1, handedOver: 1, refused: 0, retryLater: 0 };
      }),
    });

    await handOffCloudPurchases(deps, { client, now: T0 });
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(current()).not.toHaveProperty("cloudPurchaseHandoffRetry");
  });

  it("sends no token once the session the reference was read under ended", async () => {
    const { deps, current } = createDeps(OWED);
    let answer: unknown;
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn(async (handOff: StoreHandoffCallback) => {
        endManagedSessionRefresh();
        answer = await handOff(TOKEN);
        return { owed: 1, handedOver: 0, refused: 0, retryLater: 1 };
      }),
    });

    await handOffCloudPurchases(deps, { client, now: T0 });
    expect(answer).toBe("retry_later");
    expect(mockCall).not.toHaveBeenCalled();
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
  });

  it.each([
    ["the session ended", endManagedSessionRefresh],
    ["local data was wiped", advanceSyncWipeEpoch],
  ])("sets no mark from a pass that found nothing owed after %s", async (_label, fence) => {
    const { deps, current } = createDeps();
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn(async () => {
        fence();
        return { owed: 0, handedOver: 0, refused: 0, retryLater: 0 };
      }),
    });

    await expect(handOffCloudPurchases(deps, { client, now: T0 })).resolves.toBe("none_owed");
    expect(deps.storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
    expect(current()).not.toHaveProperty("cloudPurchaseHandoffOwed");
  });

  it("keeps a purchase still owed from a pass whose session ended, without a pause", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "generic" } as never);
    const { deps, current } = createDeps();
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn(async (handOff: StoreHandoffCallback) => {
        endManagedSessionRefresh();
        await handOff(TOKEN);
        return { owed: 1, handedOver: 0, refused: 1, retryLater: 0 };
      }),
    });

    await handOffCloudPurchases(deps, { client, now: T0 });
    expect(current().cloudPurchaseHandoffOwed).toBe(true);
    expect(current()).not.toHaveProperty("cloudPurchaseHandoffRetry");
  });

  it("writes nothing over a wipe that ran during the pass", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "generic" } as never);
    const { deps } = createDeps();
    const client = createClient({
      handOffSubscriptionPurchases: jest.fn(async (handOff: StoreHandoffCallback) => {
        await handOff(TOKEN);
        advanceSyncWipeEpoch();
        return { owed: 1, handedOver: 0, refused: 1, retryLater: 0 };
      }),
    });

    await handOffCloudPurchases(deps, { client, now: T0 });
    expect(deps.storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("hands a completed sheet's purchase over while an earlier pass still hangs", async () => {
    liveBilling(REF);
    mockCall.mockResolvedValue({ ok: true, billing: {} } as never);
    const { deps } = createDeps(OWED);
    const hung = createClient({
      handOffSubscriptionPurchases: jest.fn(() => new Promise<never>(() => undefined)),
    });
    const sheetClient = createClient({ purchaseSubscription: jest.fn(async () => "completed" as const) });

    void handOffCloudPurchases(deps, { client: hung, now: T0 });
    await purchaseCloudSubscription("yearly", deps, { client: sheetClient });
    await expect(
      handOffCloudPurchases(deps, { client: sheetClient, now: T0 }),
    ).resolves.toBe("handed_over");
  });

  it("starts a new pass once the earlier one has ended", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "generic" } as never);
    const { deps } = createDeps(OWED);
    const client = createClient();

    await handOffCloudPurchases(deps, { client, now: T0 });
    await handOffCloudPurchases(deps, { client, now: T0 });
    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledTimes(2);
  });

  it("reads a pause longer than a day as a wound-back clock and hands over at launch", async () => {
    mockCall.mockResolvedValue({ ok: false, errorCode: "network_failed" } as never);
    const { deps } = createDeps({
      ...OWED,
      cloudPurchaseHandoffRetry: { attempts: 3, nextAttemptAt: at(24 * HOUR + 1) },
    });
    const client = createClient();

    await handOffOwedCloudPurchasesAtLaunch(deps, { client, now: T0 });
    expect(client.handOffSubscriptionPurchases).toHaveBeenCalledTimes(1);
  });
});
