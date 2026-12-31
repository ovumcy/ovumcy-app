import { act, renderHook } from "@testing-library/react-native";

import { getJoinAccountCopy } from "../../../i18n/join-account-copy";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import {
  createBackupSyncSessionCoreMock,
  createLoadedSettingsStateFixture,
} from "../../../test/create-backup-sync-session-core-mock";
import type { AskToJoin, JoinedAccount, JoinQuestion } from "../../../sync/sync-state-join-run";
import { openConfirmation } from "../../confirm/open-confirmation";
import { PHRASE_KEY_CHALLENGE } from "../device-auth-gate";
import { useBackupSyncJoin } from "./useBackupSyncJoin";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";

// The screen loses and regains its focus as another one is opened over it.
const mockFocus: { leave: (() => void) | null; enter: () => void } = {
  leave: null,
  enter: () => {},
};
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => () => void) =>
    jest.requireActual<typeof import("react")>("react").useEffect(() => {
      mockFocus.enter = () => {
        mockFocus.leave = effect();
      };
      mockFocus.enter();
      return () => mockFocus.leave?.();
    }, [effect]),
}));
jest.mock("../../confirm/open-confirmation", () => ({ openConfirmation: jest.fn() }));
jest.mock("../../../security/sensitive-action-auth", () => ({
  requestSensitiveActionChallenge: jest.fn(),
}));

const mockConfirm = jest.mocked(openConfirmation);
const mockChallenge = jest.mocked(requestSensitiveActionChallenge);
const copy = getJoinAccountCopy("en");
const PHONE = { deviceID: "id-phone", name: "Old phone" };
const TABLET = { deviceID: "id-tablet", name: "Tablet" };
const NOTHING_LEFT: JoinedAccount = {
  stillListed: [],
  entriesLeftOut: 0,
  hasOtherBackup: false,
  leftSessions: { sessions: "ended", openSessions: [] },
};

const asked = (change: Partial<JoinQuestion> = {}): JoinQuestion => ({
  devices: [PHONE, TABLET],
  diary: "replaced",
  leavesOldPlace: false,
  waitingLeavesOut: null,
  readCode: (text) =>
    [PHONE, TABLET].some(({ deviceID }) => deviceID === `id-${text}`)
      ? { ok: true, deviceID: `id-${text}` }
      : { ok: false, reason: "mistyped" },
  problem: null,
  ...change,
});

type Answer = Awaited<ReturnType<AskToJoin>>;

/** A run that puts these questions one after another, and ends with the last answer. */
async function open(
  questions: JoinQuestion[] = [asked()],
  overrides: Partial<BackupSyncSessionCore> = {},
) {
  const core = createBackupSyncSessionCoreMock(overrides);
  const answers: Answer[] = [];
  const view = await renderHook(() => useBackupSyncJoin(core));
  let ended: Promise<unknown> = Promise.resolve();
  await act(async () => {
    ended = view.result.current.run(async ({ askToJoin }) => {
      for (const question of questions) {
        const answer = await askToJoin!(question);
        answers.push(answer);
        if (answer === null) {
          return;
        }
      }
    });
  });
  const { result } = view;
  const press = () => act(() => result.current.handleContinue());
  const type = (index: number, text: string) =>
    act(async () => result.current.handleChangeCode(index, text));
  return { ...view, core, answers, ended, press, type };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockConfirm.mockResolvedValue(true);
  mockChallenge.mockResolvedValue({ ok: true });
});

describe("the yes", () => {
  it("comes after the confirm and then the device check, with the codes that keep a device", async () => {
    const steps: string[] = [];
    const { result, answers, press, type } = await open();
    mockConfirm.mockImplementation(async () => {
      steps.push(`confirm ${answers.length}`);
      return true;
    });
    mockChallenge.mockImplementation(async () => {
      steps.push(`check ${answers.length}`);
      return { ok: true };
    });
    await type(0, "tablet");
    expect(result.current.choice?.fields[0]?.message).toBe(copy.codeKeeps.replace("%d", "2"));
    await press();

    expect(steps).toEqual(["confirm 0", "check 0"]);
    expect(answers).toEqual([{ keepCodes: ["tablet"] }]);
    const [message, accept] = mockConfirm.mock.calls[0]!;
    expect(message.startsWith(copy.confirm.replaced)).toBe(true);
    expect(message).toContain("Old phone");
    expect(message).not.toContain("Tablet");
    expect(accept).toBe(copy.confirm.acceptReplaced);
    expect(mockChallenge).toHaveBeenCalledWith(copy.confirm.deviceAuthPrompt, PHRASE_KEY_CHALLENGE);
  });

  it("does not come from a dismissed confirm: the question stays as it was", async () => {
    mockConfirm.mockResolvedValue(false);
    const { result, answers, press, type } = await open();
    await type(0, "phone");
    await press();
    expect(mockChallenge).not.toHaveBeenCalled();
    expect(answers).toEqual([]);
    expect(result.current.question).not.toBeNull();
    expect(result.current.choice?.keepCodes).toEqual(["phone"]);
    expect(result.current).toMatchObject({ isWorking: false, isConfirming: false, notice: "" });
  });

  it.each([
    ["cancelled", () => ""],
    ["failed", ({ viewData }: BackupSyncSessionCore) => viewData.account.errors.deviceAuthFailed],
    [
      "unavailable",
      ({ viewData }: BackupSyncSessionCore) => viewData.account.errors.deviceAuthUnavailable,
    ],
  ] as const)("does not come from a device check that was %s", async (reason, noticeOf) => {
    mockChallenge.mockResolvedValue({ ok: false, reason });
    const { result, answers, core, press } = await open();
    await press();
    expect(answers).toEqual([]);
    expect(result.current.question).not.toBeNull();
    expect(result.current.notice).toBe(noticeOf(core));
  });

  it("does not come from a check that throws", async () => {
    mockChallenge.mockRejectedValue(new Error("no activity"));
    const { result, answers, press } = await open();
    await press();
    expect(answers).toEqual([]);
    expect(result.current.notice).toBe(copy.confirm.failed);
    expect(result.current.isConfirming).toBe(false);
  });

  it("is not asked for while a typed code keeps no device", async () => {
    const { answers, press, type } = await open();
    await type(0, "half a co");
    await press();
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(answers).toEqual([]);
  });

  it("comes once for two presses", async () => {
    let accept: (given: boolean) => void = () => {};
    mockConfirm.mockImplementation(() => new Promise((resolve) => (accept = resolve)));
    const { result, answers } = await open();
    await act(async () => {
      void result.current.handleContinue();
      void result.current.handleContinue();
    });
    await act(async () => accept(true));
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(answers).toHaveLength(1);
  });
});

describe("a no", () => {
  it("is what Cancel says", async () => {
    const { result, answers, ended } = await open();
    await act(async () => result.current.handleCancel());
    await ended;
    expect(answers).toEqual([null]);
    expect(result.current.question).toBeNull();
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("is what a closed screen says, to a later question too", async () => {
    const { answers, ended, unmount, result } = await open();
    const { run, isScreenOpen } = result.current;
    expect(isScreenOpen()).toBe(true);
    await unmount();
    await ended;
    expect(answers).toEqual([null]);
    expect(isScreenOpen()).toBe(false);
    await expect(run(({ askToJoin }) => askToJoin!(asked()))).resolves.toBeNull();
  });

  it("is what a screen under another one says, until it is back", async () => {
    const { answers, ended, result } = await open();
    await act(async () => mockFocus.leave!());
    await ended;
    expect(answers).toEqual([null]);
    await act(async () => {
      expect(await result.current.run(({ askToJoin }) => askToJoin!(asked()))).toBeNull();
    });
    await act(async () => mockFocus.enter());
    await act(async () => {
      void result.current.run(({ askToJoin }) => askToJoin!(asked()));
    });
    expect(result.current.question).not.toBeNull();
  });

  it("stands when the screen was closed behind the confirm", async () => {
    let accept: (given: boolean) => void = () => {};
    mockConfirm.mockImplementation(() => new Promise((resolve) => (accept = resolve)));
    const { answers, result } = await open();
    await act(async () => {
      void result.current.handleContinue();
    });
    await act(async () => mockFocus.leave!());
    await act(async () => accept(true));
    expect(answers).toEqual([null]);
    expect(mockChallenge).not.toHaveBeenCalled();
  });

  it("stands when the screen was closed behind the device check", async () => {
    let pass: () => void = () => {};
    mockChallenge.mockImplementation(
      () => new Promise((resolve) => (pass = () => resolve({ ok: true }))),
    );
    const { answers, result } = await open();
    await act(async () => {
      void result.current.handleContinue();
    });
    await act(async () => mockFocus.leave!());
    await act(async () => pass());
    expect(answers).toEqual([null]);
    expect(result.current.isWorking).toBe(false);
  });
});

describe("a question that comes again", () => {
  it("keeps the typed codes and checks them against the new list", async () => {
    const changed = asked({
      diary: "kept",
      problem: "list_changed",
      readCode: () => ({ ok: false, reason: "not_in_list" }),
    });
    const { result, answers, press, type } = await open([asked(), changed]);
    await type(0, "phone");
    await press();
    expect(answers).toHaveLength(1);
    expect(result.current.question).toMatchObject({ problem: "list_changed", diary: "kept" });
    expect(result.current.isWorking).toBe(false);
    expect(result.current.choice?.fields).toEqual([
      { text: "phone", message: copy.problems.not_in_list, tone: "refused" },
    ]);
  });
});

describe("the end of a run", () => {
  it("leaves nothing of what was typed", async () => {
    const { result, press, type, ended } = await open();
    await type(0, "phone");
    await press();
    await ended;
    expect(result.current).toMatchObject({ question: null, isWorking: false, notice: "" });
    await act(async () => {
      void result.current.run(({ askToJoin }) => askToJoin!(asked()));
    });
    expect(result.current.choice?.fields).toEqual([{ text: "", message: "", tone: "none" }]);
  });

  it("does not say that nothing was changed when it throws after the yes", async () => {
    const { result, press } = await open([]);
    let ended: Promise<unknown> = Promise.resolve();
    await act(async () => {
      ended = result.current.run(async ({ askToJoin }) => {
        await askToJoin!(asked());
        throw new Error("storage");
      });
    });
    await press();
    await expect(ended).resolves.toEqual({
      ok: false,
      errorCode: "device_state_unavailable",
      isConfirmed: true,
    });

    await act(async () => {
      await expect(
        result.current.run(async () => {
          throw new Error("storage");
        }),
      ).rejects.toThrow("storage");
    });
  });
});

describe("a finished join", () => {
  const joined = createLoadedSettingsStateFixture();

  it("says in one line that all went well", async () => {
    const { result, core } = await open([]);
    await act(() => result.current.showJoined(joined, NOTHING_LEFT));
    expect(core.setAccountStatusMessage).toHaveBeenCalledWith(copy.joined.status);
    expect(result.current.joinedAccount).toBeNull();
    expect(core.setGeneratedRecoveryPhrase).toHaveBeenCalledWith("");
    expect(core.setAccountChangeRecoveryPhrase).toHaveBeenCalledWith("none");
  });

  it.each([
    { stillListed: [TABLET] },
    { entriesLeftOut: 2 },
    { hasOtherBackup: true },
  ])("keeps %j on the screen until it is put away", async (rest) => {
    const { result, core } = await open([]);
    await act(() => result.current.showJoined(joined, { ...NOTHING_LEFT, ...rest }));
    expect(result.current.joinedAccount).toMatchObject(rest);
    expect(core.setAccountStatusMessage).not.toHaveBeenCalled();
    await act(async () => result.current.dismissJoinedAccount());
    expect(result.current.joinedAccount).toBeNull();
  });

  it("offers the other backup no longer after a restore or an upload", async () => {
    const { result } = await open([]);
    const both = { ...NOTHING_LEFT, stillListed: [TABLET], hasOtherBackup: true };
    await act(() => result.current.showJoined(joined, both));
    await act(async () => result.current.settleOtherBackup());
    expect(result.current.joinedAccount).toEqual({ ...both, hasOtherBackup: false });
    await act(() => result.current.showJoined(joined, { ...NOTHING_LEFT, hasOtherBackup: true }));
    await act(async () => result.current.settleOtherBackup());
    expect(result.current.joinedAccount).toBeNull();
  });

  it("forgets the devices that have left the list since, and goes with the last of them", async () => {
    const { result } = await open([]);
    await act(() =>
      result.current.showJoined(joined, { ...NOTHING_LEFT, stillListed: [PHONE, TABLET] }),
    );
    await act(async () => result.current.settleStillListed([PHONE.deviceID]));
    expect(result.current.joinedAccount?.stillListed).toEqual([TABLET]);
    await act(async () => result.current.settleStillListed([TABLET.deviceID]));
    expect(result.current.joinedAccount).toBeNull();
  });

  it("is not shown to somebody who has signed out", async () => {
    const { result } = await open([], {
      state: createLoadedSettingsStateFixture({ hasSyncSession: false }),
    });
    await act(() => result.current.showJoined(joined, { ...NOTHING_LEFT, stillListed: [TABLET] }));
    expect(result.current.joinedAccount).toBeNull();
  });
});

it("puts a stopped join under the account form when the device was signed out meanwhile", async () => {
  const { result, core } = await open([]);
  const left = createLoadedSettingsStateFixture({ hasSyncSession: false });
  await act(() => result.current.showUnfinished(left, { errorCode: "sync_not_prepared" }));
  expect(core.setErrorState).toHaveBeenCalledWith(
    expect.objectContaining({ code: "sync_not_prepared", scope: "account" }),
  );
});
