import { hasDayLogData } from "../models/day-log";
import { type ListedDevice, listDevices } from "../security/protocol-v2-device-names";
import { deriveRecoveryKeys, type ProtocolV2Keys } from "../security/protocol-v2-keys";
import { findListedDevice } from "../security/protocol-v2-registry";
import { hasRecoveryKeys } from "../security/protocol-v2-registry-trust";
import { createRecoveryPhrase, isValidRecoveryPhrase } from "../security/sync-crypto";
import { dropConfirmedPhraseKeys } from "./confirmed-phrase-keys";
import { loadDeviceRegistry } from "./device-registry-state";
import type { StatePermissionOperation } from "./managed-cloud-api-client";
import type { SyncStateAuthorization } from "./sync-api-client";
import type { SyncPreferencesRecord } from "./sync-contract";
import { buildSyncSnapshot } from "./sync-snapshot-service";
import { keepObstacle, readObstacle } from "./sync-state-obstacle";
import {
  type PhraseNews,
  readPhraseNews,
  readPhraseNewsWithoutList,
} from "./sync-state-phrase-news";
import {
  type CredentialProblem,
  type PhraseQuestions,
  type PhraseReport,
  readCredentialProblem,
} from "./sync-state-phrase-run";
import { type ReadyState, requireCurrent } from "./sync-state-read";
import { failureOf, refusalOf, refuse, StateRunError, type StateRunFailure } from "./sync-state-refusal";
import { findWaiting, isPhraseOf } from "./sync-state-remove";
import {
  isDiaryNewest,
  isSameShownState,
  mayBeOutdated,
  needsNoAnswer,
  needsPassword,
  type ReadRestartResult,
  readRestart,
  recoveryKeyIDOf,
  type Restart,
  type RestartWay,
  sendRestart,
  type ShownState,
  shownOf,
} from "./sync-state-restart";
import {
  oneAtATime,
  openRun,
  type Run,
  showToCloud,
  snapshotReader,
  type StateRunInput,
  storeBackupTime,
  withOwnKeys,
} from "./sync-state-run";
import { endLeftSessions, type LeftSessions } from "./sync-state-sessions";
import { readSyncRestoreEpoch } from "./sync-wipe-epoch";

/**
 * The run behind "bring the backup back" and "start over". The person asks for the first;
 * what the server and this device hold decides which of the three ways it is, and a
 * start-over is offered only where neither of the others is left. Every question names
 * what is replaced, and its answer holds for exactly that.
 */

export type RestartQuestion = {
  way: RestartWay;
  /** What is there has changed since the last answer. */
  isAgain: boolean;
  /**
   * The list at the server that goes: `own` names this device in some entry, `other` never
   * does, and `unreadable` is no valid list. With `put_back` it stays and is completed.
   */
  list: "none" | "own" | "other" | "unreadable";
  /** Whoever is in that list now; empty unless it is `own` or `other`. */
  devices: readonly (ListedDevice & { isThisDevice: boolean })[];
  /** The devices of the list that is there afterwards. With `start_over` only this one. */
  devicesAfter: number;
  /** The backup that goes; null when none is there. */
  backup: null | {
    /** When the server says that it was stored. */
    updatedAt: string;
    /** An earlier version of the app made it, and can still open it. */
    isEarlierVersion: boolean;
  };
  /** Only the recovery package of an earlier version is there, and no backup. */
  hasEarlierPackage: boolean;
  /** The diary here. Without records an empty one takes the place. */
  hasRecords: boolean;
  /** The newest backup that this device has seen can hold more than the diary here. */
  lacksKnownBackup: boolean;
  /**
   * With `start_over`: another device can hold the part of the list that is missing, and
   * bring everything back by making a backup. Say so first: afterwards it is too late.
   */
  otherDeviceMayHelp: boolean;
  /**
   * With `put_back`: this device's list can be behind the one that the cloud lost, and
   * nothing there shows it. Say so first: another device may hold the newer one.
   */
  mayBeOutdated: boolean;
  /** This finishes a start-over that was begun earlier, with the phrase shown for that. */
  finishesEarlier: boolean;
  /** This sends a first backup after all, with the phrase that was confirmed for it. */
  isFirstBackup: boolean;
};

/** Only `true` is a yes. It comes after the device authentication. */
export type AskBeforeRestart = (question: RestartQuestion) => Promise<boolean>;

export type StateRestartInput = StateRunInput & {
  now: Date;
  askBeforeRestart: AskBeforeRestart | undefined;
  /**
   * `showNewPhrase` comes only for a new start-over. `askForCredentials` may come for each
   * of the three ways. Its `needsNewPhrase` asks for the phrase that was shown for the
   * earlier start-over, or confirmed for the first backup; whoever does not have it any
   * more leaves it out.
   */
  phraseQuestions: PhraseQuestions;
};

export type StateRestartResult =
  | ({
      ok: true;
      /** What was done. With `start_over` every other device has to join again. */
      status: RestartWay;
      preferences: SyncPreferencesRecord;
      /** The backup there is not the one the diary here is based on: offer a restore. */
      hasOtherBackup: boolean;
      /**
       * An earlier start-over has arrived, and nobody has shown that they have its phrase:
       * change it now, while a device is there that can.
       */
      needsPhraseChange: boolean;
      /** A first backup went out by it: no new phrase was shown. */
      isFirstBackup: boolean;
    } & LeftSessions &
      PhraseReport)
  | ({
      ok: false;
      errorCode:
        | "restart_declined"
        /** The list is usable, and this device is in it: go on with a backup. */
        | "restart_not_needed"
        /** Nothing is stored for the account: set the backup up. */
        | "nothing_to_replace"
        /** An earlier version made the backup, and this device has no records of its own. */
        | "earlier_backup_only_copy";
    } & PhraseReport)
  | (StateRunFailure & Partial<PhraseReport>);

type RestartRefusal = Extract<StateRestartResult, { ok: false }>["errorCode"];

/** A write that got no answer is looked for, and sent once more. */
const MAX_UNCONFIRMED = 2;

export function runStateRestart(input: StateRestartInput): Promise<StateRestartResult> {
  return oneAtATime(async (): Promise<StateRestartResult> => {
    const restoreEpoch = readSyncRestoreEpoch();
    const run = await openRun(input, "restart", () => readSyncRestoreEpoch() === restoreEpoch);
    const phrase: ShownPhrase = { shown: null };
    const result = await restart(run, input, phrase).catch(failureOf);
    const report = await reportPhrase(run, phrase);
    return { ...result, ...report } as StateRestartResult;
  });
}

/** The keys of the phrase that this run has shown. They are stored nowhere. */
type ShownPhrase = { shown: ProtocolV2Keys | null };

type Done = Omit<Extract<StateRestartResult, { ok: true }>, keyof PhraseReport>;

/** One permission or password, for one way and one phrase. */
type Step = { authorization: SyncStateAuthorization; key: string };

async function restart(
  run: Run,
  { storage, now, askBeforeRestart, phraseQuestions }: StateRestartInput,
  phrase: ShownPhrase,
): Promise<Done | { ok: false; errorCode: RestartRefusal }> {
  const { context, maxBlobBytes, connection } = run;
  const { secrets } = connection;
  if (secrets === null) {
    // Without a device id of its own a new list would name nobody.
    throw refuse("sync_not_prepared");
  }
  const isManaged = run.stored.mode === "managed";
  const readSnapshot = snapshotReader(storage, now);
  let agreed: ShownState | null = null;
  /** Kept by the person: shown here, or typed for an earlier start-over. */
  let recovery: ProtocolV2Keys | null = null;
  let step = null as Step | null;
  let problem: CredentialProblem | null = null;
  let needsPermission = false;
  /**
   * The cloud wants the permission for a phrase change with a list that has one after the
   * entry it remembers. Which entry that is no answer tells, so a refusal tries the other.
   */
  let changesPhraseLater = false;
  let unconfirmed = 0;
  let attempted: { way: RestartWay; entryHash: string } | null = null;
  let isFirstBackup = false;

  const finish = async (way: RestartWay, state: ReadyState): Promise<Done> => {
    keepObstacle(context, null);
    dropConfirmedPhraseKeys();
    // Where a list was replaced, devices can be attached that this one never names.
    const ended = await endLeftSessions(run, state.registry, { endsUnlisted: way !== "put_back" });
    await showToCloud(run);
    const { backup } = state;
    const isOwn = backup.status === "newest" && backup.isDiary;
    return {
      ok: true,
      status: way,
      preferences: isOwn ? await storeBackupTime(run, now) : run.stored,
      hasOtherBackup: backup.status === "newest" && !backup.isDiary,
      needsPhraseChange:
        way === "start_over" &&
        (recovery === null || !hasRecoveryKeys(state.registry.newest.body, recovery)),
      isFirstBackup,
      ...ended,
    };
  };

  for (;;) {
    const read: ReadRestartResult = await withOwnKeys(run, () =>
      readRestart(context, { isManaged, obstacle: readObstacle(context) }),
    );
    switch (read.status) {
      case "restart":
        break;
      case "usable": {
        const { entries } = read.state.registry;
        const landed = attempted;
        return landed !== null && entries.some(({ hash }) => hash === landed.entryHash)
          ? finish(landed.way, read.state)
          : { ok: false, errorCode: "restart_not_needed" };
      }
      case "nothing_there":
        return { ok: false, errorCode: "nothing_to_replace" };
      case "newer_backup":
        throw refuse("backup_from_newer_app");
      default:
        throw refusalOf(read);
    }
    const { restart: found } = read;
    const { way, waiting } = found;
    ({ isFirstBackup } = found);

    // An answer given in this run was about what was there then: with nothing there any
    // more, another device can hold what the start-over would shut out.
    if (!needsNoAnswer(found) || (way === "start_over" && agreed !== null)) {
      const hasRecords = await readHasRecords(run, now);
      if (found.server.isEarlierVersion && !hasRecords) {
        return { ok: false, errorCode: "earlier_backup_only_copy" };
      }
      const shown = shownOf(found);
      if (!isSameShownState(agreed, shown)) {
        const question = describeRestart(run, found, { hasRecords, isAgain: agreed !== null });
        if ((await askBeforeRestart?.(question)) !== true) {
          return { ok: false, errorCode: "restart_declined" };
        }
        agreed = shown;
        // The answer can have taken long: read again before anything is sent.
        continue;
      }
    }

    if (way === "start_over" && waiting === null && phrase.shown === null) {
      const recoveryPhrase = createRecoveryPhrase();
      const keys = deriveRecoveryKeys(recoveryPhrase);
      phrase.shown = keys;
      if ((await phraseQuestions.showNewPhrase(recoveryPhrase)) !== true) {
        return { ok: false, errorCode: "restart_declined" };
      }
      recovery = keys;
      continue;
    }

    const isWaitingOfOther =
      waiting !== null && (recovery === null || !isPhraseOf(waiting, recovery));
    const recoveryKeyID = recoveryKeyIDOf(found, recovery);
    const operation: StatePermissionOperation =
      way === "put_back" || (way === "whole_list" && changesPhraseLater)
        ? "phrase_change"
        : "start_over";
    const key = `${way}:${operation}:${recoveryKeyID}`;
    const needsStep =
      way === "start_over" || (isManaged ? needsPermission : needsPassword(found));
    if (needsStep && step?.key !== key) {
      const given = await phraseQuestions.askForCredentials({
        needsNewPhrase: isWaitingOfOther,
        removes: [],
        leavesUnfinished: waiting !== null,
        isFirstBackup: found.isFirstBackup,
        way,
        problem,
      });
      if (!given) {
        return { ok: false, errorCode: "restart_declined" };
      }
      const { recoveryPhrase, ...stepUp } = given;
      if (isWaitingOfOther && recoveryPhrase?.trim()) {
        const typed = isValidRecoveryPhrase(recoveryPhrase)
          ? deriveRecoveryKeys(recoveryPhrase)
          : null;
        if (typed === null || !isPhraseOf(waiting, typed)) {
          problem = "phrase_wrong";
          continue;
        }
        recovery = typed;
      }
      // The person can have taken long, and signed in to another account meanwhile.
      await requireCurrent(context);
      const answer = await run.authorizePhraseChange({ operation, recoveryKeyID, stepUp });
      if (answer.ok) {
        step = { authorization: answer.authorization, key };
        problem = null;
      } else {
        problem = readCredentialProblem(answer.errorCode);
        if (problem === null) {
          throw new StateRunError(answer);
        }
      }
      continue;
    }

    const result = await sendRestart(context, found, {
      agreed,
      label: secrets.device.deviceLabel,
      recovery: isWaitingOfOther ? null : recovery,
      authorization: needsStep ? step!.authorization : null,
      readSnapshot,
      maxBlobBytes,
    });
    switch (result.status) {
      case "sent":
        return finish(way, result.state);
      case "unconfirmed":
        // Over a list it makes no sense, and would come again for the same write.
        if (
          result.errorCode === "start_over_required" &&
          way === "put_back" &&
          found.server.length === 0
        ) {
          keepObstacle(context, { code: "start_over_required", entryHash: null });
          continue;
        }
        attempted = { way, entryHash: result.entryHash };
        unconfirmed += 1;
        if (unconfirmed < MAX_UNCONFIRMED) {
          continue;
        }
        throw refusalOf(result);
      case "failed": {
        const refused = readCredentialProblem(result.errorCode);
        if (refused !== null && (needsStep || isManaged)) {
          // Without a permission sent there is none that expired: it is asked for once.
          problem = needsStep ? refused : null;
          needsPermission = true;
          step = null;
          if (
            needsStep &&
            way === "whole_list" &&
            refused === "permission_expired" &&
            found.held!.registry.entries.some(({ signed }) => signed.cosig !== undefined)
          ) {
            changesPhraseLater = !changesPhraseLater;
          }
          continue;
        }
        if (isManaged && result.errorCode === "named_entry_missing" && way !== "start_over") {
          const entryHash = found.held!.registry.newest.hash;
          keepObstacle(context, { code: "named_entry_missing", entryHash });
          continue;
        }
        throw refusalOf(result);
      }
      case "ask_first":
        throw refuse("sync_state_changed");
      case "no_further_backup":
        throw refuse("generic");
      default:
        throw refusalOf(result);
    }
  }
}

async function readHasRecords({ storage }: Run, now: Date): Promise<boolean> {
  const diary = await buildSyncSnapshot(storage, now);
  return (
    diary.dayLogs.some(hasDayLogData) ||
    [
      diary.pregnancies,
      diary.kickSessions,
      diary.contractionSessions,
      diary.postpartumRecords,
      diary.screeningResponses,
    ].some(({ length }) => length > 0)
  );
}

function describeRestart(
  { context: { deviceID } }: Run,
  found: Restart,
  { hasRecords, isAgain }: { hasRecords: boolean; isAgain: boolean },
): RestartQuestion {
  const { way, own, held, waiting, server } = found;
  const { registry, blob } = server;
  const isOwn = registry?.entries.some(({ body }) => findListedDevice(body, deviceID)) === true;
  const ids = registry?.newest.body.devices.map(({ device_id: id }) => id) ?? [];
  const epochKey = own?.anchor.trust.epochKey ?? null;
  return {
    way,
    isAgain,
    list: server.length === 0 ? "none" : registry === null ? "unreadable" : isOwn ? "own" : "other",
    devices: registry
      ? listDevices({ registry, epochKey }, ids).map((device) => ({
          ...device,
          isThisDevice: device.deviceID === deviceID,
        }))
      : [],
    devicesAfter: way === "start_over" ? 1 : held!.registry.newest.body.devices.length,
    backup: blob && { updatedAt: blob.updatedAt, isEarlierVersion: server.isEarlierVersion },
    hasEarlierPackage: blob === null && server.isEarlierVersion,
    hasRecords,
    lacksKnownBackup: !isDiaryNewest(found),
    otherDeviceMayHelp: found.mayComeBack,
    mayBeOutdated: mayBeOutdated(found),
    finishesEarlier: waiting !== null && !found.isFirstBackup,
    isFirstBackup: found.isFirstBackup,
  };
}

/** Which phrase is valid, as far as this device can tell. */
async function reportPhrase(run: Run, { shown }: ShownPhrase): Promise<PhraseReport> {
  const { stores } = run.context;
  const own = await loadDeviceRegistry(stores).catch(() => null);
  if (own === null || !("anchor" in own)) {
    return { newPhrase: shown && "unknown", phraseNews: null };
  }
  const { device, anchor } = own;
  const { trust, registry } = anchor;
  let phraseNews: PhraseNews | null;
  if (registry === null) {
    phraseNews = await readPhraseNewsWithoutList(stores, trust);
  } else {
    const state = { registry, trust, device } as ReadyState;
    const waiting = await findWaiting(run.context, state).catch(() => null);
    phraseNews = await readPhraseNews(stores, state, waiting, { isStored: true });
  }
  const isInForce =
    shown !== null && registry !== null && hasRecoveryKeys(registry.newest.body, shown);
  const canArrive = trust.pending?.seq === 0;
  return {
    phraseNews,
    newPhrase: shown && (isInForce ? "in_force" : canArrive ? "unknown" : "not_in_force"),
  };
}
