import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";

import { getJoinAccountCopy } from "../../i18n/join-account-copy";
import { getPhraseChangeCopy } from "../../i18n/phrase-change-copy";
import { getRestartCopy } from "../../i18n/restart-copy";
import { getSyncStateRunCopy } from "../../i18n/sync-state-run-copy";
import { type InterfaceLanguage, SUPPORTED_INTERFACE_LANGUAGES } from "../../models/profile";
import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";
import { createRecoveryPhrase } from "../../security/sync-crypto";
import { buildSettingsViewData } from "../../services/settings-view-service";
import * as sessionService from "../../sync/sync-account-session-service";
import * as clientService from "../../sync/sync-client-service";
import type { PhraseNews } from "../../sync/sync-state-phrase-news";
import type { CredentialQuestion } from "../../sync/sync-state-phrase-run";
import type { StateDevicesResult } from "../../sync/sync-state-remove-run";
import type { RestartQuestion, StateRestartResult } from "../../sync/sync-state-restart-run";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { answerFromServer, createDevice, type Mode, NOW } from "../../test/signed-in-backup-screen";
import { openConfirmation } from "../confirm/open-confirmation";
import { BackupSyncScreen } from "./BackupSyncScreen";
import { PHRASE_KEY_CHALLENGE } from "./device-auth-gate";

const mockUseEffect = React.useEffect;
const mockRouter = { dismissTo: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockSwitch = { on: true };
const mockGuard: { back: (() => void) | null } = { back: null };
const mockLeave = new Set<() => void>();

jest.mock("../../sync/protocol-v2-switch", () => ({
  get PROTOCOL_V2_ENABLED() {
    return mockSwitch.on;
  },
}));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockUseEffect(() => {
      const leave = effect();
      if (!leave) {
        return undefined;
      }
      mockLeave.add(leave);
      return () => {
        mockLeave.delete(leave);
        leave();
      };
    }, [effect]);
  },
  useLocalSearchParams: () => ({}),
  useRouter: () => mockRouter,
}));
jest.mock("expo-router/react-navigation", () => ({
  useNavigation: () => ({ dispatch: jest.fn() }),
  usePreventRemove: (isHeld: boolean, back: (options: object) => void) => {
    mockGuard.back = isHeld ? () => back({ data: { action: { type: "GO_BACK" } } }) : null;
  },
}));
jest.mock("../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
  openLeaveConfirmation: jest.fn(),
}));
jest.mock("../../security/sensitive-action-auth", () => ({
  requestSensitiveActionChallenge: jest.fn(),
}));
jest.mock("./backup-sync/useBackupSyncPendingReset", () => ({
  useBackupSyncPendingReset: jest.fn(() => null),
}));

jest.setTimeout(60_000);

const copy = getRestartCopy("en");
const { question, credentials, result: said, news, failure, waiting, offer } = copy;
const names = getJoinAccountCopy("en");
const { errors: runErrors } = getSyncStateRunCopy("en");
const { account, common } = buildSettingsViewData(NOW, "en");
const mockConfirm = jest.mocked(openConfirmation);
const mockChallenge = jest.mocked(requestSensitiveActionChallenge);
// The runs behind the screen have tests of their own. Here they only ask and answer.
const mockRestart = jest.spyOn(clientService, "restartSignedState");
const mockRead = jest.spyOn(clientService, "readSignedDevices");
const mockChange = jest.spyOn(clientService, "changeSignedRecoveryPhrase");
const mockNews = jest.spyOn(clientService, "readUntoldPhraseNews");
const mockTold = jest.spyOn(clientService, "keepPhraseNewsTold");
const mockUpload = jest.spyOn(clientService, "runSyncUpload");
const mockTwoFactor = jest.spyOn(sessionService, "describeSyncAccountTwoFactor");
const mockEndSession = jest.spyOn(clientService, "removeSyncDevice");
const originalFetch = global.fetch;

type List = Extract<StateDevicesResult, { ok: true }>;
const LIST: List = {
  ok: true,
  devices: [
    {
      deviceID: "id-own",
      name: "Pixel 7",
      letIn: { by: null, how: "with_first_phrase" },
      isThisDevice: true,
    },
  ],
  hasOpenPhrase: false,
  wrongKeyFrom: null,
  waitingRemoval: [],
  phraseNews: null,
  hasReturnedPackage: false,
  canSendPackage: true,
  isFull: false,
  isCurrentList: true,
};

const told = { known: "ab".repeat(32), attempt: "cd".repeat(32) };
const UNDECIDED: PhraseNews = { status: "undecided", isStartOver: true };
const ARRIVED: PhraseNews = {
  status: "new_in_force",
  isLastShown: true,
  canStillArrive: false,
  isStartOver: true,
  told,
};

const TABLET = { deviceID: "id-tablet", name: "Old tablet", isThisDevice: false };
const START_OVER: RestartQuestion = {
  way: "start_over",
  isAgain: false,
  list: "other",
  devices: [TABLET],
  devicesAfter: 1,
  backup: { updatedAt: "2026-12-24T09:30:00.000Z", isEarlierVersion: false },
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
  devices: [],
  devicesAfter: 2,
};
const CREDENTIALS: CredentialQuestion = {
  needsNewPhrase: false,
  removes: [],
  leavesUnfinished: false,
  way: "start_over",
  problem: null,
};
const FINISHES: CredentialQuestion = {
  ...CREDENTIALS,
  needsNewPhrase: true,
  leavesUnfinished: true,
};

type Done = Extract<StateRestartResult, { ok: true }>;
const STARTED_OVER = {
  ok: true,
  status: "start_over",
  preferences: { lastSyncedAt: NOW.toISOString() },
  hasOtherBackup: false,
  needsPhraseChange: false,
  sessions: "ended",
  openSessions: [],
  newPhrase: "in_force",
  phraseNews: ARRIVED,
} as unknown as Done;
const PUT_BACK_DONE = {
  ...STARTED_OVER,
  status: "put_back",
  newPhrase: null,
  phraseNews: null,
} as Done;

const press = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));
const byID = (testID: string) => screen.getByTestId(testID);
const absent = (testID: string) => expect(screen.queryByTestId(testID)).toBeNull();
const type = async (testID: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(testID), text);
const escaped = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const goBack = () => act(async () => mockGuard.back!());
const PASSWORD = "made-up password";

async function openScreen(
  device = createDevice(),
  language: InterfaceLanguage | null = null,
) {
  const view = await render(
    <AppPreferencesTestProvider languageOverride={language}>
      <BackupSyncScreen now={NOW} storage={device.storage} syncSecretStore={device.secretStore} />
    </AppPreferencesTestProvider>,
  );
  await screen.findByTestId("settings-sync-section");
  return view;
}

/** An upload was refused for this reason, and the offer stands below the message. */
async function beRefused(errorCode = "device_list_shortened", mode: Mode = "self_hosted") {
  mockUpload.mockResolvedValue({ ok: false, errorCode } as never);
  const view = await openScreen(createDevice({ mode }));
  absent("restart-offer");
  await press("settings-sync-upload-button");
  await screen.findByTestId("restart-offer");
  return view;
}

/** Asks these questions in the order of the run, and ends as told. A no ends it at once. */
function restartAsks(
  end: StateRestartResult = STARTED_OVER,
  {
    asked = [START_OVER] as RestartQuestion[],
    showsPhrase = true,
    credentials: passwords = [CREDENTIALS] as CredentialQuestion[],
  } = {},
) {
  const phrases: string[] = [];
  const answers: unknown[] = [];
  mockRestart.mockImplementation(async ({ askBeforeRestart, phraseQuestions }) => {
    const declined = {
      ok: false,
      errorCode: "restart_declined",
      newPhrase: null,
      phraseNews: null,
    } as const;
    for (const one of asked) {
      const answer = await askBeforeRestart!(one);
      answers.push(answer);
      if (answer !== true) {
        return declined;
      }
    }
    if (showsPhrase) {
      const recoveryPhrase = createRecoveryPhrase();
      phrases.push(recoveryPhrase);
      const isWrittenDown = await phraseQuestions.showNewPhrase(recoveryPhrase);
      answers.push(isWrittenDown);
      if (!isWrittenDown) {
        return { ...declined, newPhrase: "not_in_force" };
      }
    }
    for (const one of passwords) {
      const given = await phraseQuestions.askForCredentials(one);
      answers.push(given);
      if (given === null) {
        return one.leavesUnfinished
          ? { ...declined, newPhrase: "unknown", phraseNews: UNDECIDED }
          : { ...declined, newPhrase: showsPhrase ? "not_in_force" : null };
      }
    }
    mockRead.mockResolvedValue({ ...LIST, phraseNews: end.phraseNews ?? null });
    return end;
  });
  return { phrases, answers };
}

async function agree(word = question.word) {
  await type("restart-word", word);
  await press("restart-accept");
}
async function writeDown() {
  await press("new-phrase-written-down");
  await press("new-phrase-continue");
}
async function allow() {
  await type("phrase-credentials-password", PASSWORD);
  await press("phrase-credentials-confirm");
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLeave.clear();
  mockSwitch.on = true;
  mockConfirm.mockResolvedValue(true);
  mockChallenge.mockResolvedValue({ ok: true });
  mockRead.mockResolvedValue(LIST);
  mockNews.mockResolvedValue(null);
  mockTold.mockResolvedValue(true);
  mockTwoFactor.mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
  global.fetch = jest.fn(async (url: RequestInfo | URL) => answerFromServer(String(url)));
});
afterAll(() => {
  global.fetch = originalFetch;
});

describe("the offer", () => {
  const modes: Mode[] = ["self_hosted", "managed"];
  const codes = [
    ["device_list_shortened", offer.body, false],
    ["device_list_refused", offer.joinFirst, true],
    ["device_removed", offer.joinFirst, true],
    ["device_not_joined", offer.joinFirst, true],
    ["backup_from_earlier_version", offer.earlierVersion, false],
  ] as const;

  it.each(modes.flatMap((mode) => codes.map((row) => [mode, ...row] as const)))(
    "stands below the reason: %s, %s",
    async (mode, code, text, hasPhraseField) => {
      restartAsks();
      await beRefused(code, mode);
      expect(byID("restart-offer")).toHaveTextContent(escaped(text));
      expect(byID("settings-sync-actions-error-banner")).toHaveTextContent(
        escaped(runErrors[code]),
      );
      // Joining with the phrase of the account comes first, where it can help.
      expect(screen.queryByTestId("sync-current-phrase-input") !== null).toBe(hasPhraseField);
      expect(mockRestart).not.toHaveBeenCalled();
      await press("restart-offer-start");
      expect(await screen.findByTestId("restart-effects")).toBeOnTheScreen();
    },
  );

  it("stands in the list too, where that cannot be read", async () => {
    mockRead.mockResolvedValue({ ok: false, errorCode: "device_list_shortened" });
    const { answers } = restartAsks();
    await openScreen();
    await press("backup-sync-signed-devices-button");
    await press("restart-offer-start");
    await screen.findByTestId("restart-effects");
    await press("restart-cancel");
    await waitFor(() => expect(answers).toEqual([false]));
    expect(await screen.findByTestId("restart-offer")).toBeOnTheScreen();
  });

  it("is not there for a refusal that it does not help with", async () => {
    mockUpload.mockResolvedValue({ ok: false, errorCode: "network_failed" } as never);
    await openScreen();
    await press("settings-sync-upload-button");
    await screen.findByTestId("settings-sync-actions-error-banner");
    absent("restart-offer");
  });
});

describe("a start-over", () => {
  it("goes out only after the word, the device check, the phrase and the password", async () => {
    const { phrases, answers } = restartAsks();
    await beRefused();
    await press("restart-offer-start");
    expect(await screen.findByText(question.titles.start_over)).toBeOnTheScreen();
    expect(byID("restart-effects")).toHaveTextContent(escaped(question.erased));
    expect(byID("restart-effects")).toHaveTextContent(escaped(question.mayStillOpen));

    // Neither a tap nor another word starts anything.
    await press("restart-accept");
    const wrong = question.wordWrong.replace("%s", question.word);
    expect(await screen.findByTestId("restart-notice")).toHaveTextContent(escaped(wrong));
    await agree("replac");
    expect(await screen.findByTestId("restart-notice")).toHaveTextContent(escaped(wrong));
    expect(mockChallenge).not.toHaveBeenCalled();
    expect(answers).toEqual([]);

    await agree();
    expect(await screen.findByTestId("new-phrase")).toHaveTextContent(phrases[0]!);
    expect(mockChallenge.mock.calls).toEqual([
      [question.startOverAuthPrompt, PHRASE_KEY_CHALLENGE],
    ]);
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(answers).toEqual([true]);
    await writeDown();
    expect(await screen.findByText(credentials.startOver)).toBeOnTheScreen();
    absent("phrase-credentials-effects");
    await allow();

    const card = await screen.findByTestId("restart-result");
    for (const line of [said.done.start_over, said.ownBackup, said.newPhrase, said.sessionsEnded]) {
      expect(card).toHaveTextContent(escaped(line));
    }
    expect(answers).toEqual([true, true, { currentPassword: PASSWORD }]);
    expect(screen.queryByText(phrases[0]!)).toBeNull();
    expect(mockRestart.mock.calls[0]![0]).toMatchObject({
      now: NOW,
      preferences: expect.objectContaining({ accountId: "account-a" }),
    });
    await press("restart-result-done");
    absent("restart-result");
    await press("signed-devices-back");
    // The reason for the offer is gone with it.
    await screen.findByTestId("settings-sync-section");
    absent("restart-offer");
    absent("settings-sync-actions-error-banner");
  });

  it.each(SUPPORTED_INTERFACE_LANGUAGES)(
    "takes the word that the screen names, spoken and typed, in %s",
    async (language) => {
      const { word, wordLabel } = getRestartCopy(language).question;
      const { answers } = restartAsks();
      mockUpload.mockResolvedValue({ ok: false, errorCode: "device_list_shortened" } as never);
      await openScreen(createDevice(), language);
      await press("settings-sync-upload-button");
      await press("restart-offer-start");
      const label = wordLabel.replace("%s", word);
      expect(label).toContain(word);
      expect(await screen.findByLabelText(label)).toBe(byID("restart-word"));
      await agree(` ${word.toLowerCase()} `);
      await screen.findByTestId("new-phrase");
      expect(answers).toEqual([true]);
    },
  );

  it.each<[string, () => Promise<unknown>, string | null]>([
    ["cancelled", async () => ({ ok: false, reason: "cancelled" }), null],
    ["failed", async () => ({ ok: false, reason: "failed" }), account.errors.deviceAuthFailed],
    [
      "unavailable",
      async () => ({ ok: false, reason: "unavailable" }),
      account.errors.deviceAuthUnavailable,
    ],
    ["thrown", () => Promise.reject(new Error("no activity")), ""],
  ])("does not go on after a device check that was %s", async (_name, check, message) => {
    const { answers } = restartAsks();
    await beRefused();
    await press("restart-offer-start");
    mockChallenge.mockImplementationOnce(check as never);
    await agree();
    await waitFor(() => expect(byID("restart-accept")).toBeEnabled());
    expect(mockChallenge).toHaveBeenCalledTimes(1);
    if (message === null) {
      absent("restart-notice");
    } else {
      expect(byID("restart-notice")).toHaveTextContent(escaped(message));
    }
    expect(answers).toEqual([]);
    // The word that is typed already still counts for the same question.
    await press("restart-accept");
    await screen.findByTestId("new-phrase");
  });

  it("is asked again when the server has changed, and takes no earlier answer over", async () => {
    const { answers } = restartAsks(STARTED_OVER, {
      asked: [START_OVER, { ...START_OVER, isAgain: true, hasRecords: false }],
    });
    await beRefused();
    await press("restart-offer-start");
    await screen.findByTestId("restart-effects");
    absent("restart-again");
    await agree();
    expect(await screen.findByTestId("restart-again")).toHaveTextContent(escaped(question.again));
    expect(byID("restart-effects")).toHaveTextContent(escaped(question.emptyDiary));
    expect(byID("restart-word")).toHaveProp("value", "");
    await press("restart-accept");
    await screen.findByTestId("restart-notice");
    expect(answers).toEqual([true]);
    await agree();
    await screen.findByTestId("new-phrase");
    expect(mockChallenge).toHaveBeenCalledTimes(2);
  });
});

describe("a list and a backup of this device", () => {
  it.each([
    [PUT_BACK, question.titles.put_back, question.accept.put_back],
    [
      { ...PUT_BACK, list: "none", backup: null, mayBeOutdated: true } as const,
      question.titles.put_back,
      question.accept.put_back,
    ],
    [
      { ...PUT_BACK, way: "whole_list", list: "other", devices: [TABLET] } as const,
      question.titles.whole_list,
      question.accept.whole_list,
    ],
  ])("go out after a confirm and the device check: %#", async (asked, title, accept) => {
    const { answers } = restartAsks({ ...PUT_BACK_DONE, status: asked.way } as Done, {
      asked: [asked],
      showsPhrase: false,
      credentials: [{ ...CREDENTIALS, way: asked.way }],
    });
    await beRefused();
    await press("restart-offer-start");
    expect(await screen.findByText(title)).toBeOnTheScreen();
    absent("restart-word");

    mockConfirm.mockResolvedValueOnce(false);
    await press("restart-accept");
    await waitFor(() => expect(byID("restart-accept")).toBeEnabled());
    expect(mockChallenge).not.toHaveBeenCalled();
    expect(answers).toEqual([]);

    await press("restart-accept");
    expect(await screen.findByText(credentials.restore)).toBeOnTheScreen();
    expect(mockConfirm).toHaveBeenLastCalledWith(
      asked.backup === null ? question.confirmSend : question.confirmReplace,
      accept,
      common.cancelAction,
    );
    expect(mockChallenge.mock.calls).toEqual([[question.restoreAuthPrompt, PHRASE_KEY_CHALLENGE]]);
    await allow();
    const card = await screen.findByTestId("restart-result");
    expect(card).toHaveTextContent(escaped(said.done[asked.way]));
    expect(card).toHaveTextContent(escaped(said.keptPhrase));
    expect(mockTold).not.toHaveBeenCalled();
  });

  it("say so at the password when they are enough after all, and name the new phrase as unused", async () => {
    restartAsks({ ...PUT_BACK_DONE, newPhrase: "not_in_force" } as Done, {
      credentials: [{ ...CREDENTIALS, way: "put_back" }],
    });
    await beRefused();
    await press("restart-offer-start");
    await agree();
    await writeDown();
    expect(await screen.findByText(credentials.restore)).toBeOnTheScreen();
    expect(screen.queryByText(credentials.startOver)).toBeNull();
    await allow();
    const card = await screen.findByTestId("restart-result");
    expect(card).toHaveTextContent(escaped(said.done.put_back));
    expect(card).not.toHaveTextContent(escaped(said.keptPhrase));
    const { shownNotInUse } = getPhraseChangeCopy("en").result;
    expect(await screen.findByText(shownNotInUse)).toBeOnTheScreen();
    expect(screen.queryByText(news.nothingChanged)).toBeNull();
  });

  it("offer the backup that another device made in the meantime", async () => {
    restartAsks({ ...PUT_BACK_DONE, hasOtherBackup: true } as Done, {
      asked: [],
      showsPhrase: false,
      credentials: [],
    });
    await beRefused();
    await press("restart-offer-start");
    expect(await screen.findByTestId("restart-result-other-backup")).toHaveTextContent(
      escaped(names.joined.otherBackup),
    );
    expect(byID("restart-result")).not.toHaveTextContent(escaped(said.ownBackup));
    expect(byID("restart-result-restore")).toBeEnabled();
  });
});

describe("Back and Cancel change nothing", () => {
  const leaves: [string, string | null][] = [
    ["the button above", "back"],
    ["the button below", "cancel"],
    ["the back of the system", null],
  ];
  const leave = (prefix: string, way: string | null) =>
    way === null ? goBack() : press(`${prefix}-${way}`);

  it.each(leaves)("at the question, with %s", async (_name, way) => {
    const { answers } = restartAsks();
    await beRefused();
    await press("restart-offer-start");
    await type("restart-word", question.word);
    await leave("restart", way);
    expect(await screen.findByTestId("restart-offer")).toBeOnTheScreen();
    expect(answers).toEqual([false]);
    expect(mockChallenge).not.toHaveBeenCalled();
    absent("restart-offer-message");
    absent("backup-sync-phrase-notice");
  });

  it.each(leaves)("while the phrase is on the screen, with %s", async (_name, way) => {
    const { answers } = restartAsks();
    await beRefused();
    await press("restart-offer-start");
    await agree();
    await screen.findByTestId("new-phrase");
    mockConfirm.mockResolvedValueOnce(false);
    await leave("new-phrase", way);
    expect(byID("new-phrase")).toBeOnTheScreen();
    await leave("new-phrase", way);
    expect(await screen.findByTestId("backup-sync-phrase-notice")).toHaveTextContent(
      escaped(news.nothingChanged),
    );
    expect(mockConfirm.mock.calls[0]![0]).toBe(copy.leavePhrasePrompt);
    expect(answers).toEqual([true, false]);
  });

  it.each(leaves)("at the password, with %s", async (_name, way) => {
    const { answers } = restartAsks();
    await beRefused();
    await press("restart-offer-start");
    await agree();
    await writeDown();
    await screen.findByTestId("phrase-credentials-password");
    await leave("phrase-credentials", way);
    expect(await screen.findByTestId("backup-sync-phrase-notice")).toHaveTextContent(
      escaped(news.nothingChanged),
    );
    expect(answers).toEqual([true, true, null]);
  });

  it("nor does another tab over the question", async () => {
    const { answers } = restartAsks();
    await beRefused();
    await press("restart-offer-start");
    await screen.findByTestId("restart-effects");
    await act(async () => mockLeave.forEach((left) => left()));
    await waitFor(() => expect(answers).toEqual([false]));
  });
});

describe("a start-over that waits", () => {
  beforeEach(() => mockNews.mockResolvedValue(UNDECIDED));

  it("is offered at the next opening, says that both phrases count, and is finished", async () => {
    const { answers } = restartAsks(STARTED_OVER, {
      asked: [{ ...START_OVER, finishesEarlier: true }],
      showsPhrase: false,
      credentials: [FINISHES, { ...FINISHES, problem: "phrase_wrong" }],
    });
    await openScreen();
    expect(await screen.findByTestId("restart-offer")).toHaveTextContent(escaped(news.undecided));
    expect(byID("restart-offer")).toHaveTextContent(
      escaped(waiting.howToEnd.replace("%s", account.syncNowLabel)),
    );
    await press("restart-offer-start");
    await agree();
    expect(await screen.findByText(credentials.finish)).toBeOnTheScreen();
    expect(byID("phrase-credentials-effects")).toHaveTextContent(
      escaped(credentials.leavesUnfinished),
    );
    // The question before it has said the rest.
    expect(byID("phrase-credentials-effects")).not.toHaveTextContent(
      escaped(question.otherDeviceFirst),
    );
    await type("phrase-credentials-phrase-input", "some words");
    await allow();
    expect(await screen.findByTestId("phrase-credentials-problem")).toHaveTextContent(
      escaped(credentials.phraseWrong),
    );
    await allow();
    expect(await screen.findByTestId("restart-result")).toBeOnTheScreen();
    expect(answers.slice(1)).toEqual([
      { currentPassword: PASSWORD, recoveryPhrase: "some words" },
      { currentPassword: PASSWORD, recoveryPhrase: "some words" },
    ]);
  });

  it("names one phrase to keep where it is the first backup that waits", async () => {
    const { firstBackup } = copy;
    mockNews.mockResolvedValue({ ...UNDECIDED, isFirstBackup: true } as PhraseNews);
    await openScreen();
    const offer = await screen.findByTestId("restart-offer");
    expect(offer).toHaveTextContent(escaped(firstBackup.undecided));
    expect(offer).toHaveTextContent(escaped(firstBackup.howToEnd));
    expect(screen.queryByText(escaped(news.undecided))).toBeNull();
  });

  it("asks for the phrase of a first backup that goes out after all", async () => {
    const { firstBackup } = copy;
    const asked = { ...FINISHES, isFirstBackup: true };
    restartAsks({ ...STARTED_OVER, isFirstBackup: true } as Done, {
      asked: [{ ...START_OVER, isFirstBackup: true }],
      showsPhrase: false,
      credentials: [asked, { ...asked, problem: "phrase_wrong" }],
    });
    await openScreen();
    await press("restart-offer-start");
    await agree();
    expect(await screen.findByText(firstBackup.finish)).toBeOnTheScreen();
    await type("phrase-credentials-phrase-input", "some words");
    await allow();
    expect(await screen.findByTestId("phrase-credentials-problem")).toHaveTextContent(
      escaped(firstBackup.phraseWrong),
    );
    await allow();
    expect(await screen.findByTestId("restart-result")).toHaveTextContent(
      escaped(firstBackup.done),
    );
  });

  it("speaks of the other devices and checks the device where no question comes first", async () => {
    const { answers } = restartAsks(STARTED_OVER, {
      asked: [],
      showsPhrase: false,
      credentials: [FINISHES],
    });
    await openScreen();
    await press("restart-offer-start");
    const effects = await screen.findByTestId("phrase-credentials-effects");
    expect(effects).toHaveTextContent(escaped(question.otherDeviceFirst));
    mockChallenge.mockResolvedValueOnce({ ok: false, reason: "failed" });
    await allow();
    expect(await screen.findByTestId("phrase-credentials-notice")).toHaveTextContent(
      escaped(account.errors.deviceAuthFailed),
    );
    expect(answers).toEqual([]);
    await allow();
    await screen.findByTestId("restart-result");
    expect(answers).toEqual([{ currentPassword: PASSWORD, recoveryPhrase: "" }]);
    expect(mockChallenge).toHaveBeenLastCalledWith(
      question.startOverAuthPrompt,
      PHRASE_KEY_CHALLENGE,
    );
  });

  it("stays undecided after a cancel at the password", async () => {
    restartAsks(STARTED_OVER, { asked: [], showsPhrase: false, credentials: [FINISHES] });
    await openScreen();
    await press("restart-offer-start");
    await press("phrase-credentials-cancel");
    expect(await screen.findByTestId("restart-offer")).toHaveTextContent(escaped(news.undecided));
    expect(byID("backup-sync-phrase-notice")).toHaveTextContent(escaped(news.undecided));
  });

  it("goes before a change of the phrase, also from the list", async () => {
    mockRead.mockResolvedValue({ ...LIST, phraseNews: UNDECIDED });
    restartAsks();
    await openScreen();
    await screen.findByTestId("restart-offer");
    await press("backup-sync-signed-devices-button");
    expect(await screen.findByTestId("phrase-undecided")).toHaveTextContent(
      escaped(waiting.title),
    );
    expect(byID("phrase-undecided-finish")).toHaveTextContent(waiting.finishLabel);
    absent("restart-offer");
    await press("phrase-undecided-finish");
    await screen.findByTestId("restart-effects");
    expect(mockChange).not.toHaveBeenCalled();
  });

  it("asks over the list as well for the one phrase of a first backup", async () => {
    const { firstBackup } = copy;
    const waits = { ...UNDECIDED, isFirstBackup: true } as PhraseNews;
    mockNews.mockResolvedValue(waits);
    mockRead.mockResolvedValue({ ...LIST, phraseNews: waits });
    await openScreen();
    await screen.findByTestId("restart-offer");
    await press("backup-sync-signed-devices-button");
    const card = await screen.findByTestId("phrase-undecided");
    expect(card).toHaveTextContent(escaped(firstBackup.undecided));
    expect(card).toHaveTextContent(escaped(firstBackup.howToEnd));
    expect(card).not.toHaveTextContent(
      escaped(waiting.howToEnd.replace("%s", account.syncNowLabel)),
    );
  });

  it("is given up in an upload only after its own question", async () => {
    const answers: unknown[] = [];
    mockUpload.mockImplementation(async (...args) => {
      answers.push(
        await args[6]!.confirmGivingUpPhraseChange!({ removes: [], isStartOver: true }),
      );
      return { ok: false, errorCode: "start_over_waiting" } as never;
    });
    mockConfirm.mockResolvedValueOnce(false);
    await openScreen();
    await screen.findByTestId("restart-offer");
    await press("settings-sync-upload-button");
    await waitFor(() => expect(answers).toEqual([false]));
    expect(mockConfirm.mock.calls[0]![0]).toBe(
      [copy.giveUp.prompt, copy.giveUp.question].join("\n\n"),
    );
    expect(await screen.findByTestId("settings-sync-actions-error-banner")).toHaveTextContent(
      escaped(runErrors.start_over_waiting),
    );
  });
});

describe("how it ends", () => {
  type Failure = Extract<StateRestartResult, { ok: false }>;
  const begin = async () => {
    await beRefused();
    await press("restart-offer-start");
  };
  const asksNothing = { asked: [], showsPhrase: false, credentials: [] };

  it.each<[string, Partial<Done>, string]>([
    ["unknown", { sessions: "unknown" }, said.sessionsUnknown],
    ["ended", {}, said.sessionsEnded],
  ])("says what became of the sessions: %s", async (_name, change, text) => {
    restartAsks({ ...PUT_BACK_DONE, ...change } as Done, asksNothing);
    await begin();
    expect(await screen.findByTestId("restart-result-sessions")).toHaveTextContent(text);
    absent("restart-stepup-password");
  });

  it("ends the sessions that the server wants a password for", async () => {
    restartAsks(
      { ...PUT_BACK_DONE, sessions: "needs_credentials", openSessions: ["left"] } as Done,
      asksNothing,
    );
    mockEndSession.mockResolvedValue({ ok: true } as never);
    await begin();
    expect(await screen.findByTestId("restart-result-sessions")).toHaveTextContent(
      said.sessionsNeedCredentials,
    );
    expect(screen.getByText(said.stepUpExplanation)).toBeOnTheScreen();
    await type("restart-stepup-password", PASSWORD);
    await type("restart-stepup-code", "123456");
    await press("restart-stepup-confirm");
    await waitFor(() =>
      expect(byID("restart-result-sessions")).toHaveTextContent(said.sessionsEnded),
    );
    expect(mockEndSession).toHaveBeenCalledTimes(1);
    absent("restart-stepup-password");
  });

  it("has another phrase set at once where nobody showed the new one", async () => {
    restartAsks({ ...STARTED_OVER, needsPhraseChange: true } as Done, asksNothing);
    mockChange.mockResolvedValue({
      ok: false,
      errorCode: "phrase_change_declined",
      newPhrase: null,
      phraseNews: null,
    });
    await begin();
    expect(await screen.findByTestId("restart-result")).toHaveTextContent(
      escaped(said.needsPhraseChange),
    );
    // Nobody has said that they have the phrase, so it is told again.
    expect(mockTold).not.toHaveBeenCalled();
    await waitFor(() => expect(byID("restart-result-change-phrase")).toBeEnabled());
    await press("restart-result-change-phrase");
    await waitFor(() => expect(mockChange).toHaveBeenCalledTimes(1));
  });

  it.each<[Failure["errorCode"], string]>([
    ["restart_not_needed", failure.notNeeded.replace("%s", account.syncNowLabel)],
    ["nothing_to_replace", failure.nothingThere.replace("%s", account.syncNowLabel)],
  ])("goes on from the sync screen after %s", async (errorCode, text) => {
    restartAsks({ ok: false, errorCode, newPhrase: null, phraseNews: null } as Failure, asksNothing);
    await begin();
    expect(await screen.findByText(text)).toBeOnTheScreen();
    absent("restart-offer");
    absent("settings-sync-actions-error-banner");
  });

  it.each<[Failure["errorCode"], string]>([
    ["earlier_backup_only_copy", failure.onlyCopy],
    ["network_failed", failure.noAnswer],
    ["generic", failure.failed],
    ["rate_limited", account.errors.rateLimited],
  ])("says why it did not go through: %s", async (errorCode, text) => {
    restartAsks({ ok: false, errorCode } as Failure, asksNothing);
    await begin();
    expect(await screen.findByTestId("restart-offer-message")).toHaveTextContent(escaped(text));
    expect(byID("restart-offer-start")).toBeEnabled();
  });

  it("says the same in the list where it was begun there", async () => {
    mockRead.mockResolvedValue({ ok: false, errorCode: "device_list_shortened" });
    mockRestart.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    await openScreen();
    await press("backup-sync-signed-devices-button");
    await press("restart-offer-start");
    expect(await screen.findByTestId("signed-devices-message")).toHaveTextContent(
      escaped(failure.noAnswer),
    );
    expect(await screen.findByTestId("restart-offer")).toBeOnTheScreen();
  });

  it("keeps both phrases where the run could not say how it ended", async () => {
    mockRestart.mockImplementation(async ({ askBeforeRestart, phraseQuestions }) => {
      await askBeforeRestart!(START_OVER);
      await phraseQuestions.showNewPhrase(createRecoveryPhrase());
      throw new Error("disk");
    });
    await begin();
    await agree();
    await writeDown();
    expect(await screen.findByTestId("restart-offer")).toHaveTextContent(escaped(news.undecided));
    expect(byID("backup-sync-phrase-notice")).toHaveTextContent(escaped(news.undecided));
  });

  it("tells that an earlier one had arrived when only its answer was lost", async () => {
    mockNews.mockResolvedValue(UNDECIDED);
    mockRestart.mockResolvedValue({
      ok: false,
      errorCode: "restart_not_needed",
      newPhrase: null,
      phraseNews: ARRIVED,
    });
    await openScreen();
    await press("restart-offer-start");
    await waitFor(() =>
      expect(byID("backup-sync-phrase-notice")).toHaveTextContent(escaped(news.arrived)),
    );
    absent("restart-offer");
  });
});

describe("the news of a finished start-over", () => {
  async function finish(beforeEnd: () => Promise<void> | void) {
    const { answers } = restartAsks();
    const run = mockRestart.getMockImplementation()!;
    mockRestart.mockImplementation(async (source) => {
      const end = await run(source);
      await beforeEnd();
      return end;
    });
    await beRefused();
    await press("restart-offer-start");
    await agree();
    await writeDown();
    await allow();
    await waitFor(() => expect(answers).toHaveLength(3));
  }

  it("is told once where the result was on the screen", async () => {
    await finish(() => undefined);
    await screen.findByTestId("restart-result");
    expect(mockTold).toHaveBeenCalledWith(expect.anything(), told);
  });

  it("stays where the screen was left before the end", async () => {
    await finish(() => act(async () => mockLeave.forEach((left) => left())));
    await waitFor(() => expect(mockRead).toHaveBeenCalled());
    expect(mockTold).not.toHaveBeenCalled();
  });

  it("stays where the app was in the background, and is told at the next opening", async () => {
    const { currentState } = AppState;
    try {
      await finish(() => {
        AppState.currentState = "background";
      });
      await screen.findByTestId("restart-result");
      expect(mockTold).not.toHaveBeenCalled();
    } finally {
      AppState.currentState = currentState;
    }
    await screen.unmount();
    mockNews.mockResolvedValue(ARRIVED);
    await openScreen();
    expect(await screen.findByTestId("backup-sync-phrase-notice")).toHaveTextContent(
      escaped(news.arrived),
    );
  });

  it("stays where the device could not store that it was read", async () => {
    mockTold.mockResolvedValue(false);
    await finish(() => undefined);
    await screen.findByTestId("restart-result");
    expect(await screen.findByTestId("phrase-statement")).toHaveTextContent(
      escaped(said.newPhrase),
    );
  });
});

it("puts neither the phrase nor the password into an error, a route or a log", async () => {
  const logs = (["log", "info", "warn", "error"] as const).map((level) =>
    jest.spyOn(console, level).mockImplementation(() => undefined),
  );
  const { phrases } = restartAsks({
    ok: false,
    errorCode: "generic",
    newPhrase: "unknown",
    phraseNews: UNDECIDED,
  } as StateRestartResult);
  await beRefused();
  await press("restart-offer-start");
  await agree();
  await writeDown();
  await allow();
  await screen.findByTestId("restart-offer-message");
  const seen = JSON.stringify([
    ...logs.flatMap(({ mock }) => mock.calls),
    ...Object.values(mockRouter).flatMap(({ mock }) => mock.calls),
    ...mockConfirm.mock.calls,
    ...mockChallenge.mock.calls,
    screen.toJSON(),
  ]);
  logs.forEach((log) => log.mockRestore());
  expect(seen).not.toContain(phrases[0]!);
  expect(seen).not.toContain(PASSWORD);
});

it("offers and runs nothing while protocol v2 is off", async () => {
  mockSwitch.on = false;
  mockUpload.mockResolvedValue({ ok: false, errorCode: "device_list_shortened" } as never);
  await openScreen();
  await press("settings-sync-upload-button");
  await waitFor(() => expect(mockUpload).toHaveBeenCalledTimes(1));
  absent("restart-offer");
  expect(mockRestart).not.toHaveBeenCalled();
  expect(mockTold).not.toHaveBeenCalled();
});
