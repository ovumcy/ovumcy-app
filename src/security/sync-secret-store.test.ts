import { createInMemorySecureStoreBackend } from "../test/secure-store-inventory";
import { createSyncSecretsRecord } from "./sync-crypto";
import { createSyncSecretStore } from "./sync-secret-store";

const ENTRY_KEY = "ovumcy.sync-secrets";
const NOW = new Date("2026-03-20T08:00:00.000Z");

async function storeOverEarlierBuildRecord() {
  const { record } = createSyncSecretsRecord("Pixel 7", NOW);
  const backend = createInMemorySecureStoreBackend();
  await backend.setItem(
    ENTRY_KEY,
    JSON.stringify({ ...record, deviceSecretHex: "ab".repeat(32) }),
  );
  return { backend, record, store: createSyncSecretStore(backend) };
}

describe("sync secret store", () => {
  it("reads a record of an earlier build with its keys and device id unchanged, without the device secret", async () => {
    const { record, store } = await storeOverEarlierBuildRecord();

    const read = await store.readSyncSecrets();

    expect(read).toEqual(record);
    expect(read).not.toHaveProperty("deviceSecretHex");
    expect(read?.masterKeyHex).toBe(record.masterKeyHex);
    expect(read?.device.deviceID).toBe(record.device.deviceID);
  });

  it("leaves the stored value alone on a read, and drops the device secret with the next write", async () => {
    const { backend, record, store } = await storeOverEarlierBuildRecord();
    const before = await backend.getItem(ENTRY_KEY);

    const read = await store.readSyncSecrets();
    await expect(backend.getItem(ENTRY_KEY)).resolves.toBe(before);

    await store.writeSyncSecrets({ ...read!, managedAuthSessionToken: "made-up" });

    const stored = JSON.parse((await backend.getItem(ENTRY_KEY)) as string);
    expect(stored).toEqual({ ...record, managedAuthSessionToken: "made-up" });
  });

  it("creates records without a device secret", () => {
    expect(createSyncSecretsRecord("Pixel 7", NOW).record).not.toHaveProperty(
      "deviceSecretHex",
    );
  });

  it.each(["{", "null"])("reads the unusable value %s as no record", async (value) => {
    const backend = createInMemorySecureStoreBackend();
    await backend.setItem(ENTRY_KEY, value);

    await expect(createSyncSecretStore(backend).readSyncSecrets()).resolves.toBeNull();
  });
});
