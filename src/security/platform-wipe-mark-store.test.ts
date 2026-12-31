import * as SecureStore from "expo-secure-store";

import { createPlatformWipeMarkStore as createNativeStore } from "./platform-wipe-mark-store.native";
import { createPlatformWipeMarkStore as createWebStore } from "./platform-wipe-mark-store.web";

const mockSecureStoreState = new Map<string, string>();

jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "after-first-unlock-this-device-only",
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStoreState.delete(key);
  }),
  getItemAsync: jest.fn(async (key: string) => mockSecureStoreState.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStoreState.set(key, value);
  }),
}));

describe.each([
  ["native", createNativeStore],
  ["web", createWebStore],
])("platform wipe mark store (%s)", (_platform, createStore) => {
  it("keeps the mark until it is cleared", async () => {
    const store = createStore();
    await expect(store.readWipeMark()).resolves.toBeNull();

    await store.writeWipeMark("all");
    await expect(store.readWipeMark()).resolves.toBe("all");

    await store.clearWipeMark();
    await expect(store.readWipeMark()).resolves.toBeNull();
  });
});

it("writes the native mark with this-device-only keychain access", async () => {
  await createNativeStore().writeWipeMark("secrets");

  expect(SecureStore.setItemAsync).toHaveBeenLastCalledWith("ovumcy.wipe-in-progress", "secrets", {
    keychainAccessible: "after-first-unlock-this-device-only",
  });
});
