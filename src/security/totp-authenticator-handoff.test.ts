import { buildAuthenticatorHandoffURI } from "./totp-authenticator-handoff";

const SECRET = "JBSWY3DPEHPK3PXP";
const PARAMS = `secret=${SECRET}&issuer=Ovumcy&algorithm=SHA1&digits=6&period=30`;

describe("buildAuthenticatorHandoffURI", () => {
  it("builds the link from the enrollment secret with a fixed issuer and the login as label", () => {
    expect(buildAuthenticatorHandoffURI(SECRET, "owner@example.com")).toBe(
      `otpauth://totp/Ovumcy:owner%40example.com?${PARAMS}`,
    );
  });

  it("labels the entry Ovumcy alone when no login is known", () => {
    expect(buildAuthenticatorHandoffURI(SECRET, null)).toBe(`otpauth://totp/Ovumcy?${PARAMS}`);
    expect(buildAuthenticatorHandoffURI(SECRET, "  ")).toBe(`otpauth://totp/Ovumcy?${PARAMS}`);
  });

  it("gives two accounts different labels for the same issuer", () => {
    expect(buildAuthenticatorHandoffURI(SECRET, "a@example.com")).not.toBe(
      buildAuthenticatorHandoffURI(SECRET, "b@example.com"),
    );
  });

  it("encodes a login that tries to add parameters or a second label part", () => {
    expect(buildAuthenticatorHandoffURI(SECRET, "x:y?secret=AAAA#z")).toBe(
      `otpauth://totp/Ovumcy:x%3Ay%3Fsecret%3DAAAA%23z?${PARAMS}`,
    );
  });

  it("normalizes case, grouping spaces and trailing padding of the secret", () => {
    expect(buildAuthenticatorHandoffURI("jbsw y3dp ehpk 3pxp==", null)).toBe(
      `otpauth://totp/Ovumcy?${PARAMS}`,
    );
  });

  it.each([
    ["an empty secret", ""],
    ["a non-base32 secret", "JBSW-Y3DP"],
    ["padding inside the secret", "JBSW=Y3DPEHPK3PXP"],
    ["a secret smuggling a parameter", `${SECRET}&issuer=Google`],
    ["a secret smuggling a fragment", `${SECRET}#x`],
    ["a secret with a control character", `${SECRET}\u0000`],
    ["a long s that upper-cases to S", "JBſWY3DPEHPK3PXP"],
    ["a dotless i that upper-cases to I", "JBıWY3DPEHPK3PXP"],
    ["a no-break space", "JBSW\u00a0Y3DPEHPK3PXP"],
  ])("refuses %s", (_label, secretBase32) => {
    expect(buildAuthenticatorHandoffURI(secretBase32, null)).toBeNull();
  });
});
