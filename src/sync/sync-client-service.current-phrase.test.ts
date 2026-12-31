import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import {
  buildLegacySyncPayloadAad,
  buildLegacyV2SyncPayloadAad,
  buildSyncPayloadAad,
  createRecoveryPhrase,
  createSyncSecretsRecord,
  encryptSyncPayload,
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
import * as confirmedPhraseKeys from "./confirmed-phrase-keys";
import type { ManagedCloudAPIClient } from "./managed-cloud-api-client";
import { prepareManagedRecoveryRotationCandidate } from "./managed-recovery-rotation-service";
import { writeNewManagedSession, writeNewSelfHostedSession } from "./managed-session-refresh-service";
import type { SyncAPIClient } from "./sync-api-client";
import { adoptCurrentRecoveryPhrase } from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncBlobRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";
import { bindSessionToken, NO_SESSION_TOKEN } from "./sync-session-token";
import {
  buildSyncSnapshot,
  encodeSyncSnapshot,
  SYNC_SNAPSHOT_SCHEMA_VERSION,
  type SyncSnapshotV5,
} from "./sync-snapshot-service";
import { clearStoredSyncSecrets, readSyncWipeEpoch, runSyncWipe } from "./sync-wipe-epoch";

const NOW = new Date("2026-12-26T10:00:00.000Z");
// The session refresh compares it with the real clock, so it must stay ahead.
const LATER = "2099-01-26T10:00:00.000Z";
const HOME = "https://192.168.1.20:8080";
const CLOUD = "https://sync.ovumcy.cloud";
const FLOOR = NOW.getTime() - 60_000;

type Mode = SyncPreferencesRecord["mode"];
type Call = "session" | "sync session" | "package" | "capabilities" | "backup";

// Deriving a key from a phrase is slow, so every world shares these.
const DEVICE = createSyncSecretsRecord("Pixel 7", NOW).record;
const OTHER_PHONE = createSyncSecretsRecord("Other phone", NOW).record;
const THIRD_PHONE = createSyncSecretsRecord("Third phone", NOW).record;
const PHRASE = createRecoveryPhrase();
const PACKAGES = {
  held: wrapMasterKeyWithRecoveryPhrase(PHRASE, DEVICE.masterKeyHex),
  other: wrapMasterKeyWithRecoveryPhrase(PHRASE, OTHER_PHONE.masterKeyHex),
};

let snapshot: SyncSnapshotV5;
beforeAll(async () => {
  snapshot = await buildSyncSnapshot(createLocalAppStorageMock(), NOW);
});

function sealBackup(
  keyHex: string,
  options: { schemaVersion?: number; generation?: number; aad?: Uint8Array } = {},
): SyncBlobRecord {
  const { schemaVersion = SYNC_SNAPSHOT_SCHEMA_VERSION, generation = FLOOR + 1 } = options;
  const envelope = encryptSyncPayload(
    keyHex,
    encodeSyncSnapshot({ ...snapshot, schemaVersion } as SyncSnapshotV5),
    options.aad ?? buildSyncPayloadAad(schemaVersion, generation),
  );
  const bytes = new TextEncoder().encode(JSON.stringify(envelope));
  return {
    schemaVersion,
    generation,
    checksumSHA256: bytesToHex(sha256(bytes)),
    ciphertextBase64: fromByteArray(bytes),
    ciphertextSize: bytes.length,
    updatedAt: NOW.toISOString(),
  };
}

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
  const record = DEVICE;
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
  const phrase = PHRASE;
  const masterKeyHex = (options.anotherKey ? OTHER_PHONE : DEVICE).masterKeyHex;
  const wrappedKey = options.anotherKey ? PACKAGES.other : PACKAGES.held;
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
      return typeof result === "function" ? result() : result;
    });
  // What the account stores: another key always comes with its backup.
  const server = { wrappedKey, backup: sealBackup(masterKeyHex) as SyncBlobRecord | null };
  const api = {
    getRecoveryKey: answer(
      "package",
      options.noPackage
        ? { ok: false, errorCode: "recovery_package_not_found" }
        : () => ({ ok: true, recoveryKey: server.wrappedKey }),
    ),
    getBlob: answer("backup", () =>
      server.backup
        ? { ok: true, blob: server.backup }
        : { ok: false, errorCode: "blob_not_found" },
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
    server,
    api,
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
  ["managed", "backup"],
  ["self_hosted", "package"],
  ["self_hosted", "capabilities"],
  ["self_hosted", "backup"],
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
  const asked = call === "backup" ? ({ anotherKey: true } as const) : {};
  const confirm = async () => true;

  it("new keys made here stay", async () => {
    const w = world(mode, asked);
    const fresh = createSyncSecretsRecord("Pixel 7", NOW).record;
    w.while(call, () =>
      change(w, { masterKeyHex: fresh.masterKeyHex, wrappedKey: fresh.wrappedKey }),
    );
    expect(await w.adopt(undefined, confirm)).toEqual(superseded);
    expect(await w.held()).toMatchObject({
      masterKeyHex: fresh.masterKeyHex,
      wrappedKey: fresh.wrappedKey,
    });
  });

  it("a phrase changed here stays", async () => {
    const w = world(mode, asked);
    const wrappedKey = wrapMasterKeyWithRecoveryPhrase(
      createRecoveryPhrase(),
      w.initial.masterKeyHex,
    );
    w.while(call, () => change(w, { wrappedKey }));
    expect(await w.adopt(undefined, confirm)).toEqual(superseded);
    expect((await w.held()).wrappedKey).toEqual(wrappedKey);
  });

  it("another sign-in stored meanwhile stays", async () => {
    const w = world(mode, asked);
    const write = mode === "managed" ? writeNewManagedSession : writeNewSelfHostedSession;
    w.while(call, async () => {
      const current = await w.held();
      await write(w.secretStore, current, readSyncWipeEpoch());
    });
    expect(await w.adopt(undefined, confirm)).toEqual(superseded);
    expect((await w.held()).wrappedKey).toEqual(w.initial.wrappedKey);
  });

  it("a wipe leaves nothing behind", async () => {
    const w = world(mode, { ...asked, capabilities: {} });
    w.while(call, () => runSyncWipe(() => clearStoredSyncSecrets(w.secretStore)));
    expect((await w.adopt(undefined, confirm)).ok).toBe(false);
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

describe.each(MODES)("%s: the backup is opened before the key is replaced", (mode) => {
  const failure = (errorCode: string) => ({ ok: false, errorCode });

  // Another key's phrase is typed; the answers and what the device kept.
  async function refusedWith(prepare: (w: World) => unknown) {
    const w = world(mode, { anotherKey: true, capabilities: {} });
    const before = w.readStored();
    await prepare(w);
    const confirm = jest.fn(async () => true);
    const result = await w.adopt(undefined, confirm);
    expect(confirm).not.toHaveBeenCalled();
    expect(await w.held()).toEqual(w.initial);
    expect(w.readStored()).toEqual(before);
    expect(w.storage.replaceAllLocalData).not.toHaveBeenCalled();
    return result;
  }

  it("asks only once the new key opened it", async () => {
    const w = world(mode, { anotherKey: true });
    const confirm = jest.fn(async () => {
      expect(w.calls.filter((call) => call === "backup")).toHaveLength(1);
      return true;
    });
    expect(await w.adopt(undefined, confirm)).toEqual({ ok: true });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect((await w.held()).masterKeyHex).toBe(w.masterKeyHex);
    expect(w.storage.replaceAllLocalData).not.toHaveBeenCalled();
  });

  it("does not download it for a new phrase around the same key", async () => {
    const w = world(mode);
    expect(await w.adopt()).toEqual({ ok: true });
    expect(w.calls).not.toContain("backup");
  });

  it.each([1, 3, SYNC_SNAPSHOT_SCHEMA_VERSION])(
    "refuses a key that does not open a version %i backup",
    async (schemaVersion) => {
      expect(
        await refusedWith((w) => {
          w.server.backup = sealBackup(w.initial.masterKeyHex, { schemaVersion });
        }),
      ).toEqual(failure("backup_key_mismatch"));
    },
  );

  it.each([1, 2, 3])(
    "accepts the right key for a version %i backup only the phone that wrote it can open",
    async (schemaVersion) => {
      const w = world(mode, { anotherKey: true });
      const aad = buildLegacySyncPayloadAad("other-phone");
      w.server.backup = sealBackup(w.masterKeyHex, { schemaVersion, aad });
      const confirm = jest.fn(async () => true);
      expect(await w.adopt(undefined, confirm)).toEqual({ ok: true });
      expect(confirm).toHaveBeenCalledTimes(1);
      expect((await w.held()).masterKeyHex).toBe(w.masterKeyHex);
    },
  );

  it("refuses another key for such a backup as not opening it", async () => {
    expect(
      await refusedWith((w) => {
        w.server.backup = sealBackup(w.initial.masterKeyHex, {
          schemaVersion: 3,
          aad: buildLegacySyncPayloadAad("other-phone"),
        });
      }),
    ).toEqual(failure("backup_key_mismatch"));
  });

  it("opens a backup of the format before generations were sealed", async () => {
    const w = world(mode, { anotherKey: true });
    w.server.backup = sealBackup(w.masterKeyHex, {
      schemaVersion: 3,
      aad: buildLegacyV2SyncPayloadAad(3),
    });
    expect(await w.adopt(undefined, async () => true)).toEqual({ ok: true });
  });

  const damage = (backup: SyncBlobRecord, resum: boolean): SyncBlobRecord => {
    const envelope = JSON.parse(new TextDecoder().decode(toByteArray(backup.ciphertextBase64)));
    const last = envelope.ciphertextHex.slice(-1);
    envelope.ciphertextHex = envelope.ciphertextHex.slice(0, -1) + (last === "0" ? "1" : "0");
    const bytes = new TextEncoder().encode(JSON.stringify(envelope));
    return {
      ...backup,
      ciphertextBase64: fromByteArray(bytes),
      ...(resum ? { checksumSHA256: bytesToHex(sha256(bytes)) } : {}),
    };
  };

  it.each([
    ["one changed on the server", (w: World) => damage(sealBackup(w.masterKeyHex), false)],
    ["one stored damaged", (w: World) => damage(sealBackup(w.masterKeyHex), true)],
    [
      "an old one changed on the server",
      (w: World) =>
        damage(
          sealBackup(w.masterKeyHex, { schemaVersion: 3, aad: buildLegacySyncPayloadAad("x") }),
          false,
        ),
    ],
    [
      "one under another key, changed on the server",
      (w: World) => damage(sealBackup(w.initial.masterKeyHex), false),
    ],
    ["no envelope", (w: World) => ({ ...sealBackup(w.masterKeyHex), ciphertextBase64: "AAAA" })],
    ["no base64", (w: World) => ({ ...sealBackup(w.masterKeyHex), ciphertextBase64: "?" })],
    ["an unusable generation", (w: World) => ({ ...sealBackup(w.masterKeyHex), generation: -1 })],
  ])("calls a damaged backup damaged, not the phrase wrong: %s", async (_name, backup) => {
    expect(
      await refusedWith((w) => {
        w.server.backup = backup(w);
      }),
    ).toEqual(failure("invalid_payload"));
  });

  it("names a backup of a newer app that does not open", async () => {
    expect(
      await refusedWith((w) => {
        w.server.backup = {
          ...sealBackup(w.masterKeyHex),
          schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION + 1,
        };
      }),
    ).toEqual(failure("backup_from_newer_app"));
  });

  it.each([
    [{ ok: false, errorCode: "network_failed" }, failure("network_failed")],
    [{ ok: false, errorCode: "invalid_response" }, failure("generic")],
    [
      { ok: false, errorCode: "server_busy", retryAfterSeconds: 30 },
      { ...failure("server_busy"), retryAfterSeconds: 30 },
    ],
  ])("passes on a failed download: %j", async (answer, expected) => {
    expect(await refusedWith((w) => w.api.getBlob.mockResolvedValueOnce(answer))).toEqual(expected);
  });

  it("asks and replaces the key when the account stores a package but no backup", async () => {
    const w = world(mode, { anotherKey: true });
    w.server.backup = null;
    const confirm = jest.fn(async () => true);
    expect(await w.adopt(undefined, confirm)).toEqual({ ok: true });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect((await w.held()).masterKeyHex).toBe(w.masterKeyHex);
  });

  it("gives no verdict on the phrase when the key was replaced between the two downloads", async () => {
    expect(
      await refusedWith((w) =>
        w.while("backup", async () => {
          w.server.wrappedKey = THIRD_PHONE.wrappedKey;
          w.server.backup = sealBackup(THIRD_PHONE.masterKeyHex);
        }),
      ),
    ).toEqual(failure("backup_changed_meanwhile"));
  });

  type Move = [name: string, move: (w: World) => unknown, errorCode: string];
  it.each<Move>([
    [
      "a newer backup",
      (w) => {
        w.server.backup = sealBackup(w.masterKeyHex, { generation: FLOOR + 2 });
      },
      "backup_changed_meanwhile",
    ],
    [
      "another backup of the same generation",
      (w) => {
        w.server.backup = sealBackup(w.masterKeyHex);
      },
      "backup_changed_meanwhile",
    ],
    [
      "no backup any more",
      (w) => {
        w.server.backup = null;
      },
      "backup_changed_meanwhile",
    ],
    [
      "another key package",
      (w) => {
        w.server.wrappedKey = THIRD_PHONE.wrappedKey;
      },
      "backup_changed_meanwhile",
    ],
    [
      "no key package any more",
      (w) =>
        w.api.getRecoveryKey.mockResolvedValueOnce({
          ok: false,
          errorCode: "recovery_package_not_found",
        }),
      "backup_changed_meanwhile",
    ],
    [
      "a backup that cannot be read again",
      (w) => w.api.getBlob.mockResolvedValueOnce({ ok: false, errorCode: "network_failed" }),
      "network_failed",
    ],
    [
      "a key package that cannot be read again",
      (w) => w.api.getRecoveryKey.mockResolvedValueOnce({ ok: false, errorCode: "server_busy" }),
      "server_busy",
    ],
  ])("stores nothing when the account has %s after the question", async (_name, move, errorCode) => {
    const w = world(mode, { anotherKey: true, capabilities: {} });
    const before = w.readStored();
    expect(
      await w.adopt(undefined, async () => {
        await move(w);
        return true;
      }),
    ).toEqual(failure(errorCode));
    expect(await w.held()).toEqual(w.initial);
    expect(w.readStored()).toEqual(before);
  });

  type Ending = [
    name: string,
    move: (w: World, close: () => void) => unknown,
    errorCode?: "sync_not_prepared",
  ];
  const ENDINGS: Ending[] = [
    ["a sign-out", (w) => change(w, { managedAuthSessionToken: null, ...NO_SESSION_TOKEN })],
    ["new keys", (w) => change(w, { masterKeyHex: THIRD_PHONE.masterKeyHex })],
    ["a closed screen", (_w, close) => close()],
    [
      "a wipe",
      (w) => runSyncWipe(() => clearStoredSyncSecrets(w.secretStore)),
      "sync_not_prepared",
    ],
  ];

  // The backup would be refused for its key; that verdict must not be given.
  it.each(
    ENDINGS.flatMap(([name, move, errorCode]) =>
      (["package", "capabilities", "backup", "second package"] as const).map(
        (request) => [name, request, move, errorCode] as const,
      ),
    ),
  )("gives no verdict and sends nothing more after %s during the %s request", async (...row) => {
    const [, request, move, errorCode = "sign_in_superseded"] = row;
    const w = world(mode, { anotherKey: true });
    w.server.backup = sealBackup(THIRD_PHONE.masterKeyHex);
    let open = true;
    let sent = -1;
    const end = async () => {
      await move(w, () => {
        open = false;
      });
      sent = w.calls.length;
    };
    if (request === "second package") {
      w.while("backup", async () => w.while("package", end));
    } else {
      w.while(request, end);
    }
    const confirm = jest.fn(async () => true);
    expect(await w.adopt(undefined, confirm, () => open)).toEqual(failure(errorCode));
    expect(w.calls).toHaveLength(sent);
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each(ENDINGS)("gives no verdict on a wrong phrase after %s", async (...row) => {
    const [, move, errorCode = "sign_in_superseded"] = row;
    const w = world(mode, { anotherKey: true });
    let open = true;
    w.while("package", async () => {
      await move(w, () => {
        open = false;
      });
    });
    expect(await w.adopt(createRecoveryPhrase(), undefined, () => open)).toEqual(
      failure(errorCode),
    );
  });

  it.each(
    ENDINGS.flatMap(([name, move, errorCode]) =>
      (["backup", "package"] as const).map(
        (request) => [name, request, move, errorCode] as const,
      ),
    ),
  )("sends nothing more after %s while the %s is read again", async (...row) => {
    const [, request, move, errorCode = "sign_in_superseded"] = row;
    const w = world(mode, { anotherKey: true, capabilities: {} });
    const before = w.readStored();
    let open = true;
    let sent = -1;
    const confirm = async () => {
      w.while(request, async () => {
        await move(w, () => {
          open = false;
        });
        w.server.backup = null;
        sent = w.calls.length;
      });
      return true;
    };
    expect(await w.adopt(undefined, confirm, () => open)).toEqual(failure(errorCode));
    expect(w.calls).toHaveLength(sent);
    expect(w.readStored()).toEqual(before);
  });

  it.each(ENDINGS)("sends nothing more after %s during the question", async (...row) => {
    const [, move, errorCode = "sign_in_superseded"] = row;
    const w = world(mode, { anotherKey: true });
    let open = true;
    let sent = -1;
    expect(
      await w.adopt(
        undefined,
        async () => {
          await move(w, () => {
            open = false;
          });
          sent = w.calls.length;
          return true;
        },
        () => open,
      ),
    ).toEqual(failure(errorCode));
    expect(w.calls).toHaveLength(sent);
  });

  it("stores nothing when the account got its first backup after the question", async () => {
    const w = world(mode, { anotherKey: true });
    w.server.backup = null;
    expect(
      await w.adopt(undefined, async () => {
        w.server.backup = sealBackup(w.masterKeyHex);
        return true;
      }),
    ).toEqual(failure("backup_changed_meanwhile"));
    expect(await w.held()).toEqual(w.initial);
  });
});

it("drops the confirmed keys of the phrase it replaces", async () => {
  const w = world("self_hosted");
  const drop = jest.spyOn(confirmedPhraseKeys, "dropConfirmedPhraseKeys");
  expect(await w.adopt()).toEqual({ ok: true });
  expect(drop).toHaveBeenCalledTimes(1);
});

it("asks the cloud for no sync session once the screen was closed", async () => {
  const w = world("managed", { anotherKey: true });
  let open = true;
  w.while("session", async () => {
    open = false;
  });

  expect(await w.adopt(undefined, undefined, () => open)).toEqual({
    ok: false,
    errorCode: "sync_not_prepared",
  });
  expect(w.calls).toEqual(["session"]);
  expect(await w.held()).toEqual(w.initial);
});
