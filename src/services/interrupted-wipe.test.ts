import { createDefaultProfileRecord } from "../models/profile";
import { createEmptyDayLogRecord } from "../models/day-log";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { finishLocalAccountDeletion } from "../sync/account-deletion-service";
import {
  createInMemorySecureStoreBackend,
  createSecretStoresOverBackend,
  listSecureStoreKeysFromSource,
  type InMemorySecureStoreBackend,
} from "../test/secure-store-inventory";
import { runAppLaunchTasks } from "./app-launch-tasks";
import { WIPE_MARK_READ_TIMEOUT_MS } from "./interrupted-wipe-service";
import { clearAllLocalSettingsData } from "./settings-danger-zone-service";

jest.mock("./export-artifact-cleanup", () => ({
  cleanupStaleExportArtifacts: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("./cloud-purchase-handoff-service", () => ({
  handOffOwedCloudPurchasesAtLaunch: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("./pregnancy-begun-purchase-service", () => ({
  settleBegunModulePurchaseAtLaunch: jest.fn().mockResolvedValue(undefined),
}));

const MARK_KEY = "ovumcy.wipe-in-progress";
const DAY = "2026-03-10";
const scheduler = { sync: jest.fn().mockResolvedValue("scheduled") };

// Every secret the app can hold. The local-data key belongs to the storage,
// which this one keeps no key for, and the mark is written by the wipe alone.
const secretKeys = listSecureStoreKeysFromSource()
  .map((entry) => entry.key)
  .filter((key) => key !== "ovumcy.local-data-key" && key !== MARK_KEY);

async function createPhone() {
  const storage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({ ...createDefaultProfileRecord(), cycleLength: 31 });
  await storage.writeBootstrapState({
    ...(await storage.readBootstrapState()),
    hasCompletedOnboarding: true,
  });
  await storage.writeDayLogRecord({ ...createEmptyDayLogRecord(DAY), notes: "before" });
  return { storage, backend: createInMemorySecureStoreBackend(secretKeys) };
}

type Phone = Awaited<ReturnType<typeof createPhone>>;

// The app as it runs until the system ends it before its `lastStep`-th change:
// that change and everything after it never happen. They are refused, not left
// hanging: a hanging one would hold up the stores' queue, which ends with the
// process.
function endedBefore(phone: Phone, lastStep: number) {
  let steps = 0;
  const step = async <T,>(change: () => Promise<T>): Promise<T> => {
    steps += 1;
    if (steps >= lastStep) {
      throw new Error("the app has ended");
    }
    return change();
  };
  const storage: LocalAppStorage = {
    ...phone.storage,
    clearAllLocalData: () => step(() => phone.storage.clearAllLocalData()),
  };
  const backend: InMemorySecureStoreBackend = {
    ...phone.backend,
    deleteItem: (key) => step(() => phone.backend.deleteItem(key)),
    setItem: (key, value) => step(() => phone.backend.setItem(key, value)),
  };
  return { storage, ...createSecretStoresOverBackend(backend), stepsTaken: () => steps };
}

async function launch({ storage, backend }: Phone, onSettled?: () => void) {
  const { syncSecretStore, wipeScopeSecretStores } = createSecretStoresOverBackend(backend);
  await runAppLaunchTasks(storage, scheduler, onSettled, syncSecretStore, wipeScopeSecretStores);
}

async function isWhole({ storage, backend }: Phone) {
  return (
    (await storage.readStoredDayLogRecord(DAY)) !== null &&
    backend.keys().join() === [...secretKeys].sort().join()
  );
}

async function isEmpty({ storage, backend }: Phone) {
  return (
    (await storage.readStoredDayLogRecord(DAY)) === null &&
    (await storage.readProfileRecord()).cycleLength === 28 &&
    backend.keys().length === 0
  );
}

describe("a wipe that the system ended half way", () => {
  it.each([
    ["Clear local data", clearAllLocalSettingsData],
    [
      "the local part of an account deletion",
      (...args: Parameters<typeof clearAllLocalSettingsData>) =>
        finishLocalAccountDeletion(...args, scheduler),
    ],
  ])("is finished at the next start, wherever it stopped (%s)", async (_label, wipe) => {
    let finished = false;
    let stops = 0;
    for (let lastStep = 1; !finished; lastStep += 1) {
      const phone = await createPhone();
      const app = endedBefore(phone, lastStep);
      await wipe(app.storage, app.syncSecretStore, app.wipeScopeSecretStores);
      finished = app.stepsTaken() < lastStep;

      if (!finished) {
        stops += 1;
        // Before the mark is written nothing is deleted either.
        const untouched = lastStep === 1;
        expect(await isWhole(phone)).toBe(untouched);
        await launch(phone);
        expect(await isWhole(phone)).toBe(untouched);
      }
      expect(await isEmpty(phone)).toBe(lastStep > 1);
    }
    // The mark, the database, the mark's next stage and every secret.
    expect(stops).toBeGreaterThan(secretKeys.length);
  });

  it("opens no screen before it is finished", async () => {
    const phone = await createPhone();
    await phone.backend.setItem(MARK_KEY, "all");
    let emptyAtSettle: Promise<boolean> | null = null;

    await launch(phone, () => {
      emptyAtSettle = isEmpty(phone);
    });

    expect(await emptyAtSettle).toBe(true);
  });

  it.each([null, "a value of another version"])(
    "touches nothing at a start without its mark (%s)",
    async (mark) => {
      const phone = await createPhone();
      if (mark !== null) {
        await phone.backend.setItem(MARK_KEY, mark);
      }

      await launch(phone);

      expect(await phone.storage.readStoredDayLogRecord(DAY)).not.toBeNull();
      expect(phone.backend.keys()).toEqual(expect.arrayContaining(secretKeys));
    },
  );

  it("starts the app as usual when the mark cannot be read", async () => {
    const phone = await createPhone();
    const onSettled = jest.fn();

    await launch(
      {
        ...phone,
        backend: { ...phone.backend, getItem: jest.fn().mockRejectedValue(new Error("locked")) },
      },
      onSettled,
    );

    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(await isWhole(phone)).toBe(true);
  });

  it("does not wait for a mark whose read hangs", async () => {
    const phone = await createPhone();
    const onSettled = jest.fn();
    jest.useFakeTimers();
    try {
      const start = launch(
        {
          ...phone,
          backend: { ...phone.backend, getItem: () => new Promise<null>(() => undefined) },
        },
        onSettled,
      );
      await jest.advanceTimersByTimeAsync(WIPE_MARK_READ_TIMEOUT_MS);
      await start;
    } finally {
      jest.useRealTimers();
    }

    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(await isWhole(phone)).toBe(true);
  });
});

describe("a finishing wipe that fails", () => {
  it("clears the rest and tries the failing secret again at the next start, never the new diary", async () => {
    const phone = await createPhone();
    await phone.backend.setItem(MARK_KEY, "all");
    const failing = secretKeys[0] as string;

    await launch({
      ...phone,
      backend: {
        ...phone.backend,
        deleteItem: async (key) => {
          if (key === failing) {
            throw new Error("keychain locked");
          }
          await phone.backend.deleteItem(key);
        },
      },
    });
    expect(phone.backend.keys()).toEqual([failing, MARK_KEY].sort());

    await phone.storage.writeDayLogRecord({ ...createEmptyDayLogRecord(DAY), notes: "after" });
    await launch(phone);

    expect(phone.backend.keys()).toEqual([]);
    expect((await phone.storage.readStoredDayLogRecord(DAY))?.notes).toBe("after");
  });

  it("tries the database again while the old diary is still in it", async () => {
    const phone = await createPhone();
    await phone.backend.setItem(MARK_KEY, "all");

    await launch({
      ...phone,
      storage: {
        ...phone.storage,
        clearAllLocalData: jest.fn().mockRejectedValue(new Error("disk full")),
      },
    });
    expect(await phone.storage.readStoredDayLogRecord(DAY)).not.toBeNull();
    expect(phone.backend.keys()).toEqual([MARK_KEY]);

    await launch(phone);
    expect(await isEmpty(phone)).toBe(true);
  });

  it("does not wipe a new diary when the database was emptied although its reset failed", async () => {
    const phone = await createPhone();
    await phone.backend.setItem(MARK_KEY, "all");

    await launch({
      ...phone,
      storage: {
        ...phone.storage,
        clearAllLocalData: async () => {
          await phone.storage.clearAllLocalData();
          throw new Error("old key not deleted");
        },
      },
    });
    await phone.storage.writeDayLogRecord({ ...createEmptyDayLogRecord(DAY), notes: "after" });
    await launch(phone);

    expect((await phone.storage.readStoredDayLogRecord(DAY))?.notes).toBe("after");
  });

  it("keeps trying when the database cannot even be read", async () => {
    const phone = await createPhone();
    await phone.backend.setItem(MARK_KEY, "all");

    await launch({
      ...phone,
      storage: {
        ...phone.storage,
        clearAllLocalData: jest.fn().mockRejectedValue(new Error("not a database")),
        readBootstrapState: jest.fn().mockRejectedValue(new Error("not a database")),
      },
    });

    expect(await phone.backend.getItem(MARK_KEY)).toBe("all");
  });
});

describe("a wipe whose failure the person is told of", () => {
  it("leaves no mark, so a later start wipes nothing entered since", async () => {
    const phone = await createPhone();
    const { syncSecretStore, wipeScopeSecretStores } = createSecretStoresOverBackend(phone.backend);

    await expect(
      clearAllLocalSettingsData(
        {
          ...phone.storage,
          clearAllLocalData: jest.fn().mockRejectedValue(new Error("disk full")),
        },
        syncSecretStore,
        wipeScopeSecretStores,
      ),
    ).resolves.toEqual({ ok: false, errorCode: "generic" });
    await launch(phone);

    expect(phone.backend.keys()).toEqual([]);
    expect(await phone.storage.readStoredDayLogRecord(DAY)).not.toBeNull();
  });

  it("wipes everything also when no mark can be written", async () => {
    const phone = await createPhone();
    const { syncSecretStore, wipeScopeSecretStores } = createSecretStoresOverBackend({
      ...phone.backend,
      setItem: jest.fn().mockRejectedValue(new Error("keychain full")),
    });

    await expect(
      clearAllLocalSettingsData(phone.storage, syncSecretStore, wipeScopeSecretStores),
    ).resolves.toEqual({ ok: true });
    expect(await isEmpty(phone)).toBe(true);
  });

  it("reports a failure when its mark cannot be deleted", async () => {
    const phone = await createPhone();
    const { syncSecretStore, wipeScopeSecretStores } = createSecretStoresOverBackend({
      ...phone.backend,
      deleteItem: async (key) => {
        if (key === MARK_KEY) {
          throw new Error("keychain locked");
        }
        await phone.backend.deleteItem(key);
      },
    });

    await expect(
      clearAllLocalSettingsData(phone.storage, syncSecretStore, wipeScopeSecretStores),
    ).resolves.toEqual({ ok: false, errorCode: "generic" });
    // What the mark still asks for is the secrets only.
    expect(await phone.backend.getItem(MARK_KEY)).toBe("secrets");
  });
});
