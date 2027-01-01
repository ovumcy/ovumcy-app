import type { JoinAccountCopy } from "../i18n/join-account-copy";
import type { RestartCopy } from "../i18n/restart-copy";
import type { InterfaceLanguage } from "../models/profile";
import type { CredentialQuestion } from "../sync/sync-state-phrase-run";
import type { RestartQuestion, StateRestartResult } from "../sync/sync-state-restart-run";
import { listDeviceNames } from "./join-account-view-service";

/**
 * What the screens say where the backup of an account is brought back or started over
 * under protocol v2. The run finds which way is left; here its question becomes the lines
 * a person reads before the answer. What decides the answer stands first: another device
 * that can still help, then what is lost.
 */

type RestartTexts = { restart: RestartCopy; names: JoinAccountCopy };

/** Why the way is offered. A start-over that waits is finished, and never begun anew. */
export type RestartOffer =
  | "lost"
  | "join_first"
  | "earlier_version"
  | "waiting"
  | "first_backup_waiting"
  | "list_full";

/** A change of the list ended with this code, on a device that is in the list. */
export function findListOffer(errorCode: string | null): RestartOffer | null {
  return errorCode === "device_list_full" ? "list_full" : findRestartOffer(errorCode);
}

export function findRestartOffer(errorCode: string | null | undefined): RestartOffer | null {
  switch (errorCode) {
    case "device_list_shortened":
      return "lost";
    // Another device can have started over: its phrase adds this one, and loses nothing.
    case "device_list_refused":
    case "device_removed":
    case "device_not_joined":
      return "join_first";
    case "backup_from_earlier_version":
      return "earlier_version";
    case "start_over_waiting":
      return "waiting";
    default:
      return null;
  }
}

export type RestartOfferView = { title: string; lines: string[]; label: string };

/** `uploadLabel`: the button on the sync screen by which a start-over can be given up. */
export function buildRestartOfferView(
  offer: RestartOffer,
  { offer: copy, question, waiting, news, firstBackup }: RestartCopy,
  uploadLabel: string,
): RestartOfferView {
  switch (offer) {
    case "waiting":
      return {
        title: waiting.title,
        lines: [news.undecided, waiting.howToEnd.replace("%s", () => uploadLabel)],
        label: waiting.finishLabel,
      };
    case "first_backup_waiting":
      return {
        title: waiting.title,
        lines: [firstBackup.undecided, firstBackup.howToEnd],
        label: waiting.finishLabel,
      };
    case "earlier_version":
      return {
        title: copy.earlierVersionLabel,
        lines: [copy.earlierVersion],
        label: copy.earlierVersionLabel,
      };
    case "list_full":
      return {
        title: copy.listFullTitle,
        lines: [copy.listFull],
        label: question.accept.start_over,
      };
    default:
      return {
        title: copy.title,
        lines: offer === "join_first" ? [copy.joinFirst, copy.body] : [copy.body],
        label: copy.label,
      };
  }
}

export type RestartQuestionView = {
  title: string;
  /** The answer given before no longer counts. */
  again: string;
  lines: { text: string; isImportant: boolean }[];
  /** Only a start-over: the word that has to be typed before the device check. */
  word: string | null;
  erases: boolean;
  acceptLabel: string;
  /** Null where the typed word stands in its place. */
  confirmation: string | null;
  deviceAuthPrompt: string;
};

export function buildRestartQuestionView(
  asked: RestartQuestion,
  { restart: { question: copy, credentials, firstBackup }, names }: RestartTexts,
  language: InterfaceLanguage,
): RestartQuestionView {
  const { way, list, backup } = asked;
  const isStartOver = way === "start_over";
  const others = asked.devices.filter(({ isThisDevice }) => !isThisDevice);
  const lines: RestartQuestionView["lines"] = [];
  const say = (text: string) => lines.push({ text, isImportant: false });
  const stress = (text: string) => lines.push({ text, isImportant: true });

  if (asked.otherDeviceMayHelp) {
    stress(copy.otherDeviceFirst);
  }
  if (asked.mayBeOutdated) {
    stress(copy.mayBeOutdated);
  }
  const replacesOtherList = way !== "put_back" && list === "other";
  if (replacesOtherList) {
    stress(copy.startedElsewhere);
  }
  say(asked.isFirstBackup ? firstBackup.effect : copy.effects[way]);
  if (asked.finishesEarlier) {
    say(copy.finishesEarlier);
  }

  if (backup !== null) {
    stress(backup.isEarlierVersion ? copy.earlierVersion : copy.erased);
    const savedOn = formatSavedOn(backup.updatedAt, language);
    if (savedOn !== null) {
      say(copy.savedOn.replace("%s", () => savedOn));
    }
    if (!backup.isEarlierVersion) {
      stress(copy.mayStillOpen);
    }
  } else {
    say(asked.hasEarlierPackage ? copy.earlierKey : copy.noBackup);
  }
  if (!asked.hasRecords) {
    stress(copy.emptyDiary);
  }
  if (asked.lacksKnownBackup) {
    stress(copy.lacksKnown);
  }

  if (way !== "put_back") {
    if (list === "other") {
      say(copy.listWithout);
    } else if (list === "unreadable") {
      say(copy.listUnreadable);
    }
  }
  if (others.length > 0) {
    say([copy.listShown, ...listDeviceNames(others, names)].join("\n"));
  }
  if (isStartOver) {
    if (!asked.isFirstBackup) {
      say(copy.allJoinAgain);
    }
  } else {
    if (way === "whole_list") {
      say(copy.othersJoinAgain);
    }
    say(copy.listAfter.replace("%d", String(asked.devicesAfter)));
  }
  say(copy.diaryStays);
  if (isStartOver && !asked.finishesEarlier && !asked.isFirstBackup) {
    say(copy.nextPhrase);
  }
  // One that was begun earlier can arrive whatever is answered here.
  if (asked.isFirstBackup) {
    say(firstBackup.leavesUnfinished);
  } else {
    say(asked.finishesEarlier ? credentials.leavesUnfinished : copy.cancelKeeps);
  }

  const erases = isStartOver && backup !== null;
  return {
    title: copy.titles[way],
    again: asked.isAgain ? copy.again : "",
    lines,
    word: isStartOver ? copy.word : null,
    erases,
    acceptLabel: erases ? copy.accept.erase : copy.accept[way],
    confirmation: isStartOver ? null : backup === null ? copy.confirmSend : copy.confirmReplace,
    deviceAuthPrompt: isStartOver ? copy.startOverAuthPrompt : copy.restoreAuthPrompt,
  };
}

/** Null where the server's word is no date. */
function formatSavedOn(updatedAt: string, language: InterfaceLanguage): string | null {
  const savedAt = new Date(updatedAt);
  return Number.isNaN(savedAt.getTime())
    ? null
    : new Intl.DateTimeFormat(language, {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(savedAt);
}

/**
 * What stands above the password, in the order in which it has to be read. `isUnasked`: a
 * start-over that was agreed to earlier goes out again, and nothing was asked before it.
 */
export function buildRestartCredentialLines(
  {
    needsNewPhrase,
    leavesUnfinished,
    isFirstBackup = false,
  }: Pick<CredentialQuestion, "needsNewPhrase" | "leavesUnfinished" | "isFirstBackup">,
  { isStartOver, isUnasked }: { isStartOver: boolean; isUnasked: boolean },
  { credentials, firstBackup, question }: RestartCopy,
): { explanation: string; important: string[] } {
  const earlier = isFirstBackup ? firstBackup : credentials;
  return {
    explanation: needsNewPhrase
      ? earlier.finish
      : isStartOver
        ? credentials.startOver
        : credentials.restore,
    important: [
      ...(isUnasked ? [question.otherDeviceFirst] : []),
      ...(leavesUnfinished ? [earlier.leavesUnfinished] : []),
    ],
  };
}

export type RestartOutcome = Extract<StateRestartResult, { ok: true }>;

/**
 * What a finished run has done, apart from the sessions. The last line is the one that
 * leaves the person something to do.
 */
export function buildRestartOutcomeLines(
  { status, hasOtherBackup, needsPhraseChange, newPhrase, isFirstBackup }: RestartOutcome,
  { result, firstBackup }: RestartCopy,
): string[] {
  const isStartOver = status === "start_over";
  const lines = [isStartOver && isFirstBackup ? firstBackup.done : result.done[status]];
  if (!hasOtherBackup) {
    // The other backup is said by the card beside its button.
    lines.push(result.ownBackup);
  }
  if (isStartOver) {
    if (needsPhraseChange) {
      lines.push(isFirstBackup ? firstBackup.needsPhraseChange : result.needsPhraseChange);
    } else if (!isFirstBackup) {
      lines.push(result.newPhrase);
    }
  } else if (newPhrase === null) {
    // One that was shown before the server changed is said to be unused by its own card.
    lines.push(result.keptPhrase);
  }
  return lines;
}

/** Null for a refusal that says the same here as anywhere else. */
export function describeRestartFailure(
  errorCode: string,
  { failure }: RestartCopy,
): string | null {
  switch (errorCode) {
    case "earlier_backup_only_copy":
      return failure.onlyCopy;
    case "network_failed":
      return failure.noAnswer;
    case "generic":
      return failure.failed;
    default:
      return null;
  }
}

/** Nothing had to be replaced, and the sync screen goes on. Null for any other end. */
export function describeNothingToRestart(
  errorCode: string,
  { failure }: RestartCopy,
  uploadLabel: string,
): string | null {
  const text =
    errorCode === "restart_not_needed"
      ? failure.notNeeded
      : errorCode === "nothing_to_replace"
        ? failure.nothingThere
        : null;
  return text && text.replace("%s", () => uploadLabel);
}
