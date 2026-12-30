import { listDevices, type ListedDevice } from "../security/protocol-v2-device-names";
import { deriveRecoveryKeys, type ProtocolV2Keys } from "../security/protocol-v2-keys";
import { FIRST_OF_LAST_PLACES, findListedDevice } from "../security/protocol-v2-registry";
import {
  findLetIn,
  isGone,
  readDeviceOrigins,
  readPhraseOrigin,
  type RegistryActor,
} from "../security/protocol-v2-registry-origins";
import { hasRecoveryKeys } from "../security/protocol-v2-registry-trust";
import { isValidRecoveryPhrase } from "../security/sync-crypto";
import type { ReadyState } from "./sync-state-read";

/**
 * What a person has to be asked before a device leaves the list, and whether the
 * answer can be carried out
 * (docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md, 2.5, "Removing a
 * device"). Nothing here is sent or stored.
 */

/** How a device came into the list. */
export type LetIn = {
  /** Null for a device that is gone, and where nobody let it in. */
  by: ListedDevice | null;
  how:
    /** The device `by` added it. */
    | "added"
    /** It joined with the phrase that `by` had set, or a device that is gone. */
    | "with_set_phrase"
    /** It joined with the phrase that the account began with, or began the account. */
    | "with_first_phrase";
};

export type DeviceEntry = ListedDevice & { isThisDevice: boolean; letIn: LetIn };

export type PhraseQuestion = {
  /** Who set the phrase in force. Null for a device that is gone. */
  setBy: ListedDevice | null;
  /** Asked only when this device, one of `letIn`, does not stay. */
  onlyWithoutDeviceID: string | null;
  /** Whether the removal can go out now and the phrase be changed later. */
  canChangeLater: boolean;
};

export type RemovalQuestion = {
  device: DeviceEntry;
  /** The whole list that the question is about, for the numbers on the screen. */
  devices: readonly DeviceEntry[];
  /** Each of them stays or goes: no answer is chosen beforehand. */
  letIn: readonly DeviceEntry[];
  phrase: PhraseQuestion | null;
  /** Whether `change_now` is an answer, also where the phrase is not asked about. */
  canChangeNow: boolean;
  /** Why it is asked again. Nothing was sent for the last answer. */
  problem: RemovalProblem | null;
};

/** One for every device of `letIn`: whether it stays. */
export type StaysAnswer = Readonly<Record<string, boolean>>;

export type RemovalAnswer = {
  stays: StaysAnswer;
  /**
   * The phrase stays only when it is typed correctly and the person set it on that
   * device themselves. `change_later` removes the device now and leaves the point
   * open. `change_now` sets a new phrase in the same entry. Null where the phrase is
   * not asked about.
   */
  phrase:
    | { recoveryPhrase: string; setItMyself: boolean }
    | "change_later"
    | "change_now"
    | null;
};

/** What is asked before the phrase alone is changed. */
export type PhraseChangeQuestion = {
  /** The whole list, for the numbers on the screen. */
  devices: readonly DeviceEntry[];
  /** Let in by a device that is gone: each stays or goes with the same entry. */
  letIn: readonly DeviceEntry[];
  /** The list is nearly full, and takes this change only with a device that leaves. */
  needsRemoval: boolean;
  problem: PhraseChangeProblem | null;
};

export type PhraseChangeProblem = "list_changed" | "devices_unanswered" | "nobody_leaves";

export type RemovalProblem =
  /** Another device changed the list meanwhile. This is the new one. */
  | "list_changed"
  | "devices_unanswered"
  | "phrase_unanswered"
  | "phrase_wrong"
  /** Somebody else set it: it has to be changed. */
  | "phrase_not_own"
  /** Too few places are left to change the phrase after this removal. */
  | "no_place_to_change_later";

type StateOfList = Pick<ReadyState, "registry" | "trust" | "device">;

/** Every listed device, with who let it in. */
export function describeDevices(state: StateOfList): DeviceEntry[] {
  const { registry } = state;
  const ids = registry.newest.body.devices.map(({ device_id: deviceID }) => deviceID);
  return describe(state, ids);
}

function describe(state: StateOfList, deviceIDs: readonly string[]): DeviceEntry[] {
  const origins = readDeviceOrigins(state.registry);
  return listDevices(namesOf(state), deviceIDs).map((device) => {
    const { letInBy, withPhrase } = origins.get(device.deviceID)!;
    const how = !withPhrase ? "added" : letInBy === null ? "with_first_phrase" : "with_set_phrase";
    return {
      ...device,
      isThisDevice: device.deviceID === state.device.deviceID,
      letIn: { by: nameActor(state, letInBy), how },
    };
  });
}

/** Null for nobody, and for one that is gone: no key opens its name any more. */
export function nameActor(state: StateOfList, actor: RegistryActor): ListedDevice | null {
  return actor === null || isGone(state.registry, actor)
    ? null
    : listDevices(namesOf(state), [actor])[0]!;
}

/** Without the current key the names come from the newest epoch that this device can read. */
function namesOf({ registry, trust }: StateOfList) {
  return { registry, epochKey: trust.epochKey };
}

/**
 * The phrase in force where a device set it that is no longer listed, until this
 * person has answered for it or it is changed: its holder can open the backup and
 * join again.
 */
export function findOpenPhrase({
  registry,
  trust,
}: Pick<ReadyState, "registry" | "trust">): { entryHash: string } | null {
  const { setBy, entryHash } = readPhraseOrigin(registry);
  return isGone(registry, setBy) && trust.ownPhraseEntry !== entryHash ? { entryHash } : null;
}

/** The device has to be in the list. */
export function buildRemovalQuestion(
  state: StateOfList,
  deviceID: string,
  problem: RemovalProblem | null,
  canChangeNow = false,
): RemovalQuestion {
  const { registry, trust } = state;
  const letIn = findLetInByOthers(state, [deviceID]);
  const { setBy, entryHash } = readPhraseOrigin(registry);
  const isConcerned =
    setBy !== null &&
    trust.ownPhraseEntry !== entryHash &&
    (setBy === deviceID || isGone(registry, setBy) || letIn.includes(setBy));
  return {
    device: describe(state, [deviceID])[0]!,
    devices: describeDevices(state),
    letIn: describe(state, letIn),
    phrase: isConcerned
      ? {
          setBy: nameActor(state, setBy),
          onlyWithoutDeviceID: letIn.includes(setBy) ? setBy : null,
          // The change needs an entry after this one, below the places kept for removals.
          canChangeLater: registry.entries.length < FIRST_OF_LAST_PLACES - 1,
        }
      : null,
    canChangeNow,
    problem,
  };
}

/** The family of `removed`, without this device: it cannot leave by its own entry. */
function findLetInByOthers(
  { registry, device }: StateOfList,
  removed: readonly string[],
): string[] {
  return findLetIn(registry, removed).filter((id) => id !== device.deviceID);
}

export function buildPhraseChangeQuestion(
  state: StateOfList,
  problem: PhraseChangeProblem | null,
): PhraseChangeQuestion {
  return {
    devices: describeDevices(state),
    letIn: describe(state, findLetInByOthers(state, [])),
    needsRemoval: state.registry.entries.length >= FIRST_OF_LAST_PLACES,
    problem,
  };
}

/** The devices that leave with a change of the phrase alone. */
export function judgePhraseChangeAnswer(
  state: StateOfList,
  stays: StaysAnswer,
): { ok: true; deviceIDs: string[] } | { ok: false; problem: PhraseChangeProblem } {
  const { letIn, needsRemoval } = buildPhraseChangeQuestion(state, null);
  const deviceIDs = readLeaving(letIn, stays);
  if (deviceIDs === null) {
    return { ok: false, problem: "devices_unanswered" };
  }
  return needsRemoval && deviceIDs.length === 0
    ? { ok: false, problem: "nobody_leaves" }
    : { ok: true, deviceIDs };
}

/** Null while one of them has no answer. */
function readLeaving(letIn: readonly DeviceEntry[], stays: StaysAnswer): string[] | null {
  const answers = letIn.map(({ deviceID }): unknown => stays[deviceID]);
  return answers.every((answer) => typeof answer === "boolean")
    ? letIn.filter((_, index) => answers[index] === false).map(({ deviceID }) => deviceID)
    : null;
}

export type JudgedAnswer =
  | {
      ok: true;
      deviceIDs: string[];
      /** The keys of the phrase in force, once it was typed. */
      recovery: ProtocolV2Keys | null;
      /** The entry of a phrase that the person set themselves. */
      ownPhraseEntry: string | null;
      /** The same entry sets a new phrase. */
      changesPhrase: boolean;
    }
  | { ok: false; problem: RemovalProblem };

export function judgeRemovalAnswer(
  state: StateOfList,
  deviceID: string,
  { stays, phrase }: RemovalAnswer,
  canChangeNow = false,
): JudgedAnswer {
  const question = buildRemovalQuestion(state, deviceID, null);
  const leaving = readLeaving(question.letIn, stays);
  if (leaving === null) {
    return { ok: false, problem: "devices_unanswered" };
  }
  const deviceIDs = [deviceID, ...leaving];
  const plain = { ok: true as const, deviceIDs, recovery: null, ownPhraseEntry: null };
  if (phrase === "change_now") {
    return canChangeNow
      ? { ...plain, changesPhrase: true }
      : { ok: false, problem: "phrase_unanswered" };
  }
  const { onlyWithoutDeviceID = null, canChangeLater = false } = question.phrase ?? {};
  const isAsked =
    question.phrase !== null &&
    (onlyWithoutDeviceID === null || leaving.includes(onlyWithoutDeviceID));
  if (!isAsked) {
    return { ...plain, changesPhrase: false };
  }
  if (phrase === null) {
    return { ok: false, problem: "phrase_unanswered" };
  }
  if (phrase === "change_later") {
    return canChangeLater
      ? { ...plain, changesPhrase: false }
      : { ok: false, problem: "no_place_to_change_later" };
  }
  const judged = judgePhrase(state, phrase);
  return judged.ok ? { ...judged, deviceIDs, changesPhrase: false } : judged;
}

/** The two questions about a phrase that a stranger can have set. */
export function judgePhrase(
  { registry }: Pick<ReadyState, "registry">,
  { recoveryPhrase, setItMyself }: { recoveryPhrase: string; setItMyself: boolean },
):
  | { ok: true; recovery: ProtocolV2Keys; ownPhraseEntry: string }
  | { ok: false; problem: "phrase_wrong" | "phrase_not_own" } {
  if (!isValidRecoveryPhrase(recoveryPhrase)) {
    return { ok: false, problem: "phrase_wrong" };
  }
  const recovery = deriveRecoveryKeys(recoveryPhrase);
  if (!hasRecoveryKeys(registry.newest.body, recovery)) {
    return { ok: false, problem: "phrase_wrong" };
  }
  return setItMyself === true
    ? { ok: true, recovery, ownPhraseEntry: readPhraseOrigin(registry).entryHash }
    : { ok: false, problem: "phrase_not_own" };
}

export function isInList({ registry }: Pick<ReadyState, "registry">, deviceID: string): boolean {
  return findListedDevice(registry.newest.body, deviceID) !== undefined;
}
