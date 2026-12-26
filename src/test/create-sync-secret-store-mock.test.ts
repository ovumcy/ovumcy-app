import { createSyncSecretsRecord } from "../security/sync-crypto";
import type { SyncSecretsRecord } from "../sync/sync-contract";
import { createSyncSecretStoreMock } from "./create-sync-secret-store-mock";

const ADDRESS = "https://sync.example.test";

function secretsWith(session: Partial<SyncSecretsRecord>): SyncSecretsRecord {
  return {
    ...createSyncSecretsRecord("Pixel 7", new Date("2026-12-26T10:00:00.000Z")).record,
    ...session,
  };
}

describe("createSyncSecretStoreMock", () => {
  it.each([
    ["a new token without its address", { authSessionToken: "made-up-new" }],
    [
      "an address beside no token",
      { authSessionToken: null, authSessionBaseURL: ADDRESS },
    ],
  ])("refuses to store %s and keeps the earlier record", async (_name, session) => {
    const earlier = secretsWith({
      authSessionToken: "made-up-old",
      authSessionBaseURL: ADDRESS,
    });
    const store = createSyncSecretStoreMock(earlier);

    await expect(store.writeSyncSecrets(secretsWith(session))).rejects.toThrow(
      "must be written together",
    );
    expect(await store.readSyncSecrets()).toEqual(earlier);
  });

  it.each([
    ["drops", { authSessionToken: "made-up-old" }],
    ["clears", { authSessionToken: "made-up-old", authSessionBaseURL: null }],
    [
      "changes",
      {
        authSessionToken: "made-up-old",
        authSessionBaseURL: "https://other.example.test",
      },
    ],
  ])("refuses a write that %s the address of a held token", async (_name, session) => {
    const earlier = secretsWith({
      authSessionToken: "made-up-old",
      authSessionBaseURL: ADDRESS,
    });
    const store = createSyncSecretStoreMock(earlier);

    await expect(store.writeSyncSecrets(secretsWith(session))).rejects.toThrow(
      "must keep its address",
    );
    expect(await store.readSyncSecrets()).toEqual(earlier);
  });

  it.each([
    ["a new token with another server's address", {
      authSessionToken: "made-up-new",
      authSessionBaseURL: "https://other.example.test",
    }],
    ["no session", { authSessionToken: null, authSessionBaseURL: null }],
  ])("stores %s over a held token", async (_name, session) => {
    const store = createSyncSecretStoreMock(
      secretsWith({ authSessionToken: "made-up-old", authSessionBaseURL: ADDRESS }),
    );
    const next = secretsWith(session);

    await store.writeSyncSecrets(next);

    expect(await store.readSyncSecrets()).toEqual(next);
  });

  it("stores the address a token of an earlier build adopts", async () => {
    const legacy = secretsWith({ authSessionToken: "made-up-old" });
    const store = createSyncSecretStoreMock(legacy);
    const adopted = { ...legacy, authSessionBaseURL: ADDRESS };

    await store.writeSyncSecrets(adopted);

    expect(await store.readSyncSecrets()).toEqual(adopted);
  });

  it("stores a record of an earlier build whose token has no address", async () => {
    const legacy = secretsWith({ authSessionToken: "made-up-old" });
    const store = createSyncSecretStoreMock(legacy);
    const relabelled = {
      ...legacy,
      device: { ...legacy.device, deviceLabel: "Pixel 8" },
    };

    await store.writeSyncSecrets(relabelled);

    expect(await store.readSyncSecrets()).toEqual(relabelled);
  });
});
