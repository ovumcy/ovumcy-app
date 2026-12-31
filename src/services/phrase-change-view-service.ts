import type { JoinAccountCopy } from "../i18n/join-account-copy";
import type { PhraseChangeCopy } from "../i18n/phrase-change-copy";
import type { SignedDevicesCopy } from "../i18n/signed-devices-copy";
import type { ListedDevice } from "../security/protocol-v2-device-names";
import type { ToldPhrase } from "../sync/sync-contract";
import type { PhraseNews } from "../sync/sync-state-phrase-news";
import type { CredentialQuestion, PhraseReport } from "../sync/sync-state-phrase-run";
import type { PhraseChangeQuestion, StaysAnswer } from "../sync/sync-state-removal-question";
import {
  describeListedDevice,
  listDeviceLines,
  listDeviceNames,
} from "./join-account-view-service";
import { buildSignedDeviceView, type SignedDeviceView } from "./signed-devices-view-service";

/**
 * What the screens say about the recovery phrase under protocol v2. The run decides which
 * phrase is in force; here its outcome becomes sentences, and each says which phrase
 * opens the backup, or that it is not decided and both are kept.
 */

export type PhraseTexts = {
  phrase: PhraseChangeCopy;
  copy: SignedDevicesCopy;
  names: JoinAccountCopy;
};

export const NO_PHRASE_REPORT: PhraseReport = { newPhrase: null, phraseNews: null };

export type PhraseStatement = {
  isUndecided: boolean;
  lines: string[];
  /** For the sync screen, which leads to the list for the rest. */
  summary: string[];
  /** Stored once the person has read it. Null where there is nothing to store. */
  told: ToldPhrase | null;
};

/** Null when there is nothing to say. */
export function describePhraseReport(
  { newPhrase, phraseNews: news }: PhraseReport,
  devices: readonly ListedDevice[],
  { phrase: { result }, names }: PhraseTexts,
): PhraseStatement | null {
  if (news?.status === "undecided" || (newPhrase === "unknown" && news === null)) {
    const undecided = [result.undecided];
    return { isUndecided: true, lines: undecided, summary: undecided, told: null };
  }
  if (newPhrase === null && news === null) {
    return null;
  }
  const isShownUnused = newPhrase === "not_in_force";
  const main: string[] = isShownUnused ? [result.shownNotInUse] : [];
  const details: string[] = [];
  if (newPhrase === "in_force") {
    main.push(result.inUse);
  } else if (news === null) {
    main.push(result.earlierStays);
  } else if (news.status === "not_changed") {
    main.push(isShownUnused ? result.earlierStays : result.notChanged);
  } else if (news.status === "new_in_force") {
    main.push(
      isShownUnused
        ? result.earlierShownInUse
        : news.isLastShown
          ? result.lastShownInUse
          : result.shownBeforeInUse,
    );
    details.push(result.changeAgain);
  } else {
    main.push(result.changedElsewhere);
    if (news.voidsOwnChange && !isShownUnused) {
      main.push(result.voidsOwn);
    }
    details.push(
      [
        result.changedOn,
        ...news.changedBy.map((device) => nameChanger(device, devices, result.deviceGone, names)),
      ].join("\n"),
      result.notYou,
    );
  }
  if (news?.canStillArrive) {
    main.push(result.keepUnused);
  }
  return {
    isUndecided: false,
    lines: [...main, ...details],
    summary: main,
    told: news?.told ?? null,
  };
}

/** With its number only where the numbered list is on the screen and still has it. */
function nameChanger(
  device: ListedDevice | null,
  devices: readonly ListedDevice[],
  gone: string,
  names: JoinAccountCopy,
): string {
  if (device === null) {
    return gone;
  }
  if (!devices.some(({ deviceID }) => deviceID === device.deviceID)) {
    return listDeviceNames([device], names)[0]!;
  }
  const { title, name } = describeListedDevice(device, devices, names);
  return `${title}. ${name}`;
}

/**
 * What is known after a read. The phrase that a run has shown is spoken of only beside
 * the news of that run: a change that arrives later can be the one that sets it.
 */
export function withReadNews(report: PhraseReport, news: PhraseNews | null): PhraseReport {
  if (isSameNews(report.phraseNews, news)) {
    // Nothing of this device waits or has arrived, so the phrase was never sent.
    return report.newPhrase === "unknown" && news === null
      ? { newPhrase: "not_in_force", phraseNews: null }
      : report;
  }
  return { newPhrase: null, phraseNews: news };
}

function isSameNews(one: PhraseNews | null, other: PhraseNews | null): boolean {
  if (one === null || other === null || one.status !== other.status) {
    return one === other;
  }
  if (one.status === "undecided" || other.status === "undecided") {
    return true;
  }
  return (
    one.told.known === other.told.known &&
    one.told.attempt === other.told.attempt &&
    one.canStillArrive === other.canStillArrive
  );
}

export type BeforeChangeView = {
  problem: string;
  needsRemoval: boolean;
  letIn: (SignedDeviceView & { stays: boolean | null })[];
  /** Null while something is open. */
  answer: { stays: StaysAnswer } | null;
  /** Null where nothing was asked, and there was only something to read. */
  confirmation: string | null;
};

/** What is asked before the phrase alone is changed. No answer is chosen beforehand. */
export function buildBeforeChangeView(
  { devices, letIn, needsRemoval, problem }: PhraseChangeQuestion,
  stays: StaysAnswer,
  { phrase: { before }, copy, names }: PhraseTexts,
): BeforeChangeView {
  const leaving = letIn.filter(({ deviceID }) => stays[deviceID] === false);
  const isComplete = letIn.every(({ deviceID }) => stays[deviceID] !== undefined);
  return {
    problem:
      problem === null
        ? ""
        : problem === "nobody_leaves"
          ? before.nobodyLeaves
          : copy.question.problems[problem],
    needsRemoval,
    letIn: letIn.map((entry) => ({
      ...buildSignedDeviceView(entry, devices, { copy, names }),
      stays: stays[entry.deviceID] ?? null,
    })),
    answer: isComplete && (!needsRemoval || leaving.length > 0) ? { stays } : null,
    confirmation:
      letIn.length === 0
        ? null
        : [
            ...(leaving.length === 0
              ? []
              : [
                  [copy.confirm.removes, ...listDeviceLines(leaving, devices, names)].join("\n"),
                ]),
            before.prompt,
          ].join("\n\n"),
  };
}

/** What stands above the password, in the order in which it has to be read. */
export function buildCredentialLines(
  { needsNewPhrase, removes, leavesUnfinished }: CredentialQuestion,
  { phrase: { credentials }, names }: PhraseTexts,
): string[] {
  return [
    needsNewPhrase ? credentials.finishExplanation : credentials.explanation,
    ...(removes.length === 0
      ? []
      : [[credentials.removes, ...listDeviceNames(removes, names)].join("\n")]),
    ...(leavesUnfinished ? [credentials.leavesUnfinished] : []),
  ];
}

/** Before an upload that gives up a change of the phrase. */
export function buildGiveUpPrompt(
  removes: readonly ListedDevice[],
  { phrase: { giveUp }, names }: Pick<PhraseTexts, "phrase" | "names">,
): string {
  return [
    giveUp.prompt,
    ...(removes.length === 0
      ? []
      : [[giveUp.devicesStay, ...listDeviceNames(removes, names)].join("\n")]),
    giveUp.question,
  ].join("\n\n");
}

/** Null for a refusal that says the same after a change of the phrase as anywhere else. */
export function describePhraseChangeFailure(
  errorCode: string,
  { failure }: PhraseChangeCopy,
): string | null {
  switch (errorCode) {
    case "network_failed":
      return failure.noAnswer;
    case "device_list_full":
      return failure.listFull;
    case "generic":
      return failure.failed;
    default:
      return null;
  }
}
