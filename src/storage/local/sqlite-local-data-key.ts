// Encrypted-local-data key resolution: canary-decrypt a bounded sample of rows
// per encrypted table against the SecureStore key, and when none authenticates
// while one fails authentication, wipe and reseed deterministically rather than
// propagating a key/data mismatch (security invariant, see SECURITY.md).

import {
  buildLocalDataAad,
  checkLocalDataKey,
  createLocalDataKeyHex,
  isWellFormedLocalDataKeyHex,
} from "../../security/local-data-crypto";
import type { LocalDataKeyStore } from "../../security/local-data-key-store";
import {
  type LocalAppDatabase,
  withStorageOperationLabel,
} from "./sqlite-schema-migrations";

export async function resolveLocalDataKey(
  database: LocalAppDatabase,
  localDataKeyStore: LocalDataKeyStore,
  onRollbackFailed?: () => void,
): Promise<string> {
  const existingKey = await localDataKeyStore.readLocalDataKey();
  if (existingKey) {
    // Verify the stored key actually authenticates existing data.
    // SecureStore can desynchronize from on-disk encrypted rows on
    // Android Auto Backup restore (DB restored but key regenerated)
    // or after a buggy key rotation. A key that no longer authenticates the
    // rows resets the local database deterministically instead of crashing
    // (see the local-data encryption section of SECURITY.md). Only an AEAD
    // failure on a well-formed envelope, or a stored key that cannot be a key,
    // counts: a SQLite read error propagates and an unparseable envelope is
    // skipped, so neither wipes anything.
    const keyMatches = await withStorageOperationLabel(
      "sqlite/localDataKey/canaryDecrypt",
      () => canaryAuthenticatesKey(database, existingKey),
    );
    if (keyMatches) {
      return existingKey;
    }
    // The replacement key is written only after the wipe commits: a kill
    // before the commit rolls the wipe back and the next boot re-detects the
    // mismatch with the old key still in place.
    await wipeLocalAppTables(database, onRollbackFailed);
    const replacementKey = createLocalDataKeyHex();
    await localDataKeyStore.writeLocalDataKey(replacementKey);
    return replacementKey;
  }

  if (
    await withStorageOperationLabel("sqlite/localDataKey/hasEncryptedData", () =>
      hasEncryptedLocalData(database),
    )
  ) {
    await wipeLocalAppTables(database, onRollbackFailed);
  }

  const keyHex = createLocalDataKeyHex();
  await localDataKeyStore.writeLocalDataKey(keyHex);
  return keyHex;
}

async function canaryAuthenticatesKey(
  database: LocalAppDatabase,
  keyHex: string,
): Promise<boolean> {
  if (!isWellFormedLocalDataKeyHex(keyHex)) {
    return false;
  }
  // The decision is "this key authenticates none of the sampled rows", never
  // "one row failed". Any well-formed envelope that authenticates proves the
  // key; only when at least one fails and none authenticates is it a mismatch,
  // so a damaged or swapped row never wipes the rest. With no well-formed
  // envelope at all (fresh install, or every sampled row unparseable) the key
  // is kept. Rows that fail while others authenticate are left to hydrate,
  // which deletes every such row and marks the removal for the notice.
  let sawMismatch = false;
  for (const probe of CANARY_PROBES) {
    const first = await database.getFirstAsync<CanaryRow>(
      canarySelect(probe, "ORDER BY rowid LIMIT 1"),
    );
    const firstCheck = checkCanaryRow(keyHex, probe, first);
    if (firstCheck === "authenticated") {
      return true;
    }
    if (firstCheck === "mismatch") {
      sawMismatch = true;
    }
    if (!probe.keyColumn) {
      continue;
    }
    // A healthy boot stops above after one row per table. The first row was
    // not proof, so widen the sample before any wipe is decided. A key
    // mismatch fails every row, so a handful of rows spread over both ends
    // of the table is enough to outvote an isolated damaged or swapped row
    // without scanning the table at boot: at most CANARY_EXTRA_ROWS after the
    // first and CANARY_EXTRA_ROWS from the end, so nine rows per table.
    const following = await database.getAllAsync<CanaryRow>(
      canarySelect(probe, `ORDER BY rowid LIMIT ${CANARY_EXTRA_ROWS} OFFSET 1`),
    );
    const tail =
      following.length < CANARY_EXTRA_ROWS
        ? []
        : await database.getAllAsync<CanaryRow>(
            canarySelect(probe, `ORDER BY rowid DESC LIMIT ${CANARY_EXTRA_ROWS}`),
          );
    for (const row of [...following, ...tail]) {
      const check = checkCanaryRow(keyHex, probe, row);
      if (check === "authenticated") {
        return true;
      }
      if (check === "mismatch") {
        sawMismatch = true;
      }
    }
  }

  return !sawMismatch;
}

type CanaryRow = { encrypted_payload: string | null; row_key?: string };

type CanaryProbe = {
  table: string;
  aadTable: string;
  // Column holding the row key bound into the AAD; null for a singleton row.
  keyColumn: "day" | "id" | null;
};

const CANARY_EXTRA_ROWS = 4;

// Every encrypted data table is probed (the notice mark, which holds no user
// data, is not), so a key that matches none of their rows is never accepted
// just because the primary tables are empty or unparseable.
const CANARY_PROBES: readonly CanaryProbe[] = [
  { table: "bootstrap_state", aadTable: "bootstrap_state", keyColumn: null },
  { table: "profile_settings", aadTable: "profile_settings", keyColumn: null },
  { table: "day_logs", aadTable: "day_log", keyColumn: "day" },
  { table: "symptoms", aadTable: "symptom", keyColumn: "id" },
  { table: "sync_preferences", aadTable: "sync_preferences", keyColumn: null },
  { table: "managed_billing_cache", aadTable: "managed_billing_cache", keyColumn: null },
  { table: "pregnancy_records", aadTable: "pregnancy_records", keyColumn: "id" },
  { table: "kick_sessions", aadTable: "kick_sessions", keyColumn: "id" },
  { table: "contraction_sessions", aadTable: "contraction_sessions", keyColumn: "id" },
  { table: "postpartum_records", aadTable: "postpartum_records", keyColumn: "id" },
  { table: "screening_responses", aadTable: "screening_responses", keyColumn: "id" },
  { table: "reminder_marks", aadTable: "reminder_marks", keyColumn: "id" },
  { table: "device_registry_entries", aadTable: "device_registry_entries", keyColumn: "id" },
];

function canarySelect(probe: CanaryProbe, tail: string): string {
  const keyColumn = probe.keyColumn ? `${probe.keyColumn} AS row_key, ` : "";
  return `SELECT ${keyColumn}encrypted_payload FROM ${probe.table} WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' ${tail};`;
}

function checkCanaryRow(
  keyHex: string,
  probe: CanaryProbe,
  row: CanaryRow | null | undefined,
): "authenticated" | "mismatch" | "malformed" | "absent" {
  if (!row?.encrypted_payload) {
    return "absent";
  }
  return checkLocalDataKey(
    keyHex,
    row.encrypted_payload,
    buildLocalDataAad(probe.aadTable, probe.keyColumn ? String(row.row_key) : "1"),
  );
}

async function hasEncryptedLocalData(database: LocalAppDatabase): Promise<boolean> {
  const [
    bootstrapRow,
    profileRow,
    dayLogRow,
    syncPreferencesRow,
    symptomRow,
    managedBillingCacheRow,
    pregnancyRecordRow,
    kickSessionRow,
    contractionSessionRow,
    postpartumRecordRow,
    screeningResponseRow,
    reminderMarkRow,
    deviceRegistryEntryRow,
  ] =
    await Promise.all([
      database.getFirstAsync<{ encrypted_payload: string | null }>(
        "SELECT encrypted_payload FROM bootstrap_state WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
      ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM profile_settings WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM day_logs WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM sync_preferences WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM symptoms WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM managed_billing_cache WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM pregnancy_records WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM kick_sessions WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM contraction_sessions WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM postpartum_records WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM screening_responses WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM reminder_marks WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
    database.getFirstAsync<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM device_registry_entries WHERE encrypted_payload IS NOT NULL AND encrypted_payload != '' LIMIT 1;",
    ),
  ]);

  return Boolean(
    bootstrapRow?.encrypted_payload ||
      profileRow?.encrypted_payload ||
      dayLogRow?.encrypted_payload ||
      syncPreferencesRow?.encrypted_payload ||
      symptomRow?.encrypted_payload ||
      managedBillingCacheRow?.encrypted_payload ||
      pregnancyRecordRow?.encrypted_payload ||
      kickSessionRow?.encrypted_payload ||
      contractionSessionRow?.encrypted_payload ||
      postpartumRecordRow?.encrypted_payload ||
      screeningResponseRow?.encrypted_payload ||
      reminderMarkRow?.encrypted_payload ||
      deviceRegistryEntryRow?.encrypted_payload,
  );
}

// What a restore replaces.
const DIARY_TABLES = [
  "day_logs",
  "symptoms",
  "profile_settings",
  "bootstrap_state",
  "sync_preferences",
  "managed_billing_cache",
  "pregnancy_records",
  "kick_sessions",
  "contraction_sessions",
  "postpartum_records",
  "screening_responses",
  "unreadable_entries_notice",
  "reminder_marks",
] as const;

const LOCAL_APP_TABLES = [...DIARY_TABLES, "device_registry_entries"] as const;

// One transaction: a kill mid-wipe rolls back to the pre-wipe state instead
// of leaving some tables emptied and others holding stale ciphertext.
export async function wipeLocalAppTables(
  database: LocalAppDatabase,
  onRollbackFailed?: () => void,
): Promise<void> {
  await runLocalDataTransaction(
    database,
    () => deleteAllRows(database, LOCAL_APP_TABLES),
    onRollbackFailed,
  );
}

// Empties the diary and runs `write` in the same transaction, so what it writes
// commits with the wipe or not at all. The device registry stays: it belongs to
// the sync account, and a diary restored from a backup does not change it.
export async function replaceDiaryTables(
  database: LocalAppDatabase,
  write: () => Promise<void>,
  onRollbackFailed: () => void,
): Promise<void> {
  await runLocalDataTransaction(
    database,
    async () => {
      await deleteAllRows(database, DIARY_TABLES);
      await write();
    },
    onRollbackFailed,
  );
}

async function deleteAllRows(
  database: LocalAppDatabase,
  tables: readonly string[],
): Promise<void> {
  for (const table of tables) {
    await database.runAsync(`DELETE FROM ${table};`);
  }
}

// The task's failure is the one rethrown; a failed ROLLBACK is reported through
// onRollbackFailed so the caller can clear the connection, which may still be
// inside the transaction, before its next statement.
export async function runLocalDataTransaction(
  database: LocalAppDatabase,
  task: () => Promise<void>,
  onRollbackFailed?: () => void,
): Promise<void> {
  await database.execAsync("BEGIN IMMEDIATE;");
  try {
    await task();
    await database.execAsync("COMMIT;");
  } catch (error) {
    try {
      await database.execAsync("ROLLBACK;");
    } catch {
      onRollbackFailed?.();
    }
    throw error;
  }
}
