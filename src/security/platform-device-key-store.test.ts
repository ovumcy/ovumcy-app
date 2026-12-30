import * as SecureStore from "expo-secure-store";

import { readSyncWipeEpoch } from "../sync/sync-wipe-epoch";
import { createPlatformDeviceKeyStore as createNativeStore } from "./platform-device-key-store.native";
import { createPlatformDeviceKeyStore as createWebStore } from "./platform-device-key-store.web";

jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "after-first-unlock-this-device-only",
  AFTER_FIRST_UNLOCK: "after-first-unlock",
  WHEN_UNLOCKED: "when-unlocked",
  deleteItemAsync: jest.fn(async () => undefined),
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));

const ENTRY_KEY = "ovumcy.device-keys-v2";
const SEEDS = {
  deviceID: "0f".repeat(16),
  signingSeed: new Uint8Array(32).fill(1),
  kemSeed: new Uint8Array(32).fill(2),
};

describe("platform device key store", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("native: writes one entry with the this-device-only after-first-unlock class", async () => {
    let stored: string | null = null;
    jest.mocked(SecureStore.setItemAsync).mockImplementationOnce(async (_key, value) => {
      stored = value;
    });
    jest
      .mocked(SecureStore.getItemAsync)
      .mockImplementationOnce(async () => stored)
      .mockImplementationOnce(async () => stored);
    await expect(
      createNativeStore().addDeviceKeySeeds(SEEDS, readSyncWipeEpoch()),
    ).resolves.toEqual({ status: "added" });

    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(ENTRY_KEY, expect.any(String), {
      keychainAccessible: "after-first-unlock-this-device-only",
    });
  });

  it("native: reads and clears the same entry", async () => {
    await expect(createNativeStore().readDeviceKeySeeds()).resolves.toEqual({
      status: "absent",
    });
    await createNativeStore().clearDeviceKeys();

    expect(SecureStore.getItemAsync).toHaveBeenCalledWith(ENTRY_KEY);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(ENTRY_KEY);
  });

  it("web: holds the entry without secure storage, and clears it", async () => {
    const store = createWebStore();

    await store.addDeviceKeySeeds(SEEDS, readSyncWipeEpoch());
    await expect(store.readDeviceKeySeeds()).resolves.toEqual({
      status: "present",
      seeds: SEEDS,
      trust: {
        trusted: null,
        pending: null,
        epochKey: null,
        backup: null,
        diaryHead: null,
        upload: null,
        ownPhraseEntry: null,
        givenUp: null,
        packageTrace: null,
      },
    });
    await store.clearDeviceKeys();

    await expect(store.readDeviceKeySeeds()).resolves.toEqual({ status: "absent" });
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });
});
