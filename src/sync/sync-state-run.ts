import type { DeviceKeyStore } from "../security/device-key-store";
import type { ListedDevice } from "../security/protocol-v2-device-names";
import { hasLostDiary } from "../security/registry-trust-record";
import type { SyncSecretStore } from "../security/sync-secret-store";
import type { LocalReminderScheduler } from "../services/local-reminder-scheduler-contract";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { dropConfirmedPhraseKeys, readConfirmedPhraseKeys } from "./confirmed-phrase-keys";
import { clearDeviceRegistry } from "./device-registry-clear";
import {
  dropGivenUpBackup,
  loadDeviceRegistry,
  saveVerifiedBackup,
} from "./device-registry-state";
import type { StatePermissionOperation } from "./managed-cloud-api-client";
import type {
  SyncAPIClient,
  SyncRecoveryKeyStepUp,
  SyncStateAuthorization,
} from "./sync-api-client";
import type { UploadOverBackupGuard } from "./sync-client-service";
import type { SyncPreferencesRecord, SyncSecretsRecord } from "./sync-contract";
import { settleRestoreWithoutBackup } from "./sync-missing-backup";
import {
  readSyncSecretsRefusal,
  readSyncSecretsStart,
  type SyncSecretsStart,
} from "./sync-secrets-start";
import { isSameSyncTarget, namesSameConnection } from "./sync-session-token";
import {
  buildSyncSnapshot,
  decodeSyncSnapshot,
  encodeSyncSnapshot,
  restoreSyncSnapshot,
  snapshotNeedsNewerApp,
  SyncSnapshotFromNewerAppError,
} from "./sync-snapshot-service";
import { keepObstacle } from "./sync-state-obstacle";
import { changesPhrase, type PhraseNews, readPhraseNews } from "./sync-state-phrase-news";
import {
  openServerBackup,
  type PresentState,
  type ReadyState,
  readLocally,
  requestSync,
  requireCurrent,
  settlePendingEntry,
} from "./sync-state-read";
import {
  failureOf,
  refusalOf,
  refusalOfBackup,
  refuse,
  StateRunError,
  type StateRunFailure,
} from "./sync-state-refusal";
import { describeDevices } from "./sync-state-removal-question";
import {
  findLeaving,
  findWaiting,
  findWaitingStartOver,
  finishWaitingChange,
  openRemoval,
} from "./sync-state-remove";
import { endLeftSessions, type LeftSessions } from "./sync-state-sessions";
import {
  createFirstState,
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
  /**
   * Turns what the person typed into what the sync server takes for a new phrase: for
   * a server with accounts of its own that is the same, in the cloud a permission.
   */
  authorizePhraseChange: (input: {
    operation: StatePermissionOperation;
    /** `buildRecoveryKeyId` of the phrase that is in force afterwards. */
    recoveryKeyID: string;
    stepUp: SyncRecoveryKeyStepUp;
  }) => Promise<{ ok: true; authorization: SyncStateAuthorization } | StateRunFailure>;
  isScreenOpen: () => boolean;
  /**
   * For a sign-in that is not stored yet: what this device held when it began.
   * `preferences` then name the connection it goes to.
   */
  signInOver?: { start: SyncSecretsStart; secrets: SyncSecretsRecord | null };
};

type SyncConnection =
  | {
      ok: true;
      baseURL: string;
      sessionToken: string;
      /** Null only for a sign-in on a device that holds none. */
      secrets: SyncSecretsRecord | null;
      /** The account's current phrase, where the cloud names it. */
      managedPhraseFingerprintHex?: string | null;
    }
  | StateRunFailure;

type OwnIdentity = Pick<SyncSecretsRecord, "device" | "wrappedKey">;

export type Run = StateRunInput & {
  stored: SyncPreferencesRecord;
  connection: Extract<SyncConnection, { ok: true }>;
  context: WriteContext;
  client: Pick<SyncAPIClient, "attachDevice" | "listDevices" | "removeDevice">;
  maxBlobBytes: number;
  /** Goes on under the identity that this run itself has just stored. */
  goOnAs: (identity: OwnIdentity) => Promise<void>;
};

/** What a run found that the person has to know. */
export type StateNotes = Pick<ReadyState, "hasReturnedPackage"> & {
  /** Null when there is nothing. See `keepStatePhraseNews`. */
  phraseNews: PhraseNews | null;
  /** What became of the sessions of devices that are not in the list any more. */
  leftSessions: LeftSessions;
};

async function notesOf(run: Run, state: ReadyState): Promise<StateNotes> {
  const { context } = run;
  const waiting = await findWaiting(context, state);
  return {
    hasReturnedPackage: state.hasReturnedPackage,
    phraseNews: await readPhraseNews(context.stores, state, waiting),
    leftSessions: await endLeftSessions(run, state.registry),
  };
}

export function runStateUpload(
  input: StateRunInput & {
    now: Date;
    uploadOverBackupGuard: UploadOverBackupGuard | undefined;
  },
): Promise<({ ok: true; preferences: SyncPreferencesRecord } & StateNotes) | StateRunFailure> {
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
    if (run.stored.probeBeforeUpload === true) {
      await requireAnswer(uploadOverBackupGuard?.confirmUploadOverExistingBackup("none"));
    }
    const state = await uploadDiary(run, {
      readSnapshot: snapshotReader(storage, now),
      confirm: ({ entryHash, checksum }, isDiaryLost) =>
        requireAnswer(
          uploadOverBackupGuard?.confirmUploadOverExistingBackup(
            `${entryHash}:${checksum}`,
            isDiaryLost ? "lost_diary" : "other_phone",
          ),
        ),
      confirmEarlierPhrase: (entryHash) =>
        requireAnswer(
          uploadOverBackupGuard?.confirmUploadOverExistingBackup(entryHash, "earlier_phrase"),
        ),
      confirmGivingUpPhrase: async (removes, isStartOver = false) => {
        const change = { removes, isStartOver };
        if ((await uploadOverBackupGuard?.confirmGivingUpPhraseChange?.(change)) !== true) {
          throw refuse(isStartOver ? "start_over_waiting" : "phrase_change_waiting");
        }
      },
    });
    keepObstacle(run.context, null);
    const notes = await notesOf(run, state);
    return { ok: true, preferences: await storeBackupTime(run, now), ...notes };
  });
}

/** Notes that the diary is at the server. */
export async function storeBackupTime(run: Run, now: Date): Promise<SyncPreferencesRecord> {
  const preferences = await run.storage.updateSyncPreferencesRecord((latest) =>
    isRunOf(run, latest)
      ? {
          record: { ...latest, setupStatus: "connected", lastSyncedAt: now.toISOString() },
          // Settled only by the question this run asked, not when set meanwhile.
          options: run.stored.probeBeforeUpload === true ? { probeBeforeUpload: false } : {},
        }
      : null,
  );
  if (!preferences) {
    throw refuse("sync_not_prepared");
  }
  return preferences;
}

/** Reads the diary of this device at the moment it is sealed. */
export function snapshotReader(storage: LocalAppStorage, now: Date): () => Promise<Uint8Array> {
  return async () => encodeSyncSnapshot(await buildSyncSnapshot(storage, now));
}

export function runStateRestore(
  input: StateRunInput & { reminderScheduler: LocalReminderScheduler | undefined },
): Promise<
  | ({ ok: true; preferences: SyncPreferencesRecord; entriesLeftOut: number } & StateNotes)
  | StateRunFailure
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
    if (bytes === null) {
      throw refusalOfBackup(state);
    }
    const imported = await importSnapshot(run, readSnapshotOf(bytes), reminderScheduler);
    // Only now is the diary based on this backup, which the read above has stored as
    // the newest. Where that is not kept, the next upload asks before it replaces it.
    await saveVerifiedBackup(stores, { device, wipeEpoch }, registry, trust.backup!, true).catch(
      () => undefined,
    );
    return { ok: true, ...imported, ...(await notesOf(run, state)) };
  });
}

/** Puts a backup in the place of the diary here, in one step. */
export async function importSnapshot(
  run: Run,
  snapshot: SyncSnapshot,
  reminderScheduler: LocalReminderScheduler | undefined,
): Promise<{ preferences: SyncPreferencesRecord; entriesLeftOut: number }> {
  const { storage, context } = run;
  await requireCurrent(context);
  const latest = await readLocally(storage.readSyncPreferencesRecord());
  if (!isRunOf(run, latest)) {
    throw refuse("sync_not_prepared");
  }
  const preferences: SyncPreferencesRecord = {
    ...latest,
    setupStatus: "connected",
    lastSyncedAt: new Date().toISOString(),
    restoreInProgress: false,
  };
  const { wipeEpoch } = context;
  const entriesLeftOut = await runSyncRestoreWrite(() =>
    restoreSyncSnapshot(storage, snapshot, preferences, reminderScheduler, latest, wipeEpoch),
  );
  return { preferences, entriesLeftOut };
}

let lastRun: Promise<unknown> = Promise.resolve();

/**
 * One run at a time: an upload that ended between the reading and the writing of a
 * restore would make the older diary count as based on the newer backup.
 */
export function oneAtATime<R>(run: () => Promise<R>): Promise<R | StateRunFailure> {
  const next = lastRun.then(run).catch(failureOf);
  lastRun = next.catch(() => undefined);
  return next;
}

export async function openRun(
  input: StateRunInput,
  kind: "upload" | "restore" | "join" | "code" | "remove" | "devices" | "restart",
  isUndisturbed: () => boolean,
): Promise<Run> {
  const { storage, secretStore, keyStore, preferences, connect, isScreenOpen, signInOver } = input;
  const { start } = signInOver ?? (await readSyncSecretsStart(secretStore));
  const stored = await storage.readSyncPreferencesRecord();
  // A restore that stopped partway left local data incomplete.
  if ((kind === "upload" || kind === "restart") && stored.restoreInProgress === true) {
    throw refuse("sync_not_prepared");
  }
  if (!signInOver && !namesSameConnection(stored, preferences)) {
    throw refuse("connection_replaced");
  }
  // Its time ends without a server too.
  await dropGivenUpBackup({ keyStore, storage }, start.wipeEpoch, Date.now());
  const openConnection = async () => {
    const connection = await connect(stored.accountId);
    if (!connection.ok) {
      throw new StateRunError(connection);
    }
    return connection;
  };

  const connection = await openConnection();
  let { sessionToken } = connection;
  let own: { start: SyncSecretsStart; identity: OwnIdentity | null } = {
    start,
    identity: connection.secrets,
  };
  const isCurrent = async () => {
    if (!isScreenOpen() || !isUndisturbed()) {
      return false;
    }
    try {
      return (
        holdsSameIdentity(await secretStore.readSyncSecrets(), own.identity) &&
        (await readSyncSecretsRefusal(secretStore, own.start)) === null
      );
    } catch {
      return false;
    }
  };
  const goOnAs = async (identity: OwnIdentity) => {
    const { start: next } = await readSyncSecretsStart(secretStore);
    own = { start: { ...next, wipeEpoch: start.wipeEpoch }, identity };
  };
  const client = input.createClient(connection.baseURL);
  const context: WriteContext = {
    // No list holds the empty id: a device without one joins under a new id.
    deviceID: connection.secrets?.device.deviceID ?? "",
    api: client,
    callSync: async <R>(call: (token: string) => Promise<R>) => {
      const answer = await call(sessionToken);
      if (!isSessionEnded(answer)) {
        return answer;
      }
      // Before and after: a sign-in can have replaced this identity, and the renewal
      // must neither touch its session nor send this request under it.
      await requireCurrent(context);
      const renewed = await openConnection();
      if (renewed.sessionToken === sessionToken) {
        // An own server's session cannot be renewed without the password: it is over.
        dropConfirmedPhraseKeys();
        return answer;
      }
      await requireCurrent(context);
      if (renewed.managedPhraseFingerprintHex !== connection.managedPhraseFingerprintHex) {
        // The account's phrase changed: the next run begins with the new one.
        throw refuse("sync_state_changed");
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
  return { ...input, stored, connection, context, client, maxBlobBytes, goOnAs };
}

/** The same device under the same phrase: a phrase change can keep the sync key. */
export function holdsSameIdentity(held: OwnIdentity | null, own: OwnIdentity | null): boolean {
  return (
    held?.device.deviceID === own?.device.deviceID &&
    held?.wrappedKey.wrappedMasterKeyHex === own?.wrappedKey.wrappedMasterKeyHex
  );
}

/** Each question rejects unless the person says yes. */
type UploadQuestions = {
  /**
   * Put the own diary in the place of this backup. `isDiaryLost`: the records that were on
   * this device are gone, so what is missing here need not come from another one.
   */
  confirm: (shown: ShownBackup, isDiaryLost: boolean) => Promise<void>;
  /** Send this waiting first list, which another phrase than the current one opens. */
  confirmEarlierPhrase: (entryHash: string) => Promise<void>;
  /**
   * Give up a start-over that can still arrive, or a phrase change and the removal that
   * goes with it.
   */
  confirmGivingUpPhrase: (
    removes: readonly ListedDevice[],
    isStartOver?: boolean,
  ) => Promise<void>;
};

async function uploadDiary(
  run: Run,
  {
    readSnapshot,
    confirm,
    confirmEarlierPhrase,
    confirmGivingUpPhrase,
  }: UploadQuestions & { readSnapshot: () => Promise<Uint8Array> },
): Promise<ReadyState> {
  const { context, maxBlobBytes } = run;
  let agreed: ShownBackup | undefined;
  let givesUp: string | null = null;
  let hasTriedToCreate = false;
  let hasTriedToFinish = false;
  for (;;) {
    const input = { readSnapshot, maxBlobBytes, givesUp, ...(agreed ? { agreed } : {}) };
    const saved = await withOwnKeys(run, () => saveNextBackup(context, input));
    if (saved.status === "saved") {
      // Only the next read shows that the change can no longer arrive.
      const settled =
        saved.state.trust.pending === null ? null : await settlePendingEntry(context);
      return settled?.status === "ready" ? settled : saved.state;
    }
    if (saved.status === "ask_first") {
      await confirm(saved.shown, hasLostDiary(saved.state.trust));
      agreed = saved.shown;
    } else if (saved.status === "no_list" && saved.leftBehind === null && !hasTriedToCreate) {
      hasTriedToCreate = true;
      const created = await createList(run, await readLocally(readSnapshot()), confirmEarlierPhrase);
      if (created !== null) {
        return created;
      }
    } else if (saved.status === "change_waiting" && !hasTriedToFinish) {
      hasTriedToFinish = true;
      givesUp = await finishEarlierChange(run, readSnapshot, confirmGivingUpPhrase);
    } else {
      // Only the cloud has a second record of the list. From an own server the answer is
      // no reason to give up a list that can be used.
      if (
        run.stored.mode === "managed" &&
        saved.status === "failed" &&
        saved.errorCode === "named_entry_missing"
      ) {
        const own = await readLocally(loadDeviceRegistry(context.stores));
        const entryHash = "anchor" in own ? (own.anchor.registry?.newest.hash ?? null) : null;
        keepObstacle(context, { code: "named_entry_missing", entryHash });
      }
      throw refusalOf(saved);
    }
  }
}

/**
 * Sends a change of the list that was agreed to earlier and got no answer. Where it
 * needs a new question it goes on waiting, and the removal asks: no backup goes out
 * before that, so the screen has to lead there.
 *
 * A change of the phrase takes the password, and the phrase that was shown for it. Not
 * everybody has both any more, so here it can be given up instead: the next backup takes
 * the place that its request counts on. Resolves to its hash then.
 */
async function finishEarlierChange(
  run: Run,
  readSnapshot: () => Promise<Uint8Array>,
  confirmGivingUpPhrase: UploadQuestions["confirmGivingUpPhrase"],
): Promise<string | null> {
  const { context, maxBlobBytes } = run;
  const result = await openRemoval(context);
  if (result.status !== "opened") {
    throw refusalOf(result);
  }
  const { opened } = result;
  const { waiting } = opened;
  const startOver = findWaitingStartOver(opened.state);
  if (startOver !== null) {
    // The list is there and this device is in it: the next backup keeps it so.
    await confirmGivingUpPhrase([], true);
    return startOver;
  }
  if (waiting === null) {
    return null;
  }
  if (changesPhrase(waiting)) {
    const leaving = findLeaving(opened.state, waiting);
    const devices = describeDevices(opened.state);
    await confirmGivingUpPhrase(devices.filter(({ deviceID }) => leaving.includes(deviceID)));
    return waiting.registry.newest.hash;
  }
  const input = { agreed: null, readSnapshot, maxBlobBytes };
  const finished = await finishWaitingChange(context, { ...opened, waiting }, input);
  if (finished.status === "changed") {
    await endLeftSessions(run, finished.state.registry);
    await showToCloud(run);
  } else if (finished.status === "failed" || finished.status === "stopped") {
    throw refusalOf(finished);
  } else if (finished.status === "ask_about_copy") {
    throw refuse("removal_waiting");
  } else if (finished.status === "not_replaceable") {
    throw refusalOfBackup(opened.state);
  }
  return null;
}

/**
 * Only a new session shows the cloud the newest entry, which it names from then on.
 * What was written is stored either way. Without the check this could end the session
 * of a sign-in that came between.
 */
export async function showToCloud({ context, stored, connect }: Run): Promise<void> {
  if (stored.mode === "managed") {
    await requireCurrent(context)
      .then(() => connect(stored.accountId))
      .catch(() => undefined);
  }
}

/**
 * The state when the list is there with this diary. Null when it was there before, or
 * came with the backup of an earlier attempt: the diary goes up as the next one.
 */
async function createList(
  run: Run,
  snapshot: Uint8Array,
  confirmEarlierPhrase: UploadQuestions["confirmEarlierPhrase"],
): Promise<ReadyState | null> {
  const { context, connection, maxBlobBytes } = run;
  const { managedPhraseFingerprintHex: named } = connection;
  const secrets = connection.secrets!;
  const phraseFingerprint = secrets.wrappedKey.phraseFingerprintHex.trim().toLowerCase();
  // MNG-70: this phone was rotated past, and its list would name the replaced phrase.
  if (named && named !== phraseFingerprint) {
    dropConfirmedPhraseKeys();
    throw refuse("managed_recovery_key_overwrite");
  }
  const create = (agreedEntry?: string) =>
    withOwnKeys(run, () =>
      createFirstState(context, {
        label: secrets.device.deviceLabel,
        // Once agreed, the list may be there already, and those keys do not open it.
        recovery: agreedEntry === undefined ? readConfirmedPhraseKeys(secrets) : null,
        phraseFingerprint,
        ...(agreedEntry === undefined ? {} : { agreedEntry }),
        mayFinishStartOver: run.stored.mode !== "managed",
        snapshot,
        maxBlobBytes,
      }),
    );
  let created = await create();
  if (created.status === "other_phrase_waiting") {
    await confirmEarlierPhrase(created.entryHash);
    created = await create(created.entryHash);
  }
  switch (created.status) {
    case "created": {
      dropConfirmedPhraseKeys();
      await showToCloud(run);
      const { backup } = created.state;
      return backup.status === "newest" && backup.isDiary ? created.state : null;
    }
    case "exists":
      dropConfirmedPhraseKeys();
      return null;
    case "other_phrase_stored":
    case "other_phrase_waiting":
      // The next attempt goes on without a phrase, under the one that is valid.
      dropConfirmedPhraseKeys();
      throw refusalOf(created);
    default:
      if (created.status === "unconfirmed" && created.errorCode === "start_over_required") {
        keepObstacle(context, { code: "start_over_required", entryHash: null });
      } else if (
        // As in `uploadDiary`: an own server has no second record of the list.
        run.stored.mode === "managed" &&
        created.status === "failed" &&
        created.errorCode === "named_entry_missing"
      ) {
        keepObstacle(context, { code: "named_entry_missing", entryHash: null });
      }
      throw refusalOf(created);
  }
}

/**
 * Keys made for an earlier identity of this phone are removed, once: the sync
 * secrets that named it are gone.
 */
export async function withOwnKeys<R extends { status: string }>(
  { context, keyStore, storage }: Pick<Run, "context" | "keyStore" | "storage">,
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
  return (answer as { errorCode?: unknown }).errorCode === "unauthorized";
}

function hasNoBackup(state: PresentState): boolean {
  return state.status === "ready"
    ? state.isListed && state.backup.status === "none"
    : state.status === "no_list" && state.leftBehind === null;
}

export type SyncSnapshot = ReturnType<typeof decodeSyncSnapshot>;

export function readSnapshotOf(bytes: Uint8Array): SyncSnapshot {
  const snapshot = decodeBackup(bytes);
  if (snapshotNeedsNewerApp(snapshot)) {
    throw refuse("backup_from_newer_app");
  }
  return snapshot;
}

function decodeBackup(bytes: Uint8Array) {
  try {
    return decodeSyncSnapshot(bytes);
  } catch (error) {
    if (error instanceof RangeError) {
      throw error;
    }
    throw refuse(
      error instanceof SyncSnapshotFromNewerAppError ? "backup_from_newer_app" : "invalid_payload",
    );
  }
}
