import * as SecureStore from "expo-secure-store";

import { createPlatformLocalDataKeyStore } from "./platform-local-data-key-store.native";

jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "after-first-unlock-this-device-only",
  AFTER_FIRST_UNLOCK: "after-first-unlock",
  WHEN_UNLOCKED: "when-unlocked",
  deleteItemAsync: jest.fn(async () => undefined),
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));

describe("platform local data key store (native)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("writes the key with the this-device-only after-first-unlock class", async () => {
    await createPlatformLocalDataKeyStore().writeLocalDataKey("ab".repeat(32));

    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      "ovumcy.local-data-key",
      "ab".repeat(32),
      { keychainAccessible: "after-first-unlock-this-device-only" },
    );
  });

  it("reads the key through getItemAsync under the same store key", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce("cd".repeat(32));

    await expect(
      createPlatformLocalDataKeyStore().readLocalDataKey(),
    ).resolves.toBe("cd".repeat(32));
    expect(SecureStore.getItemAsync).toHaveBeenCalledWith("ovumcy.local-data-key");
  });

  it("clears the key through deleteItemAsync under the same store key", async () => {
    await createPlatformLocalDataKeyStore().clearLocalDataKey();

    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("ovumcy.local-data-key");
  });
});
