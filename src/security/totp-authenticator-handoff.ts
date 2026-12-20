// The app builds the authenticator link itself from the enrollment secret on
// screen; the server's provisioning URI is display-only and never opened, so a
// hostile server cannot make the app open another URL, smuggle a second secret
// past a parser, or name the authenticator entry after another service. The
// issuer is fixed; the label adds the signed-in login, when the app knows it, so
// entries for two accounts neither look alike nor replace each other in
// authenticators that key entries by name. Both servers issue RFC 6238
// SHA1 / 6 digits / 30 s, which the link states explicitly.
// Checked before upper-casing: toUpperCase maps some non-ASCII letters (ſ, ı)
// onto A–Z, which would make the link carry a different secret than shown.
const BASE32_SECRET_PATTERN = /^[A-Za-z2-7]+$/;

export function buildAuthenticatorHandoffURI(
  secretBase32: string,
  accountLogin: string | null,
): string | null {
  const stripped = secretBase32.replace(/ /g, "").replace(/=+$/, "");
  if (!BASE32_SECRET_PATTERN.test(stripped)) {
    return null;
  }
  const secret = stripped.toUpperCase();
  const login = accountLogin?.trim() ?? "";
  const label = login === "" ? "Ovumcy" : `Ovumcy:${encodeURIComponent(login)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=Ovumcy&algorithm=SHA1&digits=6&period=30`;
}
