import { advanceSyncWipeEpoch, readSyncWipeEpoch } from "../sync/sync-wipe-epoch";
import { createInMemorySecureStoreBackend } from "../test/secure-store-inventory";
import { createDeviceKeyStore } from "./device-key-store";
import { ensureDeviceKeys, readDeviceKeys } from "./device-keys";
import { NO_REGISTRY_TRUST } from "./registry-trust-record";

const ENTRY_KEY = "ovumcy.device-keys-v2";
const DEVICE_ID = "0f".repeat(16);

describe("device keys", () => {
  it("creates keys once and reads the same ones back after a restart", async () => {
    const backend = createInMemorySecureStoreBackend();

    const created = await ensureDeviceKeys(
      createDeviceKeyStore(backend),
      DEVICE_ID,
      readSyncWipeEpoch(),
    );
    if (created.status !== "present") {
      throw new Error(`unexpected status ${created.status}`);
    }
    expect(created.created).toBe(true);
    expect(created.deviceID).toBe(DEVICE_ID);

    const restarted = createDeviceKeyStore(backend);
    await expect(readDeviceKeys(restarted)).resolves.toEqual({
      status: "present",
      trust: NO_REGISTRY_TRUST,
      deviceID: DEVICE_ID,
      keys: created.keys,
    });
    await expect(
      ensureDeviceKeys(restarted, DEVICE_ID, readSyncWipeEpoch()),
    ).resolves.toEqual({
      status: "present",
      created: false,
      deviceID: DEVICE_ID,
      keys: created.keys,
    });
  });

  it("returns the id the keys were made for when another device id asks", async () => {
    const store = createDeviceKeyStore(createInMemorySecureStoreBackend());
    await ensureDeviceKeys(store, DEVICE_ID, readSyncWipeEpoch());

    await expect(
      ensureDeviceKeys(store, "aa".repeat(16), readSyncWipeEpoch()),
    ).resolves.toMatchObject({ status: "present", created: false, deviceID: DEVICE_ID });
  });

  it("gives two callers at once the same keys", async () => {
    const store = createDeviceKeyStore(createInMemorySecureStoreBackend());
    const epoch = readSyncWipeEpoch();

    const [first, second] = await Promise.all([
      ensureDeviceKeys(store, DEVICE_ID, epoch),
      ensureDeviceKeys(store, DEVICE_ID, epoch),
    ]);

    if (first.status !== "present" || second.status !== "present") {
      throw new Error("both callers get keys");
    }
    expect([first.created, second.created].sort()).toEqual([false, true]);
    expect(second.keys).toEqual(first.keys);
  });

  it("reports absent without creating anything on a read", async () => {
    const backend = createInMemorySecureStoreBackend();

    await expect(readDeviceKeys(createDeviceKeyStore(backend))).resolves.toEqual({
      status: "absent",
    });
    expect(backend.keys()).toEqual([]);
  });

  it.each([
    ["damaged", "{"],
    ["unsupported", '{"format":2}'],
  ])("passes a %s entry on and leaves it in place", async (status, value) => {
    const backend = createInMemorySecureStoreBackend();
    await backend.setItem(ENTRY_KEY, value);
    const store = createDeviceKeyStore(backend);

    await expect(readDeviceKeys(store)).resolves.toEqual({ status });
    await expect(
      ensureDeviceKeys(store, DEVICE_ID, readSyncWipeEpoch()),
    ).resolves.toEqual({ status });
    await expect(backend.getItem(ENTRY_KEY)).resolves.toBe(value);
  });

  it("creates no keys while secure storage cannot be read", async () => {
    const setItem = jest.fn();
    const store = createDeviceKeyStore({
      ...createInMemorySecureStoreBackend(),
      getItem: jest.fn().mockRejectedValue(new Error("keychain locked")),
      setItem,
    });

    await expect(readDeviceKeys(store)).resolves.toEqual({ status: "unreadable" });
    await expect(
      ensureDeviceKeys(store, DEVICE_ID, readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "unreadable" });
    expect(setItem).not.toHaveBeenCalled();
  });

  it("hands out no keys that were not stored", async () => {
    const store = createDeviceKeyStore({
      ...createInMemorySecureStoreBackend(),
      setItem: jest.fn().mockRejectedValue(new Error("disk full")),
    });

    await expect(
      ensureDeviceKeys(store, DEVICE_ID, readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "write_failed" });
  });

  it("creates no keys for a flow that began before a wipe", async () => {
    const backend = createInMemorySecureStoreBackend();
    const epoch = readSyncWipeEpoch();
    advanceSyncWipeEpoch();

    await expect(
      ensureDeviceKeys(createDeviceKeyStore(backend), DEVICE_ID, epoch),
    ).resolves.toEqual({ status: "wiped" });
    expect(backend.keys()).toEqual([]);
  });
});
