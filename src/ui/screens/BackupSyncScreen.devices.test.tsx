import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { getJoinAccountCopy } from "../../i18n/join-account-copy";
import { getPhraseChangeCopy } from "../../i18n/phrase-change-copy";
import { getRestartCopy } from "../../i18n/restart-copy";
import { getSignedDevicesCopy } from "../../i18n/signed-devices-copy";
import { createSyncSecretsRecord } from "../../security/sync-crypto";
import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";
import { PHRASE_KEY_CHALLENGE } from "./device-auth-gate";
import * as screenService from "../../services/backup-sync-screen-service";
import { DATA_SHARING_CONSENT_REVISION } from "../../services/data-sharing-consent-service";
import { buildSettingsViewData } from "../../services/settings-view-service";
import * as clientService from "../../sync/sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "../../sync/sync-contract";
import { bindSessionToken } from "../../sync/sync-session-token";
import type {
  DeviceEntry,
  RemovalAnswer,
  RemovalProblem,
  RemovalQuestion,
} from "../../sync/sync-state-removal-question";
import type {
  CopyQuestion,
  StateDevicesResult,
  StateRemovalResult,
} from "../../sync/sync-state-remove-run";
import { createSettingsStorageMock } from "../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { openConfirmation } from "../confirm/open-confirmation";
import { BackupSyncScreen } from "./BackupSyncScreen";

const mockUseEffect = React.useEffect;
// One object: the screen loads again for a new one.
const mockRouter = { dismissTo: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockSwitch = { on: true };
const mockGuard: { back: (() => void) | null } = { back: null };
/** What each focused part of the screen does when it loses the focus. */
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
jest.mock("../../services/backup-sync-screen-service", () => ({
  ...jest.requireActual("../../services/backup-sync-screen-service"),
  adoptBackupSyncRecoveryPhrase: jest.fn(),
  restoreBackupSyncSnapshot: jest.fn(),
}));

jest.setTimeout(60_000);

const NOW = new Date("2026-12-26T10:00:00.000Z");
const HOME = "https://192.168.1.20:8080";
const PHRASE = "made-up phrase of the account";
const names = getJoinAccountCopy("en");
const copy = getSignedDevicesCopy("en");
const { account, common } = buildSettingsViewData(NOW, "en");
const mockConfirm = jest.mocked(openConfirmation);
const mockChallenge = jest.mocked(requestSensitiveActionChallenge);
const mockRestore = jest.mocked(screenService.restoreBackupSyncSnapshot);
const mockAdopt = jest.mocked(screenService.adoptBackupSyncRecoveryPhrase);
// The runs behind the screen have tests of their own. Here they only ask and answer.
const mockRead = jest.spyOn(clientService, "readSignedDevices");
const mockRemove = jest.spyOn(clientService, "removeSignedDevice");
const mockAnswerPhrase = jest.spyOn(clientService, "answerForOpenPhrase");
const mockSendKey = jest.spyOn(clientService, "sendOwnRecoveryPackage");
const mockEndSession = jest.spyOn(clientService, "removeSyncDevice");
const mockReadCode = jest.spyOn(clientService, "readSyncDeviceCode");
const mockRestart = jest.spyOn(clientService, "restartSignedState");

const listed = (
  deviceID: string,
  name: string | null,
  letIn: DeviceEntry["letIn"] = { by: null, how: "with_first_phrase" },
): DeviceEntry => ({ deviceID, name, letIn, isThisDevice: deviceID === "id-own" });
const nameOf = ({ deviceID, name }: DeviceEntry) => ({ deviceID, name });
const OWN = listed("id-own", "Pixel 7");
const TABLET = listed("id-tablet", "Old tablet");
const LAPTOP = listed("id-laptop", null, { by: nameOf(TABLET), how: "with_set_phrase" });
const DEVICES = [OWN, TABLET, LAPTOP];

type List = Extract<StateDevicesResult, { ok: true }>;
const listWith = (change: Partial<List> = {}): List => ({
  ok: true,
  devices: DEVICES,
  hasOpenPhrase: false,
  wrongKeyFrom: null,
  waitingRemoval: [],
  phraseNews: null,
  hasReturnedPackage: false,
  canSendPackage: true,
  isFull: false,
  isCurrentList: true,
  ...change,
});
type Outcome = Extract<StateRemovalResult, { ok: true }>;
const outcomeWith = (change: Partial<Outcome> = {}): Outcome => ({
  ok: true,
  status: "removed",
  removed: [nameOf(TABLET)],
  sessions: "ended",
  openSessions: [],
  hasOpenPhrase: false,
  usedOwnDiary: false,
  hasOtherBackup: false,
  newPhrase: null,
  phraseNews: null,
  ...change,
});
const QUESTION: RemovalQuestion & { news: null } = {
  device: TABLET,
  devices: DEVICES,
  letIn: [LAPTOP],
  phrase: { setBy: nameOf(TABLET), onlyWithoutDeviceID: null, canChangeLater: true },
  canChangeNow: false,
  news: null,
  problem: null,
};
const COPY_QUESTION: CopyQuestion = {
  isLost: false,
  finishesEarlierRemoval: false,
  dropsKept: false,
  wrongKeyFrom: null,
  devices: DEVICES,
};

type Challenge = Awaited<ReturnType<typeof requestSensitiveActionChallenge>>;
const refusedChecks: [Challenge, string | null][] = [
  [{ ok: false, reason: "cancelled" }, null],
  [{ ok: false, reason: "failed" }, account.errors.deviceAuthFailed],
  [{ ok: false, reason: "unavailable" }, account.errors.deviceAuthUnavailable],
];

function createDevice({ hasConsent = true, hasDiary = true } = {}) {
  const consent = { revision: DATA_SHARING_CONSENT_REVISION, givenAt: NOW.toISOString() };
  const preferences: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted",
    endpointInput: HOME,
    normalizedEndpoint: HOME,
    deviceLabel: "Pixel 7",
    preparedAt: NOW.toISOString(),
    setupStatus: "connected",
    accountId: "account-a",
    ...(hasConsent
      ? { dataSharingConsent: { managed_sync: consent, self_hosted_sync: consent } }
      : {}),
  };
  const { record } = createSyncSecretsRecord("Pixel 7", NOW);
  return {
    storage: createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn(async () => preferences),
      readDayLogSummary: jest.fn(async () => ({
        totalEntries: hasDiary ? 1 : 0,
        hasData: hasDiary,
        dateFrom: null,
        dateTo: null,
      })),
    }),
    secretStore: createSyncSecretStoreMock({
      ...record,
      ...bindSessionToken("made-up-session", HOME),
    }),
  };
}

const press = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));
const byID = (testID: string) => screen.getByTestId(testID);
const type = async (testID: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(testID), text);
const escaped = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

async function openList(device = createDevice()) {
  const view = await render(
    <BackupSyncScreen now={NOW} storage={device.storage} syncSecretStore={device.secretStore} />,
  );
  await press("backup-sync-signed-devices-button");
  return view;
}

/** The run asks about the removal until there is an answer, and ends as told after it. */
function removalAsks(end: StateRemovalResult = outcomeWith(), questions = [QUESTION]) {
  const answers: (RemovalAnswer | null)[] = [];
  mockRemove.mockImplementation(async ({ askAboutRemoval }) => {
    for (const question of questions) {
      const answer = await askAboutRemoval!(question);
      answers.push(answer);
      if (answer === null) {
        return { ok: false, errorCode: "removal_declined" };
      }
    }
    return end;
  });
  return answers;
}

/** A removal that is on its way until the returned function lets it end. */
function holdRemoval(end: StateRemovalResult) {
  let finish: (value: StateRemovalResult) => void = () => {};
  mockRemove.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return () => act(async () => finish(end));
}

function removalAsksAboutCopy(change: Partial<CopyQuestion> = {}) {
  const answers: boolean[] = [];
  mockRemove.mockImplementation(async ({ askAboutCopy }) => {
    const answer = await askAboutCopy!({ ...COPY_QUESTION, ...change });
    answers.push(answer);
    return answer
      ? outcomeWith({ usedOwnDiary: true })
      : { ok: false, errorCode: "removal_declined" };
  });
  return answers;
}

async function answerEverything() {
  await press("removal-choice-id-laptop-goes");
  await press("removal-phrase-not_own");
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLeave.clear();
  mockSwitch.on = true;
  mockConfirm.mockResolvedValue(true);
  mockChallenge.mockResolvedValue({ ok: true });
  mockRead.mockResolvedValue(listWith());
});

describe("the list", () => {
  it("shows every device with who let it in, and removes any but this one", async () => {
    mockRead.mockResolvedValue(listWith({ wrongKeyFrom: nameOf(TABLET) }));
    await openList();
    const own = await screen.findByTestId("signed-device-id-own");
    expect(own).toHaveTextContent(/Device 1.*This device.*Pixel 7/);
    expect(own).toHaveProp("accessible", true);
    expect(byID("signed-device-id-tablet")).toHaveTextContent(/Device 2.*Old tablet/);
    expect(byID("signed-device-id-tablet")).toHaveTextContent(escaped(copy.list.wrongKey));
    expect(own).not.toHaveTextContent(escaped(copy.list.wrongKey));
    expect(byID("signed-device-id-laptop")).toHaveTextContent(
      /Device 3.*No name.*Joined with a recovery phrase that was set on device 2\./,
    );
    expect(screen.queryByTestId("signed-device-remove-id-own")).toBeNull();
    expect(byID("signed-device-remove-id-laptop")).toHaveTextContent("Remove device 3");
    expect(screen.getByText(names.nameHint)).toBeOnTheScreen();
    expect(byID("signed-devices-own-earlier")).toHaveTextContent(copy.list.ownEarlierEntry);
    for (const testID of [
      "earlier-list",
      "waiting",
      "open-phrase",
      "phrase-settled",
      "message",
      "error",
      "reading",
    ]) {
      expect(screen.queryByTestId(`signed-devices-${testID}`)).toBeNull();
    }
    // The flow is there, and nobody sees or reaches it.
    expect(screen.queryByTestId("settings-sync-restore-button")).toBeNull();
  });

  it("says what it means to be the only one, and how another device comes in", async () => {
    mockRead.mockResolvedValue(listWith({ devices: [OWN] }));
    await openList();
    expect(await screen.findByTestId("signed-devices-only-this")).toHaveTextContent(
      copy.list.onlyThisDevice,
    );
    expect(screen.queryByTestId("signed-devices-own-earlier")).toBeNull();
    expect(byID("signed-devices-add")).toHaveTextContent(escaped(copy.list.addBody));
  });

  it("shows the code of this device over itself, and is there again after it", async () => {
    const code = "0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV";
    mockReadCode.mockResolvedValue({ ok: true, code, isCurrentList: true });
    await openList();
    expect(await screen.findByTestId("signed-devices-show-code")).toHaveTextContent(
      names.ownCode.openLabel,
    );
    expect(screen.queryByTestId("signed-devices-only-this")).toBeNull();
    await press("signed-devices-show-code");
    expect(await screen.findByTestId("own-code-value")).toHaveTextContent(code);
    expect(screen.queryByTestId("signed-devices-list")).toBeNull();
    await act(async () => mockGuard.back!());
    expect(byID("signed-devices-list")).toBeOnTheScreen();
    expect(mockRead).toHaveBeenCalledTimes(1);
  });

  it("stands beside the list of sign-ins, which can hold a device that never joined", async () => {
    await openList();
    await press("signed-devices-close");
    expect(byID("backup-sync-signed-devices-button")).toBeOnTheScreen();
    await press("backup-sync-advanced-toggle");
    expect(byID("settings-sync-devices-section")).toBeOnTheScreen();
  });

  it("says that it is the one last seen, and is read again on demand", async () => {
    mockRead.mockResolvedValueOnce(listWith({ isCurrentList: false }));
    await openList();
    expect(await screen.findByTestId("signed-devices-earlier-list")).toHaveTextContent(
      escaped(copy.list.earlierList),
    );
    await press("signed-devices-refresh");
    await waitFor(() => expect(screen.queryByTestId("signed-devices-earlier-list")).toBeNull());
    expect(mockRead).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["an answer of the run", async () => ({ ok: false, errorCode: "generic" }), copy.list.failed],
    ["a throw", async () => Promise.reject(new Error("keychain")), copy.list.failed],
    [
      "a list that was refused",
      async () => ({ ok: false, errorCode: "device_list_refused" }),
      account.stateRun.errors.device_list_refused,
    ],
  ])("says why there is none after %s", async (_name, read, message) => {
    mockRead.mockImplementationOnce(read as never);
    await openList();
    expect(await screen.findByTestId("signed-devices-error")).toHaveTextContent(escaped(message));
    expect(screen.queryByTestId("signed-devices-list")).toBeNull();
    await press("signed-devices-refresh");
    expect(await screen.findByTestId("signed-devices-list")).toBeOnTheScreen();
  });

  it.each([
    ["Close", () => press("signed-devices-close")],
    ["the button above", () => press("signed-devices-back")],
    ["Back", () => act(async () => mockGuard.back!())],
  ])("closes with %s, and does not come back when the read ends", async (_name, leave) => {
    let finish: () => void = () => {};
    mockRead.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(listWith());
      }),
    );
    await openList();
    expect(await screen.findByTestId("signed-devices-reading")).toHaveTextContent(
      copy.list.reading,
    );
    expect(screen.queryByTestId("signed-devices-refresh")).toBeNull();
    await leave();
    await act(async () => finish());
    expect(screen.queryByTestId("signed-devices-list")).toBeNull();
    expect(byID("backup-sync-signed-devices-button")).toBeOnTheScreen();
  });

  it("is read only after the consent to send data, which a removal needs", async () => {
    await openList(createDevice({ hasConsent: false }));
    await press("data-sharing-consent-decline");
    expect(mockRead).not.toHaveBeenCalled();
    expect(screen.queryByTestId("signed-devices-reading")).toBeNull();
    await press("backup-sync-signed-devices-button");
    await press("data-sharing-consent-agree");
    expect(await screen.findByTestId("signed-devices-list")).toBeOnTheScreen();
  });
});

describe("the question before a removal", () => {
  it("chooses nothing itself, and answers after the confirm and the device check", async () => {
    const answers = removalAsks();
    await openList();
    await press("signed-device-remove-id-tablet");

    expect(await screen.findByTestId("removal-device")).toHaveTextContent(/Device 2.*Old tablet/);
    const { effect, signIn, partners, letInHint, phraseRisk, openAnswers } = copy.question;
    for (const text of [effect, signIn, partners, letInHint, phraseRisk, openAnswers]) {
      expect(screen.getByText(text)).toBeOnTheScreen();
    }
    for (const choice of [
      "removal-choice-id-laptop-stays",
      "removal-choice-id-laptop-goes",
      "removal-phrase-own_now",
      "removal-phrase-own_later",
      "removal-phrase-not_own",
    ]) {
      expect(byID(choice)).not.toBeChecked();
    }
    expect(byID("removal-continue")).toBeDisabled();
    await press("removal-choice-id-laptop-goes");
    expect(byID("removal-choice-id-laptop-goes")).toBeChecked();
    expect(byID("removal-continue")).toBeDisabled();
    await press("removal-phrase-not_own");
    expect(byID("removal-phrase-consequence")).toHaveTextContent(copy.question.phraseLater);
    expect(screen.queryByTestId("removal-open-answers")).toBeNull();

    mockChallenge.mockImplementation(async () => {
      expect(mockConfirm).toHaveBeenCalledTimes(1);
      expect(answers).toEqual([]);
      return { ok: true };
    });
    await press("removal-continue");
    await waitFor(() =>
      expect(answers).toEqual([{ stays: { "id-laptop": false }, phrase: "change_later" }]),
    );
    const [message, accept, cancel] = mockConfirm.mock.calls[0]!;
    expect(message).toMatch(/Old tablet[^]*Device 3/);
    expect(message).toContain(copy.confirm.phraseStays);
    expect([accept, cancel]).toEqual([copy.confirm.accept, common.cancelAction]);
    expect(mockChallenge.mock.calls[0]![0]).toBe(copy.confirm.deviceAuthPrompt);

    expect(await screen.findByTestId("removal-result")).toBeOnTheScreen();
    const source = {
      preferences: expect.objectContaining({ accountId: "account-a" }),
      stateRun: { isScreenOpen: expect.any(Function) },
    };
    expect(mockRead.mock.calls[0]![0]).toMatchObject(source);
    expect(mockRemove.mock.calls[0]![0]).toMatchObject({
      ...source,
      deviceID: "id-tablet",
      now: NOW,
    });
    // The list below the result is the new one.
    expect(mockRead).toHaveBeenCalledTimes(2);
  });

  it("asks nothing where the device let nobody in and set no phrase", async () => {
    const answers = removalAsks(outcomeWith(), [{ ...QUESTION, letIn: [], phrase: null }]);
    await openList();
    await press("signed-device-remove-id-tablet");
    expect(await screen.findByTestId("removal-continue")).toBeEnabled();
    expect(screen.queryByTestId("removal-let-in")).toBeNull();
    expect(screen.queryByTestId("removal-phrase")).toBeNull();
    await press("removal-continue");
    await waitFor(() => expect(answers).toEqual([{ stays: {}, phrase: null }]));
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(mockChallenge).toHaveBeenCalledTimes(1);
  });

  it("speaks what an answer about the phrase brings", async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => undefined);
    announce.mockClear();
    const timesSpoken = (message: string) =>
      announce.mock.calls.filter(([text]) => text === message).length;
    const { phraseLater } = copy.question;
    try {
      removalAsks();
      await openList();
      await press("signed-device-remove-id-tablet");
      await screen.findByTestId("removal-phrase-not_own");
      expect(timesSpoken(phraseLater)).toBe(0);

      await press("removal-phrase-not_own");
      expect(timesSpoken(phraseLater)).toBe(1);
      expect(byID("removal-phrase-consequence")).toHaveProp("role", "status");
      await press("removal-phrase-own_now");
      await type("removal-phrase-input", PHRASE);
      await press("removal-phrase-not_own");
      expect(timesSpoken(phraseLater)).toBe(2);
      expect(JSON.stringify(announce.mock.calls)).not.toContain(PHRASE);
    } finally {
      announce.mockRestore();
    }
  });

  it("asks for the phrase only from the person who says it is theirs", async () => {
    const answers = removalAsks();
    await openList();
    await press("signed-device-remove-id-tablet");
    await press("removal-choice-id-laptop-stays");
    expect(screen.queryByTestId("removal-phrase-input")).toBeNull();
    await press("removal-phrase-own_now");
    expect(byID("removal-continue")).toBeDisabled();
    await type("removal-phrase-input", PHRASE);
    expect(byID("removal-phrase-input")).toHaveProp("autoComplete", "off");
    await press("removal-continue");
    await waitFor(() =>
      expect(answers).toEqual([
        {
          stays: { "id-laptop": true },
          phrase: { recoveryPhrase: PHRASE, setItMyself: true },
        },
      ]),
    );
    expect(mockConfirm.mock.calls[0]![0]).not.toContain(copy.confirm.phraseStays);
  });

  it.each([
    ["Cancel", () => press("removal-cancel")],
    ["the button above", () => press("removal-back")],
    ["Back", () => act(async () => mockGuard.back!())],
    ["another tab", () => act(async () => mockLeave.forEach((leave) => leave()))],
  ])("sends nothing with %s, and forgets what was answered", async (_name, leave) => {
    const answers = removalAsks();
    await openList();
    await press("signed-device-remove-id-tablet");
    await press("removal-phrase-own_now");
    await type("removal-phrase-input", PHRASE);
    await leave();
    await waitFor(() => expect(answers).toEqual([null]));
    expect(await screen.findByTestId("signed-devices-list")).toBeOnTheScreen();
    expect(screen.queryByTestId("signed-devices-message")).toBeNull();
    expect(mockConfirm).not.toHaveBeenCalled();

    if (_name !== "another tab") {
      await press("signed-device-remove-id-tablet");
      expect(await screen.findByTestId("removal-phrase-own_now")).not.toBeChecked();
      expect(screen.queryByTestId("removal-phrase-input")).toBeNull();
    }
  });

  it("answers no when the screen goes away", async () => {
    const answers = removalAsks();
    const view = await openList();
    await press("signed-device-remove-id-tablet");
    await screen.findByTestId("removal-continue");
    await view.unmount();
    await waitFor(() => expect(answers).toEqual([null]));
  });

  it("stays open after a confirm that was dismissed, without a device check", async () => {
    const answers = removalAsks();
    mockConfirm.mockResolvedValue(false);
    await openList();
    await press("signed-device-remove-id-tablet");
    await answerEverything();
    await press("removal-continue");
    await waitFor(() => expect(byID("removal-continue")).toBeEnabled());
    expect(mockChallenge).not.toHaveBeenCalled();
    expect(answers).toEqual([]);
    expect(byID("removal-phrase-not_own")).toBeChecked();
  });

  it.each(refusedChecks)("sends nothing after the device check %j", async (challenge, message) => {
    const answers = removalAsks();
    mockChallenge.mockResolvedValue(challenge);
    await openList();
    await press("signed-device-remove-id-tablet");
    await answerEverything();
    await press("removal-continue");
    await waitFor(() => expect(mockChallenge).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(byID("removal-continue")).toBeEnabled());
    expect(answers).toEqual([]);
    if (message === null) {
      expect(screen.queryByTestId("removal-notice")).toBeNull();
    } else {
      expect(byID("removal-notice")).toHaveTextContent(escaped(message));
    }
  });

  it("sends nothing after a device check that throws", async () => {
    const answers = removalAsks();
    mockChallenge.mockRejectedValue(new Error("no activity"));
    await openList();
    await press("signed-device-remove-id-tablet");
    await answerEverything();
    await press("removal-continue");
    expect(await screen.findByTestId("removal-notice")).toHaveTextContent(
      escaped(copy.confirm.failed),
    );
    expect(answers).toEqual([]);
  });

  it.each(["confirm", "check"])("sends nothing when it was left behind the %s", async (behind) => {
    const answers = removalAsks();
    // Runs within the press on Continue.
    const leave = () => mockLeave.forEach((one) => one());
    if (behind === "confirm") {
      mockConfirm.mockImplementation(async () => {
        leave();
        return true;
      });
    } else {
      mockChallenge.mockImplementation(async () => {
        leave();
        return { ok: true };
      });
    }
    await openList();
    await press("signed-device-remove-id-tablet");
    await answerEverything();
    await press("removal-continue");
    await waitFor(() => expect(answers).toEqual([null]));
    expect(mockChallenge).toHaveBeenCalledTimes(behind === "confirm" ? 0 : 1);
    expect(screen.queryByTestId("removal-working")).toBeNull();
  });

  it.each(Object.entries(copy.question.problems) as [RemovalProblem, string][])(
    "says why it asks again: %s",
    async (problem, message) => {
      const answers = removalAsks(outcomeWith(), [QUESTION, { ...QUESTION, problem }]);
      await openList();
      await press("signed-device-remove-id-tablet");
      await answerEverything();
      await press("removal-continue");
      expect(await screen.findByTestId("removal-problem")).toHaveTextContent(escaped(message));
      // Over another list the answers are asked for anew; else they stay as they were.
      const isKept = problem !== "list_changed";
      expect(byID("removal-continue").props.accessibilityState.disabled).toBe(!isKept);
      if (!isKept) {
        expect(byID("removal-choice-id-laptop-goes")).not.toBeChecked();
        await answerEverything();
      }
      await press("removal-continue");
      expect(await screen.findByTestId("removal-result")).toBeOnTheScreen();
      expect(answers).toHaveLength(2);
      expect(mockConfirm).toHaveBeenCalledTimes(2);
      expect(mockChallenge).toHaveBeenCalledTimes(2);
    },
  );

  it("can be left while it is still being read, and not while the removal goes out", async () => {
    let ask: () => void = () => {};
    let finish: () => void = () => {};
    const answers: unknown[] = [];
    mockRemove.mockImplementation(async ({ askAboutRemoval }) => {
      await new Promise<void>((resolve) => {
        ask = resolve;
      });
      const answer = await askAboutRemoval!(QUESTION);
      answers.push(answer);
      if (answer === null) {
        return { ok: false, errorCode: "removal_declined" };
      }
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return outcomeWith();
    });
    await openList();
    await press("signed-device-remove-id-tablet");
    await press("removal-reading-cancel");
    await act(async () => ask());
    expect(answers).toEqual([null]);
    expect(screen.queryByTestId("removal-device")).toBeNull();

    await press("signed-device-remove-id-tablet");
    await act(async () => ask());
    await answerEverything();
    await press("removal-continue");
    expect(await screen.findByTestId("removal-working")).toBeOnTheScreen();
    expect(screen.queryByTestId("removal-reading-cancel")).toBeNull();
    await act(async () => mockGuard.back!());
    expect(byID("removal-working")).toBeOnTheScreen();
    await act(async () => finish());
    expect(await screen.findByTestId("removal-result")).toBeOnTheScreen();
  });
});

describe("the question about the backup", () => {
  it.each([
    [true, copy.copy.confirm],
    [false, copy.copy.confirmNoEntries],
  ])("warns of an empty diary first (has entries: %s)", async (hasDiary, confirmation) => {
    const answers = removalAsksAboutCopy({ dropsKept: true });
    await openList(createDevice({ hasDiary }));
    await press("signed-device-remove-id-tablet");
    const texts = await screen.findByTestId("removal-copy");
    expect(texts).toHaveTextContent(
      escaped(
        [...(hasDiary ? [] : [copy.copy.noEntries]), copy.copy.takesPlace, copy.copy.dropsKept].join(
          "",
        ),
      ),
    );
    if (hasDiary) {
      expect(texts).not.toHaveTextContent(escaped(copy.copy.noEntries));
    }
    for (const detail of [copy.copy.unusable, copy.copy.kept, copy.copy.cancelKeeps]) {
      expect(texts).toHaveTextContent(escaped(detail));
    }
    await press("removal-continue");
    await waitFor(() => expect(answers).toEqual([true]));
    expect(mockConfirm.mock.calls[0]!.slice(0, 2)).toEqual([confirmation, copy.copy.acceptLabel]);
    expect(mockChallenge.mock.calls[0]![0]).toBe(copy.copy.deviceAuthPrompt);
    expect(await screen.findByTestId("removal-result-own-diary")).toBeOnTheScreen();
  });

  it("counts a diary that cannot be read as empty", async () => {
    removalAsksAboutCopy();
    const device = createDevice();
    await openList(device);
    await screen.findByTestId("signed-devices-list");
    jest.mocked(device.storage.readDayLogSummary).mockRejectedValue(new Error("disk"));
    await press("signed-device-remove-id-tablet");
    expect(await screen.findByText(copy.copy.noEntries)).toBeOnTheScreen();
  });

  it.each([
    [false, copy.failure.copyDeclined],
    [true, copy.failure.copyDeclinedWaiting],
  ])("says what a no leaves (an earlier removal: %s)", async (finishesEarlierRemoval, message) => {
    const answers = removalAsksAboutCopy({ finishesEarlierRemoval });
    await openList();
    await press("signed-device-remove-id-tablet");
    await press("removal-cancel");
    await waitFor(() => expect(answers).toEqual([false]));
    expect(await screen.findByTestId("signed-devices-message")).toHaveTextContent(escaped(message));
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("is not asked over another screen", async () => {
    const answers: boolean[] = [];
    let ask: () => void = () => {};
    mockRemove.mockImplementation(async ({ askAboutCopy }) => {
      await new Promise<void>((resolve) => {
        ask = resolve;
      });
      answers.push(await askAboutCopy!(COPY_QUESTION));
      return { ok: false, errorCode: "removal_declined" };
    });
    mockRead.mockResolvedValue(listWith({ waitingRemoval: [nameOf(TABLET)] }));
    await openList();
    await press("signed-devices-finish");
    await act(async () => mockLeave.forEach((leave) => leave()));
    await act(async () => ask());
    expect(answers).toEqual([false]);
  });
});

describe("a removal that has not arrived", () => {
  it("is named with the number of the device, and finished without a new question", async () => {
    mockRead.mockResolvedValueOnce(listWith({ waitingRemoval: [nameOf(LAPTOP)] }));
    const arrive = holdRemoval(outcomeWith({ removed: [nameOf(LAPTOP)] }));
    await openList();
    expect(await screen.findByTestId("signed-devices-waiting")).toHaveTextContent(/Device 3/);
    await press("signed-devices-finish");
    // It was agreed to: there is nothing left to cancel.
    expect(await screen.findByTestId("removal-working")).toBeOnTheScreen();
    await arrive();
    expect(await screen.findByTestId("removal-result")).toBeOnTheScreen();
    expect(mockRemove.mock.calls[0]![0].deviceID).toBe("id-laptop");
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(screen.queryByTestId("signed-devices-waiting")).toBeNull();
  });
});

describe("the end of a removal", () => {
  const openResult = async (outcome: Partial<Outcome> = {}) => {
    mockRemove.mockResolvedValue(outcomeWith(outcome));
    const view = await openList();
    await press("signed-device-remove-id-tablet");
    await screen.findByTestId("removal-result");
    return view;
  };

  it("names who left, and says what stays to be done", async () => {
    await openResult({ removed: [nameOf(TABLET), nameOf(LAPTOP)] });
    expect(byID("removal-result-removed")).toHaveTextContent(/Old tablet.*No name/);
    expect(byID("removal-result-sessions")).toHaveTextContent(copy.result.sessionsEnded);
    for (const text of [
      copy.result.openEverywhere,
      copy.result.phraseKnown,
      copy.question.partners,
    ]) {
      expect(byID("removal-result")).toHaveTextContent(escaped(text));
    }
    for (const part of [
      "already-gone",
      "kept",
      "own-diary",
      "open-phrase",
      "other-backup",
      "ask-again",
    ]) {
      expect(screen.queryByTestId(`removal-result-${part}`)).toBeNull();
    }
    await press("removal-result-done");
    expect(screen.queryByTestId("removal-result")).toBeNull();
    expect(byID("signed-devices-list")).toBeOnTheScreen();
  });

  it("says that another device was first, and that the phrase is still known", async () => {
    await openResult({ status: "already_gone", removed: [], hasOpenPhrase: true });
    expect(byID("removal-result-already-gone")).toHaveTextContent(copy.result.alreadyGone);
    expect(screen.queryByTestId("removal-result-removed")).toBeNull();
    expect(byID("removal-result-open-phrase")).toHaveTextContent(copy.result.openPhrase);
  });

  it("says that the chosen one stays, and asks again only about the one that left", async () => {
    mockRemove.mockResolvedValue(outcomeWith({ status: "kept", sessions: "unknown" }));
    await openList();
    await press("signed-device-remove-id-laptop");
    expect(await screen.findByTestId("removal-result-kept")).toHaveTextContent(copy.result.kept);
    expect(byID("removal-result-removed")).toHaveTextContent(/Old tablet/);
    expect(mockRemove).toHaveBeenLastCalledWith(expect.objectContaining({ deviceID: "id-laptop" }));
    await press("removal-result-ask-again");
    await waitFor(() => expect(mockRemove).toHaveBeenCalledTimes(2));
    expect(mockRemove).toHaveBeenLastCalledWith(expect.objectContaining({ deviceID: "id-tablet" }));
  });

  it("offers a restore where the backup is not the diary here", async () => {
    mockRestore.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    await openResult({ hasOtherBackup: true });
    expect(byID("removal-result-other-backup")).toHaveTextContent(names.joined.otherBackup);
    await press("removal-result-restore");
    await waitFor(() => expect(mockRestore).toHaveBeenCalledTimes(1));
    // Its questions and messages are on the sync screen.
    expect(screen.queryByTestId("removal-result")).toBeNull();
    expect(byID("settings-sync-restore-button")).toBeOnTheScreen();
  });

  it("asks again about the sign-ins, and still names who had left", async () => {
    await openResult({ sessions: "unknown", usedOwnDiary: true });
    expect(byID("removal-result-sessions")).toHaveTextContent(copy.result.sessionsUnknown);
    const arrive = holdRemoval(outcomeWith({ status: "already_gone", removed: [] }));
    await press("removal-result-ask-again");
    expect(await screen.findByTestId("removal-working")).toBeOnTheScreen();
    await arrive();
    await waitFor(() =>
      expect(byID("removal-result-sessions")).toHaveTextContent(copy.result.sessionsEnded),
    );
    expect(byID("removal-result-removed")).toHaveTextContent(/Old tablet/);
    expect(byID("removal-result-own-diary")).toBeOnTheScreen();
    expect(screen.queryByTestId("removal-result-already-gone")).toBeNull();
    expect(screen.queryByTestId("removal-result-ask-again")).toBeNull();
  });

  it("ends each sign-in with the password and a code, and goes on where it stopped", async () => {
    await openResult({
      sessions: "needs_credentials",
      openSessions: ["id-tablet", "id-laptop"],
    });
    const { sessionsNeedCredentials, stepUpExplanation, sessionsEnded } = copy.result;
    expect(byID("removal-result-sessions")).toHaveTextContent(sessionsNeedCredentials);
    expect(screen.getByText(stepUpExplanation)).toBeOnTheScreen();
    mockEndSession
      .mockResolvedValueOnce({ ok: false, errorCode: "device_not_found" })
      .mockResolvedValueOnce({ ok: false, errorCode: "totp_replayed" })
      .mockResolvedValueOnce({ ok: true, removedCurrentDevice: false, preferences: null });
    await type("signed-devices-stepup-password", "made-up-password");
    await type("signed-devices-stepup-code", " 123456 ");
    await press("signed-devices-stepup-confirm");
    expect(await screen.findByTestId("signed-devices-stepup-error")).toBeOnTheScreen();
    expect(byID("removal-result-sessions")).toHaveTextContent(sessionsNeedCredentials);

    await type("signed-devices-stepup-password", "made-up-password");
    await type("signed-devices-stepup-code", "");
    await press("signed-devices-stepup-confirm");
    await waitFor(() =>
      expect(byID("removal-result-sessions")).toHaveTextContent(sessionsEnded),
    );
    expect(screen.queryByTestId("signed-devices-stepup-password")).toBeNull();
    const withCode = { currentPassword: "made-up-password", code: "123456" };
    expect(mockEndSession.mock.calls.map(([, , , deviceID, stepUp]) => [deviceID, stepUp])).toEqual(
      [
        ["id-tablet", withCode],
        ["id-laptop", withCode],
        ["id-laptop", { currentPassword: "made-up-password" }],
      ],
    );
  });

  it("does not call a sign-in ended that the server did not end", async () => {
    await openResult({ sessions: "needs_credentials", openSessions: ["id-tablet"] });
    mockEndSession.mockRejectedValueOnce(new Error("network"));
    await type("signed-devices-stepup-password", "made-up-password");
    await press("signed-devices-stepup-confirm");
    expect(await screen.findByTestId("signed-devices-message")).toBeOnTheScreen();
    expect(byID("removal-result-sessions")).toHaveTextContent(copy.result.sessionsNeedCredentials);
    await press("signed-devices-stepup-cancel");
    expect(byID("removal-result-ask-again")).toBeOnTheScreen();
  });

  it.each([
    ["network_failed", copy.failure.notConfirmed],
    ["sync_state_changed", copy.failure.changedMeanwhile],
    ["removes_this_device", copy.failure.thisDevice],
    ["device_list_full", copy.failure.listFull],
    ["generic", copy.failure.failed],
    ["device_removed", account.stateRun.errors.device_removed],
  ] as const)("says why a removal did not go through: %s", async (errorCode, message) => {
    mockRemove.mockResolvedValue({ ok: false, errorCode });
    await openList();
    await press("signed-device-remove-id-tablet");
    expect(await screen.findByTestId("signed-devices-message")).toHaveTextContent(escaped(message));
    expect(screen.queryByTestId("removal-result")).toBeNull();
    expect(mockRead).toHaveBeenCalledTimes(2);
  });

  it("offers a start-over only after a full list has refused, and again after no answer", async () => {
    const restart = getRestartCopy("en");
    mockRemove.mockResolvedValue({ ok: false, errorCode: "device_list_full" });
    mockRestart.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    await openList();
    await screen.findByTestId("signed-devices-add");
    expect(screen.queryByTestId("restart-offer")).toBeNull();
    await press("signed-device-remove-id-tablet");
    expect(await screen.findByTestId("restart-offer")).toHaveTextContent(
      escaped(restart.offer.listFull),
    );
    expect(screen.queryByTestId("signed-devices-add")).toBeNull();
    expect(mockRestart).not.toHaveBeenCalled();
    await press("restart-offer-start");
    await waitFor(() =>
      expect(screen.getByTestId("signed-devices-message")).toHaveTextContent(
        escaped(restart.failure.noAnswer),
      ),
    );
    expect(await screen.findByTestId("restart-offer")).toHaveTextContent(
      escaped(restart.offer.listFull),
    );
    // It stands in the list alone.
    await press("signed-devices-close");
    expect(screen.queryByTestId("restart-offer")).toBeNull();
  });

  it("says that a full list takes no device, and offers a start-over once that is asked", async () => {
    const { offer } = getRestartCopy("en");
    mockRead.mockResolvedValue(listWith({ isFull: true }));
    await openList();
    expect(await screen.findByTestId("signed-devices-add")).toHaveTextContent(
      escaped(copy.list.addFull),
    );
    expect(screen.queryByTestId("signed-devices-show-code")).toBeNull();
    expect(screen.queryByTestId("restart-offer")).toBeNull();
    await press("signed-devices-full");
    expect(screen.getAllByTestId("restart-offer")).toHaveLength(1);
    expect(byID("restart-offer")).toHaveTextContent(escaped(offer.listFull));
    expect(screen.queryByTestId("signed-devices-add")).toBeNull();
    expect(mockRestart).not.toHaveBeenCalled();
    // Read again, the list can be another one.
    mockRead.mockResolvedValue(listWith());
    await press("signed-devices-refresh");
    expect(await screen.findByTestId("signed-devices-show-code")).toBeOnTheScreen();
    expect(screen.queryByTestId("restart-offer")).toBeNull();
  });

  it.each([
    ["ended", []],
    ["needs_credentials", [copy.result.sessionsLeftOpen]],
    ["unknown", [copy.result.sessionsLeftOpen]],
  ] as const)("is told on the sync screen where the list was closed: %s", async (sessions, more) => {
    const removalFinished = getPhraseChangeCopy("en").result.removalFinished;
    const finish = holdRemoval(outcomeWith({ sessions, removed: [nameOf(LAPTOP)] }));
    await openList();
    await press("signed-device-remove-id-tablet");
    await press("removal-reading-cancel");
    await press("signed-devices-close");
    expect(screen.queryByText(escaped(removalFinished))).toBeNull();
    await finish();
    const said = [removalFinished, copy.result.openEverywhere, ...more].join(" ");
    expect(await screen.findByText(said)).toBeOnTheScreen();
    expect(screen.queryByTestId("removal-result")).toBeNull();
    // A banner about a success goes away by itself. This one leaves something to do.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
    });
    expect(screen.getByText(said)).toBeOnTheScreen();
  });

  it("does not say that nothing happened when the run throws", async () => {
    mockRemove.mockRejectedValue(new Error("keychain"));
    await openList();
    await press("signed-device-remove-id-tablet");
    expect(await screen.findByTestId("signed-devices-message")).toHaveTextContent(
      escaped(copy.failure.failed),
    );
  });
});

describe("a phrase that a removed device had set", () => {
  beforeEach(() => {
    mockRead.mockResolvedValue(listWith({ hasOpenPhrase: true }));
  });

  it("stays a point until the person types it and says it is theirs", async () => {
    await openList();
    expect(await screen.findByTestId("signed-devices-open-phrase")).toHaveTextContent(
      escaped(copy.openPhrase.body),
    );
    expect(byID("signed-devices-open-phrase-yes")).not.toBeChecked();
    expect(byID("signed-devices-open-phrase-no")).not.toBeChecked();
    expect(screen.queryByTestId("signed-devices-open-phrase-input")).toBeNull();
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => undefined);
    await press("signed-devices-open-phrase-no");
    expect(byID("signed-devices-open-phrase-not-own")).toHaveTextContent(copy.result.openPhrase);
    expect(byID("signed-devices-open-phrase-not-own")).toHaveProp("role", "status");
    expect(announce).toHaveBeenLastCalledWith(copy.result.openPhrase);
    announce.mockRestore();
    expect(screen.queryByTestId("signed-devices-open-phrase-submit")).toBeNull();

    await press("signed-devices-open-phrase-yes");
    expect(byID("signed-devices-open-phrase-yes")).toBeChecked();
    expect(screen.queryByTestId("signed-devices-open-phrase-not-own")).toBeNull();
    expect(byID("signed-devices-open-phrase-submit")).toBeDisabled();
    await type("signed-devices-open-phrase-input", "  ");
    expect(byID("signed-devices-open-phrase-submit")).toBeDisabled();
    await type("signed-devices-open-phrase-input", PHRASE);
    mockAnswerPhrase.mockResolvedValue({ ok: true });
    mockRead.mockResolvedValue(listWith());
    await press("signed-devices-open-phrase-submit");
    expect(await screen.findByTestId("signed-devices-phrase-settled")).toHaveTextContent(
      escaped(copy.openPhrase.settled),
    );
    expect(screen.queryByTestId("signed-devices-open-phrase")).toBeNull();
    expect(mockAnswerPhrase.mock.calls[0]![0]).toMatchObject({
      recoveryPhrase: PHRASE,
      setItMyself: true,
    });
  });

  it("no longer calls it open below a removal once it is answered for", async () => {
    mockRemove.mockResolvedValue(outcomeWith({ hasOpenPhrase: true }));
    await openList();
    await press("signed-device-remove-id-tablet");
    await screen.findByTestId("removal-result-open-phrase");
    await press("signed-devices-open-phrase-yes");
    await type("signed-devices-open-phrase-input", PHRASE);
    mockAnswerPhrase.mockResolvedValue({ ok: true });
    mockRead.mockResolvedValue(listWith());
    await press("signed-devices-open-phrase-submit");
    await screen.findByTestId("signed-devices-phrase-settled");
    expect(screen.queryByTestId("removal-result-open-phrase")).toBeNull();
    expect(byID("removal-result")).toBeOnTheScreen();
  });

  it.each([
    ["phrase_wrong", copy.question.problems.phrase_wrong],
    ["phrase_not_own", copy.question.problems.phrase_not_own],
    ["generic", copy.openPhrase.failed],
    ["network_failed", account.errors.networkFailed],
  ] as const)("says why it stays: %s", async (errorCode, message) => {
    mockAnswerPhrase.mockResolvedValue({ ok: false, errorCode });
    await openList();
    await press("signed-devices-open-phrase-yes");
    await type("signed-devices-open-phrase-input", PHRASE);
    await press("signed-devices-open-phrase-submit");
    expect(await screen.findByTestId("signed-devices-open-phrase-error")).toHaveTextContent(
      escaped(message),
    );
    expect(byID("signed-devices-open-phrase-input")).toHaveProp("value", PHRASE);
    await type("signed-devices-open-phrase-input", `${PHRASE} `);
    expect(screen.queryByTestId("signed-devices-open-phrase-error")).toBeNull();
  });

  it.each(refusedChecks)("sends no phrase after the device check %j", async (challenge, message) => {
    mockChallenge.mockResolvedValue(challenge);
    await openList();
    await press("signed-devices-open-phrase-yes");
    await type("signed-devices-open-phrase-input", PHRASE);
    await press("signed-devices-open-phrase-submit");
    await waitFor(() =>
      expect(mockChallenge).toHaveBeenCalledWith(
        copy.openPhrase.deviceAuthPrompt,
        PHRASE_KEY_CHALLENGE,
      ),
    );
    if (message) {
      expect(await screen.findByTestId("signed-devices-open-phrase-error")).toHaveTextContent(
        escaped(message),
      );
    } else {
      expect(screen.queryByTestId("signed-devices-open-phrase-error")).toBeNull();
    }
    expect(mockAnswerPhrase).not.toHaveBeenCalled();
  });

  it.each(["throws", "is left"])("sends no phrase when the device check %s", async (how) => {
    mockChallenge.mockImplementation(async () => {
      if (how === "throws") {
        throw new Error("no answer");
      }
      mockLeave.forEach((leave) => leave());
      return { ok: true };
    });
    await openList();
    await press("signed-devices-open-phrase-yes");
    await type("signed-devices-open-phrase-input", PHRASE);
    await press("signed-devices-open-phrase-submit");
    if (how === "throws") {
      expect(await screen.findByTestId("signed-devices-open-phrase-error")).toHaveTextContent(
        escaped(copy.openPhrase.failed),
      );
    } else {
      await waitFor(() =>
        expect(screen.queryByTestId("signed-devices-open-phrase-input")).toBeNull(),
      );
    }
    expect(mockAnswerPhrase).not.toHaveBeenCalled();
  });

  it("forgets the typed phrase when the screen is left", async () => {
    await openList();
    await press("signed-devices-open-phrase-yes");
    await type("signed-devices-open-phrase-input", PHRASE);
    await act(async () => mockLeave.forEach((leave) => leave()));
    expect(screen.queryByTestId("signed-devices-open-phrase-input")).toBeNull();
    await press("signed-devices-open-phrase-yes");
    expect(byID("signed-devices-open-phrase-input")).toHaveProp("value", "");
  });
});

describe("the key by which the phrase opens the backup", () => {
  const RETURNED = listWith({ hasReturnedPackage: true });

  it("can be sent from this device below the list", async () => {
    mockSendKey.mockResolvedValue({ ok: true });
    await openList();
    const card = await screen.findByTestId("signed-devices-phrase-key");
    expect(card).toHaveTextContent(escaped(copy.phraseKey.title));
    expect(card).toHaveTextContent(escaped(copy.phraseKey.body));
    expect(screen.queryByTestId("signed-devices-returned-key")).toBeNull();
    expect(screen.queryByTestId("signed-devices-key-sent")).toBeNull();
    expect(mockSendKey).not.toHaveBeenCalled();

    await press("signed-devices-send-key");
    expect(await screen.findByTestId("signed-devices-key-sent")).toHaveTextContent(
      escaped(copy.phraseKey.sent),
    );
    expect(mockSendKey).toHaveBeenCalledTimes(1);
    expect(mockRead).toHaveBeenCalledTimes(2);
    await press("signed-devices-refresh");
    await waitFor(() => expect(screen.queryByTestId("signed-devices-key-sent")).toBeNull());
  });

  it("cannot be sent without a key that fits, or for a list last seen", async () => {
    mockRead.mockResolvedValue(listWith({ canSendPackage: false }));
    await openList();
    await screen.findByTestId("signed-devices-list");
    expect(screen.queryByTestId("signed-devices-send-key")).toBeNull();
  });

  it("says that an earlier one is back, also on the sync screen, until it is sent", async () => {
    mockRead.mockResolvedValue(RETURNED);
    await openList();
    const card = await screen.findByTestId("signed-devices-returned-key");
    expect(card).toHaveTextContent(escaped(copy.phraseKey.returnedTitle));
    expect(card).toHaveTextContent(escaped(copy.phraseKey.returnedBody));
    expect(screen.queryByTestId("signed-devices-phrase-key")).toBeNull();
    expect(mockSendKey).not.toHaveBeenCalled();
    // A read that could not look takes nothing back.
    mockRead.mockResolvedValue(listWith({ hasReturnedPackage: null }));
    await press("signed-devices-refresh");
    expect(await screen.findByTestId("signed-devices-returned-key")).toBeOnTheScreen();
    await press("signed-devices-close");
    expect(byID("backup-sync-returned-key")).toHaveTextContent(escaped(copy.phraseKey.notice));

    await press("backup-sync-signed-devices-button");
    mockSendKey.mockResolvedValue({ ok: true });
    mockRead.mockResolvedValue(listWith());
    await press("signed-devices-send-key");
    expect(await screen.findByTestId("signed-devices-key-sent")).toBeOnTheScreen();
    expect(screen.queryByTestId("signed-devices-returned-key")).toBeNull();
    await press("signed-devices-close");
    expect(screen.queryByTestId("backup-sync-returned-key")).toBeNull();
  });

  it.each([
    [
      "an old server",
      async () => ({ ok: false, errorCode: "package_not_supported" }),
      copy.phraseKey.notSupported,
    ],
    ["no reason", async () => ({ ok: false, errorCode: "generic" }), copy.phraseKey.failed],
    ["a throw", async () => Promise.reject(new Error("keychain")), copy.phraseKey.failed],
    [
      "a list that moved",
      async () => ({ ok: false, errorCode: "sync_state_changed" }),
      account.stateRun.errors.sync_state_changed,
    ],
  ])("says why it was not sent: %s", async (_name, send, message) => {
    mockRead.mockResolvedValue(RETURNED);
    mockSendKey.mockImplementationOnce(send as never);
    await openList();
    await press("signed-devices-send-key");
    expect(await screen.findByTestId("signed-devices-message")).toHaveTextContent(
      escaped(message),
    );
    expect(screen.queryByTestId("signed-devices-key-sent")).toBeNull();
    expect(byID("signed-devices-returned-key")).toBeOnTheScreen();

    mockSendKey.mockResolvedValue({ ok: true });
    await press("signed-devices-send-key");
    expect(await screen.findByTestId("signed-devices-key-sent")).toBeOnTheScreen();
    expect(screen.queryByTestId("signed-devices-message")).toBeNull();
  });

  it("is told on the sync screen after a restore that found it", async () => {
    mockRestore.mockImplementation(async (_storage, _secrets, state) => ({
      ok: true,
      state,
      entriesLeftOut: 0,
      hasReturnedPackage: true,
    }));
    const device = createDevice();
    await render(
      <BackupSyncScreen now={NOW} storage={device.storage} syncSecretStore={device.secretStore} />,
    );
    await screen.findByTestId("backup-sync-signed-devices-button");
    expect(screen.queryByTestId("backup-sync-returned-key")).toBeNull();
    await press("settings-sync-restore-button");
    expect(await screen.findByTestId("backup-sync-returned-key")).toHaveTextContent(
      escaped(copy.phraseKey.notice),
    );
    expect(mockSendKey).not.toHaveBeenCalled();
  });
});

it("is offered under the devices that a join has left, and takes each off there", async () => {
  mockRestore.mockResolvedValue({ ok: false, errorCode: "device_not_joined" });
  mockAdopt.mockImplementation(
    async (_storage, _secrets, state) =>
      ({
        ok: true,
        state,
        joinedAccount: {
          stillListed: [nameOf(TABLET), nameOf(LAPTOP)],
          entriesLeftOut: 0,
          hasOtherBackup: true,
        },
      }) as never,
  );
  mockRemove.mockResolvedValue(outcomeWith({ usedOwnDiary: true }));
  const device = createDevice();
  await render(
    <BackupSyncScreen now={NOW} storage={device.storage} syncSecretStore={device.secretStore} />,
  );
  await press("settings-sync-restore-button");
  await type("sync-current-phrase-input", PHRASE);
  await press("sync-current-phrase-submit");
  expect(await screen.findByTestId("join-result-open-list")).toHaveTextContent(copy.afterJoin);
  await press("join-result-open-list");
  await press("signed-device-remove-id-tablet");
  await screen.findByTestId("removal-result");
  await press("signed-devices-close");
  expect(byID("join-result-still-listed")).not.toHaveTextContent(/Old tablet/);
  expect(byID("join-result-still-listed")).toHaveTextContent(/No name/);
  // The diary here has become the account's backup.
  expect(screen.queryByTestId("join-result-other-backup")).toBeNull();
});

it("with the switch off there is no way to the list, and the sign-ins are where they were", async () => {
  mockSwitch.on = false;
  const device = createDevice();
  const view = await render(
    <BackupSyncScreen now={NOW} storage={device.storage} syncSecretStore={device.secretStore} />,
  );
  await press("backup-sync-advanced-toggle");
  expect(await screen.findByTestId("settings-sync-devices-section")).toBeOnTheScreen();
  expect(screen.queryByTestId("backup-sync-signed-devices-button")).toBeNull();
  const tree = JSON.stringify(view.toJSON());
  expect(tree).not.toMatch(/signed-device|removal-/);
  for (const text of [copy.openLabel, copy.openHint, ...Object.values(copy.phraseKey)]) {
    expect(tree).not.toContain(text);
  }
  expect(mockRead).not.toHaveBeenCalled();
  expect(mockSendKey).not.toHaveBeenCalled();
});
