import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createDeviceKeyStore, type DeviceKeyStoreBackend } from "../security/device-key-store";
import {
  openEpochDelivery,
  sealEpochDelivery,
} from "../security/protocol-v2-key-delivery";
import type { VerifiedRegistry } from "../security/protocol-v2-registry";
import {
  type BuiltEntry,
  changePhrase,
  createRegistry,
  joinRegistry,
  removeDevices,
  renameDevice,
} from "../security/protocol-v2-registry-builder";
import {
  acceptRegistry,
  acceptRegistryWithPhrase,
  type RegistryAnchor,
} from "../security/protocol-v2-registry-trust";
import type { SignedObject } from "../security/protocol-v2-signed-object";
import {
  type ExpectedServerState,
  LOST_DIARY_HEAD,
  NO_REGISTRY_TRUST,
  type PendingEntry,
  type RegistryTrust,
} from "../security/registry-trust-record";
import { clearAllLocalSettingsData } from "../services/settings-danger-zone-service";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { createNodeSqliteStorage } from "../test/create-node-sqlite-storage";
import {
  built,
  expectedFor,
  laptop,
  otherPhrase,
  phone,
  phrase,
  signedEntries,
  tablet,
  twoDevices,
} from "../test/registry-fixture";
import {
  createInMemorySecureStoreBackend,
  createWipeScopeSecretStoresMock,
} from "../test/secure-store-inventory";
import { finishLocalAccountDeletion } from "./account-deletion-service";
import { clearDeviceRegistry } from "./device-registry-clear";
import {
  type DeviceRegistryState,
  type DeviceRegistryStores,
  leaveDeviceRegistry,
  loadDeviceRegistry,
  resumePendingEntry,
  saveDeviceRegistry,
  saveEpochKey,
  savePackageTrace,
  savePendingEntry,
} from "./device-registry-state";
import type { PhraseNote, SyncBlobRecord } from "./sync-contract";
import { readSyncWipeEpoch, runSyncWipe } from "./sync-wipe-epoch";

const { first, second } = twoDevices();
const third = built(
  renameDevice({
    registry: second.registry,
    signer: phone,
    deviceID: phone.deviceID,
    label: "Renamed",
    epochKey: second.epochKey,
  }),
);
const removal = built(
  removeDevices({
    registry: third.registry,
    signer: phone,
    deviceIDs: [tablet.deviceID],
    epochKey: third.epochKey,
  }),
);
const startedOver = createRegistry({ device: phone, label: "Phone", recovery: otherPhrase });

const writer = () => ({ device: phone, wipeEpoch: readSyncWipeEpoch() });
const entryOf = ({ newest }: VerifiedRegistry) => ({ seq: newest.body.seq, hash: newest.hash });
const trusting = ({ registry, epochKey }: BuiltEntry) => ({
  ...NO_REGISTRY_TRUST,
  trusted: entryOf(registry),
  epochKey,
});
/** The database has no chain for it: the diary may be gone too. */
const withoutDiary = (trust: RegistryTrust) => ({ ...trust, diaryHead: LOST_DIARY_HEAD });
const renamed = (from: BuiltEntry, label: string) =>
  built(
    renameDevice({
      registry: from.registry,
      signer: phone,
      deviceID: phone.deviceID,
      label,
      epochKey: from.epochKey,
    }),
  );

function memoryStorage() {
  let entries: SignedObject[] = [];
  let pending: SignedObject | null = null;
  let givenUp: SyncBlobRecord | null = null;
  return {
    readPhraseNote: jest.fn(async (): Promise<PhraseNote | null> => null),
    writePhraseNote: jest.fn(async (_: PhraseNote | null, isCurrent: () => boolean) => isCurrent()),
    readGivenUpBackup: jest.fn(async () => givenUp),
    writeGivenUpBackup: jest.fn(
      async (next: SyncBlobRecord | null, isCurrent: () => boolean) => {
        if (!isCurrent()) {
          return false;
        }
        givenUp = next;
        return true;
      },
    ),
    readPendingRegistryEntry: jest.fn(async () => pending),
    writePendingRegistryEntry: jest.fn(
      async (next: SignedObject | null, isCurrent: () => boolean) => {
        if (!isCurrent()) {
          return false;
        }
        pending = next;
        return true;
      },
    ),
    readDeviceRegistryEntries: jest.fn(async () => [...entries]),
    writeDeviceRegistryEntries: jest.fn(
      async (next: readonly (typeof entries)[number][], isCurrent: () => boolean) => {
        if (!isCurrent()) {
          return false;
        }
        entries = [...next];
        return true;
      },
    ),
  };
}

/** This phone, with its keys stored. */
async function setUp(
  storage: DeviceRegistryStores["storage"] = memoryStorage(),
  changeBackend: (backend: DeviceKeyStoreBackend) => DeviceKeyStoreBackend = (same) => same,
) {
  const backend = createInMemorySecureStoreBackend();
  const { deviceID, keys } = phone;
  await createDeviceKeyStore(backend).addDeviceKeySeeds(
    { deviceID, signingSeed: keys.signingSeed, kemSeed: keys.kemSeed },
    readSyncWipeEpoch(),
  );
  const stores = { keyStore: createDeviceKeyStore(changeBackend(backend)), storage };
  return { backend, stores };
}

/**
 * As a phone does before it sends the entry; a start-over takes the place of
 * `replaced`, to which the person has agreed.
 */
const send = (
  stores: DeviceRegistryStores,
  entry: BuiltEntry,
  replaced: BuiltEntry | null = null,
  generation = 0,
  waitingAtRead: PendingEntry | null = null,
) => {
  const agreed = expectedFor(entry, replaced, generation);
  return savePendingEntry(stores, writer(), entry, agreed, { waitingAtRead, agreed });
};

/** The record a phone holds before it reads the list. */
const waitingIn = async (stores: DeviceRegistryStores) =>
  (await loadJoined(stores)).anchor.trust.pending;

/** A list of the laptop's own, under another scope. */
const elsewhere = createRegistry({ device: laptop, label: "Laptop", recovery: phrase });
const joining = ({ registry, epochKey }: BuiltEntry) =>
  built(
    joinRegistry({
      registry,
      device: phone,
      label: "Phone",
      recovery: phrase,
      removeDeviceIDs: [],
      epochKey,
    }),
  );
function acceptedByPhrase({ registry }: BuiltEntry): VerifiedRegistry {
  const accepted = acceptRegistryWithPhrase(signedEntries(registry), phrase);
  if (!accepted.ok) {
    throw new Error(accepted.reason);
  }
  return accepted.registry;
}

/** As a phone that sent the entry, got the answer and stored it. */
async function store(
  stores: DeviceRegistryStores,
  entry: BuiltEntry,
  waitingAtRead: PendingEntry | null = null,
): Promise<void> {
  await expect(send(stores, entry, null, 0, waitingAtRead)).resolves.toMatchObject({
    status: "saved",
  });
  await expect(saveDeviceRegistry(stores, writer(), entry.registry)).resolves.toEqual({
    status: "saved",
    trust: trusting(entry),
  });
  await expect(stores.storage.readPendingRegistryEntry()).resolves.toBeNull();
}

async function loadJoined(stores: DeviceRegistryStores) {
  const state = await loadDeviceRegistry(stores);
  if (!("anchor" in state)) {
    throw new Error(state.status);
  }
  return state;
}

function summary(state: DeviceRegistryState) {
  return "anchor" in state
    ? {
        status: state.status,
        length: state.anchor.registry?.entries.length ?? null,
        trust: state.anchor.trust,
      }
    : state;
}

describe("the device registry of this device", () => {
  it("is not joined before anything was sent or accepted", async () => {
    const { stores } = await setUp();
    const state = await loadDeviceRegistry(stores);
    expect(state).toEqual({
      status: "not_joined",
      device: phone,
      anchor: { trust: NO_REGISTRY_TRUST, registry: null },
      pendingEntry: null,
    });
    expect(stores.storage.readDeviceRegistryEntries).not.toHaveBeenCalled();
  });

  it("comes back after a restart as it was saved", async () => {
    const { backend, stores } = await setUp();
    await store(stores, first);
    await store(stores, second);
    await store(stores, removal);

    const restarted = { ...stores, keyStore: createDeviceKeyStore(backend) };
    const state = await loadDeviceRegistry(restarted);
    expect(summary(state)).toEqual({ status: "ready", length: 4, trust: trusting(removal) });
    expect("device" in state && state.device).toEqual(phone);
  });

  it.each([
    ["absent", null],
    ["damaged", "{"],
    ["unsupported", '{"format":2}'],
  ])("is not read without keys: %s", async (status, value) => {
    const backend = createInMemorySecureStoreBackend();
    if (value !== null) {
      await backend.setItem("ovumcy.device-keys-v2", value);
    }
    const stores = { keyStore: createDeviceKeyStore(backend), storage: memoryStorage() };
    // The chain is there, as after keys were cleared without it.
    await stores.storage.writeDeviceRegistryEntries(
      signedEntries(second.registry),
      () => true,
    );

    await expect(loadDeviceRegistry(stores)).resolves.toEqual({ status });
    await expect(saveDeviceRegistry(stores, writer(), third.registry)).resolves.toEqual({
      status,
    });
    await expect(stores.storage.readDeviceRegistryEntries()).resolves.toHaveLength(2);
  });

  it("takes nothing from a chain that was left behind by other keys", async () => {
    const { stores } = await setUp();
    await stores.storage.writeDeviceRegistryEntries(signedEntries(second.registry), () => true);
    expect(summary(await loadDeviceRegistry(stores))).toEqual({
      status: "not_joined",
      length: null,
      trust: NO_REGISTRY_TRUST,
    });
  });

  it("saves nothing for the keys of another device id", async () => {
    const { stores } = await setUp();
    const other = { ...writer(), device: laptop };
    const refused = { status: "other_device" };
    await expect(saveDeviceRegistry(stores, other, second.registry)).resolves.toEqual(refused);
    await expect(
      savePendingEntry(stores, other, second, expectedFor(second)),
    ).resolves.toEqual(refused);
    await expect(saveEpochKey(stores, other, second.registry, second.epochKey)).resolves.toEqual(
      refused,
    );
    expect(stores.storage.writeDeviceRegistryEntries).not.toHaveBeenCalled();
    expect(stores.storage.writePendingRegistryEntry).not.toHaveBeenCalled();
  });

  it("writes nothing again when nothing changed", async () => {
    const { backend, stores } = await setUp();
    await store(stores, second);
    const setItem = jest.spyOn(backend, "setItem");
    jest.mocked(stores.storage.writeDeviceRegistryEntries).mockClear();

    await expect(saveDeviceRegistry(stores, writer(), second.registry)).resolves.toEqual({
      status: "saved",
      trust: trusting(second),
    });
    expect(setItem).not.toHaveBeenCalled();
    expect(stores.storage.writeDeviceRegistryEntries).not.toHaveBeenCalled();
  });

  it("takes the key of a new epoch from its delivery, for the entry it trusts alone", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    // The tablet changed the phrase: the phone reads the list, then its delivery.
    const changed = built(
      changePhrase({
        registry: third.registry,
        signer: tablet,
        newPhrase: otherPhrase,
        epochKey: third.epochKey,
      }),
    );
    await expect(saveDeviceRegistry(stores, writer(), changed.registry)).resolves.toEqual({
      status: "saved",
      // The key of the epoch before stays until this one's is stored.
      trust: { ...trusting(third), trusted: entryOf(changed.registry) },
    });
    const delivery = sealEpochDelivery({ ...changed, sender: tablet }, phone.deviceID);
    const opened = openEpochDelivery(delivery, changed.registry, phone);
    if (!opened.ok) {
      throw new Error(opened.reason);
    }

    await expect(
      saveEpochKey(stores, writer(), third.registry, third.epochKey),
    ).resolves.toEqual({ status: "outdated" });
    await expect(
      saveEpochKey(stores, writer(), changed.registry, third.epochKey),
    ).resolves.toEqual({ status: "outdated" });
    // With the key it is stored that this device owes a recovery package of its own.
    const due = { ...trusting(changed), packageTrace: { step: "due", replaced: null } };
    await expect(
      saveEpochKey(stores, writer(), changed.registry, opened.epochKey),
    ).resolves.toEqual({ status: "saved", trust: due });

    // A key the list does not commit to replaces nothing.
    const other = { ...opened.epochKey, key: new Uint8Array(32).fill(7) };
    await expect(saveEpochKey(stores, writer(), changed.registry, other)).resolves.toEqual({
      status: "outdated",
    });
    expect(summary(await loadDeviceRegistry(stores))).toMatchObject({ trust: due });
  });

  it("stores what was done about the recovery package for the entry it trusts alone", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    const packageTrace = { step: "sent", replaced: "07".repeat(32) } as const;
    await expect(
      savePackageTrace(stores, writer(), second.registry, packageTrace),
    ).resolves.toEqual({ status: "outdated" });
    await expect(
      savePackageTrace(stores, writer(), third.registry, packageTrace),
    ).resolves.toEqual({ status: "saved", trust: { ...trusting(third), packageTrace } });
  });
});

describe("two flows at once", () => {
  it("never leave an entry pending that was built on a list the device has moved past", async () => {
    const { stores } = await setUp();
    await store(stores, removal);
    await expect(send(stores, third)).resolves.toEqual({ status: "outdated" });
    expect(summary(await loadDeviceRegistry(stores))).toMatchObject({
      trust: trusting(removal),
    });
  });

  it("never move the trusted entry back", async () => {
    const { stores } = await setUp();
    await store(stores, second);
    const results = await Promise.all([
      saveDeviceRegistry(stores, writer(), removal.registry),
      saveDeviceRegistry(stores, writer(), third.registry),
    ]);
    expect(results.map(({ status }) => status)).toEqual(["saved", "outdated"]);
    expect(summary(await loadDeviceRegistry(stores))).toMatchObject({
      status: "ready",
      length: 4,
      trust: { trusted: entryOf(removal.registry) },
    });
  });

  it("never leave an entry pending when the list moved on while it was written", async () => {
    const storage = memoryStorage();
    const { stores } = await setUp(storage);
    await store(stores, third);
    const moved = trusting(renamed(third, "Moved on"));
    const write = storage.writePendingRegistryEntry.getMockImplementation()!;
    storage.writePendingRegistryEntry.mockImplementationOnce(async (...input) => {
      await stores.keyStore.updateRegistryTrust(phone.deviceID, () => moved, readSyncWipeEpoch());
      return write(...input);
    });
    await expect(send(stores, removal)).resolves.toEqual({ status: "outdated" });
    expect(summary(await loadDeviceRegistry(stores))).toMatchObject({ trust: withoutDiary(moved) });
  });

  it("never move it back when it moved on while the chain was written", async () => {
    const storage = memoryStorage();
    const { stores } = await setUp(storage);
    await store(stores, second);
    const write = storage.writeDeviceRegistryEntries.getMockImplementation()!;
    storage.writeDeviceRegistryEntries.mockImplementationOnce(async (...input) => {
      const newer = () => trusting(removal);
      await stores.keyStore.updateRegistryTrust(phone.deviceID, newer, readSyncWipeEpoch());
      return write(...input);
    });
    await expect(saveDeviceRegistry(stores, writer(), third.registry)).resolves.toEqual({
      status: "outdated",
    });
    // The newer entry is trusted, and its chain comes from the server.
    expect(summary(await loadDeviceRegistry(stores))).toEqual({
      status: "chain_missing",
      length: null,
      trust: withoutDiary(trusting(removal)),
    });
  });

  it("never replace the trusted list by another one", async () => {
    const { stores } = await setUp();
    await store(stores, second);
    await expect(saveDeviceRegistry(stores, writer(), startedOver.registry)).resolves.toEqual({
      status: "outdated",
    });
    await expect(stores.storage.readDeviceRegistryEntries()).resolves.toEqual(
      signedEntries(second.registry),
    );
  });
});

describe("a stop between the two writes", () => {
  /** Secure storage refuses its next write: what a stop right before it leaves. */
  async function stoppedAfterChain(before: BuiltEntry | null, entry: BuiltEntry, sent: boolean) {
    let stopped = false;
    const { backend, stores } = await setUp(memoryStorage(), (inner) => ({
      ...inner,
      async setItem(key, value) {
        if (stopped) {
          throw new Error("stopped");
        }
        await inner.setItem(key, value);
      },
    }));
    if (before) {
      await store(stores, before);
    }
    if (sent) {
      await send(stores, entry, before);
    }
    stopped = true;
    await expect(saveDeviceRegistry(stores, writer(), entry.registry)).resolves.toEqual({
      status: "write_failed",
    });
    return {
      stopped: stores,
      stores: { ...stores, keyStore: createDeviceKeyStore(backend) },
    };
  }

  it.each<[string, BuiltEntry | null, BuiltEntry]>([
    ["changed", second, removal],
    ["joined", null, second],
    ["started over", third, startedOver],
  ])("is finished by the next load for a list the device %s", async (_name, before, entry) => {
    const { stores, stopped } = await stoppedAfterChain(before, entry, true);
    const length = entry.registry.entries.length;
    // The list counts also while the trust cannot be written.
    expect(summary(await loadJoined(stopped))).toEqual({
      status: "ready",
      length,
      trust: trusting(entry),
    });
    for (let load = 0; load < 2; load += 1) {
      const state = await loadJoined(stores);
      expect(summary(state)).toEqual({ status: "ready", length, trust: trusting(entry) });
      expect(state.pendingEntry).toBeNull();
    }
    await expect(stores.storage.readPendingRegistryEntry()).resolves.toBeNull();
  });

  it("is finished for an entry of another device, whose key then comes from its delivery", async () => {
    const { stores } = await stoppedAfterChain(second, removal, false);
    expect(summary(await loadDeviceRegistry(stores))).toEqual({
      status: "ready",
      length: 4,
      trust: { ...trusting(second), trusted: entryOf(removal.registry) },
    });
  });

  it("does not let the server swap the stored end of the list for another one", async () => {
    // The removed tablet signs an entry in the place of its removal.
    const { stopped } = await stoppedAfterChain(third, removal, false);
    const instead = built(
      renameDevice({
        registry: third.registry,
        signer: tablet,
        deviceID: tablet.deviceID,
        label: "Still here",
        epochKey: third.epochKey,
      }),
    );
    const { anchor } = await loadJoined(stopped);
    expect(acceptRegistry(signedEntries(instead.registry), anchor)).toEqual({
      ok: false,
      reason: "foreign",
    });
  });

  it("leaves a first list taken by the phrase as if it had not been taken", async () => {
    const { stores } = await stoppedAfterChain(null, second, false);
    expect(summary(await loadDeviceRegistry(stores))).toEqual({
      status: "not_joined",
      length: null,
      trust: NO_REGISTRY_TRUST,
    });
    expect(acceptRegistryWithPhrase(signedEntries(second.registry), phrase).ok).toBe(true);
  });
});

describe("a stop before the first write", () => {
  it("leaves the sent entry, by which the device knows the list for its own", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, startedOver, third);

    // Killed right after the request was sent.
    const state = await loadJoined(stores);
    expect(summary(state)).toMatchObject({ status: "ready", length: 3 });
    expect(acceptRegistry(signedEntries(startedOver.registry), state.anchor).ok).toBe(true);
    // The request never arrived: the old list stands.
    expect(acceptRegistry(signedEntries(third.registry), state.anchor).ok).toBe(true);
  });

  it.each([
    ["a start-over", startedOver],
    ["a removal", removal],
  ])("keeps %s that got no answer until its list is saved", async (_name, sent) => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, sent, third);
    await expect(send(stores, sent, third)).resolves.toMatchObject({ status: "saved" });

    const next = renamed(sent, "Next");
    const others: [BuiltEntry, BuiltEntry | null][] = [
      [next, null],
      [renamed(third, "In its place"), null],
      [createRegistry({ device: phone, label: "Phone", recovery: phrase }), third],
      [createRegistry({ device: phone, label: "Phone", recovery: phrase }), sent],
    ];
    const atRead = await waitingIn(stores);
    for (const [other, replaced] of others) {
      await expect(send(stores, other, replaced, 0, atRead)).resolves.toEqual({
        status: "unsettled",
      });
    }
    await expect(loadJoined(stores)).resolves.toMatchObject({ pendingEntry: sent.entry });
    await expect(saveDeviceRegistry(stores, writer(), sent.registry)).resolves.toEqual({
      status: "saved",
      trust: trusting(sent),
    });
    await store(stores, next);
  });

  it("keeps a start-over that a slow server still works on while the old list is read", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, startedOver, third);
    await saveDeviceRegistry(stores, writer(), third.registry);

    const { anchor } = (await loadDeviceRegistry(stores)) as { anchor: RegistryAnchor };
    expect(acceptRegistry(signedEntries(startedOver.registry), anchor).ok).toBe(true);
    await expect(saveDeviceRegistry(stores, writer(), startedOver.registry)).resolves.toEqual({
      status: "saved",
      trust: trusting(startedOver),
    });
  });

  it("leaves everything as it was when the database refuses the chain", async () => {
    const { stores } = await setUp();
    await store(stores, second);
    jest
      .mocked(stores.storage.writeDeviceRegistryEntries)
      .mockRejectedValueOnce(new Error("disk full"));

    await expect(saveDeviceRegistry(stores, writer(), third.registry)).resolves.toEqual({
      status: "chain_not_stored",
    });
    expect(summary(await loadDeviceRegistry(stores))).toEqual({
      status: "ready",
      length: 2,
      trust: trusting(second),
    });
  });
});

describe("the entry this device is sending", () => {
  it.each<[string, BuiltEntry | null, BuiltEntry]>([
    ["a change", third, removal],
    ["a join", null, second],
    ["a start-over", third, startedOver],
  ])("is sent again as it was after a restart: %s", async (_name, before, entry) => {
    const storage = createNodeSqliteStorage().storage;
    const { backend, stores } = await setUp(storage);
    if (before) {
      await store(stores, before);
    }
    await send(stores, entry, before, 4);

    const restarted = { ...stores, keyStore: createDeviceKeyStore(backend) };
    const { anchor, pendingEntry } = await loadJoined(restarted);
    const { pending } = anchor.trust;
    expect(pendingEntry).toEqual(entry.entry);
    // A device that joins has no list of its own yet, and reads it again.
    const own = anchor.registry ?? first.registry;
    expect(resumePendingEntry(own, pending!, pendingEntry!)).toEqual(entry);
    if (entry.registry.newest.body.seq > 0) {
      expect(resumePendingEntry(null, pending!, pendingEntry!)).toBeNull();
      expect(resumePendingEntry(entry.registry, pending!, pendingEntry!)).toBeNull();
    }
    expect(resumePendingEntry(own, pending!, first.entry)).toBeNull();
    const otherKey = { ...pending!, key: new Uint8Array(32) };
    expect(resumePendingEntry(own, otherKey, pendingEntry!)).toBeNull();

    // The request carries what the server holds now. An earlier one can still be on
    // its way, so the highest generation stays beside it.
    for (const [generation, highestGeneration] of [[6, 6], [5, 6], [0, 6]] as const) {
      const expected = {
        ...expectedFor(entry, before, generation),
        ...entryOf(entry.registry),
        highestGeneration,
      };
      await expect(send(restarted, entry, before, generation)).resolves.toMatchObject({
        status: "saved",
        trust: { pending: expected },
      });
      expect((await loadJoined(restarted)).anchor.trust.pending).toMatchObject(expected);
    }
    // Another entry has no earlier request.
    await stores.storage.writePendingRegistryEntry(null, () => true);
    const next = createRegistry({ device: phone, label: "Phone", recovery: phrase });
    await expect(send(restarted, next, before, 1)).resolves.toMatchObject({
      trust: { pending: { highestGeneration: 1 } },
    });
  });

  it("keeps no backup for a request that brings none", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    const next = renamed(third, "Next");
    const expected = { ...expectedFor(next, null, 4), expectedChecksum: undefined };
    await expect(savePendingEntry(stores, writer(), next, expected)).resolves.toMatchObject({
      status: "saved",
    });
    expect((await loadJoined(stores)).anchor.trust.pending).toMatchObject({
      expectedGeneration: 4,
      expectedChecksum: undefined,
    });
  });

  it("goes out for another list or backup only once the person agreed to lose that one", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    const agreed = expectedFor(startedOver, third, 4);
    const save = (expected: ExpectedServerState, answer: ExpectedServerState | null = null) =>
      waitingIn(stores).then((waitingAtRead) =>
        savePendingEntry(stores, writer(), startedOver, expected, {
          waitingAtRead,
          agreed: answer,
        }),
      );
    await expect(save(agreed)).resolves.toEqual({ status: "ask_first" });
    await expect(stores.storage.readPendingRegistryEntry()).resolves.toBeNull();
    await expect(save(agreed, agreed)).resolves.toMatchObject({ status: "saved" });

    const before = await loadJoined(stores);
    for (const other of [
      // Another backup: with the same number, a lower one, a higher one, and none.
      expectedFor(startedOver, third, 4, "restored"),
      expectedFor(startedOver, third, 3),
      expectedFor(startedOver, third, 5),
      expectedFor(startedOver, third),
      // Another list, and nothing at all.
      expectedFor(startedOver, elsewhere, 4),
      expectedFor(startedOver),
    ]) {
      await expect(save(other)).resolves.toEqual({ status: "ask_first" });
      await expect(save(other, agreed)).resolves.toEqual({ status: "ask_first" });
      await expect(loadJoined(stores)).resolves.toEqual(before);
    }
    // The same request goes out again without an answer.
    await expect(save(agreed)).resolves.toMatchObject({ status: "saved" });
    await expect(loadJoined(stores)).resolves.toEqual(before);

    const shown = expectedFor(startedOver, third, 3, "restored");
    await expect(save(shown, shown)).resolves.toMatchObject({
      status: "saved",
      trust: { pending: { ...shown, highestGeneration: 4 } },
    });
    // The answer before it does not count any more.
    await expect(save(agreed)).resolves.toEqual({ status: "ask_first" });
  });

  it("needs no answer when a change re-encrypts another backup than before", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, removal, null, 4);
    const other = expectedFor(removal, null, 4, "restored");
    await expect(savePendingEntry(stores, writer(), removal, other)).resolves.toMatchObject({
      status: "saved",
      trust: { pending: other },
    });
  });

  it("gives its place to a start-over over another list, read after it was stored", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    const before = await waitingIn(stores);
    await send(stores, removal);
    // The answer to a read from before that write is late, and frees nothing.
    for (const atRead of [before, { ...(await waitingIn(stores))!, expectedEntry: null }]) {
      await expect(send(stores, startedOver, elsewhere, 0, atRead)).resolves.toEqual({
        status: "unsettled",
      });
    }
    await expect(loadJoined(stores)).resolves.toMatchObject({ pendingEntry: removal.entry });

    await expect(
      send(stores, startedOver, elsewhere, 0, await waitingIn(stores)),
    ).resolves.toMatchObject({
      status: "saved",
      trust: { ...trusting(third), pending: entryOf(startedOver.registry) },
    });
    await expect(loadJoined(stores)).resolves.toMatchObject({ pendingEntry: startedOver.entry });
    await expect(saveDeviceRegistry(stores, writer(), startedOver.registry)).resolves.toEqual({
      status: "saved",
      trust: trusting(startedOver),
    });
  });

  it("follows to another list only after a read of it", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, startedOver, third);
    await expect(send(stores, startedOver, elsewhere)).resolves.toEqual({ status: "unsettled" });
    await expect(
      send(stores, startedOver, elsewhere, 0, await waitingIn(stores)),
    ).resolves.toMatchObject({
      status: "saved",
      trust: { pending: expectedFor(startedOver, elsewhere) },
    });
  });

  it("still counts after a list was shown that the device never accepted", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, startedOver, elsewhere);
    const { anchor } = await loadJoined(stores);
    expect(acceptRegistry(signedEntries(elsewhere.registry), anchor)).toEqual({
      ok: false,
      reason: "foreign",
    });
    // The own old list goes on: it is not the one that the request expects.
    const order = { waitingAtRead: await waitingIn(stores), readAfterBackup: 9 };
    await expect(
      saveDeviceRegistry(stores, writer(), removal.registry, order),
    ).resolves.toMatchObject({ trust: { pending: entryOf(startedOver.registry) } });

    const later = (await loadJoined(stores)).anchor;
    expect(acceptRegistry(signedEntries(startedOver.registry), later).ok).toBe(true);
    await expect(saveDeviceRegistry(stores, writer(), startedOver.registry)).resolves.toEqual({
      status: "saved",
      trust: trusting(startedOver),
    });
  });

  it("gives way to a join when another phone was first with the list", async () => {
    const { stores } = await setUp();
    await send(stores, startedOver);
    const join = joining(elsewhere);
    // Only a list that the device has accepted and stored can take the place.
    await expect(
      send(stores, join, null, 0, await waitingIn(stores)),
    ).resolves.toEqual({ status: "unsettled" });
    await expect(
      saveDeviceRegistry(stores, writer(), acceptedByPhrase(elsewhere)),
    ).resolves.toMatchObject({
      status: "saved",
      trust: { trusted: entryOf(elsewhere.registry), pending: entryOf(startedOver.registry) },
    });
    // Until the join is stored, the own list would still be known.
    const { anchor } = await loadJoined(stores);
    expect(acceptRegistry(signedEntries(startedOver.registry), anchor).ok).toBe(true);

    await expect(send(stores, join)).resolves.toEqual({ status: "unsettled" });
    await store(stores, join, await waitingIn(stores));
  });

  it("gives way to a join when the list it joins was started over", async () => {
    const list = createRegistry({ device: tablet, label: "Tablet", recovery: phrase });
    const { stores } = await setUp();
    await send(stores, joining(list));
    await saveDeviceRegistry(stores, writer(), acceptedByPhrase(elsewhere));
    await store(stores, joining(elsewhere), await waitingIn(stores));
  });

  it("does not wait when its place in the list it joins was taken", async () => {
    const taken = built(
      renameDevice({
        registry: elsewhere.registry,
        signer: laptop,
        deviceID: laptop.deviceID,
        label: "Renamed",
        epochKey: elsewhere.epochKey,
      }),
    );
    const { stores } = await setUp();
    await send(stores, joining(elsewhere));
    const order = { waitingAtRead: await waitingIn(stores) };
    await expect(
      saveDeviceRegistry(stores, writer(), acceptedByPhrase(taken), order),
    ).resolves.toMatchObject({ status: "saved", trust: { pending: null } });
    await store(stores, joining(taken));
  });


  it("keeps its key when the device stops while another entry takes its place", async () => {
    let refuses = false;
    const { stores } = await setUp(memoryStorage(), (inner) => ({
      ...inner,
      setItem: async (key, value) => (refuses ? undefined : inner.setItem(key, value)),
    }));
    await store(stores, third);
    await send(stores, removal);
    const atRead = await waitingIn(stores);
    refuses = true;
    await expect(send(stores, startedOver, elsewhere, 0, atRead)).resolves.toEqual({
      status: "write_failed",
    });
    refuses = false;

    // The database holds the new entry, and the record still names the old one.
    await expect(stores.storage.readPendingRegistryEntry()).resolves.toEqual(startedOver.entry);
    const state = await loadJoined(stores);
    expect(state.pendingEntry).toBeNull();
    expect(state.anchor.trust.pending).toMatchObject({
      ...entryOf(removal.registry),
      ...removal.epochKey,
    });
    const { registry } = state.anchor;
    expect(acceptRegistry(signedEntries(removal.registry), { ...state.anchor, registry }).ok).toBe(
      true,
    );
    // The new change is finished, or another one begun, without the old entry.
    await expect(send(stores, startedOver, elsewhere)).resolves.toMatchObject({
      status: "saved",
      trust: { pending: entryOf(startedOver.registry) },
    });
  });

  it("changes nothing while the database cannot say whether it is lost", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, removal);
    jest
      .mocked(stores.storage.readPendingRegistryEntry)
      .mockRejectedValueOnce(new Error("database is locked"));
    await expect(send(stores, renamed(third, "Next"))).rejects.toThrow("database is locked");
    await expect(loadJoined(stores)).resolves.toMatchObject({
      pendingEntry: removal.entry,
      anchor: { trust: { pending: entryOf(removal.registry) } },
    });
  });

  it("frees its place once a later backup is stored than its request expects", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, removal, null, 4);
    const inItsPlace = renamed(third, "In its place");
    const waitingAtRead = await waitingIn(stores);
    const readAfter = (readAfterBackup: number) =>
      saveDeviceRegistry(stores, writer(), third.registry, { waitingAtRead, readAfterBackup });
    await readAfter(4);
    await expect(send(stores, inItsPlace)).resolves.toEqual({ status: "unsettled" });
    await expect(readAfter(5)).resolves.toEqual({ status: "saved", trust: trusting(third) });
    await expect(stores.storage.readPendingRegistryEntry()).resolves.toBeNull();
    await store(stores, inItsPlace);
  });

  it("outlives a list that was read before the server was restored", async () => {
    // This phone was removed, and the server then restored to the list before that.
    const before = built(
      joinRegistry({
        registry: third.registry,
        device: laptop,
        label: "Laptop",
        recovery: phrase,
        removeDeviceIDs: [phone.deviceID],
        epochKey: third.epochKey,
      }),
    );
    const { stores } = await setUp();
    await store(stores, third);
    const waitingAtRead = await waitingIn(stores);
    await send(stores, startedOver, third, 4);
    // The answer to a read from before the restore comes last.
    await expect(
      saveDeviceRegistry(stores, writer(), before.registry, {
        waitingAtRead,
        readAfterBackup: 9,
      }),
    ).resolves.toMatchObject({
      status: "saved",
      trust: { pending: entryOf(startedOver.registry) },
    });
    // Nor does a load end it, or a save that does not say when it read.
    await expect(loadJoined(stores)).resolves.toMatchObject({ pendingEntry: startedOver.entry });
    await saveDeviceRegistry(stores, writer(), before.registry);

    // The restored server commits the start-over, which is still this phone's own.
    const { anchor } = await loadJoined(stores);
    expect(acceptRegistry(signedEntries(startedOver.registry), anchor).ok).toBe(true);
    await expect(saveDeviceRegistry(stores, writer(), startedOver.registry)).resolves.toEqual({
      status: "saved",
      trust: trusting(startedOver),
    });
  });

  it("is not ended by the load that finishes a stopped write", async () => {
    const storage = memoryStorage();
    const { stores } = await setUp(storage);
    await store(stores, second);
    await send(stores, startedOver, second);
    // The chain goes on past the entry that the request expects.
    await storage.writeDeviceRegistryEntries(signedEntries(third.registry), () => true);
    await expect(loadJoined(stores)).resolves.toMatchObject({
      anchor: { trust: { trusted: entryOf(third.registry) } },
      pendingEntry: startedOver.entry,
    });
  });

  it("stays pending when the database lost it or holds another one", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, removal);
    for (const left of [null, startedOver.entry, { body: "?", sig: "" }]) {
      await stores.storage.writePendingRegistryEntry(left, () => true);
      const state = await loadJoined(stores);
      expect(state.pendingEntry).toBeNull();
      expect(state.anchor.trust.pending).toMatchObject(entryOf(removal.registry));
    }
    await expect(saveDeviceRegistry(stores, writer(), removal.registry)).resolves.toEqual({
      status: "saved",
      trust: trusting(removal),
    });
  });

  it.each<[string, BuiltEntry | null, BuiltEntry, BuiltEntry]>([
    ["a first list", null, first, createRegistry({ device: phone, label: "Phone", recovery: phrase })],
    ["a change", third, removal, renamed(third, "Next")],
  ])("gives up its place once the database lost it: %s", async (_name, before, sent, next) => {
    // The server holds what it held, so nothing it shows can settle the entry.
    const { stores } = await setUp();
    if (before) {
      await store(stores, before);
    }
    await send(stores, sent);
    await expect(send(stores, next)).resolves.toEqual({ status: "unsettled" });
    await stores.storage.writePendingRegistryEntry(null, () => true);
    await store(stores, next);
  });

  it("is settled also when the database cannot delete it, and blocks no other one", async () => {
    const { stores } = await setUp();
    await send(stores, first);
    jest
      .mocked(stores.storage.writePendingRegistryEntry)
      .mockRejectedValueOnce(new Error("database is locked"));
    await expect(saveDeviceRegistry(stores, writer(), first.registry)).resolves.toEqual({
      status: "saved",
      trust: trusting(first),
    });
    await expect(stores.storage.readPendingRegistryEntry()).resolves.toEqual(first.entry);
    await expect(loadJoined(stores)).resolves.toMatchObject({ pendingEntry: null });
    await store(stores, renamed(first, "Next"));
  });

  it("is not pending when the database or secure storage did not keep it", async () => {
    let refuses = false;
    const { stores } = await setUp(memoryStorage(), (inner) => ({
      ...inner,
      setItem: async (key, value) => (refuses ? undefined : inner.setItem(key, value)),
    }));
    await store(stores, third);

    const { writePendingRegistryEntry } = stores.storage;
    jest.mocked(writePendingRegistryEntry).mockRejectedValueOnce(new Error("disk full"));
    await expect(send(stores, removal)).resolves.toEqual({ status: "chain_not_stored" });
    jest.mocked(writePendingRegistryEntry).mockResolvedValueOnce(true);
    await expect(send(stores, removal)).resolves.toEqual({ status: "chain_not_stored" });
    refuses = true;
    await expect(send(stores, removal)).resolves.toEqual({ status: "write_failed" });

    refuses = false;
    const state = await loadJoined(stores);
    expect(summary(state)).toMatchObject({ trust: trusting(third) });
    expect(state.pendingEntry).toBeNull();
    await store(stores, renamed(third, "Next"));
  });

  it("is refused with a key it does not commit to", async () => {
    const { stores } = await setUp();
    const wrong = { ...second, epochKey: { ...second.epochKey, key: new Uint8Array(32) } };
    await expect(send(stores, wrong)).resolves.toEqual({ status: "outdated" });
    expect(stores.storage.writePendingRegistryEntry).not.toHaveBeenCalled();
  });

  it.each(["readDeviceRegistryEntries", "readPendingRegistryEntry"] as const)(
    "is unknown, and never absent, while %s fails",
    async (read) => {
      const { stores } = await setUp();
      await store(stores, third);
      await send(stores, removal);
      jest.mocked(stores.storage[read]).mockRejectedValueOnce(new Error("database is locked"));
      await expect(loadDeviceRegistry(stores)).rejects.toThrow("database is locked");
      await expect(loadJoined(stores)).resolves.toMatchObject({ pendingEntry: removal.entry });
    },
  );
});

describe("a list whose chain could not be read back", () => {
  it("does not end the pending entry", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    await send(stores, removal);
    jest.mocked(stores.storage.writeDeviceRegistryEntries).mockResolvedValueOnce(true);
    await expect(saveDeviceRegistry(stores, writer(), removal.registry)).resolves.toEqual({
      status: "chain_not_stored",
    });
    await expect(loadJoined(stores)).resolves.toMatchObject({ pendingEntry: removal.entry });
  });
});

describe("the call that clears the registry of this device", () => {
  it("leaves no keys, no chain and no pending entry", async () => {
    const storage = createNodeSqliteStorage().storage;
    const { backend, stores } = await setUp(storage);
    await store(stores, third);
    await send(stores, removal);
    // It waits for a change under way.
    const saving = saveDeviceRegistry(stores, writer(), third.registry);
    await clearDeviceRegistry(createDeviceKeyStore(backend), storage, "identity_gone");
    await expect(saving).resolves.toMatchObject({ status: "saved" });

    expect(backend.keys()).toEqual([]);
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual([]);
    await expect(storage.readPendingRegistryEntry()).resolves.toBeNull();
    await expect(loadDeviceRegistry(stores)).resolves.toEqual({ status: "absent" });
  });

  it("keeps the chain when the keys could not be deleted, and says so", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    const clearDeviceKeys = jest.fn().mockRejectedValue(new Error("keychain locked"));
    await expect(
      clearDeviceRegistry({ clearDeviceKeys }, stores.storage, "identity_gone"),
    ).rejects.toThrow("keychain locked");
    await expect(loadJoined(stores)).resolves.toMatchObject({ status: "ready" });
  });

  it("does not fail for a chain that stays behind without its keys", async () => {
    const { backend, stores } = await setUp();
    await store(stores, third);
    jest
      .mocked(stores.storage.writeDeviceRegistryEntries)
      .mockRejectedValueOnce(new Error("disk full"));
    await expect(
      clearDeviceRegistry(createDeviceKeyStore(backend), stores.storage, "identity_gone"),
    ).resolves.toBeNull();
    await expect(loadDeviceRegistry(stores)).resolves.toEqual({ status: "absent" });
    // Nothing would find a replaced backup any more: it goes all the same.
    expect(stores.storage.writeGivenUpBackup).toHaveBeenCalledWith(null, expect.anything());
  });
});

describe("the list this device leaves for another one of the account", () => {
  /** A member of one list with a removal that got no answer, and what it loaded then. */
  async function setUpWaiting() {
    const { stores } = await setUp();
    await store(stores, third);
    const before = (await loadJoined(stores)).anchor.trust;
    await send(stores, removal, null, 4);
    const loaded = (await loadJoined(stores)).anchor.trust;
    const leave = (registry = elsewhere.registry, trust = loaded) =>
      leaveDeviceRegistry(stores, writer(), registry, trust);
    return { stores, before, loaded, leave };
  }

  it("goes with the keys and the pending entry, once the server showed the other list", async () => {
    const { stores, leave } = await setUpWaiting();
    // A device that trusts one list takes another only as a new device.
    await expect(saveDeviceRegistry(stores, writer(), elsewhere.registry)).resolves.toEqual({
      status: "outdated",
    });
    await expect(leave()).resolves.toEqual({ status: "left" });
    await expect(loadDeviceRegistry(stores)).resolves.toEqual({ status: "absent" });
    await expect(stores.storage.readDeviceRegistryEntries()).resolves.toEqual([]);
    await expect(stores.storage.readPendingRegistryEntry()).resolves.toBeNull();
    await expect(leave()).resolves.toEqual({ status: "absent" });
  });

  it("is left at once when nothing waits", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    const { trust } = (await loadJoined(stores)).anchor;
    await expect(
      leaveDeviceRegistry(stores, writer(), elsewhere.registry, trust),
    ).resolves.toEqual({ status: "left" });
  });

  it("stays while the server can still take the pending entry, or has taken it", async () => {
    const { stores, before, loaded, leave } = await setUpWaiting();
    const kept = await loadJoined(stores);
    const unsettled = { status: "unsettled" };
    // Read before the entry was stored: the server can have been restored since.
    await expect(leave(elsewhere.registry, before)).resolves.toEqual(unsettled);
    const earlier = { ...loaded, pending: { ...loaded.pending!, highestGeneration: 3 } };
    await expect(leave(elsewhere.registry, earlier)).resolves.toEqual(unsettled);
    // The request still fits this list, and is a part of the next one.
    await expect(leave(third.registry)).resolves.toEqual(unsettled);
    await expect(leave(renamed(removal, "Later").registry)).resolves.toEqual(unsettled);
    await expect(loadJoined(stores)).resolves.toEqual(kept);
  });

  it("is left when the database lost the entry, by a list that was read since", async () => {
    const { stores, before, leave } = await setUpWaiting();
    jest
      .mocked(stores.storage.readPendingRegistryEntry)
      .mockRejectedValueOnce(new Error("database is locked"));
    await expect(leave(third.registry)).rejects.toThrow("database is locked");
    await stores.storage.writePendingRegistryEntry(null, () => true);
    await expect(leave(third.registry, before)).resolves.toEqual({ status: "unsettled" });
    await expect(leave(removal.registry)).resolves.toEqual({ status: "unsettled" });
    await expect(loadJoined(stores)).resolves.toMatchObject({ status: "ready" });
    await expect(leave(third.registry)).resolves.toEqual({ status: "left" });
  });

  it("stays when the device has moved on since the load, or its data was wiped", async () => {
    const { stores, leave } = await setUpWaiting();
    await saveDeviceRegistry(stores, writer(), removal.registry);
    await expect(leave()).resolves.toEqual({ status: "outdated" });
    const { trust } = (await loadJoined(stores)).anchor;
    const other = { ...writer(), device: laptop };
    await expect(
      leaveDeviceRegistry(stores, other, elsewhere.registry, trust),
    ).resolves.toEqual({ status: "other_device" });
    const wiped = writer();
    await runSyncWipe(async () => undefined);
    await expect(
      leaveDeviceRegistry(stores, wiped, elsewhere.registry, trust),
    ).resolves.toEqual({ status: "wiped" });
    await expect(loadJoined(stores)).resolves.toMatchObject({ status: "ready" });
  });
});

describe("a chain the database lost", () => {
  it("is missing, and comes from the server measured against the trusted entry", async () => {
    const { stores } = await setUp();
    await store(stores, third);
    for (const left of [[], signedEntries(first.registry)]) {
      await stores.storage.writeDeviceRegistryEntries(left, () => true);
      const state = await loadDeviceRegistry(stores);
      expect(summary(state)).toEqual({
        status: "chain_missing",
        length: null,
        trust: withoutDiary(trusting(third)),
      });
      if (state.status !== "chain_missing") {
        throw new Error("not missing");
      }
      expect(acceptRegistry(signedEntries(startedOver.registry), state.anchor).ok).toBe(false);
      expect(acceptRegistry(signedEntries(second.registry), state.anchor).ok).toBe(false);
      const accepted = acceptRegistry(signedEntries(removal.registry), state.anchor);
      if (!accepted.ok) {
        throw new Error(accepted.reason);
      }
      await expect(
        saveDeviceRegistry(stores, writer(), accepted.registry),
      ).resolves.toMatchObject({ status: "saved" });
      await expect(stores.storage.readDeviceRegistryEntries()).resolves.toHaveLength(4);
      // Back to the third entry for the next case.
      await stores.storage.writeDeviceRegistryEntries(signedEntries(third.registry), () => true);
      await stores.keyStore.updateRegistryTrust(
        phone.deviceID,
        () => trusting(third),
        readSyncWipeEpoch(),
      );
    }
  });
});

describe("a wipe", () => {
  const secretStore = () => ({
    clearSyncSecrets: jest.fn().mockResolvedValue(undefined),
    readSyncSecrets: jest.fn().mockResolvedValue(null),
    writeSyncSecrets: jest.fn().mockResolvedValue(undefined),
  });

  it.each([
    ["Clear all local data", "the phone's database"],
    ["account deletion", "the phone's database"],
    ["Clear all local data", "the browser's memory"],
    ["account deletion", "the browser's memory"],
  ])("by %s leaves no entry and no trust in %s", async (path, where) => {
    const storage =
      where === "the browser's memory"
        ? createVolatileWebAppStorage()
        : createNodeSqliteStorage().storage;
    const { backend, stores } = await setUp(storage);
    await store(stores, second);
    await send(stores, third);
    await expect(storage.readDeviceRegistryEntries()).resolves.toHaveLength(2);
    await expect(storage.readPendingRegistryEntry()).resolves.toEqual(third.entry);

    const wipeStores = {
      ...createWipeScopeSecretStoresMock(),
      deviceKeyStore: createDeviceKeyStore(backend),
    };
    const wiped =
      path === "account deletion"
        ? finishLocalAccountDeletion(storage, secretStore(), wipeStores, {
            sync: jest.fn().mockResolvedValue("scheduled"),
            listWaitingKinds: jest.fn().mockResolvedValue([]),
          })
        : clearAllLocalSettingsData(storage, secretStore(), wipeStores);
    await expect(wiped).resolves.toEqual({ ok: true });

    expect(backend.keys()).toEqual([]);
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual([]);
    await expect(storage.readPendingRegistryEntry()).resolves.toBeNull();
    await expect(loadDeviceRegistry(stores)).resolves.toEqual({ status: "absent" });
  });

  it("stops a flow that began before it, at either write", async () => {
    const { stores } = await setUp();
    const before = writer();
    await runSyncWipe(async () => undefined);
    await expect(
      savePendingEntry(stores, before, second, expectedFor(second)),
    ).resolves.toEqual({ status: "wiped" });
    await expect(stores.storage.readPendingRegistryEntry()).resolves.toBeNull();
    await expect(saveDeviceRegistry(stores, before, second.registry)).resolves.toEqual({
      status: "wiped",
    });
    await expect(stores.storage.readDeviceRegistryEntries()).resolves.toEqual([]);
  });

  it("that begins between the two writes leaves neither", async () => {
    const storage = createNodeSqliteStorage().storage;
    const { backend, stores } = await setUp(storage);
    let wiping: Promise<unknown> = Promise.resolve();
    const interrupted = {
      ...stores,
      storage: {
        ...storage,
        async writeDeviceRegistryEntries(
          ...args: Parameters<typeof storage.writeDeviceRegistryEntries>
        ) {
          const written = await storage.writeDeviceRegistryEntries(...args);
          wiping = clearAllLocalSettingsData(storage, secretStore(), {
            ...createWipeScopeSecretStoresMock(),
            deviceKeyStore: createDeviceKeyStore(backend),
          });
          return written;
        },
      },
    };
    await expect(
      saveDeviceRegistry(interrupted, writer(), second.registry),
    ).resolves.toEqual({ status: "wiped" });
    await wiping;
    expect(backend.keys()).toEqual([]);
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual([]);
  });
});

it("a kill at any statement of the chain write leaves the old chain or the new one", async () => {
  const directory = mkdtempSync(join(tmpdir(), "device-registry-"));
  try {
    for (const [index, statement] of [
      "DELETE FROM device_registry_entries",
      "INSERT INTO device_registry_entries",
      "COMMIT",
    ].entries()) {
      const disk = createNodeSqliteStorage(join(directory, `${index}.db`));
      const { stores } = await setUp(disk.storage);
      await store(stores, second);
      disk.killOn(statement);
      await expect(saveDeviceRegistry(stores, writer(), removal.registry)).resolves.toMatchObject({
        status: "saved",
      });

      const after = disk.reopenKilled();
      await expect(after.storage.readDeviceRegistryEntries()).resolves.toEqual(
        signedEntries(second.registry),
      );
      after.close();
      disk.close();
    }
  } finally {
    rmSync(directory, { recursive: true });
  }
});
