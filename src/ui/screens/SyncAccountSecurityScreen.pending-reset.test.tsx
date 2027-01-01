import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { selectAccountSecurityCopy } from "../../i18n/account-security-copy";
import {
  selectPendingResetCopy,
  withPendingResetTime,
} from "../../i18n/pending-reset-copy";
import { selectTOTPCopy } from "../../i18n/totp-copy";
import {
  readManagedPartnerInviteToken,
  stashManagedPartnerInviteToken,
} from "../../security/managed-partner-invite-token-buffer";
import * as recoveryService from "../../sync/sync-account-recovery-service";
import * as sessionService from "../../sync/sync-account-session-service";
import * as totpService from "../../sync/sync-totp-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "../../sync/sync-contract";
import { AppPreferencesTestProvider } from "../../test/AppPreferencesTestProvider";
import { createLocalAppStorageMock } from "../../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../../test/create-sync-secret-store-mock";
import { openConfirmation } from "../confirm/open-confirmation";
import { SyncAccountSecurityScreen } from "./SyncAccountSecurityScreen";

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react");
    useEffect(effect, [effect]);
  },
  useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn() }),
}));
jest.mock("../confirm/open-confirmation", () => ({
  openConfirmation: jest.fn(),
}));

const mockConfirm = jest.mocked(openConfirmation);
const copy = selectPendingResetCopy("en");
const securityCopy = selectAccountSecurityCopy("en");
const totpCopy = selectTOTPCopy("en");
const EFFECTIVE_AT = "2099-01-05T10:00:00Z";

function preferencesFor(
  mode: SyncPreferencesRecord["mode"],
): SyncPreferencesRecord {
  return {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: mode === "managed" ? "" : "192.168.1.20:8080",
    setupStatus: "connected",
  };
}

async function open(
  mode: SyncPreferencesRecord["mode"],
  waiting = true,
  effectiveAt: string | null = EFFECTIVE_AT,
) {
  jest.spyOn(sessionService, "describeSyncAccountTwoFactor").mockResolvedValue({
    twoFactorEnabled: true,
    accountLogin: null,
    ...(waiting ? { pendingPasswordReset: { effectiveAt } } : {}),
  });
  await render(
    <AppPreferencesTestProvider>
      <SyncAccountSecurityScreen
        storage={createLocalAppStorageMock({
          readSyncPreferencesRecord: jest
            .fn()
            .mockResolvedValue(preferencesFor(mode)),
        })}
        syncSecretStore={createSyncSecretStoreMock()}
      />
    </AppPreferencesTestProvider>,
  );
  await act(async () => {});
}

function cancelAnswers(
  answer: Awaited<ReturnType<typeof recoveryService.cancelPendingPasswordReset>>,
) {
  return jest
    .spyOn(recoveryService, "cancelPendingPasswordReset")
    .mockResolvedValue(answer);
}

const type = (testID: string, text: string) =>
  fireEvent.changeText(screen.getByTestId(testID), text);
const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await act(async () => {});
};

describe("SyncAccountSecurityScreen with a held password reset", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    mockConfirm.mockReset().mockResolvedValue(true);
  });

  it("says a reset whose time has passed can still be cancelled", async () => {
    const past = "2020-01-05T10:00:00Z";
    await open("self_hosted", true, past);
    expect(
      screen.getByText(
        withPendingResetTime(copy.overdueWarningMessage, copy, past, "en"),
      ),
    ).toBeTruthy();
    expect(screen.getByTestId("pending-reset-cancel")).toBeTruthy();
  });

  it("shows nothing when no reset waits", async () => {
    await open("managed", false);
    expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
    expect(screen.queryByTestId("pending-reset-cancel")).toBeNull();
  });

  it("warns with the time, confirms, cancels on the password alone and signs out (managed)", async () => {
    const cancel = cancelAnswers({
      ok: true,
      recoveryCode: null,
      preferences: preferencesFor("managed"),
      signedOut: true,
    });
    stashManagedPartnerInviteToken("invite-1");
    await open("managed");
    expect(
      screen.getByText(
        withPendingResetTime(copy.warningMessage, copy, EFFECTIVE_AT, "en"),
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId("pending-reset-code")).toBeNull();

    await type("pending-reset-password", "current password");
    await press("pending-reset-cancel");

    expect(mockConfirm).toHaveBeenCalledWith(
      copy.confirmMessage,
      copy.cancelLabel,
      copy.keepLabel,
    );
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(screen.getByText(copy.cancelledSignedOutMessage)).toBeTruthy();
    expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
    expect(readManagedPartnerInviteToken()).toBe("");
  });

  it.each([
    ["was replaced by a newer one", {}, copy.cancelledMessage],
    [
      "could not be cleared",
      { sessionRevoked: true as const },
      copy.cancelledSignedOutMessage,
    ],
  ])("reports the cancel when the local session %s", async (_case, session, message) => {
    cancelAnswers({
      ok: true,
      recoveryCode: null,
      preferences: preferencesFor("managed"),
      signedOut: false,
      ...session,
    });
    await open("managed");
    await type("pending-reset-password", "current password");
    await press("pending-reset-cancel");
    expect(screen.getByText(message)).toBeTruthy();
  });

  describe("when another change on the screen ends the reset", () => {
    const changePassword = async (recoveryCode: string | null) => {
      jest
        .spyOn(recoveryService, "changeSyncAccountPassword")
        .mockResolvedValue({ ok: true, recoveryCode });
      await press("account-security-change-submit");
    };

    it("says after a password change that the used recovery code still works", async () => {
      await open("managed");
      await type("pending-reset-password", "current password");
      await changePassword(null);
      expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
      expect(screen.getByText(copy.voidedOldCodeMessage)).toBeTruthy();
    });

    it("says it after two-factor is turned off", async () => {
      jest.spyOn(totpService, "disableTOTP").mockResolvedValue({ ok: true });
      await open("managed");
      await press("account-security-totp-tab-disable");
      await press("account-security-totp-disable-submit");
      expect(screen.getByText(copy.voidedOldCodeMessage)).toBeTruthy();
    });

    it("says nothing when the change replaced the recovery code", async () => {
      await open("self_hosted");
      await changePassword("ROTATED-CODE");
      expect(screen.getByText("ROTATED-CODE")).toBeTruthy();
      expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
      expect(screen.queryByTestId("pending-reset-outcome-banner")).toBeNull();
    });
  });

  it("sends nothing when the confirmation is dismissed", async () => {
    const cancel = jest.spyOn(recoveryService, "cancelPendingPasswordReset");
    mockConfirm.mockResolvedValue(false);
    await open("managed");
    await type("pending-reset-password", "current password");
    await press("pending-reset-cancel");
    expect(cancel).not.toHaveBeenCalled();
    expect(screen.getByTestId("pending-reset-warning-banner")).toBeTruthy();
  });

  it("asks a self-hosted account for the code and reveals the new recovery code", async () => {
    const cancel = cancelAnswers({
      ok: true,
      recoveryCode: "NEW-CODE-1",
      preferences: preferencesFor("self_hosted"),
      signedOut: true,
    });
    await open("self_hosted");
    await type("pending-reset-password", "current password");
    await type("pending-reset-code", "123456");
    await press("pending-reset-cancel");

    expect(mockConfirm).toHaveBeenCalledWith(
      copy.newCodeConfirmMessage,
      copy.cancelLabel,
      copy.keepLabel,
    );
    expect(cancel.mock.calls[0]?.[3]).toEqual({
      currentPassword: "current password",
      code: "123456",
    });
    expect(screen.getByText("NEW-CODE-1")).toBeTruthy();
    expect(screen.getByText(securityCopy.reveal.hint)).toBeTruthy();
    expect(screen.getByText(copy.newCodeCancelledMessage)).toBeTruthy();
  });

  it("skips the confirmation while the self-hosted form lacks its code", async () => {
    await open("self_hosted");
    await type("pending-reset-password", "current password");
    await press("pending-reset-cancel");
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(screen.getByText(securityCopy.errors.totpCodeRequired)).toBeTruthy();
  });

  it("drops the warning when the reset no longer waits", async () => {
    cancelAnswers({ ok: false, errorCode: "no_pending_password_reset" });
    await open("managed");
    await type("pending-reset-password", "current password");
    await press("pending-reset-cancel");
    expect(screen.getByText(copy.nothingPendingMessage)).toBeTruthy();
    expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
  });

  it.each([
    ["current_password_required", securityCopy.errors.currentPasswordRequired],
    ["invalid_current_password", securityCopy.errors.invalidCurrentPassword],
    ["unauthorized", securityCopy.errors.unauthorized],
    ["not_connected", securityCopy.errors.unauthorized],
    ["rate_limited", securityCopy.errors.rateLimitedRetry],
    ["totp_invalid_code", totpCopy.errors.totpInvalidCode],
    ["totp_replayed", totpCopy.errors.totpReplayed],
    ["totp_not_configured", totpCopy.errors.totpNotConfigured],
    ["generic", securityCopy.errors.generic],
    ["response_lost", copy.responseLostMessage],
  ] as const)("keeps the warning and explains %s", async (errorCode, message) => {
    cancelAnswers({ ok: false, errorCode });
    await open("self_hosted");
    await type("pending-reset-password", "current password");
    await type("pending-reset-code", "123456");
    await press("pending-reset-cancel");
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByTestId("pending-reset-warning-banner")).toBeTruthy();
    // A spent or wrong code is cleared; any other error keeps the form.
    expect(screen.getByTestId("pending-reset-code").props.value).toBe(
      errorCode === "totp_invalid_code" || errorCode === "totp_replayed"
        ? ""
        : "123456",
    );
  });

  describe("asking for the reset", () => {
    it("drops the warning once the reset applied and signed this device out", async () => {
      jest.spyOn(recoveryService, "resetSyncAccountPassword").mockResolvedValue({
        ok: true,
        recoveryCode: "NEW-CODE",
        preferences: preferencesFor("managed"),
        signedOut: true,
      });
      await submitReset("123456", true);
      expect(screen.queryByTestId("pending-reset-warning-banner")).toBeNull();
    });

    it("keeps a known warning when the session cannot be read after the request", async () => {
      jest
        .spyOn(recoveryService, "resetSyncAccountPassword")
        .mockImplementation(async () => {
          jest
            .spyOn(sessionService, "describeSyncAccountTwoFactor")
            .mockRejectedValue(new Error("offline"));
          return {
            ok: true,
            recoveryCode: "HELD-CODE",
            preferences: preferencesFor("managed"),
            signedOut: false,
            pending: { effectiveAt: EFFECTIVE_AT },
          };
        });
      await submitReset("", true);
      expect(screen.getByTestId("pending-reset-warning-banner")).toBeTruthy();
    });

    it.each([
      ["this account", EFFECTIVE_AT, "2099-01-05T10:00:00.000Z", false],
      ["this account", null, null, false],
      ["another account", EFFECTIVE_AT, "2099-01-06T08:00:00Z", true],
    ])("after a cancel, a held reset of %s (%s, %s) is still shown: %s", async (_whose, waitsUntil, heldUntil, staysShown) => {
      jest.spyOn(recoveryService, "resetSyncAccountPassword").mockResolvedValue({
        ok: true,
        recoveryCode: "HELD-CODE",
        preferences: preferencesFor("managed"),
        signedOut: false,
        pending: { effectiveAt: heldUntil },
      });
      cancelAnswers({
        ok: true,
        recoveryCode: null,
        preferences: preferencesFor("managed"),
        signedOut: true,
      });
      await submitReset("", true, waitsUntil);
      await press("account-security-recovery-code-confirm");
      await type("pending-reset-password", "current password");
      await press("pending-reset-cancel");
      expect(screen.getByText(copy.cancelledSignedOutMessage)).toBeTruthy();
      expect(
        screen.queryByTestId("account-security-forgot-held-banner") !== null,
      ).toBe(staysShown);
    });

    it("shows the warning for a reset the user just asked for", async () => {
      jest
        .spyOn(recoveryService, "resetSyncAccountPassword")
        .mockImplementation(async () => {
          jest
            .spyOn(sessionService, "describeSyncAccountTwoFactor")
            .mockResolvedValue({
              twoFactorEnabled: true,
              accountLogin: null,
              pendingPasswordReset: { effectiveAt: EFFECTIVE_AT },
            });
          return {
            ok: true,
            recoveryCode: "HELD-CODE",
            preferences: preferencesFor("managed"),
            signedOut: false,
            pending: { effectiveAt: EFFECTIVE_AT },
          };
        });
      await submitReset("");
      expect(screen.getByTestId("pending-reset-warning-banner")).toBeTruthy();
    });

    async function submitReset(
      code: string,
      waiting = false,
      waitsUntil: string | null = EFFECTIVE_AT,
    ) {
      jest.spyOn(recoveryService, "requestSyncPasswordReset").mockResolvedValue({
        ok: true,
        resetToken: "reset-token-1",
        resetTokenExpiresAt: "2026-12-22T10:15:00Z",
        totpRequiredForImmediateReset: true,
      });
      await open("managed", waiting, waitsUntil);
      await press("account-security-forgot-submit");
      await type("account-security-forgot-new-password", "new password 12345");
      if (code) {
        await type("account-security-forgot-code", code);
      }
      await press("account-security-forgot-reset-submit");
    }

    it("shows a held reset as waiting, with a code that is not valid yet", async () => {
      const reset = jest
        .spyOn(recoveryService, "resetSyncAccountPassword")
        .mockResolvedValue({
          ok: true,
          recoveryCode: "HELD-CODE",
          preferences: preferencesFor("managed"),
          signedOut: false,
          pending: { effectiveAt: EFFECTIVE_AT },
        });
      await submitReset("");
      expect(reset.mock.calls[0]?.[3]).toEqual({
        // This case asks for the reset with the login field left empty.
        login: "",
        resetToken: "reset-token-1",
        newPassword: "new password 12345",
      });
      expect(screen.getByText("HELD-CODE")).toBeTruthy();
      expect(screen.getByText(copy.revealHint)).toBeTruthy();
      expect(
        screen.getByTestId("account-security-forgot-held-banner"),
      ).toBeTruthy();
      expect(
        screen.queryByText(securityCopy.forgotPassword.completedMessage),
      ).toBeNull();
    });

    it("keeps the stage and names a wrong code", async () => {
      const reset = jest
        .spyOn(recoveryService, "resetSyncAccountPassword")
        .mockResolvedValue({ ok: false, errorCode: "totp_invalid_code" });
      await submitReset("123456");
      expect(reset.mock.calls[0]?.[3]).toMatchObject({ code: "123456" });
      expect(screen.getByText(totpCopy.errors.totpInvalidCode)).toBeTruthy();
      expect(screen.getByTestId("account-security-forgot-code")).toBeTruthy();
    });
  });
});
