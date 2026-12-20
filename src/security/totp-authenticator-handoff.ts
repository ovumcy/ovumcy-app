// The app builds the authenticator link itself from the enrollment secret on
// screen; the server's provisioning URI is display-only and never opened, so a
// hostile server cannot make the app open another URL, smuggle a second secret
// past a parser, or name the authenticator entry after another service. Label
// and issuer are fixed and carry no account login. Both servers issue RFC 6238
// SHA1 / 6 digits / 30 s, which the link states explicitly.
const BASE32_SECRET_PATTERN = /^[A-Z2-7]+$/;

export function buildAuthenticatorHandoffURI(secretBase32: string): string | null {
  const secret = secretBase32.replace(/[\s=]/g, "").toUpperCase();
  if (!BASE32_SECRET_PATTERN.test(secret)) {
    return null;
  }
  return `otpauth://totp/Ovumcy?secret=${secret}&issuer=Ovumcy&algorithm=SHA1&digits=6&period=30`;
}
