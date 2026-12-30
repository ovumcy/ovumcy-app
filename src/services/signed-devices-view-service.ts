import type { JoinAccountCopy } from "../i18n/join-account-copy";
import type { SignedDevicesCopy } from "../i18n/signed-devices-copy";
import type { DeviceEntry, RemovalAnswer, RemovalQuestion } from "../sync/sync-state-removal-question";
import type { CopyQuestion } from "../sync/sync-state-remove-run";
import { describeListedDevice, listDeviceLines } from "./join-account-view-service";

/**
 * What the screens show of the signed list of devices and of the questions before a
 * removal. The run decides; nothing here fills in an answer that the person has not given.
 */

/** Both catalogs: the second one says how a device and its name are written. */
export type SignedDevicesTexts = { copy: SignedDevicesCopy; names: JoinAccountCopy };

type Listed = Pick<DeviceEntry, "deviceID" | "name">;

export type SignedDeviceView = {
  deviceID: string;
  title: string;
  name: string;
  origin: string;
  isThisDevice: boolean;
  sentWrongKey: boolean;
  removeLabel: string;
};

/** `devices` is the whole list: the numbers come from it, here and on every other device. */
export function buildSignedDeviceView(
  device: DeviceEntry,
  devices: readonly DeviceEntry[],
  { copy, names }: SignedDevicesTexts,
  wrongKeyFrom: Listed | null = null,
): SignedDeviceView {
  return {
    deviceID: device.deviceID,
    ...describeListedDevice(device, devices, names),
    origin: describeOrigin(device, devices, copy),
    isThisDevice: device.isThisDevice,
    sentWrongKey: wrongKeyFrom?.deviceID === device.deviceID,
    removeLabel: withNumberOf(copy.list.removeNumberedLabel, device, devices),
  };
}

function describeOrigin(
  { letIn: { by, how } }: DeviceEntry,
  devices: readonly DeviceEntry[],
  { list }: SignedDevicesCopy,
): string {
  if (how === "with_first_phrase") {
    return list.firstPhrase;
  }
  const isAdded = how === "added";
  if (by === null) {
    return isAdded ? list.addedByGone : list.phraseByGone;
  }
  if (devices.some(({ deviceID, isThisDevice }) => isThisDevice && deviceID === by.deviceID)) {
    return isAdded ? list.addedByThis : list.phraseByThis;
  }
  return withNumberOf(isAdded ? list.addedBy : list.phraseBy, by, devices);
}

function withNumberOf(
  template: string,
  device: Listed,
  devices: readonly DeviceEntry[],
): string {
  const number = devices.findIndex(({ deviceID }) => deviceID === device.deviceID) + 1;
  return template.replace("%d", String(number));
}

/** What the person says about the phrase in force. The first one needs the phrase itself. */
export type PhraseChoice = "own_now" | "own_later" | "not_own";

export type RemovalChoice = {
  stays: Readonly<Record<string, boolean>>;
  phrase: PhraseChoice | null;
  typedPhrase: string;
};

export const NO_REMOVAL_CHOICE: RemovalChoice = { stays: {}, phrase: null, typedPhrase: "" };

export type RemovalChoiceView = {
  /** Why the run asks again. */
  problem: RemovalQuestion["problem"];
  device: SignedDeviceView;
  letIn: (SignedDeviceView & { stays: boolean | null })[];
  phrase: {
    setBy: string;
    choice: PhraseChoice | null;
    needsPhrase: boolean;
    /** What follows from leaving the phrase in use, or why that is not possible. */
    consequence: string;
  } | null;
  /** Null while something is open. */
  answer: RemovalAnswer | null;
};

export function buildRemovalChoiceView(
  question: RemovalQuestion,
  { stays, phrase: choice, typedPhrase }: RemovalChoice,
  texts: SignedDevicesTexts,
): RemovalChoiceView {
  const { device, devices, letIn, phrase } = question;
  const { question: copy } = texts.copy;
  const isPhraseAsked =
    phrase !== null &&
    (phrase.onlyWithoutDeviceID === null || stays[phrase.onlyWithoutDeviceID] === false);
  const leavesForLater = choice === "own_later" || choice === "not_own";

  let phraseAnswer: RemovalAnswer["phrase"] = null;
  if (isPhraseAsked && choice === "own_now" && typedPhrase.trim() !== "") {
    phraseAnswer = { recoveryPhrase: typedPhrase, setItMyself: true };
  } else if (isPhraseAsked && leavesForLater && phrase.canChangeLater) {
    phraseAnswer = "change_later";
  }
  const isComplete =
    letIn.every(({ deviceID }) => stays[deviceID] !== undefined) &&
    (!isPhraseAsked || phraseAnswer !== null);

  return {
    problem: question.problem,
    device: buildSignedDeviceView(device, devices, texts),
    letIn: letIn.map((entry) => ({
      ...buildSignedDeviceView(entry, devices, texts),
      stays: stays[entry.deviceID] ?? null,
    })),
    phrase: isPhraseAsked
      ? {
          setBy:
            phrase.setBy === null
              ? copy.phraseSetByGone
              : withNumberOf(copy.phraseSetBy, phrase.setBy, devices),
          choice,
          needsPhrase: choice === "own_now",
          consequence: !phrase.canChangeLater
            ? copy.phraseNoPlace
            : leavesForLater
              ? copy.phraseLater
              : "",
        }
      : null,
    answer: isComplete ? { stays, phrase: phraseAnswer } : null,
  };
}

/** The last words before a removal goes out: who leaves, and that the phrase stays. */
export function buildRemovalConfirmation(
  { device, devices, letIn }: RemovalQuestion,
  { stays, phrase }: RemovalAnswer,
  { copy: { confirm }, names }: SignedDevicesTexts,
): string {
  const leaving = [device, ...letIn.filter(({ deviceID }) => stays[deviceID] === false)];
  return [
    [confirm.removes, ...listDeviceLines(leaving, devices, names)].join("\n"),
    ...(phrase === "change_later" ? [confirm.phraseStays] : []),
    confirm.question,
  ].join("\n\n");
}

/** In the order in which it has to be read: an empty diary first, then what is lost. */
export function buildCopyQuestionTexts(
  { isLost, finishesEarlierRemoval, dropsKept, wrongKeyFrom, devices }: CopyQuestion,
  hasEntries: boolean,
  { copy: { copy }, names }: SignedDevicesTexts,
): { important: string[]; details: string[]; confirmation: string } {
  return {
    important: [
      ...(hasEntries ? [] : [copy.noEntries]),
      copy.takesPlace,
      ...(dropsKept ? [copy.dropsKept] : []),
    ],
    details: [
      ...(finishesEarlierRemoval ? [copy.earlierRemoval] : []),
      isLost ? copy.isLost : copy.unusable,
      ...(wrongKeyFrom === null
        ? []
        : [[copy.wrongKeyFrom, ...listDeviceLines([wrongKeyFrom], devices, names)].join("\n")]),
      ...(isLost ? [] : [copy.kept]),
      finishesEarlierRemoval ? copy.cancelWaits : copy.cancelKeeps,
    ],
    confirmation: hasEntries ? copy.confirm : copy.confirmNoEntries,
  };
}

/** Null for a refusal that says the same after a removal as anywhere else. */
export function describeRemovalFailure(
  errorCode: string,
  { failure }: SignedDevicesCopy,
): string | null {
  switch (errorCode) {
    case "network_failed":
      return failure.notConfirmed;
    case "sync_state_changed":
      return failure.changedMeanwhile;
    case "removes_this_device":
      return failure.thisDevice;
    case "device_list_full":
      return failure.listFull;
    case "generic":
      return failure.failed;
    default:
      return null;
  }
}
