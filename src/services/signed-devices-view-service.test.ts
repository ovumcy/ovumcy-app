import { getJoinAccountCopy } from "../i18n/join-account-copy";
import { getPhraseChangeCopy } from "../i18n/phrase-change-copy";
import { getSignedDevicesCopy } from "../i18n/signed-devices-copy";
import { SUPPORTED_INTERFACE_LANGUAGES } from "../models/profile";
import type {
  DeviceEntry,
  RemovalAnswer,
  RemovalQuestion,
} from "../sync/sync-state-removal-question";
import type { CopyQuestion } from "../sync/sync-state-remove-run";
import {
  buildCopyQuestionTexts,
  buildRemovalChoiceView,
  buildRemovalConfirmation,
  buildSignedDeviceView,
  describeRemovalFailure,
  NO_REMOVAL_CHOICE,
  type RemovalChoice,
} from "./signed-devices-view-service";

const texts = { copy: getSignedDevicesCopy("en"), names: getJoinAccountCopy("en") };
const { copy } = texts;

const listed = (
  deviceID: string,
  name: string | null,
  letIn: DeviceEntry["letIn"] = { by: null, how: "with_first_phrase" },
): DeviceEntry => ({ deviceID, name, letIn, isThisDevice: deviceID === "own" });
const nameOf = ({ deviceID, name }: DeviceEntry) => ({ deviceID, name });

const OWN = listed("own", "Phone");
const LOST = listed("lost", "$& %d");
const LET_IN = listed("let-in", null, { by: nameOf(LOST), how: "with_set_phrase" });
const FURTHER = listed("further", "Laptop", { by: nameOf(LET_IN), how: "added" });
const devices = [OWN, LOST, LET_IN, FURTHER];

describe("a device of the list", () => {
  it("has the number of its place, its name as it is, and who let it in", () => {
    expect(buildSignedDeviceView(LOST, devices, texts)).toEqual({
      deviceID: "lost",
      title: "Device 2",
      name: "Name: \u2068$& %d\u2069",
      origin: copy.list.firstPhrase,
      isThisDevice: false,
      sentWrongKey: false,
      removeLabel: "Remove device 2",
    });
    expect(buildSignedDeviceView(OWN, devices, texts, nameOf(LOST))).toMatchObject({
      isThisDevice: true,
      sentWrongKey: false,
    });
    expect(buildSignedDeviceView(LOST, devices, texts, nameOf(LOST)).sentWrongKey).toBe(true);
  });

  it.each([
    ["added", nameOf(LOST), "Added by device 2."],
    ["added", nameOf(OWN), copy.list.addedByThis],
    ["added", null, copy.list.addedByGone],
    ["with_set_phrase", nameOf(LOST), "Joined with a recovery phrase that was set on device 2."],
    ["with_set_phrase", nameOf(OWN), copy.list.phraseByThis],
    ["with_set_phrase", null, copy.list.phraseByGone],
    ["with_first_phrase", null, copy.list.firstPhrase],
  ] as const)("that came %s by %j says so", (how, by, origin) => {
    const device = listed("one", null, { by, how });
    expect(buildSignedDeviceView(device, [...devices, device], texts).origin).toBe(origin);
  });
});

const question = (change: Partial<RemovalQuestion> = {}): RemovalQuestion => ({
  device: LOST,
  devices,
  letIn: [LET_IN, FURTHER],
  phrase: { setBy: nameOf(LOST), onlyWithoutDeviceID: null, canChangeLater: true },
  canChangeNow: false,
  problem: null,
  ...change,
});
const choose = (change: Partial<RemovalChoice>, asked = question()) =>
  buildRemovalChoiceView(asked, { ...NO_REMOVAL_CHOICE, ...change }, texts);
const BOTH_STAY = { "let-in": true, further: true };

describe("the answer to a removal", () => {
  it("begins with nothing chosen, and there is none yet", () => {
    const view = choose({});
    expect(view.letIn.map(({ deviceID, stays }) => [deviceID, stays])).toEqual([
      ["let-in", null],
      ["further", null],
    ]);
    expect(view.phrase).toEqual({
      setBy: "The recovery phrase in use was set on device 2.",
      choice: null,
      needsPhrase: false,
      times: [],
      when: null,
      consequence: "",
    });
    expect(view.alsoNewPhrase).toBeNull();
    expect(view.answer).toBeNull();
  });

  it("asks when the phrase is changed, once it cannot stay", () => {
    const asked = question({ canChangeNow: true });
    const { phraseLater } = copy.question;
    expect(choose({ phrase: "own_now" }, asked).phrase?.times).toEqual([]);
    for (const phrase of ["own_later", "not_own"] as const) {
      const open = choose({ phrase, stays: BOTH_STAY }, asked);
      expect(open).toMatchObject({
        phrase: { times: ["now", "later"], when: null, consequence: "" },
        alsoNewPhrase: null,
        answer: null,
      });
      expect(choose({ phrase, stays: BOTH_STAY, when: "now" }, asked)).toMatchObject({
        phrase: { when: "now", consequence: "" },
        answer: { phrase: "change_now" },
      });
      expect(choose({ phrase, stays: BOTH_STAY, when: "later" }, asked)).toMatchObject({
        phrase: { when: "later", consequence: phraseLater },
        answer: { phrase: "change_later" },
      });
    }
  });

  it("leaves only the change now where there is no place for it later", () => {
    const full = question({
      canChangeNow: true,
      phrase: { setBy: null, onlyWithoutDeviceID: null, canChangeLater: false },
    });
    const open = choose({ phrase: "not_own", stays: BOTH_STAY }, full);
    expect(open).toMatchObject({
      phrase: { times: ["now"], consequence: copy.question.phraseNoPlace },
      answer: null,
    });
    // Chosen while it was still possible.
    const late = choose({ phrase: "not_own", stays: BOTH_STAY, when: "later" }, full);
    expect(late.answer).toBeNull();
    const now = choose({ phrase: "not_own", stays: BOTH_STAY, when: "now" }, full);
    expect(now).toMatchObject({ phrase: { consequence: "" }, answer: { phrase: "change_now" } });
  });

  it("offers a new phrase with any removal, and none is taken for granted", () => {
    const asked = question({ canChangeNow: true, phrase: null });
    expect(choose({ stays: BOTH_STAY }, asked)).toMatchObject({
      alsoNewPhrase: false,
      answer: { phrase: null },
    });
    expect(choose({ stays: BOTH_STAY, alsoNewPhrase: true }, asked)).toMatchObject({
      alsoNewPhrase: true,
      answer: { phrase: "change_now" },
    });
    // The question about the phrase takes its place.
    const both = question({ canChangeNow: true });
    expect(choose({ stays: BOTH_STAY, alsoNewPhrase: true }, both)).toMatchObject({
      alsoNewPhrase: null,
      answer: null,
    });
  });

  it("needs a word about every device and about the phrase", () => {
    expect(choose({ phrase: "not_own" }).answer).toBeNull();
    expect(choose({ phrase: "not_own", stays: { "let-in": true } }).answer).toBeNull();
    expect(choose({ stays: BOTH_STAY }).answer).toBeNull();
    const stays = { "let-in": true, further: false };
    expect(choose({ phrase: "not_own", stays }).answer).toEqual({ stays, phrase: "change_later" });
    expect(choose({}, question({ letIn: [], phrase: null })).answer).toEqual({
      stays: {},
      phrase: null,
    });
  });

  it("says that the phrase is the person's own only with the phrase itself", () => {
    const own = (typedPhrase: string) =>
      choose({ phrase: "own_now", stays: BOTH_STAY, typedPhrase });
    expect(own("  ").answer).toBeNull();
    expect(own("words").phrase).toMatchObject({ needsPhrase: true, consequence: "" });
    expect(own("words").answer?.phrase).toEqual({ recoveryPhrase: "words", setItMyself: true });
    // Typed before the person thought better of it.
    const later = choose({ phrase: "own_later", stays: BOTH_STAY, typedPhrase: "words" });
    expect(later.answer?.phrase).toBe("change_later");
    expect(later.phrase).toMatchObject({
      needsPhrase: false,
      consequence: copy.question.phraseLater,
    });
  });

  it("does not leave the phrase for later where it could not be changed any more", () => {
    const full = question({
      phrase: { setBy: null, onlyWithoutDeviceID: null, canChangeLater: false },
    });
    const { phraseNoPlace, phraseSetByGone } = copy.question;
    expect(choose({}, full).phrase).toMatchObject({
      setBy: phraseSetByGone,
      consequence: phraseNoPlace,
    });
    for (const phrase of ["own_later", "not_own"] as const) {
      expect(choose({ phrase, stays: BOTH_STAY }, full).answer).toBeNull();
    }
    expect(
      choose({ phrase: "own_now", stays: BOTH_STAY, typedPhrase: "words" }, full).answer,
    ).not.toBeNull();
  });

  it("asks about the phrase of a device that may stay only when it goes", () => {
    const asked = question({
      phrase: { setBy: nameOf(LET_IN), onlyWithoutDeviceID: "let-in", canChangeLater: true },
    });
    expect(choose({}, asked).phrase).toBeNull();
    expect(choose({ stays: BOTH_STAY }, asked)).toMatchObject({
      phrase: null,
      answer: { stays: BOTH_STAY, phrase: null },
    });
    const goes = { "let-in": false, further: true };
    expect(choose({ stays: goes }, asked)).toMatchObject({
      phrase: { setBy: "The recovery phrase in use was set on device 3." },
      answer: null,
    });
    // An answer about the phrase from before does not go out with a device that stays.
    expect(choose({ stays: BOTH_STAY, phrase: "not_own" }, asked).answer?.phrase).toBeNull();
  });
});

it.each(SUPPORTED_INTERFACE_LANGUAGES)("the last confirm names who leaves, in %s", (language) => {
  const own = { copy: getSignedDevicesCopy(language), names: getJoinAccountCopy(language) };
  const { confirm } = own.copy;
  const stays = { "let-in": false, further: true };
  const { confirmsNew } = getPhraseChangeCopy(language).removal;
  const confirmationOf = (phrase: RemovalAnswer["phrase"]) =>
    buildRemovalConfirmation(question(), { stays, phrase }, own, confirmsNew);
  const message = confirmationOf("change_later");
  const [who, ...rest] = message.split("\n\n");
  expect(who!.split("\n")).toEqual([
    confirm.removes,
    expect.stringMatching(/2.*\$& %d/),
    expect.stringMatching(/3/),
  ]);
  expect(rest).toEqual([confirm.phraseStays, confirm.question]);
  expect(message).not.toContain("Laptop");
  expect(confirmationOf(null)).toBe([who, confirm.question].join("\n\n"));
  expect(confirmationOf("change_now")).toBe([who, confirmsNew, confirm.question].join("\n\n"));
});

describe("the question about the backup", () => {
  const asked: CopyQuestion = {
    isLost: false,
    finishesEarlierRemoval: false,
    dropsKept: false,
    wrongKeyFrom: null,
    devices,
  };
  const { copy: own } = copy;

  it("says what is lost, where the old one stays, and what a no means", () => {
    expect(buildCopyQuestionTexts(asked, true, texts)).toEqual({
      important: [own.takesPlace],
      details: [own.unusable, own.kept, own.cancelKeeps],
      confirmation: own.confirm,
    });
  });

  it("warns first where the diary here has nothing in it", () => {
    const { important, confirmation } = buildCopyQuestionTexts(asked, false, texts);
    expect(important).toEqual([own.noEntries, own.takesPlace]);
    expect(confirmation).toBe(own.confirmNoEntries);
  });

  it("says that the one kept before goes, whose removal it is and who sent the wrong key", () => {
    const { important, details } = buildCopyQuestionTexts(
      { ...asked, finishesEarlierRemoval: true, dropsKept: true, wrongKeyFrom: nameOf(LOST) },
      true,
      texts,
    );
    expect(important).toEqual([own.takesPlace, own.dropsKept]);
    expect(details).toEqual([
      own.earlierRemoval,
      own.unusable,
      `${own.wrongKeyFrom}\nDevice 2. Name: \u2068$& %d\u2069`,
      own.kept,
      own.cancelWaits,
    ]);
  });

  it("speaks of a change of the phrase where that is what waits", () => {
    const { earlierChange: earlier, cancelWaits } = getPhraseChangeCopy("en").copyQuestion;
    const waiting = { earlier, cancelWaits };
    const detailsOf = (finishesEarlierRemoval: boolean) =>
      buildCopyQuestionTexts({ ...asked, finishesEarlierRemoval }, true, texts, waiting).details;
    expect(detailsOf(true)).toEqual([earlier, own.unusable, own.kept, cancelWaits]);
    expect(detailsOf(false)).toEqual([own.unusable, own.kept, own.cancelKeeps]);
  });

  it("keeps nothing where the server has none any more", () => {
    const { details } = buildCopyQuestionTexts({ ...asked, isLost: true }, true, texts);
    expect(details).toEqual([own.isLost, own.cancelKeeps]);
  });
});

it("has words of its own for a removal that failed, and leaves the rest to the sync screen", () => {
  const { failure } = copy;
  expect(
    [
      "network_failed",
      "sync_state_changed",
      "removes_this_device",
      "device_list_full",
      "generic",
    ].map((code) => describeRemovalFailure(code, copy)),
  ).toEqual([
    failure.notConfirmed,
    failure.changedMeanwhile,
    failure.thisDevice,
    failure.listFull,
    failure.failed,
  ]);
  expect(describeRemovalFailure("device_removed", copy)).toBeNull();
});
