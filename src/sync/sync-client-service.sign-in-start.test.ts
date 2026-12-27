import {
  createRecoveryPhrase,
  createSyncSecretsRecord,
  wrapMasterKeyWithRecoveryPhrase,
} from "../security/sync-crypto";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import {
  prepareManagedRecoveryRotationCandidate,
  rotateManagedRecoveryPhrase,
} from "./managed-recovery-rotation-service";
import {
  renewRejectedManagedSession,
  writeNewManagedSession,
} from "./managed-session-refresh-service";
import type { SyncAPIClient } from "./sync-api-client";
import {
  connectSyncAccount,
  finalizeSyncRecoveryAfterTOTP,
  finalizeSyncSessionAfterTOTP,
  listSyncDevices,
  recoverSyncAccess,
  runSyncRestore,
  runSyncUpload,
} from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";
import { changeSyncSecretsSince, readSyncSecretsStart } from "./sync-secrets-start";
import { bindSessionToken } from "./sync-session-token";
import { prepareSyncSetup } from "./sync-setup-service";
import { readSyncWipeEpoch, writeSyncSecretsUnlessWiped } from "./sync-wipe-epoch";

const NOW = new Date("2026-12-26T10:00:00.000Z");
const LATER = "2027-01-26T10:00:00.000Z";
const HOME = "https://192.168.1.20:8080";
const CLOUD = "https://sync.ovumcy.cloud";
const CREDENTIALS = { login: "0123-4567-89ab-cdef", password: "made-up password" };

type Mode = SyncPreferencesRecord["mode"];

const cloud: SyncPreferencesRecord = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "managed",
  normalizedEndpoint: CLOUD,
  deviceLabel: "Pixel 7",
  setupStatus: "local_ready",
};
const home: SyncPreferencesRecord = {
  ...cloud,
  mode: "self_hosted",
  endpointInput: HOME,
  normalizedEndpoint: HOME,
};
const setupOf = (mode: Mode) => (mode === "managed" ? cloud : home);

const HELD_SESSION = {
  managedAuthSessionToken: "made-up-held",
  managedAuthSessionExpiresAt: LATER,
  managedRefreshToken: "made-up-held-refresh",
  managedRefreshTokenExpiresAt: LATER,
  managedSessionTag: "held-tag",
};

// One device and both servers. `during` runs while the named request is on its
// way, so its answer reaches the app after it.
function world(
  mode: Mode,
  options: {
    secrets?: SyncSecretsRecord | null;
    preferences?: Partial<SyncPreferencesRecord>;
    accountID?: string;
    twoFactor?: boolean;
  } = {},
) {
  let stored: SyncPreferencesRecord = { ...setupOf(mode), ...options.preferences };
  const storage = createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn(async () => stored),
    writeSyncPreferencesRecord: jest.fn(async (next: SyncPreferencesRecord) => {
      stored = next;
    }),
  });
  const { record } = createSyncSecretsRecord("Pixel 7", NOW);
  const secretStore = createSyncSecretStoreMock(
    options.secrets === undefined ? record : options.secrets,
  );
  const server = createSyncSecretsRecord("Old phone", NOW);
  const calls: string[] = [];
  let during: { call: string; run: () => Promise<unknown> } | null = null;
  const answer = (call: string, result: unknown) =>
    jest.fn(async () => {
      calls.push(call);
      if (during?.call === call) {
        const { run } = during;
        during = null;
        await run();
      }
      return result;
    });
  const auth = {
    accountID: options.accountID ?? "account-1",
    login: "0123456789abcdef",
    sessionToken: "made-up-new",
    sessionExpiresAt: LATER,
    refreshToken: "made-up-new-refresh",
    refreshTokenExpiresAt: LATER,
    entitlement: { syncAllowed: true },
    ...(options.twoFactor
      ? { totpChallenge: { challengeID: "challenge-1", challengeExpiresAt: LATER } }
      : {}),
  };
  const capabilities = { mode, syncEnabled: true, recoverySupported: true };
  const api = {
    login: answer("login", { ok: true, auth }),
    register: answer("login", { ok: true, auth: { ...auth, recoveryCode: "made-up-code" } }),
    getCapabilities: answer("capabilities", { ok: true, capabilities }),
    attachDevice: answer("attach", { ok: true }),
    removeDevice: answer("release", { ok: true }),
    getRecoveryKey: answer("package", { ok: true, recoveryKey: server.record.wrappedKey }),
    putRecoveryKey: answer("put package", { ok: true }),
  };
  const managed = {
    login: answer("login", { ok: true, auth }),
    register: answer("login", { ok: true, auth: { ...auth, recoveryCode: "made-up-code" } }),
    getSession: answer("session", { ok: true, session: auth }),
    createSyncSession: answer("sync session", {
      ok: true,
      auth: { accountID: auth.accountID, sessionToken: "made-up-cloud-sync" },
    }),
  };
  return {
    storage,
    secretStore,
    record,
    server,
    calls,
    api: () => api as unknown as SyncAPIClient,
    managed: () => managed as unknown as ManagedCloudAPIClient,
    readStored: () => stored,
    while: (call: string, run: () => Promise<unknown>) => {
      during = { call, run };
    },
  };
}
type World = ReturnType<typeof world>;

const replaceAccountKey = { confirmAccountKeyReplacement: async () => true };

function connect(w: World, mode: Mode, action: "login" | "register" = "login") {
  return connectSyncAccount(
    w.storage, w.secretStore, w.readStored(), CREDENTIALS, action, NOW, w.api, w.managed,
    replaceAccountKey,
  );
}

function recover(w: World) {
  return recoverSyncAccess(
    w.storage, w.secretStore, w.readStored(), CREDENTIALS, w.server.recoveryPhrase, NOW, w.api,
    w.managed, replaceAccountKey,
  );
}

const session = {
  sessionToken: "made-up-new",
  sessionExpiresAt: LATER,
  refreshToken: "made-up-new-refresh",
  refreshTokenExpiresAt: LATER,
  accountID: "account-1",
};

// `call`: the first request made after the start was taken.
const WRITERS: {
  name: string;
  mode: Mode;
  call: string;
  recovers?: true;
  run: (w: World) => Promise<{ ok: boolean; errorCode?: string }>;
}[] = [
  { name: "cloud sign-in", mode: "managed", call: "login", run: (w) => connect(w, "managed") },
  { name: "own-server sign-in", mode: "self_hosted", call: "login", run: (w) => connect(w, "self_hosted") },
  { name: "cloud registration", mode: "managed", call: "login", run: (w) => connect(w, "managed", "register") },
  { name: "own-server registration", mode: "self_hosted", call: "login", run: (w) => connect(w, "self_hosted", "register") },
  ...(["managed", "self_hosted"] as const).flatMap((mode) => [
    {
      name: `${mode} two-factor finish`,
      mode,
      call: mode === "managed" ? "session" : "capabilities",
      run: async (w: World) => {
        const { start } = await readSyncSecretsStart(w.secretStore);
        return finalizeSyncSessionAfterTOTP(
          w.storage, w.secretStore, w.readStored(), { ...session, start }, w.api, w.managed, NOW,
          replaceAccountKey,
        );
      },
    },
    { name: `${mode} recovery`, mode, call: "login", recovers: true as const, run: recover },
    {
      name: `${mode} recovery's two-factor finish`,
      mode,
      call: mode === "managed" ? "session" : "capabilities",
      recovers: true as const,
      run: async (w: World) => {
        const { start } = await readSyncSecretsStart(w.secretStore);
        return finalizeSyncRecoveryAfterTOTP(
          w.storage, w.secretStore, w.readStored(),
          { ...session, recoveryPhrase: w.server.recoveryPhrase, start }, NOW, w.api, w.managed,
          replaceAccountKey,
        );
      },
    },
  ]),
];

async function writeOver(w: World, fields: (held: SyncSecretsRecord) => Partial<SyncSecretsRecord>) {
  const held = (await w.secretStore.readSyncSecrets()) as SyncSecretsRecord;
  await writeSyncSecretsUnlessWiped(w.secretStore, { ...held, ...fields(held) }, readSyncWipeEpoch());
}

describe.each(WRITERS)("$name with a slow answer", ({ mode, call, recovers, run }) => {
  it("succeeds when nothing changed", async () => {
    const w = world(mode);
    w.while(call, async () => undefined);
    await expect(run(w)).resolves.toMatchObject({ ok: true });
    expect(w.readStored().setupStatus).toBe("connected");
    expect((await w.secretStore.readSyncSecrets())?.masterKeyHex).toBe(
      recovers ? w.server.record.masterKeyHex : w.record.masterKeyHex,
    );
  });

  it("succeeds when a token refresh lands meanwhile", async () => {
    const { record } = createSyncSecretsRecord("Pixel 7", NOW);
    const w = world(mode, { secrets: { ...record, ...HELD_SESSION } });
    w.while(call, () =>
      renewRejectedManagedSession(
        w.secretStore,
        "made-up-held",
        () =>
          ({
            refreshSession: async () => ({
              ok: true,
              auth: {
                accountID: "account-1",
                login: "0123456789abcdef",
                sessionToken: "made-up-renewed",
                sessionExpiresAt: LATER,
                refreshToken: "made-up-renewed-refresh",
                refreshTokenExpiresAt: LATER,
                entitlement: { syncAllowed: true },
              },
            }),
          }) as unknown as ManagedCloudAPIClient,
      ).then((renewed) => {
        expect(renewed).toEqual({ ok: true, sessionToken: "made-up-renewed" });
      }),
    );
    await expect(run(w)).resolves.toMatchObject({ ok: true });
    const held = await w.secretStore.readSyncSecrets();
    if (mode === "managed") {
      expect(held?.managedAuthSessionToken).toBe("made-up-new");
    } else {
      expect(held).toMatchObject({ authSessionToken: "made-up-new", authSessionBaseURL: HOME });
    }
    // An own server's sign-in keeps the renewed pair, never the spent one.
    if (mode === "self_hosted" && !recovers) {
      expect(held).toMatchObject({
        managedAuthSessionToken: "made-up-renewed",
        managedRefreshToken: "made-up-renewed-refresh",
      });
    }
  });

  it("stores nothing when the keys were recreated meanwhile", async () => {
    const w = world(mode);
    let recreated: SyncSecretsRecord | null = null;
    let prepared: SyncPreferencesRecord | null = null;
    w.while(call, async () => {
      await prepareSyncSetup(w.storage, w.secretStore, w.readStored(), NOW);
      recreated = await w.secretStore.readSyncSecrets();
      prepared = w.readStored();
    });
    await expect(run(w)).resolves.toMatchObject({ ok: false, errorCode: "sign_in_superseded" });
    expect(recreated).not.toBeNull();
    expect(await w.secretStore.readSyncSecrets()).toEqual(recreated);
    expect(w.readStored()).toEqual(prepared);
    expect(w.storage.updateManagedBillingCacheRecord).not.toHaveBeenCalled();
    // Refused before the account gets a device or a key package.
    expect(w.calls).not.toContain("attach");
    expect(w.calls).not.toContain("put package");
  });

  it("stores nothing when another sign-in was stored meanwhile", async () => {
    const w = world(mode);
    let other: SyncSecretsRecord | null = null;
    w.while(call, async () => {
      const held = (await w.secretStore.readSyncSecrets()) as SyncSecretsRecord;
      await writeNewManagedSession(w.secretStore, { ...held, ...HELD_SESSION }, readSyncWipeEpoch());
      other = await w.secretStore.readSyncSecrets();
    });
    await expect(run(w)).resolves.toMatchObject({ ok: false, errorCode: "sign_in_superseded" });
    expect(await w.secretStore.readSyncSecrets()).toEqual(other);
    expect(w.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});

describe("a phone without keys", () => {
  it.each(["managed", "self_hosted"] as const)("%s: recovery adopts the account's key", async (mode) => {
    const w = world(mode, { secrets: null });
    await expect(recover(w)).resolves.toMatchObject({ ok: true });
    expect((await w.secretStore.readSyncSecrets())?.masterKeyHex).toBe(w.server.record.masterKeyHex);
  });

  it.each(["managed", "self_hosted"] as const)("%s: a late recovery leaves keys created meanwhile", async (mode) => {
    const w = world(mode, { secrets: null });
    w.while("login", () => prepareSyncSetup(w.storage, w.secretStore, w.readStored(), NOW));
    await expect(recover(w)).resolves.toEqual({ ok: false, errorCode: "sign_in_superseded" });
    expect((await w.secretStore.readSyncSecrets())?.masterKeyHex).not.toBe(
      w.server.record.masterKeyHex,
    );
  });
});

describe("a two-factor sign-in", () => {
  it.each(["managed", "self_hosted"] as const)(
    "%s: is refused when the keys changed between the password and the code",
    async (mode) => {
      const w = world(mode, { twoFactor: true });
      const asked = await connect(w, mode);
      if (!asked.ok || !("totpChallengeRequired" in asked)) {
        throw new Error("no challenge");
      }
      const moved = { ...w.readStored(), deviceLabel: "New keys" };
      await prepareSyncSetup(w.storage, w.secretStore, moved, NOW);
      const prepared = w.readStored();

      await expect(
        finalizeSyncSessionAfterTOTP(
          w.storage, w.secretStore, asked.preferences, { ...session, start: asked.start }, w.api,
          w.managed, NOW,
        ),
      ).resolves.toEqual({ ok: false, errorCode: "sign_in_superseded" });
      expect(w.readStored()).toEqual(prepared);
    },
  );

  it.each(["managed", "self_hosted"] as const)(
    "%s: a recovery is refused when keys were created between the password and the code",
    async (mode) => {
      const w = world(mode, { twoFactor: true, secrets: null });
      const asked = await recover(w);
      if (!asked.ok || !("totpChallengeRequired" in asked)) {
        throw new Error("no challenge");
      }
      await prepareSyncSetup(w.storage, w.secretStore, w.readStored(), NOW);
      const created = await w.secretStore.readSyncSecrets();

      await expect(
        finalizeSyncRecoveryAfterTOTP(
          w.storage, w.secretStore, setupOf(mode),
          { ...session, recoveryPhrase: w.server.recoveryPhrase, start: asked.start }, NOW, w.api,
          w.managed,
        ),
      ).resolves.toEqual({ ok: false, errorCode: "sign_in_superseded" });
      expect(await w.secretStore.readSyncSecrets()).toEqual(created);
    },
  );
});

describe("an own server that already attached the device", () => {
  const OWN = WRITERS.filter(({ mode }) => mode === "self_hosted");

  it.each(OWN)("$name: frees the device when the keys changed during the attach", async ({ run }) => {
    const w = world("self_hosted");
    w.while("attach", () => prepareSyncSetup(w.storage, w.secretStore, w.readStored(), NOW));
    await expect(run(w)).resolves.toMatchObject({ ok: false, errorCode: "sign_in_superseded" });
    expect(w.calls).toContain("release");
    // No key package of the replaced key reaches a new account.
    expect(w.calls).not.toContain("put package");
  });

  it("keeps the device when the sign-in that came first uses it too", async () => {
    const w = world("self_hosted");
    w.while("attach", async () => {
      await connect(w, "self_hosted");
    });
    await expect(connect(w, "self_hosted")).resolves.toEqual({
      ok: false,
      errorCode: "sign_in_superseded",
    });
    expect(w.calls).not.toContain("release");
    expect(w.readStored().setupStatus).toBe("connected");
  });

  it("waits for the write of the sign-in that came first before it judges the device", async () => {
    const w = world("self_hosted");
    const write = w.secretStore.writeSyncSecrets.bind(w.secretStore);
    let land: (() => void) | null = null;
    jest.spyOn(w.secretStore, "writeSyncSecrets").mockImplementationOnce(async (next) => {
      await new Promise<void>((resolve) => (land = resolve));
      await write(next);
    });
    const ticks = () => new Promise((resolve) => setTimeout(resolve, 10));
    let first: Promise<unknown> = Promise.resolve();
    w.while("attach", async () => {
      first = connect(w, "self_hosted");
      await ticks();
    });
    const late = connect(w, "self_hosted", "register");
    await ticks();
    await ticks();
    expect(land).not.toBeNull();
    (land as unknown as () => void)();
    await expect(late).resolves.toMatchObject({ ok: false, errorCode: "sign_in_superseded" });
    await expect(first).resolves.toMatchObject({ ok: true });
    expect(w.calls).not.toContain("release");
  });

  it("frees the device when the sign-in that came first is to the cloud", async () => {
    const w = world("self_hosted");
    w.while("attach", () =>
      connectSyncAccount(
        w.storage, w.secretStore, cloud, CREDENTIALS, "login", NOW, w.api, w.managed,
      ),
    );
    await expect(connect(w, "self_hosted")).resolves.toEqual({
      ok: false,
      errorCode: "sign_in_superseded",
    });
    expect(w.calls).toContain("release");
    expect(w.readStored().mode).toBe("managed");
  });

  it("hands the recovery code of a refused registration back", async () => {
    const w = world("self_hosted");
    w.while("attach", () => prepareSyncSetup(w.storage, w.secretStore, w.readStored(), NOW));
    await expect(connect(w, "self_hosted", "register")).resolves.toEqual({
      ok: false,
      errorCode: "sign_in_superseded",
      recoveryCode: "made-up-code",
    });
  });

  it("frees the device a cloud recovery attached before the keys changed", async () => {
    const w = world("managed");
    w.while("attach", () => prepareSyncSetup(w.storage, w.secretStore, w.readStored(), NOW));
    await expect(recover(w)).resolves.toEqual({ ok: false, errorCode: "sign_in_superseded" });
    expect(w.calls).toContain("release");
  });
});

describe("what a sign-in writes", () => {
  it.each(["managed", "self_hosted"] as const)(
    "%s: keeps a phrase rotation and a rename that landed meanwhile",
    async (mode) => {
      const w = world(mode);
      const rotated = wrapMasterKeyWithRecoveryPhrase(createRecoveryPhrase(), w.record.masterKeyHex);
      w.while("login", async () => {
        await writeOver(w, (held) => ({
          wrappedKey: rotated,
          device: { ...held.device, deviceLabel: "Renamed" },
        }));
        await w.storage.writeSyncPreferencesRecord({ ...w.readStored(), deviceLabel: "Renamed" });
      });
      const result = await connect(w, mode);
      expect(result).toMatchObject({ ok: true, preferences: { deviceLabel: "Renamed" } });
      expect(w.readStored().deviceLabel).toBe("Renamed");
      expect(await w.secretStore.readSyncSecrets()).toMatchObject({
        wrappedKey: rotated,
        device: { ...w.record.device, deviceLabel: "Renamed" },
      });
    },
  );

  it.each(["managed", "self_hosted"] as const)(
    "%s: an account change replaces the key and device, and keeps every other field",
    async (mode) => {
      const { record } = createSyncSecretsRecord("Pixel 7", NOW);
      const before = {
        ...record,
        ...HELD_SESSION,
        managedRefreshRetryKey: "made-up-retry",
        managedRefreshRetryKeyCreatedAt: NOW.toISOString(),
      };
      const w = world(mode, {
        secrets: before,
        preferences: { accountId: "account-0" },
      });
      await expect(connect(w, mode)).resolves.toMatchObject({ ok: true, accountKeyReset: true });

      const after = (await w.secretStore.readSyncSecrets()) as SyncSecretsRecord;
      expect(after.masterKeyHex).not.toBe(before.masterKeyHex);
      expect(after.wrappedKey).not.toEqual(before.wrappedKey);
      expect(after.deviceSecretHex).not.toBe(before.deviceSecretHex);
      expect(after.device.deviceID).not.toBe(before.device.deviceID);
      const { masterKeyHex, wrappedKey, device, ...rest } = after;
      const { masterKeyHex: _key, wrappedKey: _package, device: _device, ...restBefore } = before;
      if (mode === "self_hosted") {
        expect(rest).toEqual({
          ...restBefore,
          authSessionToken: "made-up-new",
          authSessionBaseURL: HOME,
          deviceSecretHex: after.deviceSecretHex,
          recoveryPhraseUnrevealed: true,
        });
      } else {
        const {
          managedRefreshRetryKey: _retry,
          managedRefreshRetryKeyCreatedAt: _retryAt,
          ...withoutRetry
        } = restBefore;
        expect(rest).toEqual({
          ...withoutRetry,
          managedAuthSessionToken: "made-up-new",
          managedRefreshToken: "made-up-new-refresh",
          managedSessionTag: expect.any(String),
          deviceSecretHex: after.deviceSecretHex,
          recoveryPhraseUnrevealed: true,
        });
        expect(rest.managedSessionTag).not.toBe("held-tag");
      }
      expect([masterKeyHex, wrappedKey, device.deviceLabel]).toEqual([
        expect.any(String),
        expect.any(Object),
        "Pixel 7",
      ]);
    },
  );

  it("refuses the first of two sign-ins to different accounts when it finishes last", async () => {
    const w = world("managed", { accountID: "account-a" });
    const second = world("managed", { accountID: "account-b" });
    w.while("login", () =>
      connectSyncAccount(
        w.storage, w.secretStore, w.readStored(), CREDENTIALS, "login", NOW, second.api,
        second.managed,
      ),
    );
    await expect(connect(w, "managed")).resolves.toEqual({
      ok: false,
      errorCode: "sign_in_superseded",
    });
    expect(w.readStored().accountId).toBe("account-b");
  });

  it("ends the consent of a connection the sign-in replaces", async () => {
    const given = { revision: "1", givenAt: NOW.toISOString() };
    const w = world("self_hosted", {
      preferences: { dataSharingConsent: { self_hosted_sync: given, managed_sync: given } },
    });
    await connectSyncAccount(
      w.storage, w.secretStore, cloud, CREDENTIALS, "login", NOW, w.api, w.managed,
    );
    expect(w.storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "managed" }),
      expect.objectContaining({ dataSharingConsent: { managed_sync: given } }),
    );
  });
});

describe("a cloud call while the own server's token holds the slot", () => {
  const HOME_SESSION = { authSessionToken: "made-up-home", authSessionBaseURL: HOME };
  const bothSessions = () => ({
    ...createSyncSecretsRecord("Pixel 7", NOW).record,
    ...HOME_SESSION,
    ...HELD_SESSION,
  });

  it.each([
    ["a plan without sync", false],
    ["a minted cloud token", true],
  ])("%s leaves it", async (_name, syncAllowed) => {
    const w = world("managed", { secrets: bothSessions() });
    const tokens: string[] = [];
    await listSyncDevices(
      w.secretStore,
      cloud,
      () =>
        ({
          listDevices: async (token: string) => {
            tokens.push(token);
            return { ok: true, devices: [] };
          },
        }) as unknown as SyncAPIClient,
      () =>
        ({
          getSession: async () => ({
            ok: true,
            session: { accountID: "account-1", entitlement: { syncAllowed } },
          }),
          createSyncSession: async () => ({
            ok: true,
            auth: { accountID: "account-1", sessionToken: "made-up-cloud-sync" },
          }),
        }) as unknown as ManagedCloudAPIClient,
    );
    expect(await w.secretStore.readSyncSecrets()).toMatchObject({ ...HOME_SESSION, ...HELD_SESSION });
    expect(tokens).toEqual(syncAllowed ? ["made-up-cloud-sync"] : []);
  });

  it("a phrase rotation that provisions the sync account leaves it", async () => {
    const w = world("managed", { secrets: bothSessions() });
    await prepareManagedRecoveryRotationCandidate(w.secretStore);
    let sends = 0;
    const result = await rotateManagedRecoveryPhrase(
      w.secretStore,
      { currentPassword: "made-up password" },
      NOW,
      () =>
        ({
          replaceRecoveryKey: async () => {
            sends += 1;
            return sends === 1
              ? { ok: false, errorCode: "sync_account_not_found" }
              : { ok: true };
          },
          createSyncSession: async () => ({
            ok: true,
            auth: { accountID: "account-1", sessionToken: "made-up-cloud-sync" },
          }),
        }) as unknown as ManagedCloudAPIClient,
    );
    expect(result.ok).toBe(true);
    expect(await w.secretStore.readSyncSecrets()).toMatchObject(HOME_SESSION);
  });

  it("a backup or a restore from the replaced screen sends nothing and ends no session", async () => {
    const w = world("self_hosted", { secrets: bothSessions() });
    const before = await w.secretStore.readSyncSecrets();
    const refused = { ok: false, errorCode: "connection_replaced" };
    await expect(
      runSyncUpload(w.storage, w.secretStore, cloud, NOW, w.api, w.managed),
    ).resolves.toEqual(refused);
    await expect(
      runSyncRestore(w.storage, w.secretStore, cloud, w.api, w.managed),
    ).resolves.toEqual(refused);
    expect(w.calls).toEqual([]);
    expect(await w.secretStore.readSyncSecrets()).toEqual(before);
  });
});

describe("new keys from a screen that shows no session", () => {
  it("are refused while the device holds the stored connection's session", async () => {
    const { record } = createSyncSecretsRecord("Pixel 7", NOW);
    const w = world("managed", { secrets: { ...record, ...HELD_SESSION } });
    const before = await w.secretStore.readSyncSecrets();
    await expect(
      prepareSyncSetup(w.storage, w.secretStore, home, NOW, false),
    ).resolves.toEqual({ ok: false, errorCode: "connection_replaced" });
    expect(await w.secretStore.readSyncSecrets()).toEqual(before);
    expect(w.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("are created when only another connection's session is held", async () => {
    const { record } = createSyncSecretsRecord("Pixel 7", NOW);
    const w = world("self_hosted", { secrets: { ...record, ...HELD_SESSION } });
    await expect(
      prepareSyncSetup(w.storage, w.secretStore, home, NOW, false),
    ).resolves.toMatchObject({ ok: true });
  });
});

describe("changeSyncSecretsSince", () => {
  it("waits for a write that is running and changes the record it leaves", async () => {
    const { record } = createSyncSecretsRecord("Pixel 7", NOW);
    const secretStore = createSyncSecretStoreMock(record);
    const { start } = await readSyncSecretsStart(secretStore);
    const write = secretStore.writeSyncSecrets.bind(secretStore);
    let land: () => void = () => undefined;
    jest.spyOn(secretStore, "writeSyncSecrets").mockImplementationOnce(async (next) => {
      await new Promise<void>((resolve) => (land = resolve));
      await write(next);
    });
    const renewal = writeSyncSecretsUnlessWiped(
      secretStore,
      { ...record, managedRefreshToken: "made-up-renewed-refresh" },
      start.wipeEpoch,
    );
    const change = jest.fn((held: SyncSecretsRecord | null) => ({
      ...(held as SyncSecretsRecord),
      ...bindSessionToken("made-up-new", HOME),
    }));
    const changed = changeSyncSecretsSince(secretStore, start, change);
    await Promise.resolve();
    expect(change).not.toHaveBeenCalled();
    land();
    await renewal;
    await expect(changed).resolves.toBeNull();
    expect(await secretStore.readSyncSecrets()).toMatchObject({
      managedRefreshToken: "made-up-renewed-refresh",
      authSessionToken: "made-up-new",
    });
  });

  it("reads again when a write landed during its read", async () => {
    const { record } = createSyncSecretsRecord("Pixel 7", NOW);
    const secretStore = createSyncSecretStoreMock(record);
    const { start } = await readSyncSecretsStart(secretStore);
    jest.spyOn(secretStore, "readSyncSecrets").mockImplementationOnce(async () => {
      await writeSyncSecretsUnlessWiped(
        secretStore,
        { ...record, managedRefreshToken: "made-up-renewed-refresh" },
        start.wipeEpoch,
      );
      return record;
    });
    await expect(
      changeSyncSecretsSince(secretStore, start, (held) => ({
        ...(held as SyncSecretsRecord),
        ...bindSessionToken("made-up-new", HOME),
      })),
    ).resolves.toBeNull();
    expect(await secretStore.readSyncSecrets()).toMatchObject({
      managedRefreshToken: "made-up-renewed-refresh",
      authSessionToken: "made-up-new",
    });
  });
});
