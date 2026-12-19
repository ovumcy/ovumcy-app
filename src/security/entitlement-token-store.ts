/**
 * Secure-storage cache for the signed entitlement token.
 *
 * The token carries the account id and the unlocked feature keys (no health
 * data) and lives in platform secure storage like the other sync/partner
 * material, in its own key family separate from SyncSecretsRecord.
 *
 * The hybrid (ML-DSA-65 + Ed25519) token is ~4.8 KB, past the ~2 KB value size
 * some iOS keychain releases refused. It is therefore written in chunks no
 * larger than ENTITLEMENT_TOKEN_CHUNK_CHARS under derived keys, and the index
 * record under the base key is written last. A torn or mixed write yields a
 * token whose signature fails on read, which the service treats as no token.
 */

const ENTITLEMENT_TOKEN_STORE_KEY = "ovumcy.entitlement-token";

export const ENTITLEMENT_TOKEN_CHUNK_CHARS = 1800;
export const ENTITLEMENT_TOKEN_MAX_CHUNKS = 8;

export type EntitlementTokenRecord = {
  // The compact JWT. Opaque to the store; verified on read by the
  // entitlement-token-service before any claim is trusted.
  token: string;
};

export interface EntitlementTokenStoreBackend {
  deleteItem(key: string): Promise<void>;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface EntitlementTokenStore {
  clearEntitlementToken(): Promise<void>;
  readEntitlementToken(): Promise<EntitlementTokenRecord | null>;
  writeEntitlementToken(record: EntitlementTokenRecord): Promise<void>;
}

export function entitlementTokenChunkKey(index: number): string {
  return `${ENTITLEMENT_TOKEN_STORE_KEY}.${index}`;
}

// One queue for every store instance: they all share the same secure-store
// keys, and two interleaved chunked writes would leave a mixed token.
let storeQueue: Promise<unknown> = Promise.resolve();

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const run = storeQueue.then(operation, operation);
  storeQueue = run.catch(() => undefined);
  return run;
}

function parseChunkCount(rawValue: string): number | null {
  let chunkCount: unknown;
  try {
    chunkCount = (JSON.parse(rawValue) as { chunks?: unknown })?.chunks;
  } catch {
    return null;
  }
  if (
    typeof chunkCount !== "number" ||
    !Number.isInteger(chunkCount) ||
    chunkCount < 1 ||
    chunkCount > ENTITLEMENT_TOKEN_MAX_CHUNKS
  ) {
    return null;
  }
  return chunkCount;
}

export function createEntitlementTokenStore(
  backend: EntitlementTokenStoreBackend,
): EntitlementTokenStore {
  async function deleteChunks(first: number, end: number): Promise<void> {
    // Every delete is attempted: one failing chunk must not leave the later
    // ones behind. The first failure is reported after the sweep.
    const failures: unknown[] = [];
    for (let index = first; index < end; index += 1) {
      try {
        await backend.deleteItem(entitlementTokenChunkKey(index));
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length > 0) {
      throw failures[0];
    }
  }

  async function clear(): Promise<void> {
    let baseFailure: unknown = null;
    try {
      await backend.deleteItem(ENTITLEMENT_TOKEN_STORE_KEY);
    } catch (error) {
      baseFailure = error;
    }
    await deleteChunks(0, ENTITLEMENT_TOKEN_MAX_CHUNKS);
    if (baseFailure !== null) {
      throw baseFailure;
    }
  }

  return {
    clearEntitlementToken(): Promise<void> {
      return serialized(clear);
    },

    readEntitlementToken(): Promise<EntitlementTokenRecord | null> {
      return serialized(async () => {
        const rawValue = await backend.getItem(ENTITLEMENT_TOKEN_STORE_KEY);
        if (!rawValue) {
          return null;
        }

        const chunkCount = parseChunkCount(rawValue);
        if (chunkCount === null) {
          // Includes the single-value `{ token }` record of earlier builds: its
          // EdDSA token is no longer accepted, so it is dropped, not kept.
          await clear();
          return null;
        }

        let token = "";
        for (let index = 0; index < chunkCount; index += 1) {
          const chunk = await backend.getItem(entitlementTokenChunkKey(index));
          if (!chunk) {
            return null;
          }
          token += chunk;
        }
        return { token };
      });
    },

    writeEntitlementToken(record: EntitlementTokenRecord): Promise<void> {
      return serialized(async () => {
        const chunkCount = Math.ceil(
          record.token.length / ENTITLEMENT_TOKEN_CHUNK_CHARS,
        );
        if (chunkCount < 1 || chunkCount > ENTITLEMENT_TOKEN_MAX_CHUNKS) {
          throw new Error("entitlement token size out of range");
        }
        const previousValue = await backend.getItem(
          ENTITLEMENT_TOKEN_STORE_KEY,
        );
        const previousCount =
          (previousValue && parseChunkCount(previousValue)) ||
          ENTITLEMENT_TOKEN_MAX_CHUNKS;
        for (let index = 0; index < chunkCount; index += 1) {
          await backend.setItem(
            entitlementTokenChunkKey(index),
            record.token.slice(
              index * ENTITLEMENT_TOKEN_CHUNK_CHARS,
              (index + 1) * ENTITLEMENT_TOKEN_CHUNK_CHARS,
            ),
          );
        }
        await backend.setItem(
          ENTITLEMENT_TOKEN_STORE_KEY,
          JSON.stringify({ chunks: chunkCount }),
        );
        await deleteChunks(chunkCount, previousCount);
      });
    },
  };
}
