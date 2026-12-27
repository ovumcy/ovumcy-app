import { act, renderHook } from "@testing-library/react-native";
import * as LocalAuthentication from "expo-local-authentication";
import { Platform } from "react-native";

import {
  clearManagedPartnerInviteToken,
  readManagedPartnerInviteToken,
  stashManagedPartnerInviteToken,
} from "../../../security/managed-partner-invite-token-buffer";
import { PartnerShareStoreClearedError } from "../../../security/partner-share-secret-store";
import * as backupSyncScreenService from "../../../services/backup-sync-screen-service";
import * as managedPartnerAccessService from "../../../services/managed-partner-access-service";
import * as managedPartnerShareService from "../../../services/managed-partner-share-service";
import {
  createBackupSyncSessionCoreMock,
  createLoadedSettingsStateFixture,
} from "../../../test/create-backup-sync-session-core-mock";
import type { ManagedCloudPartnerAccessGrant } from "../../../sync/managed-cloud-api-client";
import * as managedSessionRefreshService from "../../../sync/managed-session-refresh-service";
import { createDefaultSyncPreferencesRecord } from "../../../sync/sync-contract";
import { requestSensitiveActionChallenge } from "../../../security/sensitive-action-auth";
import { openConfirmation } from "../../confirm/open-confirmation";
import { useBackupSyncPartnerAccess } from "./useBackupSyncPartnerAccess";

jest.mock("../../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
  openLeaveConfirmation: jest.fn(),
}));

jest.mock("../../../security/sensitive-action-auth", () => ({
  requestSensitiveActionChallenge: jest.fn(),
}));
jest.mock("expo-local-authentication", () => ({
  authenticateAsync: jest.fn(),
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: () => Promise.resolve(0),
}));
jest.mock("../../../services/managed-partner-access-service");
jest.mock("../../../services/managed-partner-share-service");
jest.mock("../../../services/backup-sync-screen-service");

const mockOpenConfirmation = jest.mocked(openConfirmation);
const mockChallenge = jest.mocked(requestSensitiveActionChallenge);
const mockAuthenticateAsync = jest.mocked(LocalAuthentication.authenticateAsync);
const mockIssueManagedPartnerInvite = jest.mocked(
  managedPartnerAccessService.issueManagedPartnerInvite,
);
const mockAcceptManagedPartnerInvite = jest.mocked(
  managedPartnerAccessService.acceptManagedPartnerInvite,
);
const mockRevokeManagedPartnerInvite = jest.mocked(
  managedPartnerAccessService.revokeManagedPartnerInvite,
);
const mockRevokeManagedPartnerGrant = jest.mocked(
  managedPartnerAccessService.revokeManagedPartnerGrant,
);
const mockAcceptBackupSyncPartnerInviteAsGuest = jest.mocked(
  backupSyncScreenService.acceptBackupSyncPartnerInviteAsGuest,
);
const mockStoreIssuedManagedPartnerInviteKey = jest.mocked(
  managedPartnerShareService.storeIssuedManagedPartnerInviteKey,
);
const mockStoreAcceptedManagedPartnerGrantKey = jest.mocked(
  managedPartnerShareService.storeAcceptedManagedPartnerGrantKey,
);
const mockClearManagedPartnerGrantKey = jest.mocked(
  managedPartnerShareService.clearManagedPartnerGrantKey,
);

function createGrant(
  overrides: Partial<ManagedCloudPartnerAccessGrant> = {},
): ManagedCloudPartnerAccessGrant {
  return {
    id: "grant-1",
    ownerAccountID: "owner-1",
    partnerAccountID: "partner-1",
    accessLevel: "summary",
    sourceInviteID: "invite-1",
    acceptedAt: "2026-03-18T08:00:00.000Z",
    lastSeenAt: null,
    revokedAt: null,
    revokedReason: "",
    createdAt: "2026-03-18T08:00:00.000Z",
    updatedAt: "2026-03-18T08:00:00.000Z",
    ...overrides,
  };
}

function acceptedInvite() {
  return {
    id: "invite-1",
    ownerAccountID: "owner-1",
    accessLevel: "summary" as const,
    status: "accepted" as const,
    expiresAt: "2026-04-01T00:00:00.000Z",
    acceptedAt: "2026-03-20T08:00:00.000Z",
    acceptedAccountID: "partner-1",
    revokedAt: null,
    revokedReason: "",
    createdBy: "owner-1",
    createdAt: "2026-03-18T00:00:00.000Z",
    updatedAt: "2026-03-20T08:00:00.000Z",
  };
}

// At least the 22-char floor the key derivation enforces.
const INVITE_TOKEN = "invite-token-fixture-0123456789";
const INVITE_SECRET_HEX = "11".repeat(32);
const SHAREABLE_INVITE_LINK = `https://invite.ovumcy.cloud/i/abc123#k=${INVITE_SECRET_HEX}`;

describe("useBackupSyncPartnerAccess", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearManagedPartnerInviteToken();
    mockChallenge.mockResolvedValue({ ok: true });
    stashManagedPartnerInviteToken(INVITE_TOKEN, INVITE_SECRET_HEX);
    mockStoreIssuedManagedPartnerInviteKey.mockResolvedValue(SHAREABLE_INVITE_LINK);
    mockStoreAcceptedManagedPartnerGrantKey.mockResolvedValue(undefined);
    mockClearManagedPartnerGrantKey.mockResolvedValue(undefined);
  });

  describe("handleIssuePartnerInvite", () => {
    it("does nothing when there is no loaded state", async () => {
      const core = createBackupSyncSessionCoreMock({ state: null });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleIssuePartnerInvite();
      });

      expect(core.resetPartnerFeedback).not.toHaveBeenCalled();
      expect(mockIssueManagedPartnerInvite).not.toHaveBeenCalled();
    });

    it("issues no invite and stays idle when partner-share consent is not given", async () => {
      const core = createBackupSyncSessionCoreMock({
        ensureDataSharingConsent: jest.fn().mockResolvedValue(false),
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleIssuePartnerInvite();
      });

      expect(core.ensureDataSharingConsent).toHaveBeenCalledWith("partner_share");
      expect(mockIssueManagedPartnerInvite).not.toHaveBeenCalled();
      expect(core.setPartnerErrorMessage).not.toHaveBeenCalled();
      expect(result.current.isPartnerBusy).toBe(false);
    });

    it("forwards the currently selected access level to the service", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockIssueManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: {
          invite: {
            id: "invite-1",
            ownerAccountID: "owner-1",
            accessLevel: "full",
            status: "pending",
            expiresAt: "2026-04-01T00:00:00.000Z",
            acceptedAt: null,
            acceptedAccountID: null,
            revokedAt: null,
            revokedReason: "",
            createdBy: "owner-1",
            createdAt: "2026-03-20T08:00:00.000Z",
            updatedAt: "2026-03-20T08:00:00.000Z",
          },
          inviteURL: "https://invite.ovumcy.cloud/i/abc123",
        },
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(() => {
        result.current.setPartnerInviteAccessLevel("full");
      });

      await act(async () => {
        await result.current.handleIssuePartnerInvite();
      });

      expect(mockIssueManagedPartnerInvite).toHaveBeenCalledWith(
        core.syncSecretStore,
        core.state!.syncPreferences.mode,
        { accessLevel: "full" },
      );
    });

    it("surfaces the mapped error message when issuing fails", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockIssueManagedPartnerInvite.mockResolvedValue({
        ok: false,
        errorCode: "not_connected",
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleIssuePartnerInvite();
      });

      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.notConnected,
      );
      expect(mockStoreIssuedManagedPartnerInviteKey).not.toHaveBeenCalled();
      expect(result.current.isPartnerBusy).toBe(false);
    });

    it("surfaces the generic error when persisting the invite key throws", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockIssueManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: {
          invite: {
            id: "invite-1",
            ownerAccountID: "owner-1",
            accessLevel: "summary",
            status: "pending",
            expiresAt: "2026-04-01T00:00:00.000Z",
            acceptedAt: null,
            acceptedAccountID: null,
            revokedAt: null,
            revokedReason: "",
            createdBy: "owner-1",
            createdAt: "2026-03-20T08:00:00.000Z",
            updatedAt: "2026-03-20T08:00:00.000Z",
          },
          inviteURL: "https://invite.ovumcy.cloud/i/abc123",
        },
      });
      mockStoreIssuedManagedPartnerInviteKey.mockRejectedValue(new Error("boom"));
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleIssuePartnerInvite();
      });

      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.generic,
      );
      expect(result.current.partnerInviteLink).toBe("");
      expect(core.reloadPartnerAccess).not.toHaveBeenCalled();
      expect(result.current.isPartnerBusy).toBe(false);
    });

    it("revokes the just-issued invite when its key could not be stored", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockIssueManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: {
          invite: {
            id: "invite-keyless",
            ownerAccountID: "owner-1",
            accessLevel: "summary",
            status: "pending",
            expiresAt: "2026-04-01T00:00:00.000Z",
            acceptedAt: null,
            acceptedAccountID: null,
            revokedAt: null,
            revokedReason: "",
            createdBy: "owner-1",
            createdAt: "2026-03-20T08:00:00.000Z",
            updatedAt: "2026-03-20T08:00:00.000Z",
          },
          inviteURL: "https://invite.ovumcy.cloud/i/abc123",
        },
      });
      mockStoreIssuedManagedPartnerInviteKey.mockRejectedValue(new Error("boom"));
      mockRevokeManagedPartnerInvite.mockRejectedValue(new Error("offline"));
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleIssuePartnerInvite();
      });

      expect(mockRevokeManagedPartnerInvite).toHaveBeenCalledTimes(1);
      expect(mockRevokeManagedPartnerInvite).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        "invite-keyless",
      );
      // A failed revoke changes nothing the owner sees.
      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.generic,
      );
      expect(result.current.isPartnerBusy).toBe(false);
    });

    it("stores the invite link and refreshes partner access on success", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockIssueManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: {
          invite: {
            id: "invite-1",
            ownerAccountID: "owner-1",
            accessLevel: "summary",
            status: "pending",
            expiresAt: "2026-04-01T00:00:00.000Z",
            acceptedAt: null,
            acceptedAccountID: null,
            revokedAt: null,
            revokedReason: "",
            createdBy: "owner-1",
            createdAt: "2026-03-20T08:00:00.000Z",
            updatedAt: "2026-03-20T08:00:00.000Z",
          },
          inviteURL: "https://invite.ovumcy.cloud/i/abc123",
        },
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleIssuePartnerInvite();
      });

      expect(result.current.partnerInviteLink).toBe(SHAREABLE_INVITE_LINK);
      expect(core.setPartnerStatusMessage).toHaveBeenCalledWith(
        core.partnerCopy.statusInviteIssued,
      );
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(core.state);
      expect(result.current.isPartnerBusy).toBe(false);
    });
  });

  describe("handleAcceptPartnerInvite", () => {
    it("does nothing without a loaded state", async () => {
      const core = createBackupSyncSessionCoreMock({
        state: null,
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(mockAcceptManagedPartnerInvite).not.toHaveBeenCalled();
    });

    it("does nothing without a pending invite token", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: "",
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(mockAcceptManagedPartnerInvite).not.toHaveBeenCalled();
    });

    it("surfaces the mapped error message when accept fails", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      mockAcceptManagedPartnerInvite.mockResolvedValue({
        ok: false,
        errorCode: "partner_invite_expired",
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.partnerInviteExpired,
      );
      expect(core.setPendingPartnerInviteToken).not.toHaveBeenCalled();
    });

    it("keeps the still-pending invite buffered when the owner's grant cap is reached", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      mockAcceptManagedPartnerInvite.mockResolvedValue({
        ok: false,
        errorCode: "partner_grant_limit_reached",
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.partnerGrantLimitReached,
      );
      expect(core.setPendingPartnerInviteToken).not.toHaveBeenCalled();
      expect(readManagedPartnerInviteToken()).toBe(INVITE_TOKEN);
    });

    it("surfaces the generic error when persisting the grant key throws", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const grant = createGrant();
      mockAcceptManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: {
          invite: {
            id: "invite-1",
            ownerAccountID: "owner-1",
            accessLevel: "summary",
            status: "accepted",
            expiresAt: "2026-04-01T00:00:00.000Z",
            acceptedAt: "2026-03-20T08:00:00.000Z",
            acceptedAccountID: "partner-1",
            revokedAt: null,
            revokedReason: "",
            createdBy: "owner-1",
            createdAt: "2026-03-18T00:00:00.000Z",
            updatedAt: "2026-03-20T08:00:00.000Z",
          },
          grant,
        },
      });
      mockStoreAcceptedManagedPartnerGrantKey.mockRejectedValue(new Error("boom"));
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.generic,
      );
      expect(core.setPendingPartnerInviteToken).not.toHaveBeenCalled();
      expect(readManagedPartnerInviteToken()).toBe(INVITE_TOKEN);
    });

    it("clears the pending invite, navigates back, and refreshes partner access on success", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const grant = createGrant();
      mockAcceptManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: {
          invite: {
            id: "invite-1",
            ownerAccountID: "owner-1",
            accessLevel: "summary",
            status: "accepted",
            expiresAt: "2026-04-01T00:00:00.000Z",
            acceptedAt: "2026-03-20T08:00:00.000Z",
            acceptedAccountID: "partner-1",
            revokedAt: null,
            revokedReason: "",
            createdBy: "owner-1",
            createdAt: "2026-03-18T00:00:00.000Z",
            updatedAt: "2026-03-20T08:00:00.000Z",
          },
          grant,
        },
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(mockStoreAcceptedManagedPartnerGrantKey).toHaveBeenCalledWith(
        core.partnerShareSecretStore,
        grant,
        INVITE_TOKEN,
        INVITE_SECRET_HEX,
        core.effectiveNow,
        0,
      );
      expect(core.setPartnerStatusMessage).toHaveBeenCalledWith(
        core.partnerCopy.statusInviteAccepted,
      );
      expect(readManagedPartnerInviteToken()).toBe("");
      expect(core.setPendingPartnerInviteToken).toHaveBeenCalledWith("");
      expect(core.router.replace).toHaveBeenCalledWith("/backup-sync");
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(core.state);
      // The owner (already-signed-in) accept path never mutates the session
      // state itself — only the guest path does.
      expect(core.setState).not.toHaveBeenCalled();
    });

    it("retries a failed grant-key store without accepting the consumed invite again", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const grant = createGrant();
      mockAcceptManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: { invite: acceptedInvite(), grant },
      });
      mockStoreAcceptedManagedPartnerGrantKey
        .mockRejectedValueOnce(new Error("boom"))
        .mockResolvedValueOnce(undefined);
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });
      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(mockAcceptManagedPartnerInvite).toHaveBeenCalledTimes(1);
      expect(mockStoreAcceptedManagedPartnerGrantKey).toHaveBeenCalledTimes(2);
      expect(mockStoreAcceptedManagedPartnerGrantKey).toHaveBeenLastCalledWith(
        core.partnerShareSecretStore,
        grant,
        INVITE_TOKEN,
        INVITE_SECRET_HEX,
        core.effectiveNow,
        0,
      );
      expect(core.setPartnerStatusMessage).toHaveBeenCalledWith(
        core.partnerCopy.statusInviteAccepted,
      );
      expect(readManagedPartnerInviteToken()).toBe("");
    });

    it("drops a held grant once the partner-share store was cleared, so the retry asks the server", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      mockAcceptManagedPartnerInvite
        .mockResolvedValueOnce({
          ok: true,
          value: { invite: acceptedInvite(), grant: createGrant() },
        })
        .mockResolvedValueOnce({ ok: false, errorCode: "invalid_partner_invite" });
      mockStoreAcceptedManagedPartnerGrantKey.mockRejectedValueOnce(
        new PartnerShareStoreClearedError(),
      );
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });
      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(mockAcceptManagedPartnerInvite).toHaveBeenCalledTimes(2);
      expect(mockStoreAcceptedManagedPartnerGrantKey).toHaveBeenCalledTimes(1);
      expect(core.setPartnerErrorMessage).toHaveBeenLastCalledWith(
        core.partnerCopy.errors.invalidPartnerInvite,
      );
    });

    it("drops a held grant once another session was established, so the retry asks the server", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const establishCount = jest
        .spyOn(managedSessionRefreshService, "readManagedEstablishCount")
        .mockReturnValue(1);
      mockAcceptManagedPartnerInvite
        .mockResolvedValueOnce({
          ok: true,
          value: { invite: acceptedInvite(), grant: createGrant() },
        })
        .mockResolvedValueOnce({ ok: false, errorCode: "invalid_partner_invite" });
      mockStoreAcceptedManagedPartnerGrantKey.mockRejectedValueOnce(new Error("boom"));
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      try {
        await act(async () => {
          await result.current.handleAcceptPartnerInvite();
        });
        // A sign-out and a sign-in to another account keep the partner-share epoch.
        establishCount.mockReturnValue(2);
        await act(async () => {
          await result.current.handleAcceptPartnerInvite();
        });
      } finally {
        establishCount.mockRestore();
      }

      expect(mockAcceptManagedPartnerInvite).toHaveBeenCalledTimes(2);
      expect(mockStoreAcceptedManagedPartnerGrantKey).toHaveBeenCalledTimes(1);
      expect(core.setPartnerErrorMessage).toHaveBeenLastCalledWith(
        core.partnerCopy.errors.invalidPartnerInvite,
      );
    });

    it("holds a grant for its own invite only", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      mockAcceptManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: { invite: acceptedInvite(), grant: createGrant() },
      });
      mockStoreAcceptedManagedPartnerGrantKey.mockRejectedValueOnce(new Error("boom"));
      const { result, rerender } = await renderHook(() =>
        useBackupSyncPartnerAccess(core),
      );

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });
      const otherToken = `${INVITE_TOKEN}-other`;
      clearManagedPartnerInviteToken();
      stashManagedPartnerInviteToken(otherToken, INVITE_SECRET_HEX);
      core.pendingPartnerInviteToken = otherToken;
      await rerender({});
      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(mockAcceptManagedPartnerInvite).toHaveBeenCalledTimes(2);
      expect(mockAcceptManagedPartnerInvite).toHaveBeenLastCalledWith(
        core.syncSecretStore,
        core.state?.syncPreferences.mode,
        otherToken,
      );
    });
  });

  describe("invite secret guard", () => {
    it.each([
      ["handleAcceptPartnerInvite", () => mockAcceptManagedPartnerInvite],
      [
        "handleAcceptPartnerInviteAsGuest",
        () => mockAcceptBackupSyncPartnerInviteAsGuest,
      ],
    ] as const)(
      "%s refuses a link without its invite secret before redeeming the invite",
      async (handlerName, serverCall) => {
        clearManagedPartnerInviteToken();
        stashManagedPartnerInviteToken(INVITE_TOKEN);
        const core = createBackupSyncSessionCoreMock({
          pendingPartnerInviteToken: INVITE_TOKEN,
        });
        const { result } = await renderHook(() =>
          useBackupSyncPartnerAccess(core),
        );

        await act(async () => {
          await result.current[handlerName]();
        });

        expect(serverCall()).not.toHaveBeenCalled();
        expect(mockStoreAcceptedManagedPartnerGrantKey).not.toHaveBeenCalled();
        expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
          core.partnerCopy.errors.invalidPartnerInvite,
        );
        expect(result.current.isPartnerBusy).toBe(false);
      },
    );

    it.each([
      ["handleAcceptPartnerInvite", () => mockAcceptManagedPartnerInvite],
      [
        "handleAcceptPartnerInviteAsGuest",
        () => mockAcceptBackupSyncPartnerInviteAsGuest,
      ],
    ] as const)(
      "%s refuses a token below the length floor or a malformed secret before redeeming the invite",
      async (handlerName, serverCall) => {
        const cases = [
          { token: "short-token", secret: INVITE_SECRET_HEX },
          { token: INVITE_TOKEN, secret: "zz".repeat(32) },
          { token: INVITE_TOKEN, secret: "11".repeat(31) },
        ];
        for (const { token, secret } of cases) {
          clearManagedPartnerInviteToken();
          stashManagedPartnerInviteToken(token, secret);
          const core = createBackupSyncSessionCoreMock({
            pendingPartnerInviteToken: token,
          });
          const { result } = await renderHook(() =>
            useBackupSyncPartnerAccess(core),
          );

          await act(async () => {
            await result.current[handlerName]();
          });

          expect(serverCall()).not.toHaveBeenCalled();
          expect(mockStoreAcceptedManagedPartnerGrantKey).not.toHaveBeenCalled();
          expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
            core.partnerCopy.errors.invalidPartnerInvite,
          );
          expect(readManagedPartnerInviteToken()).toBe(token);
          expect(result.current.isPartnerBusy).toBe(false);
        }
      },
    );

    it("refuses a secret buffered for a different invite token", async () => {
      clearManagedPartnerInviteToken();
      stashManagedPartnerInviteToken("other-token", INVITE_SECRET_HEX);
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(mockAcceptManagedPartnerInvite).not.toHaveBeenCalled();
      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.invalidPartnerInvite,
      );
    });
  });

  describe("handleAcceptPartnerInviteAsGuest", () => {
    it("does nothing without a loaded state or pending invite token", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: "",
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInviteAsGuest();
      });

      expect(mockAcceptBackupSyncPartnerInviteAsGuest).not.toHaveBeenCalled();
    });

    it("redeems no invite as a guest on web and keeps the pending token", async () => {
      const originalOS = Platform.OS;
      Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });
      try {
        const core = createBackupSyncSessionCoreMock({
          pendingPartnerInviteToken: INVITE_TOKEN,
        });
        const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

        await act(async () => {
          await result.current.handleAcceptPartnerInviteAsGuest();
        });

        expect(mockAcceptBackupSyncPartnerInviteAsGuest).not.toHaveBeenCalled();
        expect(core.setPendingPartnerInviteToken).not.toHaveBeenCalled();
      } finally {
        Object.defineProperty(Platform, "OS", { configurable: true, value: originalOS });
      }
    });

    it("surfaces the mapped error message when the guest accept fails", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      mockAcceptBackupSyncPartnerInviteAsGuest.mockResolvedValue({
        ok: false,
        errorCode: "partner_invite_not_found",
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInviteAsGuest();
      });

      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.partnerInviteNotFound,
      );
      expect(core.setState).not.toHaveBeenCalled();
    });

    it("surfaces the generic error when persisting the grant key throws", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const guestState = createLoadedSettingsStateFixture({
        hasSyncSession: true,
      });
      mockAcceptBackupSyncPartnerInviteAsGuest.mockResolvedValue({
        ok: true,
        state: guestState,
        grant: createGrant(),
      });
      mockStoreAcceptedManagedPartnerGrantKey.mockRejectedValue(new Error("boom"));
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInviteAsGuest();
      });

      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.generic,
      );
      // The guest session was already redeemed and persisted even though the
      // local key-store write failed, so the screen adopts the new state
      // instead of staying on the signed-out one.
      expect(core.setState).toHaveBeenCalledWith(guestState);
      expect(core.setPendingPartnerInviteToken).not.toHaveBeenCalled();
    });

    it("stores the held guest grant's key on the retry without a second accept", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const guestState = createLoadedSettingsStateFixture({
        hasSyncSession: true,
      });
      const grant = createGrant();
      mockAcceptBackupSyncPartnerInviteAsGuest.mockResolvedValue({
        ok: true,
        state: guestState,
        grant,
      });
      mockStoreAcceptedManagedPartnerGrantKey
        .mockRejectedValueOnce(new Error("boom"))
        .mockResolvedValueOnce(undefined);
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInviteAsGuest();
      });
      // With the guest session adopted the screen offers the signed-in accept.
      await act(async () => {
        await result.current.handleAcceptPartnerInvite();
      });

      expect(mockAcceptBackupSyncPartnerInviteAsGuest).toHaveBeenCalledTimes(1);
      expect(mockAcceptManagedPartnerInvite).not.toHaveBeenCalled();
      expect(mockStoreAcceptedManagedPartnerGrantKey).toHaveBeenCalledTimes(2);
      expect(mockStoreAcceptedManagedPartnerGrantKey).toHaveBeenLastCalledWith(
        core.partnerShareSecretStore,
        grant,
        INVITE_TOKEN,
        INVITE_SECRET_HEX,
        core.effectiveNow,
        0,
      );
      expect(readManagedPartnerInviteToken()).toBe("");
    });

    it("persists the new guest session, clears the invite, navigates, and refreshes partner access on success", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const guestState = createLoadedSettingsStateFixture({
        hasSyncSession: true,
      });
      const grant = createGrant();
      mockAcceptBackupSyncPartnerInviteAsGuest.mockResolvedValue({
        ok: true,
        state: guestState,
        grant,
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleAcceptPartnerInviteAsGuest();
      });

      expect(mockAcceptBackupSyncPartnerInviteAsGuest).toHaveBeenCalledWith(
        core.storage,
        core.syncSecretStore,
        core.state,
        INVITE_TOKEN,
        core.effectiveNow,
      );
      expect(mockStoreAcceptedManagedPartnerGrantKey).toHaveBeenCalledWith(
        core.partnerShareSecretStore,
        grant,
        INVITE_TOKEN,
        INVITE_SECRET_HEX,
        core.effectiveNow,
        0,
      );
      // Unlike the logged-in accept path, the guest path DOES adopt the
      // freshly minted session state and reloads partner access using it
      // (not the stale pre-accept `state`).
      expect(core.setState).toHaveBeenCalledWith(guestState);
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(guestState);
      expect(core.setPartnerStatusMessage).toHaveBeenCalledWith(
        core.partnerCopy.statusInviteAccepted,
      );
      expect(readManagedPartnerInviteToken()).toBe("");
      expect(core.setPendingPartnerInviteToken).toHaveBeenCalledWith("");
      expect(core.router.replace).toHaveBeenCalledWith("/backup-sync");
    });
  });

  describe("handleChoosePartnerSignIn", () => {
    it("only resets partner feedback and leaves the pending invite untouched", async () => {
      const core = createBackupSyncSessionCoreMock({
        pendingPartnerInviteToken: INVITE_TOKEN,
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(() => {
        result.current.handleChoosePartnerSignIn();
      });

      expect(core.resetPartnerFeedback).toHaveBeenCalledTimes(1);
      expect(core.setPendingPartnerInviteToken).not.toHaveBeenCalled();
      expect(mockAcceptManagedPartnerInvite).not.toHaveBeenCalled();
      expect(mockAcceptBackupSyncPartnerInviteAsGuest).not.toHaveBeenCalled();
      // The single-use token must survive this choice so "Accept as guest"
      // still works afterward.
      expect(readManagedPartnerInviteToken()).toBe(INVITE_TOKEN);
    });
  });

  describe("revoke device-auth gate", () => {
    const revoke = {
      invite: (r: { current: ReturnType<typeof useBackupSyncPartnerAccess> }) =>
        r.current.handleRevokePartnerInvite("invite-1"),
      grant: (r: { current: ReturnType<typeof useBackupSyncPartnerAccess> }) =>
        r.current.handleRevokePartnerGrant("grant-1"),
    };

    it.each(["invite", "grant"] as const)(
      "asks for the device challenge after the confirm and before revoking a %s",
      async (kind) => {
        const core = createBackupSyncSessionCoreMock();
        mockOpenConfirmation.mockResolvedValue(true);
        mockRevokeManagedPartnerInvite.mockResolvedValue({ ok: false, errorCode: "not_connected" });
        mockRevokeManagedPartnerGrant.mockResolvedValue({ ok: false, errorCode: "not_connected" });
        const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

        await act(async () => {
          await revoke[kind](result);
        });

        expect(mockChallenge).toHaveBeenCalledTimes(1);
        const revoked =
          kind === "invite" ? mockRevokeManagedPartnerInvite : mockRevokeManagedPartnerGrant;
        expect(revoked).toHaveBeenCalledTimes(1);
        expect(mockOpenConfirmation.mock.invocationCallOrder[0]).toBeLessThan(
          mockChallenge.mock.invocationCallOrder[0] ?? 0,
        );
        expect(mockChallenge.mock.invocationCallOrder[0]).toBeLessThan(
          revoked.mock.invocationCallOrder[0] ?? 0,
        );
      },
    );

    it.each(["invite", "grant"] as const)(
      "does not challenge when the %s confirm is declined",
      async (kind) => {
        const core = createBackupSyncSessionCoreMock();
        mockOpenConfirmation.mockResolvedValue(false);
        const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

        await act(async () => {
          await revoke[kind](result);
        });

        expect(mockChallenge).not.toHaveBeenCalled();
      },
    );

    it.each([
      ["invite", "cancelled", ""],
      ["invite", "failed", "Unable to confirm device security right now. Please try again."],
      ["invite", "unavailable", "Set up a device passcode or biometrics on this device to continue."],
      ["grant", "cancelled", ""],
      ["grant", "failed", "Unable to confirm device security right now. Please try again."],
      ["grant", "unavailable", "Set up a device passcode or biometrics on this device to continue."],
    ] as const)(
      "a %s revoke with a %s challenge sends no request and changes nothing",
      async (kind, reason, message) => {
        const core = createBackupSyncSessionCoreMock();
        mockOpenConfirmation.mockResolvedValue(true);
        mockChallenge.mockResolvedValue({ ok: false, reason });
        const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

        await act(async () => {
          await revoke[kind](result);
        });

        expect(mockRevokeManagedPartnerInvite).not.toHaveBeenCalled();
        expect(mockRevokeManagedPartnerGrant).not.toHaveBeenCalled();
        expect(mockClearManagedPartnerGrantKey).not.toHaveBeenCalled();
        expect(core.reloadPartnerAccess).not.toHaveBeenCalled();
        expect(core.setPartnerStatusMessage).not.toHaveBeenCalled();
        if (message) {
          expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(message);
        } else {
          expect(core.setPartnerErrorMessage).not.toHaveBeenCalledWith(
            expect.stringContaining("confirm"),
          );
        }
        expect(result.current.isPartnerBusy).toBe(false);
      },
    );
  });

  // The real challenge runs here against the platform's answer, so these pin
  // what the revoke passes to it, not only what the gate does with a result.
  describe("revoke and the device's screen lock", () => {
    const revoke = {
      invite: (r: { current: ReturnType<typeof useBackupSyncPartnerAccess> }) =>
        r.current.handleRevokePartnerInvite("invite-1"),
      grant: (r: { current: ReturnType<typeof useBackupSyncPartnerAccess> }) =>
        r.current.handleRevokePartnerGrant("grant-1"),
    };
    const revokeCall = (kind: "invite" | "grant") =>
      kind === "invite" ? mockRevokeManagedPartnerInvite : mockRevokeManagedPartnerGrant;

    beforeEach(() => {
      const actual = jest.requireActual<
        typeof import("../../../security/sensitive-action-auth")
      >("../../../security/sensitive-action-auth");
      mockChallenge.mockImplementation(actual.requestSensitiveActionChallenge);
      mockAuthenticateAsync.mockReset();
      mockRevokeManagedPartnerInvite.mockResolvedValue({ ok: false, errorCode: "not_connected" });
      mockRevokeManagedPartnerGrant.mockResolvedValue({ ok: false, errorCode: "not_connected" });
    });

    it.each([
      ["invite", "not_enrolled"],
      ["invite", "passcode_not_set"],
      ["grant", "not_enrolled"],
      ["grant", "passcode_not_set"],
    ] as const)(
      "a confirmed %s revoke proceeds on a device with no screen lock (%s)",
      async (kind, error) => {
        const core = createBackupSyncSessionCoreMock();
        mockOpenConfirmation.mockResolvedValue(true);
        mockAuthenticateAsync.mockResolvedValue({ success: false, error } as never);
        const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

        await act(async () => {
          await revoke[kind](result);
        });

        expect(mockAuthenticateAsync).toHaveBeenCalledTimes(1);
        expect(revokeCall(kind)).toHaveBeenCalledTimes(1);
        expect(mockOpenConfirmation.mock.invocationCallOrder[0]).toBeLessThan(
          mockAuthenticateAsync.mock.invocationCallOrder[0] ?? 0,
        );
      },
    );

    it.each(["invite", "grant"] as const)(
      "a confirmed %s revoke proceeds on web, where there is no device challenge",
      async (kind) => {
        const originalOS = Platform.OS;
        Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });
        try {
          const core = createBackupSyncSessionCoreMock();
          mockOpenConfirmation.mockResolvedValue(true);
          const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

          await act(async () => {
            await revoke[kind](result);
          });

          expect(mockAuthenticateAsync).not.toHaveBeenCalled();
          expect(revokeCall(kind)).toHaveBeenCalledTimes(1);
        } finally {
          Object.defineProperty(Platform, "OS", { configurable: true, value: originalOS });
        }
      },
    );

    // A device that has a lock, or whose sensor is merely unavailable, is
    // never read as "no lock": only the platform's nothing-enrolled answers are.
    it.each([
      ["invite", "authentication_failed"],
      ["invite", "user_cancel"],
      ["invite", "lockout"],
      ["invite", "not_available"],
      ["grant", "authentication_failed"],
      ["grant", "user_cancel"],
      ["grant", "lockout"],
      ["grant", "not_available"],
    ] as const)(
      "a confirmed %s revoke is refused when the challenge answers %s",
      async (kind, error) => {
        const core = createBackupSyncSessionCoreMock();
        mockOpenConfirmation.mockResolvedValue(true);
        mockAuthenticateAsync.mockResolvedValue({ success: false, error } as never);
        const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

        await act(async () => {
          await revoke[kind](result);
        });

        expect(mockAuthenticateAsync).toHaveBeenCalledTimes(1);
        expect(mockRevokeManagedPartnerInvite).not.toHaveBeenCalled();
        expect(mockRevokeManagedPartnerGrant).not.toHaveBeenCalled();
        expect(core.reloadPartnerAccess).not.toHaveBeenCalled();
      },
    );

    it.each(["invite", "grant"] as const)(
      "a dismissed %s revoke confirm revokes nothing on a device with no screen lock",
      async (kind) => {
        const core = createBackupSyncSessionCoreMock();
        mockOpenConfirmation.mockResolvedValue(false);
        mockAuthenticateAsync.mockResolvedValue({ success: false, error: "not_enrolled" } as never);
        const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

        await act(async () => {
          await revoke[kind](result);
        });

        expect(mockOpenConfirmation).toHaveBeenCalledTimes(1);
        expect(mockAuthenticateAsync).not.toHaveBeenCalled();
        expect(mockRevokeManagedPartnerInvite).not.toHaveBeenCalled();
        expect(mockRevokeManagedPartnerGrant).not.toHaveBeenCalled();
      },
    );
  });

  describe("handleRevokePartnerInvite", () => {
    it("does nothing without a loaded state", async () => {
      const core = createBackupSyncSessionCoreMock({ state: null });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleRevokePartnerInvite("invite-1");
      });

      expect(mockOpenConfirmation).not.toHaveBeenCalled();
      expect(mockRevokeManagedPartnerInvite).not.toHaveBeenCalled();
    });

    it("asks for confirmation with the expected copy and does not revoke on decline", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(false);
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleRevokePartnerInvite("invite-1");
      });

      expect(mockOpenConfirmation).toHaveBeenCalledWith(
        core.partnerCopy.revokeInviteLabel,
        core.viewData.common.confirmAction,
        core.viewData.common.cancelAction,
      );
      expect(mockRevokeManagedPartnerInvite).not.toHaveBeenCalled();
    });

    it("surfaces the mapped error message when revoke fails", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(true);
      mockRevokeManagedPartnerInvite.mockResolvedValue({
        ok: false,
        errorCode: "not_connected",
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleRevokePartnerInvite("invite-1");
      });

      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.notConnected,
      );
      expect(core.reloadPartnerAccess).not.toHaveBeenCalled();
      expect(result.current.isPartnerBusy).toBe(false);
    });

    it("revokes the invite and refreshes partner access on confirmed success", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(true);
      mockRevokeManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: {
          id: "invite-1",
          ownerAccountID: "owner-1",
          accessLevel: "summary",
          status: "revoked",
          expiresAt: "2026-04-01T00:00:00.000Z",
          acceptedAt: null,
          acceptedAccountID: null,
          revokedAt: "2026-03-20T08:00:00.000Z",
          revokedReason: "owner_revoked",
          createdBy: "owner-1",
          createdAt: "2026-03-18T00:00:00.000Z",
          updatedAt: "2026-03-20T08:00:00.000Z",
        },
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleRevokePartnerInvite("invite-1");
      });

      expect(mockRevokeManagedPartnerInvite).toHaveBeenCalledWith(
        core.syncSecretStore,
        core.state!.syncPreferences.mode,
        "invite-1",
      );
      expect(core.setPartnerStatusMessage).toHaveBeenCalledWith(
        core.partnerCopy.statusInviteRevoked,
      );
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(core.state);
      expect(result.current.isPartnerBusy).toBe(false);
    });

    it("drops the shareable invite link, with its secret, from hook state once the invite is revoked", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(true);
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        result.current.setPartnerInviteLink(SHAREABLE_INVITE_LINK);
      });
      expect(result.current.partnerInviteLink).toBe(SHAREABLE_INVITE_LINK);

      mockRevokeManagedPartnerInvite.mockResolvedValue({
        ok: false,
        errorCode: "partner_invite_not_found",
      } as never);
      await act(async () => {
        await result.current.handleRevokePartnerInvite("invite-1");
      });
      expect(result.current.partnerInviteLink).toBe(SHAREABLE_INVITE_LINK);

      mockRevokeManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: {} as never,
      });
      await act(async () => {
        await result.current.handleRevokePartnerInvite("invite-1");
      });
      expect(result.current.partnerInviteLink).toBe("");
    });

    it("keeps a just-issued link when a different pending invite is revoked", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(true);
      mockIssueManagedPartnerInvite.mockResolvedValue({
        ok: true,
        value: {
          invite: { id: "invite-new" } as never,
          inviteURL: "https://invite.ovumcy.cloud/i/abc123",
        },
      });
      mockRevokeManagedPartnerInvite.mockResolvedValue({ ok: true, value: {} as never });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleIssuePartnerInvite();
      });
      expect(result.current.partnerInviteLink).toBe(SHAREABLE_INVITE_LINK);

      await act(async () => {
        await result.current.handleRevokePartnerInvite("invite-old");
      });
      expect(result.current.partnerInviteLink).toBe(SHAREABLE_INVITE_LINK);

      await act(async () => {
        await result.current.handleRevokePartnerInvite("invite-new");
      });
      expect(result.current.partnerInviteLink).toBe("");
    });
  });

  describe("handleRevokePartnerGrant", () => {
    it("does nothing without a loaded state", async () => {
      const core = createBackupSyncSessionCoreMock({ state: null });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleRevokePartnerGrant("grant-1");
      });

      expect(mockRevokeManagedPartnerGrant).not.toHaveBeenCalled();
    });

    it("does not revoke when the owner declines the confirm", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(false);
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleRevokePartnerGrant("grant-1");
      });

      expect(mockOpenConfirmation).toHaveBeenCalledWith(
        core.partnerCopy.revokeGrantLabel,
        core.viewData.common.confirmAction,
        core.viewData.common.cancelAction,
      );
      expect(mockRevokeManagedPartnerGrant).not.toHaveBeenCalled();
    });

    it("says in the question that open invites are cancelled too", async () => {
      const invite = {
        id: "invite-1",
        acceptedAt: null,
        revokedAt: null,
        expiresAt: "2026-03-27T08:00:00.000Z",
      };
      const askWith = async (invites: object[]) => {
        const core = createBackupSyncSessionCoreMock({
          partnerOverview: { owned: { invites, grants: [] }, sharedWithMe: [] } as never,
        });
        mockOpenConfirmation.mockResolvedValue(false);
        const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));
        await act(async () => {
          await result.current.handleRevokePartnerGrant("grant-1");
        });
        return { asked: mockOpenConfirmation.mock.calls.at(-1)?.[0], copy: core.partnerCopy };
      };

      const open = await askWith([invite]);
      expect(open.asked).toContain(open.copy.revokeGrantLabel);
      expect(open.asked).toContain(open.copy.revokeGrantCancelsInvites);

      const closed = await askWith([
        { ...invite, acceptedAt: "2026-03-19T08:00:00.000Z" },
        { ...invite, revokedAt: "2026-03-19T08:00:00.000Z" },
        { ...invite, expiresAt: "2026-03-19T08:00:00.000Z" },
      ]);
      expect(closed.asked).toBe(closed.copy.revokeGrantLabel);
    });

    it("surfaces the mapped error and never touches the local grant key when the server call fails", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(true);
      mockRevokeManagedPartnerGrant.mockResolvedValue({
        ok: false,
        errorCode: "not_connected",
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleRevokePartnerGrant("grant-1");
      });

      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.notConnected,
      );
      expect(mockClearManagedPartnerGrantKey).not.toHaveBeenCalled();
      expect(core.reloadPartnerAccess).not.toHaveBeenCalled();
      expect(result.current.isPartnerBusy).toBe(false);
    });

    it("clears the local grant key and refreshes partner access on confirmed success", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(true);
      mockRevokeManagedPartnerGrant.mockResolvedValue({
        ok: true,
        value: createGrant({ revokedAt: "2026-03-20T08:00:00.000Z" }),
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));
      await act(async () => {
        result.current.setPartnerInviteLink("https://invite.example/pending");
      });

      await act(async () => {
        await result.current.handleRevokePartnerGrant("grant-1");
      });

      expect(mockClearManagedPartnerGrantKey).toHaveBeenCalledWith(
        core.partnerShareSecretStore,
        "grant-1",
      );
      // The grant revoke also revoked the owner's pending invites server-side.
      expect(result.current.partnerInviteLink).toBe("");
      expect(core.setPartnerStatusMessage).toHaveBeenCalledWith(
        core.partnerCopy.statusGrantRevoked,
      );
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(core.state);
      expect(result.current.isPartnerBusy).toBe(false);
    });

    it.each(["grant", "invite"] as const)(
      "still reports a confirmed %s revoke when withdrawing the consent fails",
      async (target) => {
        const core = createBackupSyncSessionCoreMock();
        jest
          .mocked(core.storage.readSyncPreferencesRecord)
          .mockRejectedValue(new Error("storage unavailable"));
        mockOpenConfirmation.mockResolvedValue(true);
        mockRevokeManagedPartnerGrant.mockResolvedValue({
          ok: true,
          value: createGrant({ revokedAt: "2026-03-20T08:00:00.000Z" }),
        });
        mockRevokeManagedPartnerInvite.mockResolvedValue({
          ok: true,
          value: {
            id: "invite-1",
            ownerAccountID: "owner-1",
            accessLevel: "summary",
            status: "revoked",
            expiresAt: "2026-04-01T00:00:00.000Z",
            acceptedAt: null,
            acceptedAccountID: null,
            revokedAt: "2026-03-20T08:00:00.000Z",
            revokedReason: "owner_revoked",
            createdBy: "owner-1",
            createdAt: "2026-03-18T00:00:00.000Z",
            updatedAt: "2026-03-20T08:00:00.000Z",
          },
        });
        const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

        await act(async () => {
          if (target === "grant") {
            await result.current.handleRevokePartnerGrant("grant-1");
          } else {
            await result.current.handleRevokePartnerInvite("invite-1");
          }
        });

        expect(core.setPartnerStatusMessage).toHaveBeenCalledWith(
          target === "grant"
            ? core.partnerCopy.statusGrantRevoked
            : core.partnerCopy.statusInviteRevoked,
        );
      },
    );

    it("withdraws the partner-sharing consent and keeps the sync consent on a confirmed revoke", async () => {
      const core = createBackupSyncSessionCoreMock();
      const grant = { revision: "2026-11-25", givenAt: "2026-11-25T10:00:00.000Z" };
      jest.mocked(core.storage.readSyncPreferencesRecord).mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        dataSharingConsent: { managed_sync: grant, partner_share: grant },
      });
      mockOpenConfirmation.mockResolvedValue(true);
      mockRevokeManagedPartnerGrant.mockResolvedValue({
        ok: true,
        value: createGrant({ revokedAt: "2026-03-20T08:00:00.000Z" }),
      });
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleRevokePartnerGrant("grant-1");
      });

      expect(core.storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
        expect.anything(),
        { dataSharingConsent: { managed_sync: grant } },
      );
    });

    it("still surfaces success after a non-fatal failure to clear the local grant key", async () => {
      const core = createBackupSyncSessionCoreMock();
      mockOpenConfirmation.mockResolvedValue(true);
      mockRevokeManagedPartnerGrant.mockResolvedValue({
        ok: true,
        value: createGrant({ revokedAt: "2026-03-20T08:00:00.000Z" }),
      });
      mockClearManagedPartnerGrantKey.mockRejectedValue(new Error("boom"));
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(async () => {
        await result.current.handleRevokePartnerGrant("grant-1");
      });

      // The server already accepted the revoke, so the flow still ends in
      // the success state even though the local key cleanup failed...
      expect(core.setPartnerErrorMessage).toHaveBeenCalledWith(
        core.partnerCopy.errors.generic,
      );
      expect(core.setPartnerStatusMessage).toHaveBeenCalledWith(
        core.partnerCopy.statusGrantRevoked,
      );
      expect(core.reloadPartnerAccess).toHaveBeenCalledWith(core.state);
      expect(result.current.isPartnerBusy).toBe(false);
    });
  });

  describe("handleOpenPartnerGrant", () => {
    it("navigates to the read-only partner-shared route with the grant id", async () => {
      const core = createBackupSyncSessionCoreMock();
      const { result } = await renderHook(() => useBackupSyncPartnerAccess(core));

      await act(() => {
        result.current.handleOpenPartnerGrant("grant-42");
      });

      expect(core.router.push).toHaveBeenCalledWith({
        pathname: "/partner-shared",
        params: { grant_id: "grant-42" },
      });
    });
  });
});
