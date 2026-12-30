import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { PROTOCOL_V2_ENABLED } from "./protocol-v2-switch";
import { answerForOpenPhrase, readSignedDevices, removeSignedDevice } from "./sync-client-service";
import { createDefaultSyncPreferencesRecord } from "./sync-contract";

jest.mock("./sync-state-load", () => ({
  loadStateRemoveRun: async () => {
    throw new Error("loaded with the switch off");
  },
}));

it("does nothing about the signed list while protocol v2 is off", async () => {
  expect(PROTOCOL_V2_ENABLED).toBe(false);
  const storage = createLocalAppStorageMock();
  const secretStore = { readSyncSecrets: jest.fn() };
  const ask = jest.fn();
  const createClient = jest.fn();
  const source = {
    storage,
    secretStore: secretStore as never,
    preferences: createDefaultSyncPreferencesRecord(),
    apiClientFactory: createClient,
    managedClientFactory: createClient,
  };
  const removal = {
    deviceID: "ab".repeat(16),
    now: new Date("2026-03-20T08:10:00.000Z"),
    askAboutRemoval: ask,
    askAboutCopy: ask,
  };
  const results = [
    await readSignedDevices(source),
    await removeSignedDevice({ ...source, ...removal }),
    await answerForOpenPhrase({ ...source, recoveryPhrase: "words", setItMyself: true }),
  ];
  expect(results).toEqual(Array(3).fill({ ok: false, errorCode: "sync_not_available_yet" }));
  for (const call of [ask, createClient, secretStore.readSyncSecrets, ...Object.values(storage)]) {
    if (jest.isMockFunction(call)) {
      expect(call).not.toHaveBeenCalled();
    }
  }
});
