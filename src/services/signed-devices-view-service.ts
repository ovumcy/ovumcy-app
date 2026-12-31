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

export type PhraseTime = "now" | "later";

export type RemovalChoice = {
  stays: Readonly<Record<string, boolean>>;
  phrase: PhraseChoice | null;
  typedPhrase: string;
  /** When a phrase that cannot stay is changed. */
  when: PhraseTime | null;
  /** A new phrase with a removal that does not ask about it. */
  alsoNewPhrase: boolean;
};

export const NO_REMOVAL_CHOICE: RemovalChoice = {
  stays: {},
  phrase: null,
  typedPhrase: "",
  when: null,
  alsoNewPhrase: false,
};

export type RemovalChoiceView = {
  /** Why the run asks again. */
  problem: RemovalQuestion["problem"];
  device: SignedDeviceView;
  letIn: (SignedDeviceView & { stays: boolean | null })[];
  phrase: {
    setBy: string;
    choice: PhraseChoice | null;
    needsPhrase: boolean;
    /** When it can be changed. Empty where that is not asked. */
    times: readonly PhraseTime[];
    when: PhraseTime | null;
    /** What follows from leaving the phrase in use, or why that is not possible. */
    consequence: string;
  } | null;
  /** Whether a new phrase goes with it. Null where that is not offered. */
  alsoNewPhrase: boolean | null;
  /** Null while something is open. */
  answer: RemovalAnswer | null;
};

export function buildRemovalChoiceView(
  question: RemovalQuestion,
  { stays, phrase: choice, typedPhrase, when, alsoNewPhrase }: RemovalChoice,
  texts: SignedDevicesTexts,
): RemovalChoiceView {
  const { device, devices, letIn, phrase, canChangeNow } = question;
  const { question: copy } = texts.copy;
  const isPhraseAsked =
    phrase !== null &&
    (phrase.onlyWithoutDeviceID === null || stays[phrase.onlyWithoutDeviceID] === false);
  const mustChange = choice === "own_later" || choice === "not_own";
  const times: PhraseTime[] =
    isPhraseAsked && mustChange && canChangeNow
      ? ["now", ...(phrase.canChangeLater ? (["later"] as const) : [])]
      : [];
  // Without `change_now` there is only later, which the person has said with the choice.
  const time = canChangeNow ? when : "later";

  let phraseAnswer: RemovalAnswer["phrase"] = null;
  if (!isPhraseAsked) {
    phraseAnswer = canChangeNow && alsoNewPhrase ? "change_now" : null;
  } else if (choice === "own_now" && typedPhrase.trim() !== "") {
    phraseAnswer = { recoveryPhrase: typedPhrase, setItMyself: true };
  } else if (mustChange && time === "now") {
    phraseAnswer = "change_now";
  } else if (mustChange && time === "later" && phrase.canChangeLater) {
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
          times,
          when: times.length > 0 ? when : null,
          consequence:
            phraseAnswer === "change_now"
              ? ""
              : !phrase.canChangeLater
                ? copy.phraseNoPlace
                : phraseAnswer === "change_later"
                  ? copy.phraseLater
                  : "",
        }
      : null,
    alsoNewPhrase: canChangeNow && !isPhraseAsked ? alsoNewPhrase : null,
    answer: isComplete ? { stays, phrase: phraseAnswer } : null,
  };
}

/** The last words before a removal goes out: who leaves, and what becomes of the phrase. */
export function buildRemovalConfirmation(
  { device, devices, letIn }: RemovalQuestion,
  { stays, phrase }: RemovalAnswer,
  { copy: { confirm }, names }: SignedDevicesTexts,
  confirmsNewPhrase: string,
): string {
  const leaving = [device, ...letIn.filter(({ deviceID }) => stays[deviceID] === false)];
  return [
    [confirm.removes, ...listDeviceLines(leaving, devices, names)].join("\n"),
    ...(phrase === "change_later" ? [confirm.phraseStays] : []),
    ...(phrase === "change_now" ? [confirmsNewPhrase] : []),
    confirm.question,
  ].join("\n\n");
}

/**
 * In the order in which it has to be read: an empty diary first, then what is lost.
 * `waitingTexts` are of the change that waits, which can be a removal or set a phrase.
 */
export function buildCopyQuestionTexts(
  { isLost, finishesEarlierRemoval, dropsKept, wrongKeyFrom, devices }: CopyQuestion,
  hasEntries: boolean,
  { copy: { copy }, names }: SignedDevicesTexts,
  waitingTexts: { earlier: string; cancelWaits: string } = {
    earlier: copy.earlierRemoval,
    cancelWaits: copy.cancelWaits,
  },
): { important: string[]; details: string[]; confirmation: string } {
  return {
    important: [
      ...(hasEntries ? [] : [copy.noEntries]),
      copy.takesPlace,
      ...(dropsKept ? [copy.dropsKept] : []),
    ],
    details: [
      ...(finishesEarlierRemoval ? [waitingTexts.earlier] : []),
      isLost ? copy.isLost : copy.unusable,
      ...(wrongKeyFrom === null
        ? []
        : [[copy.wrongKeyFrom, ...listDeviceLines([wrongKeyFrom], devices, names)].join("\n")]),
      ...(isLost ? [] : [copy.kept]),
      finishesEarlierRemoval ? waitingTexts.cancelWaits : copy.cancelKeeps,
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
