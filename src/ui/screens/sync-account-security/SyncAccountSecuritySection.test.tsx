import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import { Platform } from "react-native";

import { selectAccountSecurityCopy } from "../../../i18n/account-security-copy";
import {
  selectPendingResetCopy,
  withPendingResetTime,
} from "../../../i18n/pending-reset-copy";
import { selectTOTPCopy } from "../../../i18n/totp-copy";
import { SYNC_PROOF_ERROR_CODES } from "../../../sync/sync-proof-error";
import { AppPreferencesTestProvider } from "../../../test/AppPreferencesTestProvider";
import { SyncAccountSecuritySection } from "./SyncAccountSecuritySection";

jest.mock("expo-linking", () => ({
  openURL: jest.fn(() => Promise.resolve(true)),
}));

const copy = selectAccountSecurityCopy("en");
const totpCopy = selectTOTPCopy("en");
const pendingResetCopy = selectPendingResetCopy("en");

function noop() {}

function baseProps() {
  return {
    copy,
    language: "en" as const,
    pendingResetCopy,
    accountLogin: null as string | null,
    isManaged: false,

    forgotCodeVisible: false,
    forgotCode: "",
    onForgotCodeChange: noop,
    forgotHeld: null,
    revealedRecoveryCodeHeld: false,

    changeCurrentPassword: "",
    onChangeCurrentPasswordChange: noop,
    changeNewPassword: "",
    onChangeNewPasswordChange: noop,
    changeCode: "",
    onChangeCodeChange: noop,
    changeCodeVisible: false,
    changeStatus: "idle" as const,
    changeErrorCode: null,
    onChangePassword: noop,

    forgotLogin: "",
    onForgotLoginChange: noop,
    forgotRecoveryCode: "",
    onForgotRecoveryCodeChange: noop,
    forgotNewPassword: "",
    onForgotNewPasswordChange: noop,
    forgotStage: "credentials" as const,
    forgotStatus: "idle" as const,
    forgotErrorCode: null,
    forgotSignedOut: false,
    forgotResetTokenExpiresAt: "",
    onRequestReset: noop,
    onSubmitResetPassword: noop,
    onCancelForgot: noop,

    regenerateSignedOut: false,
    regeneratePassword: "",
    onRegeneratePasswordChange: noop,
    regenerateCode: "",
    onRegenerateCodeChange: noop,
    regenerateCodeVisible: false,
    regenerateStatus: "idle" as const,
    regenerateErrorCode: null,
    onRegenerate: noop,

    revealedRecoveryCode: "",
    revealedRecoveryCodeFromTOTP: false,
    revealedRecoveryCodeFromPasswordChange: false,
    onAcknowledgeRecoveryCode: noop,

    totpCopy,
    twoFactorEnabled: null,
    totpMode: "enable" as const,
    onTOTPModeChange: noop,
    totpStage: "idle" as const,
    totpEnrollPassword: "",
    onTOTPEnrollPasswordChange: noop,
    totpEnrollment: null,
    totpVerifyCode: "",
    onTOTPVerifyCodeChange: noop,
    totpDisablePassword: "",
    onTOTPDisablePasswordChange: noop,
    totpDisableCode: "",
    onTOTPDisableCodeChange: noop,
    totpStatus: "idle" as const,
    totpErrorCode: null,
    onStartTOTPEnrollment: noop,
    onVerifyTOTPEnrollment: noop,
    onDisableTOTP: noop,
    onCancelTOTPEnrollment: noop,
  };
}

describe("SyncAccountSecuritySection", () => {
  it("renders all three sections in their default state", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection {...baseProps()} />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("account-security-change-submit")).toBeTruthy();
    expect(screen.getByTestId("account-security-forgot-submit")).toBeTruthy();
    expect(screen.getByTestId("account-security-regenerate-submit")).toBeTruthy();
    expect(
      screen.getByTestId("account-security-change-current-password").props
        .accessibilityLabel,
    ).toBe(copy.changePassword.currentPasswordLabel);
    expect(
      screen.getByTestId("account-security-change-new-password").props
        .accessibilityLabel,
    ).toBe(copy.changePassword.newPasswordLabel);
    expect(screen.queryByTestId("account-security-recovery-code-modal")).toBeNull();
    expect(screen.queryByTestId("account-security-forgot-cancel")).toBeNull();
    expect(screen.queryByTestId("account-security-change-code")).toBeNull();
  });

  it("shows the change-password code field when asked and forwards its edits", async () => {
    const onChangeCodeChange = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          changeCodeVisible
          onChangeCodeChange={onChangeCodeChange}
        />
      </AppPreferencesTestProvider>,
    );

    const field = screen.getByTestId("account-security-change-code");
    expect(field.props.accessibilityLabel).toBe(copy.regenerate.codeLabel);
    await act(async () => {
      await fireEvent.changeText(field, "123456");
    });
    expect(onChangeCodeChange).toHaveBeenCalledWith("123456");
  });

  it.each([
    ["change_password_response_lost", copy.errors.changePasswordResponseLost],
    ["managed_change_password_response_lost", copy.errors.managedChangePasswordResponseLost],
    ["totp_replayed", totpCopy.errors.totpReplayed],
    ["totp_invalid_code", totpCopy.errors.totpInvalidCode],
    ["totp_not_configured", totpCopy.errors.totpNotConfigured],
    ["totp_code_required", copy.errors.totpCodeRequired],
  ] as const)("renders the %s change-password error", async (code, message) => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection {...baseProps()} changeErrorCode={code} />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(message)).toBeTruthy();
  });

  it("explains that a password change replaced the revealed recovery code", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          revealedRecoveryCode="NEW-CODE-1"
          revealedRecoveryCodeFromPasswordChange
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-recovery-code-hint").props.children,
    ).toBe(copy.reveal.passwordChangedHint);
  });

  it("submits the change-password form via the press handler", async () => {
    const onChangePassword = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          onChangePassword={onChangePassword}
        />
      </AppPreferencesTestProvider>,
    );

    await fireEvent.press(screen.getByTestId("account-security-change-submit"));
    expect(onChangePassword).toHaveBeenCalledTimes(1);
  });

  it("maps change-password error codes to localized strings", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          changeErrorCode="invalid_current_password"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByText(copy.errors.invalidCurrentPassword),
    ).toBeTruthy();
  });

  it.each([
    [
      "password_too_short",
      "Password must be at least 12 characters, not counting spaces at the start or end.",
    ],
    ["password_too_long", "This password is too long. Use a shorter one."],
    [
      "password_unreadable_text",
      "This password contains a character that cannot be stored. Type it again.",
    ],
    [
      "password_too_common",
      "This password is too common and easy to guess. Choose another.",
    ],
    [
      "password_has_product_name",
      "The password must not contain the name Ovumcy. Choose another.",
    ],
    [
      "password_has_sign_in_name",
      "The password must not contain your login or Account ID. Choose another.",
    ],
    ["new_password_must_differ", "New password must be different from the current one."],
  ] as const)("says why a new password was refused: %s", async (code, sentence) => {
    await render(<SyncAccountSecuritySection {...baseProps()} changeErrorCode={code} />);

    expect(screen.getByText(sentence)).toBeTruthy();
  });

  it.each(SYNC_PROOF_ERROR_CODES)("says why the password was not proven: %s", async (code) => {
    const view = await render(
      <SyncAccountSecuritySection {...baseProps()} changeErrorCode={code} />,
    );
    expect(screen.getByText(copy.errors.proof[code])).toBeTruthy();

    await view.rerender(<SyncAccountSecuritySection {...baseProps()} totpErrorCode={code} />);
    expect(screen.getByText(copy.errors.proof[code])).toBeTruthy();
  });

  it("maps the client-side password_too_long code on the change flow", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection {...baseProps()} changeErrorCode="password_too_long" />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(copy.errors.newPassword.password_too_long)).toBeTruthy();
  });

  it("maps the client-side password_too_short code on change and reset flows", async () => {
    const { rerender } = await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          changeErrorCode="password_too_short"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-change-error-banner"),
    ).toBeTruthy();
    expect(screen.getByText(copy.errors.newPassword.password_too_short)).toBeTruthy();

    await rerender(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          forgotStage="new_password"
          forgotErrorCode="password_too_short"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-forgot-error-banner"),
    ).toBeTruthy();
    expect(screen.getByText(copy.errors.newPassword.password_too_short)).toBeTruthy();
  });

  it("shows the success banner once change-password completes", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          changeStatus="success"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByText(copy.changePassword.successMessage),
    ).toBeTruthy();
  });

  it("shows the success banner once TOTP enrollment completes", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpMode="enable"
          totpStage="completed"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-totp-success-banner"),
    ).toBeTruthy();
    expect(screen.getByText(totpCopy.enroll.successMessage)).toBeTruthy();
  });

  it("shows the success banner once TOTP is disabled", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpMode="disable"
          totpStage="completed"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-totp-success-banner"),
    ).toBeTruthy();
    expect(screen.getByText(totpCopy.disable.successMessage)).toBeTruthy();
  });

  it("transitions the forgot-password section to the new-password stage", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          forgotStage="new_password"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(copy.forgotPassword.stageTwoTitle)).toBeTruthy();
    expect(
      screen.getByTestId("account-security-forgot-reset-submit"),
    ).toBeTruthy();
    expect(screen.getByTestId("account-security-forgot-cancel")).toBeTruthy();
    expect(screen.queryByTestId("account-security-forgot-submit")).toBeNull();
  });

  it("shows the reset-token expiry hint on the new-password stage when provided", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          forgotStage="new_password"
          forgotResetTokenExpiresAt="Expires in 15 minutes"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText("Expires in 15 minutes")).toBeTruthy();
  });

  it("shows the completed banner when the reset flow finishes", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          forgotStage="completed"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByText(copy.forgotPassword.completedMessage),
    ).toBeTruthy();
  });

  it("offers the authenticator code only when the server says the reset would wait", async () => {
    const onForgotCodeChange = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          forgotStage="new_password"
          forgotCodeVisible
          onForgotCodeChange={onForgotCodeChange}
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(pendingResetCopy.codeChoiceHint)).toBeTruthy();
    await fireEvent.changeText(
      screen.getByTestId("account-security-forgot-code"),
      "123456",
    );
    expect(onForgotCodeChange).toHaveBeenCalledWith("123456");
  });

  it.each([
    ["a known time", "2027-01-05T10:00:00.000Z"],
    ["an unknown time", null],
  ])("says a held reset with %s has not changed the password, and never shows it as completed", async (_case, effectiveAt) => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          forgotStage="held"
          forgotHeld={{ effectiveAt }}
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByText(
        withPendingResetTime(
          pendingResetCopy.heldMessage,
          pendingResetCopy,
          effectiveAt,
          "en",
        ),
      ),
    ).toBeTruthy();
    expect(screen.queryByText(copy.forgotPassword.completedMessage)).toBeNull();
    expect(
      screen.queryByTestId("account-security-forgot-signed-out-banner"),
    ).toBeNull();
  });

  it("says the code of a held reset does not work yet", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          revealedRecoveryCode="HELD-CODE"
          revealedRecoveryCodeHeld
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(pendingResetCopy.revealHint)).toBeTruthy();
    expect(screen.queryByText(copy.reveal.hint)).toBeNull();
  });

  // FIX 7.1
  it("surfaces the signed-out notice after a reset when forgotSignedOut is set", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          forgotStage="completed"
          forgotSignedOut={true}
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-forgot-signed-out-banner"),
    ).toBeTruthy();
    expect(
      screen.getByText(copy.forgotPassword.signedOutMessage),
    ).toBeTruthy();
  });

  it("hides the signed-out notice when forgotSignedOut is false", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          forgotStage="completed"
          forgotSignedOut={false}
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.queryByTestId("account-security-forgot-signed-out-banner"),
    ).toBeNull();
  });

  it.each([
    ["Ovumcy Cloud", true],
    ["an own server", false],
  ])(
    "says before the button that a new recovery code signs out every device of %s",
    async (_label, isManaged) => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection {...baseProps()} isManaged={isManaged} />
        </AppPreferencesTestProvider>,
      );

      expect(
        screen.getByText(/signs you out on all devices, this one too/),
      ).toBeTruthy();
    },
  );

  it("shows the regenerate sign-out notice only once the code is acknowledged", async () => {
    const view = await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          regenerateSignedOut={true}
          revealedRecoveryCode="freshcode000freshcode000freshcod"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-recovery-code-value"),
    ).toBeTruthy();
    expect(
      screen.queryByTestId("account-security-regenerate-signed-out-banner"),
    ).toBeNull();

    await view.rerender(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          regenerateSignedOut={true}
          revealedRecoveryCode=""
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-regenerate-signed-out-banner"),
    ).toBeTruthy();
    expect(screen.getByText(copy.regenerate.signedOutMessage)).toBeTruthy();
  });

  it("hides the regenerate sign-out notice when regenerateSignedOut is false", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection {...baseProps()} regenerateSignedOut={false} />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.queryByTestId("account-security-regenerate-signed-out-banner"),
    ).toBeNull();
  });

  // FIX 7.2
  it("shows the distinct rate-limited message and disables submit when a flow is rate-limited", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          changeErrorCode="rate_limited"
        />
      </AppPreferencesTestProvider>,
    );

    // Distinct wait copy, not the terse rateLimited string.
    expect(screen.getByText(copy.errors.rateLimitedRetry)).toBeTruthy();
    // Submit affordance is transiently disabled.
    expect(
      screen.getByTestId("account-security-change-submit").props
        .accessibilityState?.disabled,
    ).toBe(true);
  });

  it("maps invalid_recovery_credentials to the generic localized error", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          forgotErrorCode="invalid_recovery_credentials"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByText(copy.errors.invalidRecoveryCredentials),
    ).toBeTruthy();
  });

  it("opens the reveal modal when a recovery code arrives and acknowledges it", async () => {
    const onAcknowledgeRecoveryCode = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          revealedRecoveryCode="abcd1234abcd1234abcd1234abcd1234"
          onAcknowledgeRecoveryCode={onAcknowledgeRecoveryCode}
        />
      </AppPreferencesTestProvider>,
    );

    const valueNode = screen.getByTestId("account-security-recovery-code-value");
    expect(valueNode.props.children).toBe(
      "abcd1234abcd1234abcd1234abcd1234",
    );
    expect(valueNode.props.selectable).toBe(false);

    await fireEvent.press(
      screen.getByTestId("account-security-recovery-code-confirm"),
    );
    expect(onAcknowledgeRecoveryCode).toHaveBeenCalledTimes(1);
  });

  it("maps regenerate invalid_current_password to the localized error", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          regenerateErrorCode="invalid_current_password"
        />
      </AppPreferencesTestProvider>,
    );

    // Both change-password and regenerate carry the same code; we expect at
    // least one rendered banner with this copy.
    expect(
      screen.getAllByText(copy.errors.invalidCurrentPassword).length,
    ).toBeGreaterThan(0);
  });

  it("renders the TOTP enable form by default and dispatches start enrollment", async () => {
    const onStartTOTPEnrollment = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          onStartTOTPEnrollment={onStartTOTPEnrollment}
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByTestId("account-security-totp-tab-enable")).toBeTruthy();
    expect(screen.getByTestId("account-security-totp-enroll-password")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("account-security-totp-enroll-submit"));
    expect(onStartTOTPEnrollment).toHaveBeenCalledTimes(1);
  });

  it("surfaces the freshly generated TOTP secret in the enrolling stage", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpStage="enrolling"
          totpEnrollment={{
            secretBase32: "JBSWY3DPEHPK3PXP",
            provisioningURI:
              "otpauth://totp/Ovumcy:owner@example.com?secret=JBSWY3DPEHPK3PXP",
          }}
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-totp-secret-value").props.children,
    ).toBe("JBSWY3DPEHPK3PXP");
    expect(
      screen.getByTestId("account-security-totp-provisioning-uri").props
        .children,
    ).toBe("otpauth://totp/Ovumcy:owner@example.com?secret=JBSWY3DPEHPK3PXP");
    expect(
      screen.getByTestId("account-security-totp-secret-value").props.selectable,
    ).toBe(false);
    expect(
      screen.getByTestId("account-security-totp-provisioning-uri").props
        .selectable,
    ).toBe(false);
    expect(screen.getByTestId("account-security-totp-verify-submit")).toBeTruthy();
  });

  it("hands an app-built setup link to the authenticator app only on an explicit tap, never the server's URI", async () => {
    const openURL = jest.mocked(Linking.openURL);
    openURL.mockClear();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpStage="enrolling"
          totpEnrollment={{
            secretBase32: "JBSWY3DPEHPK3PXP",
            provisioningURI:
              "otpauth://totp/Google:victim@example.com?%73ecret=AAAAAAAAAAAAAAAA&secret=JBSWY3DPEHPK3PXP&issuer=Google",
          }}
        />
      </AppPreferencesTestProvider>,
    );

    expect(openURL).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("account-security-totp-open-authenticator"));
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(
      "otpauth://totp/Ovumcy?secret=JBSWY3DPEHPK3PXP&issuer=Ovumcy&algorithm=SHA1&digits=6&period=30",
    );
    expect(screen.queryByTestId("account-security-totp-open-authenticator-failed")).toBeNull();
  });

  it("tells the user to type the code when no authenticator app opens the link", async () => {
    const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      jest.spyOn(console, level).mockImplementation(() => {}),
    );
    jest
      .mocked(Linking.openURL)
      .mockRejectedValueOnce(
        new Error("Could not open URL 'otpauth://totp/Ovumcy?secret=JBSWY3DPEHPK3PXP'"),
      );
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpStage="enrolling"
          totpEnrollment={{
            secretBase32: "JBSWY3DPEHPK3PXP",
            provisioningURI: "otpauth://totp/Ovumcy:o?secret=JBSWY3DPEHPK3PXP",
          }}
        />
      </AppPreferencesTestProvider>,
    );

    await fireEvent.press(screen.getByTestId("account-security-totp-open-authenticator"));
    expect(await screen.findByText(totpCopy.enroll.openAuthenticatorFailed)).toBeTruthy();
    expect(screen.queryByText(/Could not open URL/)).toBeNull();
    for (const spy of consoleSpies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });

  it("offers no authenticator handoff when the enrollment secret is not base32", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpStage="enrolling"
          totpEnrollment={{
            secretBase32: "JBSWY3DP&issuer=Google",
            provisioningURI: "otpauth://totp/Ovumcy:o?secret=JBSWY3DP",
          }}
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.queryByTestId("account-security-totp-open-authenticator")).toBeNull();
  });

  it("offers no authenticator handoff on web", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "web");
    try {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection
            {...baseProps()}
            totpStage="enrolling"
            totpEnrollment={{
              secretBase32: "JBSWY3DPEHPK3PXP",
              provisioningURI: "otpauth://totp/Ovumcy:o?secret=JBSWY3DPEHPK3PXP",
            }}
          />
        </AppPreferencesTestProvider>,
      );

      expect(screen.queryByTestId("account-security-totp-open-authenticator")).toBeNull();
    } finally {
      restore.restore();
    }
  });

  it("renders the disable form when the disable tab is active", async () => {
    const onDisableTOTP = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpMode="disable"
          onDisableTOTP={onDisableTOTP}
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-totp-disable-password"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("account-security-totp-disable-code"),
    ).toBeTruthy();
    await fireEvent.press(
      screen.getByTestId("account-security-totp-disable-submit"),
    );
    expect(onDisableTOTP).toHaveBeenCalledTimes(1);
  });

  it("maps an enrollment totp_invalid_code to copy that covers a setup replaced from another device", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpStage="enrolling"
          totpEnrollment={{
            secretBase32: "JBSWY3DPEHPK3PXP",
            provisioningURI: "otpauth://totp/Ovumcy:o@e.com?secret=JBSWY3DPEHPK3PXP",
          }}
          totpErrorCode="totp_invalid_code"
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByText(totpCopy.errors.totpEnrollInvalidCode),
    ).toBeTruthy();
  });

  it("maps other enrollment verify errors through the shared resolver", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpStage="enrolling"
          totpEnrollment={{
            secretBase32: "JBSWY3DPEHPK3PXP",
            provisioningURI: "otpauth://totp/Ovumcy:o@e.com?secret=JBSWY3DPEHPK3PXP",
          }}
          totpErrorCode="totp_replayed"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(totpCopy.errors.totpReplayed)).toBeTruthy();
  });

  it("keeps the plain invalid-code copy on the disable form", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpMode="disable"
          totpErrorCode="totp_invalid_code"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(totpCopy.errors.totpInvalidCode)).toBeTruthy();
  });

  it("explains a spent enrollment and leaves the start-setup button enabled", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpErrorCode="totp_enrollment_not_started"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(totpCopy.errors.totpEnrollmentNotStarted)).toBeTruthy();
    expect(
      screen.getByTestId("account-security-totp-enroll-submit").props
        .accessibilityState?.disabled,
    ).toBeFalsy();
  });

  it("tells the user a lost rotated recovery code must be regenerated", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          totpErrorCode="totp_recovery_code_lost"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(totpCopy.errors.totpRecoveryCodeLost)).toBeTruthy();
  });

  it("does not acknowledge the one-time recovery code on a system back/dismiss", async () => {
    const onAcknowledgeRecoveryCode = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          revealedRecoveryCode="3f9c2a7e1b6d48c0a5e9f3b27d1c6e84"
          onAcknowledgeRecoveryCode={onAcknowledgeRecoveryCode}
        />
      </AppPreferencesTestProvider>,
    );

    const modal = screen.container
      .queryAll((node) => node.type === "Modal")
      .find((node) => node.props.visible);
    await act(() => {
      modal?.props.onRequestClose();
    });

    expect(modal).toBeDefined();
    expect(onAcknowledgeRecoveryCode).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("account-security-recovery-code-value"),
    ).toBeTruthy();
  });

  it("tells the user the previous recovery code was replaced when the code comes from TOTP enrollment", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          revealedRecoveryCode="3f9c2a7e1b6d48c0a5e9f3b27d1c6e84"
          revealedRecoveryCodeFromTOTP
        />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-recovery-code-hint").props.children,
    ).toBe(totpCopy.enroll.recoveryCodeReplacedHint);
    expect(
      screen.getByTestId("account-security-recovery-code-value").props.children,
    ).toBe("3f9c2a7e1b6d48c0a5e9f3b27d1c6e84");
  });

  it("shows the enabled 2FA status banner", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection {...baseProps()} twoFactorEnabled={true} />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.getByTestId("account-security-totp-current-status"),
    ).toBeTruthy();
    expect(screen.getByText(totpCopy.section.statusEnabled)).toBeTruthy();
  });

  it("shows the disabled 2FA status banner", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection {...baseProps()} twoFactorEnabled={false} />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(totpCopy.section.statusDisabled)).toBeTruthy();
  });

  it("hides the 2FA status banner when the state is unknown", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection {...baseProps()} twoFactorEnabled={null} />
      </AppPreferencesTestProvider>,
    );

    expect(
      screen.queryByTestId("account-security-totp-current-status"),
    ).toBeNull();
  });

  it("dispatches onTOTPModeChange when pressing the enable/disable tabs", async () => {
    const onTOTPModeChange = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          onTOTPModeChange={onTOTPModeChange}
        />
      </AppPreferencesTestProvider>,
    );

    await fireEvent.press(screen.getByTestId("account-security-totp-tab-disable"));
    expect(onTOTPModeChange).toHaveBeenNthCalledWith(1, "disable");

    await fireEvent.press(screen.getByTestId("account-security-totp-tab-enable"));
    expect(onTOTPModeChange).toHaveBeenNthCalledWith(2, "enable");
  });

  // resolveErrorMessage (change-password surface): the remaining
  // ChangeSyncPasswordErrorCode branches not already covered above.
  describe("remaining change-password error mappings", () => {
    it.each([
      ["current_password_required", () => copy.errors.currentPasswordRequired],
      ["new_password_required", () => copy.errors.newPasswordRequired],
      ["new_password_must_differ", () => copy.errors.newPassword.new_password_must_differ],
      ["unauthorized", () => copy.errors.unauthorized],
    ] as const)("maps %s to its localized copy", async (errorCode, expected) => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection {...baseProps()} changeErrorCode={errorCode} />
        </AppPreferencesTestProvider>,
      );

      expect(screen.getByText(expected())).toBeTruthy();
    });

    it("falls back to the generic message for an endpoint-policy error code", async () => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection
            {...baseProps()}
            changeErrorCode="endpoint_required"
          />
        </AppPreferencesTestProvider>,
      );

      expect(screen.getByText(copy.errors.generic)).toBeTruthy();
    });
  });

  // resolveErrorMessage (forgot-password credentials stage): the remaining
  // RequestSyncPasswordResetErrorCode branches.
  describe("remaining forgot-password credentials-stage error mappings", () => {
    it.each([
      ["login_required", () => copy.errors.loginRequired],
      ["account_id_invalid", () => copy.errors.accountIdInvalid],
      ["recovery_code_required", () => copy.errors.recoveryCodeRequired],
      ["network_failed", () => copy.errors.networkFailed],
    ] as const)("maps %s to its localized copy", async (errorCode, expected) => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection {...baseProps()} forgotErrorCode={errorCode} />
        </AppPreferencesTestProvider>,
      );

      expect(screen.getByText(expected())).toBeTruthy();
    });
  });

  describe("Account ID card and forgot-password login wording", () => {
    it("shows the Account ID card with the signed-in Account ID when it is known", async () => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection
            {...baseProps()}
            accountLogin="a3f9-0c12-77be-4d01"
          />
        </AppPreferencesTestProvider>,
      );

      expect(screen.getByText(copy.accountId.title)).toBeTruthy();
      expect(screen.getByText(copy.accountId.hint)).toBeTruthy();
      expect(screen.getByTestId("account-security-account-id").props.children).toBe(
        "a3f9-0c12-77be-4d01",
      );
      expect(screen.getByTestId("account-security-account-id").props.selectable).toBe(
        false,
      );
    });

    it("hides the Account ID card when the Account ID is unknown", async () => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection {...baseProps()} accountLogin={null} />
        </AppPreferencesTestProvider>,
      );

      expect(screen.queryByTestId("account-security-account-id")).toBeNull();
      expect(screen.queryByText(copy.accountId.title)).toBeNull();
    });

    it("labels the forgot-password login as the Account ID for a managed account", async () => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection {...baseProps()} isManaged />
        </AppPreferencesTestProvider>,
      );

      const input = screen.getByTestId("account-security-forgot-login");
      expect(input.props.accessibilityLabel).toBe(copy.forgotPassword.managedLoginLabel);
      expect(input.props.keyboardType).toBe("default");
      expect(screen.getByText(copy.forgotPassword.managedLoginLabel)).toBeTruthy();
    });

    it("keeps the free-form login label and email keyboard for a self-hosted account", async () => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection {...baseProps()} isManaged={false} />
        </AppPreferencesTestProvider>,
      );

      const input = screen.getByTestId("account-security-forgot-login");
      expect(input.props.accessibilityLabel).toBe(copy.forgotPassword.loginLabel);
      expect(input.props.keyboardType).toBe("email-address");
    });
  });

  // resolveErrorMessage (forgot-password new-password stage): the remaining
  // ResetSyncPasswordErrorCode branches.
  describe("remaining forgot-password reset-stage error mappings", () => {
    it.each([
      ["reset_token_required", () => copy.errors.resetTokenRequired],
      ["invalid_reset_token", () => copy.errors.invalidResetToken],
      ["weak_new_password", () => copy.errors.weakNewPassword],
      ["reset_password_response_lost", () => copy.errors.resetPasswordResponseLost],
    ] as const)("maps %s to its localized copy", async (errorCode, expected) => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection
            {...baseProps()}
            forgotStage="new_password"
            forgotErrorCode={errorCode}
          />
        </AppPreferencesTestProvider>,
      );

      expect(screen.getByText(expected())).toBeTruthy();
    });
  });

  it("maps regenerate not_connected to its localized copy", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          regenerateErrorCode="not_connected"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(copy.errors.notConnected)).toBeTruthy();
  });

  it("hides the regenerate code field unless a code is required", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection {...baseProps()} />
      </AppPreferencesTestProvider>,
    );

    expect(screen.queryByTestId("account-security-regenerate-code")).toBeNull();
  });

  it("shows the regenerate code field and forwards edits when required", async () => {
    const onRegenerateCodeChange = jest.fn();
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          regenerateCode="12"
          onRegenerateCodeChange={onRegenerateCodeChange}
          regenerateCodeVisible
        />
      </AppPreferencesTestProvider>,
    );

    const field = screen.getByTestId("account-security-regenerate-code");
    expect(field.props.value).toBe("12");
    expect(field.props.keyboardType).toBe("number-pad");
    expect(field.props.accessibilityLabel).toBe(copy.regenerate.codeLabel);
    await fireEvent.changeText(field, "123456");
    expect(onRegenerateCodeChange).toHaveBeenCalledWith("123456");
  });

  it.each([
    ["totp_code_required", () => copy.errors.totpCodeRequired],
    ["totp_invalid_code", () => totpCopy.errors.totpInvalidCode],
    ["totp_replayed", () => totpCopy.errors.totpReplayed],
    ["totp_not_configured", () => totpCopy.errors.totpNotConfigured],
    ["totp_secret_failed", () => totpCopy.errors.totpSecretFailed],
  ] as const)(
    "maps regenerate %s to the two-factor copy",
    async (errorCode, expected) => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection
            {...baseProps()}
            regenerateCodeVisible
            regenerateErrorCode={errorCode}
          />
        </AppPreferencesTestProvider>,
      );

      expect(
        screen.getByTestId("account-security-regenerate-error-banner"),
      ).toBeTruthy();
      expect(screen.getByText(expected())).toBeTruthy();
    },
  );

  it("warns on a regenerate with no readable answer that the old code may be dead", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          regenerateErrorCode="regenerate_response_lost"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(copy.errors.regenerateResponseLost)).toBeTruthy();
    expect(
      screen.getByTestId("account-security-regenerate-submit").props.accessibilityState
        ?.disabled,
    ).not.toBe(true);
  });

  it("says that a regenerate lost to another change and can be repeated", async () => {
    await render(
      <AppPreferencesTestProvider>
        <SyncAccountSecuritySection
          {...baseProps()}
          regenerateErrorCode="recovery_code_changed"
        />
      </AppPreferencesTestProvider>,
    );

    expect(screen.getByText(copy.errors.recoveryCodeChanged)).toBeTruthy();
    expect(screen.queryByText(copy.errors.generic)).toBeNull();
    expect(
      screen.getByTestId("account-security-regenerate-submit").props.accessibilityState
        ?.disabled,
    ).not.toBe(true);
  });

  // resolveTOTPErrorMessage (enable/start stage): the remaining
  // StartTOTPEnrollmentErrorCode branches, plus the generic fallback.
  describe("remaining TOTP enroll-stage error mappings", () => {
    it.each([
      ["current_password_required", () => totpCopy.errors.currentPasswordRequired],
      ["invalid_current_password", () => totpCopy.errors.invalidCurrentPassword],
      ["totp_not_configured", () => totpCopy.errors.totpNotConfigured],
      ["totp_already_enabled", () => totpCopy.errors.totpAlreadyEnabled],
      ["totp_enrollment_not_started", () => totpCopy.errors.totpEnrollmentNotStarted],
      ["totp_already_disabled", () => totpCopy.errors.totpAlreadyDisabled],
      ["network_failed", () => totpCopy.errors.networkFailed],
    ] as const)("maps %s to its localized copy", async (errorCode, expected) => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection {...baseProps()} totpErrorCode={errorCode} />
        </AppPreferencesTestProvider>,
      );

      expect(screen.getByText(expected())).toBeTruthy();
    });

    it("falls back to the generic message for an endpoint-policy error code", async () => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection
            {...baseProps()}
            totpErrorCode="endpoint_required"
          />
        </AppPreferencesTestProvider>,
      );

      expect(screen.getByText(totpCopy.errors.generic)).toBeTruthy();
    });
  });

  // resolveTOTPErrorMessage (disable stage): the remaining DisableTOTPErrorCode
  // branches.
  describe("remaining TOTP disable-stage error mappings", () => {
    it.each([
      ["totp_replayed", () => totpCopy.errors.totpReplayed],
      ["totp_secret_failed", () => totpCopy.errors.totpSecretFailed],
      ["not_connected", () => totpCopy.errors.notConnected],
      ["unauthorized", () => totpCopy.errors.unauthorized],
    ] as const)("maps %s to its localized copy", async (errorCode, expected) => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection
            {...baseProps()}
            totpMode="disable"
            totpErrorCode={errorCode}
          />
        </AppPreferencesTestProvider>,
      );

      expect(screen.getByText(expected())).toBeTruthy();
    });

    it("shows the distinct rate-limited message and disables the disable-TOTP submit", async () => {
      await render(
        <AppPreferencesTestProvider>
          <SyncAccountSecuritySection
            {...baseProps()}
            totpMode="disable"
            totpErrorCode="rate_limited"
          />
        </AppPreferencesTestProvider>,
      );

      expect(screen.getByText(totpCopy.errors.rateLimited)).toBeTruthy();
      expect(
        screen.getByTestId("account-security-totp-disable-submit").props
          .accessibilityState?.disabled,
      ).toBe(true);
    });
  });
});
