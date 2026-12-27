import { createSyncSecretsRecord } from "../security/sync-crypto";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import { readManagedEstablishCount } from "./managed-session-refresh-service";
import type { SyncAPIClient } from "./sync-api-client";
import { clearLocalSyncSessionSince, disconnectSyncAccount } from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";

const HOME = "https://192.168.1.20:8080";
const OTHER_HOME = "https://192.168.1.30:8080";
const CLOUD = "https://sync.ovumcy.cloud";

const cloud: SyncPreferencesRecord = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "managed",
  normalizedEndpoint: CLOUD,
  deviceLabel: "Pixel 7",
  setupStatus: "connected",
  lastRemoteGeneration: 5,
};
const home: SyncPreferencesRecord = {
  ...cloud,
  mode: "self_hosted",
  endpointInput: HOME,
  normalizedEndpoint: HOME,
  lastRemoteGeneration: 9,
};

const HOME_SESSION = { authSessionToken: "made-up-home", authSessionBaseURL: HOME };
const CLOUD_SESSION = {
  managedAuthSessionToken: "made-up-cloud",
  managedRefreshToken: "made-up-refresh",
};

function device(stored: SyncPreferencesRecord, held: Partial<SyncSecretsRecord>) {
  let preferences = stored;
  const storage = createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn(async () => preferences),
    writeSyncPreferencesRecord: jest.fn(async (next: SyncPreferencesRecord) => {
      preferences = next;
    }),
  });
  const secretStore = createSyncSecretStoreMock({
    ...createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z")).record,
    ...held,
  });
  const homeLogout = jest.fn(async (_token: string) => ({ ok: true }));
  const cloudLogout = jest.fn(async (_credentials: unknown) => ({ ok: true }));
  const disconnect = (caller: SyncPreferencesRecord) =>
    disconnectSyncAccount(
      storage,
      secretStore,
      caller,
      () => ({ logout: homeLogout }) as unknown as SyncAPIClient,
      () => ({ logout: cloudLogout }) as unknown as ManagedCloudAPIClient,
    );
  return {
    storage,
    secretStore,
    homeLogout,
    cloudLogout,
    disconnect,
    readStored: () => preferences,
  };
}

const NO_TOKENS = { clearEntitlementToken: jest.fn(async () => undefined) };

describe("a sign-out asked from a connection another sign-in replaced", () => {
  it.each([
    ["the cloud, replaced by an own server", cloud, home],
    ["an own server, replaced by the cloud", home, cloud],
  ])("disconnects nothing from %s", async (_name, caller, stored) => {
    // An own-server sign-in keeps the cloud session, so both can be held.
    const held = { ...HOME_SESSION, ...CLOUD_SESSION };
    const phone = device(stored, held);

    const result = await phone.disconnect(caller);

    expect(result).toEqual({
      ok: true,
      preferences: stored,
      superseded: true,
      remoteSignOut: "unconfirmed",
    });
    expect(phone.homeLogout).not.toHaveBeenCalled();
    expect(phone.cloudLogout).not.toHaveBeenCalled();
    expect(await phone.secretStore.readSyncSecrets()).toMatchObject(held);
    expect(phone.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it.each([
    [
      "the cloud",
      cloud,
      home,
      { ...HOME_SESSION, managedAuthSessionToken: null, managedRefreshToken: null },
    ],
    ["an own server", home, cloud, { ...HOME_SESSION, ...CLOUD_SESSION }],
  ])("leaves the replacing session to a late refusal from %s", async (_name, caller, stored, left) => {
    const phone = device(stored, { ...HOME_SESSION, ...CLOUD_SESSION });

    const result = await clearLocalSyncSessionSince(
      phone.storage,
      phone.secretStore,
      caller,
      readManagedEstablishCount(),
      NO_TOKENS,
    );

    expect(result).toEqual({ preferences: stored, cleared: false });
    expect(await phone.secretStore.readSyncSecrets()).toMatchObject(left);
    expect(phone.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("never writes its settings over a record of the other mode that holds no session", async () => {
    const stored = { ...home, setupStatus: "local_ready" as const };
    const phone = device(stored, CLOUD_SESSION);

    const result = await phone.disconnect(cloud);

    expect(result).toMatchObject({
      superseded: false,
      remoteSignOut: "confirmed",
      preferences: stored,
    });
    expect(phone.cloudLogout).toHaveBeenCalledTimes(1);
    expect(await phone.secretStore.readSyncSecrets()).toMatchObject({
      managedAuthSessionToken: null,
      managedRefreshToken: null,
    });
    expect(phone.readStored()).toEqual(stored);
  });

  it("signs out when the stored own server is not the one that issued the held token", async () => {
    const phone = device(
      { ...home, endpointInput: OTHER_HOME, normalizedEndpoint: OTHER_HOME },
      { ...HOME_SESSION, ...CLOUD_SESSION },
    );

    const result = await phone.disconnect(cloud);

    expect(result.superseded).toBe(false);
    expect(phone.cloudLogout).toHaveBeenCalledTimes(1);
    expect(await phone.secretStore.readSyncSecrets()).toMatchObject({
      authSessionToken: null,
      managedAuthSessionToken: null,
    });
  });
});

describe("an ordinary disconnect", () => {
  it("sends the cloud its sign-out and ends the session", async () => {
    const phone = device(cloud, CLOUD_SESSION);

    const result = await phone.disconnect(cloud);

    expect(result).toMatchObject({ superseded: false, remoteSignOut: "confirmed" });
    expect(phone.cloudLogout).toHaveBeenCalledWith({
      sessionToken: "made-up-cloud",
      refreshToken: "made-up-refresh",
    });
    expect(phone.readStored()).toMatchObject({ mode: "managed", setupStatus: "local_ready" });
    expect(await phone.secretStore.readSyncSecrets()).toMatchObject({
      managedAuthSessionToken: null,
      managedRefreshToken: null,
    });
  });

  it.each([
    ["alone", HOME_SESSION],
    ["beside a cloud session", { ...HOME_SESSION, ...CLOUD_SESSION }],
  ])("sends the own server its sign-out when its session is held %s", async (_name, held) => {
    const phone = device(home, held);

    const result = await phone.disconnect(home);

    expect(result).toMatchObject({ superseded: false, remoteSignOut: "confirmed" });
    expect(phone.homeLogout).toHaveBeenCalledWith("made-up-home");
    expect(phone.cloudLogout).not.toHaveBeenCalled();
    expect(phone.readStored()).toMatchObject({
      mode: "self_hosted",
      setupStatus: "local_ready",
    });
    expect((await phone.secretStore.readSyncSecrets())?.authSessionToken).toBeNull();
  });
});
