import { createSyncSecretsRecord } from "../security/sync-crypto";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import type { SyncAPIClient } from "./sync-api-client";
import {
  createDefaultSyncPreferencesRecord,
  normalizeSyncPendingBlobWrites,
  withoutSyncPendingBlobWrite,
  SYNC_PENDING_BLOB_WRITES_LIMIT,
  type SyncCapabilityDocument,
  type SyncPendingBlobWrite,
  type SyncPreferencesRecord,
} from "./sync-contract";
import { runSyncUpload } from "./sync-client-service";
import { advanceSyncWipeEpoch } from "./sync-wipe-epoch";

const NOW = new Date("2026-03-20T08:10:00.000Z");
const LOST = { generation: NOW.getTime() - 60_000, checksumSHA256: "lost-write" };

const CAPABILITIES: SyncCapabilityDocument = {
  mode: "self_hosted",
  syncEnabled: true,
  recoverySupported: true,
  pushSupported: false,
  portalSupported: false,
  advancedCloudInsights: false,
  maxDevices: 5,
  maxBlobBytes: 16 << 20,
};

function selfHosted(overrides: Partial<SyncPreferencesRecord> = {}): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted",
    endpointInput: "192.168.1.20:8080",
    normalizedEndpoint: "http://192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "connected",
    lastRemoteGeneration: 100,
    lastSyncedAt: "2026-03-19T08:00:00.000Z",
    ...overrides,
  };
}

function storedBlob(write: SyncPendingBlobWrite, updatedAt = "2026-03-20T08:09:00.000Z") {
  return {
    schemaVersion: 1,
    generation: write.generation,
    checksumSHA256: write.checksumSHA256,
    ciphertextBase64: "",
    ciphertextSize: 0,
    updatedAt,
  };
}

async function setup(stored: SyncPreferencesRecord, preferences = selfHosted()) {
  const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(false);
  const storage = createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn().mockResolvedValue(stored),
  });
  const prepared = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
  const secretStore = createSyncSecretStoreMock({
    ...prepared.record,
    authSessionToken: "session-1",
    authSessionBaseURL: "https://192.168.1.20:8080",
  });
  const api = {
    getCapabilities: jest.fn().mockResolvedValue({ ok: true, capabilities: CAPABILITIES }),
    getRecoveryKey: jest
      .fn()
      .mockResolvedValue({ ok: true, recoveryKey: prepared.record.wrappedKey }),
    putRecoveryKey: jest.fn(),
    getBlob: jest.fn(),
    putBlob: jest.fn(),
    rekey: jest.fn(),
  };
  const upload = (stepUp?: { currentPassword: string }) =>
    runSyncUpload(
      storage,
      secretStore,
      preferences,
      NOW,
      () => api as unknown as SyncAPIClient,
      jest.fn(),
      { confirmUploadOverExistingBackup },
      stepUp,
    );
  return { storage, api, upload, confirmUploadOverExistingBackup };
}

function acceptPut(api: Awaited<ReturnType<typeof setup>>["api"]) {
  api.putBlob.mockImplementation(async (_token: string, input: SyncPendingBlobWrite) => ({
    ok: true,
    blob: storedBlob(input, NOW.toISOString()),
  }));
}

describe("an upload after a write whose reply was lost", () => {
  it("retries against its own earlier blob instead of reporting another device", async () => {
    const { storage, api, upload } = await setup(selfHosted({ pendingBlobWrites: [LOST] }));
    api.putBlob.mockResolvedValueOnce({ ok: false, errorCode: "stale_generation" });
    api.getBlob.mockResolvedValue({ ok: true, blob: storedBlob(LOST) });
    acceptPut(api);

    const result = await upload();

    expect(result.ok).toBe(true);
    expect(api.putBlob).toHaveBeenCalledTimes(2);
    expect(api.putBlob.mock.calls[0]![1]).toEqual(
      expect.objectContaining({ expectedGeneration: 100 }),
    );
    expect(api.putBlob.mock.calls[1]![1]).toEqual(
      expect.objectContaining({ expectedGeneration: LOST.generation }),
    );
    expect(storage.writeSyncPreferencesRecord).toHaveBeenLastCalledWith(
      expect.objectContaining({ setupStatus: "connected" }),
      { pendingBlobWrites: [] },
    );
  });

  it("still refuses a stored blob that matches no write of its own", async () => {
    const { api, upload } = await setup(selfHosted({ pendingBlobWrites: [LOST] }));
    api.putBlob.mockResolvedValueOnce({ ok: false, errorCode: "stale_generation" });
    api.getBlob.mockResolvedValue({
      ok: true,
      blob: storedBlob({ generation: LOST.generation, checksumSHA256: "other-device" }),
    });

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "remote_backup_changed" });
    expect(api.putBlob).toHaveBeenCalledTimes(1);
  });

  it("records the write before its PUT", async () => {
    const { storage, api, upload } = await setup(selfHosted({ pendingBlobWrites: [LOST] }));
    let recordedBeforePut: unknown;
    api.putBlob.mockImplementation(async (_token: string, input: SyncPendingBlobWrite) => {
      recordedBeforePut = jest.mocked(storage.appendSyncPendingBlobWrite).mock.calls[0]?.[0];
      return { ok: true, blob: storedBlob(input, NOW.toISOString()) };
    });

    await upload();

    expect(recordedBeforePut).toEqual({
      generation: NOW.getTime(),
      checksumSHA256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  it("seals above a pending write the floor never learned", async () => {
    const ahead = { generation: NOW.getTime() + 5_000, checksumSHA256: "ahead" };
    const { api, upload } = await setup(selfHosted({ pendingBlobWrites: [ahead] }));
    acceptPut(api);

    await upload();

    expect(api.putBlob.mock.calls[0]![1]).toEqual(
      expect.objectContaining({ generation: ahead.generation + 1 }),
    );
  });

  it("matches a mark whatever the case of the server's checksum", async () => {
    const mark = { generation: LOST.generation, checksumSHA256: "abcdef" };
    const { api, upload } = await setup(selfHosted({ pendingBlobWrites: [mark] }));
    api.putBlob.mockResolvedValueOnce({ ok: false, errorCode: "stale_generation" });
    api.getBlob.mockResolvedValue({
      ok: true,
      blob: storedBlob({ generation: mark.generation, checksumSHA256: "ABCDEF" }),
    });
    acceptPut(api);

    const result = await upload();

    expect(result.ok).toBe(true);
    expect(api.putBlob).toHaveBeenCalledTimes(2);
  });

  it("ignores a mark further ahead than the server's write ceiling", async () => {
    const refused = { generation: NOW.getTime() + 24 * 60 * 60 * 1000, checksumSHA256: "ahead" };
    const { api, upload } = await setup(selfHosted({ pendingBlobWrites: [refused] }));
    acceptPut(api);

    await upload();

    expect(api.putBlob.mock.calls[0]![1]).toEqual(
      expect.objectContaining({ generation: NOW.getTime() }),
    );
  });

  it("records the mark before an atomic rekey too", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.getCapabilities.mockResolvedValue({
      ok: true,
      capabilities: { ...CAPABILITIES, atomicRekey: true },
    });
    api.getRecoveryKey.mockResolvedValue({ ok: false, errorCode: "recovery_package_not_found" });
    api.rekey.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    api.getBlob
      .mockResolvedValueOnce({ ok: true, blob: storedBlob({ generation: 100, checksumSHA256: "s" }) })
      .mockResolvedValue({ ok: false, errorCode: "network_failed" });

    const result = await upload({ currentPassword: "owner password" });

    expect(result).toEqual(expect.objectContaining({ ok: false, errorCode: "network_failed" }));
    expect(api.rekey).toHaveBeenCalledTimes(1);
    expect(storage.appendSyncPendingBlobWrite).toHaveBeenCalledWith(
      expect.objectContaining({ generation: NOW.getTime() }),
    );
  });

  it("records the mark before the recovery-key package is written", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.getRecoveryKey.mockResolvedValue({ ok: false, errorCode: "recovery_package_not_found" });
    api.getBlob.mockResolvedValue({ ok: false, errorCode: "blob_not_found" });
    let recordedBeforePackage = false;
    api.putRecoveryKey.mockImplementation(async () => {
      recordedBeforePackage =
        jest.mocked(storage.appendSyncPendingBlobWrite).mock.calls.length === 1;
      return { ok: true };
    });
    acceptPut(api);

    await upload({ currentPassword: "owner password" });

    expect(api.putRecoveryKey).toHaveBeenCalled();
    expect(recordedBeforePackage).toBe(true);
  });

  it.each([
    [
      "the record cannot be re-read",
      (storage: ReturnType<typeof createLocalAppStorageMock>) =>
        jest
          .mocked(storage.readSyncPreferencesRecord)
          .mockResolvedValueOnce(selfHosted())
          .mockRejectedValueOnce(new Error("unreadable"))
          .mockResolvedValue(selfHosted()),
    ],
    [
      "the mark cannot be written",
      (storage: ReturnType<typeof createLocalAppStorageMock>) =>
        jest
          .mocked(storage.appendSyncPendingBlobWrite)
          .mockRejectedValueOnce(new Error("disk full")),
    ],
  ])(
    "a 409 on an own write with no pending marker never leads to a silent restore over newer edits: writes nothing when %s",
    async (_case, breakStorage) => {
      const { storage, api, upload } = await setup(selfHosted());
      breakStorage(storage);
      acceptPut(api);

      const result = await upload();

      expect(result).toEqual({ ok: false, errorCode: "generic" });
      expect(api.putRecoveryKey).not.toHaveBeenCalled();
      expect(api.putBlob).not.toHaveBeenCalled();
      expect(api.rekey).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["a rate limit", { ok: false, errorCode: "rate_limited" }],
    ["a lost answer", { ok: false, errorCode: "network_failed" }],
  ])(
    "drops its own mark when the recovery-key step stops on %s before any blob write",
    async (_case, packageResult) => {
      const { storage, api, upload } = await setup(selfHosted());
      api.getRecoveryKey.mockResolvedValue({ ok: false, errorCode: "recovery_package_not_found" });
      api.getBlob.mockResolvedValue({ ok: false, errorCode: "blob_not_found" });
      api.putRecoveryKey.mockResolvedValue(packageResult);
      acceptPut(api);

      const result = await upload({ currentPassword: "owner password" });

      expect(result).toEqual(expect.objectContaining({ ok: false }));
      expect(api.putBlob).not.toHaveBeenCalled();
      const [mark] = jest.mocked(storage.appendSyncPendingBlobWrite).mock.calls[0] ?? [];
      expect(mark).toBeDefined();
      expect(storage.dropSyncPendingBlobWrite).toHaveBeenCalledWith(mark);
    },
  );

  it("keeps its mark when the blob write itself may have landed", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.putBlob.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    api.getBlob.mockResolvedValue({ ok: false, errorCode: "network_failed" });

    await upload();

    expect(storage.appendSyncPendingBlobWrite).toHaveBeenCalledTimes(1);
    expect(storage.dropSyncPendingBlobWrite).not.toHaveBeenCalled();
  });

  it.each(["rate_limited", "invalid_blob", "unauthorized", "sync_disabled"])(
    "drops its mark when the blob write is refused with %s",
    async (errorCode) => {
      const { storage, api, upload } = await setup(selfHosted());
      api.putBlob.mockResolvedValue({ ok: false, errorCode });

      await upload();

      const [mark] = jest.mocked(storage.appendSyncPendingBlobWrite).mock.calls[0] ?? [];
      expect(mark).toBeDefined();
      expect(storage.dropSyncPendingBlobWrite).toHaveBeenCalledWith(mark);
    },
  );

  it("still reports a refused blob write when its mark cannot be dropped", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.putBlob.mockResolvedValue({ ok: false, errorCode: "invalid_blob" });
    jest.mocked(storage.dropSyncPendingBlobWrite).mockRejectedValueOnce(new Error("disk full"));

    const result = await upload();

    expect(result).toEqual(expect.objectContaining({ ok: false }));
    expect(storage.dropSyncPendingBlobWrite).toHaveBeenCalledTimes(1);
  });

  it("drops its mark when a stale write is answered by another device's blob", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.putBlob.mockResolvedValue({ ok: false, errorCode: "stale_generation" });
    api.getBlob.mockResolvedValue({
      ok: true,
      blob: storedBlob({ generation: LOST.generation, checksumSHA256: "other-device" }),
    });

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "remote_backup_changed" });
    expect(storage.dropSyncPendingBlobWrite).toHaveBeenCalledTimes(1);
  });

  it.each(["generic", "server_busy", "invalid_response"])(
    "keeps its mark when the blob write fails with %s",
    async (errorCode) => {
      const { storage, api, upload } = await setup(selfHosted());
      api.putBlob.mockResolvedValue({ ok: false, errorCode });
      api.getBlob.mockResolvedValue({ ok: false, errorCode: "network_failed" });

      await upload();

      expect(storage.appendSyncPendingBlobWrite).toHaveBeenCalledTimes(1);
      expect(storage.dropSyncPendingBlobWrite).not.toHaveBeenCalled();
    },
  );

  it("keeps its mark when a refusal follows a retry whose reply was lost", async () => {
    const { storage, api, upload } = await setup(selfHosted({ pendingBlobWrites: [LOST] }));
    api.putBlob
      .mockResolvedValueOnce({ ok: false, errorCode: "stale_generation" })
      .mockResolvedValueOnce({ ok: false, errorCode: "network_failed" });
    api.getBlob
      .mockResolvedValueOnce({ ok: true, blob: storedBlob(LOST) })
      .mockResolvedValueOnce({ ok: false, errorCode: "rate_limited" });

    await upload();

    expect(api.putBlob).toHaveBeenCalledTimes(2);
    expect(storage.dropSyncPendingBlobWrite).not.toHaveBeenCalled();
  });

  it("does not put an old target back as connected when the target changed during the write", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.putBlob.mockImplementation(async (_token: string, input: SyncPendingBlobWrite) => {
      jest
        .mocked(storage.readSyncPreferencesRecord)
        .mockResolvedValue(selfHosted({ normalizedEndpoint: "http://192.168.1.30:8080" }));
      return { ok: true, blob: storedBlob(input, NOW.toISOString()) };
    });

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("writes no preferences when the record cannot be re-read after the write", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.putBlob.mockImplementation(async (_token: string, input: SyncPendingBlobWrite) => {
      jest.mocked(storage.readSyncPreferencesRecord).mockRejectedValue(new Error("db locked"));
      return { ok: true, blob: storedBlob(input, NOW.toISOString()) };
    });

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    expect(storage.dropSyncPendingBlobWrite).not.toHaveBeenCalled();
  });

  it("probes and asks when the stored floor is unusable", async () => {
    const { api, upload, confirmUploadOverExistingBackup } = await setup(
      selfHosted({ lastRemoteGeneration: -1 }),
      selfHosted({ lastRemoteGeneration: -1 }),
    );
    api.getBlob.mockResolvedValue({
      ok: true,
      blob: storedBlob({ generation: LOST.generation, checksumSHA256: "other-device" }),
    });
    acceptPut(api);

    const result = await upload();

    expect(confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
    expect(api.putBlob).not.toHaveBeenCalled();
  });

  it("gives a new account on the same target none of this write's floor", async () => {
    const { storage, api, upload } = await setup(selfHosted({ accountId: "account-a" }));
    api.putBlob.mockImplementation(async (_token: string, input: SyncPendingBlobWrite) => {
      jest
        .mocked(storage.readSyncPreferencesRecord)
        .mockResolvedValue(selfHosted({ accountId: "account-b", lastRemoteGeneration: null }));
      return { ok: true, blob: storedBlob(input, NOW.toISOString()) };
    });

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("surfaces a failed final write instead of reporting it unprepared", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    acceptPut(api);
    jest.mocked(storage.writeSyncPreferencesRecord).mockRejectedValueOnce(new Error("disk full"));

    await expect(upload()).rejects.toThrow("disk full");
  });

  it("never overwrites a sign-in that lands after the blob write", async () => {
    const { storage, api, upload } = await setup(selfHosted({ accountId: "account-a" }));
    let state = selfHosted({ accountId: "account-a" });
    const signedIn = selfHosted({ accountId: "account-b", lastRemoteGeneration: null });
    let signInLanded = false;
    let blobWritten = false;
    jest.mocked(storage.readSyncPreferencesRecord).mockImplementation(async () => {
      const read = state;
      if (blobWritten && !signInLanded) {
        signInLanded = true;
        state = signedIn;
      }
      return read;
    });
    jest.mocked(storage.writeSyncPreferencesRecord).mockImplementation(async (record) => {
      state = record;
    });
    jest.mocked(storage.updateSyncPreferencesRecord).mockImplementation(async (update) => {
      const next = update(state);
      if (next) {
        state = next.record;
      }
      return next?.record ?? null;
    });
    api.putBlob.mockImplementation(async (_token: string, input: SyncPendingBlobWrite) => {
      blobWritten = true;
      return { ok: true, blob: storedBlob(input, NOW.toISOString()) };
    });

    await upload();
    if (!signInLanded) {
      state = signedIn;
    }

    expect(state).toEqual(signedIn);
  });

  it("probes and asks when the stored record lost its floor after the caller read its copy", async () => {
    const { api, upload, confirmUploadOverExistingBackup } = await setup(
      selfHosted({ lastRemoteGeneration: null, lastSyncedAt: null }),
      selfHosted(),
    );
    api.getBlob.mockResolvedValue({
      ok: true,
      blob: storedBlob({ generation: LOST.generation, checksumSHA256: "other-device" }),
    });
    acceptPut(api);

    const result = await upload();

    expect(api.getBlob).toHaveBeenCalledTimes(1);
    expect(confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
    expect(api.putBlob).not.toHaveBeenCalled();
  });

  it("still fails the upload when its mark cannot be dropped", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.getRecoveryKey.mockResolvedValue({ ok: false, errorCode: "recovery_package_not_found" });
    api.getBlob.mockResolvedValue({ ok: false, errorCode: "blob_not_found" });
    api.putRecoveryKey.mockResolvedValue({ ok: false, errorCode: "rate_limited" });
    jest.mocked(storage.dropSyncPendingBlobWrite).mockRejectedValueOnce(new Error("disk full"));

    const result = await upload({ currentPassword: "owner password" });

    expect(result).toEqual(
      expect.objectContaining({ ok: false, errorCode: "recovery_key_step_up_rate_limited" }),
    );
  });

  it("writes nothing when the stored sync target is no longer the caller's", async () => {
    const { storage, api, upload } = await setup(
      selfHosted({ normalizedEndpoint: "http://192.168.1.30:8080" }),
    );
    acceptPut(api);

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.appendSyncPendingBlobWrite).not.toHaveBeenCalled();
    expect(api.putRecoveryKey).not.toHaveBeenCalled();
    expect(api.putBlob).not.toHaveBeenCalled();
    expect(api.rekey).not.toHaveBeenCalled();
  });

  it("writes nothing to the server when a wipe lands while the mark is recorded", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    jest.mocked(storage.appendSyncPendingBlobWrite).mockImplementationOnce(async () => {
      advanceSyncWipeEpoch();
    });
    acceptPut(api);

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(api.putRecoveryKey).not.toHaveBeenCalled();
    expect(api.putBlob).not.toHaveBeenCalled();
  });

  it("writes nothing to the server when a wipe lands before the mark is recorded", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.getCapabilities.mockImplementationOnce(async () => {
      jest.mocked(storage.readSyncPreferencesRecord).mockImplementationOnce(async () => {
        advanceSyncWipeEpoch();
        return selfHosted();
      });
      return { ok: true, capabilities: CAPABILITIES };
    });
    acceptPut(api);

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.appendSyncPendingBlobWrite).not.toHaveBeenCalled();
    expect(api.putRecoveryKey).not.toHaveBeenCalled();
    expect(api.putBlob).not.toHaveBeenCalled();
  });

  it("lets the blob follow a wipe that landed after the mark", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    const wrappedKey = (await api.getRecoveryKey()).recoveryKey;
    api.getRecoveryKey.mockImplementation(async () => {
      advanceSyncWipeEpoch();
      return { ok: true, recoveryKey: wrappedKey };
    });
    acceptPut(api);

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(storage.appendSyncPendingBlobWrite).toHaveBeenCalledTimes(1);
    expect(api.putBlob).toHaveBeenCalledTimes(1);
  });
});

describe("a first upload whose earlier reply was lost", () => {
  const neverSynced = () => selfHosted({ lastRemoteGeneration: null, lastSyncedAt: null });

  // Every floor reset outside upload and restore (a sign-in that leaves no
  // floor, a guest accept, a new key) drops the marks, so a mark left here
  // was sealed from this database since the floor was last reset.
  it("skips the overwrite confirm when the probed blob is its own pending write", async () => {
    const { api, upload, confirmUploadOverExistingBackup } = await setup(
      selfHosted({ lastRemoteGeneration: null, lastSyncedAt: null, pendingBlobWrites: [LOST] }),
      neverSynced(),
    );
    api.getBlob.mockResolvedValue({ ok: true, blob: storedBlob(LOST) });
    acceptPut(api);

    const result = await upload();

    expect(result).toEqual(expect.objectContaining({ ok: true }));
    expect(confirmUploadOverExistingBackup).not.toHaveBeenCalled();
    expect(api.putBlob).toHaveBeenCalledTimes(1);
  });

  it("still asks when its own mark belongs to another sync target", async () => {
    const { api, upload, confirmUploadOverExistingBackup } = await setup(
      selfHosted({
        lastRemoteGeneration: null,
        lastSyncedAt: null,
        normalizedEndpoint: "http://192.168.1.30:8080",
        pendingBlobWrites: [LOST],
      }),
      neverSynced(),
    );
    api.getBlob.mockResolvedValue({ ok: true, blob: storedBlob(LOST) });
    acceptPut(api);

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
    expect(confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
    expect(api.putBlob).not.toHaveBeenCalled();
  });

  it("still asks before replacing a probed blob that is not its own", async () => {
    const { api, upload, confirmUploadOverExistingBackup } = await setup(
      selfHosted({ lastRemoteGeneration: null, lastSyncedAt: null, pendingBlobWrites: [LOST] }),
      neverSynced(),
    );
    api.getBlob.mockResolvedValue({
      ok: true,
      blob: storedBlob({ generation: LOST.generation, checksumSHA256: "other-device" }),
    });
    acceptPut(api);

    const result = await upload();

    expect(result).toEqual({ ok: false, errorCode: "upload_over_backup_declined" });
    expect(confirmUploadOverExistingBackup).toHaveBeenCalledTimes(1);
    expect(api.putBlob).not.toHaveBeenCalled();
  });
});

describe("withoutSyncPendingBlobWrite", () => {
  it("drops only the entry with the same generation and checksum", () => {
    const other = { generation: LOST.generation, checksumSHA256: "other" };

    expect(withoutSyncPendingBlobWrite(undefined, LOST)).toEqual([]);
    expect(withoutSyncPendingBlobWrite([LOST, other], LOST)).toEqual([other]);
  });
});

describe("normalizeSyncPendingBlobWrites", () => {
  it("drops malformed entries and keeps the newest up to the limit", () => {
    const valid = Array.from({ length: SYNC_PENDING_BLOB_WRITES_LIMIT + 2 }, (_, index) => ({
      generation: index + 1,
      checksumSHA256: `c${index}`,
    }));

    expect(normalizeSyncPendingBlobWrites("nope")).toEqual([]);
    expect(
      normalizeSyncPendingBlobWrites([
        null,
        { generation: 0, checksumSHA256: "zero" },
        { generation: 1.5, checksumSHA256: "fraction" },
        { generation: 2, checksumSHA256: "" },
        { generation: 3, checksumSHA256: "ok" },
      ]),
    ).toEqual([{ generation: 3, checksumSHA256: "ok" }]);
    expect(normalizeSyncPendingBlobWrites(valid)).toEqual(
      valid.slice(-SYNC_PENDING_BLOB_WRITES_LIMIT),
    );
  });
});
