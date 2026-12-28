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
    ...overrides,
  });
}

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
    });
    expect(backend.keys()).toEqual([ENTRY_KEY]);
  });

  it("writes an entry of 219 characters, far below the 1800 a secure-store value may take", async () => {
    const backend = createInMemorySecureStoreBackend();

    await createDeviceKeyStore(backend).addDeviceKeySeeds(
      seedsFilledWith(1),
      readSyncWipeEpoch(),
    );

    const value = (await backend.getItem(ENTRY_KEY)) as string;
    expect(new TextEncoder().encode(value)).toHaveLength(219);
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
    ).resolves.toEqual({ status: "kept", found: { status: "present", seeds: first } });
    await expect(store.readDeviceKeySeeds()).resolves.toEqual({
      status: "present",
      seeds: first,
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
      { status: "kept", found: { status: "present", seeds: seedsFilledWith(1) } },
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
      ).rejects.toEqual(new Error("invalid_device_key_seeds"));
    }
    expect(backend.keys()).toEqual([]);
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
