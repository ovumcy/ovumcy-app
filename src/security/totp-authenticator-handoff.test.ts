import { resolveAuthenticatorHandoffURI } from "./totp-authenticator-handoff";

const SECRET = "JBSWY3DPEHPK3PXP";
const URI = `otpauth://totp/Ovumcy:owner%40example.com?secret=${SECRET}&issuer=Ovumcy`;

describe("resolveAuthenticatorHandoffURI", () => {
  it("hands over an otpauth totp link carrying the enrollment secret", () => {
    expect(
      resolveAuthenticatorHandoffURI({ secretBase32: SECRET, provisioningURI: URI }),
    ).toBe(URI);
  });

  it("matches the secret regardless of case, grouping spaces and padding", () => {
    expect(
      resolveAuthenticatorHandoffURI({
        secretBase32: "jbsw y3dp ehpk 3pxp",
        provisioningURI: `OTPAUTH://TOTP/Ovumcy:o?issuer=Ovumcy&SECRET=${SECRET}%3D%3D`,
      }),
    ).not.toBeNull();
  });

  it.each([
    ["an https URL", `https://evil.example/?secret=${SECRET}`],
    ["an intent URL", `intent://totp/x?secret=${SECRET}#Intent;scheme=otpauth;end`],
    ["an hotp link", `otpauth://hotp/Ovumcy:o?secret=${SECRET}&counter=0`],
    ["a link with no label", `otpauth://totp/?secret=${SECRET}`],
    ["a link with a fragment", `${URI}#x`],
    ["a link with whitespace", `${URI}&x= y`],
    ["a link with a control character", `${URI}&x=\u0000`],
    ["a different secret", "otpauth://totp/Ovumcy:o?secret=AAAAAAAAAAAAAAAA"],
    ["no secret", "otpauth://totp/Ovumcy:o?issuer=Ovumcy"],
    ["two secrets", `${URI}&secret=AAAAAAAAAAAAAAAA`],
    ["a grouped secret in the link", "otpauth://totp/Ovumcy:o?secret=JBSW-Y3DP-EHPK-3PXP"],
    ["a malformed percent escape", `otpauth://totp/Ovumcy:o?secret=${SECRET}%E0%A4%A`],
  ])("refuses %s", (_label, provisioningURI) => {
    expect(
      resolveAuthenticatorHandoffURI({ secretBase32: SECRET, provisioningURI }),
    ).toBeNull();
  });

  it("refuses an enrollment secret that is not base32", () => {
    expect(
      resolveAuthenticatorHandoffURI({
        secretBase32: "not-base32!",
        provisioningURI: "otpauth://totp/Ovumcy:o?secret=not-base32!",
      }),
    ).toBeNull();
  });
});
