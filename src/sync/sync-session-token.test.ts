import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { createSyncSecretsRecord } from "../security/sync-crypto";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { deleteOvumcyAccount } from "./account-deletion-service";
import type { SyncAPIClient } from "./sync-api-client";
import {
  connectSyncAccount,
  disconnectSyncAccount,
  loadConnectedSyncCapabilities,
} from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  MANAGED_SYNC_BASE_URL,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";
import {
  holdsSessionOfOtherServer,
  readSessionTokenFor,
  readStoredSyncSession,
  sessionAddressOf,
} from "./sync-session-token";
import {
  loadSyncSetupState,
  prepareSyncSetup,
  saveSyncPreferencesDraft,
} from "./sync-setup-service";
import { runSyncWipe } from "./sync-wipe-epoch";

const NOW = new Date("2026-12-26T10:00:00.000Z");
const SERVER_A = "https://a.example.test";
const SERVER_B = "https://b.example.test";
const TOKEN_A = "made-up-token-a";
const TOKEN_B = "made-up-token-b";

function selfHosted(endpointInput: string): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted",
    endpointInput,
    normalizedEndpoint: sessionAddressOf({ mode: "self_hosted", endpointInput }) ?? "",
    deviceLabel: "Pixel 7",
    setupStatus: "connected",
  };
}

// What a build before the address field stored.
function legacySecrets(overrides: Partial<SyncSecretsRecord> = {}): SyncSecretsRecord {
  const { authSessionBaseURL: _absent, ...record } = createSyncSecretsRecord(
    "Pixel 7",
    NOW,
  ).record;
  return { ...record, authSessionToken: TOKEN_A, ...overrides };
}

function storageHolding(initial: SyncPreferencesRecord) {
  let preferences = initial;
  return createLocalAppStorageMock({
    readSyncPreferencesRecord: async () => preferences,
    writeSyncPreferencesRecord: async (next: SyncPreferencesRecord) => {
      preferences = next;
    },
  });
}

function sessionOf(secrets: SyncSecretsRecord | null) {
  return [secrets?.authSessionToken, secrets?.authSessionBaseURL];
}

function gate() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

function serverB(beforeLogin: Promise<void> = Promise.resolve()) {
  return () =>
    ({
      login: async () => {
        await beforeLogin;
        return {
          ok: true,
          auth: { accountID: "account-b", sessionToken: TOKEN_B, sessionExpiresAt: "" },
        };
      },
      getCapabilities: async () => ({ ok: true, capabilities: {} }),
      attachDevice: async () => ({ ok: true }),
    }) as unknown as SyncAPIClient;
}

function connectToB(
  storage: ReturnType<typeof storageHolding>,
  secretStore: SyncSecretStore,
  beforeLogin?: Promise<void>,
) {
  return connectSyncAccount(
    storage,
    secretStore,
    { ...selfHosted(SERVER_B), setupStatus: "local_ready" },
    { login: "someone", password: "made-up-password" },
    "login",
    NOW,
    serverB(beforeLogin),
  );
}

describe("people stay signed in", () => {
  it.each([
    ["a trailing slash", "https://sync.example.test/"],
    ["other letter case", "HTTPS://Sync.Example.TEST"],
    ["an explicit default port", "https://sync.example.test:443"],
    ["no scheme", "sync.example.test"],
    ["spaces around it", "  https://sync.example.test  "],
  ])("reads the token under an address typed with %s", async (_name, typed) => {
    const plain = "https://sync.example.test";
    for (const [issuedAs, readAs] of [
      [plain, typed],
      [typed, plain],
    ] as const) {
      const secretStore = createSyncSecretStoreMock(legacySecrets());
      await readStoredSyncSession(storageHolding(selfHosted(issuedAs)), secretStore);
      const getCapabilities = jest.fn().mockResolvedValue({ ok: true, capabilities: {} });
      const factory = jest.fn(() => ({ getCapabilities }) as unknown as SyncAPIClient);

      const result = await loadConnectedSyncCapabilities(
        secretStore,
        selfHosted(readAs),
        factory,
      );

      expect(result.ok).toBe(true);
      expect(factory).toHaveBeenCalledWith(plain);
      expect(getCapabilities).toHaveBeenCalledWith(TOKEN_A);
    }
  });

  it.each([
    ["no address", {}],
    ["an address a revert to an earlier build left empty", { authSessionBaseURL: null }],
  ])("adopts the stored address once for a token with %s, offline too", async (_name, address) => {
    const storage = storageHolding(selfHosted(`${SERVER_A}/`));
    const secretStore = createSyncSecretStoreMock(legacySecrets(address));
    const write = jest.spyOn(secretStore, "writeSyncSecrets");
    const before = await secretStore.readSyncSecrets();

    await expect(loadSyncSetupState(storage, secretStore)).resolves.toEqual(
      expect.objectContaining({ hasAuthSession: true }),
    );
    await loadSyncSetupState(storage, secretStore);

    expect(write).toHaveBeenCalledTimes(1);
    expect(await secretStore.readSyncSecrets()).toEqual({
      ...before,
      authSessionBaseURL: SERVER_A,
    });
    const getCapabilities = jest
      .fn()
      .mockResolvedValue({ ok: false, errorCode: "network_failed" });
    await expect(
      loadConnectedSyncCapabilities(
        secretStore,
        selfHosted(SERVER_A),
        () => ({ getCapabilities }) as unknown as SyncAPIClient,
      ),
    ).resolves.toEqual({ ok: false, errorCode: "network_failed" });
    expect(getCapabilities).toHaveBeenCalledWith(TOKEN_A);
    expect(sessionOf(await secretStore.readSyncSecrets())).toEqual([TOKEN_A, SERVER_A]);
  });

  it("keeps a managed session and gives its sync token the managed address", async () => {
    const managed: SyncPreferencesRecord = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "managed",
      setupStatus: "connected",
    };
    const secretStore = createSyncSecretStoreMock(
      legacySecrets({
        managedAuthSessionToken: "made-up-managed",
        managedRefreshToken: "made-up-refresh",
      }),
    );
    const before = await secretStore.readSyncSecrets();

    const state = await loadSyncSetupState(storageHolding(managed), secretStore);

    expect(state.hasAuthSession).toBe(true);
    expect(await secretStore.readSyncSecrets()).toEqual({
      ...before,
      authSessionBaseURL: sessionAddressOf(managed),
    });
    expect(sessionAddressOf(managed)).toBe(MANAGED_SYNC_BASE_URL.replace(/\/$/, ""));
  });

  it("keeps a token without an address when new keys are made for the same server", async () => {
    const storage = storageHolding(selfHosted(SERVER_A));
    const secretStore = createSyncSecretStoreMock(legacySecrets());

    const result = await prepareSyncSetup(storage, secretStore, selfHosted(SERVER_A), NOW);

    expect(result.ok).toBe(true);
    expect(sessionOf(await secretStore.readSyncSecrets())).toEqual([TOKEN_A, SERVER_A]);
  });

  it("shows the session while its address cannot be adopted, and sends the token nowhere", async () => {
    const storage = storageHolding(selfHosted("  "));
    const secretStore = createSyncSecretStoreMock(legacySecrets());

    const state = await loadSyncSetupState(storage, secretStore);

    expect(state.hasAuthSession).toBe(true);
    const secrets = await secretStore.readSyncSecrets();
    expect(sessionOf(secrets)).toEqual([TOKEN_A, undefined]);
    expect(readSessionTokenFor(secrets, SERVER_A)).toBeNull();
    expect(readSessionTokenFor(secrets, null)).toBeNull();
  });

  it("tries the adoption again at the next load after the store refused it", async () => {
    const storage = storageHolding(selfHosted(SERVER_A));
    const secretStore = createSyncSecretStoreMock(legacySecrets());
    const write = jest
      .spyOn(secretStore, "writeSyncSecrets")
      .mockRejectedValue(new Error("keystore unavailable"));

    const refused = await readStoredSyncSession(storage, secretStore);
    expect(sessionOf(refused.secrets)).toEqual([TOKEN_A, undefined]);
    expect(write).toHaveBeenCalledTimes(3);

    write.mockRestore();
    const adopted = await readStoredSyncSession(storage, secretStore);
    expect(sessionOf(adopted.secrets)).toEqual([TOKEN_A, SERVER_A]);
  });
});


describe("the adoption beside a connect to another server", () => {
  it("takes the stored server's address while the connect waits for its answer", async () => {
    const storage = storageHolding(selfHosted(SERVER_A));
    const secretStore = createSyncSecretStoreMock(legacySecrets());
    const login = gate();
    const connecting = connectToB(storage, secretStore, login.opened);

    const during = await readStoredSyncSession(storage, secretStore);
    expect(sessionOf(during.secrets)).toEqual([TOKEN_A, SERVER_A]);

    login.open();
    await expect(connecting).resolves.toEqual(expect.objectContaining({ ok: true }));
    expect(sessionOf(await secretStore.readSyncSecrets())).toEqual([TOKEN_B, SERVER_B]);
  });

  it.each([
    [
      "a sign-in",
      async (storage: ReturnType<typeof storageHolding>, store: SyncSecretStore) => {
        await connectToB(storage, store);
      },
      [TOKEN_B, SERVER_B],
    ],
    [
      "a server change",
      async (storage: ReturnType<typeof storageHolding>, store: SyncSecretStore) => {
        await saveSyncPreferencesDraft(
          storage,
          store,
          selfHosted(SERVER_A),
          selfHosted(SERVER_B),
          true,
          { allowStoredSecretReset: true },
        );
      },
      [undefined, undefined],
    ],
    [
      "a wipe",
      async (_storage: ReturnType<typeof storageHolding>, store: SyncSecretStore) => {
        await runSyncWipe(() => store.clearSyncSecrets());
      },
      [undefined, undefined],
    ],
  ])("never puts the earlier record back over %s that ran during its read", async (
    _name,
    change,
    expected,
  ) => {
    const storage = storageHolding(selfHosted(SERVER_A));
    const secretStore = createSyncSecretStoreMock(legacySecrets());
    const read = secretStore.readSyncSecrets.bind(secretStore);
    const reached = gate();
    const answer = gate();
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementationOnce(async () => {
      const earlier = await read();
      reached.open();
      await answer.opened;
      return earlier;
    });

    const adopting = readStoredSyncSession(storage, secretStore);
    await reached.opened;
    await change(storage, secretStore);
    answer.open();

    expect(sessionOf((await adopting).secrets)).toEqual(expected);
    expect(sessionOf(await secretStore.readSyncSecrets())).toEqual(expected);
  });

  it("waits out a secrets write still under way", async () => {
    const storage = storageHolding(selfHosted(SERVER_A));
    const secretStore = createSyncSecretStoreMock(legacySecrets());
    const write = secretStore.writeSyncSecrets.bind(secretStore);
    const reached = gate();
    const landed = gate();
    jest.spyOn(secretStore, "writeSyncSecrets").mockImplementationOnce(async (record) => {
      reached.open();
      await landed.opened;
      await write(record);
    });
    const connecting = connectToB(storage, secretStore);
    await reached.opened;

    const during = await readStoredSyncSession(storage, secretStore);
    expect(sessionOf(during.secrets)).toEqual([TOKEN_A, undefined]);

    landed.open();
    await connecting;
    expect(sessionOf(await secretStore.readSyncSecrets())).toEqual([TOKEN_B, SERVER_B]);
  });
});

describe("a session of the other mode", () => {
  it.each([
    [
      "an own server is stored and only the cloud's session is held",
      selfHosted(SERVER_A),
      { authSessionToken: null, managedAuthSessionToken: "made-up-managed" },
    ],
    [
      "the cloud is stored and only an own server's session is held",
      { ...createDefaultSyncPreferencesRecord(), setupStatus: "connected" as const },
      { authSessionToken: TOKEN_A, authSessionBaseURL: SERVER_A },
    ],
  ])("reads as not connected when %s, and stays stored", async (_name, preferences, session) => {
    const secretStore = createSyncSecretStoreMock(legacySecrets(session));
    const before = await secretStore.readSyncSecrets();

    const state = await loadSyncSetupState(storageHolding(preferences), secretStore);

    expect(state.hasAuthSession).toBe(false);
    expect(await secretStore.readSyncSecrets()).toEqual(before);
  });
});

describe("a session of another server", () => {
  const boundToB = () =>
    legacySecrets({ authSessionToken: TOKEN_B, authSessionBaseURL: SERVER_B });

  it("reads as not connected at load and stays stored", async () => {
    const secretStore = createSyncSecretStoreMock(boundToB());
    const state = await loadSyncSetupState(storageHolding(selfHosted(SERVER_A)), secretStore);

    expect(state.hasAuthSession).toBe(false);
    expect(sessionOf(await secretStore.readSyncSecrets())).toEqual([TOKEN_B, SERVER_B]);
  });

  it.each([
    ["another server's", boundToB()],
    ["an unknown server's", legacySecrets()],
  ])("wipes nothing on an account deletion that holds %s token", async (_name, secrets) => {
    const storage = storageHolding(selfHosted(SERVER_A));
    const secretStore = createSyncSecretStoreMock(secrets);
    const factory = jest.fn();

    const result = await deleteOvumcyAccount(
      storage,
      secretStore,
      {} as never,
      selfHosted(SERVER_A),
      { currentPassword: "made-up-password" },
      factory,
    );

    expect(result).toEqual({ ok: false, errorCode: "generic" });
    expect(factory).not.toHaveBeenCalled();
    expect(storage.clearAllLocalData).not.toHaveBeenCalled();
    expect(await secretStore.readSyncSecrets()).toEqual(secrets);
  });

  it.each([
    ["the stored preferences name neither server", async () => selfHosted("https://c.example.test")],
    [
      "the stored preferences cannot be read",
      async () => {
        throw new Error("database unavailable");
      },
    ],
  ])("is still dropped by a disconnect when %s, with no request", async (_name, stored) => {
    const storage = createLocalAppStorageMock({ readSyncPreferencesRecord: stored });
    const secretStore = createSyncSecretStoreMock(boundToB());
    const factory = jest.fn();

    const result = await disconnectSyncAccount(
      storage,
      secretStore,
      selfHosted(SERVER_A),
      factory,
    );

    expect(result).toEqual(
      expect.objectContaining({ superseded: false, remoteSignOut: "unconfirmed" }),
    );
    expect(factory).not.toHaveBeenCalled();
    expect(sessionOf(await secretStore.readSyncSecrets())).toEqual([null, null]);
  });

  it("hands out no token for a missing address, one stored as null included", () => {
    expect(readSessionTokenFor(legacySecrets({ authSessionBaseURL: null }), null)).toBeNull();
    expect(readSessionTokenFor(boundToB(), null)).toBeNull();
    expect(readSessionTokenFor(boundToB(), SERVER_B)).toBe(TOKEN_B);
  });

  it("is told apart only when both addresses are known", () => {
    expect(holdsSessionOfOtherServer(boundToB(), SERVER_A)).toBe(true);
    expect(holdsSessionOfOtherServer(boundToB(), SERVER_B)).toBe(false);
    expect(holdsSessionOfOtherServer(boundToB(), null)).toBe(false);
    expect(holdsSessionOfOtherServer(legacySecrets(), SERVER_A)).toBe(false);
    expect(holdsSessionOfOtherServer(null, SERVER_A)).toBe(false);
  });
});

describe("the session token field", () => {
  function listSourceFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        return listSourceFiles(path);
      }
      return /\.(ts|tsx|js|jsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
        ? [path]
        : [];
    });
  }

  it("is named by its own module and the record type alone", () => {
    const repoRoot = join(__dirname, "..", "..");
    const testHelpers = join(repoRoot, "src", "test");
    const naming = ["src", "app"]
      .flatMap((directory) => listSourceFiles(join(repoRoot, directory)))
      .filter((path) => !path.startsWith(testHelpers))
      .filter((path) => /\bauthSession(?:Token|BaseURL)\b/.test(readFileSync(path, "utf8")))
      .map((path) => path.slice(repoRoot.length + 1).replaceAll("\\", "/"));

    expect(naming.sort()).toEqual([
      "src/sync/sync-contract.ts",
      "src/sync/sync-session-token.ts",
    ]);
  });
});
