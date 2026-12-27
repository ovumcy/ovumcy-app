import {
  createRecoveryPhrase,
  createSyncSecretsRecord,
  unwrapMasterKeyWithRecoveryPhrase,
  wrapMasterKeyWithRecoveryPhrase,
} from "../security/sync-crypto";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import {
  holdAccountChangeRecoveryPhrase,
  loadAccountChangeRecoveryPhraseState,
  readPendingAccountChangeRecoveryPhrase,
} from "./account-change-recovery-phrase";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import { prepareManagedRecoveryRotationCandidate } from "./managed-recovery-rotation-service";
import { writeNewManagedSession, writeNewSelfHostedSession } from "./managed-session-refresh-service";
import type { SyncAPIClient } from "./sync-api-client";
import { adoptCurrentRecoveryPhrase } from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";
import { bindSessionToken, NO_SESSION_TOKEN } from "./sync-session-token";
import { clearStoredSyncSecrets, readSyncWipeEpoch, runSyncWipe } from "./sync-wipe-epoch";

const NOW = new Date("2026-12-26T10:00:00.000Z");
const LATER = "2027-01-26T10:00:00.000Z";
const HOME = "https://192.168.1.20:8080";
const CLOUD = "https://sync.ovumcy.cloud";
const FLOOR = NOW.getTime() - 60_000;

type Mode = SyncPreferencesRecord["mode"];
type Call = "session" | "sync session" | "package" | "capabilities";

// A signed-in device and its account, whose package was replaced elsewhere.
// `anotherKey`: the package wraps a key the device does not hold.
function world(
  mode: Mode,
  options: {
    anotherKey?: true;
    preferences?: Partial<SyncPreferencesRecord>;
    capabilities?: Record<string, boolean>;
    noKeys?: true;
    noPackage?: true;
    // The cloud still names the account's current phrase, as after a lapse.
    named?: true;
  } = {},
) {
  let stored: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: mode === "managed" ? "" : HOME,
    normalizedEndpoint: mode === "managed" ? CLOUD : HOME,
    deviceLabel: "Pixel 7",
    setupStatus: "connected",
    accountId: "account-1",
    lastRemoteGeneration: FLOOR,
    ...options.preferences,
  };
  const storage = createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn(async () => stored),
    writeSyncPreferencesRecord: jest.fn(async (next: SyncPreferencesRecord, change = {}) => {
      stored = { ...next, ...change };
    }),
  });
  const { record } = createSyncSecretsRecord("Pixel 7", NOW);
  const initial: SyncSecretsRecord = {
    ...record,
    ...(mode === "managed"
      ? {
          managedAuthSessionToken: "made-up-held",
          managedAuthSessionExpiresAt: LATER,
          managedRefreshToken: "made-up-held-refresh",
          managedRefreshTokenExpiresAt: LATER,
          managedSessionTag: "held-tag",
          ...bindSessionToken("made-up-cloud-sync", CLOUD),
        }
      : bindSessionToken("made-up-home-session", HOME)),
  };
  const secretStore = createSyncSecretStoreMock(options.noKeys ? null : initial);
  const phrase = createRecoveryPhrase();
  const masterKeyHex = options.anotherKey
    ? createSyncSecretsRecord("Other phone", NOW).record.masterKeyHex
    : record.masterKeyHex;
  const wrappedKey = wrapMasterKeyWithRecoveryPhrase(phrase, masterKeyHex);
  let during: { call: Call; run: () => Promise<unknown> } | null = null;
  const calls: Call[] = [];
  const answer = (call: Call, result: unknown) =>
    jest.fn(async () => {
      calls.push(call);
      if (during?.call === call) {
        const { run } = during;
        during = null;
        await run();
      }
      return result;
    });
  const api = {
    getRecoveryKey: answer(
      "package",
      options.noPackage
        ? { ok: false, errorCode: "recovery_package_not_found" }
        : { ok: true, recoveryKey: wrappedKey },
    ),
    getCapabilities: answer("capabilities", {
      ok: true,
      capabilities: options.capabilities ?? { atomicRekey: true, blobCreateIfAbsent: true },
    }),
  };
  const managed = {
    getSession: answer("session", {
      ok: true,
      session: { accountID: "account-1", entitlement: { syncAllowed: true } },
    }),
    createSyncSession: answer("sync session", {
      ok: true,
      auth: { accountID: "account-1", sessionToken: "made-up-cloud-sync" },
      recoveryPhraseFingerprintHex: options.named ? wrappedKey.phraseFingerprintHex : null,
    }),
  };
  const held = async () => (await secretStore.readSyncSecrets())!;
  return {
    storage,
    secretStore,
    calls,
    initial,
    phrase,
    masterKeyHex,
    wrappedKey,
    held,
    readStored: () => stored,
    while: (call: Call, run: () => Promise<unknown>) => {
      during = { call, run };
    },
    adopt: (
      typed: string = phrase,
      confirm?: (reason: string) => Promise<boolean>,
      isStillWanted: () => boolean = () => true,
      caller: SyncPreferencesRecord = stored,
    ) =>
      adoptCurrentRecoveryPhrase(
        storage,
        secretStore,
        caller,
        typed,
        isStillWanted,
        confirm ? { confirmAccountKeyReplacement: confirm } : undefined,
        () => api as unknown as SyncAPIClient,
        () => managed as unknown as ManagedCloudAPIClient,
      ),
  };
}
type World = ReturnType<typeof world>;

const MODES = ["managed", "self_hosted"] as const;
const CASES: [Mode, Call][] = [
  ["managed", "session"],
  ["managed", "sync session"],
  ["managed", "package"],
  ["managed", "capabilities"],
  ["self_hosted", "package"],
  ["self_hosted", "capabilities"],
];

const change = async (w: World, fields: Partial<SyncSecretsRecord>) =>
  w.secretStore.writeSyncSecrets({ ...(await w.held()), ...fields });

describe.each(MODES)("%s", (mode) => {
  it("changes only the key and its package, and leaves the preferences alone", async () => {
    const w = world(mode, { anotherKey: true });
    expect(await w.adopt(undefined, async () => true)).toEqual({ ok: true });
    expect(await w.held()).toEqual({
      ...w.initial,
      masterKeyHex: w.masterKeyHex,
      wrappedKey: w.wrappedKey,
    });
    expect(w.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it.each([
    ["", "recovery_phrase_required"],
    ["   ", "recovery_phrase_required"],
    ["twelve words that are none", "invalid_recovery_phrase"],
  ])("refuses %j before any request", async (typed, errorCode) => {
    const w = world(mode);
    expect(await w.adopt(typed)).toEqual({ ok: false, errorCode });
    expect(w.calls).toEqual([]);
  });

  it("refuses a phrase that does not open the account's package", async () => {
    const w = world(mode);
    expect(await w.adopt(createRecoveryPhrase())).toEqual({
      ok: false,
      errorCode: "invalid_recovery_phrase",
    });
    expect(await w.held()).toEqual(w.initial);
  });

  it("says when the account stores no package", async () => {
    const w = world(mode, { noPackage: true });
    expect(await w.adopt()).toEqual({ ok: false, errorCode: "recovery_package_not_found" });
    expect(await w.held()).toEqual(w.initial);
  });

  it("sends nothing without keys, or from a screen showing another connection", async () => {
    const empty = world(mode, { noKeys: true });
    expect(await empty.adopt()).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    const w = world(mode);
    const other = world(mode === "managed" ? "self_hosted" : "managed").readStored();
    expect(await w.adopt(undefined, undefined, undefined, other)).toEqual({
      ok: false,
      errorCode: "connection_replaced",
    });
    expect([...empty.calls, ...w.calls]).toEqual([]);
  });

  it.each([
    ["this account's", "account-1", "same_account"],
    ["no account's", null, "other_account"],
  ])("asks once before %s key is replaced, and never without a guard", async (_name, accountId, reason) => {
    const w = world(mode, { anotherKey: true, preferences: { accountId }, capabilities: {} });
    const before = w.readStored();
    const declined = { ok: false, errorCode: "account_key_replacement_declined" };
    expect(await w.adopt()).toEqual(declined);
    const confirm = jest.fn(async () => false);
    expect(await w.adopt(undefined, confirm)).toEqual(declined);
    expect(confirm.mock.calls).toEqual([[reason]]);
    expect(await w.held()).toEqual(w.initial);
    expect(w.readStored()).toEqual(before);
    expect(await w.adopt(undefined, async () => true)).toEqual({ ok: true });
    expect((await w.held()).masterKeyHex).toBe(w.masterKeyHex);
  });

  it("asks nothing for a new phrase around the same key", async () => {
    const confirm = jest.fn(async () => false);
    for (const accountId of ["account-1", null]) {
      const w = world(mode, { preferences: { accountId } });
      expect(await w.adopt(undefined, confirm)).toEqual({ ok: true });
    }
    expect(confirm).not.toHaveBeenCalled();
  });

  it("stores nothing when the key, the phrase or the sign-in moved on during the confirm", async () => {
    const fresh = createSyncSecretsRecord("Pixel 7", NOW).record;
    const moves: ((w: World) => Promise<unknown>)[] = [
      (w) => change(w, { masterKeyHex: fresh.masterKeyHex, wrappedKey: fresh.wrappedKey }),
      (w) =>
        change(w, {
          wrappedKey: wrapMasterKeyWithRecoveryPhrase(
            createRecoveryPhrase(),
            w.initial.masterKeyHex,
          ),
        }),
      (w) => change(w, { managedAuthSessionToken: null, ...NO_SESSION_TOKEN }),
    ];
    for (const move of moves) {
      const w = world(mode, { anotherKey: true });
      let moved: SyncSecretsRecord | null = null;
      expect(
        await w.adopt(undefined, async () => {
          await move(w);
          moved = await w.held();
          return true;
        }),
      ).toEqual({ ok: false, errorCode: "sign_in_superseded" });
      expect(await w.held()).toEqual(moved);
    }
  });

  it("stores nothing when the screen closes or a wipe lands during the confirm", async () => {
    const unbound = { anotherKey: true, preferences: { accountId: null } } as const;
    let open = true;
    const closed = world(mode, unbound);
    expect(
      await closed.adopt(
        undefined,
        async () => {
          open = false;
          return true;
        },
        () => open,
      ),
    ).toEqual({ ok: false, errorCode: "sign_in_superseded" });
    expect(await closed.held()).toEqual(closed.initial);

    const wiped = world(mode, unbound);
    expect(
      await wiped.adopt(undefined, async () => {
        await runSyncWipe(() => clearStoredSyncSecrets(wiped.secretStore));
        return true;
      }),
    ).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(await wiped.held()).toBeNull();
  });

  it("marks the next upload to ask first on a server without the write precondition", async () => {
    const w = world(mode, { capabilities: {} });
    expect(await w.adopt()).toEqual({ ok: true });
    expect(w.readStored()).toMatchObject({
      probeBeforeUpload: true,
      lastRemoteGeneration: FLOOR,
      accountId: "account-1",
    });
  });

  it("stores no key when that mark cannot be stored", async () => {
    const failing = world(mode, { capabilities: {} });
    jest
      .mocked(failing.storage.updateSyncPreferencesRecord)
      .mockRejectedValueOnce(new Error("storage failed"));
    await expect(failing.adopt()).rejects.toThrow("storage failed");
    expect(await failing.held()).toEqual(failing.initial);

    const moved = world(mode, { capabilities: {} });
    moved.while("capabilities", () =>
      moved.storage.writeSyncPreferencesRecord({ ...moved.readStored(), accountId: "account-2" }),
    );
    expect(await moved.adopt()).toEqual({ ok: false, errorCode: "sign_in_superseded" });
    expect(await moved.held()).toEqual(moved.initial);
    expect(moved.readStored().probeBeforeUpload).toBeUndefined();
  });

  it("drops the phrases that belonged to the replaced package", async () => {
    const w = world(mode);
    await change(w, { recoveryPhraseUnrevealed: true });
    holdAccountChangeRecoveryPhrase("made-up phrase", w.initial.masterKeyHex);
    const candidate = await prepareManagedRecoveryRotationCandidate(w.secretStore);
    expect(await w.adopt()).toEqual({ ok: true });
    expect(await loadAccountChangeRecoveryPhraseState(w.secretStore)).toBe("none");
    expect(await readPendingAccountChangeRecoveryPhrase(w.secretStore)).toBeNull();
    expect(await prepareManagedRecoveryRotationCandidate(w.secretStore)).not.toBe(candidate);
  });
});

describe.each(CASES)("%s: while the %s request runs", (mode, call) => {
  const superseded = { ok: false, errorCode: "sign_in_superseded" };

  it("new keys made here stay", async () => {
    const w = world(mode);
    const fresh = createSyncSecretsRecord("Pixel 7", NOW).record;
    w.while(call, () =>
      change(w, { masterKeyHex: fresh.masterKeyHex, wrappedKey: fresh.wrappedKey }),
    );
    expect(await w.adopt()).toEqual(superseded);
    expect(await w.held()).toMatchObject({
      masterKeyHex: fresh.masterKeyHex,
      wrappedKey: fresh.wrappedKey,
    });
  });

  it("a phrase changed here stays", async () => {
    const w = world(mode);
    const wrappedKey = wrapMasterKeyWithRecoveryPhrase(
      createRecoveryPhrase(),
      w.initial.masterKeyHex,
    );
    w.while(call, () => change(w, { wrappedKey }));
    expect(await w.adopt()).toEqual(superseded);
    expect((await w.held()).wrappedKey).toEqual(wrappedKey);
  });

  it("another sign-in stored meanwhile stays", async () => {
    const w = world(mode);
    const write = mode === "managed" ? writeNewManagedSession : writeNewSelfHostedSession;
    w.while(call, async () => {
      const current = await w.held();
      await write(w.secretStore, current, readSyncWipeEpoch());
    });
    expect(await w.adopt()).toEqual(superseded);
    expect((await w.held()).wrappedKey).toEqual(w.initial.wrappedKey);
  });

  it("a wipe leaves nothing behind", async () => {
    const w = world(mode, { capabilities: {} });
    w.while(call, () => runSyncWipe(() => clearStoredSyncSecrets(w.secretStore)));
    expect((await w.adopt()).ok).toBe(false);
    expect(await w.held()).toBeNull();
    expect(w.storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});

it("wraps the held key under the phrase the cloud names once the account was erased", async () => {
  const w = world("managed", { noPackage: true, named: true });
  expect(await w.adopt(createRecoveryPhrase())).toEqual({
    ok: false,
    errorCode: "invalid_recovery_phrase",
  });
  expect(await w.held()).toEqual(w.initial);

  expect(await w.adopt()).toEqual({ ok: true });
  const { wrappedKey, ...rest } = await w.held();
  const { wrappedKey: _old, ...before } = w.initial;
  expect(rest).toEqual(before);
  expect(unwrapMasterKeyWithRecoveryPhrase(w.phrase, wrappedKey)).toBe(w.initial.masterKeyHex);
});

it.each([
  ["managed", { managedAuthSessionToken: null, ...NO_SESSION_TOKEN }],
  ["self_hosted", NO_SESSION_TOKEN],
] as const)("%s: a sign-out meanwhile gets neither the session nor a key back", async (mode, gone) => {
  const w = world(mode);
  w.while("capabilities", () => change(w, gone));
  expect(await w.adopt()).toEqual({ ok: false, errorCode: "sign_in_superseded" });
  expect(await w.held()).toEqual({ ...w.initial, ...gone });
});

it.each(["package", "capabilities"] as const)(
  "a session renewed during the %s request is kept",
  async (call) => {
    const w = world("managed");
    const renewed = {
      managedAuthSessionToken: "made-up-renewed",
      managedRefreshToken: "made-up-renewed-refresh",
    };
    w.while(call, () => change(w, renewed));
    expect(await w.adopt()).toEqual({ ok: true });
    expect(await w.held()).toEqual({ ...w.initial, ...renewed, wrappedKey: w.wrappedKey });
  },
);
