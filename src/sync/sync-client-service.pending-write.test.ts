import { createSyncSecretsRecord } from "../security/sync-crypto";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import type { SyncAPIClient } from "./sync-api-client";
import {
  createDefaultSyncPreferencesRecord,
  normalizeSyncPendingBlobWrites,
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

async function setup(stored: SyncPreferencesRecord) {
  const preferences = selfHosted();
  const storage = createLocalAppStorageMock({
    readSyncPreferencesRecord: jest.fn().mockResolvedValue(stored),
  });
  const prepared = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z"));
  const secretStore = createSyncSecretStoreMock({
    ...prepared.record,
    authSessionToken: "session-1",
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
      undefined,
      stepUp,
    );
  return { storage, api, upload };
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
    expect(api.putBlob.mock.calls[0][1]).toEqual(
      expect.objectContaining({ expectedGeneration: 100 }),
    );
    expect(api.putBlob.mock.calls[1][1]).toEqual(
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

  it("records the write before its PUT and keeps the earlier ones", async () => {
    const { storage, api, upload } = await setup(selfHosted({ pendingBlobWrites: [LOST] }));
    let recordedBeforePut: unknown;
    api.putBlob.mockImplementation(async (_token: string, input: SyncPendingBlobWrite) => {
      recordedBeforePut = jest.mocked(storage.writeSyncPreferencesRecord).mock.calls[0]?.[1];
      return { ok: true, blob: storedBlob(input, NOW.toISOString()) };
    });

    await upload();

    expect(recordedBeforePut).toEqual({
      pendingBlobWrites: [LOST, { generation: NOW.getTime(), checksumSHA256: expect.any(String) }],
    });
  });

  it("seals above a pending write the floor never learned", async () => {
    const ahead = { generation: NOW.getTime() + 5_000, checksumSHA256: "ahead" };
    const { api, upload } = await setup(selfHosted({ pendingBlobWrites: [ahead] }));
    acceptPut(api);

    await upload();

    expect(api.putBlob.mock.calls[0][1]).toEqual(
      expect.objectContaining({ generation: ahead.generation + 1 }),
    );
  });

  it("keeps a mark another upload stored after this one started", async () => {
    const other = { generation: NOW.getTime() - 30_000, checksumSHA256: "other-upload" };
    const { storage, api, upload } = await setup(selfHosted({ pendingBlobWrites: [LOST] }));
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValueOnce(selfHosted({ pendingBlobWrites: [LOST] }))
      .mockResolvedValue(selfHosted({ pendingBlobWrites: [LOST, other] }));
    acceptPut(api);

    await upload();

    expect(jest.mocked(storage.writeSyncPreferencesRecord).mock.calls[0][1]).toEqual({
      pendingBlobWrites: [LOST, other, expect.objectContaining({ generation: NOW.getTime() })],
    });
  });

  it("ignores a mark further ahead than the server's write ceiling", async () => {
    const refused = { generation: NOW.getTime() + 24 * 60 * 60 * 1000, checksumSHA256: "ahead" };
    const { api, upload } = await setup(selfHosted({ pendingBlobWrites: [refused] }));
    acceptPut(api);

    await upload();

    expect(api.putBlob.mock.calls[0][1]).toEqual(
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
    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(expect.anything(), {
      pendingBlobWrites: [expect.objectContaining({ generation: NOW.getTime() })],
    });
  });

  it("uploads without the mark when the record cannot be re-read before the PUT", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    jest
      .mocked(storage.readSyncPreferencesRecord)
      .mockResolvedValueOnce(selfHosted())
      .mockRejectedValueOnce(new Error("unreadable"))
      .mockResolvedValue(selfHosted());
    acceptPut(api);

    const result = await upload();

    expect(result.ok).toBe(true);
    expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledTimes(1);
  });

  it("records no mark after a wipe that landed before the PUT", async () => {
    const { storage, api, upload } = await setup(selfHosted());
    api.getRecoveryKey.mockImplementation(async () => {
      advanceSyncWipeEpoch();
      return { ok: false, errorCode: "network_failed" };
    });
    acceptPut(api);

    await upload();

    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ pendingBlobWrites: expect.arrayContaining([expect.anything()]) }),
    );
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
