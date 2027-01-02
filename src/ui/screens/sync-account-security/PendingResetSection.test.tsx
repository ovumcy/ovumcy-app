import { render, screen } from "@testing-library/react-native";

import { selectAccountSecurityCopy } from "../../../i18n/account-security-copy";
import { selectPendingResetCopy } from "../../../i18n/pending-reset-copy";
import { selectTOTPCopy } from "../../../i18n/totp-copy";
import { SYNC_PROOF_ERROR_CODES } from "../../../sync/sync-proof-error";
import { PendingResetSection } from "./PendingResetSection";

const securityCopy = selectAccountSecurityCopy("en");

it.each([...SYNC_PROOF_ERROR_CODES, "invalid_current_password"] as const)(
  "says why a waiting reset was not cancelled, and keeps the way to do it: %s",
  async (errorCode) => {
    await render(
      <PendingResetSection
        code=""
        copy={selectPendingResetCopy("en")}
        errorCode={errorCode}
        isManaged={false}
        language="en"
        onCancelReset={jest.fn()}
        onCodeChange={jest.fn()}
        onPasswordChange={jest.fn()}
        outcome={null}
        password=""
        pendingReset={{ effectiveAt: "2027-01-04T00:00:00.000Z" }}
        securityCopy={securityCopy}
        submitting={false}
        totpCopy={selectTOTPCopy("en")}
      />,
    );

    const { proof, invalidCurrentPassword } = securityCopy.errors;
    const sentences = { ...proof, invalid_current_password: invalidCurrentPassword };
    expect(screen.getByText(sentences[errorCode])).toBeTruthy();
    expect(screen.getByTestId("pending-reset-cancel")).toBeEnabled();
  },
);
