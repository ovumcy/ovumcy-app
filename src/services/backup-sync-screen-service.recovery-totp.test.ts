import * as syncClientService from "../sync/sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncCapabilityDocument,
  type SyncPreferencesRecord,
} from "../sync/sync-contract";
import * as syncTOTPService from "../sync/sync-totp-service";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createLoadedSettingsStateFixture } from "../test/create-backup-sync-session-core-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { createDefaultProfileRecord } from "../models/profile";
import {
  completeBackupSyncRecoveryTOTPChallenge,
  recoverBackupSyncAccess,
} from "./backup-sync-screen-service";

const NOW = new Date("2026-03-20T08:05:00.000Z");
const START = { wipeEpoch: 0, establishCount: 0, keyTag: null };
const PHRASE = "alpha beta gamma delta epsilon zeta";

const selfHosted: SyncPreferencesRecord = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "self_hosted",
  endpointInput: "192.168.1.20:8080",
  deviceLabel: "Replacement phone",
};

const managed: SyncPreferencesRecord = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "managed",
  deviceLabel: "Replacement phone",
};

const capabilities: SyncCapabilityDocument = {
  mode: "self_hosted",
  syncEnabled: true,
  recoverySupported: true,
  pushSupported: false,
  portalSupported: false,
  advancedCloudInsights: false,
  maxDevices: 5,
  maxBlobBytes: 16 << 20,
};

describe("backup-sync screen recovery with a TOTP challenge", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it("passes a recovery's TOTP challenge through without building a state", async () => {
    const challenge = {
      ok: true as const,
      totpChallengeRequired: true as const,
      challengeID: "challenge-1",
      challengeExpiresAt: "2026-03-20T08:10:00.000Z",
      start: START,
    };
    jest.spyOn(syncClientService, "recoverSyncAccess").mockResolvedValue(challenge);

    const result = await recoverBackupSyncAccess(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(),
      createLoadedSettingsStateFixture({ savedSyncPreferences: selfHosted }),
      { login: "alice@example.com", password: "correct horse battery staple" },
      PHRASE,
      NOW,
    );

    expect(result).toEqual(challenge);
  });

  describe("under protocol v2", () => {
    const signedIn = {
      ok: true as const,
      capabilities,
      preferences: { ...selfHosted, setupStatus: "connected" as const },
    };
    const join = { askToJoin: async () => null };
    const imported = { ...createDefaultProfileRecord(), cycleLength: 35 };
    const secrets = createSyncSecretStoreMock();
    const recover = () =>
      recoverBackupSyncAccess(
        createLocalAppStorageMock({
          readProfileRecord: jest.fn().mockResolvedValue(imported),
          readSyncPreferencesRecord: jest.fn().mockResolvedValue(signedIn.preferences),
        }),
        secrets,
        createLoadedSettingsStateFixture({ savedSyncPreferences: selfHosted }),
        { login: "alice@example.com", password: "correct horse battery staple" },
        PHRASE,
        NOW,
        undefined,
        join,
      );

    it("passes the question on, and what the join found", async () => {
      const joinedAccount = {
        stillListed: [],
        entriesLeftOut: 2,
        hasOtherBackup: false,
        leftSessions: { sessions: "ended" as const, openSessions: [] },
      };
      const spy = jest
        .spyOn(syncClientService, "recoverSyncAccess")
        .mockResolvedValue({ ...signedIn, joinedAccount });

      expect(await recover()).toMatchObject({
        ok: true,
        joinedAccount,
        // The join can have replaced the profile that the screen knew.
        state: { profile: imported, savedSyncPreferences: { setupStatus: "connected" } },
      });
      expect(spy.mock.calls[0]!.at(-1)).toBe(join);
    });

    it("shows the sign-in that stands beside an unfinished join", async () => {
      const failure = { ok: false as const, errorCode: "join_unfinished" as const };
      jest
        .spyOn(syncClientService, "recoverSyncAccess")
        .mockResolvedValueOnce({ ...failure, signedIn })
        .mockResolvedValueOnce(failure);

      const shown = await recover();
      expect(shown).toMatchObject({
        ...failure,
        // Signed out meanwhile: the state is what the device holds now.
        state: {
          profile: imported,
          savedSyncPreferences: { setupStatus: "connected" },
          hasStoredSyncSecrets: false,
          hasSyncSession: false,
        },
      });
      expect(shown).not.toHaveProperty("signedIn");
      expect(await recover()).toEqual(failure);
    });
  });

  it("completes the challenge, then finishes the recovery with its token and the phrase", async () => {
    const recoveredPreferences: SyncPreferencesRecord = {
      ...selfHosted,
      setupStatus: "connected",
    };
    const completeSpy = jest.spyOn(syncTOTPService, "completeTOTPChallenge").mockResolvedValue({
      ok: true,
      auth: {
        accountID: "account-1",
        sessionToken: "session-after-totp",
        sessionExpiresAt: "2026-03-21T08:05:00.000Z",
      },
    });
    const finalizeSpy = jest
      .spyOn(syncClientService, "finalizeSyncRecoveryAfterTOTP")
      .mockResolvedValue({ ok: true, capabilities, preferences: recoveredPreferences });
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();

    const result = await completeBackupSyncRecoveryTOTPChallenge(
      storage,
      secretStore,
      createLoadedSettingsStateFixture(),
      selfHosted,
      { challengeID: "challenge-1", code: "123456", recoveryPhrase: PHRASE, start: START },
      NOW,
    );

    expect(completeSpy).toHaveBeenCalledWith(selfHosted, {
      challengeID: "challenge-1",
      code: "123456",
    });
    expect(finalizeSpy).toHaveBeenCalledWith(
      storage,
      secretStore,
      selfHosted,
      {
        sessionToken: "session-after-totp",
        recoveryPhrase: PHRASE,
        start: START,
        sessionExpiresAt: "2026-03-21T08:05:00.000Z",
        accountID: "account-1",
      },
      NOW,
      undefined,
      undefined,
      undefined,
      undefined,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.hasSyncSession).toBe(true);
      expect(result.state.syncPreferences).toEqual(recoveredPreferences);
      expect(result.state.syncCapabilities).toEqual(capabilities);
    }
  });

  it("returns a refused code without finishing the recovery", async () => {
    jest
      .spyOn(syncTOTPService, "completeTOTPChallenge")
      .mockResolvedValue({ ok: false, errorCode: "totp_invalid_code" });
    const finalizeSpy = jest.spyOn(syncClientService, "finalizeSyncRecoveryAfterTOTP");

    const result = await completeBackupSyncRecoveryTOTPChallenge(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(),
      createLoadedSettingsStateFixture(),
      selfHosted,
      { challengeID: "challenge-1", code: "000000", recoveryPhrase: PHRASE, start: START },
      NOW,
    );

    expect(result).toEqual({ ok: false, errorCode: "totp_invalid_code" });
    expect(finalizeSpy).not.toHaveBeenCalled();
  });

  it("marks a failed resume as a spent challenge", async () => {
    jest.spyOn(syncTOTPService, "completeTOTPChallenge").mockResolvedValue({
      ok: true,
      auth: {
        accountID: "account-1",
        sessionToken: "session-after-totp",
        sessionExpiresAt: "2026-03-21T08:05:00.000Z",
      },
    });
    jest
      .spyOn(syncClientService, "finalizeSyncRecoveryAfterTOTP")
      .mockResolvedValue({ ok: false, errorCode: "recovery_package_not_found" });

    const result = await completeBackupSyncRecoveryTOTPChallenge(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(),
      createLoadedSettingsStateFixture(),
      selfHosted,
      { challengeID: "challenge-1", code: "123456", recoveryPhrase: PHRASE, start: START },
      NOW,
    );

    expect(result).toEqual({
      ok: false,
      errorCode: "recovery_package_not_found",
      challengeSpent: true,
    });
  });

  it("passes the challenge's refresh token through to a managed recovery resume", async () => {
    jest.spyOn(syncTOTPService, "completeTOTPChallenge").mockResolvedValue({
      ok: true,
      auth: {
        accountID: "managed-account-1",
        sessionToken: "managed-after-totp",
        sessionExpiresAt: "2026-03-20T09:05:00.000Z",
        refreshToken: "refresh-1",
        refreshTokenExpiresAt: "2026-04-19T08:05:00.000Z",
      },
    });
    const finalizeSpy = jest
      .spyOn(syncClientService, "finalizeSyncRecoveryAfterTOTP")
      .mockResolvedValue({
        ok: true,
        capabilities: { ...capabilities, mode: "managed" },
        preferences: { ...managed, setupStatus: "connected" },
      });
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();

    const result = await completeBackupSyncRecoveryTOTPChallenge(
      storage,
      secretStore,
      createLoadedSettingsStateFixture(),
      managed,
      { challengeID: "challenge-1", code: "123456", recoveryPhrase: PHRASE, start: START },
      NOW,
    );

    expect(finalizeSpy).toHaveBeenCalledWith(
      storage,
      secretStore,
      managed,
      {
        sessionToken: "managed-after-totp",
        recoveryPhrase: PHRASE,
        start: START,
        sessionExpiresAt: "2026-03-20T09:05:00.000Z",
        accountID: "managed-account-1",
        refreshToken: "refresh-1",
        refreshTokenExpiresAt: "2026-04-19T08:05:00.000Z",
      },
      NOW,
      undefined,
      undefined,
      undefined,
      undefined,
    );
    expect(result.ok).toBe(true);
  });

  it("marks a failed managed resume as a spent challenge", async () => {
    jest.spyOn(syncTOTPService, "completeTOTPChallenge").mockResolvedValue({
      ok: true,
      auth: {
        accountID: "managed-account-1",
        sessionToken: "managed-after-totp",
        sessionExpiresAt: "2026-03-20T09:05:00.000Z",
      },
    });
    jest
      .spyOn(syncClientService, "finalizeSyncRecoveryAfterTOTP")
      .mockResolvedValue({ ok: false, errorCode: "sync_not_allowed" });

    const result = await completeBackupSyncRecoveryTOTPChallenge(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(),
      createLoadedSettingsStateFixture(),
      managed,
      { challengeID: "challenge-1", code: "123456", recoveryPhrase: PHRASE, start: START },
      NOW,
    );

    expect(result).toEqual({
      ok: false,
      errorCode: "sync_not_allowed",
      challengeSpent: true,
    });
  });
});
