import { act, renderHook } from "@testing-library/react-native";

import { getCurrentPhraseCopy } from "../../../i18n/current-phrase-copy";
import { getJoinAccountCopy } from "../../../i18n/join-account-copy";
import { getPhraseChangeCopy } from "../../../i18n/phrase-change-copy";
import { getRestartCopy } from "../../../i18n/restart-copy";
import { getSyncStateRunCopy } from "../../../i18n/sync-state-run-copy";
import {
  clearManagedPartnerInviteToken,
  readManagedPartnerInviteToken,
} from "../../../security/managed-partner-invite-token-buffer";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import * as backupSyncScreenService from "../../../services/backup-sync-screen-service";
import {
  createBackupSyncSessionCoreMock,
  createLoadedSettingsStateFixture,
} from "../../../test/create-backup-sync-session-core-mock";
import { openConfirmation } from "../../confirm/open-confirmation";
import { describeSyncAccountTwoFactor } from "../../../sync/sync-account-session-service";
import type { PhraseNews } from "../../../sync/sync-state-phrase-news";
import { useBackupSyncActions as useActionsBesideJoin } from "./useBackupSyncActions";
import { useBackupSyncJoin } from "./useBackupSyncJoin";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";

const mockDescribeTwoFactor = jest.mocked(describeSyncAccountTwoFactor);

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));

const noteReturnedKey = jest.fn();
const notePhraseNews = jest.fn();
function useBackupSyncActions(core: BackupSyncSessionCore) {
  return useActionsBesideJoin(core, useBackupSyncJoin(core), noteReturnedKey, notePhraseNews);
}

jest.mock("../../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
  openLeaveConfirmation: jest.fn(),
}));

jest.mock("../../../security/sensitive-action-auth", () => ({
  requestSensitiveActionChallenge: jest.fn(),
}));

jest.mock("../../../services/backup-sync-screen-service");

jest.mock("../../../sync/sync-account-session-service", () => ({
  describeSyncAccountTwoFactor: jest.fn(),
}));

const mockOpenConfirmation = jest.mocked(openConfirmation);
const mockRequestSensitiveActionChallenge = jest.mocked(
  requestSensitiveActionChallenge,
);
const mockUploadBackupSyncSnapshot = jest.mocked(
  backupSyncScreenService.uploadBackupSyncSnapshot,
);
const mockRestoreBackupSyncSnapshot = jest.mocked(
  backupSyncScreenService.restoreBackupSyncSnapshot,
);
const mockClearUnauthorizedBackupSyncSession = jest.mocked(
  backupSyncScreenService.clearUnauthorizedBackupSyncSession,
);

describe("useBackupSyncActions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(backupSyncScreenService.readBackupSyncSessionEpoch).mockReturnValue(7);
    clearManagedPartnerInviteToken();
  });

  describe("handleSyncNow", () => {
    it("does nothing when there is no loaded state", async () => {
      const core = createBackupSyncSessionCoreMock({ state: null });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(core.resetFeedbackMessages).not.toHaveBeenCalled();
      expect(core.saveSyncDraftIfNeeded).not.toHaveBeenCalled();
      expect(mockUploadBackupSyncSnapshot).not.toHaveBeenCalled();
      expect(result.current.isSyncingNow).toBe(false);
    });

    it("uploads nothing when sync consent is not given", async () => {
      const core = createBackupSyncSessionCoreMock({
        ensureDataSharingConsent: jest.fn().mockResolvedValue(false),
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(core.ensureDataSharingConsent).toHaveBeenCalledWith("managed_sync");
      expect(core.saveSyncDraftIfNeeded).toHaveBeenCalledTimes(1);
      expect(mockUploadBackupSyncSnapshot).not.toHaveBeenCalled();
      expect(result.current.isSyncingNow).toBe(false);
    });

    it("stops quietly without calling the service when the draft cannot be saved", async () => {
      const core = createBackupSyncSessionCoreMock({
        saveSyncDraftIfNeeded: jest.fn().mockResolvedValue(null),
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(core.resetFeedbackMessages).toHaveBeenCalledTimes(1);
      expect(core.saveSyncDraftIfNeeded).toHaveBeenCalledWith("sync");
      expect(mockUploadBackupSyncSnapshot).not.toHaveBeenCalled();
      expect(result.current.isSyncingNow).toBe(false);
    });

    it.each([
      true,
      false,
      null,
      // As every upload and restore answers while protocol v2 is off.
      undefined,
    ])("passes on what came back at the server: %s", async (hasReturnedPackage) => {
      const noted = hasReturnedPackage;
      mockRequestSensitiveActionChallenge.mockResolvedValue({ ok: true });
      mockOpenConfirmation.mockResolvedValue(true);
      const core = createBackupSyncSessionCoreMock();
      const done = { ok: true as const, state: core.state!, hasReturnedPackage };
      mockUploadBackupSyncSnapshot.mockResolvedValue(done);
      mockRestoreBackupSyncSnapshot.mockResolvedValue({ ...done, entriesLeftOut: 0 });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(() => result.current.handleSyncNow());
      expect(noteReturnedKey.mock.calls).toEqual([[noted]]);
      await act(() => result.current.handleRestoreSync());
      expect(noteReturnedKey.mock.calls).toEqual([[noted], [noted]]);
    });

    it.each<[string, PhraseNews | null | undefined]>([
      ["a change that arrived", { status: "undecided" }],
      ["no news", null],
      ["a run that did not look", undefined],
    ])("tells the device list about the phrase: %s", async (_title, phraseNews) => {
      const core = createBackupSyncSessionCoreMock();
      const news = phraseNews === undefined ? {} : { phraseNews };
      mockUploadBackupSyncSnapshot.mockResolvedValue({ ok: true, state: core.state!, ...news });
      mockRestoreBackupSyncSnapshot.mockResolvedValue({
        ok: true,
        state: core.state!,
        entriesLeftOut: 0,
        ...news,
      });
      mockRequestSensitiveActionChallenge.mockResolvedValue({ ok: true });
      mockOpenConfirmation.mockResolvedValue(true);
      const { result } = await renderHook(() => useBackupSyncActions(core));
      await act(() => result.current.handleSyncNow());
      await act(() => result.current.handleRestoreSync());
      expect(notePhraseNews.mock.calls).toEqual([[phraseNews], [phraseNews]]);
    });

    it.each([true, false])(
      "gives a change of the phrase up only after it was asked (a yes: %s)",
      async (isAgreedTo) => {
        const core = createBackupSyncSessionCoreMock();
        const answers: unknown[] = [];
        mockUploadBackupSyncSnapshot.mockImplementation(async (...args) => {
          answers.push(
            await args[4]?.confirmGivingUpPhraseChange?.({
              removes: [{ deviceID: "tablet", name: "Old tablet" }],
              isStartOver: false,
            }),
          );
          return { ok: false, errorCode: "phrase_change_waiting" } as never;
        });
        mockOpenConfirmation.mockResolvedValue(isAgreedTo);
        const { result } = await renderHook(() => useBackupSyncActions(core));
        await act(() => result.current.handleSyncNow());
        const { giveUp } = getPhraseChangeCopy("en");
        expect(mockOpenConfirmation.mock.calls).toEqual([
          [
            expect.stringMatching(/Old tablet/),
            giveUp.accept,
            core.viewData.common.cancelAction,
          ],
        ]);
        expect(mockOpenConfirmation.mock.calls[0]![0]).toContain(giveUp.prompt);
        expect(answers).toEqual([isAgreedTo]);
        expect(core.setErrorState).toHaveBeenLastCalledWith(
          expect.objectContaining({ code: "phrase_change_waiting", scope: "sync" }),
        );
      },
    );

    it("uploads with the time of the tap, not the screen's mount-time clock", async () => {
      const tapTime = new Date("2026-03-20T08:04:00.000Z");
      const core = createBackupSyncSessionCoreMock({
        readCurrentTime: jest.fn(() => tapTime),
      });
      mockUploadBackupSyncSnapshot.mockResolvedValue({ ok: true, state: core.state! });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(mockUploadBackupSyncSnapshot.mock.calls[0]?.[3]).toBe(tapTime);
      expect(tapTime).not.toEqual(core.effectiveNow);
    });

    it("wires the destructive overwrite guard to the shared confirm dialog with the expected copy", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockUploadBackupSyncSnapshot.mockImplementation(
        async (_storage, _secretStore, _state, _now, guard) => {
          await guard?.confirmUploadOverExistingBackup?.();
          return { ok: true, state: core.state! };
        },
      );
      mockOpenConfirmation.mockResolvedValue(true);
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(mockOpenConfirmation).toHaveBeenCalledWith(
        core.viewData.account.uploadOverBackupPrompt,
        core.viewData.account.uploadOverBackupAccept,
        core.viewData.common.cancelAction,
      );
    });

    it("says that records of another device can be lost, and stops with the screen", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockUploadBackupSyncSnapshot.mockImplementation(async (...args) => {
        await args[4]?.confirmUploadOverExistingBackup("entry:checksum", "other_phone");
        return { ok: true, state: core.state! };
      });
      mockOpenConfirmation.mockResolvedValue(true);
      const { result, unmount } = await renderHook(() => useBackupSyncActions(core));

      await act(() => result.current.handleSyncNow());

      expect(mockOpenConfirmation).toHaveBeenCalledWith(
        core.viewData.account.stateRun.otherPhonePrompt,
        core.viewData.account.uploadOverBackupAccept,
        core.viewData.common.cancelAction,
      );
      const isScreenOpen = mockUploadBackupSyncSnapshot.mock.calls[0]![6]!;
      expect(isScreenOpen()).toBe(true);
      await unmount();
      expect(isScreenOpen()).toBe(false);
    });

    it("says that this device lost its records, and not that another one uploaded", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockUploadBackupSyncSnapshot.mockImplementation(async (...args) => {
        await args[4]?.confirmUploadOverExistingBackup("entry", "lost_diary");
        return { ok: true, state: core.state! };
      });
      mockOpenConfirmation.mockResolvedValue(true);
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(() => result.current.handleSyncNow());

      expect(mockOpenConfirmation).toHaveBeenCalledWith(
        getRestartCopy("en").lostDiaryPrompt,
        core.viewData.account.uploadOverBackupAccept,
        core.viewData.common.cancelAction,
      );
    });

    it("says that only the earlier phrase opens a backup that waited since", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockUploadBackupSyncSnapshot.mockImplementation(async (...args) => {
        await args[4]?.confirmUploadOverExistingBackup("entry", "earlier_phrase");
        return { ok: true, state: core.state! };
      });
      mockOpenConfirmation.mockResolvedValue(true);
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(() => result.current.handleSyncNow());

      const { earlierPhrasePrompt, earlierPhraseAccept } = core.viewData.account.stateRun;
      expect(mockOpenConfirmation).toHaveBeenCalledWith(
        earlierPhrasePrompt,
        earlierPhraseAccept,
        core.viewData.common.cancelAction,
      );
    });

    it("quietly stops when the owner declines the overwrite confirm", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockUploadBackupSyncSnapshot.mockResolvedValue({
        ok: false,
        errorCode: "upload_over_backup_declined",
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(core.setErrorState).not.toHaveBeenCalled();
      expect(core.setState).not.toHaveBeenCalled();
      expect(result.current.isSyncingNow).toBe(false);
    });

    it("tears down the session and clears the pending partner invite on an unauthorized upload", async () => {
      const clearedState = createLoadedSettingsStateFixture({
        hasSyncSession: false,
      });
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: "pending-token",
      });
      mockUploadBackupSyncSnapshot.mockResolvedValue({
        ok: false,
        errorCode: "unauthorized",
      });
      mockClearUnauthorizedBackupSyncSession.mockResolvedValue({
        outcome: "signed_out",
        state: clearedState,
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(mockClearUnauthorizedBackupSyncSession).toHaveBeenCalledWith(
        core.storage,
        core.syncSecretStore,
        core.state,
        7,
        expect.any(Date),
      );
      expect(readManagedPartnerInviteToken()).toBe("");
      expect(core.setPendingPartnerInviteToken).toHaveBeenCalledWith("");
      expect(core.setState).toHaveBeenCalledWith(clearedState);
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(clearedState);
      expect(core.setErrorState).toHaveBeenCalledWith({
        code: "unauthorized",
        scope: "sync",
      });
      expect(result.current.isSyncingNow).toBe(false);
    });

    it("surfaces a non-unauthorized upload error without touching the session", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockUploadBackupSyncSnapshot.mockResolvedValue({
        ok: false,
        errorCode: "network_failed",
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(mockClearUnauthorizedBackupSyncSession).not.toHaveBeenCalled();
      expect(core.setState).not.toHaveBeenCalled();
      expect(core.setErrorState).toHaveBeenCalledWith({
        code: "network_failed",
        scope: "sync",
      });
      expect(result.current.isSyncingNow).toBe(false);
    });

    it("keeps the pending partner invite when the session stood after an unauthorized upload", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: "pending-token",
      });
      mockUploadBackupSyncSnapshot.mockResolvedValue({
        ok: false,
        errorCode: "unauthorized",
      });
      mockClearUnauthorizedBackupSyncSession.mockImplementation(
        async (_storage, _secrets, current) => ({ outcome: "kept", state: current }),
      );
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(core.setPendingPartnerInviteToken).not.toHaveBeenCalled();
      expect(core.setState).not.toHaveBeenCalled();
      expect(core.reloadPartnerAccess).not.toHaveBeenCalled();
    });

    it.each(["upload", "restore"] as const)(
      "shows the standing newer session and no error after an unauthorized %s",
      async (action) => {
        const standingState = createLoadedSettingsStateFixture({
          hasSyncSession: true,
        });
        const core = createBackupSyncSessionCoreMock({
          pendingPartnerInviteToken: "pending-token",
        });
        const refusal = { ok: false as const, errorCode: "unauthorized" as const };
        mockUploadBackupSyncSnapshot.mockResolvedValue(refusal);
        mockRestoreBackupSyncSnapshot.mockResolvedValue(refusal);
        mockRequestSensitiveActionChallenge.mockResolvedValue({ ok: true });
        mockOpenConfirmation.mockResolvedValue(true);
        mockClearUnauthorizedBackupSyncSession.mockResolvedValue({
          outcome: "superseded",
          state: standingState,
        });
        const { result } = await renderHook(() => useBackupSyncActions(core));

        await act(async () => {
          if (action === "upload") {
            await result.current.handleSyncNow();
          } else {
            await result.current.handleRestoreSync();
          }
        });

        expect(core.setState).toHaveBeenCalledWith(standingState);
        expect(core.reloadPartnerAccess).toHaveBeenCalledWith(standingState);
        expect(core.setErrorState).toHaveBeenCalledWith(null);
        expect(core.setErrorState).not.toHaveBeenCalledWith(
          expect.objectContaining({ code: "unauthorized" }),
        );
        expect(core.setPendingPartnerInviteToken).not.toHaveBeenCalled();
        expect(result.current.isSyncingNow).toBe(false);
        expect(result.current.isRestoringSync).toBe(false);
      },
    );

    it.each(["upload", "restore"] as const)(
      "keeps the name of the device that sent a wrong key, on %s",
      async (action) => {
        mockRequestSensitiveActionChallenge.mockResolvedValue({ ok: true });
        mockOpenConfirmation.mockResolvedValue(true);
        const core = createBackupSyncSessionCoreMock();
        const failed = {
          ok: false,
          errorCode: "device_key_wrong_named",
          deviceName: "Tablet",
        } as const;
        mockUploadBackupSyncSnapshot.mockResolvedValue(failed);
        mockRestoreBackupSyncSnapshot.mockResolvedValue(failed);
        const { result } = await renderHook(() => useBackupSyncActions(core));

        await act(() =>
          action === "upload" ? result.current.handleSyncNow() : result.current.handleRestoreSync(),
        );

        expect(core.setErrorState).toHaveBeenLastCalledWith({
          code: "device_key_wrong_named",
          scope: "sync",
          retryAfterSeconds: undefined,
          deviceName: "Tablet",
        });
      },
    );

    it("keeps the server's wait with a busy upload error", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockUploadBackupSyncSnapshot.mockResolvedValue({
        ok: false,
        errorCode: "server_busy",
        retryAfterSeconds: 30,
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(core.setErrorState).toHaveBeenCalledWith({
        code: "server_busy",
        scope: "sync",
        retryAfterSeconds: 30,
      });
    });

    it("marks the upload successful and refreshes partner access", async () => {
      const uploadedState = createLoadedSettingsStateFixture({
        savedSyncPreferences: {
          ...createLoadedSettingsStateFixture().savedSyncPreferences,
          lastSyncedAt: "2026-03-20T08:00:00.000Z",
        },
      });
      const core = createBackupSyncSessionCoreMock();
      mockUploadBackupSyncSnapshot.mockResolvedValue({
        ok: true,
        state: uploadedState,
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleSyncNow();
      });

      expect(core.setErrorState).toHaveBeenCalledWith(null);
      expect(core.setState).toHaveBeenCalledWith(uploadedState);
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(uploadedState);
      expect(core.setAccountStatusMessage).toHaveBeenCalledWith(
        core.viewData.account.status.uploaded,
      );
      expect(result.current.isSyncingNow).toBe(false);
    });
  });

  describe("handleRestoreSync", () => {
    beforeEach(() => {
      mockRequestSensitiveActionChallenge.mockResolvedValue({ ok: true });
      mockOpenConfirmation.mockResolvedValue(true);
    });

    it("does nothing when there is no loaded state", async () => {
      const core = createBackupSyncSessionCoreMock({ state: null });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(core.resetFeedbackMessages).not.toHaveBeenCalled();
      expect(mockRequestSensitiveActionChallenge).not.toHaveBeenCalled();
      expect(result.current.isRestoringSync).toBe(false);
    });

    it("leaves the screen idle and shows an error when the restore throws", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockRestoreBackupSyncSnapshot.mockRejectedValueOnce(new Error("storage failed"));
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(result.current.isRestoringSync).toBe(false);
      expect(core.setErrorState).toHaveBeenCalledWith({
        code: "restore_failed",
        scope: "sync",
      });
    });

    it("surfaces deviceAuthUnavailable when the device-auth challenge is unavailable", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockRequestSensitiveActionChallenge.mockResolvedValue({
        ok: false,
        reason: "unavailable",
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(core.setErrorState).toHaveBeenCalledWith({
        code: "deviceAuthUnavailableRestore",
        scope: "sync",
      });
      expect(mockOpenConfirmation).not.toHaveBeenCalled();
      expect(mockRestoreBackupSyncSnapshot).not.toHaveBeenCalled();
    });

    it("surfaces deviceAuthFailed when the device-auth challenge fails", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockRequestSensitiveActionChallenge.mockResolvedValue({
        ok: false,
        reason: "failed",
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(core.setErrorState).toHaveBeenCalledWith({
        code: "deviceAuthFailed",
        scope: "sync",
      });
      expect(mockRestoreBackupSyncSnapshot).not.toHaveBeenCalled();
    });

    it("stays silent when the device-auth challenge is cancelled by the owner", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockRequestSensitiveActionChallenge.mockResolvedValue({
        ok: false,
        reason: "cancelled",
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(core.setErrorState).not.toHaveBeenCalled();
      expect(mockRestoreBackupSyncSnapshot).not.toHaveBeenCalled();
      expect(result.current.isRestoringSync).toBe(false);
    });

    it("requests device auth with the expected prompt before confirming", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockRestoreBackupSyncSnapshot.mockResolvedValue({
        ok: true,
        entriesLeftOut: 0,
        state: core.state!,
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(mockRequestSensitiveActionChallenge).toHaveBeenCalledWith(
        core.viewData.account.restoreDeviceAuthPrompt,
      );
      expect(mockOpenConfirmation).toHaveBeenCalledWith(
        core.viewData.account.restorePrompt,
        core.viewData.account.restoreAccept,
        core.viewData.common.cancelAction,
      );
    });

    it("does not call the restore service when the owner declines the confirm", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(false);
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(mockRestoreBackupSyncSnapshot).not.toHaveBeenCalled();
      expect(result.current.isRestoringSync).toBe(false);
    });

    it("tears down the session and clears the pending partner invite on an unauthorized restore", async () => {
      const clearedState = createLoadedSettingsStateFixture({
        hasSyncSession: false,
      });
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: "pending-token",
      });
      mockRestoreBackupSyncSnapshot.mockResolvedValue({
        ok: false,
        errorCode: "unauthorized",
      });
      mockClearUnauthorizedBackupSyncSession.mockResolvedValue({
        outcome: "signed_out",
        state: clearedState,
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(mockClearUnauthorizedBackupSyncSession).toHaveBeenCalledWith(
        core.storage,
        core.syncSecretStore,
        core.state,
        7,
        expect.any(Date),
      );
      expect(readManagedPartnerInviteToken()).toBe("");
      expect(core.setPendingPartnerInviteToken).toHaveBeenCalledWith("");
      expect(core.setState).toHaveBeenCalledWith(clearedState);
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(clearedState);
      expect(core.setErrorState).toHaveBeenCalledWith({
        code: "unauthorized",
        scope: "sync",
      });
      expect(result.current.isRestoringSync).toBe(false);
    });

    it("keeps the pending partner invite when the session stood after an unauthorized restore", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: "pending-token",
      });
      mockRestoreBackupSyncSnapshot.mockResolvedValue({
        ok: false,
        errorCode: "unauthorized",
      });
      mockClearUnauthorizedBackupSyncSession.mockImplementation(
        async (_storage, _secrets, current) => ({ outcome: "kept", state: current }),
      );
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(core.setPendingPartnerInviteToken).not.toHaveBeenCalled();
      expect(core.setState).not.toHaveBeenCalled();
      expect(core.reloadPartnerAccess).not.toHaveBeenCalled();
      expect(core.setErrorState).toHaveBeenCalledWith({
        code: "unauthorized",
        scope: "sync",
      });
    });

    it("surfaces a non-unauthorized restore error without touching the session", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockRestoreBackupSyncSnapshot.mockResolvedValue({
        ok: false,
        errorCode: "network_failed",
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(mockClearUnauthorizedBackupSyncSession).not.toHaveBeenCalled();
      expect(core.setState).not.toHaveBeenCalled();
      expect(core.setErrorState).toHaveBeenCalledWith({
        code: "network_failed",
        scope: "sync",
      });
      expect(result.current.isRestoringSync).toBe(false);
    });

    it("marks the restore successful and refreshes partner access", async () => {
      const restoredState = createLoadedSettingsStateFixture({
        savedSyncPreferences: {
          ...createLoadedSettingsStateFixture().savedSyncPreferences,
          lastSyncedAt: "2026-03-20T08:00:00.000Z",
        },
      });
      const core = createBackupSyncSessionCoreMock();
      mockRestoreBackupSyncSnapshot.mockResolvedValue({
        ok: true,
        entriesLeftOut: 0,
        state: restoredState,
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(core.setErrorState).toHaveBeenCalledWith(null);
      expect(core.setState).toHaveBeenCalledWith(restoredState);
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(restoredState);
      expect(core.setAccountStatusMessage).toHaveBeenCalledWith(
        core.viewData.account.status.restored,
        "success",
      );
      expect(result.current.isRestoringSync).toBe(false);
    });

    it("says how many damaged entries the restore left out", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockRestoreBackupSyncSnapshot.mockResolvedValue({
        ok: true,
        entriesLeftOut: 3,
        state: core.state!,
      });
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(core.setAccountStatusMessage).toHaveBeenCalledWith(
        "Encrypted backup copy restored from the sync server. Damaged entries left out: 3",
        "info",
      );
    });

    function restoreThroughOlderBackupGuard(core: ReturnType<typeof createBackupSyncSessionCoreMock>) {
      mockRestoreBackupSyncSnapshot.mockImplementation(
        async (_storage, _secretStore, _state, _now, guard) => {
          const confirmed = (await guard?.confirmRestoreOlderBackup()) ?? false;
          return confirmed
            ? { ok: true, state: core.state!, entriesLeftOut: 0 }
            : { ok: false, errorCode: "restore_older_backup_declined" };
        },
      );
    }

    it("cancels the restore quietly when the older-backup confirm is dismissed", async () => {
      const core = createBackupSyncSessionCoreMock();
      restoreThroughOlderBackupGuard(core);
      mockOpenConfirmation.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(mockOpenConfirmation).toHaveBeenLastCalledWith(
        core.viewData.account.restoreOlderBackupPrompt,
        core.viewData.account.restoreOlderBackupAccept,
        core.viewData.common.cancelAction,
      );
      expect(core.setErrorState).not.toHaveBeenCalled();
      expect(core.setState).not.toHaveBeenCalled();
      expect(core.setAccountStatusMessage).not.toHaveBeenCalled();
      expect(result.current.isRestoringSync).toBe(false);
    });

    it("restores after the older-backup confirm is accepted", async () => {
      const core = createBackupSyncSessionCoreMock();
      restoreThroughOlderBackupGuard(core);
      mockOpenConfirmation.mockResolvedValue(true);
      const { result } = await renderHook(() => useBackupSyncActions(core));

      await act(async () => {
        await result.current.handleRestoreSync();
      });

      expect(mockOpenConfirmation).toHaveBeenCalledTimes(2);
      expect(core.setState).toHaveBeenCalledWith(core.state);
      expect(core.setAccountStatusMessage).toHaveBeenCalledWith(
        core.viewData.account.status.restored,
        "success",
      );
      expect(result.current.isRestoringSync).toBe(false);
    });
  });
});

describe("useBackupSyncActions recovery-key step-up", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearManagedPartnerInviteToken();
  });

  async function openPrompt(errorCode: string, twoFactorEnabled?: boolean) {
    const core = createBackupSyncSessionCoreMock();
    if (twoFactorEnabled !== undefined) {
      mockDescribeTwoFactor.mockResolvedValue({
        twoFactorEnabled,
        accountLogin: null,
      });
    }
    mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
      ok: false,
      errorCode,
    } as never);
    const { result } = await renderHook(() => useBackupSyncActions(core));
    await act(async () => {
      await result.current.handleSyncNow();
    });
    return { core, result };
  }

  it.each([
    [true, true],
    [false, false],
  ])(
    "step_up_required opens the prompt (2FA %s -> codeRequired %s)",
    async (twoFactorEnabled, codeRequired) => {
      const { result, core } = await openPrompt(
        "recovery_key_step_up_required",
        twoFactorEnabled,
      );

      expect(result.current.recoveryKeyStepUpPrompt).toEqual({
        codeRequired,
        errorCode: null,
      });
      expect(result.current.isSyncingNow).toBe(false);
      expect(core.setErrorState).not.toHaveBeenCalled();
    },
  );

  it("shows the code field when the 2FA status cannot be read", async () => {
    mockDescribeTwoFactor.mockResolvedValue(null);
    const { result } = await openPrompt("recovery_key_step_up_required");

    expect(result.current.recoveryKeyStepUpPrompt?.codeRequired).toBe(true);
  });

  it("keeps the prompt open with a wait message when the step-up is rate limited", async () => {
    const { result } = await openPrompt("recovery_key_step_up_required", false);
    mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
      ok: false,
      errorCode: "recovery_key_step_up_rate_limited",
    } as never);

    await act(async () => {
      await result.current.handleSubmitRecoveryKeyStepUp({ currentPassword: "pw" });
    });

    expect(result.current.recoveryKeyStepUpPrompt).toEqual({
      codeRequired: false,
      errorCode: "rate_limited",
    });
  });

  it("a step-up retry does not ask the overwrite confirm the same attempt passed", async () => {
    mockDescribeTwoFactor.mockResolvedValue({
      twoFactorEnabled: false,
      accountLogin: null,
    });
    mockOpenConfirmation.mockResolvedValue(true);
    mockUploadBackupSyncSnapshot.mockImplementationOnce(
      async (_storage, _secrets, _state, _now, guard) => {
        await guard?.confirmUploadOverExistingBackup();
        return { ok: false, errorCode: "recovery_key_step_up_required" } as never;
      },
    );
    const core = createBackupSyncSessionCoreMock();
    const { result } = await renderHook(() => useBackupSyncActions(core));
    await act(async () => {
      await result.current.handleSyncNow();
    });
    expect(mockOpenConfirmation).toHaveBeenCalledTimes(1);
    mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
      ok: false,
      errorCode: "network_failed",
    } as never);

    await act(async () => {
      await result.current.handleSubmitRecoveryKeyStepUp({ currentPassword: "pw" });
    });

    const guard = mockUploadBackupSyncSnapshot.mock.calls[1]?.[4];
    await expect(guard?.confirmUploadOverExistingBackup()).resolves.toBe(true);
    expect(mockOpenConfirmation).toHaveBeenCalledTimes(1);
  });

  it("a step-up retry asks again when the probe state changed since the confirm", async () => {
    mockDescribeTwoFactor.mockResolvedValue({
      twoFactorEnabled: false,
      accountLogin: null,
    });
    mockOpenConfirmation.mockResolvedValue(true);
    mockUploadBackupSyncSnapshot.mockImplementationOnce(
      async (_storage, _secrets, _state, _now, guard) => {
        await guard?.confirmUploadOverExistingBackup("none");
        return { ok: false, errorCode: "recovery_key_step_up_required" } as never;
      },
    );
    const core = createBackupSyncSessionCoreMock();
    const { result } = await renderHook(() => useBackupSyncActions(core));
    await act(async () => {
      await result.current.handleSyncNow();
    });
    mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
      ok: false,
      errorCode: "network_failed",
    } as never);

    await act(async () => {
      await result.current.handleSubmitRecoveryKeyStepUp({ currentPassword: "pw" });
    });

    const guard = mockUploadBackupSyncSnapshot.mock.calls[1]?.[4];
    await expect(guard?.confirmUploadOverExistingBackup("none")).resolves.toBe(true);
    expect(mockOpenConfirmation).toHaveBeenCalledTimes(1);
    await expect(guard?.confirmUploadOverExistingBackup("7:aa")).resolves.toBe(true);
    expect(mockOpenConfirmation).toHaveBeenCalledTimes(2);
  });

  it("a step-up retry still asks the overwrite confirm the opening attempt never passed", async () => {
    const { result } = await openPrompt("recovery_key_step_up_required", false);
    mockOpenConfirmation.mockResolvedValue(false);
    mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
      ok: false,
      errorCode: "network_failed",
    } as never);

    await act(async () => {
      await result.current.handleSubmitRecoveryKeyStepUp({ currentPassword: "pw" });
    });

    const guard = mockUploadBackupSyncSnapshot.mock.calls[1]?.[4];
    await expect(guard?.confirmUploadOverExistingBackup()).resolves.toBe(false);
    expect(mockOpenConfirmation).toHaveBeenCalledTimes(1);
  });

  it("retires the prompt once the loaded session changes, and its submit uploads nothing", async () => {
    mockDescribeTwoFactor.mockResolvedValue({
      twoFactorEnabled: false,
      accountLogin: null,
    });
    mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
      ok: false,
      errorCode: "recovery_key_step_up_required",
    } as never);
    const firstCore = createBackupSyncSessionCoreMock();
    const { result, rerender } = await renderHook(
      (core: ReturnType<typeof createBackupSyncSessionCoreMock>) =>
        useBackupSyncActions(core),
      { initialProps: firstCore },
    );
    await act(async () => {
      await result.current.handleSyncNow();
    });
    expect(result.current.recoveryKeyStepUpPrompt).not.toBeNull();

    const nextState = createLoadedSettingsStateFixture();
    await rerender(
      createBackupSyncSessionCoreMock({
        state: nextState,
        saveSyncDraftIfNeeded: jest.fn().mockResolvedValue(nextState),
      }),
    );
    expect(result.current.recoveryKeyStepUpPrompt).toBeNull();

    await act(async () => {
      await result.current.handleSubmitRecoveryKeyStepUp({ currentPassword: "pw" });
    });
    expect(mockUploadBackupSyncSnapshot).toHaveBeenCalledTimes(1);
  });

  it("code_required forces the code field", async () => {
    const { result } = await openPrompt("recovery_key_code_required");

    expect(result.current.recoveryKeyStepUpPrompt).toEqual({
      codeRequired: true,
      errorCode: null,
    });
  });

  it("invalid_current_password keeps the code field as it was", async () => {
    const { result, core } = await openPrompt(
      "recovery_key_step_up_required",
      true,
    );

    mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
      ok: false,
      errorCode: "invalid_current_password",
    } as never);
    await act(async () => {
      await result.current.handleSubmitRecoveryKeyStepUp({
        currentPassword: "wrong",
        code: "123456",
      });
    });
    expect(result.current.recoveryKeyStepUpPrompt).toEqual({
      codeRequired: true,
      errorCode: "invalid_current_password",
    });

    mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
      ok: false,
      errorCode: "invalid_current_password",
    } as never);
    await act(async () => {
      await result.current.handleSubmitRecoveryKeyStepUp({
        currentPassword: "wrong",
      });
    });
    expect(result.current.recoveryKeyStepUpPrompt).toEqual({
      codeRequired: false,
      errorCode: "invalid_current_password",
    });
    expect(core.setErrorState).not.toHaveBeenCalled();
  });

  it.each(["totp_invalid_code", "totp_replayed"])(
    "%s forces the code field and keeps the prompt open",
    async (errorCode) => {
      const { result, core } = await openPrompt(
        "recovery_key_step_up_required",
        false,
      );
      mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
        ok: false,
        errorCode,
      } as never);

      await act(async () => {
        await result.current.handleSubmitRecoveryKeyStepUp({
          currentPassword: "pw",
        });
      });

      expect(result.current.recoveryKeyStepUpPrompt).toEqual({
        codeRequired: true,
        errorCode,
      });
      expect(core.setErrorState).not.toHaveBeenCalled();
    },
  );

  it("submit passes the step-up as the sixth upload argument and success clears the prompt", async () => {
    const { result, core } = await openPrompt(
      "recovery_key_step_up_required",
      true,
    );
    const uploadedState = createLoadedSettingsStateFixture();
    mockUploadBackupSyncSnapshot.mockResolvedValueOnce({
      ok: true,
      state: uploadedState,
    } as never);

    await act(async () => {
      await result.current.handleSubmitRecoveryKeyStepUp({
        currentPassword: "pw",
        code: "123456",
      });
    });

    expect(mockUploadBackupSyncSnapshot.mock.calls[1]?.[5]).toEqual({
      currentPassword: "pw",
      code: "123456",
    });
    expect(result.current.recoveryKeyStepUpPrompt).toBeNull();
    expect(core.setState).toHaveBeenCalledWith(uploadedState);
  });

  it("cancel clears the prompt", async () => {
    const { result } = await openPrompt("recovery_key_code_required");

    await act(() => {
      result.current.handleCancelRecoveryKeyStepUp();
    });

    expect(result.current.recoveryKeyStepUpPrompt).toBeNull();
  });

  it("a declined overwrite does not open the prompt", async () => {
    const declined = await openPrompt("upload_over_backup_declined");
    expect(declined.result.current.recoveryKeyStepUpPrompt).toBeNull();
  });

  it("other errors do not open the prompt", async () => {
    const other = await openPrompt("network_failed");
    expect(other.result.current.recoveryKeyStepUpPrompt).toBeNull();
    expect(other.core.setErrorState).toHaveBeenCalledWith({
      code: "network_failed",
      scope: "sync",
    });
  });
});

describe("the current recovery phrase after a refused upload", () => {
  const mockAdopt = jest.mocked(backupSyncScreenService.adoptBackupSyncRecoveryPhrase);
  const copy = getCurrentPhraseCopy("en");
  const phrase = "made-up phrase";

  beforeEach(() => {
    jest.clearAllMocks();
    clearManagedPartnerInviteToken();
  });

  async function submit(
    outcome:
      | Awaited<ReturnType<typeof backupSyncScreenService.adoptBackupSyncRecoveryPhrase>>
      | Error,
    overrides: Partial<BackupSyncSessionCore> = {},
  ) {
    const core = createBackupSyncSessionCoreMock({
      errorState: { code: "managed_recovery_key_overwrite", scope: "sync" },
      ...overrides,
    });
    if (outcome instanceof Error) {
      mockAdopt.mockRejectedValue(outcome);
    } else {
      mockAdopt.mockResolvedValue(outcome);
    }
    const { result } = await renderHook(() => useBackupSyncActions(core));
    await act(() => result.current.handleSubmitCurrentPhrase(phrase));
    expect(result.current.isAdoptingPhrase).toBe(false);
    return { core, result, errors: core.viewData.account.errors };
  }

  describe("asked for by the first backup", () => {
    const mockConfirm = jest.mocked(backupSyncScreenService.confirmBackupSyncRecoveryPhrase);
    const needed = { errorState: { code: "recovery_phrase_needed", scope: "sync" as const } };

    it("is confirmed on this device and replaces no key", async () => {
      mockConfirm.mockResolvedValue("confirmed");
      const { core } = await submit({ ok: true }, needed);
      expect(mockConfirm).toHaveBeenCalledWith(core.syncSecretStore, phrase);
      expect(mockAdopt).not.toHaveBeenCalled();
      expect(core.setErrorState).toHaveBeenCalledWith(null);
      expect(core.setAccountStatusMessage).toHaveBeenCalledWith(
        core.viewData.account.stateRun.phraseAccepted,
      );
    });

    it.each([
      ["wrong_phrase", getSyncStateRunCopy("en").phraseWrong],
      ["not_prepared", getSyncStateRunCopy("en").phraseSuperseded],
      ["a throw", copy.errors.failed],
    ] as const)("keeps the refusal and explains %s", async (outcome, message) => {
      if (outcome === "a throw") {
        mockConfirm.mockRejectedValue(new Error("keychain"));
      } else {
        mockConfirm.mockResolvedValue(outcome);
      }
      const { core, result } = await submit({ ok: true }, needed);
      expect(result.current.currentPhraseErrorMessage).toBe(message);
      expect(core.setErrorState).not.toHaveBeenCalled();
    });
  });

  it("shows what a join has put on this device", async () => {
    const base = createLoadedSettingsStateFixture();
    const state = { ...base, profile: { ...base.profile, cycleLength: 35 } };
    const joinedAccount = {
      stillListed: [],
      entriesLeftOut: 0,
      hasOtherBackup: false,
      leftSessions: { sessions: "ended" as const, openSessions: [] },
    };
    const { core } = await submit({ ok: true, state, joinedAccount });
    const [update] = jest.mocked(core.setState).mock.calls.at(-1)!;
    expect((update as (current: typeof base) => unknown)(base)).toMatchObject({
      profile: state.profile,
    });
    expect(core.setErrorState).toHaveBeenCalledWith(null);
    expect(core.reloadPartnerAccess).toHaveBeenCalledWith(state);
    expect(core.setAccountStatusMessage).toHaveBeenLastCalledWith(
      getJoinAccountCopy("en").joined.status,
    );
  });

  it("shows what a join that stopped has left on this device, under its error", async () => {
    const base = createLoadedSettingsStateFixture();
    const state = { ...base, profile: { ...base.profile, cycleLength: 35 } };
    const { core, result } = await submit({
      ok: false,
      errorCode: "join_unfinished_diary_taken",
      state,
    });
    const [update] = jest.mocked(core.setState).mock.calls.at(-1)!;
    expect((update as (current: typeof base) => unknown)(base)).toMatchObject({
      profile: state.profile,
    });
    expect(core.setErrorState).toHaveBeenLastCalledWith(
      expect.objectContaining({ code: "join_unfinished_diary_taken", scope: "sync" }),
    );
    expect(core.setGeneratedRecoveryPhrase).toHaveBeenCalledWith("");
    expect(core.reloadPartnerAccess).toHaveBeenCalledWith(state);
    expect(result.current.currentPhraseErrorMessage).toBe("");
  });

  it("names the device that a refusal is about", async () => {
    const { result } = await submit({
      ok: false,
      errorCode: "device_key_wrong_named",
      deviceName: "Old $& phone",
    });
    expect(result.current.currentPhraseErrorMessage).toContain("\u2068Old $& phone\u2069");
    expect(result.current.currentPhraseErrorMessage).not.toContain("%s");
  });

  it("explains the phrase of a join before it is entered", async () => {
    const core = createBackupSyncSessionCoreMock({
      errorState: { code: "device_not_joined", scope: "sync" },
    });
    const { result } = await renderHook(() => useBackupSyncActions(core));
    expect(result.current.offersCurrentPhrase).toBe(true);
    expect(result.current.currentPhraseCopy.hint).toBe(getJoinAccountCopy("en").phraseHint);
  });

  it("is not taken without a refusal that asks for it", async () => {
    const { result } = await submit({ ok: true }, { errorState: null });
    expect(result.current.offersCurrentPhrase).toBe(false);
    expect(mockAdopt).not.toHaveBeenCalled();
  });

  it.each([
    ["sign_in_superseded", copy.errors.superseded],
    ["sync_not_prepared", copy.errors.superseded],
    ["recovery_phrase_required", copy.errors.wrongPhrase],
    ["invalid_recovery_phrase", copy.errors.wrongPhrase],
    ["generic", copy.errors.failed],
    // The stored connection cannot be read.
    ["connection_replaced", copy.errors.superseded],
  ] as const)("keeps the refusal and explains %s", async (errorCode, message) => {
    const { core, result } = await submit({ ok: false, errorCode });
    expect(result.current.currentPhraseErrorMessage).toBe(message);
    expect(result.current.offersCurrentPhrase).toBe(true);
    expect(core.setErrorState).not.toHaveBeenCalled();
    expect(core.setState).not.toHaveBeenCalled();
  });

  it("keeps the refusal when the check throws", async () => {
    const { core, result } = await submit(new Error("keychain"));
    expect(result.current.currentPhraseErrorMessage).toBe(copy.errors.failed);
    expect(core.setErrorState).not.toHaveBeenCalled();
  });

  it("says when to try again", async () => {
    const { result, errors } = await submit({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 30,
    });
    expect(result.current.currentPhraseErrorMessage).toContain(
      errors.retryInSeconds.replace("%s", "30"),
    );
  });

  it("shows the stored connection when it was replaced meanwhile", async () => {
    const { core, result } = await submit(
      { ok: false, errorCode: "connection_replaced" },
      { reloadStoredState: jest.fn().mockResolvedValue(createLoadedSettingsStateFixture()) },
    );
    expect(core.setErrorState).toHaveBeenCalledWith(null);
    expect(result.current.currentPhraseErrorMessage).toBe("");
  });

  it("ends a session the server refused, and keeps one established since", async () => {
    const signedOut = createLoadedSettingsStateFixture({ hasSyncSession: false });
    mockClearUnauthorizedBackupSyncSession.mockResolvedValue({
      outcome: "signed_out",
      state: signedOut,
    });
    const ended = await submit({ ok: false, errorCode: "unauthorized" });
    expect(ended.core.setState).toHaveBeenCalledWith(signedOut);
    expect(ended.core.setErrorState).toHaveBeenCalledWith({
      code: "unauthorized",
      scope: "sync",
    });

    const standing = createLoadedSettingsStateFixture();
    mockClearUnauthorizedBackupSyncSession.mockResolvedValue({
      outcome: "superseded",
      state: standing,
    });
    const kept = await submit({ ok: false, errorCode: "unauthorized" });
    expect(kept.core.setState).toHaveBeenCalledWith(standing);
    expect(jest.mocked(kept.core.setErrorState).mock.calls).toEqual([[null]]);
  });

  it.each(["device_not_joined", "device_removed", "device_list_refused"])(
    "sends a device that was signed out before it had joined back to the sign-in: %s",
    async (code) => {
      mockClearUnauthorizedBackupSyncSession.mockResolvedValue({
        outcome: "signed_out",
        state: createLoadedSettingsStateFixture({ hasSyncSession: false }),
      });
      const { core } = await submit(
        { ok: false, errorCode: "unauthorized" },
        { errorState: { code, scope: "sync" } },
      );
      expect(core.setErrorState).toHaveBeenLastCalledWith({
        code: "signed_out_before_join",
        scope: "sync",
      });
    },
  );

  it("changes nothing on a screen that lost its state meanwhile", async () => {
    const { core } = await submit({ ok: true });
    const update = jest.mocked(core.setState).mock.calls[0]![0] as (
      current: BackupSyncSessionCore["state"],
    ) => BackupSyncSessionCore["state"];
    expect(update(null)).toBeNull();
  });
});
