import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncAPIClient } from "./sync-api-client";
import {
  answerForOpenPhrase,
  readSignedDevices,
  removeSignedDevice,
  sendOwnRecoveryPackage,
} from "./sync-client-service";
import { createDefaultSyncPreferencesRecord } from "./sync-contract";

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
};
const mockLoad = jest.fn(async () => mockRun);
jest.mock("./sync-state-load", () => ({ loadStateRemoveRun: () => mockLoad() }));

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
  const removal = {
    deviceID: "ab".repeat(16),
    now: new Date("2026-03-20T08:10:00.000Z"),
    askAboutRemoval: jest.fn(),
    askAboutCopy: jest.fn(),
  };
  const answer = { recoveryPhrase: "words", setItMyself: false };
  const callAll = async () => [
    await readSignedDevices(source),
    await removeSignedDevice({ ...source, ...removal }),
    await answerForOpenPhrase({ ...source, ...answer }),
    await sendOwnRecoveryPackage(source),
  ];
  return { storage, secretStore, createClient, source, removal, answer, callAll };
}

afterEach(() => {
  mockSwitch.PROTOCOL_V2_ENABLED = false;
  jest.clearAllMocks();
});

it("does nothing about the signed list while protocol v2 is off", async () => {
  expect(jest.requireActual("./protocol-v2-switch")).toEqual({ PROTOCOL_V2_ENABLED: false });
  const { storage, secretStore, createClient, removal, callAll } = setUp();
  expect(await callAll()).toEqual(
    Array(4).fill({ ok: false, errorCode: "sync_not_available_yet" }),
  );
  const { askAboutRemoval, askAboutCopy } = removal;
  const calls = [mockLoad, askAboutRemoval, askAboutCopy, createClient, secretStore.readSyncSecrets];
  for (const call of [...calls, ...Object.values(storage)]) {
    if (jest.isMockFunction(call)) {
      expect(call).not.toHaveBeenCalled();
    }
  }
});

it("hands each run the screen's own answers, questions and stores while it is on", async () => {
  mockSwitch.PROTOCOL_V2_ENABLED = true;
  const { source, removal, answer, callAll } = setUp();
  expect(await callAll()).toEqual(["devices", "removal", "answer", "package"]);
  const { storage, secretStore, preferences, stateRun } = source;
  const place = {
    storage,
    secretStore,
    preferences,
    keyStore: stateRun.deviceKeyStore,
    isScreenOpen: stateRun.isScreenOpen,
    createClient: source.apiClientFactory,
    connect: expect.any(Function),
  };
  expect(mockRun.runStateDevices.mock.calls).toEqual([[place]]);
  expect(mockRun.runStateRemoval.mock.calls).toEqual([[{ ...place, ...removal }]]);
  expect(mockRun.runStatePhraseAnswer.mock.calls).toEqual([[{ ...place, ...answer }]]);
  expect(mockRun.runStatePackage.mock.calls).toEqual([[place]]);
});

it("uses the clients of the app where the caller brings none", async () => {
  mockSwitch.PROTOCOL_V2_ENABLED = true;
  const { storage, secretStore, preferences } = setUp().source;
  await readSignedDevices({ storage, secretStore, preferences });
  expect(mockRun.runStateDevices.mock.calls).toEqual([
    [expect.objectContaining({ createClient: createSyncAPIClient })],
  ]);
});
