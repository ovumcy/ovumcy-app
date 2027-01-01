import { getJoinAccountCopy } from "../i18n/join-account-copy";
import { getRestartCopy } from "../i18n/restart-copy";
import type { RestartQuestion } from "../sync/sync-state-restart-run";
import {
  buildRestartCredentialLines,
  buildRestartOfferView,
  buildRestartOutcomeLines,
  buildRestartQuestionView,
  describeNothingToRestart,
  describeRestartFailure,
  findListOffer,
  findRestartOffer,
  type RestartOutcome,
} from "./restart-view-service";

const restart = getRestartCopy("en");
const { question: copy, credentials, result } = restart;
const texts = { restart, names: getJoinAccountCopy("en") };

const PHONE = { deviceID: "own", name: "Pixel 7", isThisDevice: true };
const TABLET = { deviceID: "tablet", name: "$& %d", isThisDevice: false };
const BACKUP = { updatedAt: "2026-12-24T09:30:00.000Z", isEarlierVersion: false };

const START_OVER: RestartQuestion = {
  way: "start_over",
  isAgain: false,
  list: "other",
  devices: [TABLET],
  devicesAfter: 1,
  backup: BACKUP,
  hasEarlierPackage: false,
  hasRecords: true,
  lacksKnownBackup: false,
  otherDeviceMayHelp: false,
  mayBeOutdated: false,
  finishesEarlier: false,
  isFirstBackup: false,
};
const PUT_BACK: RestartQuestion = {
  ...START_OVER,
  way: "put_back",
  list: "own",
  devices: [PHONE],
  devicesAfter: 2,
};

const build = (asked: RestartQuestion) => buildRestartQuestionView(asked, texts, "en");
const said = (asked: RestartQuestion) => build(asked).lines.map(({ text }) => text);
const stressed = (asked: RestartQuestion) =>
  build(asked)
    .lines.filter(({ isImportant }) => isImportant)
    .map(({ text }) => text);

describe("where the way back is offered", () => {
  it.each([
    ["device_list_shortened", "lost"],
    ["device_list_refused", "join_first"],
    ["device_removed", "join_first"],
    ["device_not_joined", "join_first"],
    ["backup_from_earlier_version", "earlier_version"],
    ["start_over_waiting", "waiting"],
    // The list takes no further change, and a later version of the app may read the rest.
    ["device_list_full", null],
    ["join_list_full", null],
    ["join_list_full_diary_taken", null],
    ["sync_data_from_newer_app", null],
    ["network_failed", null],
    // Also what a server gets that only says that the list is full.
    ["generic", null],
    [undefined, null],
  ] as const)("answers %s with %s", (code, offer) => {
    expect(findRestartOffer(code)).toBe(offer);
    // Only a device in the list can say that no change goes into it any more.
    expect(findListOffer(code ?? null)).toBe(code === "device_list_full" ? "list_full" : offer);
  });

  it("says of a full list what still works before what a start-over costs", () => {
    const { title, lines, label } = buildRestartOfferView("list_full", restart, "Sync now");
    expect([title, label]).toEqual([restart.offer.listFullTitle, copy.accept.start_over]);
    expect(lines).toEqual([restart.offer.listFull]);
    expect(lines[0]).toMatch(
      /can go on uploading and restoring.*no hurry.*Every other device then has to join/,
    );
  });

  it("puts the phrase of the account first where that can add this device", () => {
    const joinFirst = buildRestartOfferView("join_first", restart, "Sync now");
    expect(joinFirst.lines).toEqual([restart.offer.joinFirst, restart.offer.body]);
    const lost = buildRestartOfferView("lost", restart, "Sync now");
    expect(lost).toEqual({ ...joinFirst, lines: [restart.offer.body] });
  });

  it("promises nothing back from an earlier version", () => {
    const { lines, label } = buildRestartOfferView("earlier_version", restart, "Sync now");
    expect(label).toBe(restart.offer.earlierVersionLabel);
    expect(lines).toEqual([restart.offer.earlierVersion]);
  });

  it("names the button by which a start-over is given up, as it is written", () => {
    const { lines, label } = buildRestartOfferView("waiting", restart, "$& now");
    expect(label).toBe(restart.waiting.finishLabel);
    expect(lines[0]).toBe(restart.news.undecided);
    expect(lines[1]).toContain("“$& now”");
  });

  it("speaks of the one phrase there is where a first backup waits", () => {
    const { firstBackup, waiting } = restart;
    expect(buildRestartOfferView("first_backup_waiting", restart, "Sync now")).toEqual({
      title: waiting.title,
      lines: [firstBackup.undecided, firstBackup.howToEnd],
      label: waiting.finishLabel,
    });
  });
});

describe("the question of a start-over", () => {
  it("says that the backup goes for good, how new it is, and who may still open it", () => {
    expect(stressed(START_OVER)).toEqual([copy.startedElsewhere, copy.erased, copy.mayStillOpen]);
    const lines = said(START_OVER);
    expect(lines.find((line) => line.startsWith("The server says"))).toMatch(
      /December 2[345], 2026/,
    );
    expect(lines).toEqual(expect.arrayContaining([copy.listWithout, copy.allJoinAgain]));
    expect(lines.find((line) => line.startsWith(copy.listShown))).toContain("$& %d");
    expect(lines.slice(-3)).toEqual([copy.diaryStays, copy.nextPhrase, copy.cancelKeeps]);
  });

  it("takes only the typed word, and no confirm beside it", () => {
    expect(build(START_OVER)).toMatchObject({
      title: copy.titles.start_over,
      word: copy.word,
      confirmation: null,
      erases: true,
      acceptLabel: copy.accept.erase,
      deviceAuthPrompt: copy.startOverAuthPrompt,
    });
    expect(build({ ...START_OVER, backup: null })).toMatchObject({
      word: copy.word,
      erases: false,
      acceptLabel: copy.accept.start_over,
    });
  });

  it("speaks first of another device that may bring everything back", () => {
    expect(said({ ...START_OVER, otherDeviceMayHelp: true })[0]).toBe(copy.otherDeviceFirst);
    expect(said(START_OVER)).not.toContain(copy.otherDeviceFirst);
  });

  it("sends to the earlier version for a backup that only that one opens", () => {
    const earlier = { ...START_OVER, backup: { ...BACKUP, isEarlierVersion: true } };
    expect(stressed({ ...earlier, list: "none", devices: [] })).toEqual([copy.earlierVersion]);
    expect(said(earlier)).not.toContain(copy.mayStillOpen);
  });

  it.each([
    [{ hasRecords: false }, copy.emptyDiary],
    [{ lacksKnownBackup: true }, copy.lacksKnown],
  ])("stresses what the diary here lacks: %j", (change, line) => {
    expect(stressed({ ...START_OVER, ...change })).toContain(line);
    expect(said(START_OVER)).not.toContain(line);
  });

  it.each<[Partial<RestartQuestion>, string, string]>([
    [{ backup: null }, copy.noBackup, copy.erased],
    [{ backup: null, hasEarlierPackage: true }, copy.earlierKey, copy.erased],
    [{ list: "unreadable", devices: [] }, copy.listUnreadable, copy.listWithout],
  ])("says what is there: %j", (change, line, other) => {
    const lines = said({ ...START_OVER, ...change });
    expect(lines).toContain(line);
    expect(lines).not.toContain(other);
  });

  it("finishes an earlier one without a new phrase, and says that a cancel does not stop it", () => {
    const lines = said({ ...START_OVER, finishesEarlier: true });
    expect(lines).toContain(copy.finishesEarlier);
    expect(lines.at(-1)).toBe(credentials.leavesUnfinished);
    expect(lines).not.toContain(copy.nextPhrase);
    expect(lines).not.toContain(copy.cancelKeeps);
  });

  it("speaks of no new phrase and no earlier start-over where a first backup goes out", () => {
    const { firstBackup } = restart;
    const lines = said({ ...START_OVER, isFirstBackup: true });
    expect(lines).toContain(firstBackup.effect);
    expect(lines.at(-1)).toBe(firstBackup.leavesUnfinished);
    for (const text of [
      copy.effects.start_over,
      copy.allJoinAgain,
      copy.nextPhrase,
      copy.finishesEarlier,
      copy.cancelKeeps,
    ]) {
      expect(lines).not.toContain(text);
    }
  });

  it("leaves out a date that the server did not give", () => {
    const lines = said({ ...START_OVER, backup: { ...BACKUP, updatedAt: "yesterday" } });
    expect(lines).toContain(copy.erased);
    expect(lines.join()).not.toMatch(/The server says|Invalid/);
  });
});

describe("the question about this device's list", () => {
  it("completes what is there, with a confirm that names the loss", () => {
    const view = build(PUT_BACK);
    expect(view).toMatchObject({
      title: copy.titles.put_back,
      word: null,
      erases: false,
      acceptLabel: copy.accept.put_back,
      confirmation: copy.confirmReplace,
      deviceAuthPrompt: copy.restoreAuthPrompt,
      again: "",
    });
    const lines = said(PUT_BACK);
    expect(lines).toEqual(
      expect.arrayContaining([copy.effects.put_back, copy.erased, copy.mayStillOpen]),
    );
    expect(lines).toContain(copy.listAfter.replace("%d", "2"));
    expect(lines.join()).not.toContain(copy.listShown);
    expect(build({ ...PUT_BACK, backup: null }).confirmation).toBe(copy.confirmSend);
  });

  it("says first that the list of this device can be an older one", () => {
    const empty = { ...PUT_BACK, list: "none", devices: [], backup: null } as const;
    expect(said({ ...empty, mayBeOutdated: true })[0]).toBe(copy.mayBeOutdated);
    expect(stressed({ ...empty, mayBeOutdated: true })).toContain(copy.mayBeOutdated);
    expect(said(empty)).not.toContain(copy.mayBeOutdated);
  });

  it("takes the place of another list only after a word about a start-over elsewhere", () => {
    const whole = { ...START_OVER, way: "whole_list", devicesAfter: 3 } as const;
    expect(stressed(whole)[0]).toBe(copy.startedElsewhere);
    expect(said(whole)).toContain(copy.othersJoinAgain);
    expect(said(whole)).toContain(copy.listAfter.replace("%d", "3"));
    expect(said({ ...whole, list: "own" })).not.toContain(copy.startedElsewhere);
  });

  it("says when an earlier answer no longer counts", () => {
    expect(build({ ...PUT_BACK, isAgain: true }).again).toBe(copy.again);
  });
});

describe("what stands above the password", () => {
  const asked = { needsNewPhrase: false, leavesUnfinished: false };

  it("fits what is sent", () => {
    const step = { isStartOver: false, isUnasked: false };
    expect(buildRestartCredentialLines(asked, step, restart)).toEqual({
      explanation: credentials.restore,
      important: [],
    });
    expect(
      buildRestartCredentialLines(asked, { ...step, isStartOver: true }, restart).explanation,
    ).toBe(credentials.startOver);
  });

  it("speaks of the other devices where a start-over goes out again unasked", () => {
    expect(
      buildRestartCredentialLines(
        { needsNewPhrase: true, leavesUnfinished: true },
        { isStartOver: true, isUnasked: true },
        restart,
      ),
    ).toEqual({
      explanation: credentials.finish,
      important: [copy.otherDeviceFirst, credentials.leavesUnfinished],
    });
  });

  it("asks for the phrase of the first backup where that one goes out", () => {
    const { firstBackup } = restart;
    expect(
      buildRestartCredentialLines(
        { needsNewPhrase: true, leavesUnfinished: true, isFirstBackup: true },
        { isStartOver: true, isUnasked: false },
        restart,
      ),
    ).toEqual({
      explanation: firstBackup.finish,
      important: [firstBackup.leavesUnfinished],
    });
  });
});

describe("how it ended", () => {
  const done = (change: Partial<RestartOutcome>) =>
    buildRestartOutcomeLines(
      {
        status: "put_back",
        hasOtherBackup: false,
        needsPhraseChange: false,
        newPhrase: null,
        ...change,
      } as RestartOutcome,
      restart,
    );

  it.each<[Partial<RestartOutcome>, string[]]>([
    [{}, [result.done.put_back, result.ownBackup, result.keptPhrase]],
    [{ newPhrase: "not_in_force" }, [result.done.put_back, result.ownBackup]],
    [{ hasOtherBackup: true }, [result.done.put_back, result.keptPhrase]],
    [{ status: "whole_list" }, [result.done.whole_list, result.ownBackup, result.keptPhrase]],
    [{ status: "start_over" }, [result.done.start_over, result.ownBackup, result.newPhrase]],
    [
      { status: "start_over", needsPhraseChange: true },
      [result.done.start_over, result.ownBackup, result.needsPhraseChange],
    ],
    [
      { status: "start_over", isFirstBackup: true },
      [restart.firstBackup.done, result.ownBackup],
    ],
    [
      { status: "start_over", isFirstBackup: true, needsPhraseChange: true },
      [restart.firstBackup.done, result.ownBackup, restart.firstBackup.needsPhraseChange],
    ],
  ])("says what was done and which phrase counts: %j", (change, lines) => {
    expect(done(change)).toEqual(lines);
  });

  it("has a sentence for every end without a change", () => {
    const { failure } = restart;
    expect(describeNothingToRestart("restart_not_needed", restart, "$& now")).toContain(
      "“$& now”",
    );
    expect(describeNothingToRestart("nothing_to_replace", restart, "$& now")).toContain(
      "“$& now”",
    );
    expect(describeNothingToRestart("network_failed", restart, "Sync now")).toBeNull();
    const codes = ["earlier_backup_only_copy", "network_failed", "generic", "rate_limited"];
    expect(codes.map((code) => describeRestartFailure(code, restart))).toEqual([
      failure.onlyCopy,
      failure.noAnswer,
      failure.failed,
      null,
    ]);
  });
});
