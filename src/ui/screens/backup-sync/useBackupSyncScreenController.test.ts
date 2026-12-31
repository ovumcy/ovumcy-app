import { act, renderHook, waitFor } from "@testing-library/react-native";

import { selectAccountChangeRecoveryCopy } from "../../../i18n/account-change-recovery-copy";
import { getCurrentPhraseCopy } from "../../../i18n/current-phrase-copy";
import { selectManagedRecoveryRotationCopy } from "../../../i18n/managed-recovery-rotation-copy";
import { selectRecoveryKeyStepUpCopy } from "../../../i18n/recovery-key-stepup-copy";
import { clearManagedPartnerInviteToken } from "../../../security/managed-partner-invite-token-buffer";
import {
  createBackupSyncSessionCoreMock,
  createLoadedSettingsStateFixture,
} from "../../../test/create-backup-sync-session-core-mock";
import { openLeaveConfirmation } from "../../confirm/open-confirmation";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";
import { useBackupSyncSessionCore } from "./useBackupSyncSessionCore";
import { useBackupSyncRecoveryMaterials } from "./useBackupSyncRecoveryMaterials";
import { useBackupSyncAccountConnection } from "./useBackupSyncAccountConnection";
import { useBackupSyncActions } from "./useBackupSyncActions";
import { getJoinAccountCopy } from "../../../i18n/join-account-copy";
import { type BackupSyncJoin, useBackupSyncJoin } from "./useBackupSyncJoin";
import { useBackupSyncDeviceCode } from "./useBackupSyncDeviceCode";
import { getPhraseChangeCopy } from "../../../i18n/phrase-change-copy";
import { getSignedDevicesCopy } from "../../../i18n/signed-devices-copy";
import {
  type BackupSyncSignedDevicesConcern,
  useBackupSyncSignedDevices,
} from "./useBackupSyncSignedDevices";
import { useBackupSyncManagedPlan } from "./useBackupSyncManagedPlan";
import { useBackupSyncPartnerAccess } from "./useBackupSyncPartnerAccess";
import { useBackupSyncAccountDeletion } from "./useBackupSyncAccountDeletion";
import { useBackupSyncDeviceManagement } from "./useBackupSyncDeviceManagement";
import { useBackupSyncGuestUpgrade } from "./useBackupSyncGuestUpgrade";
import { useBackupSyncScreenController } from "./useBackupSyncScreenController";

// "mock"-prefixed names are required here: babel-plugin-jest-hoist only
// allows references inside a jest.mock(...) factory when the identifier
// starts with "mock" (the factory is hoisted above these declarations).
let mockPreventRemoveCallback:
  | ((options: { data: { action: { type: string } } }) => void)
  | null = null;

jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: (
    preventRemove: boolean,
    callback: (options: { data: { action: { type: string } } }) => void,
  ) => {
    mockPreventRemoveCallback = preventRemove ? callback : null;
  },
}));

jest.mock("../../confirm/open-confirmation", () => ({
  openLeaveConfirmation: jest.fn(),
}));

jest.mock(
  "../../../security/managed-partner-invite-token-buffer",
  () => ({
    clearManagedPartnerInviteToken: jest.fn(),
  }),
);

// An explicit factory (rather than a bare jest.mock(path) automock) avoids
// Jest ever loading the real module -- which transitively imports
// expo-router, and expo-router's own internals need more of
// expo-router/react-navigation than the lightweight mock below provides.
jest.mock("./useBackupSyncSessionCore", () => ({
  useBackupSyncSessionCore: jest.fn(),
}));
jest.mock("./useBackupSyncRecoveryMaterials");
jest.mock("./useBackupSyncAccountConnection");
jest.mock("./useBackupSyncActions");
jest.mock("./useBackupSyncJoin", () => ({ useBackupSyncJoin: jest.fn() }));
jest.mock("./useBackupSyncDeviceCode", () => ({ useBackupSyncDeviceCode: jest.fn() }));
jest.mock("./useBackupSyncSignedDevices", () => ({ useBackupSyncSignedDevices: jest.fn() }));
jest.mock("./useBackupSyncManagedPlan");
jest.mock("./useBackupSyncPartnerAccess");
jest.mock("./useBackupSyncAccountDeletion");
jest.mock("./useBackupSyncDeviceManagement");
jest.mock("./useBackupSyncGuestUpgrade");
jest.mock("./useBackupSyncPendingReset", () => ({
  useBackupSyncPendingReset: jest.fn(() => null),
}));

const mockUseBackupSyncSessionCore = jest.mocked(useBackupSyncSessionCore);
const mockUseBackupSyncRecoveryMaterials = jest.mocked(
  useBackupSyncRecoveryMaterials,
);
const mockUseBackupSyncAccountConnection = jest.mocked(
  useBackupSyncAccountConnection,
);
const mockUseBackupSyncActions = jest.mocked(useBackupSyncActions);
const mockUseBackupSyncJoin = jest.mocked(useBackupSyncJoin);
const mockUseBackupSyncDeviceCode = jest.mocked(useBackupSyncDeviceCode);
const mockUseBackupSyncSignedDevices = jest.mocked(useBackupSyncSignedDevices);
const mockUseBackupSyncManagedPlan = jest.mocked(useBackupSyncManagedPlan);
const mockUseBackupSyncPartnerAccess = jest.mocked(useBackupSyncPartnerAccess);
const mockUseBackupSyncAccountDeletion = jest.mocked(
  useBackupSyncAccountDeletion,
);
const mockUseBackupSyncDeviceManagement = jest.mocked(
  useBackupSyncDeviceManagement,
);
const mockUseBackupSyncGuestUpgrade = jest.mocked(useBackupSyncGuestUpgrade);
const mockOpenLeaveConfirmation = jest.mocked(openLeaveConfirmation);
const mockClearManagedPartnerInviteToken = jest.mocked(
  clearManagedPartnerInviteToken,
);

function createRecoveryMaterialsFixture(
  overrides: Partial<ReturnType<typeof useBackupSyncRecoveryMaterials>> = {},
): ReturnType<typeof useBackupSyncRecoveryMaterials> {
  return {
    isPreparingSync: false,
    isRotatingRecoveryPhrase: false,
    isExportingRecoveryPhrase: false,
    managedRecoveryRotationCopy: selectManagedRecoveryRotationCopy("en"),
    managedRecoveryRotationStepUpPrompt: null,
    accountChangeRecoveryCopy: selectAccountChangeRecoveryCopy("en"),
    accountChangeRecoveryPhrase: "none",
    handlePrepareSyncSetup: jest.fn(),
    handleRevealAccountChangeRecoveryPhrase: jest.fn(),
    handleSubmitManagedRecoveryRotationStepUp: jest.fn(),
    handleCancelManagedRecoveryRotationStepUp: jest.fn(),
    handleAcknowledgeRecoveryCode: jest.fn(),
    handleAcknowledgeRecoveryPhrase: jest.fn(),
    handleExportRecoveryPhrase: jest.fn(),
    ...overrides,
  };
}

function createAccountConnectionFixture(
  overrides: Partial<ReturnType<typeof useBackupSyncAccountConnection>> = {},
): ReturnType<typeof useBackupSyncAccountConnection> {
  return {
    accountLoginValue: "",
    setAccountLoginValue: jest.fn(),
    accountPasswordValue: "",
    setAccountPasswordValue: jest.fn(),
    isAuthenticatingSync: false,
    isRecoveringSync: false,
    isDisconnectingSync: false,
    pendingTOTPChallenge: null,
    totpChallengeCode: "",
    setTotpChallengeCode: jest.fn(),
    handleConnectSync: jest.fn(),
    handleSubmitTOTPChallenge: jest.fn(),
    handleCancelTOTPChallenge: jest.fn(),
    handleRecoverSync: jest.fn(),
    handleDisconnectSync: jest.fn(),
    ...overrides,
  };
}

function createActionsFixture(
  overrides: Partial<ReturnType<typeof useBackupSyncActions>> = {},
): ReturnType<typeof useBackupSyncActions> {
  return {
    isRestoringSync: false,
    isSyncingNow: false,
    handleSyncNow: jest.fn(),
    handleRestoreSync: jest.fn(),
    recoveryKeyStepUpPrompt: null,
    handleSubmitRecoveryKeyStepUp: jest.fn(),
    handleCancelRecoveryKeyStepUp: jest.fn(),
    offersCurrentPhrase: false,
    currentPhraseCopy: getCurrentPhraseCopy("en"),
    currentPhraseErrorMessage: "",
    isAdoptingPhrase: false,
    handleSubmitCurrentPhrase: jest.fn(),
    ...overrides,
  };
}

const joinCopy = getJoinAccountCopy("en");

function createJoinFixture(overrides: Partial<BackupSyncJoin> = {}): BackupSyncJoin {
  return {
    copy: joinCopy,
    question: null,
    choice: null,
    notice: "",
    isConfirming: false,
    isWorking: false,
    joinedAccount: null,
    run: jest.fn(),
    isScreenOpen: jest.fn(() => true),
    showJoined: jest.fn(),
    showUnfinished: jest.fn(),
    settleOtherBackup: jest.fn(),
    settleStillListed: jest.fn(),
    dismissJoinedAccount: jest.fn(),
    handleChangeCode: jest.fn(),
    handleContinue: jest.fn(),
    handleCancel: jest.fn(),
    ...overrides,
  };
}

function createDeviceCodeFixture(
  overrides: Partial<ReturnType<typeof useBackupSyncDeviceCode>> = {},
): ReturnType<typeof useBackupSyncDeviceCode> {
  return {
    copy: joinCopy.ownCode,
    isOffered: false,
    view: null,
    show: jest.fn(),
    close: jest.fn(),
    ...overrides,
  };
}

/** What the controller itself reads. What the screens show is in BackupSyncScreen.devices.test.tsx. */
function createSignedDevicesFixture(
  overrides: Partial<BackupSyncSignedDevicesConcern> = {},
): BackupSyncSignedDevicesConcern {
  return {
    copy: getSignedDevicesCopy("en"),
    isOffered: false,
    view: null,
    stage: null,
    open: jest.fn(),
    close: jest.fn(),
    phraseCopy: getPhraseChangeCopy("en"),
    statement: null,
    firstPhraseMessage: "",
    isConfirming: false,
    cancel: jest.fn(),
    changePhrase: jest.fn(),
    ...overrides,
  } as Partial<BackupSyncSignedDevicesConcern> as BackupSyncSignedDevicesConcern;
}

const QUESTION: Pick<BackupSyncJoin, "question" | "choice"> = {
  question: {
    devices: [],
    diary: "replaced",
    leavesOldPlace: false,
    waitingLeavesOut: null,
    readCode: () => ({ ok: false, reason: "mistyped" }),
    problem: null,
  },
  choice: {
    fields: [],
    devices: [],
    keepCodes: [],
    hasRefusedCode: false,
    differsFromWaiting: false,
    canContinue: true,
  },
};

function createManagedPlanFixture(
  overrides: Partial<ReturnType<typeof useBackupSyncManagedPlan>> = {},
): ReturnType<typeof useBackupSyncManagedPlan> {
  return {
    handleRetryPlanCheck: jest.fn(),
    handleDismissOffer: jest.fn(),
    handleOfferCTAPress: jest.fn(),
    ...overrides,
  };
}

function createPartnerAccessFixture(
  overrides: Partial<ReturnType<typeof useBackupSyncPartnerAccess>> = {},
): ReturnType<typeof useBackupSyncPartnerAccess> {
  return {
    partnerInviteAccessLevel: "summary",
    setPartnerInviteAccessLevel: jest.fn(),
    partnerInviteLink: "",
    setPartnerInviteLink: jest.fn(),
    isPartnerBusy: false,
    handleIssuePartnerInvite: jest.fn(),
    handleAcceptPartnerInvite: jest.fn(),
    handleAcceptPartnerInviteAsGuest: jest.fn(),
    handleChoosePartnerSignIn: jest.fn(),
    handleRevokePartnerInvite: jest.fn(),
    handleRevokePartnerGrant: jest.fn(),
    handleOpenPartnerGrant: jest.fn(),
    ...overrides,
  };
}

function createAccountDeletionFixture(
  overrides: Partial<ReturnType<typeof useBackupSyncAccountDeletion>> = {},
): ReturnType<typeof useBackupSyncAccountDeletion> {
  return {
    accountDeletionStepUpPrompt: null,
    accountDeletionStepUpMode: null,
    isDeletingAccount: false,
    handleDeleteAccount: jest.fn(),
    handleSubmitAccountDeletionStepUp: jest.fn(),
    handleCancelAccountDeletionStepUp: jest.fn(),
    ...overrides,
  };
}

function createDeviceManagementFixture(
  overrides: Partial<ReturnType<typeof useBackupSyncDeviceManagement>> = {},
): ReturnType<typeof useBackupSyncDeviceManagement> {
  return {
    deviceListItems: [],
    deviceRemovalStepUpCopy: selectRecoveryKeyStepUpCopy("en"),
    deviceRemovalStepUpPrompt: null,
    isDeviceBusy: false,
    deviceErrorMessage: "",
    deviceStatusMessage: "",
    handleCancelDeviceRemovalStepUp: jest.fn(),
    handleLoadDevices: jest.fn(),
    handleRemoveDevice: jest.fn(),
    handleSubmitDeviceRemovalStepUp: jest.fn(),
    ...overrides,
  };
}

function createGuestUpgradeFixture(
  overrides: Partial<ReturnType<typeof useBackupSyncGuestUpgrade>> = {},
): ReturnType<typeof useBackupSyncGuestUpgrade> {
  return {
    isGuestPartner: false,
    nudgeMessage: "",
    isFormOpen: false,
    passwordValue: "",
    setPasswordValue: jest.fn(),
    isSubmitting: false,
    formErrorMessage: "",
    generatedAccountLogin: "",
    generatedRecoveryCode: "",
    handleTapKeepAccess: jest.fn(),
    handleCancelForm: jest.fn(),
    handleSubmitUpgrade: jest.fn(),
    handleAcknowledgeUpgradeRecoveryCode: jest.fn(),
    ...overrides,
  };
}

/** Wires every concern-hook mock to a sensible default and returns the
 * session-core mock so a test can override just the pieces it cares about. */
function setUpLoadedController(
  coreOverrides: Partial<BackupSyncSessionCore> = {},
): BackupSyncSessionCore {
  const core = createBackupSyncSessionCoreMock(coreOverrides);
  mockUseBackupSyncSessionCore.mockReturnValue(core);
  mockUseBackupSyncRecoveryMaterials.mockReturnValue(
    createRecoveryMaterialsFixture(),
  );
  mockUseBackupSyncAccountConnection.mockReturnValue(
    createAccountConnectionFixture(),
  );
  mockUseBackupSyncActions.mockReturnValue(createActionsFixture());
  mockUseBackupSyncJoin.mockReturnValue(createJoinFixture());
  mockUseBackupSyncDeviceCode.mockReturnValue(createDeviceCodeFixture());
  mockUseBackupSyncSignedDevices.mockReturnValue(createSignedDevicesFixture());
  mockUseBackupSyncManagedPlan.mockReturnValue(createManagedPlanFixture());
  mockUseBackupSyncPartnerAccess.mockReturnValue(createPartnerAccessFixture());
  mockUseBackupSyncAccountDeletion.mockReturnValue(
    createAccountDeletionFixture(),
  );
  mockUseBackupSyncDeviceManagement.mockReturnValue(
    createDeviceManagementFixture(),
  );
  mockUseBackupSyncGuestUpgrade.mockReturnValue(createGuestUpgradeFixture());
  return core;
}

describe("useBackupSyncScreenController", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPreventRemoveCallback = null;
    if (!global.requestAnimationFrame) {
      global.requestAnimationFrame = ((callback: FrameRequestCallback) => {
        callback(0);
        return 0;
      }) as typeof requestAnimationFrame;
    }
  });

  // ---------------------------------------------------------------------
  // The three-way usePreventRemove leave guard. This is the controller's
  // own cross-hook orchestration -- every concern hook is stubbed out so
  // only the guard's decision logic (dismiss / discard / save) is under
  // test. Security constitution: a dialog dismissal must resolve to
  // keep-editing, never the destructive (discard) answer.
  // ---------------------------------------------------------------------
  describe("usePreventRemove leave guard", () => {
    it("registers the guard only while the sync draft is dirty", async () => {
      setUpLoadedController({ isSyncDirty: true });
      await renderHook(() => useBackupSyncScreenController({}));
      expect(mockPreventRemoveCallback).toEqual(expect.any(Function));
    });

    it("does not register the guard while a disconnect revoke is in flight, so no save races the local clear", async () => {
      setUpLoadedController({ isSyncDirty: true });
      mockUseBackupSyncAccountConnection.mockReturnValue(
        createAccountConnectionFixture({ isDisconnectingSync: true }),
      );
      await renderHook(() => useBackupSyncScreenController({}));
      expect(mockPreventRemoveCallback).toBeNull();
    });

    it("does not register the guard when the draft is clean", async () => {
      setUpLoadedController({ isSyncDirty: false });
      await renderHook(() => useBackupSyncScreenController({}));
      expect(mockPreventRemoveCallback).toBeNull();
    });

    it("SECURITY: dismissing the leave confirmation resolves to keep-editing -- no revert, no save, no navigation", async () => {
      mockOpenLeaveConfirmation.mockResolvedValue("dismiss");
      const core = setUpLoadedController({ isSyncDirty: true });
      await renderHook(() => useBackupSyncScreenController({}));
      expect(mockPreventRemoveCallback).toEqual(expect.any(Function));

      await act(async () => {
        mockPreventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(core.revertUnsavedSync).not.toHaveBeenCalled();
      expect(core.saveSyncDraftIfNeeded).not.toHaveBeenCalled();
      expect(core.navigation.dispatch).not.toHaveBeenCalled();
    });

    it("discards the draft and then navigates away when the owner picks discard", async () => {
      mockOpenLeaveConfirmation.mockResolvedValue("reject");
      const core = setUpLoadedController({ isSyncDirty: true });
      await renderHook(() => useBackupSyncScreenController({}));

      await act(async () => {
        mockPreventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(core.revertUnsavedSync).toHaveBeenCalledTimes(1);
      expect(core.saveSyncDraftIfNeeded).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(core.navigation.dispatch).toHaveBeenCalledWith(
          expect.objectContaining({ type: "GO_BACK" }),
        ),
      );
    });

    it("saves the draft and then navigates away when the owner picks save and the save succeeds", async () => {
      mockOpenLeaveConfirmation.mockResolvedValue("accept");
      const savedState = createLoadedSettingsStateFixture();
      const core = setUpLoadedController({
        isSyncDirty: true,
        saveSyncDraftIfNeeded: jest.fn().mockResolvedValue(savedState),
      });
      await renderHook(() => useBackupSyncScreenController({}));

      await act(async () => {
        mockPreventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(core.saveSyncDraftIfNeeded).toHaveBeenCalledWith("local");
      expect(core.revertUnsavedSync).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(core.navigation.dispatch).toHaveBeenCalledWith(
          expect.objectContaining({ type: "GO_BACK" }),
        ),
      );
    });

    it("stays on the screen (no navigation) when the owner picks save but the save fails", async () => {
      mockOpenLeaveConfirmation.mockResolvedValue("accept");
      const core = setUpLoadedController({
        isSyncDirty: true,
        saveSyncDraftIfNeeded: jest.fn().mockResolvedValue(null),
      });
      await renderHook(() => useBackupSyncScreenController({}));

      await act(async () => {
        mockPreventRemoveCallback?.({ data: { action: { type: "GO_BACK" } } });
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(core.saveSyncDraftIfNeeded).toHaveBeenCalledWith("local");
      expect(core.navigation.dispatch).not.toHaveBeenCalled();
    });
  });

  describe("the screens that stand in place of the flow", () => {
    const goBack = () =>
      act(async () => mockPreventRemoveCallback!({ data: { action: { type: "GO_BACK" } } }));

    it("answers the open question with no when the owner goes back, and stays on the screen", async () => {
      // The draft is dirty too: its own dialog waits until the question is gone.
      const core = setUpLoadedController({ isSyncDirty: true });
      const join = createJoinFixture(QUESTION);
      mockUseBackupSyncJoin.mockReturnValue(join);
      const { result } = await renderHook(() => useBackupSyncScreenController({}));
      expect(result.current.joinQuestion).toMatchObject(QUESTION);
      await goBack();
      expect(join.handleCancel).toHaveBeenCalledTimes(1);
      expect(mockOpenLeaveConfirmation).not.toHaveBeenCalled();
      expect(core.navigation.dispatch).not.toHaveBeenCalled();
    });

    it("does not let Back stop a join half way", async () => {
      const core = setUpLoadedController({ isSyncDirty: true });
      const join = createJoinFixture({ ...QUESTION, isWorking: true });
      mockUseBackupSyncJoin.mockReturnValue(join);
      await renderHook(() => useBackupSyncScreenController({}));
      await goBack();
      expect(join.handleCancel).not.toHaveBeenCalled();
      expect(mockOpenLeaveConfirmation).not.toHaveBeenCalled();
      expect(core.navigation.dispatch).not.toHaveBeenCalled();
    });

    it("closes the code of this device when the owner goes back", async () => {
      const core = setUpLoadedController();
      const ownCode = createDeviceCodeFixture({ view: { status: "reading" } });
      mockUseBackupSyncDeviceCode.mockReturnValue(ownCode);
      const { result } = await renderHook(() => useBackupSyncScreenController({}));
      expect(result.current.ownDeviceCode).toMatchObject({ view: { status: "reading" } });
      await goBack();
      expect(ownCode.close).toHaveBeenCalledTimes(1);
      expect(core.navigation.dispatch).not.toHaveBeenCalled();
    });

    it("goes back from a removal to the list, and from the list to the flow", async () => {
      const core = setUpLoadedController({ isSyncDirty: true });
      const signed = createSignedDevicesFixture({
        isOffered: true,
        view: { status: "reading" },
        stage: { kind: "reading" },
      });
      mockUseBackupSyncSignedDevices.mockReturnValue(signed);
      const { result, rerender } = await renderHook(() => useBackupSyncScreenController({}));
      expect(result.current.deviceRemoval?.concern).toBe(signed);
      await goBack();
      expect(signed.cancel).toHaveBeenCalledTimes(1);
      expect(signed.close).not.toHaveBeenCalled();

      mockUseBackupSyncSignedDevices.mockReturnValue({ ...signed, stage: null });
      await rerender(undefined);
      expect(result.current.deviceRemoval).toBeNull();
      expect(result.current.signedDevices).not.toBeNull();
      await goBack();
      expect(signed.close).toHaveBeenCalledTimes(1);
      expect(signed.cancel).toHaveBeenCalledTimes(1);
      expect(mockOpenLeaveConfirmation).not.toHaveBeenCalled();
      expect(core.navigation.dispatch).not.toHaveBeenCalled();
    });

    it("offers the list only where there is one, and holds it back while something runs", async () => {
      setUpLoadedController();
      const { result, rerender } = await renderHook(() => useBackupSyncScreenController({}));
      expect(result.current.flowProps!.signedDevicesEntry).toBeNull();

      const signed = createSignedDevicesFixture({ isOffered: true });
      mockUseBackupSyncSignedDevices.mockReturnValue(signed);
      await rerender(undefined);
      expect(result.current.flowProps).toMatchObject({
        signedDevicesEntry: { label: signed.copy.openLabel, isDisabled: false },
      });
      result.current.flowProps!.signedDevicesEntry!.onOpen();
      expect(signed.open).toHaveBeenCalledTimes(1);

      mockUseBackupSyncAccountConnection.mockReturnValue(
        createAccountConnectionFixture({ isDisconnectingSync: true }),
      );
      await rerender(undefined);
      expect(result.current.flowProps!.signedDevicesEntry!.isDisabled).toBe(true);
    });

    it("changes the phrase of a device in a list by the list, and makes keys for another", async () => {
      setUpLoadedController();
      const signed = createSignedDevicesFixture();
      mockUseBackupSyncSignedDevices.mockReturnValue(signed);
      const { result, rerender } = await renderHook(() => useBackupSyncScreenController({}));
      const prepare = () =>
        mockUseBackupSyncRecoveryMaterials.mock.results.at(-1)!.value.handlePrepareSyncSetup;
      const before = result.current.flowProps!;
      expect(before.presentation.actionLabel).not.toBe(signed.phraseCopy.changeLabel);
      void before.onPrepare();
      expect(prepare()).toHaveBeenCalledTimes(1);

      mockUseBackupSyncSignedDevices.mockReturnValue({ ...signed, isOffered: true });
      await rerender(undefined);
      const flow = result.current.flowProps!;
      expect(flow.presentation).toMatchObject({
        actionLabel: signed.phraseCopy.changeLabel,
        actionBlockedHint: null,
      });
      void flow.onPrepare();
      void flow.accountChangeRecovery!.onReplace();
      expect(signed.changePhrase).toHaveBeenCalledTimes(2);
      expect(prepare()).toHaveBeenCalledTimes(1);

      // Another server is typed: that connection gets keys of its own.
      const state = createLoadedSettingsStateFixture();
      setUpLoadedController({
        state: {
          ...state,
          savedSyncPreferences: {
            ...state.savedSyncPreferences,
            normalizedEndpoint: "https://one.example",
            preparedAt: "2026-03-20T08:04:00.000Z",
          },
          syncPreferences: {
            ...state.savedSyncPreferences,
            mode: "self_hosted",
            endpointInput: "https://other.example",
          },
          hasStoredSyncSecrets: true,
        },
      });
      mockUseBackupSyncSignedDevices.mockReturnValue({ ...signed, isOffered: true });
      await rerender(undefined);
      void result.current.flowProps!.onPrepare();
      expect(signed.changePhrase).toHaveBeenCalledTimes(2);
      expect(prepare()).toHaveBeenCalledTimes(1);
    });

    it("offers another first phrase only beside the refusal that asks for the phrase", async () => {
      const signed = { ...createSignedDevicesFixture({ isOffered: true }), makeFirstPhrase: jest.fn() };
      const entryAt = async (code: string | null, isOffered = true) => {
        setUpLoadedController({ errorState: code === null ? null : { code, scope: "sync" } });
        mockUseBackupSyncSignedDevices.mockReturnValue({ ...signed, isOffered });
        const { result } = await renderHook(() => useBackupSyncScreenController({}));
        return result.current.flowProps!.firstPhraseEntry;
      };
      expect(await entryAt(null)).toBeNull();
      expect(await entryAt("network_failed")).toBeNull();
      expect(await entryAt("recovery_phrase_needed", false)).toBeNull();
      for (const code of ["recovery_phrase_needed", "first_backup_needed"]) {
        const entry = await entryAt(code);
        expect(entry).toMatchObject({ label: signed.phraseCopy.first.label, isDisabled: false });
        entry!.onCreate();
      }
      expect(signed.makeFirstPhrase).toHaveBeenCalledTimes(2);
    });

    it("offers the code only where there is one, and the end of a join with its restore", async () => {
      setUpLoadedController();
      const { result, rerender } = await renderHook(() => useBackupSyncScreenController({}));
      expect(result.current).toMatchObject({
        joinQuestion: null,
        ownDeviceCode: null,
        flowProps: { ownCodeEntry: null, joinResult: null },
      });

      const joinedAccount = {
        stillListed: [],
        entriesLeftOut: 3,
        hasOtherBackup: true,
        leftSessions: { sessions: "ended" as const, openSessions: [] },
      };
      mockUseBackupSyncJoin.mockReturnValue(createJoinFixture({ joinedAccount }));
      mockUseBackupSyncDeviceCode.mockReturnValue(createDeviceCodeFixture({ isOffered: true }));
      await rerender(undefined);
      const { joinResult, ownCodeEntry } = result.current.flowProps!;
      expect(ownCodeEntry).toMatchObject({ label: joinCopy.ownCode.openLabel, isDisabled: false });
      expect(joinResult?.leftOutMessage).toContain("3");
      expect(joinResult?.leftOutMessage).not.toMatch(/%[sd]/);
      await joinResult!.onRestore();
      expect(
        mockUseBackupSyncActions.mock.results.at(-1)!.value.handleRestoreSync,
      ).toHaveBeenCalledTimes(1);
    });
  });

  it("disables the account and sync actions while a disconnect revoke is in flight", async () => {
    setUpLoadedController();
    mockUseBackupSyncAccountConnection.mockReturnValue(
      createAccountConnectionFixture({ isDisconnectingSync: true }),
    );
    const { result } = await renderHook(() => useBackupSyncScreenController({}));

    expect(result.current.flowProps!.presentation.accountActionsDisabled).toBe(true);
  });

  it("leaves the account and sync actions enabled when nothing is in flight", async () => {
    setUpLoadedController();
    const { result } = await renderHook(() => useBackupSyncScreenController({}));

    expect(result.current.flowProps!.presentation.accountActionsDisabled).toBe(false);
  });

  // ---------------------------------------------------------------------
  // Simple pass-through action handlers: each just forwards to one concern
  // hook's own (already independently-tested) handler. The controller's own
  // job here is only the wiring, so the concern hooks stay mocked.
  // ---------------------------------------------------------------------
  it("wires each simple pass-through action to its concern-hook handler", async () => {
    setUpLoadedController();
    const { result } = await renderHook(() => useBackupSyncScreenController({}));
    const flowProps = result.current.flowProps!;
    const recovery = mockUseBackupSyncRecoveryMaterials.mock.results[0]!.value;
    const connection = mockUseBackupSyncAccountConnection.mock.results[0]!.value;
    const actions = mockUseBackupSyncActions.mock.results[0]!.value;
    const managedPlan = mockUseBackupSyncManagedPlan.mock.results[0]!.value;
    const partner = mockUseBackupSyncPartnerAccess.mock.results[0]!.value;

    void flowProps.onExportRecoveryPhrase();
    expect(recovery.handleExportRecoveryPhrase).toHaveBeenCalledTimes(1);

    void flowProps.onRetryPlanCheck();
    expect(managedPlan.handleRetryPlanCheck).toHaveBeenCalledTimes(1);

    void flowProps.onRegister();
    expect(connection.handleConnectSync).toHaveBeenCalledWith("register");

    void flowProps.onRestore();
    expect(actions.handleRestoreSync).toHaveBeenCalledTimes(1);

    void flowProps.onSyncNow();
    expect(actions.handleSyncNow).toHaveBeenCalledTimes(1);

    void flowProps.onPartnerOpenGrant("grant-1");
    expect(partner.handleOpenPartnerGrant).toHaveBeenCalledWith("grant-1");

    void flowProps.onPartnerRevokeGrant("grant-2");
    expect(partner.handleRevokePartnerGrant).toHaveBeenCalledWith("grant-2");

    void flowProps.onPartnerRevokeInvite("invite-3");
    expect(partner.handleRevokePartnerInvite).toHaveBeenCalledWith("invite-3");

    flowProps.accountChangeRecovery.onReveal();
    expect(recovery.handleRevealAccountChangeRecoveryPhrase).toHaveBeenCalledTimes(1);

    flowProps.accountChangeRecovery.onReplace();
    expect(recovery.handlePrepareSyncSetup).toHaveBeenCalledTimes(1);
  });

  // ---------------------------------------------------------------------
  // State-updater handlers: each resets feedback and writes through a
  // null-safe setState((current) => current ? {...} : current) updater.
  // Since core.setState is a jest.fn() here (not real React state), the
  // updater function itself is extracted from the mock call and invoked
  // directly with both a realistic current state and null -- the only way
  // to deterministically drive the "current is null" defensive branch,
  // which the loading gate makes unreachable through the real UI.
  // ---------------------------------------------------------------------
  describe("state-updater handlers", () => {
    it("onDeviceLabelChange resets feedback and updates only the device label, guarding a null current state", async () => {
      const core = setUpLoadedController();
      const { result } = await renderHook(() => useBackupSyncScreenController({}));

      result.current.flowProps!.onDeviceLabelChange("Pixel 9");

      expect(core.resetFeedbackMessages).toHaveBeenCalledTimes(1);
      const updater = (core.setState as jest.Mock).mock.calls[0][0] as (
        current: ReturnType<typeof createLoadedSettingsStateFixture> | null,
      ) => unknown;
      const currentState = createLoadedSettingsStateFixture();
      expect(updater(currentState)).toEqual({
        ...currentState,
        syncPreferences: {
          ...currentState.syncPreferences,
          deviceLabel: "Pixel 9",
        },
      });
      expect(updater(null)).toBeNull();
    });

    it("onEndpointChange resets feedback and updates only the endpoint input, guarding a null current state", async () => {
      const core = setUpLoadedController();
      const { result } = await renderHook(() => useBackupSyncScreenController({}));

      result.current.flowProps!.onEndpointChange("192.168.1.50:8080");

      expect(core.resetFeedbackMessages).toHaveBeenCalledTimes(1);
      const updater = (core.setState as jest.Mock).mock.calls[0][0] as (
        current: ReturnType<typeof createLoadedSettingsStateFixture> | null,
      ) => unknown;
      const currentState = createLoadedSettingsStateFixture();
      expect(updater(currentState)).toEqual({
        ...currentState,
        syncPreferences: {
          ...currentState.syncPreferences,
          endpointInput: "192.168.1.50:8080",
        },
      });
      expect(updater(null)).toBeNull();
    });

    it("onModeSelect resets partner state, clears the pending invite buffer, and preserves the endpoint for a non-managed mode", async () => {
      const partner = createPartnerAccessFixture();
      const core = createBackupSyncSessionCoreMock();
      mockUseBackupSyncSessionCore.mockReturnValue(core);
      mockUseBackupSyncRecoveryMaterials.mockReturnValue(
        createRecoveryMaterialsFixture(),
      );
      mockUseBackupSyncAccountConnection.mockReturnValue(
        createAccountConnectionFixture(),
      );
      mockUseBackupSyncActions.mockReturnValue(createActionsFixture());
      mockUseBackupSyncManagedPlan.mockReturnValue(createManagedPlanFixture());
      mockUseBackupSyncPartnerAccess.mockReturnValue(partner);
      mockUseBackupSyncAccountDeletion.mockReturnValue(
        createAccountDeletionFixture(),
      );
      mockUseBackupSyncDeviceManagement.mockReturnValue(
        createDeviceManagementFixture(),
      );
      mockUseBackupSyncGuestUpgrade.mockReturnValue(
        createGuestUpgradeFixture(),
      );
      const { result } = await renderHook(() => useBackupSyncScreenController({}));

      result.current.flowProps!.onModeSelect("self_hosted");

      expect(core.resetFeedbackMessages).toHaveBeenCalledTimes(1);
      expect(core.resetPartnerFeedback).toHaveBeenCalledTimes(1);
      expect(partner.setPartnerInviteLink).toHaveBeenCalledWith("");
      expect(core.setPartnerOverview).toHaveBeenCalledWith(null);
      expect(core.setShowPartnerOwnerControls).toHaveBeenCalledWith(false);
      expect(mockClearManagedPartnerInviteToken).toHaveBeenCalledTimes(1);
      expect(core.setPendingPartnerInviteToken).toHaveBeenCalledWith("");

      const updater = (core.setState as jest.Mock).mock.calls[0][0] as (
        current: ReturnType<typeof createLoadedSettingsStateFixture> | null,
      ) => { syncPreferences: { mode: string; endpointInput: string } } | null;
      const currentState = createLoadedSettingsStateFixture({
        syncPreferences: {
          ...createLoadedSettingsStateFixture().syncPreferences,
          endpointInput: "leftover-endpoint",
        },
      });
      const nextState = updater(currentState);
      expect(nextState?.syncPreferences.mode).toBe("self_hosted");
      // Only switching TO managed clears the endpoint; other modes keep it.
      expect(nextState?.syncPreferences.endpointInput).toBe(
        "leftover-endpoint",
      );
      expect(updater(null)).toBeNull();
    });

    it("onModeSelect clears a leftover endpoint input when switching to managed mode", async () => {
      const core = setUpLoadedController();
      const { result } = await renderHook(() => useBackupSyncScreenController({}));

      result.current.flowProps!.onModeSelect("managed");

      const updater = (core.setState as jest.Mock).mock.calls[0][0] as (
        current: ReturnType<typeof createLoadedSettingsStateFixture> | null,
      ) => { syncPreferences: { mode: string; endpointInput: string } } | null;
      const currentState = createLoadedSettingsStateFixture({
        syncPreferences: {
          ...createLoadedSettingsStateFixture().syncPreferences,
          mode: "self_hosted",
          endpointInput: "leftover-endpoint",
        },
      });
      const nextState = updater(currentState);
      expect(nextState?.syncPreferences.mode).toBe("managed");
      expect(nextState?.syncPreferences.endpointInput).toBe("");
    });
  });

  describe("partner section visibility", () => {
    function createSharedGrant(revokedAt: string | null) {
      return {
        id: revokedAt ? "grant-revoked" : "grant-live",
        ownerAccountID: "owner-1",
        partnerAccountID: "partner-1",
        accessLevel: "summary" as const,
        sourceInviteID: null,
        acceptedAt: "2026-01-01T00:00:00Z",
        lastSeenAt: null,
        revokedAt,
        revokedReason: revokedAt ? "owner_revoked" : "",
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      };
    }

    it("hides the partner section when every shared-with-me grant is revoked", async () => {
      setUpLoadedController({
        partnerOverview: {
          owned: { invites: [], grants: [] },
          sharedWithMe: [createSharedGrant("2026-02-01T00:00:00Z")],
        },
      });
      const { result } = await renderHook(() => useBackupSyncScreenController({}));

      expect(result.current.flowProps!.showPartnerSection).toBe(false);
    });

    it("shows the partner section for a live shared-with-me grant", async () => {
      setUpLoadedController({
        partnerOverview: {
          owned: { invites: [], grants: [] },
          sharedWithMe: [
            createSharedGrant("2026-02-01T00:00:00Z"),
            createSharedGrant(null),
          ],
        },
      });
      const { result } = await renderHook(() => useBackupSyncScreenController({}));

      expect(result.current.flowProps!.showPartnerSection).toBe(true);
    });
  });
});
