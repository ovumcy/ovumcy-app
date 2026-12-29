import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import vectors from "../../docs/security/test-vectors/opaque-vectors.v1.json";
import { encodePassword, findNewPasswordProblem } from "./opaque-password-rules";

const rules = {
  signInName: "anna@example.org",
  commonPasswords: new Set(["correct horse battery", "straße der pfade"]),
};
const problem = (typed: string, change: Partial<typeof rules & { currentPassword: string }> = {}) =>
  findNewPasswordProblem(typed, { ...rules, ...change });

describe("rules for a new password", () => {
  it.each([
    ["twelve code points", "abcdefghijkl"],
    ["twelve code points outside the basic plane", "🌕".repeat(12)],
    ["1,024 bytes", "ä".repeat(512)],
    ["white space inside", "seven quiet lanterns"],
  ])("accepts %s", (_, typed) => {
    expect(problem(typed)).toBeNull();
  });

  it.each([
    ["eleven code points", "abcdefghijk", "too-short"],
    ["white space at the ends", "   abcdefghijk\t\n", "too-short"],
    ["eleven code points of two units each", "🌕".repeat(11), "too-short"],
    ["1,025 bytes", `${"ä".repeat(512)}a`, "too-long"],
    ["1,025 bytes with white space at the ends", `abcdefghijkl${" ".repeat(1013)}`, "too-long"],
    ["a common one in capitals and with spaces", "  Correct Horse Battery ", "too-common"],
    ["a common one typed in capitals beyond ASCII", "STRAßE DER PFADE", "too-common"],
    ["the product name", "my OVUMCY diary", "contains-product-name"],
    ["the product name in pieces", "my O-v_u m\u00a0Cy diary", "contains-product-name"],
    ["the sign-in name", "x Anna@Example.org x", "contains-sign-in-name"],
    ["the sign-in name in pieces", "an-na@exa mple_.org", "contains-sign-in-name"],
    ["a high surrogate alone", "abcdefghijkl\ud83c", "unpaired-surrogate"],
    ["a low surrogate alone", "\udf15abcdefghijkl", "unpaired-surrogate"],
  ])("refuses %s", (_, typed, expected) => {
    expect(problem(typed)).toBe(expected);
  });

  it("looks for a sign-in name of four code points and not for a shorter one", () => {
    expect(problem("quiet lena lanterns", { signInName: "lena" })).toBe(
      "contains-sign-in-name",
    );
    expect(problem("quiet eva lanterns", { signInName: "eva" })).toBeNull();
    expect(problem("quiet 🌕🌕🌕 lanterns", { signInName: "🌕🌕🌕" })).toBeNull();
  });

  it("finds a sign-in name that is passed as it was typed", () => {
    expect(problem("quiet lena lanterns", { signInName: " Lena " })).toBe("contains-sign-in-name");
  });

  it("finds a sign-in name that is written with a combining mark", () => {
    expect(problem("quiet ka\u0308the lanterns", { signInName: "käthe" })).toBe(
      "contains-sign-in-name",
    );
    expect(problem("quiet käthe lanterns", { signInName: "ka\u0308the" })).toBe(
      "contains-sign-in-name",
    );
  });

  it("refuses the present password, however its accents are typed", () => {
    const currentPassword = "drei käfer im fluss";
    expect(problem(currentPassword, { currentPassword })).toBe("same-as-current");
    expect(problem("drei ka\u0308fer im fluss", { currentPassword })).toBe("same-as-current");
    expect(problem(`${currentPassword} `, { currentPassword })).toBeNull();
  });
});

describe("the bytes of a password", () => {
  it.each(vectors.registrations)("are those of the vector $id", (vector) => {
    expect(bytesToHex(encodePassword(vector.typedPassphrase))).toBe(vector.passphraseBytesHex);
  });

  it("keep white space at the ends and capitals", () => {
    expect(encodePassword("  Ab ")).toEqual(utf8ToBytes("  Ab "));
  });

  it("are at most 1,024, counted after NFC", () => {
    expect(encodePassword("a\u0308".repeat(512))).toHaveLength(1024);
    expect(() => encodePassword("a".repeat(1025))).toThrow(
      expect.objectContaining({ code: "password-too-long" }),
    );
  });
});
