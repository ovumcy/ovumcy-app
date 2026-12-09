const OVUMCY_NATIVE_LOCAL_APP_STORAGE_KEY =
  "__ovumcyNativeLocalAppStorageSingleton";

type NativeLocalAppStorageGlobal = typeof globalThis & {
  [OVUMCY_NATIVE_LOCAL_APP_STORAGE_KEY]?: unknown;
};

describe("platform-local-app-storage.native", () => {
  beforeEach(() => {
    delete (globalThis as NativeLocalAppStorageGlobal)[
      OVUMCY_NATIVE_LOCAL_APP_STORAGE_KEY
    ];
  });

  afterEach(() => {
    delete (globalThis as NativeLocalAppStorageGlobal)[
      OVUMCY_NATIVE_LOCAL_APP_STORAGE_KEY
    ];
  });

  it("reuses one native local-app storage instance across repeated calls", () => {
    const fakeKeyStore = { kind: "local-data-key-store" };
    const fakeStorage = { kind: "local-app-storage" };
    const createPlatformLocalDataKeyStore = jest.fn(() => fakeKeyStore);
    const createSQLiteAppStorage = jest.fn(() => fakeStorage);

    // A fresh module registry per test: the module under test and its mocked
    // collaborators are loaded anew, so no mock state or cached module leaks
    // in from another test in this file.
    jest.isolateModules(() => {
      jest.doMock("../../security/platform-local-data-key-store", () => ({
        createPlatformLocalDataKeyStore,
      }));
      jest.doMock("./sqlite-app-storage", () => ({ createSQLiteAppStorage }));

      const { createPlatformLocalAppStorage } = jest.requireActual<
        typeof import("./platform-local-app-storage.native")
      >("./platform-local-app-storage.native");

      const first = createPlatformLocalAppStorage();
      const second = createPlatformLocalAppStorage();

      expect(first).toBe(fakeStorage);
      expect(second).toBe(first);
    });

    expect(createPlatformLocalDataKeyStore).toHaveBeenCalledTimes(1);
    expect(createSQLiteAppStorage).toHaveBeenCalledTimes(1);
    expect(createSQLiteAppStorage).toHaveBeenCalledWith({
      localDataKeyStore: fakeKeyStore,
    });
  });
});
