import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { getJoinAccountCopy } from "../../i18n/join-account-copy";
import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";
import * as screenService from "../../services/backup-sync-screen-service";
import { DATA_SHARING_CONSENT_REVISION } from "../../services/data-sharing-consent-service";
import { buildSettingsViewData } from "../../services/settings-view-service";
import * as clientService from "../../sync/sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "../../sync/sync-contract";
import { bindSessionToken } from "../../sync/sync-session-token";
import type { AskToJoin, JoinedAccount, JoinQuestion } from "../../sync/sync-state-join-run";
import { createSyncSecretsRecord } from "../../security/sync-crypto";
import { createSettingsStorageMock } from "../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { openConfirmation } from "../confirm/open-confirmation";
import { BackupSyncScreen } from "./BackupSyncScreen";

const mockUseEffect = React.useEffect;
// One object: the screen loads again for a new one.
const mockRouter = { dismissTo: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockSwitch = { on: true };
const mockGuard: { back: (() => void) | null } = { back: null };

jest.mock("../../sync/protocol-v2-switch", () => ({
  get PROTOCOL_V2_ENABLED() {
    return mockSwitch.on;
  },
}));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    mockUseEffect(effect, [effect]);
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
// The runs behind the screen have tests of their own. Here they only ask and answer.
jest.mock("../../services/backup-sync-screen-service", () => ({
  ...jest.requireActual("../../services/backup-sync-screen-service"),
  adoptBackupSyncRecoveryPhrase: jest.fn(),
  recoverBackupSyncAccess: jest.fn(),
  restoreBackupSyncSnapshot: jest.fn(),
}));

jest.setTimeout(60_000);

const NOW = new Date("2026-12-26T10:00:00.000Z");
const HOME = "https://192.168.1.20:8080";
const PHRASE = "made-up phrase of the account";
const copy = getJoinAccountCopy("en");
const { account } = buildSettingsViewData(NOW, "en");
const mockAdopt = jest.mocked(screenService.adoptBackupSyncRecoveryPhrase);
const mockRecover = jest.mocked(screenService.recoverBackupSyncAccess);
const mockRestore = jest.mocked(screenService.restoreBackupSyncSnapshot);
const mockReadCode = jest.spyOn(clientService, "readSyncDeviceCode");

const PHONE = { deviceID: "id-phone", name: "Old phone" };
const TABLET = { deviceID: "id-tablet", name: null };
const QUESTION: JoinQuestion = {
  devices: [PHONE, TABLET],
  diary: "replaced",
  leavesOldPlace: true,
  waitingLeavesOut: null,
  readCode: (text) =>
    text === "phone-code"
      ? { ok: true, deviceID: PHONE.deviceID }
      : { ok: false, reason: "mistyped" },
  problem: null,
};

function createDevice(isSignedIn = true) {
  const consent = { revision: DATA_SHARING_CONSENT_REVISION, givenAt: NOW.toISOString() };
  const preferences: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted",
    endpointInput: HOME,
    normalizedEndpoint: HOME,
    deviceLabel: "Pixel 7",
    preparedAt: NOW.toISOString(),
    ...(isSignedIn ? { setupStatus: "connected" as const, accountId: "account-a" } : {}),
    dataSharingConsent: { managed_sync: consent, self_hosted_sync: consent },
  };
  const { record } = createSyncSecretsRecord("Pixel 7", NOW);
  return {
    storage: createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn(async () => preferences),
    }),
    secretStore: createSyncSecretStoreMock(
      isSignedIn ? { ...record, ...bindSessionToken("made-up-session", HOME) } : null,
    ),
  };
}
type Device = ReturnType<typeof createDevice>;

const open = (device: Device = createDevice()) =>
  render(
    <BackupSyncScreen now={NOW} storage={device.storage} syncSecretStore={device.secretStore} />,
  );
const press = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));
const textOf = (testID: string) => screen.getByTestId(testID);

/** A restore was refused, and the phrase was entered below the message. */
async function enterPhrase() {
  mockRestore.mockResolvedValue({ ok: false, errorCode: "device_not_joined" });
  await press("settings-sync-restore-button");
  await fireEvent.changeText(await screen.findByTestId("sync-current-phrase-input"), PHRASE);
  await press("sync-current-phrase-submit");
}

/** The run asks, and ends the way it was told to after a yes. */
function adoptAsks(
  end: (loaded: Parameters<typeof mockAdopt>[2]) => Awaited<ReturnType<typeof mockAdopt>>,
  question = QUESTION,
) {
  const answers: Awaited<ReturnType<AskToJoin>>[] = [];
  mockAdopt.mockImplementation(async (_storage, _secrets, state, _phrase, _open, _guard, join) => {
    const answer = await join!.askToJoin!(question);
    answers.push(answer);
    return answer ? end(state) : { ok: false, errorCode: "join_declined" };
  });
  return answers;
}
const joinedWith = (change: Partial<JoinedAccount> = {}) => ({
  joinedAccount: {
    stillListed: [],
    entriesLeftOut: 0,
    hasOtherBackup: false,
    leftSessions: { sessions: "ended" as const, openSessions: [] },
    ...change,
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockSwitch.on = true;
  jest.mocked(openConfirmation).mockResolvedValue(true);
  jest.mocked(requestSensitiveActionChallenge).mockResolvedValue({ ok: true });
});

describe("the question on the phone of a signed-in account", () => {
  it("says what is lost, names the device of a code, and joins after the yes", async () => {
    const answers = adoptAsks((state) => ({ ok: true, state, ...joinedWith() }) as never);
    await open();
    await enterPhrase();

    expect(await screen.findByText(copy.titleReplaced)).toBeOnTheScreen();
    expect(textOf("join-account-diary")).toHaveTextContent(copy.diary.replaced);
    expect(textOf("join-account-leaves-out")).toHaveTextContent(copy.leavesOut);
    expect(textOf("join-account-leaves-old-place")).toHaveTextContent(copy.leavesOldPlace);
    // The flow is there, and nobody sees or reaches it.
    expect(screen.queryByTestId("settings-sync-restore-button")).toBeNull();
    expect(screen.getByTestId("join-account-codes")).toHaveTextContent(
      new RegExp(copy.ownCode.openLabel),
    );

    await fireEvent.changeText(textOf("join-account-code-0"), "phone-co");
    expect(textOf("join-account-code-message-0")).toHaveTextContent(copy.problems.mistyped);
    expect(textOf("join-account-continue")).toBeDisabled();
    await fireEvent.changeText(textOf("join-account-code-0"), "phone-code");
    expect(textOf("join-account-code-message-0")).toHaveTextContent(
      copy.codeKeeps.replace("%d", "1"),
    );
    expect(textOf("join-account-device-id-phone")).toHaveTextContent(/Old phone.*Stays/);
    expect(textOf("join-account-device-id-tablet")).toHaveTextContent(/No name.*Will be left out/);

    await press("join-account-continue");
    await waitFor(() => expect(answers).toEqual([{ keepCodes: ["phone-code"] }]));
    expect(await screen.findByText(copy.joined.status)).toBeOnTheScreen();
    expect(screen.queryByTestId("sync-current-phrase")).toBeNull();
    expect(screen.queryByTestId("join-account-continue")).toBeNull();
  });

  it.each([
    ["Cancel", () => press("join-account-cancel")],
    ["Back", () => act(async () => mockGuard.back!())],
  ])("goes back to the phrase as it was typed with %s", async (_name, leave) => {
    const answers = adoptAsks(() => ({ ok: true }));
    await open();
    await enterPhrase();
    await screen.findByTestId("join-account-continue");
    await leave();
    await waitFor(() => expect(answers).toEqual([null]));
    expect(await screen.findByTestId("sync-current-phrase-error")).toHaveTextContent(
      account.stateRun.errors.join_declined,
    );
    expect(textOf("sync-current-phrase-input")).toHaveProp("value", PHRASE);
    expect(openConfirmation).toHaveBeenCalledTimes(1);
  });

  it("speaks what a code or the phrase was refused for, never what was typed", async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => undefined);
    announce.mockClear();
    const timesSpoken = (message: string) =>
      announce.mock.calls.filter(([text]) => text === message).length;
    try {
      adoptAsks(() => ({ ok: true }));
      await open();
      await enterPhrase();
      await screen.findByTestId("join-account-code-0");
      const type = (index: number, text: string) =>
        fireEvent.changeText(textOf(`join-account-code-${index}`), text);
      const keeps = "This is the code of device 1. It stays.";

      await type(0, "phone-co");
      await type(0, "phone-cod");
      expect(timesSpoken(copy.problems.mistyped)).toBe(1);
      expect(textOf("join-account-code-message-0")).toHaveProp("role", "alert");
      await type(0, "phone-code");
      expect(timesSpoken(keeps)).toBe(1);
      expect(textOf("join-account-code-message-0")).toHaveProp("role", "status");
      await type(0, "phone-co");
      expect(timesSpoken(copy.problems.mistyped)).toBe(2);
      // One edit can change what two fields say.
      await type(0, "phone-code");
      await type(1, "phone-code");
      await type(0, "phone-co");
      expect(timesSpoken(`${copy.problems.mistyped} ${keeps}`)).toBe(1);

      await press("join-account-cancel");
      const declined = account.stateRun.errors.join_declined;
      expect(await screen.findByTestId("sync-current-phrase-error")).toHaveProp("role", "alert");
      expect(timesSpoken(declined)).toBe(1);

      mockAdopt.mockResolvedValue({ ok: false, errorCode: "join_declined" });
      await press("sync-current-phrase-submit");
      await waitFor(() => expect(timesSpoken(declined)).toBe(2));

      const all = JSON.stringify(announce.mock.calls);
      expect(all).not.toContain("phone-co");
      expect(all).not.toContain(PHRASE);
    } finally {
      announce.mockRestore();
    }
  });

  it("holds the question back while an earlier attempt leaves out others", async () => {
    adoptAsks(() => ({ ok: true }), { ...QUESTION, waitingLeavesOut: [TABLET] });
    await open();
    await enterPhrase();
    expect(await screen.findByTestId("join-account-waiting")).toHaveTextContent(/Device 2/);
    expect(textOf("join-account-continue")).toBeDisabled();
    await fireEvent.changeText(textOf("join-account-code-0"), "phone-code");
    expect(textOf("join-account-continue")).toBeEnabled();
  });

  it("says why it asks again, and what a device check that failed has left", async () => {
    adoptAsks(() => ({ ok: true }), {
      ...QUESTION,
      devices: [PHONE],
      diary: "kept",
      problem: "list_changed",
      waitingLeavesOut: [],
    });
    await open();
    await enterPhrase();
    jest.mocked(requestSensitiveActionChallenge).mockResolvedValue({ ok: false, reason: "failed" });
    expect(await screen.findByText(copy.problems.list_changed)).toBeOnTheScreen();
    expect(screen.getByText(copy.title)).toBeOnTheScreen();
    expect(textOf("join-account-diary")).toHaveTextContent(copy.diary.kept);
    expect(textOf("join-account-waiting")).toHaveTextContent(copy.waitingLeavesOutNobody);
    await fireEvent.changeText(textOf("join-account-code-0"), "phone-code");
    await press("join-account-continue");
    expect(await screen.findByText(account.errors.deviceAuthFailed)).toBeOnTheScreen();
    expect(textOf("join-account-code-0")).toHaveProp("value", "phone-code");
  });

  it("says how many entries did not come along, and nothing else", async () => {
    adoptAsks((state) => ({ ok: true, state, ...joinedWith({ entriesLeftOut: 3 }) }) as never);
    await open();
    await enterPhrase();
    await press("join-account-continue");
    expect(await screen.findByTestId("join-result-left-out")).toHaveTextContent(/3/);
    expect(screen.queryByTestId("join-result-still-listed")).toBeNull();
    expect(screen.queryByTestId("join-result-other-backup")).toBeNull();
  });

  it("offers the phrase again after a join that stopped, and shows the new state", async () => {
    adoptAsks((state) => ({ ok: false, errorCode: "join_unfinished_diary_taken", state }) as never);
    await open();
    await enterPhrase();
    await press("join-account-continue");
    expect(
      await screen.findByText(account.stateRun.errors.join_unfinished_diary_taken),
    ).toBeOnTheScreen();
    expect(textOf("sync-current-phrase")).toHaveTextContent(new RegExp(copy.phraseHint.slice(0, 40)));
  });

  it("names the devices that are still listed, and offers the other backup", async () => {
    adoptAsks(
      (state) =>
        ({ ok: true, state, ...joinedWith({ stillListed: [PHONE], hasOtherBackup: true }) }) as never,
    );
    await open();
    await enterPhrase();
    await press("join-account-continue");
    expect(await screen.findByTestId("join-result-still-listed")).toHaveTextContent(/Old phone/);
    mockRestore.mockClear();
    await press("join-result-restore");
    await waitFor(() => expect(mockRestore).toHaveBeenCalledTimes(1));
    await press("join-result-done");
    expect(screen.queryByTestId("join-result")).toBeNull();
  });
});

it("asks a phone that recovers with the password too", async () => {
  let answer: Awaited<ReturnType<AskToJoin>> | undefined;
  mockRecover.mockImplementation(async (...given) => {
    answer = await given[7]!.askToJoin!({ ...QUESTION, leavesOldPlace: false });
    return { ok: false, errorCode: "join_declined" };
  });
  await open(createDevice(false));
  await press("settings-sync-account-pane-restore");
  await fireEvent.changeText(await screen.findByTestId("settings-sync-recovery-input"), PHRASE);
  await press("settings-sync-recover-button");
  expect(await screen.findByTestId("join-account-diary")).toBeOnTheScreen();
  expect(screen.queryByTestId("join-account-leaves-old-place")).toBeNull();
  await press("join-account-cancel");
  await waitFor(() => expect(answer).toBeNull());
  expect(await screen.findByTestId("settings-sync-account-error-banner")).toHaveTextContent(
    new RegExp(account.stateRun.errors.join_declined),
  );
  expect(textOf("settings-sync-recovery-input")).toHaveProp("value", PHRASE);
});

describe("the code of this device", () => {
  const CODE = "0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV";

  it("is shown on a screen of its own, a new one each time, and cannot be copied", async () => {
    mockReadCode.mockResolvedValue({ ok: true, code: CODE, isCurrentList: true });
    await open();
    await press("backup-sync-own-code-button");
    const value = await screen.findByTestId("own-code-value");
    expect(value).toHaveTextContent(CODE);
    expect(value).toHaveProp("selectable", false);
    expect(value).toHaveProp("accessibilityLabel", expect.stringMatching(/^0 1 2 3, 4 5 6 7, /));
    expect(screen.getByText(copy.ownCode.ownHands)).toBeOnTheScreen();
    expect(screen.getByText(copy.ownCode.noPassword)).toBeOnTheScreen();
    expect(screen.queryByTestId("own-code-earlier-list")).toBeNull();

    mockReadCode.mockResolvedValue({ ok: true, code: `Z${CODE.slice(1)}`, isCurrentList: false });
    await press("own-code-again");
    expect(await screen.findByTestId("own-code-earlier-list")).toBeOnTheScreen();
    expect(textOf("own-code-value")).toHaveTextContent(`Z${CODE.slice(1)}`);

    await act(async () => mockGuard.back!());
    expect(screen.queryByTestId("own-code-value")).toBeNull();
    expect(textOf("backup-sync-own-code-button")).toBeOnTheScreen();
  });

  it.each([
    [{ errorCode: "device_not_listed" }, copy.ownCode.notListed],
    [{ errorCode: "device_change_waiting" }, copy.ownCode.changeWaiting],
    [{ errorCode: "generic" }, copy.ownCode.failed],
    [{ errorCode: "network_failed" }, account.errors.networkFailed],
  ] as const)("says why there is none: %j", async (refusal, message) => {
    mockReadCode.mockResolvedValue({ ok: false, ...refusal });
    await open();
    await press("backup-sync-own-code-button");
    expect(await screen.findByTestId("own-code-error")).toHaveTextContent(new RegExp(escaped(message)));
    await press("own-code-close");
    expect(screen.queryByTestId("own-code-error")).toBeNull();
  });

  it("says so when the read throws", async () => {
    mockReadCode.mockRejectedValue(new Error("keychain"));
    await open();
    await press("backup-sync-own-code-button");
    expect(await screen.findByText(copy.ownCode.failed)).toBeOnTheScreen();
  });

  it("does not come back to a screen that was closed while it was read", async () => {
    let finish: () => void = () => {};
    mockReadCode.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, code: CODE, isCurrentList: true });
        }),
    );
    await open();
    await press("backup-sync-own-code-button");
    await screen.findByTestId("own-code-reading");
    const isWanted = mockReadCode.mock.calls[0]![3]!.isScreenOpen!;
    expect(isWanted()).toBe(true);
    await press("own-code-close");
    expect(isWanted()).toBe(false);
    await act(async () => finish());
    expect(screen.queryByTestId("own-code-value")).toBeNull();
  });

  it("is not offered to a phone that is not signed in", async () => {
    await open(createDevice(false));
    await screen.findByTestId("settings-sync-section");
    expect(screen.queryByTestId("backup-sync-own-code-button")).toBeNull();
  });
});

describe("with the switch off", () => {
  it("the screen is the one it was: the same tree, without the way to a code", async () => {
    const readTree = async () => {
      const view = await open();
      await screen.findByTestId("settings-sync-restore-button");
      const tree = JSON.stringify(view.toJSON());
      const hasCode = screen.queryByTestId("backup-sync-own-code-button") !== null;
      await view.unmount();
      return { tree, hasCode };
    };
    const on = await readTree();
    mockSwitch.on = false;
    const off = await readTree();
    expect(on.hasCode).toBe(true);
    expect(off.hasCode).toBe(false);
    for (const text of [copy.ownCode.openLabel, copy.ownCode.openHint]) {
      expect(on.tree).toContain(text);
      expect(off.tree).not.toContain(text);
    }
    expect(off.tree).not.toMatch(/join-|own-code/);
  });

  it("no code is read, whoever asks", async () => {
    mockSwitch.on = false;
    const { storage, secretStore } = createDevice();
    await expect(
      screenService.readBackupSyncDeviceCode(storage, secretStore, {} as never, () => true),
    ).resolves.toEqual({ ok: false, errorCode: "sync_not_available_yet" });
    expect(mockReadCode).not.toHaveBeenCalled();
  });
});

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
