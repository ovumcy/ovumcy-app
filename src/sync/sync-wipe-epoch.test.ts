import { createSyncSecretsRecord } from "../security/sync-crypto";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { wipeOnSecretsWrite } from "../test/wipe-on-secrets-write";
import {
  advanceSyncWipeEpoch,
  readSyncWipeEpoch,
  runSyncWipe,
  writeSyncSecretsUnlessWiped,
} from "./sync-wipe-epoch";

const RECORD = createSyncSecretsRecord("Pixel 7", new Date("2026-03-20T08:00:00.000Z")).record;

describe("sync wipe epoch", () => {
  it("changes on every advance", () => {
    const before = readSyncWipeEpoch();
    advanceSyncWipeEpoch();
    const middle = readSyncWipeEpoch();
    advanceSyncWipeEpoch();

    expect(middle).not.toBe(before);
    expect(readSyncWipeEpoch()).not.toBe(middle);
  });
});

describe("writeSyncSecretsUnlessWiped", () => {
  it("writes the record while the epoch holds", async () => {
    const secretStore = createSyncSecretStoreMock(null);

    await expect(writeSyncSecretsUnlessWiped(secretStore, RECORD, readSyncWipeEpoch())).resolves.toBe(true);
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(RECORD);
  });

  it("writes nothing once a wipe moved the epoch", async () => {
    const secretStore = createSyncSecretStoreMock(null);
    const epoch = readSyncWipeEpoch();
    advanceSyncWipeEpoch();
    const write = jest.spyOn(secretStore, "writeSyncSecrets");

    await expect(writeSyncSecretsUnlessWiped(secretStore, RECORD, epoch)).resolves.toBe(false);
    expect(write).not.toHaveBeenCalled();
  });

  it("clears the record again when a wipe lands during the write", async () => {
    const secretStore = createSyncSecretStoreMock(null);
    wipeOnSecretsWrite(secretStore);

    await expect(writeSyncSecretsUnlessWiped(secretStore, RECORD, readSyncWipeEpoch())).resolves.toBe(false);
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
  });

  it("answers false when that clear fails", async () => {
    const secretStore = createSyncSecretStoreMock(null);
    wipeOnSecretsWrite(secretStore);
    jest.spyOn(secretStore, "clearSyncSecrets").mockRejectedValue(new Error("keychain locked"));

    await expect(writeSyncSecretsUnlessWiped(secretStore, RECORD, readSyncWipeEpoch())).resolves.toBe(false);
  });
});

describe("runSyncWipe", () => {
  it("matches no epoch while it runs, nor the one read before it", async () => {
    const before = readSyncWipeEpoch();
    let during = 0;

    await runSyncWipe(async () => {
      during = readSyncWipeEpoch();
      expect(readSyncWipeEpoch()).not.toBe(before);
    });

    expect(during === readSyncWipeEpoch()).toBe(false);
    expect(during === during).toBe(false);
    expect(readSyncWipeEpoch()).not.toBe(before);
  });

  it("ends the wipe when it throws", async () => {
    await expect(
      runSyncWipe(async () => {
        throw new Error("reset failed");
      }),
    ).rejects.toThrow("reset failed");

    const epoch = readSyncWipeEpoch();
    expect(Number.isNaN(epoch)).toBe(false);
  });

  it("stays a wipe until the outer one of two nested wipes ends", async () => {
    await runSyncWipe(async () => {
      await runSyncWipe(async () => undefined);
      expect(Number.isNaN(readSyncWipeEpoch())).toBe(true);
    });

    expect(Number.isNaN(readSyncWipeEpoch())).toBe(false);
  });
});

describe("writeSyncSecretsUnlessWiped during a wipe", () => {
  it("writes nothing with an epoch read after the wipe's secret clear", async () => {
    const secretStore = createSyncSecretStoreMock(null);
    const write = jest.spyOn(secretStore, "writeSyncSecrets");

    await runSyncWipe(async () => {
      await secretStore.clearSyncSecrets();
      await expect(
        writeSyncSecretsUnlessWiped(secretStore, RECORD, readSyncWipeEpoch()),
      ).resolves.toBe(false);
    });

    expect(write).not.toHaveBeenCalled();
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
  });
});
