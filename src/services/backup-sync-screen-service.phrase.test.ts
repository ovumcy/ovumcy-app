import { createSyncSecretsRecord } from "../security/sync-crypto";
import { dropConfirmedPhraseKeys, readConfirmedPhraseKeys } from "../sync/confirmed-phrase-keys";
import * as syncClientService from "../sync/sync-client-service";
import { createLoadedSettingsStateFixture } from "../test/create-backup-sync-session-core-mock";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import {
  adoptBackupSyncRecoveryPhrase,
  confirmBackupSyncRecoveryPhrase,
  openBackupSyncSignedDevices,
  readBackupSyncPhraseNews,
  restoreBackupSyncSnapshot,
  uploadBackupSyncSnapshot,
} from "./backup-sync-screen-service";
import * as consent from "./data-sharing-consent-service";
import { createDefaultProfileRecord } from "../models/profile";
import { createDefaultSyncPreferencesRecord } from "../sync/sync-contract";

type SyncUploadResult = Awaited<ReturnType<typeof syncClientService.runSyncUpload>>;
type SyncRestoreResult = Awaited<ReturnType<typeof syncClientService.runSyncRestore>>;

const mockSwitch = { PROTOCOL_V2_ENABLED: true };
jest.mock("../sync/protocol-v2-switch", () => ({
  get PROTOCOL_V2_ENABLED() {
    return mockSwitch.PROTOCOL_V2_ENABLED;
  },
}));
jest.mock("../sync/sync-state-load", () => ({
  loadStatePhrase: async () => jest.requireActual("../sync/sync-state-phrase"),
}));

const { record, recoveryPhrase } = createSyncSecretsRecord(
  "Pixel 7",
  new Date("2026-12-29T10:00:00.000Z"),
);

beforeEach(() => {
  mockSwitch.PROTOCOL_V2_ENABLED = true;
  dropConfirmedPhraseKeys();
});

it("keeps the keys of the phrase the person confirmed", async () => {
  const store = createSyncSecretStoreMock(record);
  expect(await confirmBackupSyncRecoveryPhrase(store, recoveryPhrase)).toBe("confirmed");
  expect(readConfirmedPhraseKeys(record)).not.toBeNull();
});

it("keeps nothing when a sign-out came while the phrase was checked", async () => {
  const store = createSyncSecretStoreMock(record);
  const confirming = confirmBackupSyncRecoveryPhrase(store, recoveryPhrase);
  dropConfirmedPhraseKeys();
  expect(await confirming).toBe("not_prepared");
  expect(readConfirmedPhraseKeys(record)).toBeNull();
});

it("reads and keeps nothing while protocol v2 is off", async () => {
  mockSwitch.PROTOCOL_V2_ENABLED = false;
  const store = createSyncSecretStoreMock(record);
  const read = jest.spyOn(store, "readSyncSecrets");
  expect(await confirmBackupSyncRecoveryPhrase(store, recoveryPhrase)).toBe("not_prepared");
  expect(read).not.toHaveBeenCalled();
  expect(readConfirmedPhraseKeys(record)).toBeNull();
});

describe("the change of the phrase", () => {
  const news = { status: "undecided" } as const;
  const preferences = createDefaultSyncPreferencesRecord();
  const now = new Date("2026-12-29T10:00:00.000Z");
  const isScreenOpen = () => true;

  it("runs for the account on the screen, with the questions of the screen", async () => {
    const change = jest.spyOn(syncClientService, "changeSignedRecoveryPhrase").mockResolvedValue({
      ok: false,
      errorCode: "generic",
      newPhrase: null,
      phraseNews: null,
    });
    const first = jest
      .spyOn(syncClientService, "makeFirstRecoveryPhrase")
      .mockResolvedValue({ ok: true });
    const keepTold = jest.spyOn(syncClientService, "keepPhraseNewsTold").mockResolvedValue(true);
    jest.spyOn(syncClientService, "readUntoldPhraseNews").mockResolvedValue(news);

    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(record);
    const state = createLoadedSettingsStateFixture();
    const devices = openBackupSyncSignedDevices(storage, secretStore, state, isScreenOpen);
    const source = {
      storage,
      secretStore,
      preferences: state.savedSyncPreferences,
      stateRun: { isScreenOpen },
    };
    const showNewPhrase = jest.fn();
    const questions = {
      askBeforePhraseChange: jest.fn(),
      askAboutCopy: jest.fn(),
      phraseQuestions: { showNewPhrase, askForCredentials: jest.fn() },
    };
    await devices.changePhrase(now, questions);
    expect(change).toHaveBeenCalledWith({ ...source, now, ...questions });
    expect(await devices.makeFirstPhrase(showNewPhrase)).toEqual({ ok: true });
    expect(first).toHaveBeenCalledWith({ ...source, showNewPhrase });
    const told = {} as Parameters<typeof devices.keepPhraseNewsTold>[0];
    expect(await devices.keepPhraseNewsTold(told)).toBe(true);
    expect(keepTold).toHaveBeenCalledWith(source, told);
    expect(await readBackupSyncPhraseNews(storage, secretStore)).toBe(news);
    expect(syncClientService.readUntoldPhraseNews).toHaveBeenCalledWith({ storage, secretStore });
  });

  it("is told beside a finished upload and a finished restore", async () => {
    jest.spyOn(consent, "isDataSharingConsentCurrent").mockReturnValue(true);
    const done = { ok: true as const, preferences, entriesLeftOut: 0, phraseNews: news };
    jest
      .spyOn(syncClientService, "runSyncUpload")
      .mockResolvedValue(done as unknown as SyncUploadResult);
    jest
      .spyOn(syncClientService, "runSyncRestore")
      .mockResolvedValue(done as unknown as SyncRestoreResult);
    const account = [
      createLocalAppStorageMock({
        readProfileRecord: jest.fn().mockResolvedValue(createDefaultProfileRecord()),
      }),
      createSyncSecretStoreMock(record),
      createLoadedSettingsStateFixture(),
      now,
    ] as const;
    const told = { ok: true, phraseNews: news };
    expect(await uploadBackupSyncSnapshot(...account)).toMatchObject(told);
    expect(await restoreBackupSyncSnapshot(...account)).toMatchObject(told);
  });
});

describe("the account's current phrase", () => {
  const imported = { ...createDefaultProfileRecord(), cycleLength: 35 };
  const preferences = createDefaultSyncPreferencesRecord();

  async function adopt(result: Awaited<ReturnType<typeof syncClientService.adoptCurrentRecoveryPhrase>>) {
    jest.spyOn(consent, "isDataSharingConsentCurrent").mockReturnValue(true);
    jest.spyOn(syncClientService, "adoptCurrentRecoveryPhrase").mockResolvedValue(result);
    const store = createSyncSecretStoreMock(record);
    const run = () =>
      adoptBackupSyncRecoveryPhrase(
        createLocalAppStorageMock({ readProfileRecord: jest.fn().mockResolvedValue(imported) }),
        store,
        createLoadedSettingsStateFixture(),
        recoveryPhrase,
        () => true,
        { confirmAccountKeyReplacement: async () => true },
      );
    return { store, run };
  }

  it("needs no second entry for the first backup", async () => {
    const { run } = await adopt({ ok: true });
    expect(await run()).toEqual({ ok: true });
    expect(readConfirmedPhraseKeys(record)).not.toBeNull();
  });

  it("stays accepted when its keys could not be kept", async () => {
    const { run, store } = await adopt({ ok: true });
    jest.spyOn(store, "readSyncSecrets").mockRejectedValue(new Error("keychain"));
    expect(await run()).toEqual({ ok: true });
    expect(readConfirmedPhraseKeys(record)).toBeNull();
  });

  it("keeps no keys after a join, whose account has its first backup", async () => {
    const joined = {
      ok: true as const,
      preferences,
      joinedAccount: {
        stillListed: [],
        entriesLeftOut: 0,
        hasOtherBackup: false,
        leftSessions: { sessions: "ended" as const, openSessions: [] },
      },
    };
    const { run } = await adopt(joined);
    expect(await run()).toMatchObject({ ...joined, state: { profile: imported } });
    expect(readConfirmedPhraseKeys(record)).toBeNull();
  });

  it("shows the diary that an unfinished join has taken", async () => {
    const failure = { ok: false, errorCode: "join_unfinished_diary_taken" } as const;
    const { run } = await adopt({ ...failure, signedIn: { preferences } });
    expect(await run()).toMatchObject({ ...failure, state: { profile: imported } });
  });

  it("is not kept when it was refused", async () => {
    const refused = { ok: false, errorCode: "invalid_recovery_phrase" } as const;
    const { run } = await adopt(refused);
    expect(await run()).toEqual(refused);
    expect(readConfirmedPhraseKeys(record)).toBeNull();
  });
});
