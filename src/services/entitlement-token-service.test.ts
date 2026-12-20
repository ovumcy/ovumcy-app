import {
  createEntitlementTokenStore,
  type EntitlementTokenStore,
} from "../security/entitlement-token-store";
import type { ManagedCloudAPIClient } from "../sync/managed-cloud-api-client";
import {
  compositeTestKeyFromLabel,
  mintHybridEntitlementToken,
} from "../test/composite-entitlement-signer";
import * as managedSessionRefresh from "../sync/managed-session-refresh-service";
import { resolveVerifiedEntitlements } from "./entitlement-token-service";

const KEY = compositeTestKeyFromLabel("entitlement-token-service-test");
const SUB = "acct-test-0001";
const NOW = 1_750_000_000;
const PUBLIC_KEYS = { [KEY.kid]: KEY.publicKeyBase64Url };

function signToken(entitlements: string[]): string {
  return mintHybridEntitlementToken(KEY, {
    payload: { sub: SUB, iat: NOW - 60, exp: NOW + 86_400, entitlements },
  });
}

function createMemoryStore(): EntitlementTokenStore {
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

function clientAnswering(
  result: { ok: true; token: string } | { ok: false; errorCode: string },
): ManagedCloudAPIClient {
  return {
    getEntitlementToken: jest.fn(async () =>
      result.ok
        ? { ok: true, result: { token: result.token, expiresAt: null } }
        : { ok: false, errorCode: result.errorCode },
    ),
  } as unknown as ManagedCloudAPIClient;
}

describe("resolveVerifiedEntitlements", () => {
  it("reports a verified token with an empty entitlement list as verified, not unavailable", async () => {
    const result = await resolveVerifiedEntitlements({
      store: createMemoryStore(),
      managedSessionToken: "session-1",
      expectedSub: SUB,
      now: NOW,
      client: clientAnswering({ ok: true, token: signToken([]) }),
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result.status).toBe("verified");
    expect(result.status === "verified" ? [...result.entitlements] : null).toEqual([]);
  });

  it("reports unavailable when the only token fails verification", async () => {
    const result = await resolveVerifiedEntitlements({
      store: createMemoryStore(),
      managedSessionToken: "session-1",
      expectedSub: "acct-someone-else",
      now: NOW,
      client: clientAnswering({ ok: true, token: signToken(["doctor_pdf"]) }),
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result).toEqual({ status: "unavailable" });
  });

  it("keeps the earlier cached token when a minted token fails verification", async () => {
    const store = createMemoryStore();
    const good = signToken(["doctor_pdf"]);
    await store.writeEntitlementToken({ token: good });

    const result = await resolveVerifiedEntitlements({
      store,
      managedSessionToken: "session-1",
      expectedSub: SUB,
      now: NOW,
      client: clientAnswering({ ok: true, token: "not-a-valid-token" }),
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result).toEqual({ status: "unavailable" });
    expect(await store.readEntitlementToken()).toEqual({ token: good });
  });

  it("writes nothing back when the session ends after the mint resolves but before the cache write", async () => {
    const store = createMemoryStore();
    const epoch = jest
      .spyOn(managedSessionRefresh, "readManagedSessionEpoch")
      .mockReturnValueOnce(0) // before the mint
      .mockReturnValueOnce(0) // after the mint, inside the load
      .mockReturnValue(1); // sign-out landed before the write

    const result = await resolveVerifiedEntitlements({
      store,
      managedSessionToken: "session-1",
      expectedSub: SUB,
      now: NOW,
      sessionEpoch: 0,
      client: clientAnswering({ ok: true, token: signToken(["doctor_pdf"]) }),
      publicKeysByKid: PUBLIC_KEYS,
    });
    epoch.mockRestore();

    expect(result).toEqual({ status: "unavailable" });
    expect(await store.readEntitlementToken()).toBeNull();
  });

  it("replaces the cached token with a minted token that verifies", async () => {
    const store = createMemoryStore();
    await store.writeEntitlementToken({ token: signToken(["doctor_pdf"]) });
    const minted = signToken(["doctor_pdf", "advanced_insights"]);

    const result = await resolveVerifiedEntitlements({
      store,
      managedSessionToken: "session-1",
      expectedSub: SUB,
      now: NOW,
      client: clientAnswering({ ok: true, token: minted }),
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result.status).toBe("verified");
    expect(await store.readEntitlementToken()).toEqual({ token: minted });
  });

  it("discards the cached token when the mint is refused", async () => {
    const store = createMemoryStore();
    await store.writeEntitlementToken({ token: signToken(["doctor_pdf"]) });

    const result = await resolveVerifiedEntitlements({
      store,
      managedSessionToken: "session-1",
      expectedSub: SUB,
      now: NOW,
      client: clientAnswering({ ok: false, errorCode: "sync_not_allowed" }),
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result).toEqual({ status: "unavailable" });
    expect(await store.readEntitlementToken()).toBeNull();
  });

  it.each(["rate_limited", "entitlements_not_configured", "app_update_required"])(
    "keeps the cached token when the mint answers %s, without serving it",
    async (errorCode) => {
      const store = createMemoryStore();
      const cached = signToken(["doctor_pdf"]);
      await store.writeEntitlementToken({ token: cached });

      const result = await resolveVerifiedEntitlements({
        store,
        managedSessionToken: "session-1",
        expectedSub: SUB,
        now: NOW,
        client: clientAnswering({ ok: false, errorCode }),
        publicKeysByKid: PUBLIC_KEYS,
      });

      expect(result).toEqual({ status: "unavailable" });
      expect(await store.readEntitlementToken()).toEqual({ token: cached });
    },
  );

  it("reports unavailable instead of throwing when the token store fails", async () => {
    const store = createMemoryStore();
    jest.spyOn(store, "readEntitlementToken").mockRejectedValue(new Error("keychain locked"));

    const result = await resolveVerifiedEntitlements({
      store,
      managedSessionToken: null,
      expectedSub: SUB,
      now: NOW,
      client: clientAnswering({ ok: false, errorCode: "network_failed" }),
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result).toEqual({ status: "unavailable" });
  });

  it("keeps and verifies the cached token on a transport failure", async () => {
    const store = createMemoryStore();
    const cached = signToken(["doctor_pdf"]);
    await store.writeEntitlementToken({ token: cached });

    const result = await resolveVerifiedEntitlements({
      store,
      managedSessionToken: "session-1",
      expectedSub: SUB,
      now: NOW,
      client: clientAnswering({ ok: false, errorCode: "network_failed" }),
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result.status).toBe("verified");
    expect(result.status === "verified" ? result.fresh : null).toBe(false);
    expect(await store.readEntitlementToken()).toEqual({ token: cached });
  });

  it("marks only a token minted in this load as fresh", async () => {
    const result = await resolveVerifiedEntitlements({
      store: createMemoryStore(),
      managedSessionToken: "session-1",
      expectedSub: SUB,
      now: NOW,
      client: clientAnswering({ ok: true, token: signToken(["doctor_pdf"]) }),
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result.status === "verified" ? result.fresh : null).toBe(true);
  });

  it("still verifies a freshly minted token when caching it fails", async () => {
    const store = createMemoryStore();
    jest
      .spyOn(store, "writeEntitlementToken")
      .mockRejectedValue(new Error("entitlement token size out of range"));

    const result = await resolveVerifiedEntitlements({
      store,
      managedSessionToken: "session-1",
      expectedSub: SUB,
      now: NOW,
      client: clientAnswering({ ok: true, token: signToken(["doctor_pdf"]) }),
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result.status).toBe("verified");
    expect(result.status === "verified" ? result.fresh : null).toBe(true);
  });

  it("trusts no token, minted or cached, without an expected account id", async () => {
    const store = createMemoryStore();
    await store.writeEntitlementToken({ token: signToken(["doctor_pdf"]) });
    const client = clientAnswering({ ok: true, token: signToken(["doctor_pdf"]) });

    const result = await resolveVerifiedEntitlements({
      store,
      managedSessionToken: "session-1",
      expectedSub: "",
      now: NOW,
      client,
      publicKeysByKid: PUBLIC_KEYS,
    });

    expect(result).toEqual({ status: "unavailable" });
    expect(client.getEntitlementToken).not.toHaveBeenCalled();
  });
});
