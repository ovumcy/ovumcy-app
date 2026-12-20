import { buildAuthenticatorHandoffURI } from "./totp-authenticator-handoff";

const SECRET = "JBSWY3DPEHPK3PXP";
const EXPECTED = `otpauth://totp/Ovumcy?secret=${SECRET}&issuer=Ovumcy&algorithm=SHA1&digits=6&period=30`;

describe("buildAuthenticatorHandoffURI", () => {
  it("builds the link from the enrollment secret with a fixed label and issuer", () => {
    expect(buildAuthenticatorHandoffURI(SECRET)).toBe(EXPECTED);
  });

  it("normalizes case, grouping spaces and padding of the secret", () => {
    expect(buildAuthenticatorHandoffURI("jbsw y3dp ehpk 3pxp==")).toBe(EXPECTED);
  });

  it.each([
    ["an empty secret", ""],
    ["a non-base32 secret", "JBSW-Y3DP"],
    ["a secret smuggling a parameter", `${SECRET}&issuer=Google`],
    ["a secret smuggling a fragment", `${SECRET}#x`],
    ["a secret with a control character", `${SECRET}\u0000`],
  ])("refuses %s", (_label, secretBase32) => {
    expect(buildAuthenticatorHandoffURI(secretBase32)).toBeNull();
  });
});
