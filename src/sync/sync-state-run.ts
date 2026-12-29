import type { DeviceKeyStore } from "../security/device-key-store";
import type { SyncSecretStore } from "../security/sync-secret-store";
import type { LocalReminderScheduler } from "../services/local-reminder-scheduler-contract";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { clearDeviceRegistry } from "./device-registry-clear";
import { saveVerifiedBackup } from "./device-registry-state";
import type { SyncAPIClient } from "./sync-api-client";
import type {
  SyncRunErrorCode,
  UploadOverBackupGuard,
} from "./sync-client-service";
import type { SyncPreferencesRecord, SyncSecretsRecord } from "./sync-contract";
import { settleRestoreWithoutBackup } from "./sync-missing-backup";
import { readSyncSecretsRefusal, readSyncSecretsStart } from "./sync-secrets-start";
import { isSameSyncTarget, namesSameConnection } from "./sync-session-token";
import {
  buildSyncSnapshot,
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  restoreSyncSnapshot,
  snapshotNeedsNewerApp,
  SyncRestoreSupersededError,
  SyncSnapshotFromNewerAppError,
} from "./sync-snapshot-service";
import { dropConfirmedPhraseKeys, readConfirmedPhraseKeys } from "./sync-state-phrase";
import {
  openServerBackup,
  type PresentState,
  readLocally,
  type ReadyState,
  requestSync,
  requireCurrent,
  settlePendingEntry,
  type SyncStateStop,
  SyncStateStopError,
} from "./sync-state-read";
import {
  createFirstState,
  type CreateFirstStateResult,
  type SaveBackupResult,
  saveNextBackup,
  type ShownBackup,
  type WriteContext,
} from "./sync-state-write";
import { readSyncRestoreEpoch, readSyncWipeEpoch, runSyncRestoreWrite } from "./sync-wipe-epoch";

/**
 * The backup and the restore of the sync screen under protocol v2. `runSyncUpload`
 * and `runSyncRestore` hand over to it while `PROTOCOL_V2_ENABLED` is on, and load
 * it only then.
 *
 * It runs only when the person asks for it on the open screen. That is also what
 * lets it send a first list again over a server that lost everything: nothing may
 * call it by itself in the background.
 */

const PROTOCOL_VERSION = 2;

export type StateRunInput = {
  storage: LocalAppStorage;
  secretStore: SyncSecretStore;
  keyStore: DeviceKeyStore;
  /** What the screen shows. The run ends when the stored record names another connection. */
  preferences: SyncPreferencesRecord;
  /**
   * Checks the sign-in and gives a session for the sync server. Called once more
   * when the server has ended the session, which in the cloud makes a new one.
   */
  connect: (accountId: string | null) => Promise<SyncConnection>;
  createClient: (baseURL: string) => SyncAPIClient;
  isScreenOpen: () => boolean;
};

type SyncConnection =
  | { ok: true; baseURL: string; sessionToken: string; secrets: SyncSecretsRecord }
  | StateRunFailure;

export type StateRunFailure = {
  ok: false;
  errorCode: SyncRunErrorCode;
  retryAfterSeconds?: number;
};

type Run = StateRunInput & {
  stored: SyncPreferencesRecord;
  secrets: SyncSecretsRecord;
  context: WriteContext;
  maxBlobBytes: number;
};

/** Ends a run from any depth with what the screen shows. */
class StateRunError extends Error {
  constructor(readonly failure: StateRunFailure) {
    super("sync_state_run");
  }
}

function refuse(errorCode: SyncRunErrorCode): StateRunError {
  return new StateRunError({ ok: false, errorCode });
}

export function runStateUpload(
  input: StateRunInput & {
    now: Date;
    uploadOverBackupGuard: UploadOverBackupGuard | undefined;
  },
): Promise<{ ok: true; preferences: SyncPreferencesRecord } | StateRunFailure> {
  return oneAtATime(async () => {
    const { storage, now, uploadOverBackupGuard } = input;
    const restoreEpoch = readSyncRestoreEpoch();
    // A restore that writes meanwhile leaves the diary neither the old nor the new
    // one; the epoch is NaN for as long as it writes.
    const run = await openRun(input, "upload", () => readSyncRestoreEpoch() === restoreEpoch);

    const requireAnswer = async (answer: Promise<boolean> | undefined) => {
      if ((await answer) !== true) {
        throw refuse("upload_over_backup_declined");
      }
    };
    // A restore found no backup where one had been: it may only be out of sight.
    const isProbing = run.stored.probeBeforeUpload === true;
    if (isProbing) {
      await requireAnswer(uploadOverBackupGuard?.confirmUploadOverExistingBackup("none"));
    }
    await uploadDiary(run, {
      readSnapshot: async () => encodeSyncSnapshot(await buildSyncSnapshot(storage, now)),
      confirm: ({ entryHash, checksum }) =>
        requireAnswer(
          uploadOverBackupGuard?.confirmUploadOverExistingBackup(
            `${entryHash}:${checksum ?? "none"}`,
            "other_phone",
          ),
        ),
    });

    const preferences = await storage.updateSyncPreferencesRecord((latest) =>
      isRunOf(run, latest)
        ? {
            record: { ...latest, setupStatus: "connected", lastSyncedAt: now.toISOString() },
            ...(isProbing ? { options: { probeBeforeUpload: false } } : {}),
          }
        : null,
    );
    if (!preferences) {
      throw refuse("sync_not_prepared");
    }
    return { ok: true, preferences };
  });
}

export function runStateRestore(
  input: StateRunInput & { reminderScheduler: LocalReminderScheduler | undefined },
): Promise<
  { ok: true; preferences: SyncPreferencesRecord; entriesLeftOut: number } | StateRunFailure
> {
  return oneAtATime(async () => {
    const { storage, reminderScheduler } = input;
    const run = await openRun(input, "restore", () => true);
    const { context } = run;
    const { wipeEpoch, stores } = context;
    const state = await withOwnKeys(run, () => settlePendingEntry(context));
    if (hasNoBackup(state)) {
      await requireCurrent(context);
      try {
        await settleRestoreWithoutBackup(storage, input.preferences, run.stored.accountId, wipeEpoch);
      } catch {
        throw refuse("sync_not_prepared");
      }
      throw refuse("blob_not_found");
    }
    if (state.status !== "ready" || !state.isListed) {
      throw refusalOf(state);
    }
    const { device, registry, trust } = state;
    const bytes = openServerBackup(state);
    if (bytes === null || trust.backup === null) {
      throw refusalOfBackup(state);
    }
    const snapshot = readSnapshotOf(bytes);

    await requireCurrent(context);
    const latest = await storage.readSyncPreferencesRecord().catch(() => null);
    if (!latest || !isRunOf(run, latest)) {
      throw refuse("sync_not_prepared");
    }
    const preferences: SyncPreferencesRecord = {
      ...latest,
      setupStatus: "connected",
      lastSyncedAt: new Date().toISOString(),
      restoreInProgress: false,
    };
    const entriesLeftOut = await runSyncRestoreWrite(() =>
      restoreSyncSnapshot(storage, snapshot, preferences, reminderScheduler, latest, wipeEpoch),
    );
    // Only now is the diary based on this backup. Where that is not kept, the next
    // upload asks before it replaces the backup.
    await saveVerifiedBackup(stores, { device, wipeEpoch }, registry, trust.backup, true).catch(
      () => undefined,
    );
    return { ok: true, preferences, entriesLeftOut };
  });
}

let lastRun: Promise<unknown> = Promise.resolve();

/**
 * One run at a time: an upload that ended between the reading and the writing of a
 * restore would make the older diary count as based on the newer backup.
 */
function oneAtATime<R>(run: () => Promise<R | StateRunFailure>): Promise<R | StateRunFailure> {
  const next = lastRun.then(async () => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof StateRunError) {
        return error.failure;
      }
      if (error instanceof SyncStateStopError) {
        return refusalOf(error.stop).failure;
      }
      if (error instanceof SyncRestoreSupersededError) {
        return refuse("sync_not_prepared").failure;
      }
      // A failed allocation, as in `runSyncState`.
      if (error instanceof RangeError) {
        return refuse("out_of_memory").failure;
      }
      throw error;
    }
  });
  lastRun = next.catch(() => undefined);
  return next;
}

async function openRun(
  input: StateRunInput,
  kind: "upload" | "restore",
  isUndisturbed: () => boolean,
): Promise<Run> {
  const { storage, secretStore, keyStore, preferences, connect, isScreenOpen } = input;
  const { start } = await readSyncSecretsStart(secretStore);
  const stored = await storage.readSyncPreferencesRecord();
  // A restore that stopped partway left local data incomplete.
  if (kind === "upload" && stored.restoreInProgress === true) {
    throw refuse("sync_not_prepared");
  }
  if (!namesSameConnection(stored, preferences)) {
    throw refuse("connection_replaced");
  }
  const isCurrent = async () =>
    isScreenOpen() &&
    isUndisturbed() &&
    (await readSyncSecretsRefusal(secretStore, start).catch(() => "unreadable")) === null;
  const openConnection = async () => {
    const connection = await connect(stored.accountId);
    if (!connection.ok) {
      throw new StateRunError(connection);
    }
    return connection;
  };

  const connection = await openConnection();
  const { secrets, baseURL } = connection;
  let { sessionToken } = connection;
  const client = input.createClient(baseURL);
  const context: WriteContext = {
    deviceID: secrets.device.deviceID,
    api: client,
    callSync: async <R>(call: (token: string) => Promise<R>) => {
      const answer = await call(sessionToken);
      if (!isSessionEnded(answer)) {
        return answer;
      }
      const renewed = await openConnection();
      if (renewed.sessionToken === sessionToken) {
        // An own server's session cannot be renewed without the password.
        return answer;
      }
      ({ sessionToken } = renewed);
      return call(sessionToken);
    },
    stores: { keyStore, storage },
    wipeEpoch: start.wipeEpoch,
    isCurrent,
  };

  const answer = await requestSync(context, (token) => client.getCapabilities(token));
  if (!answer.ok) {
    throw refusalOf({ status: "failed", ...answer });
  }
  const { protocolVersions, maxBlobBytes } = answer.capabilities;
  if (!protocolVersions?.includes(PROTOCOL_VERSION)) {
    throw refuse(
      preferences.mode === "managed" ? "sync_not_available_yet" : "sync_server_update_required",
    );
  }
  return { ...input, stored, secrets, context, maxBlobBytes };
}

async function uploadDiary(
  run: Run,
  {
    readSnapshot,
    confirm,
  }: {
    readSnapshot: () => Promise<Uint8Array>;
    /** Rejects unless the person puts the own diary in the place of this backup. */
    confirm: (shown: ShownBackup) => Promise<void>;
  },
): Promise<void> {
  const { context, maxBlobBytes } = run;
  let agreed: ShownBackup | undefined;
  let hasTriedToCreate = false;
  for (;;) {
    const input = { readSnapshot, maxBlobBytes, ...(agreed ? { agreed } : {}) };
    const saved = await withOwnKeys(run, () => saveNextBackup(context, input));
    if (saved.status === "saved") {
      return;
    }
    if (saved.status === "ask_first") {
      await confirm(saved.shown);
      agreed = saved.shown;
    } else if (saved.status === "no_list" && saved.leftBehind === null && !hasTriedToCreate) {
      hasTriedToCreate = true;
      if (await createList(run, await readLocally(readSnapshot()))) {
        return;
      }
    } else {
      throw refusalOf(saved);
    }
  }
}

/**
 * True when the list is there with this diary. False when it was there before, or
 * came with the backup of an earlier attempt: the diary goes up as the next one.
 */
async function createList(run: Run, snapshot: Uint8Array): Promise<boolean> {
  const { context, secrets, stored, maxBlobBytes } = run;
  const { deviceID, deviceLabel } = secrets.device;
  const created = await withOwnKeys(run, () =>
    createFirstState(context, {
      label: deviceLabel,
      recovery: readConfirmedPhraseKeys(deviceID),
      snapshot,
      maxBlobBytes,
    }),
  );
  switch (created.status) {
    case "created": {
      dropConfirmedPhraseKeys();
      if (stored.mode === "managed") {
        // Only a new session shows the cloud the entry, which it names from then on.
        // The backup is stored either way.
        await run.connect(stored.accountId).catch(() => undefined);
      }
      const { backup } = created.state;
      return backup.status === "newest" && backup.isDiary;
    }
    case "exists":
      dropConfirmedPhraseKeys();
      return false;
    case "other_phrase_stored":
    case "other_phrase_waiting":
      // The next attempt goes on without a phrase, under the one that is valid.
      dropConfirmedPhraseKeys();
      throw refusalOf(created);
    default:
      throw refusalOf(created);
  }
}

/**
 * Keys made for an earlier identity of this phone are removed, once: the sync
 * secrets that named it are gone.
 */
async function withOwnKeys<R extends { status: string }>(
  { context, keyStore, storage }: Run,
  step: () => Promise<R>,
): Promise<R> {
  const result = await step();
  if (result.status !== "other_device_keys") {
    return result;
  }
  await requireCurrent(context);
  try {
    await clearDeviceRegistry(keyStore, storage, "identity_gone");
  } catch {
    throw refuse("device_state_unavailable");
  }
  return step();
}

function isRunOf({ stored, context }: Run, latest: SyncPreferencesRecord): boolean {
  return (
    isSameSyncTarget(latest, stored) &&
    latest.accountId === stored.accountId &&
    readSyncWipeEpoch() === context.wipeEpoch
  );
}

function isSessionEnded(answer: unknown): boolean {
  return (answer as { errorCode?: unknown } | null)?.errorCode === "unauthorized";
}

function hasNoBackup(state: PresentState): boolean {
  return state.status === "ready"
    ? state.isListed && state.backup.status === "none"
    : state.status === "no_list" && state.leftBehind === null;
}

function readSnapshotOf(bytes: Uint8Array) {
  let snapshot: ReturnType<typeof decodeSyncSnapshot>;
  try {
    snapshot = decodeSyncSnapshot(bytes);
  } catch (error) {
    if (error instanceof RangeError) {
      throw error;
    }
    throw refuse(
      error instanceof SyncSnapshotFromNewerAppError ? "backup_from_newer_app" : "invalid_payload",
    );
  }
  if (snapshotNeedsNewerApp(snapshot)) {
    throw refuse("backup_from_newer_app");
  }
  return snapshot;
}

type Refused = Exclude<
  PresentState | SaveBackupResult | CreateFirstStateResult | SyncStateStop,
  { status: "saved" | "created" }
>;

/** What the screen says about a result that is not the one asked for. */
function refusalOf(result: Refused): StateRunError {
  switch (result.status) {
    case "failed": {
      const { errorCode, retryAfterSeconds } = result;
      return new StateRunError({
        ok: false,
        errorCode: runCodeOf(errorCode),
        ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
      });
    }
    case "unconfirmed":
      return refuse(runCodeOf(result.errorCode));
    case "stopped":
      return refuse("sync_not_prepared");
    case "no_keys":
      return refuse(
        result.reason === "unsupported" ? "app_update_required" : "device_state_unavailable",
      );
    case "not_stored":
      return refuse(
        result.reason === "unsettled" || result.reason === "outdated"
          ? "sync_state_changed"
          : "device_state_unavailable",
      );
    case "not_member":
    case "key_missing":
      return refuse("device_not_joined");
    case "not_listed":
      return refuse("device_removed");
    case "list_shortened":
      return refuse("device_list_shortened");
    case "list_refused":
      return refuse(
        result.reason === "unsupported" ? "app_update_required" : "device_list_refused",
      );
    case "no_list":
      return refuse(
        result.isEarlierVersion ? "backup_from_earlier_version" : "device_list_shortened",
      );
    case "occupied":
      return refusalOf(result.state);
    case "backup_refused":
      return refusalOfBackup(result.state);
    case "ready":
      return result.isListed ? refusalOfBackup(result) : refuse("device_removed");
    case "phrase_needed":
      return refuse("recovery_phrase_needed");
    case "other_phrase_stored":
    case "other_phrase_waiting":
      return refuse("other_recovery_phrase_valid");
    case "change_waiting":
      return refuse("sync_state_changed");
    case "backup_too_large":
      return refuse("backup_too_large");
    case "other_device_keys":
    case "ask_first":
    case "exists":
    case "seal_failed":
    case "counter_used_up":
      return refuse("generic");
  }
}

function refusalOfBackup({ backup }: ReadyState): StateRunError {
  switch (backup.status) {
    case "earlier_version":
      return refuse("backup_from_earlier_version");
    case "key_missing":
      return refuse("device_not_joined");
    case "refused":
      return refuse(backup.reason === "unsupported" ? "backup_from_newer_app" : "backup_refused");
    default:
      return refuse("backup_refused");
  }
}

function runCodeOf(
  errorCode: Extract<SyncStateStop, { status: "failed" }>["errorCode"],
): SyncRunErrorCode {
  switch (errorCode) {
    case "app_update_required":
    case "unauthorized":
    case "rate_limited":
    case "server_busy":
    case "network_failed":
    case "out_of_memory":
      return errorCode;
    case "sync_disabled":
      return "sync_not_allowed";
    case "changed_meanwhile":
    case "registry_conflict":
    case "blob_registry_mismatch":
    case "stale_generation":
      return "sync_state_changed";
    case "start_over_required":
      return "backup_from_earlier_version";
    case "named_entry_missing":
      return "device_list_shortened";
    case "managed_account_step_up":
    case "state_permission_required":
      return "sync_not_available_yet";
    case "registry_entry_unsupported":
      return "sync_server_update_required";
    case "payload_too_large":
      return "backup_too_large";
    case "local_read_failed":
      return "device_state_unavailable";
    default:
      return "generic";
  }
}
