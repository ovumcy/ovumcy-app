import { act, renderHook } from "@testing-library/react-native";

import { getRestartCopy } from "../../../i18n/restart-copy";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import * as screenService from "../../../services/backup-sync-screen-service";
import type { RemovalAnswer, RemovalQuestion } from "../../../sync/sync-state-removal-question";
import type {
  StateDevicesResult,
  StatePhraseChangeResult,
  StateRemovalResult,
} from "../../../sync/sync-state-remove-run";
import type { StateRestartResult } from "../../../sync/sync-state-restart-run";
import {
  createBackupSyncSessionCoreMock,
  createLoadedSettingsStateFixture,
} from "../../../test/create-backup-sync-session-core-mock";
import { openConfirmation } from "../../confirm/open-confirmation";
import type { BackupSyncJoin } from "./useBackupSyncJoin";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";
import { useBackupSyncSignedDevices } from "./useBackupSyncSignedDevices";

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));
jest.mock("../../confirm/open-confirmation", () => ({ openConfirmation: jest.fn() }));
jest.mock("../../../security/sensitive-action-auth", () => ({
  requestSensitiveActionChallenge: jest.fn(),
}));

// What the screens show is in BackupSyncScreen.devices.test.tsx. Here are two presses at
// once, answers that come too late, and an account that is no longer signed in.
const mockOffers = jest.spyOn(screenService, "offersBackupSyncDeviceCode");
const mockConfirm = jest.mocked(openConfirmation);
const mockChallenge = jest.mocked(requestSensitiveActionChallenge);
const devices = {
  read: jest.fn(),
  remove: jest.fn(),
  answerForPhrase: jest.fn(),
  sendPhraseKey: jest.fn(),
  endSession: jest.fn(),
  hasEntries: jest.fn(),
  changePhrase: jest.fn(),
  restart: jest.fn(),
  makeFirstPhrase: jest.fn(),
  keepPhraseNewsTold: jest.fn(),
};
const mockLocalNews = jest.spyOn(screenService, "readBackupSyncPhraseNews");
jest
  .spyOn(screenService, "openBackupSyncSignedDevices")
  .mockReturnValue(devices as unknown as screenService.BackupSyncSignedDevices);

const TABLET = {
  deviceID: "id-tablet",
  name: "Tablet",
  isThisDevice: false,
  letIn: { by: null, how: "with_first_phrase" as const },
};
const LIST: StateDevicesResult = {
  ok: true,
  devices: [TABLET],
  hasOpenPhrase: true,
  wrongKeyFrom: null,
  waitingRemoval: [],
  phraseNews: null,
  hasReturnedPackage: true,
  canSendPackage: true,
  isFull: false,
  isCurrentList: true,
};
const REMOVED: Extract<StateRemovalResult, { ok: true }> = {
  ok: true,
  status: "removed",
  removed: [{ deviceID: TABLET.deviceID, name: TABLET.name }],
  sessions: "needs_credentials",
  openSessions: [TABLET.deviceID],
  hasOpenPhrase: true,
  usedOwnDiary: false,
  hasOtherBackup: false,
  newPhrase: null,
  phraseNews: null,
};
const QUESTION: RemovalQuestion & { news: null } = {
  device: TABLET,
  devices: [TABLET],
  letIn: [],
  phrase: null,
  canChangeNow: false,
  news: null,
  problem: null,
};
const join = {
  isScreenOpen: () => true,
  settleStillListed: jest.fn(),
  settleOtherBackup: jest.fn(),
  dismissJoinedAccount: jest.fn(),
} as Partial<BackupSyncJoin> as BackupSyncJoin;

function held<T>() {
  let finish: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => {
    finish = resolve;
  });
  return { promise, finish: (value: T) => act(async () => finish(value)) };
}

async function openList(overrides: Partial<BackupSyncSessionCore> = {}) {
  const core = createBackupSyncSessionCoreMock({
    state: createLoadedSettingsStateFixture(),
    ...overrides,
  });
  jest.mocked(core.ensureDataSharingConsent).mockResolvedValue(true);
  const hook = await renderHook(() => useBackupSyncSignedDevices(core, join));
  await act(() => hook.result.current.open());
  return hook;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOffers.mockReturnValue(true);
  mockConfirm.mockResolvedValue(true);
  mockChallenge.mockResolvedValue({ ok: true });
  mockLocalNews.mockResolvedValue(null);
  devices.read.mockResolvedValue(LIST);
  devices.remove.mockResolvedValue(REMOVED);
});

it("offers and does nothing before the stored state is there", async () => {
  const { result } = await openList({ state: null });
  expect(result.current.isOffered).toBe(false);
  await act(() => result.current.remove(TABLET.deviceID));
  expect(result.current.view).toBeNull();
  expect(devices.read).not.toHaveBeenCalled();
  expect(devices.remove).not.toHaveBeenCalled();
});

it("closes with the sign-in, and takes the typed phrase with it", async () => {
  const { result, rerender } = await openList();
  await act(async () =>
    result.current.handleChangePhraseForm({ setItMyself: true, typedPhrase: "made-up phrase" }),
  );
  mockOffers.mockReturnValue(false);
  await rerender(undefined);
  expect(result.current).toMatchObject({
    view: null,
    outcome: null,
    phraseForm: { setItMyself: null, typedPhrase: "" },
  });
});

it("does not tell the next account that its phrase was checked", async () => {
  devices.answerForPhrase.mockResolvedValue({ ok: true });
  const { result, rerender } = await openList();
  await act(async () =>
    result.current.handleChangePhraseForm({ setItMyself: true, typedPhrase: "made-up phrase" }),
  );
  await act(() => result.current.handleSubmitOpenPhrase());
  expect(result.current.phraseSettled).toBe(true);
  mockOffers.mockReturnValue(false);
  await rerender(undefined);
  mockOffers.mockReturnValue(true);
  await rerender(undefined);
  await act(() => result.current.open());
  expect(result.current.view).toMatchObject({ status: "shown" });
  expect(result.current.phraseSettled).toBe(false);
});

it.each(["a removal", "a list"])("shows the next account nothing of %s on its way", async (what) => {
  const removal = held<StateRemovalResult>();
  const reading = held<StateDevicesResult>();
  devices.remove.mockReturnValue(removal.promise);
  const { result, rerender } = await openList();
  devices.read.mockReturnValue(reading.promise);
  await act(async () => {
    if (what === "a list") {
      void result.current.open();
    } else {
      void result.current.remove(TABLET.deviceID, { isAgreed: true });
    }
  });
  mockOffers.mockReturnValue(false);
  await rerender(undefined);
  mockOffers.mockReturnValue(true);
  await rerender(undefined);
  await (what === "a list" ? reading.finish(LIST) : removal.finish(REMOVED));
  expect(result.current).toMatchObject({ view: null, stage: null, outcome: null });
});

it("keeps what an open result says was removed when another one follows", async () => {
  const other = { deviceID: "id-other", name: "Other" };
  const { result } = await openList();
  await act(() => result.current.remove(TABLET.deviceID));
  devices.remove.mockResolvedValue({ ...REMOVED, status: "already_gone", removed: [other] });
  await act(() => result.current.remove(other.deviceID));
  expect(result.current.outcome).toMatchObject({
    deviceID: other.deviceID,
    status: "already_gone",
    removed: [{ deviceID: TABLET.deviceID }, other],
  });
});

it.each([true, false])(
  "calls the diary here the backup no longer than it is (another one came: %s)",
  async (hasOtherBackup) => {
    devices.remove.mockResolvedValueOnce({ ...REMOVED, usedOwnDiary: true });
    const { result } = await openList();
    await act(() => result.current.remove(TABLET.deviceID));
    expect(result.current.outcome).toMatchObject({ usedOwnDiary: true });
    devices.remove.mockResolvedValue({ ...REMOVED, hasOtherBackup });
    await act(() => result.current.remove("id-other"));
    expect(result.current.outcome).toMatchObject({ usedOwnDiary: !hasOtherBackup });
    // Both results name the tablet.
    expect(result.current.outcome?.removed).toEqual(REMOVED.removed);
    expect(join.settleOtherBackup).toHaveBeenCalledTimes(1);
    expect(join.settleStillListed).toHaveBeenLastCalledWith(["id-other", TABLET.deviceID]);
  },
);

it("asks for the consent once, and reads nothing again while a removal runs", async () => {
  const removal = held<StateRemovalResult>();
  devices.remove.mockReturnValue(removal.promise);
  const ensureDataSharingConsent = jest.fn(async () => true);
  const { result } = await openList({ ensureDataSharingConsent });
  await act(() => result.current.open());
  expect(devices.read).toHaveBeenCalledTimes(2);
  expect(ensureDataSharingConsent).toHaveBeenCalledTimes(1);

  await act(async () => void result.current.remove(TABLET.deviceID, { isAgreed: true }));
  await act(() => result.current.open());
  await act(async () =>
    result.current.handleChangePhraseForm({ setItMyself: true, typedPhrase: "made-up phrase" }),
  );
  await act(() => result.current.handleSubmitOpenPhrase());
  expect(devices.read).toHaveBeenCalledTimes(2);
  expect(mockChallenge).not.toHaveBeenCalled();
  await removal.finish(REMOVED);
});

it.each([true, false])(
  "asks no server about a phrase without the consent (another first one: %s)",
  async (isFirst) => {
    const core = createBackupSyncSessionCoreMock({ state: createLoadedSettingsStateFixture() });
    jest.mocked(core.ensureDataSharingConsent).mockResolvedValue(false);
    const { result } = await renderHook(() => useBackupSyncSignedDevices(core, join));
    await act(() => (isFirst ? result.current.makeFirstPhrase() : result.current.changePhrase()));
    expect(core.ensureDataSharingConsent).toHaveBeenCalledTimes(1);
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(devices.makeFirstPhrase).not.toHaveBeenCalled();
    expect(devices.changePhrase).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ view: null, stage: null, isConfirming: false });
  },
);

it("goes on with no question that is not answered", async () => {
  const asked = { ...QUESTION, letIn: [{ ...TABLET, deviceID: "id-other" }] };
  devices.remove.mockImplementation(async (_deviceID, _now, { askAboutRemoval }) => {
    await askAboutRemoval(asked);
    return REMOVED;
  });
  const { result } = await openList();
  await act(async () => void result.current.remove(TABLET.deviceID));
  await act(() => result.current.handleContinueRemoval());
  expect(mockConfirm).not.toHaveBeenCalled();
  await act(async () => result.current.cancel());
});

it("sends no phrase that the person did not call their own", async () => {
  const { result } = await openList();
  await act(async () =>
    result.current.handleChangePhraseForm({ setItMyself: false, typedPhrase: "made-up phrase" }),
  );
  await act(() => result.current.handleSubmitOpenPhrase());
  expect(mockChallenge).not.toHaveBeenCalled();
  expect(devices.answerForPhrase).not.toHaveBeenCalled();
});

it("sends no phrase for a list that was closed behind the device check", async () => {
  const challenge = held<{ ok: true }>();
  mockChallenge.mockReturnValue(challenge.promise);
  const { result } = await openList();
  await act(async () =>
    result.current.handleChangePhraseForm({ setItMyself: true, typedPhrase: "made-up phrase" }),
  );
  await act(async () => void result.current.handleSubmitOpenPhrase());
  expect(result.current.isBusy).toBe(true);
  await act(async () => result.current.close());
  await challenge.finish({ ok: true });
  expect(devices.answerForPhrase).not.toHaveBeenCalled();
  expect(result.current.isBusy).toBe(false);
});

it("says that the phrase could not be checked when that throws", async () => {
  devices.answerForPhrase.mockRejectedValue(new Error("disk"));
  const { result } = await openList();
  await act(async () =>
    result.current.handleChangePhraseForm({ setItMyself: true, typedPhrase: "made-up phrase" }),
  );
  await act(() => result.current.handleSubmitOpenPhrase());
  expect(result.current.phraseForm.message).toBe(result.current.copy.openPhrase.failed);
});

it("shows nothing of a removal that was left, with the list closed after it", async () => {
  const removal = held<StateRemovalResult>();
  devices.remove.mockReturnValue(removal.promise);
  const { result } = await openList();
  await act(async () => void result.current.remove("id-other"));
  await act(async () => result.current.cancel());
  await act(async () => result.current.close());
  await removal.finish({ ...REMOVED, status: "kept" as const });
  expect(result.current).toMatchObject({ view: null, outcome: null, stepUpPrompt: null });
});

it("does not go back to waiting when the question was closed behind the device check", async () => {
  const ending = held<StateRemovalResult>();
  const challenge = held<{ ok: true }>();
  mockChallenge.mockReturnValue(challenge.promise);
  devices.remove.mockImplementation(async (_deviceID, _now, { askAboutRemoval }) => {
    await askAboutRemoval(QUESTION);
    return ending.promise;
  });
  const { result } = await openList();
  await act(async () => void result.current.remove(TABLET.deviceID));
  await act(async () => void result.current.handleContinueRemoval());
  await act(async () => result.current.cancel());
  await challenge.finish({ ok: true });
  expect(result.current.stage).toBeNull();
  await ending.finish({ ok: false, errorCode: "removal_declined" });
});

it("sends an empty code as none", async () => {
  devices.endSession.mockResolvedValue({ ok: true });
  const { result } = await openList();
  await act(() => result.current.remove(TABLET.deviceID));
  await act(() => result.current.handleSubmitStepUp({ currentPassword: "made-up", code: "  " }));
  expect(devices.endSession).toHaveBeenCalledWith(TABLET.deviceID, { currentPassword: "made-up" });
});

it("sends no password once its card was cancelled", async () => {
  const { result } = await openList();
  await act(() => result.current.remove(TABLET.deviceID));
  await act(async () => result.current.handleCancelStepUp());
  await act(() => result.current.handleSubmitStepUp({ currentPassword: "made-up" }));
  expect(devices.endSession).not.toHaveBeenCalled();
});

it("answers nothing where nothing is asked", async () => {
  const { result } = await openList();
  await act(() => result.current.handleContinueRemoval());
  await act(() => result.current.handleContinueCopy());
  await act(() => result.current.handleContinueChange());
  await act(async () => result.current.handleWrittenDown());
  await act(async () => result.current.handleSubmitCredentials({ currentPassword: "made-up" }));
  await act(() => result.current.acknowledgePhraseNews());
  await act(() => result.current.handleSubmitStepUp({ currentPassword: "made-up" }));
  expect(mockConfirm).not.toHaveBeenCalled();
  expect(devices.endSession).not.toHaveBeenCalled();
  expect(devices.keepPhraseNewsTold).not.toHaveBeenCalled();
  expect(result.current.stage).toBeNull();
});

it("asks for no confirm of a question that was closed by the same press", async () => {
  devices.remove.mockImplementation(async (_deviceID, _now, { askAboutRemoval }) => {
    await askAboutRemoval(QUESTION);
    return { ok: false, errorCode: "removal_declined" };
  });
  const { result } = await openList();
  await act(async () => void result.current.remove(TABLET.deviceID));
  const { cancel, handleContinueRemoval } = result.current;
  await act(async () => {
    void cancel();
    void handleContinueRemoval();
  });
  expect(mockConfirm).not.toHaveBeenCalled();
  expect(result.current.stage).toBeNull();
});

it("makes no phrase before the stored state is there", async () => {
  const { result } = await openList({ state: null });
  await act(() => result.current.changePhrase());
  await act(() => result.current.makeFirstPhrase());
  expect(mockConfirm).not.toHaveBeenCalled();
  expect(devices.changePhrase).not.toHaveBeenCalled();
  expect(devices.makeFirstPhrase).not.toHaveBeenCalled();
});

it("starts no change of the phrase for a list that was closed behind the device check", async () => {
  const challenge = held<{ ok: true }>();
  mockChallenge.mockReturnValue(challenge.promise);
  const { result } = await openList();
  await act(async () => void result.current.changePhrase());
  await act(async () => result.current.close());
  await challenge.finish({ ok: true });
  expect(devices.changePhrase).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({ view: null, stage: null, isConfirming: false });
});

it("reads the list again after a change of the phrase that was left while it was read", async () => {
  const change = held<StatePhraseChangeResult>();
  devices.changePhrase.mockReturnValue(change.promise);
  const { result } = await openList();
  await act(async () => void result.current.changePhrase());
  await act(async () => result.current.cancel());
  await change.finish({
    ok: false,
    errorCode: "phrase_change_declined",
    newPhrase: null,
    phraseNews: null,
  });
  expect(devices.read).toHaveBeenCalledTimes(2);
  expect(result.current).toMatchObject({ message: "", outcome: null, statement: null });
});

describe("bringing the backup back", () => {
  const told = { known: null, attempt: "ab" };
  const ARRIVED = {
    status: "new_in_force",
    isLastShown: true,
    canStillArrive: false,
    isStartOver: true,
    told,
  } as const;
  const DONE = {
    ok: true,
    status: "put_back",
    preferences: { lastSyncedAt: "2026-12-26T10:00:00.000Z" },
    hasOtherBackup: false,
    needsPhraseChange: false,
    sessions: "ended",
    openSessions: [],
    newPhrase: null,
    phraseNews: null,
  } as unknown as Extract<StateRestartResult, { ok: true }>;
  const STARTED_OVER = {
    ...DONE,
    status: "start_over",
    newPhrase: "in_force",
    phraseNews: ARRIVED,
  } as typeof DONE;
  const REFUSED = { ok: false, newPhrase: null, phraseNews: null } as const;
  const doneText = getRestartCopy("en").result.done;

  /** On the sync screen: the list was not opened. */
  async function onSyncScreen(overrides: Partial<BackupSyncSessionCore> = {}) {
    const core = createBackupSyncSessionCoreMock({
      state: createLoadedSettingsStateFixture(),
      ensureDataSharingConsent: jest.fn(async () => true),
      ...overrides,
    });
    const hook = await renderHook(() => useBackupSyncSignedDevices(core, join));
    return { core, ...hook };
  }

  it("needs a stored state, and is begun once", async () => {
    const { result: early } = await onSyncScreen({ state: null });
    await act(() => early.current.restart());
    expect(devices.restart).not.toHaveBeenCalled();

    const run = held<StateRestartResult>();
    devices.restart.mockReturnValue(run.promise);
    const { result } = await onSyncScreen();
    await act(async () => void result.current.restart());
    await act(() => result.current.restart());
    // Nothing is asked yet, so nothing can be answered.
    await act(() => result.current.handleContinueRestart());
    expect(devices.restart).toHaveBeenCalledTimes(1);
    expect(mockChallenge).not.toHaveBeenCalled();
    await run.finish({ ...REFUSED, errorCode: "restart_declined" });
    expect(result.current).toMatchObject({ view: null, stage: null, restartMessage: "" });
  });

  it("does not begin without the consent", async () => {
    const { result } = await onSyncScreen({ ensureDataSharingConsent: jest.fn(async () => false) });
    await act(() => result.current.restart());
    expect(devices.restart).not.toHaveBeenCalled();
    expect(result.current.stage).toBeNull();
  });

  it("says on the sync screen what was done when it was left while the server was read", async () => {
    const run = held<StateRestartResult>();
    devices.restart.mockReturnValue(run.promise);
    const { core, result } = await onSyncScreen();
    await act(async () => void result.current.restart());
    await act(() => result.current.cancel());
    expect(result.current.stage).toBeNull();
    await run.finish(DONE);
    expect(core.setAccountStatusMessage).toHaveBeenCalledWith(doneText.put_back);
    expect(result.current).toMatchObject({ view: null, restarted: null });
    expect(devices.read).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "shows the next account nothing of it (left before: %s)",
    async (isLeftBefore) => {
      const run = held<StateRestartResult>();
      devices.restart.mockReturnValue(run.promise);
      const { result, rerender } = await onSyncScreen();
      await act(async () => void result.current.restart());
      if (isLeftBefore) {
        await act(() => result.current.cancel());
      }
      mockOffers.mockReturnValue(false);
      await rerender(undefined);
      mockOffers.mockReturnValue(true);
      await rerender(undefined);
      await run.finish(DONE);
      expect(result.current).toMatchObject({ view: null, stage: null, restarted: null });
      expect(devices.read).not.toHaveBeenCalled();
    },
  );

  const START_OVER = {
    way: "start_over",
    isAgain: false,
    list: "none",
    devices: [],
    devicesAfter: 1,
    backup: null,
    hasEarlierPackage: false,
    hasRecords: true,
    lacksKnownBackup: false,
    otherDeviceMayHelp: true,
    mayBeOutdated: false,
    finishesEarlier: false,
  } as const;

  it("sends nothing more once it was left while the server was read", async () => {
    const run = held<StateRestartResult>();
    devices.restart.mockReturnValue(run.promise);
    const { result } = await onSyncScreen();
    await act(async () => void result.current.restart());
    // What the engine asks before each request.
    const isWanted = jest.mocked(screenService.openBackupSyncSignedDevices).mock.lastCall![3];
    expect(isWanted()).toBe(true);
    await act(() => result.current.cancel());
    expect(isWanted()).toBe(false);
    await run.finish({ ...REFUSED, errorCode: "sync_not_prepared" } as StateRestartResult);
    expect(result.current).toMatchObject({ view: null, stage: null, restartMessage: "" });
  });

  it("shows the end of the next one also when the one left before ends behind it", async () => {
    const left = held<StateRestartResult>();
    const next = held<StateRestartResult>();
    devices.keepPhraseNewsTold.mockResolvedValueOnce(true);
    devices.restart.mockReturnValueOnce(left.promise).mockReturnValueOnce(next.promise);
    const { result } = await onSyncScreen();
    await act(async () => void result.current.restart());
    await act(() => result.current.cancel());
    await act(async () => void result.current.restart());
    await left.finish({ ...REFUSED, errorCode: "restart_declined" });
    expect(result.current.stage).not.toBeNull();
    await next.finish(STARTED_OVER);
    expect(result.current.restarted).toMatchObject({ status: "start_over" });
    expect(devices.keepPhraseNewsTold).toHaveBeenCalledTimes(1);
  });

  it("keeps the news of one whose end no screen shows", async () => {
    const run = held<StateRestartResult>();
    devices.restart.mockReturnValue(run.promise);
    const { result } = await onSyncScreen();
    await act(async () => void result.current.restart());
    await act(() => result.current.close());
    await run.finish(STARTED_OVER);
    expect(devices.keepPhraseNewsTold).not.toHaveBeenCalled();
    expect(result.current.statement).toMatchObject({ isStartOver: true, isUndecided: false });
  });

  it("takes no answer that was pressed for another question", async () => {
    const answers: unknown[] = [];
    devices.restart.mockImplementation(async (_now, { askBeforeRestart, phraseQuestions }) => {
      answers.push(await phraseQuestions.showNewPhrase("shown"));
      answers.push(await askBeforeRestart(START_OVER));
      return { ...REFUSED, errorCode: "restart_declined" };
    });
    const { result } = await onSyncScreen();
    await act(async () => void result.current.restart());
    const { handleWrittenDown } = result.current;
    await act(async () => handleWrittenDown());
    expect(result.current.stage?.kind).toBe("restart");
    await act(async () => handleWrittenDown());
    expect(result.current.stage?.kind).toBe("restart");
    expect(answers).toEqual([true]);
    await act(() => result.current.cancel());
    expect(answers).toEqual([true, false]);
  });

  /** A newer sign-in takes the place of the account without a signed-out screen between. */
  function signInToAnother(core: BackupSyncSessionCore) {
    const state = core.state!;
    const accountId = "another-account";
    Object.assign(core, {
      state: { ...state, savedSyncPreferences: { ...state.savedSyncPreferences, accountId } },
    });
  }

  it("settles nothing of an account that has taken the place of its own", async () => {
    const run = held<StateRestartResult>();
    devices.restart.mockReturnValue(run.promise);
    const { core, result, rerender } = await onSyncScreen();
    await act(async () => void result.current.restart());
    signInToAnother(core);
    await rerender(undefined);
    await run.finish(STARTED_OVER);
    // Its own unread phrase and the time of its last backup stay as they are.
    expect(core.setAccountChangeRecoveryPhrase).not.toHaveBeenCalled();
    expect(core.setGeneratedRecoveryPhrase).not.toHaveBeenCalled();
    expect(core.setState).not.toHaveBeenCalled();
    expect(devices.keepPhraseNewsTold).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      view: null,
      stage: null,
      restarted: null,
      statement: null,
    });
  });

  it("leaves the phrase of another account alone after a change in the list too", async () => {
    const run = held<StatePhraseChangeResult>();
    devices.changePhrase.mockReturnValue(run.promise);
    const { core, result, rerender } = await onSyncScreen();
    await act(async () => void result.current.changePhrase());
    expect(devices.changePhrase).toHaveBeenCalledTimes(1);
    signInToAnother(core);
    await rerender(undefined);
    await run.finish({
      ...REMOVED,
      status: "phrase_changed",
      newPhrase: "in_force",
    } as unknown as StatePhraseChangeResult);
    expect(core.setAccountChangeRecoveryPhrase).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ view: null, outcome: null });
    expect(devices.read).not.toHaveBeenCalled();
  });

  it("says why it failed also where nothing waits any more and the offer is gone", async () => {
    mockLocalNews.mockResolvedValue({ status: "undecided", isStartOver: true });
    devices.restart.mockResolvedValue({
      ok: false,
      errorCode: "network_failed",
      newPhrase: null,
      phraseNews: { status: "not_changed", canStillArrive: false, told },
    });
    const { core, result } = await onSyncScreen();
    expect(result.current.syncOffer).not.toBeNull();
    await act(() => result.current.restart());
    expect(result.current).toMatchObject({ syncOffer: null, restartMessage: "" });
    expect(core.setAccountStatusMessage).toHaveBeenLastCalledWith(
      getRestartCopy("en").failure.noAnswer,
      "error",
    );
  });

  it("says it beside the offer while the start-over still waits", async () => {
    mockLocalNews.mockResolvedValue({ status: "undecided", isStartOver: true });
    devices.restart.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    const { core, result } = await onSyncScreen();
    await act(() => result.current.restart());
    expect(result.current.syncOffer).not.toBeNull();
    expect(result.current.restartMessage).toBe(getRestartCopy("en").failure.noAnswer);
    expect(core.setAccountStatusMessage).not.toHaveBeenCalled();
  });

  it.each([
    ["another phrase was shown last", { isLastShown: false }],
    ["an earlier one can still arrive", { canStillArrive: true }],
  ])("leaves the news of the phrase to be read where %s", async (_name, change) => {
    const phraseNews = { ...ARRIVED, ...change };
    devices.restart.mockResolvedValue({ ...STARTED_OVER, phraseNews });
    devices.read.mockResolvedValue({ ...LIST, phraseNews });
    const { result } = await onSyncScreen();
    await act(() => result.current.restart());
    expect(devices.keepPhraseNewsTold).not.toHaveBeenCalled();
    expect(result.current.statement).toMatchObject({ isUndecided: false, isStartOver: true });
  });

  it("leaves it to be read too where it cannot be stored as told", async () => {
    devices.keepPhraseNewsTold.mockRejectedValue(new Error("disk"));
    devices.restart.mockResolvedValue(STARTED_OVER);
    devices.read.mockResolvedValue({ ...LIST, phraseNews: ARRIVED });
    const { result } = await onSyncScreen();
    await act(() => result.current.restart());
    expect(result.current.restarted).toMatchObject({ status: "start_over" });
    expect(result.current.statement).not.toBeNull();
  });

  it("reads the list again where it was begun there", async () => {
    devices.read.mockResolvedValueOnce({ ok: false, errorCode: "device_list_shortened" });
    devices.restart.mockResolvedValue(DONE);
    const { result } = await openList();
    expect(result.current.listOffer).not.toBeNull();
    await act(() => result.current.restart());
    expect(result.current).toMatchObject({
      view: { status: "shown" },
      restarted: DONE,
      listOffer: null,
    });
  });

  it("tells in the list that an earlier one had arrived", async () => {
    devices.read.mockResolvedValueOnce({ ok: false, errorCode: "device_list_shortened" });
    const { result } = await openList();
    devices.read.mockResolvedValue({ ...LIST, phraseNews: ARRIVED });
    devices.restart.mockResolvedValue({
      ...REFUSED,
      errorCode: "restart_not_needed",
      phraseNews: ARRIVED,
    });
    await act(() => result.current.restart());
    expect(result.current).toMatchObject({
      view: { status: "shown" },
      message: "",
      statement: { isStartOver: true, isUndecided: false },
    });
  });

  it("offers itself again for a refusal that it helps with", async () => {
    devices.restart.mockResolvedValue({ ok: false, errorCode: "device_list_refused" });
    const { core, result } = await onSyncScreen();
    await act(() => result.current.restart());
    expect(core.setErrorState).toHaveBeenLastCalledWith({
      code: "device_list_refused",
      scope: "sync",
    });
    expect(result.current.restartMessage).toBe("");
  });
});

describe("another first phrase", () => {
  async function openHook() {
    const core = createBackupSyncSessionCoreMock({ state: createLoadedSettingsStateFixture() });
    jest.mocked(core.ensureDataSharingConsent).mockResolvedValue(true);
    return renderHook(() => useBackupSyncSignedDevices(core, join));
  }

  it("is spoken of as not made when the run throws before it is shown", async () => {
    devices.makeFirstPhrase.mockRejectedValue(new Error("keychain"));
    const { result } = await openHook();
    await act(() => result.current.makeFirstPhrase());
    expect(result.current.stage).toBeNull();
    expect(result.current.firstPhraseMessage).not.toBe("");
    expect(result.current.firstPhraseMessage).not.toBe(result.current.phraseCopy.first.failed);
  });

  it("is neither shown nor spoken of once it was cancelled while the server was asked", async () => {
    const answer = held<void>();
    devices.makeFirstPhrase.mockImplementation(async (showNewPhrase) => {
      await answer.promise;
      expect(await showNewPhrase("made-up phrase")).toBe(false);
      return { ok: false, errorCode: "first_phrase_declined" };
    });
    const { result } = await openHook();
    await act(async () => void result.current.makeFirstPhrase());
    await act(async () => result.current.cancel());
    await answer.finish();
    expect(result.current).toMatchObject({ stage: null, firstPhraseMessage: "" });
    expect.assertions(2);
  });
});

it("does not read again a list that was closed while the removal went out", async () => {
  const removal = held<StateRemovalResult>();
  devices.remove.mockReturnValue(removal.promise);
  const { result } = await openList();
  await act(async () => void result.current.remove(TABLET.deviceID, { isAgreed: true }));
  await act(async () => result.current.close());
  await removal.finish(REMOVED);
  expect(devices.read).toHaveBeenCalledTimes(1);
  expect(result.current.view).toBeNull();
});

it.each([
  ["shows what an earlier removal did", "kept"],
  ["shows nothing of a plain no", "declined"],
])("%s when the next one was left while it was read", async (_title, end) => {
  const removal = held<StateRemovalResult>();
  devices.remove.mockReturnValue(removal.promise);
  const { result } = await openList();
  await act(async () => void result.current.remove("id-other"));
  await act(async () => result.current.cancel());
  expect(result.current.stage).toBeNull();
  const isKept = end === "kept";
  await removal.finish(
    isKept ? { ...REMOVED, status: "kept" as const } : { ok: false, errorCode: "removal_declined" },
  );
  expect(result.current.outcome?.deviceID).toBe(isKept ? TABLET.deviceID : undefined);
  expect(devices.read).toHaveBeenCalledTimes(isKept ? 2 : 1);
  expect(join.settleStillListed).not.toHaveBeenCalledWith(expect.arrayContaining(["id-other"]));
});

it("reads one list at a time", async () => {
  const reading = held<StateDevicesResult>();
  devices.read.mockReturnValue(reading.promise);
  const { result } = await openListReading();
  await act(() => result.current.open());
  expect(devices.read).toHaveBeenCalledTimes(1);
  await reading.finish(LIST);
  expect(result.current.view).toMatchObject({ status: "shown" });

  async function openListReading() {
    const core = createBackupSyncSessionCoreMock({ state: createLoadedSettingsStateFixture() });
    jest.mocked(core.ensureDataSharingConsent).mockResolvedValue(true);
    const hook = await renderHook(() => useBackupSyncSignedDevices(core, join));
    await act(async () => void hook.result.current.open());
    return hook;
  }
});

it("runs one removal for two presses, and answers it once for two more", async () => {
  const answers: (RemovalAnswer | null)[] = [];
  devices.remove.mockImplementation(async (_deviceID, _now, { askAboutRemoval }) => {
    answers.push(await askAboutRemoval(QUESTION));
    return REMOVED;
  });
  const confirm = held<boolean>();
  mockConfirm.mockReturnValue(confirm.promise);
  const { result } = await openList();
  const { remove } = result.current;
  await act(async () => {
    void remove(TABLET.deviceID);
    void remove(TABLET.deviceID);
  });
  expect(devices.remove).toHaveBeenCalledTimes(1);
  const { handleContinueRemoval } = result.current;
  await act(async () => {
    void handleContinueRemoval();
    void handleContinueRemoval();
  });
  expect(mockConfirm).toHaveBeenCalledTimes(1);
  expect(result.current.isConfirming).toBe(true);
  await confirm.finish(true);
  expect(result.current.isConfirming).toBe(false);
  expect(answers).toHaveLength(1);
  expect(answers[0]).not.toBeNull();
});

it("sends a typed phrase and a password once for two presses, and starts no removal meanwhile", async () => {
  const phrase = held<{ ok: true }>();
  devices.answerForPhrase.mockReturnValue(phrase.promise);
  const { result } = await openList();
  await act(async () =>
    result.current.handleChangePhraseForm({ setItMyself: true, typedPhrase: "made-up phrase" }),
  );
  const { handleSubmitOpenPhrase } = result.current;
  await act(async () => {
    void handleSubmitOpenPhrase();
    void handleSubmitOpenPhrase();
  });
  await act(() => result.current.remove(TABLET.deviceID));
  expect(devices.answerForPhrase).toHaveBeenCalledTimes(1);
  expect(devices.remove).not.toHaveBeenCalled();
  await phrase.finish({ ok: true });

  await act(() => result.current.remove(TABLET.deviceID));
  const session = held<{ ok: true }>();
  devices.endSession.mockReturnValue(session.promise);
  const { handleSubmitStepUp } = result.current;
  await act(async () => {
    void handleSubmitStepUp({ currentPassword: "made-up" });
    void handleSubmitStepUp({ currentPassword: "made-up" });
  });
  await session.finish({ ok: true });
  expect(devices.endSession).toHaveBeenCalledTimes(1);
});

it("sends the key for the phrase once for two presses, and only from an open list", async () => {
  const sending = held<{ ok: true }>();
  devices.sendPhraseKey.mockReturnValue(sending.promise);
  const { result } = await openList();
  const { sendPhraseKey } = result.current;
  await act(async () => {
    void sendPhraseKey();
    void sendPhraseKey();
  });
  await act(() => result.current.remove(TABLET.deviceID));
  expect(devices.remove).not.toHaveBeenCalled();
  await sending.finish({ ok: true });
  expect(devices.sendPhraseKey).toHaveBeenCalledTimes(1);
  expect(result.current.keySent).toBe(true);

  await act(async () => result.current.close());
  expect(result.current.keySent).toBe(false);
  await act(() => result.current.sendPhraseKey());
  expect(devices.sendPhraseKey).toHaveBeenCalledTimes(1);
});

it("takes the news off the sync screen when the list was closed while the key went out", async () => {
  const sending = held<{ ok: true }>();
  devices.sendPhraseKey.mockReturnValue(sending.promise);
  const { result } = await openList();
  expect(result.current.hasReturnedKey).toBe(true);
  await act(async () => void result.current.sendPhraseKey());
  await act(async () => result.current.close());
  await sending.finish({ ok: true });
  expect(result.current).toMatchObject({ hasReturnedKey: false, keySent: false, view: null });
  expect(devices.read).toHaveBeenCalledTimes(1);
});

it("tells the next account nothing about the key of this one", async () => {
  devices.sendPhraseKey.mockResolvedValue({ ok: true });
  const { result, rerender } = await openList();
  await act(() => result.current.sendPhraseKey());
  expect(result.current).toMatchObject({ hasReturnedKey: true, keySent: true });
  mockOffers.mockReturnValue(false);
  await rerender(undefined);
  mockOffers.mockReturnValue(true);
  await rerender(undefined);
  expect(result.current).toMatchObject({ hasReturnedKey: false, keySent: false });
});

it.each([
  ["another account", { accountId: "account-b" }, false],
  ["another server", { normalizedEndpoint: "https://other.example" }, false],
  ["a later backup of the same account", { lastRemoteGeneration: 9 }, true],
] as const)("keeps the news about the key to its account: %s", async (_name, change, isKept) => {
  const state = createLoadedSettingsStateFixture();
  const saved = { ...state.savedSyncPreferences, accountId: "account-a" };
  const core = createBackupSyncSessionCoreMock({
    state: { ...state, savedSyncPreferences: saved },
  });
  const { result, rerender } = await renderHook(
    (given: BackupSyncSessionCore) => useBackupSyncSignedDevices(given, join),
    { initialProps: core },
  );
  await act(async () => result.current.noteReturnedKey(true));
  expect(result.current.hasReturnedKey).toBe(true);
  await rerender({
    ...core,
    state: { ...state, savedSyncPreferences: { ...saved, ...change } },
  });
  expect(result.current.hasReturnedKey).toBe(isKept);
});

it("does not take back the news after a run that could not look", async () => {
  const { result } = await openList();
  devices.read.mockResolvedValue({ ...LIST, hasReturnedPackage: null });
  await act(() => result.current.open());
  await act(async () => result.current.noteReturnedKey(undefined));
  expect(result.current.hasReturnedKey).toBe(true);
  devices.read.mockResolvedValue({ ...LIST, hasReturnedPackage: false });
  await act(() => result.current.open());
  expect(result.current.hasReturnedKey).toBe(false);
});

it.each(["", "   "])("sends no phrase for the typed text %j", async (typedPhrase) => {
  const { result } = await openList();
  await act(async () => result.current.handleChangePhraseForm({ setItMyself: true, typedPhrase }));
  await act(() => result.current.handleSubmitOpenPhrase());
  expect(devices.answerForPhrase).not.toHaveBeenCalled();
});

it("shows nothing of an answer that comes after the list was closed", async () => {
  const phrase = held<StateRemovalResult>();
  devices.answerForPhrase.mockReturnValue(phrase.promise);
  const { result } = await openList();
  await act(async () =>
    result.current.handleChangePhraseForm({ setItMyself: true, typedPhrase: "made-up phrase" }),
  );
  await act(async () => void result.current.handleSubmitOpenPhrase());
  await act(async () => result.current.close());
  await phrase.finish({ ok: false, errorCode: "generic" });
  expect(result.current.phraseForm.message).toBe("");

  await act(() => result.current.open());
  await act(() => result.current.remove(TABLET.deviceID));
  const session = held<{ ok: false; errorCode: string }>();
  devices.endSession.mockReturnValue(session.promise);
  await act(async () => void result.current.handleSubmitStepUp({ currentPassword: "made-up" }));
  await act(async () => result.current.close());
  await session.finish({ ok: false, errorCode: "generic" });
  expect(result.current).toMatchObject({ message: "", stepUpPrompt: null, outcome: null });
});
