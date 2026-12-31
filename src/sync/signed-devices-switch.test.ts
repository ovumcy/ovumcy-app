import type { ManagedCloudAPIErrorCode } from "./managed-cloud-api-client";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { createSyncSecretsRecord } from "../security/sync-crypto";
import {
  prepareManagedRecoveryRotationCandidate,
  rotateManagedRecoveryPhrase,
} from "./managed-recovery-rotation-service";
import { createSyncAPIClient } from "./sync-api-client";
import {
  answerForOpenPhrase,
  changeSignedRecoveryPhrase,
  keepPhraseNewsTold,
  makeFirstRecoveryPhrase,
  readSignedDevices,
  readUntoldPhraseNews,
  removeSignedDevice,
  restartSignedState,
  sendOwnRecoveryPackage,
} from "./sync-client-service";
import { createDefaultSyncPreferencesRecord } from "./sync-contract";
import { prepareSyncSetup } from "./sync-setup-service";
import type { StateRunInput } from "./sync-state-run";

const mockSwitch = { PROTOCOL_V2_ENABLED: false };
jest.mock("./protocol-v2-switch", () => ({
  get PROTOCOL_V2_ENABLED() {
    return mockSwitch.PROTOCOL_V2_ENABLED;
  },
}));
const mockRun = {
  runStateDevices: jest.fn(async (_: unknown) => "devices"),
  runStateRemoval: jest.fn(async (_: unknown) => "removal"),
  runStatePhraseAnswer: jest.fn(async (_: unknown) => "answer"),
  runStatePackage: jest.fn(async (_: unknown) => "package"),
  runStatePhraseChange: jest.fn(async (_: unknown) => "phrase"),
  runStateRestart: jest.fn(async (_: unknown) => "restart"),
  keepStatePhraseNews: jest.fn(async (..._: unknown[]) => true),
  readKnownPhraseNews: jest.fn(async (_: unknown) => ({ status: "undecided" })),
};
const mockFirstRun = { runStateFirstPhrase: jest.fn(async (_: unknown) => "first") };
const mockLoad = jest.fn(async () => mockRun);
const mockLoadFirst = jest.fn(async () => mockFirstRun);
jest.mock("./sync-state-load", () => ({
  loadStateRemoveRun: () => mockLoad(),
  loadStateFirstPhrase: () => mockLoadFirst(),
  loadStateRestartRun: () => mockLoad(),
}));

const told = { known: "ab".repeat(32), attempt: null };

function setUp() {
  const storage = createLocalAppStorageMock();
  const secretStore = { readSyncSecrets: jest.fn() };
  const createClient = jest.fn();
  const source = {
    storage,
    secretStore: secretStore as never,
    preferences: createDefaultSyncPreferencesRecord(),
    apiClientFactory: createClient,
    managedClientFactory: createClient,
    stateRun: { isScreenOpen: () => false, deviceKeyStore: {} as never },
  };
  const now = new Date("2026-03-20T08:10:00.000Z");
  const phraseQuestions = { showNewPhrase: jest.fn(), askForCredentials: jest.fn() };
  const askAboutCopy = jest.fn();
  const removal = {
    deviceID: "ab".repeat(16),
    now,
    askAboutRemoval: jest.fn(),
    askAboutCopy,
    phraseQuestions,
  };
  const change = { now, askBeforePhraseChange: jest.fn(), askAboutCopy, phraseQuestions };
  const restart = { now, askBeforeRestart: jest.fn(), phraseQuestions };
  const answer = { recoveryPhrase: "words", setItMyself: false };
  const callAll = async () => [
    await readSignedDevices(source),
    await removeSignedDevice({ ...source, ...removal }),
    await answerForOpenPhrase({ ...source, ...answer }),
    await sendOwnRecoveryPackage(source),
    await changeSignedRecoveryPhrase({ ...source, ...change }),
    await makeFirstRecoveryPhrase({ ...source, showNewPhrase: phraseQuestions.showNewPhrase }),
    await restartSignedState({ ...source, ...restart }),
  ];
  return { storage, secretStore, createClient, source, removal, change, restart, answer, callAll };
}

afterEach(() => {
  mockSwitch.PROTOCOL_V2_ENABLED = false;
  jest.clearAllMocks();
});

it("does nothing about the signed list while protocol v2 is off", async () => {
  expect(jest.requireActual("./protocol-v2-switch")).toEqual({ PROTOCOL_V2_ENABLED: false });
  const { source, storage, secretStore, createClient, removal, change, restart, callAll } = setUp();
  expect(await callAll()).toEqual(
    Array(7).fill({ ok: false, errorCode: "sync_not_available_yet" }),
  );
  expect(await keepPhraseNewsTold(source, told)).toBe(false);
  expect(await readUntoldPhraseNews(source)).toBeNull();
  const { askAboutRemoval, askAboutCopy, phraseQuestions } = removal;
  const calls = [
    mockLoad,
    mockLoadFirst,
    askAboutRemoval,
    askAboutCopy,
    change.askBeforePhraseChange,
    restart.askBeforeRestart,
    ...Object.values(phraseQuestions),
    createClient,
    secretStore.readSyncSecrets,
  ];
  for (const call of [...calls, ...Object.values(storage)]) {
    if (jest.isMockFunction(call)) {
      expect(call).not.toHaveBeenCalled();
    }
  }
});

it("hands each run the screen's own answers, questions and stores while it is on", async () => {
  mockSwitch.PROTOCOL_V2_ENABLED = true;
  const { source, removal, change, restart, answer, callAll } = setUp();
  expect(await callAll()).toEqual([
    "devices",
    "removal",
    "answer",
    "package",
    "phrase",
    "first",
    "restart",
  ]);
  const { storage, secretStore, preferences, stateRun } = source;
  const place = {
    storage,
    secretStore,
    preferences,
    keyStore: stateRun.deviceKeyStore,
    isScreenOpen: stateRun.isScreenOpen,
    createClient: source.apiClientFactory,
    connect: expect.any(Function),
    authorizePhraseChange: expect.any(Function),
  };
  expect(mockRun.runStateDevices.mock.calls).toEqual([[place]]);
  expect(mockRun.runStateRemoval.mock.calls).toEqual([[{ ...place, ...removal }]]);
  expect(mockRun.runStatePhraseAnswer.mock.calls).toEqual([[{ ...place, ...answer }]]);
  expect(mockRun.runStatePackage.mock.calls).toEqual([[place]]);
  expect(mockRun.runStatePhraseChange.mock.calls).toEqual([[{ ...place, ...change }]]);
  const { showNewPhrase } = change.phraseQuestions;
  expect(mockFirstRun.runStateFirstPhrase.mock.calls).toEqual([[{ ...place, showNewPhrase }]]);
  expect(mockRun.runStateRestart.mock.calls).toEqual([[{ ...place, ...restart }]]);

  const own = { keyStore: stateRun.deviceKeyStore, storage };
  expect(await keepPhraseNewsTold(source, told)).toBe(true);
  expect(mockRun.keepStatePhraseNews.mock.calls).toEqual([[own, told]]);
  expect(await readUntoldPhraseNews(source)).toEqual({ status: "undecided" });
  expect(mockRun.readKnownPhraseNews.mock.calls).toEqual([[{ ...own, secretStore }]]);
});

it("uses the clients of the app where the caller brings none", async () => {
  mockSwitch.PROTOCOL_V2_ENABLED = true;
  const { storage, secretStore, preferences } = setUp().source;
  await readSignedDevices({ storage, secretStore, preferences });
  expect(mockRun.runStateDevices.mock.calls).toEqual([
    [expect.objectContaining({ createClient: createSyncAPIClient })],
  ]);
  await keepPhraseNewsTold({ storage }, told);
  expect(mockRun.keepStatePhraseNews.mock.calls).toEqual([
    [{ keyStore: expect.any(Object), storage }, told],
  ]);
  await readUntoldPhraseNews({ storage, secretStore });
  expect(mockRun.readKnownPhraseNews.mock.calls).toEqual([
    [{ keyStore: expect.any(Object), storage, secretStore }],
  ]);
});

describe("who says yes to a new phrase", () => {
  const NOW = new Date();
  const stepUp = { currentPassword: "words of a test", code: "123456" };
  const recoveryKeyID = "cd".repeat(16);

  /** The function that a run gets from the service, for this kind of account. */
  async function authorizeFor(
    mode: "self_hosted" | "managed",
    issueStatePermission: jest.Mock = jest.fn(),
  ) {
    mockSwitch.PROTOCOL_V2_ENABLED = true;
    const { source } = setUp();
    const secretStore = createSyncSecretStoreMock({
      ...createSyncSecretsRecord("Phone", NOW).record,
      managedAuthSessionToken: "managed session",
    });
    await readSignedDevices({
      ...source,
      secretStore,
      preferences: { ...source.preferences, mode },
      managedClientFactory: () => ({ issueStatePermission }) as never,
    });
    const [[input]] = mockRun.runStateDevices.mock.calls as [[StateRunInput]];
    const request = { operation: "start_over" as const, recoveryKeyID, stepUp };
    return { secretStore, answer: await input.authorizePhraseChange(request) };
  }

  it("is an own server itself, which gets the password with the entry", async () => {
    const issue = jest.fn();
    const { answer } = await authorizeFor("self_hosted", issue);
    expect(answer).toEqual({ ok: true, authorization: stepUp });
    expect(issue).not.toHaveBeenCalled();
  });

  it("is the account service for the cloud, and only its permission goes on", async () => {
    const issue = jest.fn(async (..._: unknown[]) => ({ ok: true, permission: "one use" }));
    const { answer } = await authorizeFor("managed", issue);
    expect(answer).toEqual({ ok: true, authorization: { permission: "one use" } });
    expect(issue.mock.calls).toEqual([
      ["managed session", { ...stepUp, operation: "start_over", recoveryKeyID }],
    ]);
  });

  it.each<[ManagedCloudAPIErrorCode, string]>([
    ["invalid_current_password", "invalid_current_password"],
    ["totp_invalid_code", "totp_invalid_code"],
    ["totp_replayed", "totp_replayed"],
    ["sync_account_lapsed", "sync_not_allowed"],
    ["server_update_required", "sync_not_available_yet"],
    ["rate_limited", "rate_limited"],
    ["network_failed", "network_failed"],
  ])("answers %s of the account service with %s", async (errorCode, expected) => {
    const issue = jest.fn(async () => ({ ok: false, errorCode, retryAfterSeconds: 30 }));
    const { answer } = await authorizeFor("managed", issue);
    expect(answer).toMatchObject({ ok: false, errorCode: expected });
  });

  it("passes on how long the account service wants to be left alone", async () => {
    const issue = jest.fn(async () => ({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 30,
    }));
    expect((await authorizeFor("managed", issue)).answer).toEqual({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 30,
    });
  });
});

describe("new keys with a phrase of this phone alone", () => {
  const NOW = new Date();
  const listed = { status: "present", trust: { trusted: {}, pending: null } };

  /** A regeneration in the settings of a phone that is signed in, or was before. */
  async function regenerate(found: object, isOn: boolean, isSignedIn = true) {
    const secretStore = createSyncSecretStoreMock({
      ...createSyncSecretsRecord("Phone", NOW).record,
      managedAuthSessionToken: isSignedIn ? "managed session" : null,
    });
    const before = await secretStore.readSyncSecrets();
    const deviceKeyStore = {
      readDeviceKeySeeds: jest.fn(async () => found as never),
      clearDeviceKeys: jest.fn(),
    };
    mockSwitch.PROTOCOL_V2_ENABLED = isOn;
    const result = await prepareSyncSetup(
      createLocalAppStorageMock(),
      secretStore,
      { ...createDefaultSyncPreferencesRecord(), mode: "managed", deviceLabel: "Phone" },
      NOW,
      true,
      deviceKeyStore,
    );
    const isKept = JSON.stringify(await secretStore.readSyncSecrets()) === JSON.stringify(before);
    return { result, isKept, deviceKeyStore };
  }

  it.each([
    ["follows a list", listed],
    ["has begun one", { status: "present", trust: { trusted: null, pending: {} } }],
    ["cannot tell", { status: "read_failed" }],
  ])("are refused to a device that %s, and nothing is changed", async (_, found) => {
    const { result, isKept, deviceKeyStore } = await regenerate(found, true);
    expect(result).toEqual({ ok: false, errorCode: "phrase_set_by_device_list" });
    expect(isKept).toBe(true);
    expect(deviceKeyStore.clearDeviceKeys).not.toHaveBeenCalled();
  });

  it.each([
    ["without keys", { status: "absent" }, true, true],
    ["in no list", { status: "present", trust: { trusted: null, pending: null } }, true, true],
    ["that is signed out", listed, true, false],
    ["while protocol v2 is off", listed, false, true],
  ])("are made for a device %s", async (_, found, isOn, isSignedIn) => {
    const { result, deviceKeyStore } = await regenerate(found, isOn, isSignedIn);
    expect(result).toMatchObject({ ok: true, recoveryPhrase: expect.any(String) });
    expect(deviceKeyStore.readDeviceKeySeeds).toHaveBeenCalledTimes(isOn && isSignedIn ? 1 : 0);
  });
});

it("makes no phrase of protocol 1 for the cloud while protocol v2 is on", async () => {
  const secretStore = createSyncSecretStoreMock({
    ...createSyncSecretsRecord("Phone", new Date()).record,
    managedAuthSessionToken: "managed session",
  });
  const candidate = await prepareManagedRecoveryRotationCandidate(secretStore);
  expect(candidate!.split(" ")).toHaveLength(12);
  mockSwitch.PROTOCOL_V2_ENABLED = true;
  const createClient = jest.fn();
  expect(await prepareManagedRecoveryRotationCandidate(secretStore)).toBeNull();
  expect(
    await rotateManagedRecoveryPhrase(
      secretStore,
      { currentPassword: "words of a test" },
      new Date(),
      createClient,
    ),
  ).toEqual({ ok: false, errorCode: "generic" });
  expect(createClient).not.toHaveBeenCalled();
});
