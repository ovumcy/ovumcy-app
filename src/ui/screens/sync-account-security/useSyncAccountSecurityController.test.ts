import {
  readManagedPartnerInviteToken,
  stashManagedPartnerInviteToken,
} from "../../../security/managed-partner-invite-token-buffer";
import { act, renderHook } from "@testing-library/react-native";

import { createSyncSecretsRecord } from "../../../security/sync-crypto";
import { createLocalAppStorageMock } from "../../../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../../../test/create-sync-secret-store-mock";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "../../../sync/sync-contract";
import { writeNewSelfHostedSession } from "../../../sync/managed-session-refresh-service";
import { readSyncWipeEpoch } from "../../../sync/sync-wipe-epoch";
import * as managedCloudAPIClient from "../../../sync/managed-cloud-api-client";
import * as syncAPIClient from "../../../sync/sync-api-client";
import * as syncTOTPService from "../../../sync/sync-totp-service";
import * as syncAccountSessionService from "../../../sync/sync-account-session-service";
import * as syncAccountRecoveryService from "../../../sync/sync-account-recovery-service";
import * as syncClientService from "../../../sync/sync-client-service";
import { useSyncAccountSecurityController } from "./useSyncAccountSecurityController";

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react");
    useEffect(effect, [effect]);
  },
}));

function connectedSecrets() {
  const { record } = createSyncSecretsRecord(
    "Pixel 7",
    new Date("2026-05-17T08:00:00.000Z"),
  );
  return {
    ...record,
    authSessionToken: "community-session-1",
    managedAuthSessionToken: "managed-session-1",
  };
}

// What a later sign-in to the same server stores over `secrets`.
function signedInAgain(secrets: ReturnType<typeof connectedSecrets>) {
  return {
    ...secrets,
    authSessionToken: "community-session-2",
    authSessionBaseURL: "https://192.168.1.20:8080",
  };
}

function managedPreferences(): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed",
    deviceLabel: "Pixel 7",
    setupStatus: "connected",
  };
}

function selfHostedPreferences(): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted",
    endpointInput: "192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "connected",
  };
}

describe("useSyncAccountSecurityController", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it("cancels no held reset before the account is loaded", async () => {
    const cancel = jest.spyOn(
      syncAccountRecoveryService,
      "cancelPendingPasswordReset",
    );
    const { result } = await renderHook(() =>
      useSyncAccountSecurityController({
        storage: createLocalAppStorageMock({
          readSyncPreferencesRecord: jest.fn(() => new Promise<never>(() => {})),
        }),
        syncSecretStore: createSyncSecretStoreMock(connectedSecrets()),
      }),
    );
    await act(async () => {
      await result.current.handleCancelPendingReset();
    });
    expect(cancel).not.toHaveBeenCalled();
  });

  it("gives a token of an earlier build its address before it reads the account", async () => {
    const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
    let addressAtRead: string | null | undefined;
    jest
      .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
      .mockImplementation(async (store) => {
        addressAtRead = (await store.readSyncSecrets())?.authSessionBaseURL;
        return { twoFactorEnabled: true, accountLogin: null };
      });
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
    });

    const { result } = await renderHook(() =>
      useSyncAccountSecurityController({ storage, syncSecretStore }),
    );
    await act(async () => {});

    expect(addressAtRead).toBe("https://192.168.1.20:8080");
    expect(result.current.twoFactorEnabled).toBe(true);
  });

  it("still shows the account's settings when the secrets cannot be read", async () => {
    const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
    jest
      .spyOn(syncSecretStore, "readSyncSecrets")
      .mockRejectedValue(new Error("keychain locked"));
    jest
      .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
      .mockResolvedValue(null);
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
    });

    const { result } = await renderHook(() =>
      useSyncAccountSecurityController({ storage, syncSecretStore }),
    );
    await act(async () => {});

    expect(result.current.isLoading).toBe(false);
  });

  it.each([
    ["handleChangePassword", syncAccountRecoveryService, "changeSyncAccountPassword", 3],
    ["handleSubmitResetPassword", syncAccountRecoveryService, "resetSyncAccountPassword", 4],
    ["handleCancelPendingReset", syncAccountRecoveryService, "cancelPendingPasswordReset", 4],
    ["handleRegenerate", syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode", 4],
    ["handleStartTOTPEnrollment", syncTOTPService, "startTOTPEnrollment", 3],
    ["handleDisableTOTP", syncTOTPService, "disableTOTP", 3],
  ] as const)("%s sends nothing more once the screen is closed", async (action, service, call, at) => {
    const send = jest
      .spyOn(service as Record<string, jest.Func>, call)
      .mockResolvedValue({ ok: false, errorCode: "cancelled" });
    jest
      .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
      .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
    const createClient = jest.spyOn(syncAPIClient, "createSyncAPIClient");
    const createCloudClient = jest.spyOn(managedCloudAPIClient, "createManagedCloudAPIClient");
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
    });
    const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
    const { result, unmount } = await renderHook(() =>
      useSyncAccountSecurityController({ storage, syncSecretStore }),
    );
    await act(async () => {});
    await act(async () => {
      await result.current[action]();
    });
    const factories = send.mock.calls[0]!.slice(at) as ((baseURL: string) => unknown)[];
    expect(factories).toHaveLength(2);
    factories[0]!("https://192.168.1.20:8080");
    factories[1]!("https://managed.example.test");
    const signals = [createClient.mock.calls[0]![2]!, createCloudClient.mock.calls[0]![2]!];
    expect(signals.map(({ aborted }) => aborted)).toEqual([false, false]);
    await unmount();
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, true]);
  });

  describe("a session stored since the account was read", () => {
    it.each([
      ["handleChangePassword", syncAccountRecoveryService, "changeSyncAccountPassword"],
      ["handleCancelPendingReset", syncAccountRecoveryService, "cancelPendingPasswordReset"],
      ["handleRegenerate", syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode"],
      ["handleStartTOTPEnrollment", syncTOTPService, "startTOTPEnrollment"],
      ["handleVerifyTOTPEnrollment", syncTOTPService, "verifyTOTPEnrollment"],
      ["handleDisableTOTP", syncTOTPService, "disableTOTP"],
    ] as const)("%s sends nothing and reads the account again", async (action, service, call) => {
      const send = jest.spyOn(service as Record<string, jest.Func>, call);
      const describeAccount = jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
      });
      const secrets = connectedSecrets();
      const syncSecretStore = createSyncSecretStoreMock(secrets);
      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(() => {
        result.current.setChangeCurrentPassword("typed for the first account");
      });
      expect(describeAccount).toHaveBeenCalledTimes(1);

      await writeNewSelfHostedSession(
        syncSecretStore,
        {
          ...secrets,
          authSessionToken: "community-session-2",
          authSessionBaseURL: "https://192.168.1.20:8080",
        },
        readSyncWipeEpoch(),
      );
      await act(async () => {
        await result.current[action]();
      });

      expect(send).not.toHaveBeenCalled();
      expect(result.current.sessionChanged).toBe(true);
      expect(result.current.changeCurrentPassword).toBe("");
      expect(describeAccount).toHaveBeenCalledTimes(2);
    });
  });

  describe("another server in the stored preferences", () => {
    async function openWithResetToken(second: SyncPreferencesRecord) {
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
      jest.spyOn(syncAccountRecoveryService, "requestSyncPasswordReset").mockResolvedValue({
        ok: true,
        resetToken: "token of the first server",
        resetTokenExpiresAt: "2026-05-17T09:00:00.000Z",
      });
      let stored = selfHostedPreferences();
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn(async () => stored),
      });
      const secrets = connectedSecrets();
      const syncSecretStore = createSyncSecretStoreMock(secrets);
      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleRequestReset();
      });
      await act(() => {
        result.current.setForgotNewPassword("typed for the first server");
      });
      expect(result.current.forgotStage).toBe("new_password");
      return {
        result,
        signIn: () =>
          writeNewSelfHostedSession(
            syncSecretStore,
            signedInAgain(secrets),
            readSyncWipeEpoch(),
          ),
        storeSecond: () => {
          stored = second;
        },
      };
    }

    it.each([
      ["mode", () => managedPreferences()],
      ["address", () => ({ ...selfHostedPreferences(), endpointInput: "https://second.example" })],
    ] as const)("drops an open reset when the %s differs", async (_what, second) => {
      const regenerate = jest.spyOn(
        syncAccountRecoveryService,
        "regenerateSyncAccountRecoveryCode",
      );
      const { result, storeSecond } = await openWithResetToken(second());
      // The count has not moved: the preferences alone show the difference.
      storeSecond();

      await act(async () => {
        await result.current.handleRegenerate();
      });

      expect(regenerate).not.toHaveBeenCalled();
      expect(result.current.sessionChanged).toBe(true);
      expect(result.current.forgotStage).toBe("credentials");
      expect(result.current.forgotNewPassword).toBe("");
      expect(result.current.preferences).toEqual(second());
    });

    it("keeps an open reset under a new session of the same server", async () => {
      const { result, signIn } = await openWithResetToken(selfHostedPreferences());
      await signIn();

      await act(async () => {
        await result.current.handleRegenerate();
      });

      expect(result.current.sessionChanged).toBe(true);
      expect(result.current.forgotStage).toBe("new_password");
      expect(result.current.forgotNewPassword).toBe("typed for the first server");
    });
  });

  describe("an answer that arrives after the screen moved to another server", () => {
    async function moveWhileWaiting(
      start: (controller: ReturnType<typeof useSyncAccountSecurityController>) => Promise<void>,
    ) {
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
      let stored = selfHostedPreferences();
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn(async () => stored),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      let answered: Promise<void> = Promise.resolve();
      await act(async () => {
        answered = start(result.current);
      });
      stored = managedPreferences();
      await act(async () => {
        await result.current.handleRegenerate();
      });
      expect(result.current.preferences).toEqual(managedPreferences());
      return { result, answered };
    }

    it("does not open the new-password step with the first server's token", async () => {
      let answer: () => void = () => {};
      jest.spyOn(syncAccountRecoveryService, "requestSyncPasswordReset").mockReturnValue(
        new Promise((resolve) => {
          answer = () =>
            resolve({
              ok: true,
              resetToken: "token of the first server",
              resetTokenExpiresAt: "2026-05-17T09:00:00.000Z",
            });
        }),
      );
      const { result, answered } = await moveWhileWaiting((controller) =>
        controller.handleRequestReset(),
      );

      await act(async () => {
        answer();
        await answered;
      });

      expect(result.current.forgotStage).toBe("credentials");
    });

    it("reveals the reset's recovery code but keeps the new server", async () => {
      let answer: () => void = () => {};
      jest.spyOn(syncAccountRecoveryService, "resetSyncAccountPassword").mockReturnValue(
        new Promise((resolve) => {
          answer = () =>
            resolve({
              ok: true,
              recoveryCode: "code of the first account",
              preferences: selfHostedPreferences(),
              signedOut: false,
            });
        }),
      );
      const { result, answered } = await moveWhileWaiting((controller) =>
        controller.handleSubmitResetPassword(),
      );

      await act(async () => {
        answer();
        await answered;
      });

      expect(result.current.revealedRecoveryCode).toBe("code of the first account");
      expect(result.current.preferences).toEqual(managedPreferences());
    });
  });

  describe("a session read that fails when the screen comes back", () => {
    async function comeBack(second: SyncPreferencesRecord) {
      const pendingPasswordReset = { effectiveAt: "2099-01-05T10:00:00.000Z" };
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValueOnce({
          twoFactorEnabled: true,
          accountLogin: "login",
          pendingPasswordReset,
        })
        .mockResolvedValueOnce(null);
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest
          .fn()
          .mockResolvedValueOnce(managedPreferences())
          .mockResolvedValue(second),
      });
      const firstStore = createSyncSecretStoreMock(connectedSecrets());
      const { result, rerender } = await renderHook(
        ({ syncSecretStore }: { syncSecretStore: typeof firstStore }) =>
          useSyncAccountSecurityController({ storage, syncSecretStore }),
        { initialProps: { syncSecretStore: firstStore } },
      );
      await act(async () => {});
      expect(result.current.pendingReset).toEqual(pendingPasswordReset);
      // Another store instance runs the focus effect again.
      await rerender({ syncSecretStore: { ...firstStore } });
      await act(async () => {});
      return result.current;
    }

    it("keeps a held-reset warning of a connected session", async () => {
      const { accountLogin, pendingReset, twoFactorEnabled } = await comeBack(managedPreferences());

      expect(pendingReset).not.toBeNull();
      expect(accountLogin).toBe("login");
      expect(twoFactorEnabled).toBe(true);
    });

    it("clears the account once this device was signed out", async () => {
      const { accountLogin, pendingReset, twoFactorEnabled } = await comeBack({
        ...managedPreferences(),
        setupStatus: "local_ready",
      });

      expect(pendingReset).toBeNull();
      expect(accountLogin).toBeNull();
      expect(twoFactorEnabled).toBeNull();
    });
  });

  it("reads no status after a reset when a new session was stored meanwhile", async () => {
    const describeAccount = jest
      .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
      .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
    });
    const secrets = connectedSecrets();
    const syncSecretStore = createSyncSecretStoreMock(secrets);
    jest
      .spyOn(syncAccountRecoveryService, "resetSyncAccountPassword")
      .mockImplementation(async () => {
        await writeNewSelfHostedSession(
          syncSecretStore,
          signedInAgain(secrets),
          readSyncWipeEpoch(),
        );
        return {
          ok: true,
          recoveryCode: "code",
          preferences: selfHostedPreferences(),
          signedOut: false,
        };
      });
    const { result } = await renderHook(() =>
      useSyncAccountSecurityController({ storage, syncSecretStore }),
    );
    await act(async () => {});

    await act(async () => {
      await result.current.handleSubmitResetPassword();
    });

    expect(result.current.revealedRecoveryCode).toBe("code");
    expect(describeAccount).toHaveBeenCalledTimes(1);
  });

  it("sends an action once when it is pressed twice", async () => {
    jest
      .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
      .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
    const regenerate = jest
      .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
      .mockResolvedValue({ ok: false, errorCode: "invalid_current_password" });
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
    });
    const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
    const { result } = await renderHook(() =>
      useSyncAccountSecurityController({ storage, syncSecretStore }),
    );
    await act(async () => {});

    await act(async () => {
      await Promise.all([result.current.handleRegenerate(), result.current.handleRegenerate()]);
    });

    expect(regenerate).toHaveBeenCalledTimes(1);
  });

  it("drops the previous account's answer when it arrives after the new one", async () => {
    let answerFirst: (login: string) => void = () => {};
    jest
      .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answerFirst = (accountLogin) => resolve({ twoFactorEnabled: true, accountLogin });
        }),
      )
      .mockResolvedValueOnce({ twoFactorEnabled: false, accountLogin: "second" });
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
    });
    const secrets = connectedSecrets();
    const syncSecretStore = createSyncSecretStoreMock(secrets);
    const { result } = await renderHook(() =>
      useSyncAccountSecurityController({ storage, syncSecretStore }),
    );
    await act(async () => {});
    await writeNewSelfHostedSession(
      syncSecretStore,
      signedInAgain(secrets),
      readSyncWipeEpoch(),
    );
    await act(async () => {
      await result.current.handleRegenerate();
    });

    await act(async () => {
      answerFirst("first");
    });

    expect(result.current.accountLogin).toBe("second");
    expect(result.current.twoFactorEnabled).toBe(false);
  });

  describe("handleVerifyTOTPEnrollment", () => {
    it("re-derives twoFactorEnabled from the server after successful verify", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());

      // Initial describe on mount returns unknown (null)
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValueOnce(null)
        // After verify succeeds, describe returns the real server state
        .mockResolvedValueOnce({ twoFactorEnabled: true, accountLogin: null });

      jest
        .spyOn(syncTOTPService, "verifyTOTPEnrollment")
        .mockResolvedValue({ ok: true, recoveryCode: null });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );

      // Wait for initial mount effect
      await act(async () => {});

      expect(result.current.twoFactorEnabled).toBeNull();

      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(syncAccountSessionService.describeSyncAccountTwoFactor).toHaveBeenCalledTimes(2);
      expect(result.current.twoFactorEnabled).toBe(true);
    });

    it("exposes the Account ID read from the session and flags a managed account", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: false, accountLogin: "a3f9-0c12-77be-4d01" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      expect(result.current.accountLogin).toBe("a3f9-0c12-77be-4d01");
      expect(result.current.isManaged).toBe(true);
    });

    it("exposes no Account ID and no managed flag for a self-hosted account whose status cannot be read", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      expect(result.current.accountLogin).toBeNull();
      expect(result.current.isManaged).toBe(false);
    });

    it("keeps previous twoFactorEnabled when describe fails after verify", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());

      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        // Mount: returns false (was already disabled)
        .mockResolvedValueOnce({ twoFactorEnabled: false, accountLogin: null })
        // After verify: describe fails
        .mockResolvedValueOnce(null);

      jest
        .spyOn(syncTOTPService, "verifyTOTPEnrollment")
        .mockResolvedValue({ ok: true, recoveryCode: null });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );

      await act(async () => {});

      expect(result.current.twoFactorEnabled).toBe(false);

      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      // State is preserved from before the mutation
      expect(result.current.twoFactorEnabled).toBe(false);
    });
  });

  describe("handleDisableTOTP", () => {
    it.each([
      ["managed", managedPreferences],
      ["self_hosted", selfHostedPreferences],
    ] as const)(
      "clears this device's %s session after a successful disable",
      async (_mode, preferencesFixture) => {
        const preferences = preferencesFixture();
        const storage = createLocalAppStorageMock({
          readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
        });
        const syncSecretStore = createSyncSecretStoreMock({
          ...connectedSecrets(),
          authSessionToken: "community-session",
          managedAuthSessionToken: "managed-session",
        });
        jest
          .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
          .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
        jest.spyOn(syncTOTPService, "disableTOTP").mockResolvedValue({ ok: true });
        stashManagedPartnerInviteToken("invite-1");

        const { result } = await renderHook(() =>
          useSyncAccountSecurityController({ storage, syncSecretStore }),
        );
        await act(async () => {});
        expect(result.current.twoFactorEnabled).toBe(true);

        await act(async () => {
          await result.current.handleDisableTOTP();
        });

        const secrets = await syncSecretStore.readSyncSecrets();
        expect(secrets?.authSessionToken).toBeNull();
        if (preferences.mode === "managed") {
          expect(secrets?.managedAuthSessionToken).toBeNull();
        }
        expect(storage.writeSyncPreferencesRecord).toHaveBeenCalledWith(
          expect.objectContaining({ mode: preferences.mode, setupStatus: "local_ready" }),
        );
        // No live session is left to ask; the server just turned it off.
        expect(
          syncAccountSessionService.describeSyncAccountTwoFactor,
        ).toHaveBeenCalledTimes(1);
        expect(result.current.twoFactorEnabled).toBe(false);
        expect(result.current.totpStage).toBe("completed");
        expect(result.current.totpStatus).toBe("success");
        expect(readManagedPartnerInviteToken()).toBe("");
      },
    );

    it("keeps a newer session and its buffered invite when one was established during the disable", async () => {
      const preferences = managedPreferences();
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValueOnce({ twoFactorEnabled: true, accountLogin: "aaaa-old" })
        .mockResolvedValueOnce({ twoFactorEnabled: true, accountLogin: "bbbb-new" });
      jest.spyOn(syncTOTPService, "disableTOTP").mockResolvedValue({ ok: true });
      jest
        .spyOn(syncClientService, "clearLocalSyncSessionSince")
        .mockResolvedValue({ preferences, cleared: false });
      stashManagedPartnerInviteToken("invite-newer");

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(async () => {
        await result.current.handleDisableTOTP();
      });

      expect(readManagedPartnerInviteToken()).toBe("invite-newer");
      expect(result.current.totpStatus).toBe("success");
      // The standing session's own status, read after the disable.
      expect(
        syncAccountSessionService.describeSyncAccountTwoFactor,
      ).toHaveBeenCalledTimes(2);
      expect(result.current.twoFactorEnabled).toBe(true);
      expect(result.current.accountLogin).toBe("bbbb-new");
      stashManagedPartnerInviteToken("");
    });

    it("shows an unknown two-factor status when the standing session cannot be read", async () => {
      const preferences = managedPreferences();
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValueOnce({ twoFactorEnabled: true, accountLogin: null })
        .mockRejectedValueOnce(new Error("secure store unavailable"));
      jest.spyOn(syncTOTPService, "disableTOTP").mockResolvedValue({ ok: true });
      jest
        .spyOn(syncClientService, "clearLocalSyncSessionSince")
        .mockResolvedValue({ preferences, cleared: false });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(async () => {
        await result.current.handleDisableTOTP();
      });

      expect(result.current.totpStatus).toBe("success");
      expect(result.current.twoFactorEnabled).toBeNull();
      expect(result.current.accountLogin).toBeNull();
    });

    it("still completes the disable when clearing the local session fails", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
        writeSyncPreferencesRecord: jest.fn().mockRejectedValue(new Error("disk full")),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
      jest.spyOn(syncTOTPService, "disableTOTP").mockResolvedValue({ ok: true });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(async () => {
        await result.current.handleDisableTOTP();
      });

      expect(result.current.totpStatus).toBe("success");
      expect(result.current.totpStage).toBe("completed");
      expect(result.current.twoFactorEnabled).toBe(false);
    });
  });

  // FIX 7.1: a successful reset wipes local session tokens and drops setup back
  // to local_ready, so this device is signed out. The controller must surface an
  // explicit signed-out flag; otherwise the next security action silently fails
  // with not_connected.
  describe("handleSubmitResetPassword (refused or unanswered)", () => {
    async function submitResets(
      ...errorCodes: syncAccountRecoveryService.ResetSyncPasswordErrorCode[]
    ) {
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      const reset = jest.spyOn(syncAccountRecoveryService, "resetSyncAccountPassword");
      for (const errorCode of errorCodes) {
        reset.mockResolvedValueOnce({ ok: false, errorCode });
      }
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      for (let sent = 0; sent < errorCodes.length; sent += 1) {
        await act(async () => {
          await result.current.handleSubmitResetPassword();
        });
      }
      return result.current;
    }

    it.each(["network_failed", "generic"] as const)(
      "reports a %s answer as a possibly applied reset",
      async (errorCode) => {
        const { forgotErrorCode, forgotStatus } = await submitResets(errorCode);

        expect(forgotErrorCode).toBe("reset_password_response_lost");
        expect(forgotStatus).toBe("idle");
      },
    );

    it("keeps saying so when the retry finds the reset token spent", async () => {
      const { forgotErrorCode } = await submitResets("network_failed", "invalid_reset_token");

      expect(forgotErrorCode).toBe("reset_password_response_lost");
    });

    it("says so too when the server had seen the request, or called it late", async () => {
      expect((await submitResets("proof_used")).forgotErrorCode).toBe(
        "reset_password_response_lost",
      );
      expect((await submitResets("proof_expired")).forgotErrorCode).toBe("proof_expired");
      expect(
        (await submitResets("proof_expired", "invalid_reset_token")).forgotErrorCode,
      ).toBe("reset_password_response_lost");
    });

    it("calls no reset possible that was never sent", async () => {
      jest
        .spyOn(syncAccountRecoveryService, "resetSyncAccountPassword")
        .mockResolvedValueOnce({ ok: false, errorCode: "network_failed", notSent: true });
      expect((await submitResets("invalid_reset_token")).forgotErrorCode).toBe("network_failed");
    });

    it.each(["invalid_reset_token", "weak_new_password"] as const)(
      "keeps the server's own %s answer",
      async (errorCode) => {
        expect((await submitResets(errorCode)).forgotErrorCode).toBe(errorCode);
      },
    );
  });

  describe("handleSubmitResetPassword (FIX 7.1 signed-out state)", () => {
    function localReadyPreferences(): SyncPreferencesRecord {
      return { ...managedPreferences(), setupStatus: "local_ready" };
    }

    it("exposes forgotSignedOut after a successful reset", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "resetSyncAccountPassword")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "newcode0000newcode0000newcode00",
          preferences: localReadyPreferences(),
          signedOut: true,
        });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      expect(result.current.forgotSignedOut).toBe(false);

      await act(async () => {
        await result.current.handleSubmitResetPassword();
      });

      expect(result.current.forgotSignedOut).toBe(true);
      expect(result.current.forgotStage).toBe("completed");
    });

    it("drops a buffered invite when the reset revoked this session but its local clear failed", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "resetSyncAccountPassword")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "newcode0000newcode0000newcode00",
          preferences: managedPreferences(),
          signedOut: false,
          sessionRevoked: true,
        });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      stashManagedPartnerInviteToken("invite-1");

      await act(async () => {
        await result.current.handleSubmitResetPassword();
      });

      expect(result.current.forgotSignedOut).toBe(false);
      expect(readManagedPartnerInviteToken()).toBe("");
    });

    it("clears forgotSignedOut when the forgot flow is cancelled", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "resetSyncAccountPassword")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "newcode0000newcode0000newcode00",
          preferences: localReadyPreferences(),
          signedOut: true,
        });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleSubmitResetPassword();
      });
      expect(result.current.forgotSignedOut).toBe(true);

      await act(() => {
        result.current.handleCancelForgot();
      });
      expect(result.current.forgotSignedOut).toBe(false);
    });

    it("does not flag signed-out when the reset fails", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "resetSyncAccountPassword")
        .mockResolvedValue({ ok: false, errorCode: "invalid_reset_token" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(async () => {
        await result.current.handleSubmitResetPassword();
      });

      expect(result.current.forgotSignedOut).toBe(false);
      expect(result.current.forgotErrorCode).toBe("invalid_reset_token");
    });

    it("does not flag signed-out when the reset kept this device's session", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "resetSyncAccountPassword")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "newcode0000newcode0000newcode00",
          preferences: managedPreferences(),
          signedOut: false,
        });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleSubmitResetPassword();
      });

      expect(result.current.forgotStage).toBe("completed");
      expect(result.current.forgotSignedOut).toBe(false);
    });
  });

  // FIX 7.2: a rate_limited result surfaces the distinct error code (the screen
  // maps it to the wait message and disables submit). Confirm the controller
  // exposes the code rather than swallowing it into a generic error.
  describe("rate_limited results (FIX 7.2)", () => {
    it("surfaces rate_limited from a change-password attempt", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "changeSyncAccountPassword")
        .mockResolvedValue({ ok: false, errorCode: "rate_limited" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(async () => {
        await result.current.handleChangePassword();
      });

      expect(result.current.changeErrorCode).toBe("rate_limited");
      expect(result.current.changeStatus).toBe("idle");

      await act(async () => {
        result.current.setChangeNewPassword("another-password");
      });
      expect(result.current.changeErrorCode).toBeNull();
    });

    it("surfaces rate_limited from a reset request attempt", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "requestSyncPasswordReset")
        .mockResolvedValue({ ok: false, errorCode: "rate_limited" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(async () => {
        await result.current.handleRequestReset();
      });

      expect(result.current.forgotErrorCode).toBe("rate_limited");

      await act(async () => {
        result.current.setForgotLogin("someone@example.com");
      });
      expect(result.current.forgotErrorCode).toBeNull();
    });

    it("lifts rate_limited on the next edit of the regenerate form only", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      const regenerate = jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({ ok: false, errorCode: "rate_limited" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleRegenerate();
      });
      expect(result.current.regenerateErrorCode).toBe("rate_limited");

      await act(async () => {
        result.current.setRegeneratePassword("new-password");
      });
      expect(result.current.regeneratePassword).toBe("new-password");
      expect(result.current.regenerateErrorCode).toBeNull();

      regenerate.mockResolvedValue({ ok: false, errorCode: "invalid_current_password" });
      await act(async () => {
        await result.current.handleRegenerate();
      });
      expect(result.current.regenerateErrorCode).toBe("invalid_current_password");
      await act(async () => {
        result.current.setRegeneratePassword("other-password");
      });
      expect(result.current.regenerateErrorCode).toBe("invalid_current_password");
    });

    it("lifts rate_limited on the next edit of the TOTP disable form", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncTOTPService, "disableTOTP")
        .mockResolvedValue({ ok: false, errorCode: "rate_limited" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleDisableTOTP();
      });
      expect(result.current.totpErrorCode).toBe("rate_limited");

      await act(async () => {
        result.current.setTotpDisableCode("123456");
      });
      expect(result.current.totpDisableCode).toBe("123456");
      expect(result.current.totpErrorCode).toBeNull();
    });
  });

  describe("regenerate with no readable answer", () => {
    it.each(["network_failed", "generic"] as const)(
      "warns that the previous code may be replaced after %s",
      async (errorCode) => {
        const storage = createLocalAppStorageMock({
          readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
        });
        const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
        jest
          .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
          .mockResolvedValue(null);
        jest
          .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
          .mockResolvedValue({ ok: false, errorCode });

        const { result } = await renderHook(() =>
          useSyncAccountSecurityController({ storage, syncSecretStore }),
        );
        await act(async () => {});
        await act(async () => {
          await result.current.handleRegenerate();
        });

        expect(result.current.regenerateErrorCode).toBe("regenerate_response_lost");
        expect(result.current.regenerateStatus).toBe("idle");
        expect(result.current.revealedRecoveryCode).toBe("");
      },
    );

    it("keeps a refusal the server answered as its own error", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({ ok: false, errorCode: "invalid_current_password" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleRegenerate();
      });

      expect(result.current.regenerateErrorCode).toBe("invalid_current_password");
    });
  });

  // Sensitive-surface invariant: none of the mutating flows may reach a
  // service call before the account record is loaded. `preferences` starts
  // `null` and only becomes non-null in the same synchronous block that
  // flips `isLoading` false, so calling a handler before the mount effect's
  // storage read resolves must fail closed (no-op) rather than dispatch
  // against an undefined account.
  describe("fail-closed before the account has loaded", () => {
    it("no-ops every mutating handler while preferences is still null", async () => {
      let resolveRead!: (value: SyncPreferencesRecord) => void;
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockReturnValue(
          new Promise<SyncPreferencesRecord>((resolve) => {
            resolveRead = resolve;
          }),
        ),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      const changePasswordSpy = jest.spyOn(
        syncAccountRecoveryService,
        "changeSyncAccountPassword",
      );
      const requestResetSpy = jest.spyOn(
        syncAccountRecoveryService,
        "requestSyncPasswordReset",
      );
      const submitResetSpy = jest.spyOn(
        syncAccountRecoveryService,
        "resetSyncAccountPassword",
      );
      const regenerateSpy = jest.spyOn(
        syncAccountRecoveryService,
        "regenerateSyncAccountRecoveryCode",
      );
      const startEnrollSpy = jest.spyOn(syncTOTPService, "startTOTPEnrollment");
      const verifySpy = jest.spyOn(syncTOTPService, "verifyTOTPEnrollment");
      const disableSpy = jest.spyOn(syncTOTPService, "disableTOTP");

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );

      // Fired synchronously, back-to-back, with no `await` between them so
      // the mount effect's pending storage read has no chance to resolve
      // and populate `preferences` before every guard has been exercised.
      void result.current.handleChangePassword();
      void result.current.handleRequestReset();
      void result.current.handleSubmitResetPassword();
      void result.current.handleRegenerate();
      void result.current.handleStartTOTPEnrollment();
      void result.current.handleVerifyTOTPEnrollment();
      void result.current.handleDisableTOTP();

      expect(changePasswordSpy).not.toHaveBeenCalled();
      expect(requestResetSpy).not.toHaveBeenCalled();
      expect(submitResetSpy).not.toHaveBeenCalled();
      expect(regenerateSpy).not.toHaveBeenCalled();
      expect(startEnrollSpy).not.toHaveBeenCalled();
      expect(verifySpy).not.toHaveBeenCalled();
      expect(disableSpy).not.toHaveBeenCalled();

      // Let the mount effect settle so it doesn't leak an unawaited update
      // into the next test.
      resolveRead(managedPreferences());
      await act(async () => {});
    });
  });

  describe("unmount while the account is still loading", () => {
    it("does not act on the storage read once the component has unmounted", async () => {
      let resolveRead: (value: SyncPreferencesRecord) => void = () => {};
      const readPromise = new Promise<SyncPreferencesRecord>((resolve) => {
        resolveRead = resolve;
      });
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockReturnValue(readPromise),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      const describeSpy = jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);

      const { result, unmount } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      expect(result.current.isLoading).toBe(true);

      await unmount();

      await act(async () => {
        resolveRead(managedPreferences());
        await readPromise;
        // flush the microtask the effect's continuation resumes on
        await Promise.resolve();
      });

      // The mount effect's cleanup flag must stop it from continuing past
      // the cancelled-guard: it never reaches the `describeSyncAccountTwoFactor`
      // re-derive call that only fires once `loaded` is handled.
      expect(describeSpy).not.toHaveBeenCalled();
    });
  });

  describe("handleChangePassword (success)", () => {
    it("clears the password fields and marks success after a successful change", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "changeSyncAccountPassword")
        .mockResolvedValue({ ok: true, recoveryCode: null });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(() => {
        result.current.setChangeCurrentPassword("old-password-123");
        result.current.setChangeNewPassword("new-password-456");
      });

      await act(async () => {
        await result.current.handleChangePassword();
      });

      expect(result.current.changeStatus).toBe("success");
      expect(result.current.changeCurrentPassword).toBe("");
      expect(result.current.changeNewPassword).toBe("");
      expect(result.current.changeErrorCode).toBeNull();
      expect(result.current.revealedRecoveryCode).toBe("");
    });

    it("reveals once the recovery code a self-hosted password change rotated", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
      jest
        .spyOn(syncAccountRecoveryService, "changeSyncAccountPassword")
        .mockResolvedValue({ ok: true, recoveryCode: "NEW-CODE-1" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(() => {
        result.current.setChangeCurrentPassword("old-password-123");
        result.current.setChangeNewPassword("new-password-456");
      });
      await act(async () => {
        await result.current.handleChangePassword();
      });

      expect(result.current.revealedRecoveryCode).toBe("NEW-CODE-1");
      expect(result.current.revealedRecoveryCodeFromPasswordChange).toBe(true);
      expect(result.current.revealedRecoveryCodeFromTOTP).toBe(false);

      await act(() => {
        result.current.handleAcknowledgeRecoveryCode();
      });
      expect(result.current.revealedRecoveryCode).toBe("");
      expect(result.current.revealedRecoveryCodeFromPasswordChange).toBe(false);
    });
  });

  describe("handleChangePassword (two-factor code)", () => {
    async function renderSelfHosted(twoFactorEnabled: boolean | null) {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(
          twoFactorEnabled === null ? null : { twoFactorEnabled, accountLogin: null },
        );
      const rendered = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(() => {
        rendered.result.current.setChangeCurrentPassword("old-password-123");
        rendered.result.current.setChangeNewPassword("new-password-456");
      });
      return rendered;
    }

    it("shows the code field for an enrolled self-hosted account and sends the code", async () => {
      const changeSpy = jest
        .spyOn(syncAccountRecoveryService, "changeSyncAccountPassword")
        .mockResolvedValue({ ok: true, recoveryCode: "NEW-CODE-1" });
      const { result } = await renderSelfHosted(true);

      expect(result.current.changeCodeVisible).toBe(true);
      await act(() => {
        result.current.setChangeCode("123456");
      });
      await act(async () => {
        await result.current.handleChangePassword();
      });

      expect(changeSpy.mock.calls[0]?.[2]).toEqual({
        currentPassword: "old-password-123",
        newPassword: "new-password-456",
        code: "123456",
      });
      expect(result.current.changeCode).toBe("");
    });

    it("never shows the code field on a managed account", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      expect(result.current.changeCodeVisible).toBe(false);
    });

    it("asks for a code, not a wrong one, when the server demands it unasked", async () => {
      jest
        .spyOn(syncAccountRecoveryService, "changeSyncAccountPassword")
        .mockResolvedValue({ ok: false, errorCode: "totp_invalid_code" });
      const { result } = await renderSelfHosted(null);

      expect(result.current.changeCodeVisible).toBe(false);
      await act(async () => {
        await result.current.handleChangePassword();
      });

      expect(result.current.changeErrorCode).toBe("totp_code_required");
      expect(result.current.changeCodeVisible).toBe(true);
    });

    it("keeps a replayed-code answer as is once the code was sent, and clears the spent code", async () => {
      jest
        .spyOn(syncAccountRecoveryService, "changeSyncAccountPassword")
        .mockResolvedValue({ ok: false, errorCode: "totp_replayed" });
      const { result } = await renderSelfHosted(true);

      await act(() => {
        result.current.setChangeCode("123456");
      });
      await act(async () => {
        await result.current.handleChangePassword();
      });

      expect(result.current.changeErrorCode).toBe("totp_replayed");
      expect(result.current.changeCode).toBe("");
    });

    it.each(["network_failed", "generic"] as const)(
      "reports a self-hosted %s answer as a possibly applied change",
      async (errorCode) => {
        jest
          .spyOn(syncAccountRecoveryService, "changeSyncAccountPassword")
          .mockResolvedValue({ ok: false, errorCode });
        const { result } = await renderSelfHosted(false);

        await act(async () => {
          await result.current.handleChangePassword();
        });

        expect(result.current.changeErrorCode).toBe("change_password_response_lost");
      },
    );

    it("says so when a change that was called late finds the old password refused", async () => {
      const change = jest.spyOn(syncAccountRecoveryService, "changeSyncAccountPassword");
      const { result } = await renderSelfHosted(false);
      const errorCodes: unknown[] = [];
      for (const errorCode of [
        "invalid_current_password",
        "proof_expired",
        "invalid_current_password",
      ] as const) {
        change.mockResolvedValueOnce({ ok: false, errorCode });
        await act(async () => {
          await result.current.handleChangePassword();
        });
        errorCodes.push(result.current.changeErrorCode);
      }
      expect(errorCodes).toEqual([
        "invalid_current_password",
        "proof_expired",
        "change_password_response_lost",
      ]);
    });

    it.each(["network_failed", "generic"] as const)(
      "reports a Cloud %s answer as a possibly changed password",
      async (errorCode) => {
        jest
          .spyOn(syncAccountRecoveryService, "changeSyncAccountPassword")
          .mockResolvedValue({ ok: false, errorCode });
        jest
          .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
          .mockResolvedValue(null);
        const storage = createLocalAppStorageMock({
          readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
        });
        const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
        const { result } = await renderHook(() =>
          useSyncAccountSecurityController({ storage, syncSecretStore }),
        );
        await act(async () => {});

        await act(async () => {
          await result.current.handleChangePassword();
        });

        expect(result.current.changeErrorCode).toBe("managed_change_password_response_lost");
      },
    );
  });

  describe("handleRequestReset (success)", () => {
    it("stages the new-password stage and carries the returned token into handleSubmitResetPassword", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "requestSyncPasswordReset")
        .mockResolvedValue({
          ok: true,
          resetToken: "reset-tok-1",
          resetTokenExpiresAt: "2026-07-20T00:00:00.000Z",
        });
      const submitResetSpy = jest
        .spyOn(syncAccountRecoveryService, "resetSyncAccountPassword")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "newcode0000newcode0000newcode00",
          preferences: managedPreferences(),
          signedOut: false,
        });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(() => {
        result.current.setForgotLogin("owner@example.com");
        result.current.setForgotRecoveryCode("recoverycode0000000000000000000");
      });

      await act(async () => {
        await result.current.handleRequestReset();
      });

      expect(result.current.forgotStage).toBe("new_password");
      expect(result.current.forgotStatus).toBe("idle");
      expect(result.current.forgotResetTokenExpiresAt).toBe(
        "2026-07-20T00:00:00.000Z",
      );
      expect(result.current.forgotRecoveryCode).toBe("");
      expect(result.current.forgotErrorCode).toBeNull();

      // The raw reset token never leaves the hook's internal state (it is
      // not part of the returned API); prove it was still captured by
      // checking it reaches the subsequent submit call.
      await act(() => {
        result.current.setForgotNewPassword("brand-new-password-123");
      });
      await act(async () => {
        await result.current.handleSubmitResetPassword();
      });

      expect(submitResetSpy).toHaveBeenCalledWith(
        storage,
        syncSecretStore,
        managedPreferences(),
        {
          login: "owner@example.com",
          resetToken: "reset-tok-1",
          newPassword: "brand-new-password-123",
        },
        expect.any(Function),
        expect.any(Function),
      );
    });
  });

  describe("handleRegenerate", () => {
    it("reveals the new recovery code and clears the password on success", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "freshcode000freshcode000freshcod",
          preferences: managedPreferences(),
          signedOut: false,
        });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(() => {
        result.current.setRegeneratePassword("hunter2-hunter2");
      });

      await act(async () => {
        await result.current.handleRegenerate();
      });

      expect(result.current.revealedRecoveryCode).toBe(
        "freshcode000freshcode000freshcod",
      );
      expect(result.current.regenerateStatus).toBe("success");
      expect(result.current.regeneratePassword).toBe("");
      expect(result.current.regenerateErrorCode).toBeNull();
      expect(result.current.regenerateSignedOut).toBe(false);
    });

    it("drops a buffered invite when the revoked session's local clear failed", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "freshcode000freshcode000freshcod",
          preferences: managedPreferences(),
          signedOut: false,
          sessionRevoked: true,
        });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      stashManagedPartnerInviteToken("invite-1");
      await act(() => {
        result.current.setRegeneratePassword("hunter2-hunter2");
      });

      await act(async () => {
        await result.current.handleRegenerate();
      });

      expect(result.current.regenerateSignedOut).toBe(false);
      expect(readManagedPartnerInviteToken()).toBe("");
    });

    describe("on a self-hosted server", () => {
      const NEW_CODE = "freshcode000freshcode000freshcod";

      async function regenerateWith(
        endRevokedSession: () => Promise<{
          preferences: SyncPreferencesRecord;
          signedOut: boolean;
          sessionRevoked?: true;
        } | null>,
      ) {
        const preferences = { ...managedPreferences(), mode: "self_hosted" as const };
        const storage = createLocalAppStorageMock({
          readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
        });
        const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
        jest
          .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
          .mockResolvedValue(null);
        jest
          .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
          .mockResolvedValue({
            ok: true,
            recoveryCode: NEW_CODE,
            preferences,
            signedOut: false,
            endRevokedSession,
          });
        const { result } = await renderHook(() =>
          useSyncAccountSecurityController({ storage, syncSecretStore }),
        );
        await act(async () => {});
        stashManagedPartnerInviteToken("invite-1");
        await act(() => {
          result.current.setRegeneratePassword("hunter2-hunter2");
        });
        let done: Promise<void> = Promise.resolve();
        await act(async () => {
          done = result.current.handleRegenerate();
        });
        return { result, preferences, finish: () => act(() => done) };
      }

      it("shows the code while the server is still asked about the session", async () => {
        let answer: (ended: {
          preferences: SyncPreferencesRecord;
          signedOut: boolean;
        }) => void = () => {};
        const { result, preferences, finish } = await regenerateWith(
          () => new Promise((resolve) => { answer = resolve; }),
        );

        expect(result.current.revealedRecoveryCode).toBe(NEW_CODE);
        expect(result.current.regenerateStatus).toBe("success");
        expect(result.current.regenerateSignedOut).toBe(false);
        expect(result.current.preferences?.setupStatus).toBe("connected");

        answer({ preferences: { ...preferences, setupStatus: "local_ready" }, signedOut: true });
        await finish();

        expect(result.current.revealedRecoveryCode).toBe(NEW_CODE);
        expect(result.current.regenerateSignedOut).toBe(true);
        expect(result.current.preferences?.setupStatus).toBe("local_ready");
        expect(readManagedPartnerInviteToken()).toBe("");
      });

      it("says nothing of a sign-out when the session still holds", async () => {
        const { result, finish } = await regenerateWith(async () => null);
        await finish();

        expect(result.current.revealedRecoveryCode).toBe(NEW_CODE);
        expect(result.current.regenerateSignedOut).toBe(false);
        expect(result.current.preferences?.setupStatus).toBe("connected");
        expect(readManagedPartnerInviteToken()).toBe("invite-1");
      });

      it("drops a buffered invite when the revoked session could not be cleared", async () => {
        const { result, preferences, finish } = await regenerateWith(async () => ({
          preferences: { ...managedPreferences(), mode: "self_hosted" },
          signedOut: false,
          sessionRevoked: true,
        }));
        await finish();

        expect(preferences.mode).toBe("self_hosted");
        expect(result.current.regenerateSignedOut).toBe(false);
        expect(readManagedPartnerInviteToken()).toBe("");
      });

      it("keeps a buffered invite when a newer session was spared", async () => {
        const { result, finish } = await regenerateWith(async () => ({
          preferences: { ...managedPreferences(), mode: "self_hosted" },
          signedOut: false,
        }));
        await finish();

        expect(result.current.revealedRecoveryCode).toBe(NEW_CODE);
        expect(result.current.regenerateSignedOut).toBe(false);
        expect(readManagedPartnerInviteToken()).toBe("invite-1");
      });
    });

    it("reveals the code, then flags the managed sign-out and adopts the cleared preferences", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "signedoutcode00signedoutcode00sign",
          preferences: { ...managedPreferences(), setupStatus: "local_ready" },
          signedOut: true,
        });
      const consoleSpies = (
        ["log", "warn", "error", "info", "debug"] as const
      ).map((method) =>
        jest.spyOn(console, method).mockImplementation(() => {}),
      );

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(() => {
        result.current.setRegeneratePassword("hunter2-hunter2");
      });
      await act(async () => {
        await result.current.handleRegenerate();
      });

      expect(result.current.revealedRecoveryCode).toBe(
        "signedoutcode00signedoutcode00sign",
      );
      expect(result.current.regenerateSignedOut).toBe(true);
      expect(result.current.preferences?.setupStatus).toBe("local_ready");

      await act(() => {
        result.current.handleAcknowledgeRecoveryCode();
      });
      expect(result.current.revealedRecoveryCode).toBe("");
      expect(result.current.regenerateSignedOut).toBe(true);

      for (const spy of consoleSpies) {
        expect(spy).not.toHaveBeenCalled();
      }
      for (const fn of [
        ...Object.values(storage),
        ...Object.values(syncSecretStore),
      ]) {
        if (jest.isMockFunction(fn)) {
          expect(JSON.stringify(fn.mock.calls)).not.toContain(
            "signedoutcode00signedoutcode00sign",
          );
        }
      }
    });

    it("surfaces the error code and stays idle on failure", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({ ok: false, errorCode: "invalid_current_password" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(async () => {
        await result.current.handleRegenerate();
      });

      expect(result.current.regenerateErrorCode).toBe("invalid_current_password");
      expect(result.current.regenerateStatus).toBe("idle");
      expect(result.current.revealedRecoveryCode).toBe("");
    });

    async function renderRegenerate(
      preferences: SyncPreferencesRecord,
      twoFactorEnabled: boolean | null,
    ) {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(
          twoFactorEnabled === null ? null : { twoFactorEnabled, accountLogin: null },
        );
      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(() => {
        result.current.setRegeneratePassword("hunter2-hunter2");
        result.current.setRegenerateCode("123456");
      });
      return result;
    }

    it.each([
      ["community", selfHostedPreferences()],
      ["managed", managedPreferences()],
    ] as const)("sends the TOTP code and clears it on success when %s 2FA is on", async (_label, preferences) => {
      const regenerate = jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "freshcode000freshcode000freshcod",
          preferences: managedPreferences(),
          signedOut: false,
        });
      const result = await renderRegenerate(preferences, true);

      expect(result.current.regenerateCodeVisible).toBe(true);
      await act(async () => {
        await result.current.handleRegenerate();
      });

      expect(regenerate).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.anything(),
        { currentPassword: "hunter2-hunter2", code: "123456" },
        expect.any(Function),
        expect.any(Function),
      );
      expect(result.current.regenerateCode).toBe("");
    });

    it.each([
      ["community 2FA is off", selfHostedPreferences(), false],
      ["community 2FA status is unknown", selfHostedPreferences(), null],
      ["managed 2FA is off", managedPreferences(), false],
      ["managed 2FA status is unknown", managedPreferences(), null],
    ] as const)(
      "sends no TOTP code when %s",
      async (_label, preferences, twoFactorEnabled) => {
        const regenerate = jest
          .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
          .mockResolvedValue({ ok: false, errorCode: "network_failed" });
        const result = await renderRegenerate(preferences, twoFactorEnabled);

        expect(result.current.regenerateCodeVisible).toBe(false);
        await act(async () => {
          await result.current.handleRegenerate();
        });

        expect(regenerate).toHaveBeenCalledWith(
          expect.anything(),
          expect.anything(),
          expect.anything(),
          { currentPassword: "hunter2-hunter2" },
          expect.any(Function),
          expect.any(Function),
        );
        expect(result.current.regenerateCodeVisible).toBe(false);
      },
    );

    it.each([
      ["totp_invalid_code", "totp_code_required"],
      ["totp_replayed", "totp_replayed"],
    ] as const)(
      "reveals the code field after the server answers %s",
      async (errorCode, shownErrorCode) => {
        const regenerate = jest
          .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
          .mockResolvedValueOnce({ ok: false, errorCode })
          .mockResolvedValueOnce({ ok: false, errorCode: "network_failed" });
        const result = await renderRegenerate(selfHostedPreferences(), null);

        await act(async () => {
          await result.current.handleRegenerate();
        });
        expect(result.current.regenerateErrorCode).toBe(shownErrorCode);
        expect(result.current.regenerateCodeVisible).toBe(true);

        await act(async () => {
          await result.current.handleRegenerate();
        });
        expect(regenerate).toHaveBeenLastCalledWith(
          expect.anything(),
          expect.anything(),
          expect.anything(),
          { currentPassword: "hunter2-hunter2", code: "123456" },
          expect.any(Function),
          expect.any(Function),
        );
      },
    );

    it("keeps the server's verdict on a code that was actually sent", async () => {
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({ ok: false, errorCode: "totp_invalid_code" });
      const result = await renderRegenerate(selfHostedPreferences(), true);

      await act(async () => {
        await result.current.handleRegenerate();
      });
      expect(result.current.regenerateErrorCode).toBe("totp_invalid_code");
    });

    it("hides the demanded code field again once two-factor is disabled", async () => {
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({ ok: false, errorCode: "totp_invalid_code" });
      jest.spyOn(syncTOTPService, "disableTOTP").mockResolvedValue({ ok: true });
      const result = await renderRegenerate(selfHostedPreferences(), null);

      await act(async () => {
        await result.current.handleRegenerate();
      });
      expect(result.current.regenerateCodeVisible).toBe(true);

      await act(async () => {
        await result.current.handleDisableTOTP();
      });
      expect(result.current.regenerateCodeVisible).toBe(false);
    });

    it.each([
      ["community", selfHostedPreferences()],
      ["managed", managedPreferences()],
    ] as const)("never logs or persists the TOTP code sent with a %s regeneration", async (_label, preferences) => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({ ok: false, errorCode: "totp_replayed" });
      const consoleSpies = (
        ["log", "warn", "error", "info", "debug"] as const
      ).map((method) =>
        jest.spyOn(console, method).mockImplementation(() => {}),
      );

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(() => {
        result.current.setRegeneratePassword("hunter2-hunter2");
        result.current.setRegenerateCode("482913");
      });
      await act(async () => {
        await result.current.handleRegenerate();
      });

      const sinks = [
        ...consoleSpies,
        ...Object.values(storage).filter(jest.isMockFunction),
        ...Object.values(syncSecretStore).filter(jest.isMockFunction),
      ];
      for (const sink of sinks) {
        expect(JSON.stringify(sink.mock.calls)).not.toContain("482913");
      }
    });
  });

  describe("handleTOTPModeChange", () => {
    it("resets in-flight TOTP enrollment and disable-form state when switching modes", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest.spyOn(syncTOTPService, "startTOTPEnrollment").mockResolvedValue({
        ok: true,
        enrollment: {
          secretBase32: "JBSWY3DPEHPK3PXP",
          provisioningURI:
            "otpauth://totp/Ovumcy:owner@example.com?secret=JBSWY3DPEHPK3PXP",
        },
      });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(() => {
        result.current.setTotpEnrollPassword("hunter2-hunter2");
      });
      await act(async () => {
        await result.current.handleStartTOTPEnrollment();
      });
      expect(result.current.totpStage).toBe("enrolling");
      expect(result.current.totpEnrollment).not.toBeNull();

      await act(() => {
        result.current.setTotpVerifyCode("000000");
        result.current.setTotpDisablePassword("hunter2-hunter2");
        result.current.setTotpDisableCode("111111");
      });

      await act(() => {
        result.current.handleTOTPModeChange("disable");
      });

      expect(result.current.totpMode).toBe("disable");
      expect(result.current.totpStage).toBe("idle");
      expect(result.current.totpEnrollment).toBeNull();
      expect(result.current.totpEnrollPassword).toBe("");
      expect(result.current.totpVerifyCode).toBe("");
      expect(result.current.totpDisablePassword).toBe("");
      expect(result.current.totpDisableCode).toBe("");
      expect(result.current.totpErrorCode).toBeNull();
      expect(result.current.totpStatus).toBe("idle");
    });
  });

  describe("handleStartTOTPEnrollment", () => {
    it("stores the enrollment payload and moves to the enrolling stage on success", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest.spyOn(syncTOTPService, "startTOTPEnrollment").mockResolvedValue({
        ok: true,
        enrollment: {
          secretBase32: "JBSWY3DPEHPK3PXP",
          provisioningURI:
            "otpauth://totp/Ovumcy:owner@example.com?secret=JBSWY3DPEHPK3PXP",
        },
      });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(() => {
        result.current.setTotpEnrollPassword("hunter2-hunter2");
      });

      await act(async () => {
        await result.current.handleStartTOTPEnrollment();
      });

      expect(result.current.totpStage).toBe("enrolling");
      expect(result.current.totpEnrollment).toEqual({
        secretBase32: "JBSWY3DPEHPK3PXP",
        provisioningURI:
          "otpauth://totp/Ovumcy:owner@example.com?secret=JBSWY3DPEHPK3PXP",
      });
      expect(result.current.totpEnrollPassword).toBe("");
      expect(result.current.totpStatus).toBe("idle");
      expect(result.current.totpErrorCode).toBeNull();
    });

    it("surfaces the error and stays on the idle stage on failure", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncTOTPService, "startTOTPEnrollment")
        .mockResolvedValue({ ok: false, errorCode: "invalid_current_password" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(async () => {
        await result.current.handleStartTOTPEnrollment();
      });

      expect(result.current.totpErrorCode).toBe("invalid_current_password");
      expect(result.current.totpStatus).toBe("idle");
      expect(result.current.totpStage).toBe("idle");
      expect(result.current.totpEnrollment).toBeNull();
    });
  });

  describe("handleVerifyTOTPEnrollment (failure)", () => {
    it("surfaces the error code and leaves the live 2FA status untouched", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
      jest
        .spyOn(syncTOTPService, "verifyTOTPEnrollment")
        .mockResolvedValue({ ok: false, errorCode: "totp_invalid_code" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      expect(result.current.twoFactorEnabled).toBe(false);

      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(result.current.totpErrorCode).toBe("totp_invalid_code");
      expect(result.current.totpStatus).toBe("idle");
      expect(result.current.totpStage).not.toBe("completed");
      // A failed verify must not re-derive (or otherwise disturb) the live
      // 2FA status -- only the mount-time describe call should have fired.
      expect(
        syncAccountSessionService.describeSyncAccountTwoFactor,
      ).toHaveBeenCalledTimes(1);
      expect(result.current.twoFactorEnabled).toBe(false);
    });

    it("drops the pending enrollment and returns to the password step when a restart is required", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
      jest.spyOn(syncTOTPService, "startTOTPEnrollment").mockResolvedValue({
        ok: true,
        enrollment: {
          secretBase32: "JBSWY3DPEHPK3PXP",
          provisioningURI: "otpauth://totp/Ovumcy:owner?secret=JBSWY3DPEHPK3PXP",
        },
      });
      jest.spyOn(syncTOTPService, "verifyTOTPEnrollment").mockResolvedValue({
        ok: false,
        errorCode: "totp_enrollment_not_started",
      });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(() => {
        result.current.setTotpEnrollPassword("hunter2-hunter2");
      });
      await act(async () => {
        await result.current.handleStartTOTPEnrollment();
      });
      await act(() => {
        result.current.setTotpVerifyCode("123456");
      });
      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(result.current.totpErrorCode).toBe("totp_enrollment_not_started");
      expect(result.current.totpStage).toBe("idle");
      expect(result.current.totpEnrollment).toBeNull();
      expect(result.current.totpVerifyCode).toBe("");
      expect(result.current.totpStatus).toBe("idle");
    });

    it("keeps the pending enrollment on a rate-limited verify", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(selfHostedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
      jest.spyOn(syncTOTPService, "startTOTPEnrollment").mockResolvedValue({
        ok: true,
        enrollment: {
          secretBase32: "JBSWY3DPEHPK3PXP",
          provisioningURI: "otpauth://totp/Ovumcy:owner?secret=JBSWY3DPEHPK3PXP",
        },
      });
      jest.spyOn(syncTOTPService, "verifyTOTPEnrollment").mockResolvedValue({
        ok: false,
        errorCode: "rate_limited",
      });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(() => {
        result.current.setTotpEnrollPassword("hunter2-hunter2");
      });
      await act(async () => {
        await result.current.handleStartTOTPEnrollment();
      });
      const stageBeforeVerify = result.current.totpStage;
      await act(() => {
        result.current.setTotpVerifyCode("123456");
      });
      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(result.current.totpErrorCode).toBe("rate_limited");
      expect(result.current.totpStage).toBe(stageBeforeVerify);
      expect(result.current.totpStage).not.toBe("idle");
      expect(result.current.totpEnrollment).not.toBeNull();
    });
  });

  describe("handleVerifyTOTPEnrollment (recovery code rotation)", () => {
    it("reveals the rotated recovery code once and clears it on acknowledge", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
      jest.spyOn(syncTOTPService, "verifyTOTPEnrollment").mockResolvedValue({
        ok: true,
        recoveryCode: "3f9c2a7e1b6d48c0a5e9f3b27d1c6e84",
      });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      expect(result.current.revealedRecoveryCodeFromTOTP).toBe(false);

      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(result.current.totpStage).toBe("completed");
      expect(result.current.revealedRecoveryCode).toBe(
        "3f9c2a7e1b6d48c0a5e9f3b27d1c6e84",
      );
      expect(result.current.revealedRecoveryCodeFromTOTP).toBe(true);

      await act(() => {
        result.current.handleAcknowledgeRecoveryCode();
      });

      expect(result.current.revealedRecoveryCode).toBe("");
      expect(result.current.revealedRecoveryCodeFromTOTP).toBe(false);
    });

    it("opens no reveal when the backend issued no recovery code", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
      jest
        .spyOn(syncTOTPService, "verifyTOTPEnrollment")
        .mockResolvedValue({ ok: true, recoveryCode: null });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(result.current.totpStage).toBe("completed");
      expect(result.current.revealedRecoveryCode).toBe("");
      expect(result.current.revealedRecoveryCodeFromTOTP).toBe(false);
    });

    it("never logs or persists the recovery code issued by TOTP enrollment", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest
          .fn()
          .mockResolvedValue(selfHostedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
      jest.spyOn(syncTOTPService, "verifyTOTPEnrollment").mockResolvedValue({
        ok: true,
        recoveryCode: "supersecretrecoverycode111111111",
      });
      const consoleSpies = [
        jest.spyOn(console, "log").mockImplementation(() => {}),
        jest.spyOn(console, "warn").mockImplementation(() => {}),
        jest.spyOn(console, "error").mockImplementation(() => {}),
        jest.spyOn(console, "info").mockImplementation(() => {}),
        jest.spyOn(console, "debug").mockImplementation(() => {}),
      ];

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });
      expect(result.current.revealedRecoveryCode).toBe(
        "supersecretrecoverycode111111111",
      );
      await act(() => {
        result.current.handleAcknowledgeRecoveryCode();
      });

      for (const spy of consoleSpies) {
        expect(spy).not.toHaveBeenCalled();
      }
      for (const fn of [
        ...Object.values(storage),
        ...Object.values(syncSecretStore),
      ]) {
        if (jest.isMockFunction(fn)) {
          expect(JSON.stringify(fn.mock.calls)).not.toContain(
            "supersecretrecoverycode111111111",
          );
        }
      }
    });
  });

  describe("handleVerifyTOTPEnrollment (lost response)", () => {
    it("tells a community user the rotated code was lost when 2FA turned out to be on", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest
          .fn()
          .mockResolvedValue(selfHostedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValueOnce({ twoFactorEnabled: false, accountLogin: null })
        .mockResolvedValueOnce({ twoFactorEnabled: true, accountLogin: null });
      jest
        .spyOn(syncTOTPService, "verifyTOTPEnrollment")
        .mockResolvedValue({ ok: false, errorCode: "network_failed" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(result.current.totpErrorCode).toBe("totp_recovery_code_lost");
      expect(result.current.twoFactorEnabled).toBe(true);
      expect(result.current.totpStage).toBe("idle");
      expect(result.current.totpEnrollment).toBeNull();
      expect(result.current.revealedRecoveryCode).toBe("");
    });

    it("tells a managed user the rotated code was lost when 2FA turned out to be on", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValueOnce({ twoFactorEnabled: false, accountLogin: null })
        .mockResolvedValueOnce({ twoFactorEnabled: true, accountLogin: null });
      jest
        .spyOn(syncTOTPService, "verifyTOTPEnrollment")
        .mockResolvedValue({ ok: false, errorCode: "generic" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(result.current.totpErrorCode).toBe("totp_recovery_code_lost");
      expect(result.current.twoFactorEnabled).toBe(true);
      expect(result.current.totpStage).toBe("idle");
      expect(result.current.revealedRecoveryCode).toBe("");
    });

    it("keeps the original error when 2FA is still off after a lost response", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest
          .fn()
          .mockResolvedValue(selfHostedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
      jest
        .spyOn(syncTOTPService, "verifyTOTPEnrollment")
        .mockResolvedValue({ ok: false, errorCode: "totp_already_enabled" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(result.current.totpErrorCode).toBe("totp_already_enabled");
      expect(result.current.twoFactorEnabled).toBe(false);
      expect(
        syncAccountSessionService.describeSyncAccountTwoFactor,
      ).toHaveBeenCalledTimes(2);
    });

    it("does not re-check 2FA for a community code rejection", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest
          .fn()
          .mockResolvedValue(selfHostedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: false, accountLogin: null });
      jest
        .spyOn(syncTOTPService, "verifyTOTPEnrollment")
        .mockResolvedValue({ ok: false, errorCode: "totp_invalid_code" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleVerifyTOTPEnrollment();
      });

      expect(result.current.totpErrorCode).toBe("totp_invalid_code");
      expect(
        syncAccountSessionService.describeSyncAccountTwoFactor,
      ).toHaveBeenCalledTimes(1);
    });
  });

  describe("handleDisableTOTP (failure)", () => {
    it("surfaces the error code and leaves the live 2FA status untouched", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue({ twoFactorEnabled: true, accountLogin: null });
      jest
        .spyOn(syncTOTPService, "disableTOTP")
        .mockResolvedValue({ ok: false, errorCode: "totp_invalid_code" });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      expect(result.current.twoFactorEnabled).toBe(true);

      await act(async () => {
        await result.current.handleDisableTOTP();
      });

      expect(result.current.totpErrorCode).toBe("totp_invalid_code");
      expect(result.current.totpStatus).toBe("idle");
      expect(result.current.totpStage).not.toBe("completed");
      expect(
        syncAccountSessionService.describeSyncAccountTwoFactor,
      ).toHaveBeenCalledTimes(1);
      expect(result.current.twoFactorEnabled).toBe(true);
    });

    it.each([
      ["reads off", { twoFactorEnabled: false, accountLogin: null }],
      ["cannot be read", null],
    ] as const)(
      "shows 2FA off when the server says it is already off and the refreshed status %s",
      async (_label, refreshedStatus) => {
        const storage = createLocalAppStorageMock({
          readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
        });
        const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
        jest
          .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
          .mockResolvedValueOnce({ twoFactorEnabled: true, accountLogin: null })
          .mockResolvedValueOnce(refreshedStatus);
        jest
          .spyOn(syncTOTPService, "disableTOTP")
          .mockResolvedValue({ ok: false, errorCode: "totp_already_disabled" });

        const { result } = await renderHook(() =>
          useSyncAccountSecurityController({ storage, syncSecretStore }),
        );
        await act(async () => {});
        await act(() => {
          result.current.handleTOTPModeChange("disable");
          result.current.setTotpDisablePassword("hunter2-hunter2");
          result.current.setTotpDisableCode("123456");
        });

        await act(async () => {
          await result.current.handleDisableTOTP();
        });

        expect(result.current.totpErrorCode).toBe("totp_already_disabled");
        expect(result.current.twoFactorEnabled).toBe(false);
        expect(result.current.totpMode).toBe("enable");
        expect(result.current.totpDisablePassword).toBe("");
        expect(result.current.totpDisableCode).toBe("");
        expect(result.current.totpStatus).toBe("idle");
      },
    );
  });

  describe("handleCancelTOTPEnrollment", () => {
    it("clears the in-progress enrollment and returns to the idle stage", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest.spyOn(syncTOTPService, "startTOTPEnrollment").mockResolvedValue({
        ok: true,
        enrollment: {
          secretBase32: "JBSWY3DPEHPK3PXP",
          provisioningURI:
            "otpauth://totp/Ovumcy:owner@example.com?secret=JBSWY3DPEHPK3PXP",
        },
      });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(async () => {
        await result.current.handleStartTOTPEnrollment();
      });
      await act(() => {
        result.current.setTotpVerifyCode("123456");
      });
      expect(result.current.totpStage).toBe("enrolling");

      await act(() => {
        result.current.handleCancelTOTPEnrollment();
      });

      expect(result.current.totpStage).toBe("idle");
      expect(result.current.totpEnrollment).toBeNull();
      expect(result.current.totpVerifyCode).toBe("");
      expect(result.current.totpErrorCode).toBeNull();
      expect(result.current.totpStatus).toBe("idle");
    });
  });

  describe("handleAcknowledgeRecoveryCode", () => {
    it("clears the revealed code and resets a completed regenerate status back to idle", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "freshcode000freshcode000freshcod",
          preferences: managedPreferences(),
          signedOut: false,
        });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleRegenerate();
      });
      expect(result.current.revealedRecoveryCode).not.toBe("");
      expect(result.current.regenerateStatus).toBe("success");

      await act(() => {
        result.current.handleAcknowledgeRecoveryCode();
      });

      expect(result.current.revealedRecoveryCode).toBe("");
      expect(result.current.regenerateStatus).toBe("idle");
    });

    // The reveal modal is shared between the reset-password and regenerate
    // flows (see the doc comment above `revealedRecoveryCode`). Acknowledging
    // a reset-issued code must not reach into the unrelated regenerate
    // flow's status.
    it("clears the revealed code without touching an unrelated regenerate status", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest
        .spyOn(syncAccountRecoveryService, "resetSyncAccountPassword")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "resetcode000resetcode000resetcod",
          preferences: managedPreferences(),
          signedOut: false,
        });

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});
      await act(async () => {
        await result.current.handleSubmitResetPassword();
      });
      expect(result.current.revealedRecoveryCode).toBe(
        "resetcode000resetcode000resetcod",
      );
      expect(result.current.regenerateStatus).toBe("idle");

      await act(() => {
        result.current.handleAcknowledgeRecoveryCode();
      });

      expect(result.current.revealedRecoveryCode).toBe("");
      expect(result.current.regenerateStatus).toBe("idle");
    });
  });

  // Security constitution: TOTP secrets and recovery codes must never reach
  // a debug log, and must only ever be surfaced through the intended
  // one-time reveal (the hook's returned `totpEnrollment` /
  // `revealedRecoveryCode` state) -- never printed as a side effect.
  describe("sensitive-surface invariants", () => {
    it("never logs the TOTP secret or the recovery code while enrolling or regenerating", async () => {
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue(managedPreferences()),
      });
      const syncSecretStore = createSyncSecretStoreMock(connectedSecrets());
      jest
        .spyOn(syncAccountSessionService, "describeSyncAccountTwoFactor")
        .mockResolvedValue(null);
      jest.spyOn(syncTOTPService, "startTOTPEnrollment").mockResolvedValue({
        ok: true,
        enrollment: {
          secretBase32: "JBSWY3DPEHPK3PXP",
          provisioningURI:
            "otpauth://totp/Ovumcy:owner@example.com?secret=JBSWY3DPEHPK3PXP",
        },
      });
      jest
        .spyOn(syncAccountRecoveryService, "regenerateSyncAccountRecoveryCode")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "supersecretrecoverycode000000000",
          preferences: managedPreferences(),
          signedOut: false,
        });

      const consoleSpies = [
        jest.spyOn(console, "log").mockImplementation(() => {}),
        jest.spyOn(console, "warn").mockImplementation(() => {}),
        jest.spyOn(console, "error").mockImplementation(() => {}),
        jest.spyOn(console, "info").mockImplementation(() => {}),
        jest.spyOn(console, "debug").mockImplementation(() => {}),
      ];

      const { result } = await renderHook(() =>
        useSyncAccountSecurityController({ storage, syncSecretStore }),
      );
      await act(async () => {});

      await act(() => {
        result.current.setTotpEnrollPassword("hunter2-hunter2");
      });
      await act(async () => {
        await result.current.handleStartTOTPEnrollment();
      });
      expect(result.current.totpEnrollment?.secretBase32).toBe(
        "JBSWY3DPEHPK3PXP",
      );

      await act(() => {
        result.current.setRegeneratePassword("hunter2-hunter2");
      });
      await act(async () => {
        await result.current.handleRegenerate();
      });
      expect(result.current.revealedRecoveryCode).toBe(
        "supersecretrecoverycode000000000",
      );

      for (const spy of consoleSpies) {
        expect(spy).not.toHaveBeenCalled();
      }
    });
  });
});
