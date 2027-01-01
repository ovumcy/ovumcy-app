import { getJoinAccountCopy } from "../i18n/join-account-copy";
import { getPhraseChangeCopy } from "../i18n/phrase-change-copy";
import { getRestartCopy } from "../i18n/restart-copy";
import { getSignedDevicesCopy } from "../i18n/signed-devices-copy";
import type { PhraseNews } from "../sync/sync-state-phrase-news";
import type { PhraseReport } from "../sync/sync-state-phrase-run";
import type {
  DeviceEntry,
  PhraseChangeQuestion,
} from "../sync/sync-state-removal-question";
import {
  buildBeforeChangeView,
  buildCredentialLines,
  buildGiveUpPrompt,
  describePhraseChangeFailure,
  describePhraseReport,
  NO_PHRASE_REPORT,
  type NotedPhraseReport,
  withReadNews,
} from "./phrase-change-view-service";

const phrase = getPhraseChangeCopy("en");
const restart = getRestartCopy("en");
const texts = {
  phrase,
  copy: getSignedDevicesCopy("en"),
  names: getJoinAccountCopy("en"),
  restart,
};
const { result } = phrase;

const listed = (deviceID: string, name: string | null): DeviceEntry => ({
  deviceID,
  name,
  letIn: { by: null, how: "added" },
  isThisDevice: deviceID === "own",
});
const OWN = listed("own", "Phone");
const TABLET = listed("tablet", "$& %d");
const LAPTOP = listed("laptop", null);
const devices = [OWN, TABLET, LAPTOP];

const told = { known: "ab", attempt: "cd" };
const UNDECIDED: PhraseNews = { status: "undecided" };
type Settled<S> = Extract<PhraseNews, { status: S }>;
const notChanged = (canStillArrive = false): Settled<"not_changed"> => ({
  status: "not_changed",
  canStillArrive,
  told,
});
const newInForce = (isLastShown: boolean, canStillArrive = false): Settled<"new_in_force"> => ({
  status: "new_in_force",
  isLastShown,
  canStillArrive,
  told,
});
const elsewhere = (
  change: Partial<Settled<"changed_elsewhere">> = {},
): Settled<"changed_elsewhere"> => ({
  status: "changed_elsewhere",
  changedBy: [TABLET],
  voidsOwnChange: false,
  canStillArrive: false,
  told,
  ...change,
});

const describe_ = (report: Partial<NotedPhraseReport>) =>
  describePhraseReport({ ...NO_PHRASE_REPORT, ...report }, devices, texts);
const linesOf = (report: Partial<NotedPhraseReport>) => describe_(report)?.lines;

describe("what is said about the phrase", () => {
  it("is nothing where nothing happened", () => {
    expect(describe_({})).toBeNull();
  });

  // Every row names the phrase that opens the backup, or that both are kept.
  it.each<[string, Partial<PhraseReport>, string[]]>([
    ["a new one in use", { newPhrase: "in_force", phraseNews: newInForce(true) }, [result.inUse]],
    ["a new one in use, without news", { newPhrase: "in_force" }, [result.inUse]],
    [
      "one shown that was never sent",
      { newPhrase: "not_in_force" },
      [result.shownNotInUse, result.earlierStays],
    ],
    [
      "one shown whose change was refused",
      { newPhrase: "not_in_force", phraseNews: notChanged() },
      [result.shownNotInUse, result.earlierStays],
    ],
    [
      "one shown whose refused change can still arrive",
      { newPhrase: "not_in_force", phraseNews: notChanged(true) },
      [result.shownNotInUse, result.earlierStays, result.keepUnused],
    ],
    [
      "one shown while an earlier change had arrived",
      { newPhrase: "not_in_force", phraseNews: newInForce(false) },
      [result.shownNotInUse, result.earlierShownInUse, result.changeAgain],
    ],
    [
      "one shown while another device had changed it",
      { newPhrase: "not_in_force", phraseNews: elsewhere({ voidsOwnChange: true }) },
      [
        result.shownNotInUse,
        result.changedElsewhere,
        `${result.changedOn}\nDevice 2. Name: \u2068$& %d\u2069`,
        result.notYou,
      ],
    ],
    ["a change whose end nobody saw", { phraseNews: notChanged() }, [result.notChanged]],
    [
      "a change whose end nobody saw, and that can still arrive",
      { phraseNews: notChanged(true) },
      [result.notChanged, result.keepUnused],
    ],
    [
      "one that arrived after all",
      { phraseNews: newInForce(true) },
      [result.lastShownInUse, result.changeAgain],
    ],
    [
      "one before the last that arrived",
      { phraseNews: newInForce(false) },
      [result.shownBeforeInUse, result.changeAgain],
    ],
  ])("covers %s", (_name, report, lines) => {
    expect(linesOf(report)).toEqual(lines);
    expect(describe_(report)?.isUndecided).toBe(false);
  });

  it.each<[string, Partial<PhraseReport>]>([
    ["waits for an answer", { newPhrase: "unknown", phraseNews: UNDECIDED }],
    ["waited before this run", { phraseNews: UNDECIDED }],
    ["ended without a word", { newPhrase: "unknown" }],
    ["was shown beside another that waits", { newPhrase: "not_in_force", phraseNews: UNDECIDED }],
  ])("keeps both phrases where a change %s", (_name, report) => {
    expect(describe_(report)).toEqual({
      isUndecided: true,
      isStartOver: false,
      isFirstBackup: false,
      lines: [result.undecided],
      summary: [result.undecided],
      told: null,
    });
  });

  // A start-over brings another backup, so the words for a change of the phrase do not fit.
  it.each<[string, Partial<NotedPhraseReport>, string[], boolean]>([
    [
      "waits",
      { phraseNews: { status: "undecided", isStartOver: true } },
      [restart.news.undecided],
      true,
    ],
    [
      "waits as the first backup",
      { phraseNews: { status: "undecided", isStartOver: true, isFirstBackup: true } },
      [restart.firstBackup.undecided],
      true,
    ],
    [
      "ended without a word",
      { newPhrase: "unknown", isStartOver: true },
      [restart.news.undecided],
      true,
    ],
    [
      "was stopped before anything was sent",
      { newPhrase: "not_in_force", isStartOver: true },
      [result.shownNotInUse, restart.news.nothingChanged],
      false,
    ],
    [
      "is done",
      { newPhrase: "in_force", phraseNews: { ...newInForce(true), isStartOver: true } },
      [restart.result.newPhrase],
      false,
    ],
    [
      "arrived after all",
      { phraseNews: { ...newInForce(true), isStartOver: true } },
      [restart.news.arrived, result.changeAgain],
      false,
    ],
    [
      "arrived while a later phrase was shown",
      {
        newPhrase: "not_in_force",
        phraseNews: { ...newInForce(false), isStartOver: true },
      },
      [restart.news.arrivedBefore, result.changeAgain],
      false,
    ],
  ])("has its own words for a start-over that %s", (_name, report, lines, isUndecided) => {
    expect(describe_(report)).toMatchObject({ lines, isUndecided, isStartOver: true });
  });

  it("takes the word of the news before the kind of the last run", () => {
    expect(describe_({ phraseNews: UNDECIDED, isStartOver: true })).toMatchObject({
      isStartOver: false,
      lines: [result.undecided],
    });
  });

  it("names the devices that changed it in their order, with a number only for listed ones", () => {
    const gone = { deviceID: "gone", name: "Old phone" };
    const news = elsewhere({ changedBy: [LAPTOP, null, gone], voidsOwnChange: true });
    const lines = linesOf({ phraseNews: news })!;
    expect(lines).toEqual([
      result.changedElsewhere,
      result.voidsOwn,
      expect.stringMatching(/^It was changed on.*:\nDevice 3\. .*\nA device that is no.*\n.*Old/),
      result.notYou,
    ]);
    expect(lines[2]).not.toContain("Device 4");
  });

  it("never lets a phrase go that can still come into use", () => {
    for (const news of [notChanged(true), newInForce(true, true), elsewhere({ canStillArrive: true })]) {
      for (const newPhrase of [null, "not_in_force"] as const) {
        const statement = describe_({ newPhrase, phraseNews: news })!;
        expect(statement.lines).toContain(result.keepUnused);
        // The sync screen says it too.
        expect(statement.summary).toContain(result.keepUnused);
      }
    }
  });

  it("leaves the details to the list, and stores what was read", () => {
    expect(describe_({ phraseNews: elsewhere() })).toMatchObject({
      summary: [result.changedElsewhere],
      told,
    });
    expect(describe_({ newPhrase: "not_in_force" })).toMatchObject({ told: null });
  });
});

describe("what a later read changes", () => {
  const report: PhraseReport = { newPhrase: "not_in_force", phraseNews: notChanged(true) };

  it("is nothing where the news is the same", () => {
    expect(withReadNews(report, notChanged(true))).toBe(report);
    const undecided: PhraseReport = { newPhrase: "unknown", phraseNews: UNDECIDED };
    expect(withReadNews(undecided, { ...UNDECIDED })).toBe(undecided);
    expect(withReadNews(NO_PHRASE_REPORT, null)).toBe(NO_PHRASE_REPORT);
  });

  it("tells a start-over that waits from a change that waits", () => {
    const ofStartOver: PhraseNews = { status: "undecided", isStartOver: true };
    const waiting: PhraseReport = { newPhrase: "unknown", phraseNews: UNDECIDED };
    expect(withReadNews(waiting, ofStartOver)).toEqual({
      newPhrase: null,
      phraseNews: ofStartOver,
    });
    const thrown: NotedPhraseReport = { ...NO_PHRASE_REPORT, newPhrase: "unknown", isStartOver: true };
    expect(withReadNews(thrown, null)).toEqual({ ...thrown, newPhrase: "not_in_force" });
  });

  it("is everything once the news is another one", () => {
    const other = { ...notChanged(true), told: { known: "ef", attempt: "cd" } };
    for (const news of [newInForce(true), notChanged(false), other, null]) {
      expect(withReadNews(report, news)).toEqual({ newPhrase: null, phraseNews: news });
    }
  });

  it("is that a phrase was never sent where nothing of it waits or arrived", () => {
    const thrown: PhraseReport = { newPhrase: "unknown", phraseNews: null };
    expect(withReadNews(thrown, null)).toEqual({ newPhrase: "not_in_force", phraseNews: null });
    expect(withReadNews(thrown, UNDECIDED)).toEqual({ newPhrase: null, phraseNews: UNDECIDED });
  });
});

describe("the question before the phrase alone is changed", () => {
  const question = (change: Partial<PhraseChangeQuestion> = {}): PhraseChangeQuestion => ({
    devices,
    letIn: [TABLET, LAPTOP],
    needsRemoval: false,
    problem: null,
    ...change,
  });
  const build = (stays: Record<string, boolean>, asked = question()) =>
    buildBeforeChangeView(asked, stays, texts);

  it("chooses nothing itself, and needs a word about each device", () => {
    expect(build({}).letIn.map(({ stays }) => stays)).toEqual([null, null]);
    expect(build({}).answer).toBeNull();
    expect(build({ tablet: true }).answer).toBeNull();
    const stays = { tablet: true, laptop: true };
    expect(build(stays).answer).toEqual({ stays });
    expect(build(stays).confirmation).toBe(phrase.before.prompt);
  });

  it("names who leaves, and nobody else", () => {
    const { confirmation } = build({ tablet: false, laptop: true });
    expect(confirmation).toMatch(/Device 2.*\$& %d/);
    expect(confirmation).not.toContain("Device 3");
    expect(confirmation).toContain(phrase.before.prompt);
  });

  it("needs somebody to leave where the list has no other place", () => {
    const full = question({ needsRemoval: true });
    expect(build({ tablet: true, laptop: true }, full).answer).toBeNull();
    expect(build({ tablet: false, laptop: true }, full).answer).not.toBeNull();
  });

  it("asks for no confirm where there was only something to read", () => {
    expect(build({}, question({ letIn: [] }))).toMatchObject({
      answer: { stays: {} },
      confirmation: null,
    });
  });

  it("says why it is asked again", () => {
    expect(build({}).problem).toBe("");
    expect(build({}, question({ problem: "nobody_leaves" })).problem).toBe(
      phrase.before.nobodyLeaves,
    );
    expect(build({}, question({ problem: "list_changed" })).problem).toBe(
      texts.copy.question.problems.list_changed,
    );
  });
});

describe("what stands above the password", () => {
  const { credentials } = phrase;
  const none = { removes: [], leavesUnfinished: false, problem: null };

  it("tells a new change from one that is finished", () => {
    expect(buildCredentialLines({ ...none, needsNewPhrase: false }, texts)).toEqual({
      explanation: credentials.explanation,
      important: [],
    });
    expect(buildCredentialLines({ ...none, needsNewPhrase: true }, texts)).toEqual({
      explanation: credentials.finishExplanation,
      important: [],
    });
  });

  it("names who leaves with it, and says what a cancel leaves", () => {
    const { explanation, important } = buildCredentialLines(
      { needsNewPhrase: true, removes: [TABLET], leavesUnfinished: true, problem: null },
      texts,
    );
    expect(explanation).toBe(credentials.finishExplanation);
    expect(important).toEqual([expect.stringContaining("$& %d"), credentials.leavesUnfinished]);
    expect(important[0]).toContain(credentials.removes);
  });
});

it("asks before an upload gives a change up, and names the devices that stay then", () => {
  const { giveUp } = phrase;
  const change = { removes: [], isStartOver: false };
  expect(buildGiveUpPrompt(change, texts)).toBe([giveUp.prompt, giveUp.question].join("\n\n"));
  const [first, stays, last] = buildGiveUpPrompt({ ...change, removes: [TABLET] }, texts).split(
    "\n\n",
  );
  expect([first, last]).toEqual([giveUp.prompt, giveUp.question]);
  expect(stays).toMatch(/stay in the list:\n.*\$& %d/);
  expect(buildGiveUpPrompt({ ...change, isStartOver: true }, texts)).toBe(
    [restart.giveUp.prompt, restart.giveUp.question].join("\n\n"),
  );
});

it("has words of its own for a change that failed, and leaves the rest to the sync screen", () => {
  const { failure } = phrase;
  const codes = ["network_failed", "device_list_full", "generic", "rate_limited"];
  expect(codes.map((code) => describePhraseChangeFailure(code, phrase))).toEqual([
    failure.noAnswer,
    failure.listFull,
    failure.failed,
    null,
  ]);
});
