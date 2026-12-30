import { readSyncWipeEpoch, runSyncWipe } from "../sync/sync-wipe-epoch";
import {
  createInMemorySecureStoreBackend,
  type InMemorySecureStoreBackend,
} from "../test/secure-store-inventory";
import {
  createDeviceKeyStore,
  type DeviceKeySeeds,
  type DeviceKeyStoreBackend,
} from "./device-key-store";
import { ENTITLEMENT_TOKEN_CHUNK_CHARS } from "./entitlement-token-store";
import { NO_REGISTRY_TRUST, type RegistryTrust } from "./registry-trust-record";

const ENTRY_KEY = "ovumcy.device-keys-v2";

function seedsFilledWith(byte: number): DeviceKeySeeds {
  return {
    deviceID: "0f".repeat(16),
    signingSeed: new Uint8Array(32).fill(byte),
    kemSeed: new Uint8Array(32).fill(byte + 1),
  };
}

function entryWith(overrides: Record<string, unknown>): string {
  return JSON.stringify({
    format: 1,
    device_id: "0f".repeat(16),
    signing_seed: "01".repeat(32),
    kem_seed: "02".repeat(32),
    trusted: null,
    epoch_key: null,
    pending: null,
    backup: null,
    diary_head: null,
    upload: null,
    own_phrase: null,
    given_up: null,
    package: null,
    ...overrides,
  });
}

const STORED_PENDING = {
  seq: 1,
  hash: "a1".repeat(32),
  epoch: 1,
  key: "03".repeat(32),
  expected_entry: null,
  expected_generation: 2,
  expected_checksum: "d4".repeat(32),
  highest_generation: 3,
  phrase_fingerprint: null,
};
const STORED_BACKUP = {
  counter: 1,
  epoch: 1,
  registry_seq: 0,
  head: "c3".repeat(32),
  checksum: "d4".repeat(32),
};

const LONGEST_BACKUP = {
  counter: Number.MAX_SAFE_INTEGER,
  epoch: 0xffffffff,
  registrySeq: Number.MAX_SAFE_INTEGER,
  head: new Uint8Array(32).fill(5),
  checksum: "d4".repeat(32),
};

/** Every member at its longest. */
const FULL_TRUST: RegistryTrust = {
  trusted: { seq: Number.MAX_SAFE_INTEGER, hash: "a1".repeat(32) },
  epochKey: { epoch: 0xffffffff, key: new Uint8Array(32).fill(3) },
  pending: {
    seq: Number.MAX_SAFE_INTEGER,
    hash: "b2".repeat(32),
    epoch: 0xffffffff,
    key: new Uint8Array(32).fill(4),
    expectedEntry: "c3".repeat(32),
    expectedGeneration: Number.MAX_SAFE_INTEGER,
    expectedChecksum: "d4".repeat(32),
    highestGeneration: Number.MAX_SAFE_INTEGER,
    phraseFingerprint: "e5".repeat(8),
  },
  backup: LONGEST_BACKUP,
  diaryHead: LONGEST_BACKUP.head,
  upload: LONGEST_BACKUP,
  ownPhraseEntry: "f6".repeat(32),
  givenUp: {
    epochKey: { epoch: 0xffffffff, key: new Uint8Array(32).fill(6) },
    until: Number.MAX_SAFE_INTEGER,
  },
  packageTrace: { step: "settled", replaced: "07".repeat(32) },
};

async function backendHolding(value: string): Promise<InMemorySecureStoreBackend> {
  const backend = createInMemorySecureStoreBackend();
  await backend.setItem(ENTRY_KEY, value);
  return backend;
}

describe("device key store", () => {
  it("returns the stored seeds and device id", async () => {
    const backend = createInMemorySecureStoreBackend();
    const seeds = seedsFilledWith(1);

    await expect(
      createDeviceKeyStore(backend).addDeviceKeySeeds(seeds, readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "added" });

    // Another instance, as after a restart.
    await expect(createDeviceKeyStore(backend).readDeviceKeySeeds()).resolves.toEqual({
      status: "present",
      seeds,
      trust: NO_REGISTRY_TRUST,
    });
    expect(backend.keys()).toEqual([ENTRY_KEY]);
  });

  it.each<[string, RegistryTrust["packageTrace"]]>([
    ["due", { step: "due", replaced: null }],
    [`sent ${"07".repeat(32)}`, { step: "sent", replaced: "07".repeat(32) }],
    [`asked ${"07".repeat(32)}`, { step: "asked", replaced: "07".repeat(32) }],
    [`settled ${"07".repeat(32)}`, { step: "settled", replaced: "07".repeat(32) }],
    ["settled", { step: "settled", replaced: null }],
  ])("keeps what was done about the recovery package: %s", async (stored, packageTrace) => {
    const backend = await backendHolding(entryWith({ package: stored }));
    const store = createDeviceKeyStore(backend);
    await expect(store.readDeviceKeySeeds()).resolves.toMatchObject({ trust: { packageTrace } });

    await backend.setItem(ENTRY_KEY, entryWith({}));
    await store.updateRegistryTrust(
      "0f".repeat(16),
      (trust) => ({ ...trust, packageTrace }),
      readSyncWipeEpoch(),
    );
    expect(JSON.parse((await backend.getItem(ENTRY_KEY)) as string).package).toBe(stored);
  });

  it("writes at most 1794 characters, below the 1800 a secure-store value may take", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore(backend);
    const seeds = seedsFilledWith(1);
    const storedBytes = async () =>
      new TextEncoder().encode((await backend.getItem(ENTRY_KEY)) as string).length;

    await store.addDeviceKeySeeds(seeds, readSyncWipeEpoch());
    await expect(storedBytes()).resolves.toBe(361);

    await store.updateRegistryTrust(seeds.deviceID, () => FULL_TRUST, readSyncWipeEpoch());
    await expect(storedBytes()).resolves.toBe(1794);
    expect(ENTITLEMENT_TOKEN_CHUNK_CHARS).toBe(1800);
  });

  it("reports an empty secure store as absent", async () => {
    await expect(
      createDeviceKeyStore(createInMemorySecureStoreBackend()).readDeviceKeySeeds(),
    ).resolves.toEqual({ status: "absent" });
  });

  it("reports a failing read as unreadable, and stores nothing over it", async () => {
    const backend = await backendHolding(entryWith({}));
    const failing: DeviceKeyStoreBackend = {
      ...backend,
      getItem: jest.fn().mockRejectedValue(new Error("keychain locked")),
    };
    const store = createDeviceKeyStore(failing);

    await expect(store.readDeviceKeySeeds()).resolves.toEqual({ status: "unreadable" });
    await expect(
      store.addDeviceKeySeeds(seedsFilledWith(7), readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "kept", found: { status: "unreadable" } });

    await expect(backend.getItem(ENTRY_KEY)).resolves.toBe(entryWith({}));
  });

  it.each([
    ["an empty value", ""],
    ["a cut-off value", entryWith({}).slice(0, 120)],
    ["a JSON null", "null"],
    ["a JSON array", "[]"],
    ["no format", entryWith({ format: undefined })],
    ["a format that is no integer", entryWith({ format: "1" })],
    ["no device id", entryWith({ device_id: undefined })],
    ["a short device id", entryWith({ device_id: "0f" })],
    ["no signing seed", entryWith({ signing_seed: undefined })],
    ["a short signing seed", entryWith({ signing_seed: "01".repeat(31) })],
    ["a sealing seed that is not hex", entryWith({ kem_seed: "zz".repeat(32) })],
    ["no sealing seed", entryWith({ kem_seed: null })],
    ["no trusted entry member", entryWith({ trusted: undefined })],
    ["a trusted entry without its hash", entryWith({ trusted: { seq: 1 } })],
    ["a trusted entry with a negative place", entryWith({ trusted: { seq: -1, hash: "a1".repeat(32) } })],
    ["a trusted entry that is text", entryWith({ trusted: "a1" })],
    ["no epoch key member", entryWith({ epoch_key: undefined })],
    ["an epoch key of epoch 0", entryWith({ epoch_key: { epoch: 0, key: "03".repeat(32) } })],
    ["a short epoch key", entryWith({ epoch_key: { epoch: 1, key: "03" } })],
    ["no pending entry member", entryWith({ pending: undefined })],
    ["a pending entry without its key", entryWith({ pending: { ...STORED_PENDING, key: undefined } })],
    [
      "a pending entry without the entry it expects",
      entryWith({ pending: { ...STORED_PENDING, expected_entry: undefined } }),
    ],
    [
      "a pending entry without the generation it expects",
      entryWith({ pending: { ...STORED_PENDING, expected_generation: undefined } }),
    ],
    [
      "a pending entry that replaces a backup without saying which",
      entryWith({ pending: { ...STORED_PENDING, expected_checksum: null } }),
    ],
    [
      "a pending entry that names a backup and expects none",
      entryWith({ pending: { ...STORED_PENDING, expected_generation: 0 } }),
    ],
    [
      "a pending entry with an upper-case checksum",
      entryWith({ pending: { ...STORED_PENDING, expected_checksum: "D4".repeat(32) } }),
    ],
    [
      "a pending entry without its highest generation",
      entryWith({ pending: { ...STORED_PENDING, highest_generation: undefined } }),
    ],
    [
      "a pending entry with a highest generation below the expected one",
      entryWith({ pending: { ...STORED_PENDING, highest_generation: 1 } }),
    ],
    [
      "a pending entry that does not say whether its phrase is known",
      entryWith({ pending: { ...STORED_PENDING, phrase_fingerprint: undefined } }),
    ],
    [
      "a pending entry with a longer phrase fingerprint",
      entryWith({ pending: { ...STORED_PENDING, phrase_fingerprint: "e5".repeat(9) } }),
    ],
    ["no backup member", entryWith({ backup: undefined })],
    ["a backup of counter 0", entryWith({ backup: { ...STORED_BACKUP, counter: 0 } })],
    ["a backup without its head", entryWith({ backup: { ...STORED_BACKUP, head: undefined } })],
    ["a backup without its checksum", entryWith({ backup: { ...STORED_BACKUP, checksum: undefined } })],
    ["no member for the backup of the diary", entryWith({ diary_head: undefined })],
    ["a short head for the backup of the diary", entryWith({ diary_head: "c3" })],
    ["no upload member", entryWith({ upload: undefined })],
    ["an upload that is text", entryWith({ upload: "c3" })],
    ["no member for the own phrase", entryWith({ own_phrase: undefined })],
    ["a short entry for the own phrase", entryWith({ own_phrase: "f6" })],
    ["no member for a given-up backup", entryWith({ given_up: undefined })],
    ["a given-up backup without its end", entryWith({ given_up: { epoch_key: null } })],
    [
      "a given-up backup that does not say whether its key is known",
      entryWith({ given_up: { until: 1 } }),
    ],
    ["no member for the recovery package", entryWith({ package: undefined })],
    ["a recovery package in a step of a later version", entryWith({ package: "later" })],
    ["a sent recovery package that replaces none", entryWith({ package: "sent" })],
    ["a due recovery package that replaces one", entryWith({ package: `due ${"07".repeat(32)}` })],
    ["a short hash of a recovery package", entryWith({ package: "settled 07" })],
    ["a recovery package that is no text", entryWith({ package: { step: "due" } })],
  ])("reports %s as damaged, and leaves the entry in place", async (_name, value) => {
    const backend = await backendHolding(value);
    const store = createDeviceKeyStore(backend);

    await expect(store.readDeviceKeySeeds()).resolves.toEqual({ status: "damaged" });
    await expect(
      store.addDeviceKeySeeds(seedsFilledWith(7), readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "kept", found: { status: "damaged" } });

    await expect(backend.getItem(ENTRY_KEY)).resolves.toBe(value);
  });

  it.each([0, 2])("refuses format %s without deleting the entry", async (format) => {
    const value = entryWith({ format, signing_seed: undefined });
    const backend = await backendHolding(value);
    const store = createDeviceKeyStore(backend);

    await expect(store.readDeviceKeySeeds()).resolves.toEqual({ status: "unsupported" });
    await expect(
      store.addDeviceKeySeeds(seedsFilledWith(7), readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "kept", found: { status: "unsupported" } });

    await expect(backend.getItem(ENTRY_KEY)).resolves.toBe(value);
  });

  it("never replaces stored keys, not even when asked to add others", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore(backend);
    const first = seedsFilledWith(1);
    await store.addDeviceKeySeeds(first, readSyncWipeEpoch());

    await expect(
      store.addDeviceKeySeeds(seedsFilledWith(7), readSyncWipeEpoch()),
    ).resolves.toEqual({
      status: "kept",
      found: { status: "present", seeds: first, trust: NO_REGISTRY_TRUST },
    });
    await expect(store.readDeviceKeySeeds()).resolves.toEqual({
      status: "present",
      seeds: first,
      trust: NO_REGISTRY_TRUST,
    });
  });

  it("keeps one pair of seeds when two instances add at once", async () => {
    const backend = createInMemorySecureStoreBackend();
    const epoch = readSyncWipeEpoch();

    const results = await Promise.all([
      createDeviceKeyStore(backend).addDeviceKeySeeds(seedsFilledWith(1), epoch),
      createDeviceKeyStore(backend).addDeviceKeySeeds(seedsFilledWith(7), epoch),
    ]);

    expect(results).toEqual([
      { status: "added" },
      {
        status: "kept",
        found: { status: "present", seeds: seedsFilledWith(1), trust: NO_REGISTRY_TRUST },
      },
    ]);
  });

  it("reports a write that stored nothing as failed, and a later add succeeds", async () => {
    const backend = createInMemorySecureStoreBackend();
    const setItem = jest.fn().mockRejectedValueOnce(new Error("disk full"));
    setItem.mockImplementation(backend.setItem);
    const store = createDeviceKeyStore({ ...backend, setItem });

    await expect(
      store.addDeviceKeySeeds(seedsFilledWith(1), readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "write_failed" });
    await expect(store.readDeviceKeySeeds()).resolves.toEqual({ status: "absent" });
    await expect(
      store.addDeviceKeySeeds(seedsFilledWith(1), readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "added" });
  });

  it("reads the stored pending entry and backups", async () => {
    const backend = await backendHolding(
      entryWith({
        pending: STORED_PENDING,
        backup: STORED_BACKUP,
        diary_head: "e5".repeat(32),
        upload: { ...STORED_BACKUP, counter: 2 },
      }),
    );
    await expect(createDeviceKeyStore(backend).readDeviceKeySeeds()).resolves.toMatchObject({
      status: "present",
      trust: {
        pending: {
          expectedEntry: null,
          expectedGeneration: 2,
          expectedChecksum: "d4".repeat(32),
          highestGeneration: 3,
        },
        backup: {
          counter: 1,
          epoch: 1,
          registrySeq: 0,
          head: new Uint8Array(32).fill(0xc3),
          checksum: "d4".repeat(32),
        },
        diaryHead: new Uint8Array(32).fill(0xe5),
        upload: { counter: 2 },
      },
    });
  });

  it.each<[string, Partial<DeviceKeyStoreBackend>]>([
    ["kept nothing", { setItem: async () => undefined }],
    [
      "cannot be read back",
      {
        getItem: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockRejectedValue(new Error("keychain locked")),
      },
    ],
  ])("reports a write as failed when the store %s", async (_name, change) => {
    const store = createDeviceKeyStore({ ...createInMemorySecureStoreBackend(), ...change });
    await expect(
      store.addDeviceKeySeeds(seedsFilledWith(1), readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "write_failed" });
  });

  it("finds the seeds of a write that landed and still reported a failure", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore({
      ...backend,
      async setItem(key, value) {
        await backend.setItem(key, value);
        throw new Error("interrupted");
      },
    });

    await expect(
      store.addDeviceKeySeeds(seedsFilledWith(1), readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "write_failed" });
    await expect(store.readDeviceKeySeeds()).resolves.toEqual({
      status: "present",
      seeds: seedsFilledWith(1),
      trust: NO_REGISTRY_TRUST,
    });
  });

  it("reads a write cut off halfway as damaged, never as keys or as absent", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore({
      ...backend,
      async setItem(key, value) {
        await backend.setItem(key, value.slice(0, value.length / 2));
        throw new Error("interrupted");
      },
    });

    await store.addDeviceKeySeeds(seedsFilledWith(1), readSyncWipeEpoch());

    await expect(store.readDeviceKeySeeds()).resolves.toEqual({ status: "damaged" });
  });

  it("refuses seeds it could not read back, without naming them", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore(backend);

    for (const broken of [
      { ...seedsFilledWith(1), deviceID: "device-1" },
      { ...seedsFilledWith(1), signingSeed: new Uint8Array(31) },
      { ...seedsFilledWith(1), kemSeed: new Uint8Array(33) },
    ]) {
      await expect(
        store.addDeviceKeySeeds(broken, readSyncWipeEpoch()),
      ).rejects.toEqual(new Error("invalid_device_key_entry"));
    }
    expect(backend.keys()).toEqual([]);
  });

  it("changes what the device trusts and never its keys", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore(backend);
    const seeds = seedsFilledWith(1);
    await store.addDeviceKeySeeds(seeds, readSyncWipeEpoch());

    const seen: RegistryTrust[] = [];
    await expect(
      store.updateRegistryTrust(
        seeds.deviceID,
        (stored) => {
          seen.push(stored);
          return FULL_TRUST;
        },
        readSyncWipeEpoch(),
      ),
    ).resolves.toEqual({ status: "updated" });

    expect(seen).toEqual([NO_REGISTRY_TRUST]);
    await expect(createDeviceKeyStore(backend).readDeviceKeySeeds()).resolves.toEqual({
      status: "present",
      seeds,
      trust: FULL_TRUST,
    });
  });

  it("writes no trust for another device id, without an entry, or when nothing changes", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore(backend);
    const seeds = seedsFilledWith(1);
    const update = jest.fn(() => FULL_TRUST);

    await expect(
      store.updateRegistryTrust(seeds.deviceID, update, readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "absent" });
    await store.addDeviceKeySeeds(seeds, readSyncWipeEpoch());
    const before = await backend.getItem(ENTRY_KEY);
    await expect(
      store.updateRegistryTrust("aa".repeat(16), update, readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "other_device" });
    expect(update).not.toHaveBeenCalled();
    await expect(
      store.updateRegistryTrust(seeds.deviceID, () => null, readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "unchanged" });

    await expect(backend.getItem(ENTRY_KEY)).resolves.toBe(before);
  });

  it.each([
    ["damaged", "{"],
    ["unsupported", '{"format":2}'],
  ])("writes no trust into a %s entry", async (status, value) => {
    const backend = await backendHolding(value);

    await expect(
      createDeviceKeyStore(backend).updateRegistryTrust(
        "0f".repeat(16),
        () => FULL_TRUST,
        readSyncWipeEpoch(),
      ),
    ).resolves.toEqual({ status });
    await expect(backend.getItem(ENTRY_KEY)).resolves.toBe(value);
  });

  it("refuses trust it could not read back, and keeps the entry", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore(backend);
    const seeds = seedsFilledWith(1);
    await store.addDeviceKeySeeds(seeds, readSyncWipeEpoch());
    const before = await backend.getItem(ENTRY_KEY);

    await expect(
      store.updateRegistryTrust(
        seeds.deviceID,
        () => ({ ...FULL_TRUST, trusted: { seq: 0.5, hash: "a1".repeat(32) } }),
        readSyncWipeEpoch(),
      ),
    ).rejects.toEqual(new Error("invalid_device_key_entry"));
    await expect(backend.getItem(ENTRY_KEY)).resolves.toBe(before);
  });

  it("writes no trust for a caller that started before a wipe", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore(backend);
    const seeds = seedsFilledWith(1);
    const before = readSyncWipeEpoch();
    await runSyncWipe(() => store.clearDeviceKeys());
    await store.addDeviceKeySeeds(seeds, readSyncWipeEpoch());

    await expect(
      store.updateRegistryTrust(seeds.deviceID, () => FULL_TRUST, before),
    ).resolves.toEqual({ status: "wiped" });
    await expect(store.readDeviceKeySeeds()).resolves.toMatchObject({
      trust: NO_REGISTRY_TRUST,
    });
  });

  it("stores nothing for a caller that started before a wipe or during one", async () => {
    const backend = createInMemorySecureStoreBackend();
    const store = createDeviceKeyStore(backend);
    const before = readSyncWipeEpoch();

    await runSyncWipe(async () => {
      await store.clearDeviceKeys();
      await expect(
        store.addDeviceKeySeeds(seedsFilledWith(1), readSyncWipeEpoch()),
      ).resolves.toEqual({ status: "wiped" });
    });
    await expect(store.addDeviceKeySeeds(seedsFilledWith(1), before)).resolves.toEqual({
      status: "wiped",
    });

    expect(backend.keys()).toEqual([]);
  });

  it("clears an entry whose write was under way when the wipe started, and reports it as wiped", async () => {
    const backend = createInMemorySecureStoreBackend();
    let writeStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      writeStarted = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store = createDeviceKeyStore({
      ...backend,
      async setItem(key, value) {
        writeStarted();
        await gate;
        await backend.setItem(key, value);
      },
    });

    const adding = store.addDeviceKeySeeds(seedsFilledWith(1), readSyncWipeEpoch());
    await started;
    const wiping = runSyncWipe(() => store.clearDeviceKeys());
    release();
    await expect(adding).resolves.toEqual({ status: "wiped" });
    await wiping;

    expect(backend.keys()).toEqual([]);
  });

  it("clears an entry in any state and reports a failing delete", async () => {
    const backend = await backendHolding("damaged");
    await createDeviceKeyStore(backend).clearDeviceKeys();
    expect(backend.keys()).toEqual([]);

    await expect(
      createDeviceKeyStore({
        ...backend,
        deleteItem: jest.fn().mockRejectedValue(new Error("keychain locked")),
      }).clearDeviceKeys(),
    ).rejects.toThrow("keychain locked");
  });
});
