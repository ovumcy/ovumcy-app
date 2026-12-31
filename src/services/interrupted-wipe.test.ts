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
import { finishInterruptedWipe, WIPE_MARK_READ_TIMEOUT_MS } from "./interrupted-wipe-service";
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
  const storage: LocalAppStorage = createVolatileWebAppStorage();
  await storage.writeProfileRecord({ ...createDefaultProfileRecord(), cycleLength: 31 });
  await writeDay(storage, "before");
  return { storage, backend: createInMemorySecureStoreBackend(secretKeys) };
}

type Phone = Awaited<ReturnType<typeof createPhone>>;

async function createMarkedPhone() {
  const phone = await createPhone();
  await createSecretStoresOverBackend(phone.backend).wipeScopeSecretStores.wipeMarkStore.markWipe();
  return phone;
}

function writeDay(storage: LocalAppStorage, notes: string) {
  return storage.writeDayLogRecord({ ...createEmptyDayLogRecord(DAY), notes });
}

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
  return {
    storage,
    ...createSecretStoresOverBackend(backend),
    cameToItsEnd: () => steps < lastStep,
  };
}

function withFailingDelete(phone: Phone, failing: string): Phone {
  return {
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
  };
}

function withFailingReset(phone: Phone): Phone {
  return {
    ...phone,
    storage: {
      ...phone.storage,
      clearAllLocalData: jest.fn().mockRejectedValue(new Error("disk full")),
    },
  };
}

async function launch({ storage, backend }: Phone, onSettled?: () => void) {
  const { syncSecretStore, wipeScopeSecretStores } = createSecretStoresOverBackend(backend);
  await runAppLaunchTasks(storage, scheduler, onSettled, syncSecretStore, wipeScopeSecretStores);
}

function clearLocalData({ storage, backend }: Phone) {
  const { syncSecretStore, wipeScopeSecretStores } = createSecretStoresOverBackend(backend);
  return clearAllLocalSettingsData(storage, syncSecretStore, wipeScopeSecretStores);
}

// What the person stores after a wipe: a day, and the secrets of a new sign-in.
async function startOver({ storage, backend }: Phone) {
  await writeDay(storage, "after");
  for (const key of secretKeys) {
    await backend.setItem(key, "after");
  }
}

async function holdsWhatWasStoredSince({ storage, backend }: Phone) {
  const secrets = await Promise.all(secretKeys.map((key) => backend.getItem(key)));
  return (
    (await storage.readStoredDayLogRecord(DAY))?.notes === "after" &&
    secrets.every((value) => value === "after")
  );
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
    ["Clear local data", createPhone, 1, clearAllLocalSettingsData],
    [
      "the local part of an account deletion",
      createPhone,
      1,
      (...args: Parameters<typeof clearAllLocalSettingsData>) =>
        finishLocalAccountDeletion(...args, scheduler),
    ],
    // Its mark is there before it starts.
    ["the finishing start itself", createMarkedPhone, 0, finishInterruptedWipe],
  ])(
    "is finished at the next start, wherever it stopped (%s)",
    async (_label, createWithMark, stepsBeforeTheMark, wipe) => {
      let finished = false;
      let stops = 0;
      for (let lastStep = 1; !finished; lastStep += 1) {
        const phone = await createWithMark();
        const app = endedBefore(phone, lastStep);
        await wipe(app.storage, app.syncSecretStore, app.wipeScopeSecretStores);
        finished = app.cameToItsEnd();

        // Before the mark is written nothing is deleted either.
        const untouched = lastStep <= stepsBeforeTheMark;
        if (!finished) {
          stops += 1;
          expect(await isWhole(phone)).toBe(untouched);
          await launch(phone);
          expect(await isWhole(phone)).toBe(untouched);
        }
        expect(await isEmpty(phone)).toBe(!untouched);
      }
      // The mark, the database and every secret.
      expect(stops).toBeGreaterThan(secretKeys.length);
    },
  );

  it("opens no screen before it is finished", async () => {
    const phone = await createMarkedPhone();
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

describe("a wipe that came to its end with a failure", () => {
  it.each([
    ["Clear local data", createPhone, clearLocalData],
    ["the finishing start", createMarkedPhone, (phone: Phone) => launch(phone)],
  ])("deletes nothing stored since at a later start (%s)", async (_label, create, wipe) => {
    const failures = [
      withFailingReset,
      (phone: Phone) => withFailingDelete(phone, secretKeys[0] as string),
      (phone: Phone) => withFailingDelete(phone, MARK_KEY),
    ];
    for (const withFailure of failures) {
      const phone = await create();
      await wipe(withFailure(phone));

      await startOver(phone);
      await launch(phone);

      expect(await holdsWhatWasStoredSince(phone)).toBe(true);
    }
  });

  it("still deletes everything else when the finishing start cannot delete one part", async () => {
    const failing = secretKeys[0] as string;
    const keptSecret = await createMarkedPhone();
    await launch(withFailingDelete(keptSecret, failing));
    expect(await keptSecret.storage.readStoredDayLogRecord(DAY)).toBeNull();
    expect(keptSecret.backend.keys()).toEqual([failing]);

    const keptDiary = await createMarkedPhone();
    await launch(withFailingReset(keptDiary));
    expect(keptDiary.backend.keys()).toEqual([]);
  });

  it("reports the failure when only its mark cannot be deleted", async () => {
    await expect(clearLocalData(withFailingDelete(await createPhone(), MARK_KEY))).resolves.toEqual({
      ok: false,
      errorCode: "generic",
    });
  });

  it("wipes everything also when no mark can be written", async () => {
    const phone = await createPhone();

    await expect(
      clearLocalData({
        ...phone,
        backend: {
          ...phone.backend,
          setItem: jest.fn().mockRejectedValue(new Error("keychain full")),
        },
      }),
    ).resolves.toEqual({ ok: true });
    expect(await isEmpty(phone)).toBe(true);
  });
});
