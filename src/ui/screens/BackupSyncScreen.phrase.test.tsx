import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { getPhraseChangeCopy } from "../../i18n/phrase-change-copy";
import { selectRecoveryKeyStepUpCopy } from "../../i18n/recovery-key-stepup-copy";
import { getSignedDevicesCopy } from "../../i18n/signed-devices-copy";
import { requestSensitiveActionChallenge } from "../../security/sensitive-action-auth";
import { createRecoveryPhrase, createSyncSecretsRecord } from "../../security/sync-crypto";
import { resolveBackupSyncErrorMessage } from "../../services/backup-sync-view-service";
import { DATA_SHARING_CONSENT_REVISION } from "../../services/data-sharing-consent-service";
import { buildSettingsViewData } from "../../services/settings-view-service";
import * as clientService from "../../sync/sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  MANAGED_SYNC_BASE_URL,
  type SyncPreferencesRecord,
} from "../../sync/sync-contract";
import * as sessionService from "../../sync/sync-account-session-service";
import { bindSessionToken } from "../../sync/sync-session-token";
import type { PhraseNews } from "../../sync/sync-state-phrase-news";
import type { ChangeCredentials, CredentialQuestion } from "../../sync/sync-state-phrase-run";
import type {
  DeviceEntry,
  PhraseChangeQuestion,
  RemovalQuestion,
} from "../../sync/sync-state-removal-question";
import type {
  StateDevicesResult,
  StatePhraseChangeResult,
  StateRemovalResult,
} from "../../sync/sync-state-remove-run";
import { createSettingsStorageMock } from "../../test/create-settings-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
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

const NOW = new Date("2026-12-26T10:00:00.000Z");
const HOME = "https://192.168.1.20:8080";
const copy = getSignedDevicesCopy("en");
const phraseCopy = getPhraseChangeCopy("en");
const { result: said, shown, credentials } = phraseCopy;
const stepUp = selectRecoveryKeyStepUpCopy("en");
const { account, common } = buildSettingsViewData(NOW, "en");
const mockConfirm = jest.mocked(openConfirmation);
const mockChallenge = jest.mocked(requestSensitiveActionChallenge);
// The runs behind the screen have tests of their own. Here they only ask and answer.
const mockRead = jest.spyOn(clientService, "readSignedDevices");
const mockRemove = jest.spyOn(clientService, "removeSignedDevice");
const mockChange = jest.spyOn(clientService, "changeSignedRecoveryPhrase");
const mockFirst = jest.spyOn(clientService, "makeFirstRecoveryPhrase");
const mockNews = jest.spyOn(clientService, "readUntoldPhraseNews");
const mockTold = jest.spyOn(clientService, "keepPhraseNewsTold");
const mockUpload = jest.spyOn(clientService, "runSyncUpload");
const mockTwoFactor = jest.spyOn(sessionService, "describeSyncAccountTwoFactor");
const originalFetch = global.fetch;

const listed = (deviceID: string, name: string | null): DeviceEntry => ({
  deviceID,
  name,
  letIn: { by: null, how: "with_first_phrase" },
  isThisDevice: deviceID === "id-own",
});
const nameOf = ({ deviceID, name }: DeviceEntry) => ({ deviceID, name });
const OWN = listed("id-own", "Pixel 7");
const TABLET = listed("id-tablet", "Old tablet");
const DEVICES = [OWN, TABLET];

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
  isCurrentList: true,
  ...change,
});

const told = { known: "ab".repeat(32), attempt: "cd".repeat(32) };
const UNDECIDED: PhraseNews = { status: "undecided" };
const NEW_IN_FORCE: PhraseNews = {
  status: "new_in_force",
  isLastShown: true,
  canStillArrive: false,
  told,
};
const NOT_CHANGED: PhraseNews = { status: "not_changed", canStillArrive: true, told };
const ELSEWHERE: PhraseNews = {
  status: "changed_elsewhere",
  changedBy: [nameOf(TABLET)],
  voidsOwnChange: true,
  canStillArrive: false,
  told,
};

type Changed = Extract<StatePhraseChangeResult, { ok: true }>;
const DONE = {
  removed: [],
  sessions: "ended",
  openSessions: [],
  hasOpenPhrase: false,
  usedOwnDiary: false,
  hasOtherBackup: false,
} as const;
const CHANGED = {
  ok: true,
  status: "phrase_changed",
  ...DONE,
  newPhrase: "in_force",
  phraseNews: NEW_IN_FORCE,
} as unknown as Changed;
const CREDENTIALS: CredentialQuestion = {
  needsNewPhrase: false,
  removes: [],
  leavesUnfinished: false,
  problem: null,
};

type Mode = "self_hosted" | "managed";

function createDevice({ mode = "self_hosted" as Mode } = {}) {
  const consent = { revision: DATA_SHARING_CONSENT_REVISION, givenAt: NOW.toISOString() };
  const preferences: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: mode === "managed" ? "" : HOME,
    normalizedEndpoint: mode === "managed" ? MANAGED_SYNC_BASE_URL : HOME,
    deviceLabel: "Pixel 7",
    preparedAt: NOW.toISOString(),
    setupStatus: "connected",
    accountId: "account-a",
    dataSharingConsent: { managed_sync: consent, self_hosted_sync: consent },
  };
  const { record } = createSyncSecretsRecord("Pixel 7", NOW);
  return {
    storage: createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn(async () => preferences),
      readDayLogSummary: jest.fn(async () => ({
        totalEntries: 1,
        hasData: true,
        dateFrom: null,
        dateTo: null,
      })),
    }),
    secretStore: createSyncSecretStoreMock({
      ...record,
      ...(mode === "managed"
        ? {
            managedAuthSessionToken: "made-up-cloud",
            ...bindSessionToken("made-up-session", MANAGED_SYNC_BASE_URL),
          }
        : bindSessionToken("made-up-session", HOME)),
    }),
  };
}

/** What the screen itself asks a server. The runs are answered above. */
function answerFromServer(url: string): Response {
  const session = { account_id: "account-a", session_expires_at: "2027-01-26T10:00:00.000Z" };
  const answers: Record<string, object> = {
    "/auth/session": {
      ...session,
      login: "0123456789abcdef",
      sync_entitlement: {
        sync_allowed: true,
        source: "manual",
        updated_at: NOW.toISOString(),
        effective_at: NOW.toISOString(),
        explanation: "",
      },
    },
    "/auth/sync-session": {
      ...session,
      session_token: "made-up-cloud-sync",
      recovery_phrase_fingerprint_hex: null,
    },
    "/account/billing": { has_active_plan: true, premium_features: {} },
    "/account/partner/access": { owned: { invites: [], grants: [] }, shared_with_me: [] },
    "/sync/capabilities": {
      mode: url.startsWith(HOME) ? "self_hosted" : "managed",
      sync_enabled: true,
      recovery_supported: true,
      push_supported: false,
      portal_supported: false,
      advanced_cloud_insights: false,
      max_devices: 5,
      max_blob_bytes: 16 << 20,
    },
  };
  const answer = answers[new URL(url).pathname];
  return new Response(JSON.stringify(answer ?? {}), {
    status: answer ? 200 : 404,
    headers: { "Content-Type": "application/json" },
  });
}

const press = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));
const byID = (testID: string) => screen.getByTestId(testID);
const absent = (testID: string) => expect(screen.queryByTestId(testID)).toBeNull();
const type = async (testID: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(testID), text);
const escaped = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const goBack = () => act(async () => mockGuard.back!());

async function openScreen(device = createDevice()) {
  const view = await render(
    <BackupSyncScreen now={NOW} storage={device.storage} syncSecretStore={device.secretStore} />,
  );
  await screen.findByTestId("settings-sync-section");
  return view;
}

async function openList(device = createDevice()) {
  const view = await openScreen(device);
  await press("backup-sync-signed-devices-button");
  await screen.findByTestId("signed-devices-list");
  return view;
}

/** Shows a phrase, asks for the password, and ends as told. A no ends it at once. */
function changeAsks(
  end: StatePhraseChangeResult = CHANGED,
  { asked = [CREDENTIALS], before = null as (PhraseChangeQuestion & { news: PhraseNews | null }) | null } = {},
) {
  const phrases: string[] = [];
  const answers: unknown[] = [];
  mockChange.mockImplementation(async ({ askBeforePhraseChange, phraseQuestions }) => {
    const declined = {
      ok: false,
      errorCode: "phrase_change_declined",
      newPhrase: "not_in_force",
      phraseNews: null,
    } as const;
    if (before) {
      const answer = await askBeforePhraseChange!(before);
      answers.push(answer);
      if (answer === null) {
        return { ...declined, newPhrase: null };
      }
    }
    const recoveryPhrase = createRecoveryPhrase();
    phrases.push(recoveryPhrase);
    const isWrittenDown = await phraseQuestions!.showNewPhrase(recoveryPhrase);
    answers.push(isWrittenDown);
    if (!isWrittenDown) {
      return declined;
    }
    for (const question of asked) {
      const given = await phraseQuestions!.askForCredentials(question);
      answers.push(given);
      if (given === null) {
        return question.leavesUnfinished
          ? { ...declined, newPhrase: "unknown", phraseNews: UNDECIDED }
          : declined;
      }
    }
    return tellAfter(end);
  });
  return { phrases, answers };
}

/** The list that is read after a run has the same news, until it is told as read. */
function tellAfter<Result extends { phraseNews?: PhraseNews | null }>(end: Result): Result {
  mockRead.mockResolvedValue(listWith({ phraseNews: end.phraseNews ?? null }));
  return end;
}

const PASSWORD = "made-up password";

async function writeDown() {
  await press("new-phrase-written-down");
  await press("new-phrase-continue");
}
async function allow(code?: string) {
  await type("phrase-credentials-password", PASSWORD);
  if (code !== undefined) {
    await type("phrase-credentials-code", code);
  }
  await press("phrase-credentials-confirm");
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLeave.clear();
  mockSwitch.on = true;
  mockConfirm.mockResolvedValue(true);
  mockChallenge.mockResolvedValue({ ok: true });
  mockRead.mockResolvedValue(listWith());
  mockNews.mockResolvedValue(null);
  mockTold.mockResolvedValue(true);
  mockTwoFactor.mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
  global.fetch = jest.fn(async (url: RequestInfo | URL) => answerFromServer(String(url)));
});
afterAll(() => {
  global.fetch = originalFetch;
});

describe("a change of the phrase", () => {
  it("starts after a confirm and the device check, and shows the phrase before anything is sent", async () => {
    const { phrases, answers } = changeAsks();
    await openList();
    expect(byID("signed-devices-change-phrase-card")).toHaveTextContent(
      escaped(phraseCopy.card.body),
    );
    mockChallenge.mockImplementation(async () => {
      expect(mockConfirm).toHaveBeenCalledTimes(1);
      expect(mockChange).not.toHaveBeenCalled();
      return { ok: true };
    });
    await press("signed-devices-change-phrase");
    expect(await screen.findByTestId("new-phrase")).toHaveTextContent(phrases[0]!);
    const { prompt, accept, deviceAuthPrompt } = phraseCopy.start;
    expect(mockConfirm.mock.calls).toEqual([[prompt, accept, common.cancelAction]]);
    expect(mockChallenge.mock.calls).toEqual([[deviceAuthPrompt, PHRASE_KEY_CHALLENGE]]);
    expect(byID("new-phrase-not-in-use")).toHaveTextContent(shown.notInUseYet);
    expect(byID("new-phrase-continue")).toBeDisabled();
    await press("new-phrase-written-down");
    expect(byID("new-phrase-continue")).toBeEnabled();
    await press("new-phrase-written-down");
    expect(byID("new-phrase-continue")).toBeDisabled();
    expect(answers).toEqual([]);

    await writeDown();
    expect(await screen.findByText(credentials.explanation)).toBeOnTheScreen();
    absent("phrase-credentials-phrase-input");
    absent("phrase-credentials-code");
    await allow();
    expect(await screen.findByTestId("phrase-statement")).toHaveTextContent(escaped(said.inUse));
    expect(answers).toEqual([true, { currentPassword: PASSWORD }]);
    expect(mockChange.mock.calls[0]![0]).toMatchObject({
      now: NOW,
      preferences: expect.objectContaining({ accountId: "account-a" }),
    });
    // The phrase is gone from the screen with its question.
    expect(screen.queryByText(phrases[0]!)).toBeNull();
    expect(mockRead).toHaveBeenCalledTimes(2);
    absent("removal-result-sessions");
  });

  it.each<Mode>(["self_hosted", "managed"])(
    "starts from the sync screen too, and ends in the list, %s",
    async (mode) => {
      changeAsks();
      await openScreen(createDevice({ mode }));
      expect(byID("settings-sync-prepare-button")).toHaveTextContent(phraseCopy.changeLabel);
      await press("settings-sync-prepare-button");
      await writeDown();
      await allow();
      expect(await screen.findByTestId("phrase-statement")).toHaveTextContent(escaped(said.inUse));
      expect(byID("signed-devices-list")).toBeOnTheScreen();
      expect(mockRead).toHaveBeenCalledTimes(1);
    },
  );

  it("starts nothing after a dismissed confirm or a failed check, and says why", async () => {
    await openList();
    mockConfirm.mockResolvedValueOnce(false);
    await press("signed-devices-change-phrase");
    await waitFor(() => expect(byID("signed-devices-change-phrase")).toBeEnabled());
    expect(mockChallenge).not.toHaveBeenCalled();
    absent("signed-devices-message");
    for (const [answer, message] of [
      [async () => ({ ok: false, reason: "failed" }), account.errors.deviceAuthFailed],
      [async () => ({ ok: false, reason: "unavailable" }), account.errors.deviceAuthUnavailable],
      [async () => Promise.reject(new Error("no activity")), account.errors.deviceAuthFailed],
    ] as const) {
      mockChallenge.mockImplementationOnce(answer as never);
      await press("signed-devices-change-phrase");
      expect(await screen.findByTestId("signed-devices-message")).toHaveTextContent(
        escaped(message),
      );
    }
    expect(mockChange).not.toHaveBeenCalled();
  });

  it("says a failed check on the sync screen where it was asked there", async () => {
    mockChallenge.mockResolvedValue({ ok: false, reason: "failed" });
    await openScreen();
    await press("settings-sync-prepare-button");
    expect(await screen.findByText(account.errors.deviceAuthFailed)).toBeOnTheScreen();
    expect(mockChange).not.toHaveBeenCalled();
    expect(mockRead).not.toHaveBeenCalled();
  });

  it("asks for a code when the server wants one, and again after a wrong password", async () => {
    const { answers } = changeAsks(CHANGED, {
      asked: [
        CREDENTIALS,
        { ...CREDENTIALS, problem: "invalid_current_password" },
        { ...CREDENTIALS, problem: "totp_invalid_code" },
        { ...CREDENTIALS, problem: "permission_expired" },
      ],
    });
    await openList();
    await press("signed-devices-change-phrase");
    await writeDown();
    await allow();
    expect(await screen.findByText(stepUp.errors.invalidCurrentPassword)).toBeOnTheScreen();
    await allow();
    expect(await screen.findByText(stepUp.errors.totpInvalidCode)).toBeOnTheScreen();
    await allow("123456");
    expect(await screen.findByTestId("phrase-credentials-problem")).toHaveTextContent(
      escaped(credentials.permissionExpired),
    );
    await allow();
    await screen.findByTestId("phrase-statement");
    expect(answers).toEqual([
      true,
      { currentPassword: PASSWORD },
      { currentPassword: PASSWORD },
      { currentPassword: PASSWORD, code: "123456" },
      { currentPassword: PASSWORD },
    ]);
  });

  it("asks first about devices that a gone one let in, with the news above", async () => {
    const before = {
      devices: DEVICES,
      letIn: [TABLET],
      needsRemoval: true,
      news: ELSEWHERE,
      problem: null,
    };
    const { answers } = changeAsks(
      { ...CHANGED, removed: [nameOf(TABLET)], sessions: "ended" } as StatePhraseChangeResult,
      { before },
    );
    await openList();
    await press("signed-devices-change-phrase");
    expect(await screen.findByTestId("question-phrase-news")).toHaveTextContent(
      escaped(said.changedElsewhere),
    );
    expect(byID("phrase-before-let-in")).toHaveTextContent(
      escaped(phraseCopy.before.needsRemoval),
    );
    expect(byID("phrase-before-continue")).toBeDisabled();
    await press("phrase-choice-id-tablet-stays");
    expect(byID("phrase-before-continue")).toBeDisabled();
    await press("phrase-choice-id-tablet-goes");
    await press("phrase-before-continue");
    await writeDown();
    // Once at the start, and once for the device that leaves.
    expect(mockConfirm).toHaveBeenCalledTimes(2);
    expect(mockConfirm.mock.calls[1]![0]).toMatch(/Old tablet/);
    expect(mockChallenge).toHaveBeenCalledTimes(2);
    await allow();
    await screen.findByTestId("phrase-statement");
    expect(answers[0]).toEqual({ stays: { "id-tablet": false } });
    // A device left, so its sign-in is spoken of.
    expect(byID("removal-result-sessions")).toHaveTextContent(copy.result.sessionsEnded);
  });

  it("says what the password is for where a device that left earlier is still signed in", async () => {
    changeAsks({ ...CHANGED, sessions: "needs_credentials", openSessions: ["id-gone"] } as Changed);
    await openList();
    await press("signed-devices-change-phrase");
    await writeDown();
    await allow();
    expect(await screen.findByTestId("signed-devices-stepup-password")).toBeOnTheScreen();
    expect(byID("removal-result-sessions")).toHaveTextContent(copy.result.sessionsNeedCredentials);
  });

  it.each(["phrase-before-cancel", "phrase-before-back"])(
    "asks again over a list that changed, and ends with %s",
    async (leave) => {
      const question = { devices: DEVICES, letIn: [TABLET], needsRemoval: false, news: null };
      const answers: unknown[] = [];
      mockChange.mockImplementation(async ({ askBeforePhraseChange }) => {
        answers.push(await askBeforePhraseChange!({ ...question, problem: null }));
        answers.push(await askBeforePhraseChange!({ ...question, problem: "list_changed" }));
        const errorCode = "phrase_change_declined";
        return { ok: false, errorCode, newPhrase: null, phraseNews: null };
      });
      await openList();
      await press("signed-devices-change-phrase");
      await press("phrase-choice-id-tablet-stays");
      expect(screen.queryByText(phraseCopy.before.needsRemoval)).toBeNull();
      absent("phrase-before-problem");
      mockChallenge.mockResolvedValueOnce({ ok: false, reason: "failed" });
      await press("phrase-before-continue");
      expect(await screen.findByTestId("phrase-before-notice")).toHaveTextContent(
        escaped(account.errors.deviceAuthFailed),
      );
      expect(answers).toEqual([]);

      await press("phrase-before-continue");
      expect(await screen.findByTestId("phrase-before-problem")).toHaveTextContent(
        escaped(copy.question.problems.list_changed),
      );
      // The earlier answers were about another list.
      expect(byID("phrase-before-continue")).toBeDisabled();
      await press(leave);
      await screen.findByTestId("signed-devices-change-phrase");
      expect(answers).toEqual([{ stays: { "id-tablet": true } }, null]);
      absent("signed-devices-message");
      absent("phrase-statement");
    },
  );

  it.each([
    ["without news of the phrase", null, phraseCopy.result.earlierStays],
    ["with them in a card of their own", NOT_CHANGED, ""],
  ])("says that it finished an earlier removal, %s", async (_name, phraseNews, stays) => {
    mockChange.mockImplementation(async () =>
      tellAfter({
        ...CHANGED,
        status: "kept",
        removed: [nameOf(TABLET)],
        newPhrase: null,
        phraseNews,
      } as unknown as Changed),
    );
    await openList();
    await press("signed-devices-change-phrase");
    const kept = [phraseCopy.result.removalFinished, stays].filter(Boolean).join(" ");
    expect(await screen.findByTestId("removal-result-kept")).toHaveTextContent(kept);
    expect(byID("removal-result-removed")).toHaveTextContent(/Old tablet/);
  });

  it("needs no second confirm where there was only news to read", async () => {
    changeAsks(CHANGED, {
      before: { devices: DEVICES, letIn: [], needsRemoval: false, news: ELSEWHERE, problem: null },
    });
    await openList();
    await press("signed-devices-change-phrase");
    await press("phrase-before-continue");
    await screen.findByTestId("new-phrase");
    expect(mockConfirm).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the change", "settings-sync-prepare-button"],
    ["the list", "backup-sync-signed-devices-button"],
  ])("leads an account without a list to its first backup from %s", async (_name, button) => {
    const needed = { ok: false, errorCode: "first_backup_needed" } as const;
    mockChange.mockResolvedValue({ ...needed, newPhrase: null, phraseNews: null });
    mockRead.mockResolvedValue(needed);
    await openScreen();
    await press(button);
    expect(await screen.findByText(account.stateRun.errors.first_backup_needed)).toBeOnTheScreen();
    expect(byID("sync-first-phrase")).toBeOnTheScreen();
    absent("signed-devices-list");
  });
});

describe("a phrase that is on the screen", () => {
  const leaves: [string, () => Promise<unknown>][] = [
    ["Cancel", () => press("new-phrase-cancel")],
    ["the button above", () => press("new-phrase-back")],
    ["Back", goBack],
  ];

  it.each(leaves)("is not lost with %s before a yes", async (_name, leave) => {
    const { phrases, answers } = changeAsks();
    await openList();
    await press("signed-devices-change-phrase");
    await screen.findByTestId("new-phrase");
    mockConfirm.mockResolvedValue(false);
    await leave();
    expect(mockConfirm).toHaveBeenLastCalledWith(
      shown.leavePrompt,
      shown.leaveAccept,
      shown.leaveCancel,
    );
    expect(byID("new-phrase")).toHaveTextContent(phrases[0]!);
    expect(answers).toEqual([]);

    mockConfirm.mockResolvedValue(true);
    await leave();
    // What was written down must not be taken for the phrase in use.
    const statement = await screen.findByTestId("phrase-statement");
    expect(statement).toHaveTextContent(escaped(said.shownNotInUse));
    expect(statement).toHaveTextContent(escaped(said.earlierStays));
    expect(answers).toEqual([false]);
  });

  it("is told as unused when another tab was opened over it", async () => {
    const { answers } = changeAsks();
    await openList();
    await press("signed-devices-change-phrase");
    await screen.findByTestId("new-phrase");
    await act(async () => mockLeave.forEach((leave) => leave()));
    await waitFor(() => expect(answers).toEqual([false]));
    absent("new-phrase");
    expect(await screen.findByTestId("phrase-statement")).toHaveTextContent(
      escaped(said.shownNotInUse),
    );
  });

  it.each(["phrase-statement-read", "signed-devices-back"])(
    "is not spoken of any more after %s, with nothing to store",
    async (leave) => {
      changeAsks();
      await openList();
      await press("signed-devices-change-phrase");
      await press("new-phrase-cancel");
      await screen.findByTestId("phrase-statement");
      await press(leave);
      await waitFor(() => absent("phrase-statement"));
      absent("backup-sync-phrase-notice");
      expect(mockTold).not.toHaveBeenCalled();
    },
  );

  it("cannot be left once the change is on its way", async () => {
    let finish: (value: StatePhraseChangeResult) => void = () => {};
    mockChange.mockImplementation(async ({ phraseQuestions }) => {
      await phraseQuestions!.showNewPhrase(createRecoveryPhrase());
      await phraseQuestions!.askForCredentials(CREDENTIALS);
      return new Promise((resolve) => {
        finish = (end) => resolve(tellAfter(end));
      });
    });
    await openList();
    await press("signed-devices-change-phrase");
    await writeDown();
    await allow();
    expect(await screen.findByTestId("removal-working")).toBeOnTheScreen();
    expect(screen.getByText(phraseCopy.working)).toBeOnTheScreen();
    await goBack();
    expect(byID("removal-working")).toBeOnTheScreen();
    await act(async () => finish(CHANGED));
    expect(await screen.findByTestId("phrase-statement")).toHaveTextContent(escaped(said.inUse));
  });

  it("is in no error, route or log", async () => {
    const logs = (["log", "info", "warn", "error"] as const).map((level) =>
      jest.spyOn(console, level).mockImplementation(() => undefined),
    );
    const { phrases } = changeAsks({
      ok: false,
      errorCode: "generic",
      newPhrase: "unknown",
      phraseNews: UNDECIDED,
    });
    await openList();
    await press("signed-devices-change-phrase");
    await writeDown();
    await allow();
    await screen.findByTestId("phrase-undecided");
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
});

describe("the end of a change", () => {
  type Failure = Extract<StatePhraseChangeResult, { ok: false }>;
  const failed = (
    errorCode: string,
    newPhrase: Failure["newPhrase"],
    phraseNews: PhraseNews | null,
  ) => ({ ok: false, errorCode, newPhrase, phraseNews }) as unknown as Failure;

  it.each<[string, Failure, string[], string | null]>([
    [
      "a refused one, that can still arrive",
      failed("sync_not_allowed", "not_in_force", NOT_CHANGED),
      [said.shownNotInUse, said.earlierStays, said.keepUnused],
      resolveBackupSyncErrorMessage("sync_not_allowed", account),
    ],
    [
      "one that another device was faster than",
      failed("sync_state_changed", "not_in_force", ELSEWHERE),
      [said.shownNotInUse, said.changedElsewhere, "Old tablet"],
      account.stateRun.errors.sync_state_changed,
    ],
    [
      "one in use beside a failure code",
      failed("network_failed", "in_force", NEW_IN_FORCE),
      [said.inUse],
      phraseCopy.failure.noAnswer,
    ],
  ])("says which phrase opens the backup: %s", async (_name, end, lines, message) => {
    changeAsks(end);
    await openList();
    await press("signed-devices-change-phrase");
    await writeDown();
    await allow();
    const statement = await screen.findByTestId("phrase-statement");
    for (const line of lines) {
      expect(statement).toHaveTextContent(escaped(line));
    }
    if (message !== null) {
      expect(byID("signed-devices-message")).toHaveTextContent(escaped(message));
    }
  });

  it.each([
    ["it could not tell", async () => failed("network_failed", "unknown", UNDECIDED)],
    ["it threw", async () => Promise.reject(new Error("keychain"))],
  ])("keeps both phrases where %s, and offers to finish it", async (_name, end) => {
    mockChange.mockImplementation(async ({ phraseQuestions }) => {
      await phraseQuestions!.showNewPhrase(createRecoveryPhrase());
      return end();
    });
    await openList();
    mockRead.mockResolvedValue(
      listWith({ phraseNews: UNDECIDED, waitingRemoval: [nameOf(TABLET)] }),
    );
    await press("signed-devices-change-phrase");
    await writeDown();
    const card = await screen.findByTestId("phrase-undecided");
    expect(card).toHaveTextContent(escaped(said.undecided));
    expect(card).toHaveTextContent(
      escaped(phraseCopy.waiting.howToEnd.replace("%s", account.syncNowLabel)),
    );
    expect(byID("phrase-undecided-removes")).toHaveTextContent(/Old tablet/);
    // One card speaks of what waits, and nothing there says "read".
    absent("signed-devices-waiting");
    absent("phrase-statement-read");
    absent("signed-devices-change-phrase");
  });
});

it("keeps both phrases where neither the run nor the list can say how it ended", async () => {
  mockChange.mockImplementation(async ({ phraseQuestions }) => {
    await phraseQuestions!.showNewPhrase(createRecoveryPhrase());
    throw new Error("keychain");
  });
  await openList();
  mockRead.mockRejectedValue(new Error("keychain"));
  await press("signed-devices-change-phrase");
  await writeDown();
  expect(await screen.findByTestId("signed-devices-error")).toBeOnTheScreen();
  expect(byID("phrase-undecided")).toHaveTextContent(escaped(said.undecided));
});

describe("a change that waits", () => {
  it("is finished with the phrase that was shown for it", async () => {
    mockRead.mockResolvedValueOnce(listWith({ phraseNews: UNDECIDED }));
    const answers: (ChangeCredentials | null)[] = [];
    mockChange.mockImplementation(async ({ phraseQuestions }) => {
      const question = { ...CREDENTIALS, needsNewPhrase: true, leavesUnfinished: true };
      answers.push(await phraseQuestions!.askForCredentials({ ...question, removes: [TABLET] }));
      answers.push(
        await phraseQuestions!.askForCredentials({ ...question, problem: "phrase_wrong" }),
      );
      return tellAfter({ ...CHANGED, newPhrase: null });
    });
    await openList();
    await press("phrase-undecided-finish");
    const { prompt, finishLabel, deviceAuthPrompt } = phraseCopy.waiting;
    expect(await screen.findByTestId("phrase-credentials-effects")).toHaveTextContent(
      escaped(credentials.leavesUnfinished),
    );
    expect(byID("phrase-credentials-effects")).toHaveTextContent(/Old tablet/);
    expect(mockConfirm.mock.calls[0]).toEqual([prompt, finishLabel, common.cancelAction]);
    expect(mockChallenge.mock.calls[0]![0]).toBe(deviceAuthPrompt);

    const typed = createRecoveryPhrase();
    await type("phrase-credentials-password", PASSWORD);
    expect(byID("phrase-credentials-confirm")).toBeDisabled();
    expect(byID("phrase-credentials-phrase-input")).toHaveProp("autoComplete", "off");
    await type("phrase-credentials-phrase-input", typed);
    await press("phrase-credentials-confirm");
    expect(await screen.findByTestId("phrase-credentials-problem")).toHaveTextContent(
      escaped(credentials.phraseWrong),
    );
    await allow();
    expect(await screen.findByTestId("phrase-statement")).toHaveTextContent(
      escaped(said.lastShownInUse),
    );
    const answer = { currentPassword: PASSWORD, recoveryPhrase: typed };
    expect(answers).toEqual([answer, answer]);
  });

  it.each([
    ["Cancel", "removal-cancel"],
    ["the button above", "removal-copy-back"],
  ])("goes on waiting after %s at the question about the backup", async (_name, leave) => {
    mockRead.mockResolvedValue(listWith({ phraseNews: UNDECIDED }));
    const answers: boolean[] = [];
    mockChange.mockImplementation(async ({ askAboutCopy }) => {
      answers.push(
        await askAboutCopy!({
          isLost: false,
          finishesEarlierRemoval: true,
          dropsKept: false,
          wrongKeyFrom: null,
          devices: DEVICES,
        }),
      );
      const errorCode = "phrase_change_declined";
      return { ok: false, errorCode, newPhrase: null, phraseNews: UNDECIDED };
    });
    await openList();
    await press("phrase-undecided-finish");
    expect(await screen.findByText(phraseCopy.copyQuestion.earlierChange)).toBeOnTheScreen();
    expect(screen.getByText(phraseCopy.copyQuestion.cancelWaits)).toBeOnTheScreen();
    await press(leave);
    // The card says what waits. Nothing beside it speaks of a removal.
    expect(await screen.findByTestId("phrase-undecided")).toBeOnTheScreen();
    absent("signed-devices-message");
    expect(answers).toEqual([false]);
  });

  it("cannot be finished while the list is read", async () => {
    mockNews.mockResolvedValue(UNDECIDED);
    let finish: (list: List) => void = () => {};
    mockRead.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await openScreen();
    await screen.findByTestId("backup-sync-phrase-notice");
    await press("backup-sync-signed-devices-button");
    expect(await screen.findByTestId("phrase-undecided")).toBeOnTheScreen();
    absent("phrase-undecided-finish");
    await act(async () => finish(listWith({ phraseNews: UNDECIDED })));
    expect(byID("phrase-undecided-finish")).toBeEnabled();
  });

  it("stands alone beside a phrase that a removed device had set", async () => {
    const list = listWith({ hasOpenPhrase: true, phraseNews: UNDECIDED });
    mockRead.mockResolvedValue(list);
    mockRemove.mockResolvedValue({
      ...CHANGED,
      status: "removed",
      removed: [nameOf(TABLET)],
      hasOpenPhrase: true,
      newPhrase: null,
      phraseNews: UNDECIDED,
    } as unknown as StateRemovalResult);
    await openList();
    absent("signed-devices-open-phrase-change");
    await press("signed-device-remove-id-tablet");
    expect(await screen.findByTestId("removal-result-open-phrase")).toBeOnTheScreen();
    absent("removal-result-change-phrase");
    expect(byID("phrase-undecided-finish")).toBeOnTheScreen();
  });

  it.each([
    ["below", "phrase-credentials-cancel"],
    ["above", "phrase-credentials-back"],
  ])("keeps both phrases after a cancel at the password (the button %s)", async (_name, leave) => {
    changeAsks(CHANGED, {
      asked: [
        CREDENTIALS,
        { ...CREDENTIALS, leavesUnfinished: true, problem: "invalid_current_password" },
      ],
    });
    await openList();
    await press("signed-devices-change-phrase");
    await writeDown();
    await allow();
    expect(await screen.findByText(credentials.leavesUnfinished)).toBeOnTheScreen();
    mockRead.mockResolvedValue(listWith({ phraseNews: UNDECIDED }));
    await press(leave);
    expect(await screen.findByTestId("phrase-undecided")).toHaveTextContent(
      escaped(said.undecided),
    );
  });

  it("is given up in an upload, which then says what is in use", async () => {
    mockNews.mockResolvedValue(UNDECIDED);
    const answers: unknown[] = [];
    mockUpload.mockImplementation(async (...args) => {
      answers.push(
        await args[6]!.confirmGivingUpPhraseChange!({ removes: [nameOf(TABLET)] }),
      );
      return {
        ok: true,
        preferences: await createDevice().storage.readSyncPreferencesRecord(),
        phraseNews: NOT_CHANGED,
      } as never;
    });
    await openScreen();
    expect(await screen.findByTestId("backup-sync-phrase-notice")).toHaveTextContent(
      escaped(said.undecided),
    );
    await press("settings-sync-upload-button");
    await waitFor(() => expect(answers).toEqual([true]));
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.stringMatching(/Old tablet/),
      phraseCopy.giveUp.accept,
      common.cancelAction,
    );
    await waitFor(() =>
      expect(byID("backup-sync-phrase-notice")).toHaveTextContent(escaped(said.notChanged)),
    );
    expect(byID("backup-sync-phrase-notice")).toHaveTextContent(escaped(said.keepUnused));
  });
});

describe("the news of the phrase", () => {
  it("is told at the next opening of the screen, and goes once it was read", async () => {
    mockNews.mockResolvedValue(NEW_IN_FORCE);
    mockRead.mockResolvedValue(listWith({ phraseNews: NEW_IN_FORCE }));
    await openList();
    expect(byID("phrase-statement")).toHaveTextContent(escaped(said.lastShownInUse));
    expect(mockTold).not.toHaveBeenCalled();
    mockTold.mockResolvedValueOnce(false);
    await press("phrase-statement-read");
    expect(await screen.findByTestId("signed-devices-message")).toHaveTextContent(
      escaped(phraseCopy.failure.notStored),
    );
    expect(byID("phrase-statement")).toBeOnTheScreen();
    await press("phrase-statement-read");
    await waitFor(() => absent("phrase-statement"));
    expect(mockTold).toHaveBeenLastCalledWith(expect.anything(), told);
    await press("signed-devices-close");
    absent("backup-sync-phrase-notice");
  });

  it("stands on the sync screen, which leads to the rest", async () => {
    mockNews.mockResolvedValue(ELSEWHERE);
    await openScreen();
    const notice = await screen.findByTestId("backup-sync-phrase-notice");
    expect(notice).toHaveTextContent(escaped(said.changedElsewhere));
    expect(notice).toHaveTextContent(escaped(said.voidsOwn));
    expect(notice).toHaveTextContent(escaped(said.details));
    expect(notice).not.toHaveTextContent(/Old tablet/);
  });

  it("is left out where the device cannot read it", async () => {
    mockNews.mockRejectedValue(new Error("keychain"));
    await openScreen();
    absent("backup-sync-phrase-notice");
  });
});

describe("the change with a removal", () => {
  const QUESTION: RemovalQuestion & { news: PhraseNews | null } = {
    device: TABLET,
    devices: DEVICES,
    letIn: [],
    phrase: { setBy: nameOf(TABLET), onlyWithoutDeviceID: null, canChangeLater: true },
    canChangeNow: true,
    news: ELSEWHERE,
    problem: null,
  };

  function removalAsks(question = QUESTION) {
    const answers: unknown[] = [];
    mockRemove.mockImplementation(async ({ askAboutRemoval, phraseQuestions }) => {
      const answer = await askAboutRemoval!(question);
      answers.push(answer);
      if (answer?.phrase === "change_now") {
        await phraseQuestions!.showNewPhrase(createRecoveryPhrase());
        await phraseQuestions!.askForCredentials(CREDENTIALS);
      }
      return tellAfter({
        ok: true,
        status: "removed",
        ...DONE,
        removed: [nameOf(TABLET)],
        newPhrase: answer?.phrase === "change_now" ? "in_force" : null,
        phraseNews: answer?.phrase === "change_now" ? NEW_IN_FORCE : null,
      } as unknown as Extract<StateRemovalResult, { ok: true }>);
    });
    return answers;
  }

  it("is offered in the same step, with the news above", async () => {
    const answers = removalAsks();
    await openList();
    await press("signed-device-remove-id-tablet");
    expect(await screen.findByTestId("question-phrase-news")).toHaveTextContent(
      escaped(said.changedElsewhere),
    );
    await press("removal-phrase-not_own");
    expect(byID("removal-phrase-when-now")).not.toBeChecked();
    expect(byID("removal-phrase-when-later")).not.toBeChecked();
    expect(byID("removal-continue")).toBeDisabled();
    await press("removal-phrase-when-later");
    expect(byID("removal-phrase-consequence")).toHaveTextContent(copy.question.phraseLater);
    await press("removal-phrase-when-now");
    absent("removal-phrase-consequence");
    expect(byID("removal-phrase-now-hint")).toHaveTextContent(phraseCopy.removal.nowHint);
    await press("removal-continue");
    await writeDown();
    expect(mockConfirm.mock.calls[0]![0]).toContain(phraseCopy.removal.confirmsNew);
    await allow();
    expect(await screen.findByTestId("phrase-statement")).toHaveTextContent(escaped(said.inUse));
    expect(answers).toEqual([{ stays: {}, phrase: "change_now" }]);
    // The removed device does not know the phrase in use any more.
    expect(screen.queryByText(copy.result.phraseKnown)).toBeNull();
    expect(byID("removal-result-sessions")).toBeOnTheScreen();
  });

  it("can be chosen where the removal does not ask about the phrase", async () => {
    const answers = removalAsks({ ...QUESTION, phrase: null, news: null });
    await openList();
    await press("signed-device-remove-id-tablet");
    expect(await screen.findByTestId("removal-also-phrase")).toHaveTextContent(
      escaped(phraseCopy.removal.alsoHint),
    );
    absent("question-phrase-news");
    expect(byID("removal-continue")).toBeEnabled();
    await press("removal-also-phrase-toggle");
    await press("removal-continue");
    await writeDown();
    await allow();
    await screen.findByTestId("phrase-statement");
    expect(answers).toEqual([{ stays: {}, phrase: "change_now" }]);
  });

  it("is a button beside a phrase that a removed device had set", async () => {
    mockRead.mockResolvedValue(listWith({ hasOpenPhrase: true }));
    mockRemove.mockResolvedValue({
      ok: true,
      status: "removed",
      ...DONE,
      removed: [nameOf(TABLET)],
      hasOpenPhrase: true,
      newPhrase: null,
      phraseNews: null,
    } as unknown as StateRemovalResult);
    changeAsks();
    await openList();
    expect(byID("signed-devices-open-phrase-change")).toBeOnTheScreen();
    absent("signed-devices-change-phrase");
    await press("signed-device-remove-id-tablet");
    await press("removal-result-change-phrase");
    await writeDown();
    await allow();
    expect(await screen.findByTestId("phrase-statement")).toHaveTextContent(escaped(said.inUse));
    expect(mockChange).toHaveBeenCalledTimes(1);
  });
});

describe("another phrase before the first backup", () => {
  const { first } = phraseCopy;

  function firstAsks(end: Awaited<ReturnType<typeof clientService.makeFirstRecoveryPhrase>>) {
    const phrases: string[] = [];
    mockFirst.mockImplementation(async ({ showNewPhrase }) => {
      phrases.push(createRecoveryPhrase());
      return (await showNewPhrase(phrases[0]!))
        ? end
        : { ok: false, errorCode: "first_phrase_declined" };
    });
    return phrases;
  }

  /** As after an app that ended while the phrase was on the screen: nobody has it. */
  async function askForFirst(mode: Mode) {
    mockUpload.mockResolvedValue({ ok: false, errorCode: "recovery_phrase_needed" } as never);
    await openScreen(createDevice({ mode }));
    absent("sync-first-phrase");
    await press("settings-sync-upload-button");
    expect(await screen.findByTestId("sync-first-phrase")).toHaveTextContent(escaped(first.hint));
  }

  it.each<Mode>(["managed", "self_hosted"])("is shown and then stored, %s", async (mode) => {
    const phrases = firstAsks({ ok: true });
    await askForFirst(mode);
    await press("sync-first-phrase-create");
    expect(await screen.findByTestId("new-phrase")).toHaveTextContent(phrases[0]!);
    expect(mockConfirm.mock.calls[0]).toEqual([first.prompt, first.accept, common.cancelAction]);
    expect(mockChallenge.mock.calls[0]).toEqual([first.deviceAuthPrompt, PHRASE_KEY_CHALLENGE]);
    expect(byID("new-phrase-not-in-use")).toHaveTextContent(shown.firstNotInUseYet);
    await writeDown();
    expect(await screen.findByText(first.stored)).toBeOnTheScreen();
    absent("sync-first-phrase");
    absent("signed-devices-list");
  });

  it("opens nothing when it was left, and the screen says so", async () => {
    firstAsks({ ok: true });
    await askForFirst("managed");
    await press("sync-first-phrase-create");
    await press("new-phrase-cancel");
    expect(mockConfirm).toHaveBeenLastCalledWith(
      shown.firstLeavePrompt,
      shown.leaveAccept,
      shown.leaveCancel,
    );
    expect(await screen.findByTestId("sync-first-phrase-message")).toHaveTextContent(
      escaped(first.declined),
    );
  });

  it.each([
    ["generic", [first.failed]],
    ["sync_state_changed", [first.declined, account.stateRun.errors.sync_state_changed]],
  ] as const)("says after %s that the shown one opens nothing", async (errorCode, lines) => {
    firstAsks({ ok: false, errorCode } as never);
    await askForFirst("managed");
    await press("sync-first-phrase-create");
    await writeDown();
    const message = await screen.findByTestId("sync-first-phrase-message");
    for (const line of lines) {
      expect(message).toHaveTextContent(escaped(line));
    }
  });

  it("says why none was shown", async () => {
    mockFirst.mockResolvedValue({ ok: false, errorCode: "network_failed" });
    await askForFirst("managed");
    mockChallenge.mockResolvedValueOnce({ ok: false, reason: "failed" });
    await press("sync-first-phrase-create");
    expect(await screen.findByTestId("sync-first-phrase-message")).toHaveTextContent(
      escaped(account.errors.deviceAuthFailed),
    );
    expect(mockFirst).not.toHaveBeenCalled();
    await press("sync-first-phrase-create");
    await waitFor(() =>
      expect(byID("sync-first-phrase-message")).not.toHaveTextContent(
        escaped(account.errors.deviceAuthFailed),
      ),
    );
    expect(byID("sync-first-phrase-message")).not.toHaveTextContent(escaped(first.declined));
  });
});

it("shows and asks nothing of it while protocol v2 is off", async () => {
  mockSwitch.on = false;
  mockNews.mockRestore();
  mockUpload.mockResolvedValue({ ok: false, errorCode: "recovery_phrase_needed" } as never);
  await openScreen();
  expect(byID("settings-sync-prepare-button")).toHaveTextContent(account.regenerateLabel);
  absent("backup-sync-signed-devices-button");
  absent("backup-sync-phrase-notice");
  await press("settings-sync-upload-button");
  await waitFor(() => expect(mockUpload).toHaveBeenCalledTimes(1));
  absent("sync-first-phrase");
  for (const run of [mockChange, mockFirst, mockRead, mockTold]) {
    expect(run).not.toHaveBeenCalled();
  }
});
