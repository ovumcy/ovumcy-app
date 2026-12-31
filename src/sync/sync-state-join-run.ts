import { type DeviceCodeRefusal, findDeviceByCode } from "../security/protocol-v2-device-code";
import { listDevices, type ListedDevice } from "../security/protocol-v2-device-names";
import { deriveRecoveryKeys } from "../security/protocol-v2-keys";
import { MAX_REGISTRY_ENTRIES } from "../security/protocol-v2-registry";
import {
  createSyncSecretsRecordFor,
  normalizeRecoveryPhrase,
  wrapMasterKeyWithRecoveryPhrase,
} from "../security/sync-crypto";
import type { LocalReminderScheduler } from "../services/local-reminder-scheduler-contract";
import type { SyncPreferencesRecord, SyncSecretsRecord } from "./sync-contract";
import { buildSyncSnapshot, encodeSyncSnapshot } from "./sync-snapshot-service";
import {
  type ChoiceRefusal,
  findChoiceRefusal,
  joinAccount,
  type JoinContext,
  keepAsDiary,
  leaveOldPlace,
  openAccount,
  type OpenAccountResult,
  type OpenedAccount,
  trustAccount,
} from "./sync-state-join";
import {
  BACKUP_SCHEMA_VERSION,
  readServerBlob,
  type ReadyState,
  requireCurrent,
  runSyncState,
} from "./sync-state-read";
import {
  refusalOf,
  refusalOfKey,
  refuse,
  StateRunError,
  type StateRunFailure,
} from "./sync-state-refusal";
import {
  holdsSameIdentity,
  importSnapshot,
  oneAtATime,
  openRun,
  readSnapshotOf,
  type Run,
  showToCloud,
  type StateRunInput,
  type SyncSnapshot,
  withOwnKeys,
} from "./sync-state-run";
import { endLeftSessions, type LeftSessions } from "./sync-state-sessions";

/**
 * Every path on which a person enters the recovery phrase of an account that is
 * there already, under protocol v2: the recovery with the password, and the phrase
 * on a device that is signed in. One order for all of them: open everything, ask,
 * and only then replace the key and the diary. Whatever speaks against the phrase,
 * the backup or the choice comes before the question or right after it, while the
 * device still is as it was.
 *
 * After the answer the new identity is stored first. A stop from there on leaves a
 * device that is signed in to the account, has a whole diary, the earlier one or the
 * one of the backup, and uploads nothing until the phrase is entered again.
 *
 * A stop between the new identity and the old place loses the note that the diary here
 * is based on the backup: the next attempt says "replaced" where the first one said
 * "kept". Nothing is lost without a word: the diary stays until a new yes, and that
 * question names the changes made since the last upload and how to save them first.
 */

export type { ListedDevice };

/** Why the last answer was not taken. Nothing was sent for it. */
export type JoinProblem =
  | DeviceCodeRefusal["reason"]
  /** An earlier attempt can still arrive: only its choice, `waitingLeavesOut`, can go on. */
  | "other_choice_waiting"
  /** The list was changed by another device meanwhile. This is the new one. */
  | "list_changed"
  | "too_many_devices";

export type JoinQuestion = {
  devices: readonly ListedDevice[];
  /**
   * What happens to the diary here: the backup takes its place, it stays because it is
   * based on that backup, or it becomes the first backup, as the account has none: with
   * this step where a device is left out, else with the next upload.
   */
  diary: "replaced" | "kept" | "uploaded";
  /** This device gives up its place in another list, or the one it has lost in this. */
  leavesOldPlace: boolean;
  waitingLeavesOut: readonly ListedDevice[] | null;
  /** The device that shows this code. For the screen, while the person is typing. */
  readCode: (text: string) => { ok: true; deviceID: string } | DeviceCodeRefusal;
  problem: JoinProblem | null;
};

/**
 * Asks whether to take this account, and which devices stay: only by the codes that
 * they show. Null for anything but a clear yes. The yes comes after the device
 * authentication, like the one to a restore.
 */
export type AskToJoin = (
  question: JoinQuestion,
) => Promise<{ keepCodes: readonly string[] } | null>;

type Identity = Pick<SyncSecretsRecord, "device" | "masterKeyHex" | "wrappedKey">;
type SignedIn = { ok: true; preferences: SyncPreferencesRecord };
type SignInFailure = { ok: false; errorCode: string };

export type StateJoinInput<S extends SignedIn, F extends SignInFailure> = StateRunInput & {
  /** The account of a sign-in that is not stored yet. */
  accountId?: string | null;
  recoveryPhrase: string;
  deviceLabel: string;
  now: Date;
  askToJoin: AskToJoin | undefined;
  reminderScheduler: LocalReminderScheduler | undefined;
  /** Stores this identity with the sign-in, or with null the sign-in alone. */
  store: (identity: Identity | null) => Promise<S | F>;
};

export type JoinedAccount = {
  /** Devices that the person has not kept, and that are in the list all the same. */
  stillListed: readonly ListedDevice[];
  entriesLeftOut: number;
  /** The account's backup is not the one the diary here is based on: offer a restore. */
  hasOtherBackup: boolean;
  /** What became of the sessions of devices that are not in the list any more. */
  leftSessions: LeftSessions;
};

export type StateJoinResult<S extends SignedIn, F extends SignInFailure> =
  | { ok: true; status: "joined"; signedIn: S; account: JoinedAccount }
  /** The account has neither a list nor a backup: there is nothing to join. */
  | { ok: true; status: "no_list" }
  | F
  /** With `signedIn` the device is signed in to the account all the same. */
  | (StateRunFailure & { signedIn?: S });

export function runStateJoin<S extends SignedIn, F extends SignInFailure>(
  input: StateJoinInput<S, F>,
): Promise<StateJoinResult<S, F>> {
  return oneAtATime(async (): Promise<StateJoinResult<S, F>> => {
    const run = await openRun(input, "join", () => true);
    const { stored, signInOver } = run;
    const phrase = normalizeRecoveryPhrase(input.recoveryPhrase);
    const recovery = deriveRecoveryKeys(phrase);
    const isOtherAccount =
      signInOver !== undefined && (!stored.accountId || stored.accountId !== input.accountId);

    const opening = await withOwnKeys(run, () => openAccount(run.context, recovery));
    if (opening.status === "member") {
      // The list this device is in belongs to its own account, whatever server shows it.
      if (isOtherAccount && stored.accountId && input.accountId) {
        throw refuse("phrase_of_other_account");
      }
      const leftSessions = await endLeftSessions(run, opening.state.registry);
      const signedIn = await input.store(null);
      return signedIn.ok
        ? describeMember(signedIn, opening.state, { stillListed: [], entriesLeftOut: 0, leftSessions })
        : signedIn;
    }
    if (await hasNothing(run, opening, isOtherAccount)) {
      return { ok: true, status: "no_list" };
    }
    if (opening.status !== "opened") {
      throw refusalOfOpening(opening, isOtherAccount);
    }

    const { account } = opening;
    const { registry, backup, isDiary } = account;
    if (registry.entries.length >= MAX_REGISTRY_ENTRIES) {
      throw refuse("device_list_full");
    }
    // An unfinished restore of an earlier version left a diary that is not whole.
    if (stored.restoreInProgress === true && backup === null) {
      throw refuse("sync_not_prepared");
    }
    // Before the question: a backup that cannot be read replaces nothing.
    const snapshot = backup === null ? null : readSnapshotOf(backup.snapshot);
    const taken = isDiary ? null : snapshot;
    const diary = snapshot === null ? "uploaded" : isDiary ? "kept" : "replaced";
    const keepCodes = await ask(input, account, diary, null);

    // The answer can have taken long.
    await requireCurrent(run.context);
    const held = signInOver ? signInOver.secrets : (run.connection.secrets as SyncSecretsRecord);
    const { device, masterKeyHex, wrappedKey } =
      held === null || isOtherAccount || account.leaves !== null || account.needsNewIdentity
        ? createSyncSecretsRecordFor(phrase, input.deviceLabel, input.now)
        : { ...held, wrappedKey: wrapMasterKeyWithRecoveryPhrase(phrase, held.masterKeyHex) };
    // Nothing of a session: the caller knows which one stays.
    const identity: Identity = { device, masterKeyHex, wrappedKey };
    const signedIn = await input.store(identity);
    if (!signedIn.ok) {
      return signedIn;
    }
    return replaceAndJoin(input, run, { account, snapshot: taken, keepCodes, identity, signedIn });
  });
}

/** From here on nothing says that this device is as it was. */
async function replaceAndJoin<S extends SignedIn, F extends SignInFailure>(
  input: StateJoinInput<S, F>,
  opened: Run,
  {
    account,
    snapshot,
    identity,
    signedIn,
    ...chosen
  }: {
    account: OpenedAccount;
    snapshot: SyncSnapshot | null;
    keepCodes: readonly string[];
    identity: Identity;
    signedIn: S;
  },
): Promise<StateJoinResult<S, F>> {
  const { storage, keyStore, deviceLabel: label, now } = input;
  const context: JoinContext = {
    ...opened.context,
    deviceID: identity.device.deviceID,
    stores: { keyStore, storage },
  };
  const run: Run = { ...opened, stored: signedIn.preferences, context };
  const { maxBlobBytes } = run;
  let imported: Awaited<ReturnType<typeof importSnapshot>> | null = null;
  let obstacle: "join_backup_not_taken" | "join_list_full" | null = null;
  try {
    await run.goOnAs(identity);
    const left = await leaveOldPlace(context, account);
    if (left.status !== "left") {
      throw refusalOf(left);
    }
    const trusted = await withOwnKeys(run, () => trustAccount(context, account));
    if (trusted.status !== "trusted") {
      throw refusalOf(trusted);
    }
    if (snapshot !== null) {
      imported = await importSnapshot(run, snapshot, input.reminderScheduler);
    }
    const kept = await keepAsDiary(context, trusted, account);
    if (kept.status !== "kept") {
      throw refusalOf(kept);
    }

    let shown = account;
    let { keepCodes } = chosen;
    for (;;) {
      const result = await joinAccount(context, {
        account: shown,
        label,
        keepCodes,
        readSnapshot: async () => encodeSyncSnapshot(await buildSyncSnapshot(storage, now)),
        maxBlobBytes,
      });
      if (result.status === "joined") {
        await showToCloud(run);
        const preferences = imported?.preferences ?? signedIn.preferences;
        const member = describeMember({ ...signedIn, preferences }, result.state, {
          stillListed: listDevices(result.state, result.stillListed),
          entriesLeftOut: imported?.entriesLeftOut ?? 0,
          leftSessions: await endLeftSessions(run, result.state.registry),
        });
        // The messages of a missing key say that the diary here was not changed.
        if (!member.ok && imported !== null) {
          throw refuse("join_unfinished");
        }
        return member;
      }
      if (result.status === "backup_too_large" || result.status === "no_further_backup") {
        obstacle = "join_backup_not_taken";
      } else if (
        result.status === "list_changed"
          ? result.account.registry.entries.length >= MAX_REGISTRY_ENTRIES
          : result.status === "not_built" && result.reason === "chain_full"
      ) {
        // Asked again, no answer could be carried out.
        obstacle = "join_list_full";
      }
      if (
        obstacle !== null ||
        (result.status !== "list_changed" && result.status !== "other_choice_waiting")
      ) {
        throw refuse("join_unfinished");
      }
      shown = result.account;
      // The import does not run again, whatever backup is there now.
      const diary = shown.backup === null ? "uploaded" : "kept";
      keepCodes = await ask(input, shown, diary, result.status);
    }
  } catch {
    // Any other cause than an `obstacle` changes nothing for the person: the phrase
    // finishes it from any step. Only a wipe or another sign-in has made "signed in" untrue.
    const held = await input.secretStore.readSyncSecrets().catch(() => identity);
    const unfinished = obstacle ?? "join_unfinished";
    const errorCode =
      imported !== null
        ? (`${unfinished}_diary_taken` as const)
        : holdsSameIdentity(held, identity)
          ? unfinished
          : "sync_not_prepared";
    const preferences = imported?.preferences ?? signedIn.preferences;
    return { ok: false, errorCode, signedIn: { ...signedIn, preferences } };
  }
}

/** Asks until the answer can be carried out over the shown list, or there is none. */
async function ask(
  { askToJoin, deviceLabel: label }: Pick<
    StateJoinInput<SignedIn, SignInFailure>,
    "askToJoin" | "deviceLabel"
  >,
  account: OpenedAccount,
  diary: JoinQuestion["diary"],
  problem: JoinProblem | null,
): Promise<readonly string[]> {
  const { registry, leaves, waiting } = account;
  const devices = listDevices(
    account,
    registry.newest.body.devices.map(({ device_id: deviceID }) => deviceID),
  );
  for (;;) {
    const answer = await askToJoin?.({
      devices,
      diary,
      leavesOldPlace: leaves !== null,
      waitingLeavesOut: waiting && listDevices(account, waiting.leavesOut),
      readCode: (text) => findDeviceByCode(registry, text),
      problem,
    });
    if (!answer) {
      throw refuse("join_declined");
    }
    const { keepCodes } = answer;
    const refusal = findChoiceRefusal(account, { label, keepCodes });
    if (refusal === null) {
      return keepCodes;
    }
    problem = problemOf(refusal);
  }
}

function problemOf(refusal: ChoiceRefusal): JoinProblem {
  switch (refusal.status) {
    case "code_refused":
      return refusal.reason;
    case "other_choice_waiting":
      return refusal.status;
    default:
      // The rest cannot come: the list has room, and the phrase signs over its devices.
      return "too_many_devices";
  }
}

function describeMember<S extends SignedIn>(
  signedIn: S,
  state: ReadyState,
  account: Omit<JoinedAccount, "hasOtherBackup">,
): { ok: true; status: "joined"; signedIn: S; account: JoinedAccount } | (StateRunFailure & { signedIn: S }) {
  if (state.epochKey === null) {
    return { ...refusalOfKey(state).failure, signedIn };
  }
  const { backup } = state;
  const hasOtherBackup = backup.status === "newest" && !backup.isDiary;
  return { ok: true, status: "joined", signedIn, account: { ...account, hasOtherBackup } };
}

/** Whether the account is empty, also where this device follows the list of another one. */
async function hasNothing(
  { context }: Run,
  opening: OpenAccountResult,
  isOtherAccount: boolean,
): Promise<boolean> {
  if (opening.status === "no_list") {
    return opening.leftBehind === null;
  }
  if (opening.status !== "list_shortened" || !isOtherAccount) {
    return false;
  }
  const read = await runSyncState(async () => ({
    status: "read" as const,
    blob: await readServerBlob(context),
  }));
  if (read.status !== "read") {
    throw refusalOf(read);
  }
  if (read.blob !== null && read.blob.schemaVersion < BACKUP_SCHEMA_VERSION) {
    throw refuse("backup_from_earlier_version");
  }
  return read.blob === null;
}

function refusalOfOpening(
  opening: Exclude<OpenAccountResult, { status: "opened" | "member" }>,
  isOtherAccount: boolean,
): StateRunError {
  switch (opening.status) {
    case "phrase_refused":
      // Another list is what a sign-in to another account is for.
      if (opening.isOtherList && !isOtherAccount) {
        return refuse("other_list_shown");
      }
      return refuse(
        opening.reason === "phrase_replaced" ? "phrase_replaced" : "phrase_of_other_account",
      );
    case "key_refused": {
      const { sender } = opening;
      if (sender === undefined) {
        return refuse("recovery_key_refused");
      }
      return new StateRunError(
        sender.name === null
          ? {
              ok: false,
              errorCode: "recovery_key_refused_numbered",
              deviceName: String(sender.number),
            }
          : { ok: false, errorCode: "recovery_key_refused_named", deviceName: sender.name },
      );
    }
    case "copy_refused": {
      const { backup } = opening;
      if (backup.status === "earlier_version") {
        return refuse("backup_from_earlier_version");
      }
      return refuse(
        backup.status === "refused" && backup.reason === "unsupported"
          ? "backup_from_newer_app"
          : "backup_refused",
      );
    }
    default:
      return refusalOf(opening);
  }
}
