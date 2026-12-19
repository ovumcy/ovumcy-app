import {
  createEntitlementTokenStore,
  ENTITLEMENT_TOKEN_CHUNK_CHARS,
  ENTITLEMENT_TOKEN_MAX_CHUNKS,
  entitlementTokenChunkKey,
} from "./entitlement-token-store";

const BASE_KEY = "ovumcy.entitlement-token";

function createBackedStore() {
  const state = new Map<string, string>();
  const writes: string[] = [];
  const store = createEntitlementTokenStore({
    async deleteItem(key) {
      state.delete(key);
    },
    async getItem(key) {
      return state.get(key) ?? null;
    },
    async setItem(key, value) {
      writes.push(key);
      state.set(key, value);
    },
  });
  return { store, state, writes };
}

// The size of a hybrid ML-DSA-65 + Ed25519 compact token.
const HYBRID_SIZED_TOKEN =
  "h".repeat(70) + "." + "p".repeat(240) + "." + "s".repeat(4498);

describe("entitlement-token-store", () => {
  it("round-trips a token record and clears it", async () => {
    const { store } = createBackedStore();

    expect(await store.readEntitlementToken()).toBeNull();

    await store.writeEntitlementToken({ token: "jwt-value" });
    expect(await store.readEntitlementToken()).toEqual({ token: "jwt-value" });

    await store.clearEntitlementToken();
    expect(await store.readEntitlementToken()).toBeNull();
  });

  it("stores a hybrid-sized token with no value over 2048 bytes and the index written last", async () => {
    const { store, state, writes } = createBackedStore();

    await store.writeEntitlementToken({ token: HYBRID_SIZED_TOKEN });

    expect(await store.readEntitlementToken()).toEqual({
      token: HYBRID_SIZED_TOKEN,
    });
    for (const value of state.values()) {
      expect(new TextEncoder().encode(value).length).toBeLessThanOrEqual(2048);
    }
    expect(writes).toEqual([
      entitlementTokenChunkKey(0),
      entitlementTokenChunkKey(1),
      entitlementTokenChunkKey(2),
      BASE_KEY,
    ]);
  });

  it("drops the chunks a longer earlier token left behind", async () => {
    const { store, state } = createBackedStore();

    await store.writeEntitlementToken({ token: HYBRID_SIZED_TOKEN });
    await store.writeEntitlementToken({ token: "short" });

    expect(await store.readEntitlementToken()).toEqual({ token: "short" });
    expect([...state.keys()].sort()).toEqual(
      [BASE_KEY, entitlementTokenChunkKey(0)].sort(),
    );
  });

  it("clears the index and every chunk key", async () => {
    const { store, state } = createBackedStore();
    for (let index = 0; index < ENTITLEMENT_TOKEN_MAX_CHUNKS; index += 1) {
      state.set(entitlementTokenChunkKey(index), "stale");
    }
    state.set(BASE_KEY, JSON.stringify({ chunks: 2 }));

    await store.clearEntitlementToken();

    expect(state.size).toBe(0);
  });

  it("refuses to write a token larger than the chunk budget", async () => {
    const { store, state } = createBackedStore();

    await expect(
      store.writeEntitlementToken({
        token: "x".repeat(
          ENTITLEMENT_TOKEN_CHUNK_CHARS * ENTITLEMENT_TOKEN_MAX_CHUNKS + 1,
        ),
      }),
    ).rejects.toThrow("entitlement token size out of range");
    await expect(store.writeEntitlementToken({ token: "" })).rejects.toThrow(
      "entitlement token size out of range",
    );
    expect(state.size).toBe(0);
  });

  it("returns null for malformed, legacy, torn or out-of-range records rather than throwing", async () => {
    const { store, state } = createBackedStore();

    state.set(BASE_KEY, "{not json");
    expect(await store.readEntitlementToken()).toBeNull();

    // The single-value record of builds before the hybrid token.
    state.set(BASE_KEY, JSON.stringify({ token: "legacy.eddsa.jwt" }));
    expect(await store.readEntitlementToken()).toBeNull();

    state.set(BASE_KEY, JSON.stringify({ chunks: 0 }));
    expect(await store.readEntitlementToken()).toBeNull();

    state.set(
      BASE_KEY,
      JSON.stringify({ chunks: ENTITLEMENT_TOKEN_MAX_CHUNKS + 1 }),
    );
    expect(await store.readEntitlementToken()).toBeNull();

    state.set(BASE_KEY, JSON.stringify({ chunks: 1.5 }));
    expect(await store.readEntitlementToken()).toBeNull();

    // Index names two chunks, only one is present.
    state.set(BASE_KEY, JSON.stringify({ chunks: 2 }));
    state.set(entitlementTokenChunkKey(0), "first-half");
    expect(await store.readEntitlementToken()).toBeNull();
  });

  it("serializes concurrent writes so the cache holds one whole token", async () => {
    const { store } = createBackedStore();
    const first = "a".repeat(ENTITLEMENT_TOKEN_CHUNK_CHARS * 3);
    const second = "b".repeat(100);

    await Promise.all([
      store.writeEntitlementToken({ token: first }),
      store.writeEntitlementToken({ token: second }),
    ]);

    expect(await store.readEntitlementToken()).toEqual({ token: second });
  });

  it("attempts every chunk delete when a middle chunk fails, then reports the failure", async () => {
    const state = new Map<string, string>();
    for (let index = 0; index < ENTITLEMENT_TOKEN_MAX_CHUNKS; index += 1) {
      state.set(entitlementTokenChunkKey(index), "stale");
    }
    state.set(BASE_KEY, JSON.stringify({ chunks: 4 }));
    const failing = entitlementTokenChunkKey(2);
    const store = createEntitlementTokenStore({
      async deleteItem(key) {
        if (key === failing) {
          throw new Error("delete failed");
        }
        state.delete(key);
      },
      async getItem(key) {
        return state.get(key) ?? null;
      },
      async setItem(key, value) {
        state.set(key, value);
      },
    });

    await expect(store.clearEntitlementToken()).rejects.toThrow(
      "delete failed",
    );

    expect([...state.keys()]).toEqual([failing]);
  });

  it("deletes every chunk when the base record delete fails, then reports it", async () => {
    const state = new Map<string, string>();
    for (let index = 0; index < ENTITLEMENT_TOKEN_MAX_CHUNKS; index += 1) {
      state.set(entitlementTokenChunkKey(index), "stale");
    }
    state.set(BASE_KEY, JSON.stringify({ chunks: 4 }));
    const store = createEntitlementTokenStore({
      async deleteItem(key) {
        if (key === BASE_KEY) {
          throw new Error("base delete failed");
        }
        state.delete(key);
      },
      async getItem(key) {
        return state.get(key) ?? null;
      },
      async setItem(key, value) {
        state.set(key, value);
      },
    });

    await expect(store.clearEntitlementToken()).rejects.toThrow(
      "base delete failed",
    );

    expect([...state.keys()]).toEqual([BASE_KEY]);
    expect(await store.readEntitlementToken()).toBeNull();
  });

  it("deletes only the chunks the previous token used", async () => {
    const deleted: string[] = [];
    const { store, state } = createBackedStore();
    await store.writeEntitlementToken({ token: HYBRID_SIZED_TOKEN });
    const tracked = createEntitlementTokenStore({
      async deleteItem(key) {
        deleted.push(key);
        state.delete(key);
      },
      async getItem(key) {
        return state.get(key) ?? null;
      },
      async setItem(key, value) {
        state.set(key, value);
      },
    });

    await tracked.writeEntitlementToken({ token: HYBRID_SIZED_TOKEN });
    expect(deleted).toEqual([]);

    await tracked.writeEntitlementToken({ token: "short.jwt.value" });
    expect(deleted).toEqual([
      entitlementTokenChunkKey(1),
      entitlementTokenChunkKey(2),
    ]);
  });

  it("drops the single-value record of earlier builds on read", async () => {
    const { store, state } = createBackedStore();
    state.set(BASE_KEY, JSON.stringify({ token: "legacy.eddsa.jwt" }));

    expect(await store.readEntitlementToken()).toBeNull();
    expect(state.size).toBe(0);
  });
});
