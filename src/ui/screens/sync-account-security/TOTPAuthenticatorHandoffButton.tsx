import * as Linking from "expo-linking";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import type { TOTPCopy } from "../../../i18n/totp-copy";
import { buildAuthenticatorHandoffURI } from "../../../security/totp-authenticator-handoff";
import { AppButton } from "../../components/AppButton";
import { StatusBanner } from "../../components/StatusBanner";

type Props = {
  copy: TOTPCopy["enroll"];
  secretBase32: string;
  accountLogin: string | null;
};

// The single sanctioned exit for the TOTP secret: an explicit tap hands the
// otpauth:// link to the OS, which opens the user's authenticator app. The link
// is never logged, copied, or kept beyond the enrollment stage that renders this.
export function TOTPAuthenticatorHandoffButton({ copy, secretBase32, accountLogin }: Props) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [secretBase32]);
  const uri =
    Platform.OS === "web" ? null : buildAuthenticatorHandoffURI(secretBase32, accountLogin);
  if (!uri) {
    return null;
  }

  const open = () => {
    setFailed(false);
    Linking.openURL(uri).catch(() => {
      setFailed(true);
    });
  };

  return (
    <>
      <AppButton
        label={copy.openAuthenticatorLabel}
        onPress={open}
        testID="account-security-totp-open-authenticator"
        variant="secondary"
      />
      {failed ? (
        <StatusBanner
          message={copy.openAuthenticatorFailed}
          testID="account-security-totp-open-authenticator-failed"
          tone="error"
        />
      ) : null}
    </>
  );
}
