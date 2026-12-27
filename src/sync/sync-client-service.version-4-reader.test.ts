import { fromByteArray } from "base64-js";

import { createEmptyDayLogRecord } from "../models/day-log";
import {
  buildSyncPayloadAad,
  createSyncSecretsRecord,
  encryptSyncPayload,
} from "../security/sync-crypto";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import type { SyncAPIClient } from "./sync-api-client";
import { runSyncRestore, runSyncUpload } from "./sync-client-service";
import { createDefaultSyncPreferencesRecord } from "./sync-contract";
import type * as SyncSnapshotService from "./sync-snapshot-service";

// The client as a build that reads snapshots up to version 4 runs it, against a
// backup this build writes.
jest.mock("./sync-snapshot-service", () => ({
  ...jest.requireActual<typeof SyncSnapshotService>("./sync-snapshot-service"),
  SYNC_SNAPSHOT_SCHEMA_VERSION: 4,
}));

const writer = jest.requireActual<typeof SyncSnapshotService>("./sync-snapshot-service");

const NOW = new Date("2026-03-20T08:10:00.000Z");
const BASE_URL = "https://192.168.1.20:8080";
const GENERATION = 5;

const secrets = createSyncSecretsRecord("Pixel 7", NOW).record;
const preferences = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "self_hosted" as const,
  endpointInput: BASE_URL,
  normalizedEndpoint: BASE_URL,
  deviceLabel: "Pixel 7",
  setupStatus: "connected" as const,
  preparedAt: "2026-03-20T08:00:00.000Z",
};

async function setup() {
  const source = createVolatileWebAppStorage();
  await source.writeDayLogRecord({
    ...createEmptyDayLogRecord("2026-03-11"),
    isPeriod: true,
    autoFilledFrom: "2026-03-10",
  });
  const snapshot = await writer.buildSyncSnapshot(source, NOW);
  const ciphertext = new TextEncoder().encode(
    JSON.stringify(
      encryptSyncPayload(
        secrets.masterKeyHex,
        writer.encodeSyncSnapshot(snapshot),
        buildSyncPayloadAad(snapshot.schemaVersion, GENERATION),
      ),
    ),
  );
  const putBlob = jest.fn();
  const client = {
    getCapabilities: jest.fn().mockResolvedValue({
      ok: true,
      capabilities: {
        mode: "self_hosted",
        syncEnabled: true,
        recoverySupported: false,
        pushSupported: false,
        portalSupported: false,
        advancedCloudInsights: false,
        maxDevices: 5,
        maxBlobBytes: 16 << 20,
      },
    }),
    getBlob: jest.fn().mockResolvedValue({
      ok: true,
      blob: {
        schemaVersion: snapshot.schemaVersion,
        generation: GENERATION,
        checksumSHA256: "aa",
        ciphertextBase64: fromByteArray(ciphertext),
        ciphertextSize: ciphertext.byteLength,
        updatedAt: NOW.toISOString(),
      },
    }),
    putBlob,
  } as unknown as SyncAPIClient;
  return {
    snapshot,
    client,
    putBlob,
    storage: createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
    }),
    secretStore: createSyncSecretStoreMock({
      ...secrets,
      authSessionToken: "session-1",
      authSessionBaseURL: BASE_URL,
    }),
  };
}

describe("a build that reads sync snapshots up to version 4", () => {
  it("asks for an app update instead of restoring a version 5 backup, touching nothing", async () => {
    const { snapshot, client, storage, secretStore } = await setup();
    expect(snapshot.schemaVersion).toBe(5);

    const result = await runSyncRestore(storage, secretStore, preferences, () => client);

    expect(result).toEqual({ ok: false, errorCode: "backup_from_newer_app" });
    expect(storage.replaceAllLocalData).not.toHaveBeenCalled();
    expect(storage.writeDayLogRecord).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("asks for an app update instead of a first upload over a version 5 backup, sending nothing", async () => {
    const { client, putBlob, storage, secretStore } = await setup();
    const confirmUploadOverExistingBackup = jest.fn().mockResolvedValue(true);

    const result = await runSyncUpload(
      storage,
      secretStore,
      preferences,
      NOW,
      () => client,
      undefined,
      { confirmUploadOverExistingBackup },
    );

    expect(result).toEqual({ ok: false, errorCode: "backup_from_newer_app" });
    expect(confirmUploadOverExistingBackup).not.toHaveBeenCalled();
    expect(putBlob).not.toHaveBeenCalled();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });
});
