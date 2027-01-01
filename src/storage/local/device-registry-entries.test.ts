import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createEmptyDayLogRecord } from "../../models/day-log";
import { createInMemoryLocalDataKeyStore } from "../../security/local-data-key-store";
import { mayBeAttempt, readPhraseNote, updatePhraseNote } from "../../sync/phrase-note";
import { createDefaultSyncPreferencesRecord } from "../../sync/sync-contract";
import { readSyncWipeEpoch } from "../../sync/sync-wipe-epoch";
import { createNodeSqliteStorage } from "../../test/create-node-sqlite-storage";
import { createDefaultBootstrapState, type LocalAppStorage } from "./storage-contract";
import { createVolatileWebAppStorage } from "./volatile-web-app-storage";

const TABLE = "device_registry_entries";
const day = { ...createEmptyDayLogRecord("2026-12-20"), mood: 3 };
const entry = (name: string) => ({ body: `body-${name}`, sig: "ab".repeat(64) });
const chain = [entry("0"), { ...entry("1"), cosig: "cd".repeat(64) }, entry("2")];
const replacedBackup = {
  schemaVersion: 6,
  generation: 4,
  checksumSHA256: "ab".repeat(32),
  ciphertextBase64: "c2VhbGVkIGJhY2t1cA==",
  ciphertextSize: 13,
  updatedAt: "2026-12-20T00:00:00Z",
};
const always = () => true;

async function restoreDiary(storage: LocalAppStorage): Promise<void> {
  const profile = await storage.readProfileRecord();
  await storage.replaceAllLocalData(() => ({
    bootstrapState: createDefaultBootstrapState(),
    profile,
    syncPreferences: createDefaultSyncPreferencesRecord(),
    symptomRecords: [],
    dayLogs: [day],
    pregnancies: [],
    kickSessions: [],
    contractionSessions: [],
    postpartumRecords: [],
    screeningResponses: [],
  }));
}

describe.each([
  ["the phone's database", () => createNodeSqliteStorage().storage],
  ["the browser's memory", createVolatileWebAppStorage],
])("stored registry entries in %s", (_where, open) => {
  it("come back as they were written, and are replaced as a whole", async () => {
    const storage = open();
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual([]);
    await expect(storage.writeDeviceRegistryEntries(chain, always)).resolves.toBe(true);
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual(chain);

    const other = [entry("another")];
    await storage.writeDeviceRegistryEntries(other, always);
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual(other);
  });

  it("are not written for a caller that is no longer current", async () => {
    const storage = open();
    await storage.writeDeviceRegistryEntries(chain, always);
    await expect(storage.writeDeviceRegistryEntries([], () => false)).resolves.toBe(false);
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual(chain);
  });

  it("stay when a backup replaces the diary, and go with all local data", async () => {
    const storage = open();
    await storage.writeDeviceRegistryEntries(chain, always);
    await storage.writePendingRegistryEntry(entry("sent"), always);
    await restoreDiary(storage);
    await expect(storage.readDayLogRecord(day.date)).resolves.toMatchObject({ mood: 3 });
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual(chain);
    await expect(storage.readPendingRegistryEntry()).resolves.toEqual(entry("sent"));

    await storage.clearAllLocalData();
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual([]);
    await expect(storage.readPendingRegistryEntry()).resolves.toBeNull();
  });

  it("are apart from the one entry that is being sent", async () => {
    const storage = open();
    await expect(storage.readPendingRegistryEntry()).resolves.toBeNull();
    const cosigned = { ...entry("sent"), cosig: "ef".repeat(64) };
    for (const sent of [entry("sent before"), cosigned]) {
      await expect(storage.writePendingRegistryEntry(sent, always)).resolves.toBe(true);
    }
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual([]);

    await storage.writeDeviceRegistryEntries(chain, always);
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual(chain);
    await expect(storage.readPendingRegistryEntry()).resolves.toEqual(cosigned);

    await expect(storage.writePendingRegistryEntry(null, () => false)).resolves.toBe(false);
    await expect(storage.readPendingRegistryEntry()).resolves.toEqual(cosigned);
    await expect(storage.writePendingRegistryEntry(null, always)).resolves.toBe(true);
    await expect(storage.readPendingRegistryEntry()).resolves.toBeNull();
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual(chain);
  });

  it("are apart from a replaced backup, which stays with them", async () => {
    const storage = open();
    await expect(storage.readGivenUpBackup()).resolves.toBeNull();
    await expect(storage.writeGivenUpBackup(replacedBackup, () => false)).resolves.toBe(false);
    await expect(storage.readGivenUpBackup()).resolves.toBeNull();
    await expect(storage.writeGivenUpBackup(replacedBackup, always)).resolves.toBe(true);
    await storage.writePendingRegistryEntry(entry("sent"), always);
    await storage.writeDeviceRegistryEntries(chain, always);
    await storage.writePendingRegistryEntry(null, always);
    await restoreDiary(storage);
    await expect(storage.readGivenUpBackup()).resolves.toEqual(replacedBackup);
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual(chain);

    await storage.clearAllLocalData();
    await expect(storage.readGivenUpBackup()).resolves.toBeNull();
  });

  it("are apart from the note about the phrase, which stays with them", async () => {
    const storage = open();
    const note = { known: "ab".repeat(32), attempt: null, follows: null };
    await expect(storage.readPhraseNote()).resolves.toBeNull();
    await expect(storage.writePhraseNote(note, () => false)).resolves.toBe(false);
    await expect(storage.readPhraseNote()).resolves.toBeNull();
    await expect(storage.writePhraseNote(note, always)).resolves.toBe(true);
    await storage.writeGivenUpBackup(replacedBackup, always);
    await storage.writePendingRegistryEntry(entry("sent"), always);
    await storage.writeDeviceRegistryEntries(chain, always);
    await storage.writePendingRegistryEntry(null, always);
    await storage.writeGivenUpBackup(null, always);
    await restoreDiary(storage);
    await expect(storage.readPhraseNote()).resolves.toEqual(note);
    await expect(storage.readDeviceRegistryEntries()).resolves.toEqual(chain);

    await expect(storage.writePhraseNote(null, always)).resolves.toBe(true);
    await expect(storage.readPhraseNote()).resolves.toBeNull();
    await storage.writePhraseNote(note, always);
    await storage.clearAllLocalData();
    await expect(storage.readPhraseNote()).resolves.toBeNull();
  });
});

describe("the registry table", () => {
  it("holds a replaced backup encrypted once more, and takes no entry for it", async () => {
    const disk = createNodeSqliteStorage();
    await disk.storage.writeGivenUpBackup(replacedBackup, always);
    expect(disk.rows(TABLE).map(({ id }) => id)).toEqual([-2]);
    expect(JSON.stringify(disk.rows(TABLE))).not.toContain(replacedBackup.ciphertextBase64);

    disk.exec("UPDATE device_registry_entries SET id = -1 WHERE id = -2");
    await expect(disk.storage.readPendingRegistryEntry()).resolves.toBeNull();
    await expect(disk.storage.readGivenUpBackup()).resolves.toBeNull();
  });

  it("holds the note about the phrase encrypted, in a row of its own", async () => {
    const disk = createNodeSqliteStorage();
    const known = "ab".repeat(32);
    await disk.storage.writePhraseNote({ known, attempt: null, follows: null }, always);
    expect(disk.rows(TABLE).map(({ id }) => id)).toEqual([-3]);
    expect(JSON.stringify(disk.rows(TABLE))).not.toContain(known);
  });

  it.each([
    ["damaged", "'x'"],
    ["of another row", "(SELECT encrypted_payload FROM device_registry_entries WHERE id = -1)"],
  ])("tells a note that is %s from one that is not there", async (_name, payload) => {
    const disk = createNodeSqliteStorage();
    const attempt = "ab".repeat(32);
    const other = "cd".repeat(32);
    await disk.storage.writePendingRegistryEntry(entry("sent"), always);
    expect(await mayBeAttempt(disk, attempt)).toBe(false);
    await disk.storage.writePhraseNote({ known: null, attempt, follows: null }, always);
    expect(await mayBeAttempt(disk, attempt)).toBe(true);
    expect(await mayBeAttempt(disk, other)).toBe(false);

    disk.exec(`UPDATE device_registry_entries SET encrypted_payload = ${payload} WHERE id = -3`);
    for (const storage of [disk.storage, disk.reopen()]) {
      expect(await mayBeAttempt({ storage }, attempt)).toBe(true);
      // For everything else it is lost, and a new one takes its place.
      expect(await readPhraseNote({ storage })).toEqual({ known: null, attempt: null, follows: null });
    }
    const next = { known: other, attempt: null, follows: null };
    await expect(disk.storage.writePhraseNote(next, always)).resolves.toBe(true);
    await expect(disk.storage.readPhraseNote()).resolves.toEqual(next);
  });

  it.each([
    ["does not open", "x"],
    ["holds no hash", null],
  ])("puts an empty note in the place of one that %s", async (_name, payload) => {
    const disk = createNodeSqliteStorage();
    const attempt = "ab".repeat(32);
    const damaged = { known: null, attempt: "damaged", follows: null };
    await disk.storage.writePhraseNote(damaged, always);
    if (payload !== null) {
      disk.exec(`UPDATE device_registry_entries SET encrypted_payload = '${payload}' WHERE id = -3`);
    }
    expect(await mayBeAttempt(disk, attempt)).toBe(true);

    // As an ordinary first backup begins: it is no start-over, and is not asked about as one.
    const empty = { known: null, attempt: null, follows: null };
    expect(await updatePhraseNote(disk, readSyncWipeEpoch(), () => empty)).toBe(true);
    expect(await mayBeAttempt(disk, attempt)).toBe(false);
  });

  it("holds one encrypted row for each entry", async () => {
    const disk = createNodeSqliteStorage();
    await disk.storage.writeDeviceRegistryEntries(chain, always);
    const rows = disk.rows(TABLE);
    expect(rows.map(({ id }) => id)).toEqual([0, 1, 2]);
    expect(rows.map((row) => Object.keys(row))).toEqual(
      Array(3).fill(["id", "encrypted_payload"]),
    );
    expect(JSON.stringify(rows)).not.toMatch(/body-|(ab){8}|(cd){8}/);
  });

  it.each([
    ["missing", "DELETE FROM device_registry_entries WHERE id = 1", 1],
    ["damaged", "UPDATE device_registry_entries SET encrypted_payload = 'x' WHERE id = 1", 1],
    ["empty", "UPDATE device_registry_entries SET encrypted_payload = '' WHERE id = 1", 1],
    [
      "a copy of another",
      `UPDATE device_registry_entries SET encrypted_payload =
         (SELECT encrypted_payload FROM device_registry_entries WHERE id = 2) WHERE id = 1`,
      1,
    ],
    ["missing at the start", "DELETE FROM device_registry_entries WHERE id = 0", 0],
  ])("ends before an entry that is %s, now and after a launch", async (_name, statement, left) => {
    const disk = createNodeSqliteStorage();
    await disk.storage.writeDayLogRecord(day);
    await disk.storage.writeDeviceRegistryEntries(chain, always);
    disk.exec(statement);

    const reopened = disk.reopen();
    for (const storage of [disk.storage, reopened]) {
      await expect(storage.readDeviceRegistryEntries()).resolves.toEqual(chain.slice(0, left));
    }
    await expect(reopened.readDayLogRecord(day.date)).resolves.toMatchObject({ mood: 3 });
    await expect(reopened.readUnreadableEntriesNotice()).resolves.toBeNull();
  });

  it("takes no entry of the chain for the one being sent, nor the other way round", async () => {
    const disk = createNodeSqliteStorage();
    await disk.storage.writeDeviceRegistryEntries(chain, always);
    await disk.storage.writePendingRegistryEntry(entry("sent"), always);
    expect(disk.rows(TABLE).map(({ id }) => id)).toEqual([-1, 0, 1, 2]);
    expect(JSON.stringify(disk.rows(TABLE))).not.toMatch(/body-/);

    disk.exec("UPDATE device_registry_entries SET id = 3 WHERE id = -1");
    disk.exec("UPDATE device_registry_entries SET id = -1 WHERE id = 2");
    await expect(disk.storage.readPendingRegistryEntry()).resolves.toBeNull();
    await expect(disk.storage.readDeviceRegistryEntries()).resolves.toEqual(chain.slice(0, 2));
  });

  it("keeps the entry being sent when writing another one stops halfway", async () => {
    const disk = createNodeSqliteStorage();
    await disk.storage.writePendingRegistryEntry(entry("sent"), always);
    disk.failOn("INSERT INTO device_registry_entries");
    await expect(
      disk.storage.writePendingRegistryEntry(entry("another"), always),
    ).rejects.toThrow("disk full");
    disk.failOn(null);
    await expect(disk.reopen().readPendingRegistryEntry()).resolves.toEqual(entry("sent"));
  });

  it("is added to a database of the version before, which keeps its data", async () => {
    const disk = createNodeSqliteStorage();
    await disk.storage.writeDayLogRecord(day);
    disk.exec("DROP TABLE device_registry_entries");
    disk.exec("PRAGMA user_version = 18");

    const upgraded = disk.reopen();
    await expect(upgraded.readDayLogRecord(day.date)).resolves.toMatchObject({ mood: 3 });
    await upgraded.writeDeviceRegistryEntries(chain, always);
    await expect(upgraded.readDeviceRegistryEntries()).resolves.toEqual(chain);
    expect(disk.rows("pragma_user_version")).toEqual([{ user_version: 19 }]);
  });

  it("is kept in memory while a full phone cannot add it, and the diary opens", async () => {
    const directory = mkdtempSync(join(tmpdir(), "device-registry-"));
    const disk = createNodeSqliteStorage(join(directory, "diary.db"));
    try {
      disk.failOn("CREATE TABLE IF NOT EXISTS device_registry_entries");
      await disk.storage.writeDayLogRecord(day);
      await disk.storage.writeDeviceRegistryEntries(chain, always);
      await expect(disk.storage.readDeviceRegistryEntries()).resolves.toEqual(chain);
      expect(disk.rows("main.sqlite_schema").map(({ name }) => name)).not.toContain(TABLE);
      await disk.storage.clearAllLocalData();
      await expect(disk.storage.readDeviceRegistryEntries()).resolves.toEqual([]);
    } finally {
      disk.close();
      rmSync(directory, { recursive: true });
    }
  });

  it("is neither opened nor written by a launch", async () => {
    const directory = mkdtempSync(join(tmpdir(), "device-registry-"));
    const path = join(directory, "diary.db");
    const disk = createNodeSqliteStorage(path);
    try {
      await disk.storage.writeDayLogRecord(day);
      await disk.storage.writeDeviceRegistryEntries(chain, always);
      disk.exec("UPDATE device_registry_entries SET encrypted_payload = 'x' WHERE id = 2");
      const before = readFileSync(path);
      await expect(disk.reopen().readDayLogRecord(day.date)).resolves.toMatchObject({ mood: 3 });
      expect(readFileSync(path).equals(before)).toBe(true);
    } finally {
      disk.close();
      rmSync(directory, { recursive: true });
    }
  });

  it("is emptied by the reset after a lost key, also when nothing else is encrypted", async () => {
    const keyStore = createInMemoryLocalDataKeyStore();
    const disk = createNodeSqliteStorage(":memory:", keyStore);
    await disk.storage.writeDeviceRegistryEntries(chain, always);
    for (const table of [
      "symptoms",
      "profile_settings",
      "bootstrap_state",
      "sync_preferences",
      "managed_billing_cache",
    ]) {
      disk.exec(`DELETE FROM ${table}`);
    }
    await keyStore.clearLocalDataKey();
    await disk.reopen().readProfileRecord();
    expect(disk.rows(TABLE)).toEqual([]);
  });

  it("keeps the chain it had when a write stops halfway", async () => {
    const disk = createNodeSqliteStorage();
    await disk.storage.writeDeviceRegistryEntries(chain, always);
    disk.failOn("INSERT INTO device_registry_entries");
    await expect(
      disk.storage.writeDeviceRegistryEntries([entry("another")], always),
    ).rejects.toThrow("disk full");
    disk.failOn(null);
    await expect(disk.storage.readDeviceRegistryEntries()).resolves.toEqual(chain);
  });

  it.each<[string, (storage: LocalAppStorage) => Promise<boolean>]>([
    ["the chain", (storage) => storage.writeDeviceRegistryEntries(chain, always)],
    ["the entry being sent", (storage) => storage.writePendingRegistryEntry(entry("sent"), always)],
  ])("does not keep a diary save out after a write of %s that could not be taken back", async (_name, write) => {
    const disk = createNodeSqliteStorage();
    await write(disk.storage);
    disk.exec("DROP TABLE device_registry_entries");
    disk.failOn("ROLLBACK");
    await expect(write(disk.storage)).rejects.toThrow();
    disk.failOn(null);
    await disk.storage.writeDayLogRecord(day);
    await expect(disk.reopen().readDayLogRecord(day.date)).resolves.toMatchObject({ mood: 3 });
  });
});
