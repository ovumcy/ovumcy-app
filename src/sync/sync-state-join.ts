import type { DeviceKeyStore } from "../security/device-key-store";
import { ensureDeviceKeys, type StoredDeviceKeys } from "../security/device-keys";
import { type DeviceCodeRefusal, findDeviceByCode } from "../security/protocol-v2-device-code";
import { findTellingName } from "../security/protocol-v2-device-names";
import { openRecoveryPackage } from "../security/protocol-v2-key-delivery";
import type { ProtocolV2Keys } from "../security/protocol-v2-keys";
import { findListedDevice, type VerifiedRegistry } from "../security/protocol-v2-registry";
import {
  type BuildRefusal,
  type BuiltEntry,
  findJoinRefusal,
  joinRegistry,
} from "../security/protocol-v2-registry-builder";
import { readPhraseOrigin } from "../security/protocol-v2-registry-origins";
import {
  acceptRegistry,
  acceptRegistryWithPhrase,
  type RegistryPhraseRefusal,
} from "../security/protocol-v2-registry-trust";
import {
  NO_REGISTRY_TRUST,
  type RegistryTrust,
  type StoredEpochKey,
} from "../security/registry-trust-record";
import {
  type DeviceRegistryState,
  isSameHead,
  leaveDeviceRegistry,
  loadDeviceRegistry,
  resumePendingEntry,
  saveDeviceRegistry,
  saveVerifiedBackup,
} from "./device-registry-state";
import { updatePhraseNote } from "./phrase-note";
import { type OpenedBackup, sendStateChange, type StateChangeResult } from "./sync-state-change";
import {
  judgeBackup,
  type KeyRefusal,
  openServerBackup,
  type PresentState,
  readLocally,
  readServerBlob,
  readServerChain,
  type ReadyState,
  requestSync,
  requireCurrent,
  requireSaved,
  runSyncState,
  type ServerBackup,
  settlePendingEntry,
  stateOf,
  stopAtFailure,
  type SyncStateContext,
  type SyncStateStop,
  SyncStateStopError,
} from "./sync-state-read";
import { keysStopped, mayReplaceState, type WriteContext } from "./sync-state-write";

/**
 * How a new device comes into the list with the recovery phrase
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, "A new
 * device with the phrase").
 *
 * The steps, in this order and each on its own call, because the person answers
 * in between: `openAccount` opens everything and replaces nothing. After the
 * person has agreed, `leaveOldPlace` gives up an earlier membership and
 * `trustAccount` stores the list. Then the diary is imported, `keepAsDiary` says
 * so, and `joinAccount` sends the one entry. After a stop anywhere `openAccount`
 * begins again: it says when the device is a member already, and when the diary
 * here is the backup already.
 */

export type JoinContext = Omit<WriteContext, "stores"> & {
  stores: WriteContext["stores"] & { keyStore: Pick<DeviceKeyStore, "clearDeviceKeys"> };
};

/**
 * What the phrase opened. Nothing of it is stored yet. It holds the keys of the
 * phrase and the diary itself, also inside a `JoinResult`: keep it in memory for the
 * length of the flow, and never log it, store it or put it into a route.
 */
export type OpenedAccount = {
  recovery: ProtocolV2Keys;
  registry: VerifiedRegistry;
  epochKey: StoredEpochKey;
  /** Null when the server holds none. */
  backup: OpenedBackup | null;
  /** Whether the local diary is based on that backup: an import would only repeat it. */
  isDiary: boolean;
  /**
   * The list knows this device id. Nothing returns to a list, so the device joins
   * under a new id with new keys.
   */
  needsNewIdentity: boolean;
  /** The place in another list, or the lost one in this list, that has to go first. */
  leaves: { device: StoredDeviceKeys; trust: RegistryTrust } | null;
  /**
   * An entry of an earlier attempt that the server can still take. No other one can
   * go out before it, so show the person whom it leaves out.
   */
  waiting: { built: BuiltEntry; leavesOut: readonly string[] } | null;
  /** The pending entry of a load from before the list was read. */
  waitingAtRead: RegistryTrust["pending"];
};

/**
 * The listed device that sealed a wrong key for the phrase. The names open with a key of
 * the list, which a device that is new to it does not have: `name` is null then. `number`
 * is its place in the list, from 1, as every device of the account shows it.
 */
export type KeySender = { name: string | null; number: number };

export type OpenAccountResult =
  | { status: "opened"; account: OpenedAccount }
  /** The device is in the list. No phrase is needed, also where `state` lacks the key. */
  | { status: "member"; state: ReadyState }
  /**
   * With `isOtherList` the server shows another list than the one this device
   * follows or has begun, so the phrase may well be right: say that first.
   */
  | { status: "phrase_refused"; reason: RegistryPhraseRefusal["reason"]; isOtherList: boolean }
  | ({ status: "key_refused"; sender?: KeySender } & KeyRefusal)
  /** The list and the phrase are right, and the backup beside them does not open. */
  | { status: "copy_refused"; backup: Exclude<ServerBackup, { status: "none" | "newest" }> }
  | Exclude<PresentState, ReadyState | { status: "not_member" }>;

export type JoinResult =
  /**
   * `stillListed` names the listed devices that the person has not kept: an earlier
   * attempt that arrived first had kept them, or they came in after the entry. They
   * can be removed now.
   */
  | { status: "joined"; state: ReadyState; stillListed: readonly string[] }
  /** The list is another one than the person was shown: show it, and ask again. */
  | { status: "list_changed"; account: OpenedAccount }
  /**
   * `account.waiting` leaves out other devices than the person has chosen now.
   * Nothing was sent: ask whether to go on with that choice.
   */
  | { status: "other_choice_waiting"; account: OpenedAccount }
  /** One of the codes keeps no device of the shown list. Nothing was sent. */
  | { status: "code_refused"; reason: DeviceCodeRefusal["reason"] }
  /** No entry can do this: see `BuildRefusal`. */
  | { status: "not_built"; reason: BuildRefusal["reason"] }
  | Exclude<StateChangeResult, { status: "changed" }>
  | Exclude<OpenAccountResult, { status: "opened" | "member" }>;

/**
 * Checks the phrase against the account and opens the backup. It changes nothing
 * that is on the device; a list that contains the own entry settles that one, as
 * every read does.
 */
export function openAccount(
  context: SyncStateContext,
  recovery: ProtocolV2Keys,
): Promise<OpenAccountResult> {
  return runSyncState(async (): Promise<OpenAccountResult> => {
    const state = await settlePendingEntry(context);
    if (state.status === "ready") {
      if (state.isListed) {
        return { status: "member", state };
      }
    } else if (
      state.status !== "not_member" &&
      !(state.status === "list_refused" && state.reason === "foreign")
    ) {
      return state;
    }
    const first = await tryOpen(context, recovery);
    // Another device can have changed the list between the requests: once more.
    return first.status === "key_refused" || first.status === "copy_refused"
      ? tryOpen(context, recovery)
      : first;
  });
}

async function tryOpen(
  context: SyncStateContext,
  recovery: ProtocolV2Keys,
): Promise<Exclude<OpenAccountResult, { status: "member" }>> {
  const own = await readLocally(loadDeviceRegistry(context.stores));
  const chain = await readServerChain(context);
  // Before the phrase: a list that is cut short must not read as a wrong phrase.
  const isOtherList = isNotFollowed(own, chain);
  const accepted = acceptRegistryWithPhrase(chain, recovery);
  if (!accepted.ok) {
    const { reason } = accepted;
    return reason === "phrase_unknown" || reason === "phrase_replaced"
      ? { status: "phrase_refused", reason, isOtherList: isOtherList || hasBegunList(own) }
      : { status: "list_refused", reason: requireNotEmpty(reason) };
  }
  const { registry } = accepted;
  const place = findOwnPlace(context, own, isOtherList, registry);

  const answer = await requestSync(context, (token) => context.api.getRecoveryPackage(token));
  if (!answer.ok) {
    if (answer.errorCode === "recovery_package_not_found") {
      return { status: "key_refused", reason: "missing" };
    }
    throw stopAtFailure(answer);
  }
  const opened = openRecoveryPackage(answer.recoveryPackage, registry, recovery);
  if (!opened.ok) {
    const { ok: _, ...refusal } = opened;
    return "senderID" in refusal
      ? {
          status: "key_refused",
          ...refusal,
          sender: describeSender(registry, place.trust, refusal.senderID),
        }
      : { status: "key_refused", ...refusal };
  }
  const { epochKey } = opened;

  const blob = await readServerBlob(context);
  const trust = place.trust ?? NO_REGISTRY_TRUST;
  let backup: OpenedBackup | null = null;
  if (blob !== null) {
    const judged = judgeBackup(blob, registry, trust, epochKey);
    if (judged.status !== "newest") {
      return { status: "copy_refused", backup: judged as Exclude<typeof judged, { status: "none" }> };
    }
    const snapshot = openServerBackup({ epochKey, backup: judged });
    if (snapshot === null) {
      const { stored } = judged;
      const { counter, head } = judged.envelope;
      const refused = { status: "refused" as const, reason: "not_opened" as const };
      return {
        status: "copy_refused",
        backup: { ...refused, stored, replaceable: null, signed: { counter, head } },
      };
    }
    backup = { state: stateOf(judged), snapshot };
  }
  return {
    status: "opened",
    account: {
      recovery,
      registry,
      epochKey,
      backup,
      isDiary: backup !== null && isSameHead(trust.diaryHead, backup.state.head),
      needsNewIdentity: place.needsNewIdentity,
      leaves: place.leaves,
      waiting: place.waiting,
      waitingAtRead: place.waitingAtRead,
    },
  };
}

function describeSender(
  registry: VerifiedRegistry,
  trust: RegistryTrust | null,
  senderID: string,
): KeySender {
  const { devices } = registry.newest.body;
  return {
    name: findTellingName(registry, trust?.epochKey ?? null, senderID),
    number: devices.findIndex(({ device_id: deviceID }) => deviceID === senderID) + 1,
  };
}

type OwnPlace = Pick<
  OpenedAccount,
  "leaves" | "needsNewIdentity" | "waiting" | "waitingAtRead"
> & {
  /** What this device keeps of this very list; null when it keeps nothing of it. */
  trust: RegistryTrust | null;
};

/** Whether this device follows a list and the server shows another one. */
function isNotFollowed(own: DeviceRegistryState, chain: readonly unknown[]): boolean {
  if (!("anchor" in own) || own.anchor.trust.trusted === null) {
    return false;
  }
  const continued = acceptRegistry(chain, own.anchor);
  if (!continued.ok && ["shorter", "unplaced"].includes(continued.reason)) {
    // The read before this one saw a list that fits: it moved, or it is hidden now.
    throw new SyncStateStopError({ status: "failed", errorCode: "changed_meanwhile" });
  }
  return !continued.ok;
}

/** Whether a first list of this device still waits, so that any shown one is another. */
function hasBegunList(own: DeviceRegistryState): boolean {
  return "anchor" in own && own.anchor.trust.pending?.seq === 0;
}

function findOwnPlace(
  { deviceID }: SyncStateContext,
  own: DeviceRegistryState,
  isOtherList: boolean,
  registry: VerifiedRegistry,
): OwnPlace {
  // Also without keys: the secure storage can have lost them while the id stayed.
  const needsNewIdentity = registry.entries.some(({ body }) => findListedDevice(body, deviceID));
  if (!("anchor" in own)) {
    return { trust: null, needsNewIdentity, leaves: null, waiting: null, waitingAtRead: null };
  }
  const { device, anchor, pendingEntry } = own;
  const { trust } = anchor;
  const { pending } = trust;
  const leaves = isOtherList || needsNewIdentity ? { device, trust } : null;
  const built =
    leaves === null &&
    pending !== null &&
    pendingEntry !== null &&
    pending.seq > 0 &&
    pending.expectedEntry === registry.newest.hash
      ? resumePendingEntry(registry, pending, pendingEntry)
      : null;
  return {
    trust: isOtherList ? null : trust,
    needsNewIdentity,
    leaves,
    waiting: built && { built, leavesOut: findLeftOut(registry, built) },
    waitingAtRead: pending,
  };
}

function findLeftOut({ newest }: VerifiedRegistry, { registry: next }: BuiltEntry): string[] {
  return newest.body.devices
    .map(({ device_id: deviceID }) => deviceID)
    .filter((deviceID) => !findListedDevice(next.newest.body, deviceID));
}

function isSameChoice(left: readonly string[], right: readonly string[]): boolean {
  return left.every((id) => right.includes(id)) && right.every((id) => left.includes(id));
}

function requireNotEmpty<R extends string>(reason: R): Exclude<R, "empty"> {
  if (reason === "empty") {
    // There was a list a moment ago.
    throw new SyncStateStopError({ status: "failed", errorCode: "changed_meanwhile" });
  }
  return reason as Exclude<R, "empty">;
}

/**
 * Gives up the earlier membership, with its keys. Only after the person has agreed
 * to take this account's diary. A stop after it leaves a new device, which asks
 * for the phrase again.
 */
export function leaveOldPlace(
  context: JoinContext,
  { leaves, registry }: OpenedAccount,
): Promise<{ status: "left" } | SyncStateStop> {
  return runSyncState(async () => {
    // The person took their time to answer: the screen or the sign-in can be gone.
    await requireCurrent(context);
    if (leaves === null) {
      return { status: "left" as const };
    }
    const { stores, wipeEpoch } = context;
    const { device, trust } = leaves;
    const left = await readLocally(
      leaveDeviceRegistry(stores, { device, wipeEpoch }, registry, trust),
    );
    if (left.status !== "left") {
      requireSaved(left);
    }
    return { status: "left" as const };
  });
}

type TrustedAccount = { status: "trusted"; device: StoredDeviceKeys; trust: RegistryTrust };

/**
 * Makes the keys of this device and stores the list, which the device follows from
 * now on. It is no member yet, and uploads nothing.
 */
export function trustAccount(
  context: JoinContext,
  account: OpenedAccount,
): Promise<TrustedAccount | { status: "other_device_keys" } | SyncStateStop> {
  return runSyncState(async () => {
    await requireCurrent(context);
    const { deviceID, stores, wipeEpoch } = context;
    const keys = await ensureDeviceKeys(stores.keyStore, deviceID, wipeEpoch);
    if (keys.status !== "present") {
      return keysStopped(keys.status);
    }
    if (keys.deviceID !== deviceID) {
      return { status: "other_device_keys" as const };
    }
    // The person has just typed it. Not kept, it is told as a change by another device.
    const { entryHash } = readPhraseOrigin(account.registry);
    const { waitingAtRead } = account;
    const known = { known: entryHash, attempt: null, follows: null };
    // Until the list is stored, the note can be all that tells a waiting start-over from a
    // first backup, which would go out without a question.
    const waiting = (await mayReplaceState(stores, waitingAtRead)) ? waitingAtRead : null;
    // What else is in the note stays: sessions of a replaced list can still be open.
    await updatePhraseNote(stores, wipeEpoch, (note) => ({
      ...note,
      ...known,
      ...(waiting && { attempt: waiting.hash }),
    }));
    const saved = await readLocally(
      saveDeviceRegistry(stores, { device: keys, wipeEpoch }, account.registry, { waitingAtRead }),
    );
    const trust = requireSaved(saved);
    if (waiting) {
      await updatePhraseNote(stores, wipeEpoch, (note) => ({ ...note, ...known }));
    }
    return { status: "trusted" as const, device: keys, trust };
  });
}

/**
 * After the import: the diary here holds this backup, and no attempt imports it
 * again. Without an import too where `isDiary` was true: `leaveOldPlace` forgets it.
 */
export function keepAsDiary(
  context: SyncStateContext,
  { device }: TrustedAccount,
  { registry, backup }: OpenedAccount,
): Promise<{ status: "kept" } | SyncStateStop> {
  return runSyncState(async () => {
    await requireCurrent(context);
    if (backup !== null) {
      const { stores, wipeEpoch } = context;
      const writer = { device, wipeEpoch };
      requireSaved(await saveVerifiedBackup(stores, writer, registry, backup.state, true));
    }
    return { status: "kept" as const };
  });
}

function readChoice({ registry }: OpenedAccount, keepCodes: readonly string[]) {
  const keepDeviceIDs: string[] = [];
  for (const code of keepCodes) {
    const kept = findDeviceByCode(registry, code);
    if (!kept.ok) {
      return { status: "code_refused" as const, reason: kept.reason };
    }
    keepDeviceIDs.push(kept.deviceID);
  }
  const findNotKept = ({ newest }: VerifiedRegistry) =>
    newest.body.devices
      .map(({ device_id: deviceID }) => deviceID)
      .filter((deviceID) => !keepDeviceIDs.includes(deviceID));
  return { status: "read" as const, findNotKept };
}

export type ChoiceRefusal =
  | { status: "code_refused"; reason: DeviceCodeRefusal["reason"] }
  | { status: "other_choice_waiting" }
  | { status: "not_built"; reason: BuildRefusal["reason"] };

/**
 * What `joinAccount` would say to this choice over the shown list. Ask it before
 * `leaveOldPlace`: with a full list or a mistyped code nothing here is given up.
 */
export function findChoiceRefusal(
  account: OpenedAccount,
  { label, keepCodes }: { label: string; keepCodes: readonly string[] },
): ChoiceRefusal | null {
  const choice = readChoice(account, keepCodes);
  if (choice.status !== "read") {
    return choice;
  }
  const { registry, recovery, epochKey, waiting } = account;
  const removeDeviceIDs = choice.findNotKept(registry);
  if (waiting !== null) {
    return isSameChoice(waiting.leavesOut, removeDeviceIDs)
      ? null
      : { status: "other_choice_waiting" };
  }
  const reason = findJoinRefusal({ registry, label, recovery, removeDeviceIDs, epochKey });
  return reason && { status: "not_built", reason };
}

/**
 * Sends the one entry that adds this device and leaves out every device whose code
 * is not in `keepCodes`. They are the codes as the person typed them: neither a name
 * in the list nor an id says whose keys stand there, so none is taken instead.
 * `account` is the one the person was shown: over another list nothing is sent, and
 * neither when a code names no device in it, because that device would be left out
 * without a word.
 */
export function joinAccount(
  context: JoinContext,
  input: {
    account: OpenedAccount;
    label: string;
    keepCodes: readonly string[];
    /** The local diary, only for an account without a backup. */
    readSnapshot: () => Promise<Uint8Array>;
    maxBlobBytes: number;
  },
): Promise<JoinResult | { status: "other_device_keys" }> {
  const { account, label, keepCodes, readSnapshot, maxBlobBytes } = input;
  const { recovery } = account;
  return runSyncState(async () => {
    const choice = readChoice(account, keepCodes);
    if (choice.status !== "read") {
      return choice;
    }
    const { findNotKept } = choice;
    const removeDeviceIDs = findNotKept(account.registry);
    const joined = (state: ReadyState) => ({
      status: "joined" as const,
      state,
      stillListed: findNotKept(state.registry).filter((id) => id !== context.deviceID),
    });
    let unconfirmed: StateChangeResult | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const opening = await openAccount(context, recovery);
      if (opening.status === "member") {
        return joined(opening.state);
      }
      if (opening.status !== "opened") {
        return opening;
      }
      const { account: found } = opening;
      const { registry, epochKey, waiting, backup } = found;
      if (registry.newest.hash !== account.registry.newest.hash) {
        return { status: "list_changed" as const, account: found };
      }
      if (waiting && !isSameChoice(waiting.leavesOut, removeDeviceIDs)) {
        return { status: "other_choice_waiting" as const, account: found };
      }
      const trusted = await trustAccount(context, found);
      if (trusted.status !== "trusted") {
        return trusted;
      }
      const { device, trust } = trusted;
      const built =
        waiting?.built ??
        joinRegistry({
          registry,
          device,
          label,
          recovery,
          removeDeviceIDs,
          epochKey,
        });
      if (!built.ok) {
        return { status: "not_built" as const, reason: built.reason };
      }
      const { waitingAtRead } = found;
      const change = { device, trust, waitingAtRead, before: registry, built, backup, recovery };
      const result = await sendStateChange(context, { ...change, readSnapshot, maxBlobBytes });
      if (result.status === "changed") {
        return joined(result.state);
      }
      if (result.status !== "unconfirmed") {
        return result;
      }
      unconfirmed = result;
    }
    return unconfirmed as Extract<StateChangeResult, { status: "unconfirmed" }>;
  });
}
