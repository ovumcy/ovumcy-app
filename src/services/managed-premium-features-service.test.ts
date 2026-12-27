import {
  createEntitlementTokenStore,
  type EntitlementTokenStore,
} from "../security/entitlement-token-store";
import {
  createDefaultSyncPreferencesRecord,
  type SyncSecretsRecord,
} from "../sync/sync-contract";
import {
  endManagedSessionRefresh,
  resetManagedSessionRefreshStateForTests,
} from "../sync/managed-session-refresh-service";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import {
  normalizeManagedBillingCacheRecord,
  resetManagedBillingCacheAtSessionBoundary,
} from "../storage/local/storage-contract";
import { dismissBillingOffer } from "./offers-service";
import goldenEntitlementVector from "../security/__fixtures__/entitlement-hybrid-golden.json";
import * as entitlementTokenService from "./entitlement-token-service";
import {
  isManagedBillingCacheFresh,
  loadManagedBillingSnapshot,
  loadManagedBillingSnapshotWithSource,
  loadManagedPremiumFeatures,
  loadManagedPremiumFeaturesForCurrentSession,
  persistManagedBillingSnapshotCache,
  type EntitlementTokenGate,
} from "./managed-premium-features-service";

// The golden hybrid token from entitlement-token.test.ts. It carries
// entitlements ["doctor_pdf","advanced_insights"], sub "acct-test-0001", exp
// 1750086400, signed by the golden key. The service resolves the embedded
// public-key map, whose PLACEHOLDER is the golden key, so this end-to-end test
// verifies the real path without a private key.
const GOLDEN_TOKEN = goldenEntitlementVector.token;
const GOLDEN_SUB = "acct-test-0001";
const GOLDEN_NOW = 1_750_000_000; // < exp 1750086400
const GOLDEN_PAST_EXP = 1_750_086_401; // >= exp

const MANAGED_SECRETS: SyncSecretsRecord = {
  device: {
    deviceID: "device-1",
    deviceLabel: "Pixel 7",
    createdAt: "2026-03-19T08:15:00.000Z",
  },
  masterKeyHex: "aa",
  deviceSecretHex: "bb",
  wrappedKey: {
    algorithm: "xchacha20poly1305",
    kdf: "bip39_seed_hkdf_sha256",
    mnemonicWordCount: 12,
    wrapNonceHex: "cc",
    wrappedMasterKeyHex: "dd",
    phraseFingerprintHex: "ee",
  },
  authSessionToken: null,
  managedAuthSessionToken: "managed-session-1",
  managedAuthSessionExpiresAt: null,
  managedRefreshToken: null,
  managedRefreshTokenExpiresAt: null,
  managedSessionTag: "session-tag-1",
};

const originalFetch = global.fetch;

function createMemoryEntitlementTokenStore(): EntitlementTokenStore {
  const entries = new Map<string, string>();
  return createEntitlementTokenStore({
    async deleteItem(key: string): Promise<void> {
      entries.delete(key);
    },
    async getItem(key: string): Promise<string | null> {
      return entries.get(key) ?? null;
    },
    async setItem(key: string, value: string): Promise<void> {
      entries.set(key, value);
    },
  });
}

const FULL_FALSE_FEATURES = {
  advancedFertility: false,
  advancedInsights: false,
  doctorPDF: false,
  extendedReports: false,
  partnerAccess: false,
  reminders: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Routes the two endpoints the gate touches: /account/billing and
// /account/entitlements/token. `tokenResponse` of null means the
// entitlement-token endpoint is never expected to be called.
function mockManagedFetch(options: {
  billingFeatures: typeof FULL_FALSE_FEATURES;
  tokenResponse: Response | null;
}): jest.Mock {
  const fn = jest.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/account/billing")) {
      return jsonResponse({
        has_active_plan: true,
        premium_features: {
          advanced_fertility: options.billingFeatures.advancedFertility,
          advanced_insights: options.billingFeatures.advancedInsights,
          doctor_pdf: options.billingFeatures.doctorPDF,
          extended_reports: options.billingFeatures.extendedReports,
          partner_access: options.billingFeatures.partnerAccess,
          reminders: options.billingFeatures.reminders,
        },
      });
    }
    if (url.endsWith("/account/entitlements/token")) {
      if (options.tokenResponse) {
        return options.tokenResponse;
      }
      throw new Error("unexpected entitlements/token call");
    }
    throw new Error(`unexpected fetch to ${url}`);
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

describe("normalizeManagedBillingCacheRecord — handoff-owed mark", () => {
  it("keeps the mark only as a literal true, and nothing beside it", () => {
    expect(
      normalizeManagedBillingCacheRecord({
        snapshot: null,
        dismissedOfferIDs: [],
        cloudPurchaseHandoffOwed: true,
      }),
    ).toEqual({ snapshot: null, dismissedOfferIDs: [], cloudPurchaseHandoffOwed: true });
    for (const value of ["true", 1, false, null, { token: "x" }]) {
      expect(
        normalizeManagedBillingCacheRecord({
          snapshot: null,
          dismissedOfferIDs: [],
          cloudPurchaseHandoffOwed: value,
        } as never),
      ).not.toHaveProperty("cloudPurchaseHandoffOwed");
    }
  });

  it("keeps the module purchase mark as a literal true, and across a session boundary", () => {
    const marked = normalizeManagedBillingCacheRecord({
      snapshot: null,
      dismissedOfferIDs: ["offer-1"],
      modulePurchaseBegun: true,
    });
    expect(marked.modulePurchaseBegun).toBe(true);
    expect(resetManagedBillingCacheAtSessionBoundary(marked)).toEqual({
      snapshot: null,
      dismissedOfferIDs: [],
      modulePurchaseBegun: true,
    });
    for (const value of ["true", 1, false, null]) {
      expect(
        normalizeManagedBillingCacheRecord({
          snapshot: null,
          dismissedOfferIDs: [],
          modulePurchaseBegun: value,
        } as never),
      ).not.toHaveProperty("modulePurchaseBegun");
    }
  });

  const retry = { attempts: 2, nextAttemptAt: "2026-12-10T18:00:00.000Z" };

  it("keeps the retry pause only beside the mark, as attempts and an instant", () => {
    expect(
      normalizeManagedBillingCacheRecord({
        snapshot: null,
        dismissedOfferIDs: [],
        cloudPurchaseHandoffOwed: true,
        cloudPurchaseHandoffRetry: { ...retry, token: "x" },
      } as never),
    ).toEqual({
      snapshot: null,
      dismissedOfferIDs: [],
      cloudPurchaseHandoffOwed: true,
      cloudPurchaseHandoffRetry: retry,
    });
    expect(
      normalizeManagedBillingCacheRecord({
        snapshot: null,
        dismissedOfferIDs: [],
        cloudPurchaseHandoffRetry: retry,
      }),
    ).not.toHaveProperty("cloudPurchaseHandoffRetry");
  });

  it("rewrites the retry instant in canonical form", () => {
    expect(
      normalizeManagedBillingCacheRecord({
        snapshot: null,
        dismissedOfferIDs: [],
        cloudPurchaseHandoffOwed: true,
        cloudPurchaseHandoffRetry: { attempts: 2, nextAttemptAt: "2026-12-10T19:00:00+01:00" },
      }).cloudPurchaseHandoffRetry,
    ).toEqual(retry);
  });

  it.each([
    ["no object", null],
    ["a non-number count", { ...retry, attempts: "2" }],
    ["a fractional count", { ...retry, attempts: 1.5 }],
    ["a zero count", { ...retry, attempts: 0 }],
    ["a missing instant", { attempts: 2 }],
    ["an unreadable instant", { ...retry, nextAttemptAt: "soon" }],
  ])("drops a retry pause with %s", (_label, value) => {
    expect(
      normalizeManagedBillingCacheRecord({
        snapshot: null,
        dismissedOfferIDs: [],
        cloudPurchaseHandoffOwed: true,
        cloudPurchaseHandoffRetry: value,
      } as never),
    ).toEqual({ snapshot: null, dismissedOfferIDs: [], cloudPurchaseHandoffOwed: true });
  });
});

describe("loadManagedBillingSnapshot — dead refresh chain", () => {
  it("serves nothing, not even the offline-grace cache, once the session is gone", async () => {
    // An access session past its expiry with a refresh token beside it: the
    // load path renews before fetching billing. Here the renewal is refused,
    // which means the managed session no longer exists.
    const secretStore = createSyncSecretStoreMock({
      ...MANAGED_SECRETS,
      managedAuthSessionExpiresAt: "2000-01-01T00:00:00.000Z",
      managedRefreshToken: "refresh-1",
      managedRefreshTokenExpiresAt: "2099-01-01T00:00:00.000Z",
    });
    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) {
        return new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch after a dead refresh chain: ${url}`);
    });
    global.fetch = fetchMock as unknown as typeof global.fetch;

    const snapshot = await loadManagedBillingSnapshot(
      createLocalAppStorageMock(),
      secretStore,
      "managed",
    );

    // Serving cached premium under a session that no longer exists is exactly
    // the unbounded cached-entitlement the billing invariant forbids.
    expect(snapshot).toBeNull();
    const calledUrls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(calledUrls.some((url) => url.endsWith("/account/billing"))).toBe(false);

    const stored = await secretStore.readSyncSecrets();
    expect(stored?.managedAuthSessionToken).toBeNull();
    expect(stored?.managedRefreshToken).toBeNull();
  });
});

describe("loadManagedPremiumFeatures — fallback path (no token gate) is unchanged", () => {
  it("returns the snapshot premiumFeatures verbatim when no gate is supplied", async () => {
    mockManagedFetch({
      billingFeatures: { ...FULL_FALSE_FEATURES, reminders: true },
      tokenResponse: null, // gate absent -> the token endpoint is never hit
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);

    const features = await loadManagedPremiumFeatures(createLocalAppStorageMock(), secretStore, "managed");

    expect(features).toEqual({ ...FULL_FALSE_FEATURES, reminders: true });
  });

  it("does not call the entitlements/token endpoint at all when no gate is supplied", async () => {
    const fetchMock = mockManagedFetch({
      billingFeatures: FULL_FALSE_FEATURES,
      tokenResponse: null,
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);

    await loadManagedBillingSnapshot(createLocalAppStorageMock(), secretStore, "managed");

    const calledUrls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(calledUrls.some((url) => url.endsWith("/account/billing"))).toBe(
      true,
    );
    expect(
      calledUrls.some((url) => url.endsWith("/account/entitlements/token")),
    ).toBe(false);
  });
});

describe("loadManagedPremiumFeaturesForCurrentSession — gate built from the live session", () => {
  it("constructs the signed-token gate for the active managed session when none is injected", async () => {
    // No tokenGate argument, so the current managed session must drive gate
    // construction (buildEntitlementTokenGate). The session view is refused and
    // the renewal cannot complete (credentials kept), so the builder returns no
    // gate and premium features fall back to the billing snapshot
    // (fail-to-snapshot, never crash).
    resetManagedSessionRefreshStateForTests();
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/session")) {
        return jsonResponse({ error: "unauthorized" }, 401);
      }
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse({}, 503);
      }
      if (url.endsWith("/account/billing")) {
        return jsonResponse({
          has_active_plan: true,
          premium_features: {
            advanced_fertility: false,
            advanced_insights: false,
            doctor_pdf: true,
            extended_reports: false,
            partner_access: false,
            reminders: false,
          },
        });
      }
      throw new Error(`unexpected fetch to ${url}`);
    }) as unknown as typeof fetch;

    const storage = createLocalAppStorageMock();
    (storage.readSyncPreferencesRecord as jest.Mock).mockResolvedValue({
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed",
    });
    const secretStore = createSyncSecretStoreMock({
      ...MANAGED_SECRETS,
      managedRefreshToken: "refresh-1",
      managedRefreshTokenExpiresAt: "2099-06-18T08:00:00.000Z",
    });

    const features = await loadManagedPremiumFeaturesForCurrentSession(
      storage,
      secretStore,
    );

    expect(features).toEqual({ ...FULL_FALSE_FEATURES, doctorPDF: true });
  });
});

describe("loadManagedBillingSnapshot — verified-token overlay", () => {
  function gate(store: EntitlementTokenStore): EntitlementTokenGate {
    // publicKeysByKid is resolved from the embedded placeholder (== golden
    // key), so the gate itself need only carry the store/now/sub.
    return { store, now: GOLDEN_NOW, expectedSub: GOLDEN_SUB };
  }

  it("overlays a verified token: the two local features become true, server-gated stay from the snapshot", async () => {
    mockManagedFetch({
      billingFeatures: { ...FULL_FALSE_FEATURES, reminders: true },
      tokenResponse: jsonResponse({
        token: GOLDEN_TOKEN,
        expires_at: "2025-06-16T17:46:40Z",
      }),
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const store = createMemoryEntitlementTokenStore();

    const snapshot = await loadManagedBillingSnapshot(
      createLocalAppStorageMock(),
      secretStore,
      "managed",
      gate(store),
    );

    expect(snapshot?.premiumFeatures).toEqual({
      ...FULL_FALSE_FEATURES,
      doctorPDF: true,
      advancedInsights: true,
      reminders: true, // server-gated: untouched
    });
    expect(snapshot?.hasActivePlan).toBe(true);
    // Token cached for offline use.
    expect(await store.readEntitlementToken()).toEqual({ token: GOLDEN_TOKEN });
  });

  it("falls back to snapshot booleans when the endpoint is 503 and nothing is cached (no regression)", async () => {
    mockManagedFetch({
      billingFeatures: {
        ...FULL_FALSE_FEATURES,
        doctorPDF: true,
        advancedInsights: true,
      },
      tokenResponse: jsonResponse({ error: "entitlements_unavailable" }, 503),
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const store = createMemoryEntitlementTokenStore();

    const snapshot = await loadManagedBillingSnapshot(
      createLocalAppStorageMock(),
      secretStore,
      "managed",
      gate(store),
    );

    // Identical to the snapshot — no token, no overlay.
    expect(snapshot?.premiumFeatures).toEqual({
      ...FULL_FALSE_FEATURES,
      doctorPDF: true,
      advancedInsights: true,
    });
  });

  it.each([
    ["no answer", jsonResponse({ error: "network_failed" }, 599)],
    ["temporary unavailability", jsonResponse({ error: "entitlements_unavailable" }, 503)],
  ])(
    "never lets a cached token reopen features over a live billing denial when the mint gets %s",
    async (_label, tokenResponse) => {
      mockManagedFetch({ billingFeatures: FULL_FALSE_FEATURES, tokenResponse });
      const store = createMemoryEntitlementTokenStore();
      await store.writeEntitlementToken({ token: GOLDEN_TOKEN });

      const snapshot = await loadManagedBillingSnapshot(
        createLocalAppStorageMock(),
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        gate(store),
      );

      expect(snapshot?.premiumFeatures.doctorPDF).toBe(false);
      expect(snapshot?.premiumFeatures.advancedInsights).toBe(false);
      // Kept for the offline grace of a plan that is still paid.
      expect(await store.readEntitlementToken()).toEqual({ token: GOLDEN_TOKEN });
    },
  );

  it("keeps a live grant when the mint fails in transport and the cached token agrees", async () => {
    mockManagedFetch({
      billingFeatures: { ...FULL_FALSE_FEATURES, doctorPDF: true, advancedInsights: true },
      tokenResponse: jsonResponse({ error: "network_failed" }, 599),
    });
    const store = createMemoryEntitlementTokenStore();
    await store.writeEntitlementToken({ token: GOLDEN_TOKEN });

    const snapshot = await loadManagedBillingSnapshot(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(MANAGED_SECRETS),
      "managed",
      gate(store),
    );

    expect(snapshot?.premiumFeatures.doctorPDF).toBe(true);
    expect(snapshot?.premiumFeatures.advancedInsights).toBe(true);
  });

  it.each([
    ["a plan-lapse refusal", jsonResponse({ error: "sync_not_allowed" }, 403), true],
    ["an absent endpoint", jsonResponse({ error: "not_found" }, 404), true],
    // A server fault is a live answer, not an offline failure.
    ["a 500 internal_error server fault", jsonResponse({ error: "internal_error" }, 500), true],
    // A 401 may only mean the bearer rotated mid-request: no cached token is
    // served, but it is not deleted either.
    ["an unauthorized session", jsonResponse({ error: "unauthorized" }, 401), false],
  ])(
    "serves no cached token when the mint is refused with %s",
    async (_label, tokenResponse, discarded) => {
      mockManagedFetch({ billingFeatures: FULL_FALSE_FEATURES, tokenResponse });
      const store = createMemoryEntitlementTokenStore();
      await store.writeEntitlementToken({ token: GOLDEN_TOKEN });

      const snapshot = await loadManagedBillingSnapshot(
        createLocalAppStorageMock(),
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        gate(store),
      );

      // The valid cached token would unlock both; a refusal leaves the
      // snapshot booleans (all false) standing.
      expect(snapshot?.premiumFeatures.doctorPDF).toBe(false);
      expect(snapshot?.premiumFeatures.advancedInsights).toBe(false);
      expect(await store.readEntitlementToken()).toEqual(
        discarded ? null : { token: GOLDEN_TOKEN },
      );
    },
  );

  it("re-locks both local features on a verified token whose entitlement list is empty", async () => {
    mockManagedFetch({
      billingFeatures: { ...FULL_FALSE_FEATURES, doctorPDF: true, advancedInsights: true },
      tokenResponse: null,
    });
    jest
      .spyOn(entitlementTokenService, "resolveVerifiedEntitlements")
      .mockResolvedValue({ status: "verified", entitlements: new Set(), fresh: true });

    const snapshot = await loadManagedBillingSnapshot(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(MANAGED_SECRETS),
      "managed",
      gate(createMemoryEntitlementTokenStore()),
    );

    expect(snapshot?.premiumFeatures).toEqual(FULL_FALSE_FEATURES);
  });

  it("re-locks when the cached token is expired and falls back to the snapshot booleans", async () => {
    mockManagedFetch({
      billingFeatures: FULL_FALSE_FEATURES,
      tokenResponse: jsonResponse({ error: "network_failed" }, 599),
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const store = createMemoryEntitlementTokenStore();
    await store.writeEntitlementToken({ token: GOLDEN_TOKEN });

    const snapshot = await loadManagedBillingSnapshot(createLocalAppStorageMock(), secretStore, "managed", {
      store,
      now: GOLDEN_PAST_EXP, // token exp has passed
      expectedSub: GOLDEN_SUB,
    });

    expect(snapshot?.premiumFeatures).toEqual(FULL_FALSE_FEATURES);
  });

  it("rejects a token minted for another account (sub mismatch) and falls back", async () => {
    mockManagedFetch({
      billingFeatures: FULL_FALSE_FEATURES,
      tokenResponse: jsonResponse({
        token: GOLDEN_TOKEN,
        expires_at: "2025-06-16T17:46:40Z",
      }),
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const store = createMemoryEntitlementTokenStore();

    const snapshot = await loadManagedBillingSnapshot(createLocalAppStorageMock(), secretStore, "managed", {
      store,
      now: GOLDEN_NOW,
      expectedSub: "acct-someone-else",
    });

    expect(snapshot?.premiumFeatures).toEqual(FULL_FALSE_FEATURES);
  });

  // Owner decision (GOV-407 H3): a grant carried only by the token, such as a
  // gift, gets no offline grace of its own.
  it("keeps a token-only (gifted) grant closed when the mint fails in transport", async () => {
    mockManagedFetch({
      billingFeatures: FULL_FALSE_FEATURES,
      tokenResponse: jsonResponse({ error: "network_failed" }, 599),
    });
    const store = createMemoryEntitlementTokenStore();
    await store.writeEntitlementToken({ token: GOLDEN_TOKEN });

    const snapshot = await loadManagedBillingSnapshot(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(MANAGED_SECRETS),
      "managed",
      gate(store),
    );

    expect(snapshot?.premiumFeatures).toEqual(FULL_FALSE_FEATURES);
  });

  it("mints and writes no token when the session ended while the load read its secrets", async () => {
    const fetchMock = mockManagedFetch({
      billingFeatures: { ...FULL_FALSE_FEATURES, doctorPDF: true, advancedInsights: true },
      tokenResponse: jsonResponse({ token: GOLDEN_TOKEN, expires_at: "2025-06-16T17:46:40Z" }),
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const readSecrets = secretStore.readSyncSecrets.bind(secretStore);
    let firstRead = true;
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
      const secrets = await readSecrets();
      if (firstRead) {
        firstRead = false;
        // A reset or wipe lands after the load's read, before its own clear.
        endManagedSessionRefresh();
      }
      return secrets;
    });
    const store = createMemoryEntitlementTokenStore();

    await loadManagedBillingSnapshot(
      createLocalAppStorageMock(),
      secretStore,
      "managed",
      gate(store),
    );

    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith("/account/entitlements/token")),
    ).toBe(false);
    expect(await store.readEntitlementToken()).toBeNull();
  });
});

describe("loadManagedBillingSnapshot — bounded offline grace cache", () => {
  const CACHE_NOW = new Date("2026-07-01T12:00:00.000Z");
  const FRESH_FETCHED_AT = "2026-06-30T12:00:00.000Z"; // 24h old, inside 72h
  const STALE_FETCHED_AT = "2026-06-28T11:00:00.000Z"; // 73h old, outside 72h

  function cachedRecord(fetchedAt: string) {
    return {
      snapshot: {
        hasActivePlan: true,
        premiumFeatures: {
          ...FULL_FALSE_FEATURES,
          doctorPDF: true,
          reminders: true,
        },
        fetchedAt,
        sessionTag: "session-tag-1",
      },
      dismissedOfferIDs: ["offer-1"],
    };
  }

  function mockFailedBillingFetch(): void {
    // performFetch turns thrown network errors into a synthetic 599 response.
    global.fetch = jest.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
  }

  it("refreshes the persisted last-known-good snapshot on a successful fetch", async () => {
    mockManagedFetch({
      billingFeatures: { ...FULL_FALSE_FEATURES, doctorPDF: true },
      tokenResponse: null,
    });
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);

    const snapshot = await loadManagedBillingSnapshot(
      storage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(snapshot?.hasActivePlan).toBe(true);
    expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledWith({
      snapshot: {
        hasActivePlan: true,
        premiumFeatures: { ...FULL_FALSE_FEATURES, doctorPDF: true },
        fetchedAt: CACHE_NOW.toISOString(),
        sessionTag: "session-tag-1",
      },
      dismissedOfferIDs: [],
    });
  });

  it("never writes the store account reference to the offline-grace cache", async () => {
    const storeAccountRef = "0f8fad5b-d9cb-469f-a165-70867728950e";
    global.fetch = jest.fn(async () =>
      jsonResponse({ has_active_plan: false, store_account_ref: storeAccountRef }),
    ) as unknown as typeof fetch;
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);

    const live = await loadManagedBillingSnapshotWithSource(
      storage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(live?.source).toBe("live");
    expect(live?.billing.storeAccountRef).toBe(storeAccountRef);
    expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledTimes(1);
    expect(
      JSON.stringify(jest.mocked(storage.writeManagedBillingCacheRecord).mock.calls),
    ).not.toContain(storeAccountRef);

    // A cached read carries no reference, so no purchase sheet opens on it.
    mockFailedBillingFetch();
    const cachedStorage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest
        .fn()
        .mockResolvedValue(cachedRecord(FRESH_FETCHED_AT)),
    });
    const cached = await loadManagedBillingSnapshotWithSource(
      cachedStorage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );
    expect(cached?.source).toBe("cache");
    expect(cached?.billing.storeAccountRef).toBeNull();
  });

  it.each([
    [
      "a cached grant stands only where the cached token agrees",
      { ...FULL_FALSE_FEATURES, doctorPDF: true, reminders: true },
      { doctorPDF: true, advancedInsights: false },
    ],
    [
      "a cached denial is never reopened by a pre-lapse token",
      FULL_FALSE_FEATURES,
      { doctorPDF: false, advancedInsights: false },
    ],
  ])("offline with a cached token: %s", async (_label, cachedFeatures, expected) => {
    mockFailedBillingFetch();
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest.fn().mockResolvedValue({
        ...cachedRecord(FRESH_FETCHED_AT),
        snapshot: { ...cachedRecord(FRESH_FETCHED_AT).snapshot, premiumFeatures: cachedFeatures },
      }),
    });
    const store = createMemoryEntitlementTokenStore();
    await store.writeEntitlementToken({ token: GOLDEN_TOKEN });

    const snapshot = await loadManagedBillingSnapshot(
      storage,
      createSyncSecretStoreMock(MANAGED_SECRETS),
      "managed",
      { store, now: GOLDEN_NOW, expectedSub: GOLDEN_SUB },
      CACHE_NOW,
    );

    expect(snapshot?.premiumFeatures.doctorPDF).toBe(expected.doctorPDF);
    expect(snapshot?.premiumFeatures.advancedInsights).toBe(expected.advancedInsights);
  });

  it("serves the cached snapshot within the 72h TTL when the billing fetch fails", async () => {
    mockFailedBillingFetch();
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest
        .fn()
        .mockResolvedValue(cachedRecord(FRESH_FETCHED_AT)),
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);

    const snapshot = await loadManagedBillingSnapshot(
      storage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(snapshot).toEqual({
      hasActivePlan: true,
      premiumFeatures: {
        ...FULL_FALSE_FEATURES,
        doctorPDF: true,
        reminders: true,
      },
      // Server-driven display state fails closed on cached truth.
      activeSubscription: null,
      offers: [],
      storeAccountRef: null,
    });
  });

  it("fails closed exactly as before once the cache is older than 72h", async () => {
    mockFailedBillingFetch();
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest
        .fn()
        .mockResolvedValue(cachedRecord(STALE_FETCHED_AT)),
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);

    await expect(
      loadManagedBillingSnapshot(
        storage,
        secretStore,
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toBeNull();
  });

  it("fails closed when the fetch fails and no snapshot was ever cached", async () => {
    mockFailedBillingFetch();
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);

    await expect(
      loadManagedBillingSnapshot(
        storage,
        secretStore,
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toBeNull();
  });

  it("never serves the cache without a managed session token", async () => {
    mockFailedBillingFetch();
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest
        .fn()
        .mockResolvedValue(cachedRecord(FRESH_FETCHED_AT)),
    });
    const secretStore = createSyncSecretStoreMock({
      ...MANAGED_SECRETS,
      managedAuthSessionToken: null,
    });

    await expect(
      loadManagedBillingSnapshot(
        storage,
        secretStore,
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toBeNull();
    expect(storage.readManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("keeps six premium gates unlocked through loadManagedPremiumFeatures on a network blip", async () => {
    mockFailedBillingFetch();
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest.fn().mockResolvedValue({
        snapshot: {
          hasActivePlan: true,
          premiumFeatures: {
            advancedFertility: true,
            advancedInsights: true,
            doctorPDF: true,
            extendedReports: true,
            partnerAccess: true,
            reminders: true,
          },
          fetchedAt: FRESH_FETCHED_AT,
          sessionTag: "session-tag-1",
        },
        dismissedOfferIDs: [],
      }),
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);

    await expect(
      loadManagedPremiumFeatures(
        storage,
        secretStore,
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toEqual({
      advancedFertility: true,
      advancedInsights: true,
      doctorPDF: true,
      extendedReports: true,
      partnerAccess: true,
      reminders: true,
    });
  });

  function freshCacheStorage() {
    return createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest
        .fn()
        .mockResolvedValue(cachedRecord(FRESH_FETCHED_AT)),
    });
  }

  it("serves the fresh cache when the server reports temporary unavailability", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ error: "entitlements_unavailable" }, 503),
    ) as unknown as typeof fetch;

    const snapshot = await loadManagedBillingSnapshot(
      freshCacheStorage(),
      createSyncSecretStoreMock(MANAGED_SECRETS),
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(snapshot?.premiumFeatures.doctorPDF).toBe(true);
  });

  it.each([
    ["a 404", jsonResponse({ error: "not_found" }, 404)],
    ["a 429", jsonResponse({ error: "rate_limited" }, 429)],
    ["an unparseable 400 body", new Response("<html>", { status: 400 })],
    [
      "a 403 claiming temporary unavailability",
      jsonResponse({ error: "entitlements_unavailable" }, 403),
    ],
    ["a 500 internal_error server fault", jsonResponse({ error: "internal_error" }, 500)],
    ["a 500 with an unknown error code", jsonResponse({ error: "boom" }, 500)],
  ])(
    "yields no cached premium but keeps the cached snapshot when the billing fetch is answered with %s",
    async (_label, response) => {
      global.fetch = jest.fn(async () => response.clone()) as unknown as typeof fetch;
      const storage = freshCacheStorage();

      await expect(
        loadManagedBillingSnapshot(
          storage,
          createSyncSecretStoreMock(MANAGED_SECRETS),
          "managed",
          undefined,
          CACHE_NOW,
        ),
      ).resolves.toBeNull();
      expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["an explicit 401", jsonResponse({ error: "unauthorized" }, 401)],
    ["a 403 plan refusal", jsonResponse({ error: "sync_not_allowed" }, 403)],
  ])(
    "yields no cached premium and discards the cached snapshot when the billing fetch is answered with %s",
    async (_label, response) => {
      global.fetch = jest.fn(async () => response.clone()) as unknown as typeof fetch;
      const storage = freshCacheStorage();

      await expect(
        loadManagedBillingSnapshot(
          storage,
          createSyncSecretStoreMock(MANAGED_SECRETS),
          "managed",
          undefined,
          CACHE_NOW,
        ),
      ).resolves.toBeNull();
      expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledTimes(1);
      expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledWith({
        snapshot: null,
        dismissedOfferIDs: ["offer-1"],
      });
    },
  );

  it.each([
    ["an unparseable 502 gateway page", new Response("<html>", { status: 502 })],
    ["a 503 with no body", new Response(null, { status: 503 })],
    ["a 504 gateway timeout page", new Response("<html>", { status: 504 })],
  ])(
    "serves the fresh cache when the billing server could not answer: %s",
    async (_label, response) => {
      global.fetch = jest.fn(async () => response.clone()) as unknown as typeof fetch;

      const snapshot = await loadManagedBillingSnapshot(
        freshCacheStorage(),
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
      );

      expect(snapshot?.premiumFeatures.doctorPDF).toBe(true);
    },
  );

  it("unlocks nothing through loadManagedPremiumFeatures when the server answered 401 over a fresh cache", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ error: "unauthorized" }, 401),
    ) as unknown as typeof fetch;

    await expect(
      loadManagedPremiumFeatures(
        freshCacheStorage(),
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toEqual(FULL_FALSE_FEATURES);
  });

  it("never reads the cache for a liveOnly (server-checked) load, even on a network failure", async () => {
    mockFailedBillingFetch();
    const storage = freshCacheStorage();

    await expect(
      loadManagedBillingSnapshot(
        storage,
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
        { liveOnly: true },
      ),
    ).resolves.toBeNull();
    expect(storage.readManagedBillingCacheRecord).not.toHaveBeenCalled();

    await expect(
      loadManagedPremiumFeatures(
        freshCacheStorage(),
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
        { liveOnly: true },
      ),
    ).resolves.toEqual(FULL_FALSE_FEATURES);
  });

  it("records the serve instant as the clock high-water mark when it serves the cache", async () => {
    mockFailedBillingFetch();
    const storage = freshCacheStorage();

    await loadManagedBillingSnapshot(
      storage,
      createSyncSecretStoreMock(MANAGED_SECRETS),
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledWith({
      ...cachedRecord(FRESH_FETCHED_AT),
      snapshot: {
        ...cachedRecord(FRESH_FETCHED_AT).snapshot,
        lastServedAt: CACHE_NOW.toISOString(),
      },
    });
  });

  it("refuses the cache, without deleting it, when the device clock is behind the last instant it was served", async () => {
    mockFailedBillingFetch();
    const record = cachedRecord(FRESH_FETCHED_AT);
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest.fn().mockResolvedValue({
        ...record,
        // Served once at a later wall-clock instant: the clock was wound back.
        snapshot: { ...record.snapshot, lastServedAt: "2026-07-03T12:00:00.000Z" },
      }),
    });

    await expect(
      loadManagedBillingSnapshot(
        storage,
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toBeNull();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("serves the cache when another load recorded a serve instant a few minutes later", async () => {
    mockFailedBillingFetch();
    const record = cachedRecord(FRESH_FETCHED_AT);
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest.fn().mockResolvedValue({
        ...record,
        snapshot: { ...record.snapshot, lastServedAt: "2026-07-01T12:05:00.000Z" },
      }),
    });

    const snapshot = await loadManagedBillingSnapshot(
      storage,
      createSyncSecretStoreMock(MANAGED_SECRETS),
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(snapshot?.hasActivePlan).toBe(true);
    // The high-water mark never moves backwards, so nothing is rewritten.
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("serves nothing when a concurrent refusal discarded the snapshot before the serve mark", async () => {
    mockFailedBillingFetch();
    const record = cachedRecord(FRESH_FETCHED_AT);
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest
        .fn()
        .mockResolvedValueOnce(record)
        .mockResolvedValue({ ...record, snapshot: null }),
    });

    await expect(
      loadManagedBillingSnapshot(
        storage,
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toBeNull();
  });

  it("keeps refusing, and never rewrites, an unparseable high-water mark", async () => {
    mockFailedBillingFetch();
    const record = cachedRecord(FRESH_FETCHED_AT);
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest.fn().mockResolvedValue({
        ...record,
        snapshot: { ...record.snapshot, lastServedAt: "not-a-date" },
      }),
    });

    await expect(
      loadManagedBillingSnapshot(
        storage,
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toBeNull();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("writes nothing when a refusal finds no cached snapshot to discard", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ error: "unauthorized" }, 401),
    ) as unknown as typeof fetch;
    const storage = createLocalAppStorageMock();

    await expect(
      loadManagedBillingSnapshot(
        storage,
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toBeNull();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("keeps refusing a stale cache once the clock is set back to just after the fetch, with no serve in between", async () => {
    mockFailedBillingFetch();
    const { storage, read } = statefulCacheStorage();
    await storage.writeManagedBillingCacheRecord(cachedRecord(FRESH_FETCHED_AT));
    const load = (now: Date) =>
      loadManagedBillingSnapshot(
        storage,
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        now,
      );

    // Four days after the fetch the cache is past its window and refused,
    // and the refusal still records the instant it saw.
    await expect(load(new Date("2026-07-04T12:00:00.000Z"))).resolves.toBeNull();
    expect(read().snapshot?.lastServedAt).toBe("2026-07-04T12:00:00.000Z");

    // Setting the clock back inside the window does not reopen it.
    await expect(load(new Date("2026-06-30T13:00:00.000Z"))).resolves.toBeNull();
    expect(read().snapshot?.fetchedAt).toBe(FRESH_FETCHED_AT);
  });

  it("re-reads billing under the session now present when the session changes mid-fetch, never caching the old answer", async () => {
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const bearers: string[] = [];
    global.fetch = jest.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      bearers.push(new Headers(init?.headers).get("Authorization") ?? "");
      if (bearers.length === 1) {
        // An account switch lands while the first billing request is outstanding.
        await secretStore.writeSyncSecrets({
          ...MANAGED_SECRETS,
          managedAuthSessionToken: "managed-session-other-account",
        });
        return jsonResponse({ has_active_plan: true, premium_features: { doctor_pdf: true } });
      }
      return jsonResponse({ has_active_plan: false, premium_features: {} });
    }) as unknown as typeof fetch;
    const storage = createLocalAppStorageMock();

    const snapshot = await loadManagedBillingSnapshot(
      storage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(bearers).toEqual([
      "Bearer managed-session-1",
      "Bearer managed-session-other-account",
    ]);
    expect(snapshot?.hasActivePlan).toBe(false);
    expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledTimes(1);
    expect(storage.writeManagedBillingCacheRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        snapshot: expect.objectContaining({ hasActivePlan: false }),
      }),
    );
  });

  it("treats an unparseable or far-future fetch instant as not fresh", () => {
    expect(isManagedBillingCacheFresh("not-a-date", CACHE_NOW)).toBe(false);
    expect(isManagedBillingCacheFresh("2026-07-01T13:00:00.000Z", CACHE_NOW)).toBe(false);
    expect(isManagedBillingCacheFresh("2026-07-01T12:05:00.000Z", CACHE_NOW)).toBe(true);
  });

  it("writes nothing on a refusal when nothing was cached", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ error: "unauthorized" }, 401),
    ) as unknown as typeof fetch;
    const storage = createLocalAppStorageMock();

    await expect(
      loadManagedBillingSnapshot(
        storage,
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toBeNull();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("skips the high-water write when the cache was replaced between read and write", async () => {
    mockFailedBillingFetch();
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest
        .fn()
        .mockResolvedValueOnce(cachedRecord(FRESH_FETCHED_AT))
        .mockResolvedValue(cachedRecord("2026-07-01T11:59:00.000Z")),
    });

    const snapshot = await loadManagedBillingSnapshot(
      storage,
      createSyncSecretStoreMock(MANAGED_SECRETS),
      "managed",
      undefined,
      CACHE_NOW,
    );

    // The replaced snapshot is not this read's to serve.
    expect(snapshot).toBeNull();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("re-reads billing when the session check itself fails once", async () => {
    const realStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    let failNextRead = false;
    const secretStore = {
      ...realStore,
      async readSyncSecrets() {
        if (failNextRead) {
          failNextRead = false;
          throw new Error("secure store unavailable");
        }
        return realStore.readSyncSecrets();
      },
    };
    const fetchMock = jest.fn(async () => {
      failNextRead = fetchMock.mock.calls.length === 1;
      return jsonResponse({ has_active_plan: true, premium_features: { doctor_pdf: true } });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const snapshot = await loadManagedBillingSnapshot(
      createLocalAppStorageMock(),
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(snapshot?.premiumFeatures.doctorPDF).toBe(true);
  });

  it("re-reads billing instead of discarding the cache when a refusal came from a rotated session", async () => {
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const fetchMock = jest.fn(async () => {
      if (fetchMock.mock.calls.length === 1) {
        await secretStore.writeSyncSecrets({
          ...MANAGED_SECRETS,
          managedAuthSessionToken: "managed-session-rotated",
        });
        return jsonResponse({ error: "unauthorized" }, 401);
      }
      return jsonResponse({ has_active_plan: true, premium_features: { doctor_pdf: true } });
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const storage = freshCacheStorage();

    const snapshot = await loadManagedBillingSnapshot(
      storage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(snapshot?.hasActivePlan).toBe(true);
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalledWith(
      expect.objectContaining({ snapshot: null }),
    );
  });

  it("returns null for a non-managed mode without reading anything", async () => {
    const storage = createLocalAppStorageMock();

    await expect(
      loadManagedBillingSnapshotWithSource(
        storage,
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "self_hosted",
      ),
    ).resolves.toBeNull();
    expect(storage.readManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("keeps a non-empty lastServedAt through normalization and drops any other value", () => {
    const base = cachedRecord(FRESH_FETCHED_AT);
    const withMark = normalizeManagedBillingCacheRecord({
      ...base,
      snapshot: { ...base.snapshot, lastServedAt: "2026-07-01T12:00:00.000Z" },
    });
    expect(withMark.snapshot?.lastServedAt).toBe("2026-07-01T12:00:00.000Z");
    for (const lastServedAt of ["", 42, null]) {
      const normalized = normalizeManagedBillingCacheRecord({
        ...base,
        snapshot: { ...base.snapshot, lastServedAt },
      });
      expect(normalized.snapshot).not.toHaveProperty("lastServedAt");
    }
  });

  it("returns nothing and caches nothing when the session keeps changing under every fetch", async () => {
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    let rotation = 0;
    global.fetch = jest.fn(async () => {
      rotation += 1;
      await secretStore.writeSyncSecrets({
        ...MANAGED_SECRETS,
        managedAuthSessionToken: `managed-session-rotated-${rotation}`,
      });
      return jsonResponse({ has_active_plan: true, premium_features: { doctor_pdf: true } });
    }) as unknown as typeof fetch;
    const storage = createLocalAppStorageMock();

    await expect(
      loadManagedBillingSnapshot(storage, secretStore, "managed", undefined, CACHE_NOW),
    ).resolves.toBeNull();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  // A billing cache kept in memory, round-tripped through the normalizer as the
  // encrypted table does.
  function statefulCacheStorage(
    onSnapshotWrite: () => Promise<void> = async () => {},
  ) {
    let stored: unknown = { snapshot: null, dismissedOfferIDs: [] };
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest.fn(async () =>
        normalizeManagedBillingCacheRecord(JSON.parse(JSON.stringify(stored))),
      ),
      writeManagedBillingCacheRecord: jest.fn(async (record) => {
        if (record.snapshot) {
          await onSnapshotWrite();
        }
        stored = record;
      }),
    });
    return { storage, read: () => normalizeManagedBillingCacheRecord(stored) };
  }

  const SESSION_B: SyncSecretsRecord = {
    ...MANAGED_SECRETS,
    managedAuthSessionToken: "managed-session-b",
    managedSessionTag: "session-tag-b",
  };

  it("never serves a snapshot a previous session's load wrote after the next session's resets", async () => {
    mockManagedFetch({
      billingFeatures: { ...FULL_FALSE_FEATURES, doctorPDF: true },
      tokenResponse: null,
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    let establishedB = false;
    const { storage, read } = statefulCacheStorage(async () => {
      // Session B is established (reset, store, reset) after session A's load
      // passed every check and before its cache write lands.
      if (establishedB) {
        return;
      }
      establishedB = true;
      await storage.writeManagedBillingCacheRecord({ snapshot: null, dismissedOfferIDs: [] });
      await secretStore.writeSyncSecrets(SESSION_B);
      await storage.writeManagedBillingCacheRecord({ snapshot: null, dismissedOfferIDs: [] });
    });

    const live = await loadManagedBillingSnapshotWithSource(
      storage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );
    expect(live?.source).toBe("live");
    expect(establishedB).toBe(true);
    // The late write did land, under session A's tag.
    expect(read().snapshot?.premiumFeatures.doctorPDF).toBe(true);
    expect(read().snapshot?.sessionTag).toBe("session-tag-1");

    mockFailedBillingFetch();
    await expect(
      loadManagedBillingSnapshotWithSource(storage, secretStore, "managed", undefined, CACHE_NOW),
    ).resolves.toBeNull();
  });

  it("serves the grace across a refresh rotation that kept the session tag", async () => {
    mockManagedFetch({
      billingFeatures: { ...FULL_FALSE_FEATURES, doctorPDF: true },
      tokenResponse: null,
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const { storage } = statefulCacheStorage();
    await loadManagedBillingSnapshot(storage, secretStore, "managed", undefined, CACHE_NOW);
    await secretStore.writeSyncSecrets({
      ...MANAGED_SECRETS,
      managedAuthSessionToken: "managed-session-rotated",
    });

    mockFailedBillingFetch();
    const cached = await loadManagedBillingSnapshotWithSource(
      storage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(cached?.source).toBe("cache");
    expect(cached?.billing.premiumFeatures.doctorPDF).toBe(true);
  });

  it("never serves a cached snapshot that carries no session tag", async () => {
    mockFailedBillingFetch();
    const { sessionTag: _tag, ...legacySnapshot } = cachedRecord(FRESH_FETCHED_AT).snapshot;
    const legacy = normalizeManagedBillingCacheRecord({
      ...cachedRecord(FRESH_FETCHED_AT),
      snapshot: legacySnapshot,
    });
    expect(legacy.snapshot?.fetchedAt).toBe(FRESH_FETCHED_AT);
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest.fn().mockResolvedValue(legacy),
    });

    await expect(
      loadManagedBillingSnapshot(
        storage,
        createSyncSecretStoreMock(MANAGED_SECRETS),
        "managed",
        undefined,
        CACHE_NOW,
      ),
    ).resolves.toBeNull();
    expect(storage.readManagedBillingCacheRecord).toHaveBeenCalled();
  });

  it("never serves the grace of the tag read before a session stored ahead of the refresh", async () => {
    mockFailedBillingFetch();
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const readSecrets = secretStore.readSyncSecrets.bind(secretStore);
    let reads = 0;
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
      const secrets = await readSecrets();
      reads += 1;
      if (reads === 1) {
        // The load has taken session A's tag; session B is stored before the
        // refresh reads the token it fetches with.
        await secretStore.writeSyncSecrets({
          ...MANAGED_SECRETS,
          managedAuthSessionToken: "managed-session-b",
          managedSessionTag: "session-tag-b",
        });
      }
      return secrets;
    });
    const storage = createLocalAppStorageMock({
      readManagedBillingCacheRecord: jest
        .fn()
        .mockResolvedValue(cachedRecord(FRESH_FETCHED_AT)),
    });

    await expect(
      loadManagedBillingSnapshot(storage, secretStore, "managed", undefined, CACHE_NOW),
    ).resolves.toBeNull();
    expect(storage.readManagedBillingCacheRecord).toHaveBeenCalled();
  });

  it("never caches under the old tag when the session tag moved while the fetch was in flight", async () => {
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    let fetches = 0;
    global.fetch = jest.fn(async () => {
      fetches += 1;
      if (fetches === 1) {
        // Same bearer, so only the tag tells the sessions apart.
        await secretStore.writeSyncSecrets({ ...MANAGED_SECRETS, managedSessionTag: "session-tag-b" });
      }
      return jsonResponse({ has_active_plan: true, premium_features: { doctor_pdf: true } });
    }) as unknown as typeof fetch;
    const storage = createLocalAppStorageMock();

    const live = await loadManagedBillingSnapshotWithSource(
      storage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );

    // The answer is re-read once under the current session and cached only
    // under its tag.
    expect(live?.source).toBe("live");
    expect(fetches).toBe(2);
    const writes = jest.mocked(storage.writeManagedBillingCacheRecord).mock.calls;
    expect(writes).toHaveLength(1);
    expect(writes[0]?.[0].snapshot?.sessionTag).toBe("session-tag-b");
  });

  it("writes nothing when the session tag moved after the load's final session check", async () => {
    const secretStore = createSyncSecretStoreMock({
      ...MANAGED_SECRETS,
      managedSessionTag: "session-tag-b",
    });
    const storage = createLocalAppStorageMock();

    await persistManagedBillingSnapshotCache(
      storage,
      secretStore,
      {
        hasActivePlan: true,
        activeSubscription: null,
        premiumFeatures: { ...FULL_FALSE_FEATURES, doctorPDF: true },
        offers: [],
        storeAccountRef: null,
      },
      CACHE_NOW,
      "session-tag-1",
    );

    expect(storage.readManagedBillingCacheRecord).not.toHaveBeenCalled();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("keeps an offer dismissal that lands while the session tag is read", async () => {
    mockManagedFetch({
      billingFeatures: { ...FULL_FALSE_FEATURES, doctorPDF: true },
      tokenResponse: null,
    });
    const secretStore = createSyncSecretStoreMock(MANAGED_SECRETS);
    const { storage, read } = statefulCacheStorage();
    const readSecrets = secretStore.readSyncSecrets.bind(secretStore);
    const dismissed: string[] = [];
    // An offer is dismissed during every secret read, the persist's tag check
    // among them.
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementation(async () => {
      const offerID = `promo-${dismissed.length + 1}`;
      dismissed.push(offerID);
      await dismissBillingOffer(storage, offerID);
      return readSecrets();
    });

    const live = await loadManagedBillingSnapshotWithSource(
      storage,
      secretStore,
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(live?.source).toBe("live");
    expect(read().snapshot?.sessionTag).toBe("session-tag-1");
    expect(read().dismissedOfferIDs).toEqual(dismissed);
  });

  it("caches nothing under a session that predates the session tag", async () => {
    mockManagedFetch({ billingFeatures: FULL_FALSE_FEATURES, tokenResponse: null });
    const { managedSessionTag: _tag, ...legacySecrets } = MANAGED_SECRETS;
    const storage = createLocalAppStorageMock();

    const live = await loadManagedBillingSnapshotWithSource(
      storage,
      createSyncSecretStoreMock(legacySecrets),
      "managed",
      undefined,
      CACHE_NOW,
    );

    expect(live?.source).toBe("live");
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });
});
