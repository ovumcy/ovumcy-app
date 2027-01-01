import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import vectors from "../../docs/security/test-vectors/opaque-vectors.v1.json";
import commonPasswords from "./common-passwords.json";
import { checkNewPassword, encodePassword } from "./opaque-password-rules";

function problem(typed: string, change: { signInName?: string; currentPassword?: string } = {}) {
  const check = checkNewPassword(typed, { signInName: "anna@example.org", ...change });
  if (!check.ok) return check.problem;
  // What goes on is what was typed.
  expect(check.password).toBe(typed);
  return null;
}

describe("rules for a new password", () => {
  it.each([
    ["twelve code points", "abcdefghijkm"],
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
    ["a common one", "winniethepooh", "too-common"],
    ["a common one in capitals and with spaces", "  WinnieThePooh ", "too-common"],
    ["a common one with a Turkish capital", "WİNNİETHEPOOH", "too-common"],
    ["a common one with the white space U+0085", "winniethepooh\u0085", "too-common"],
    ["eleven code points and U+0085", "abcdefghijk\u0085", "too-short"],
    ["the product name", "my OVUMCY diary", "contains-product-name"],
    ["the product name in pieces", "my O-v_u m\u00a0C\u0085y diary", "contains-product-name"],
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

  // In lower case the sigma at the end of a word is another letter than inside one.
  it.each([
    ["ΝΙΚΟΣ", "quiet ΝΙΚΟΣΑΒ lanterns"],
    ["νικος", "quiet ΝΙΚΟΣΑΒ lanterns"],
    ["νικοσαβ", "quiet ΝΙΚΟΣ-ΑΒ lanterns"],
  ])("finds the Greek sign-in name %s in %s", (signInName, typed) => {
    expect(problem(typed, { signInName })).toBe("contains-sign-in-name");
  });

  it("finds a sign-in name that is passed as it was typed", () => {
    expect(problem("quiet lena lanterns", { signInName: " Lena " })).toBe("contains-sign-in-name");
    expect(problem("quiet deniz lanterns", { signInName: "DENİZ" })).toBe("contains-sign-in-name");
    expect(problem("quiet DENI\u0307Z lanterns", { signInName: "deniz" })).toBe(
      "contains-sign-in-name",
    );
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

describe("the list of common passwords", () => {
  it("holds only what the check refuses", () => {
    expect(commonPasswords).toHaveLength(6106);
    expect(new Set(commonPasswords).size).toBe(6106);
    const found = commonPasswords.filter((entry) => problem(entry) === "too-common");
    const others = commonPasswords.filter((entry) => !found.includes(entry));
    // Three entries are over 1,024 bytes.
    expect(others.map((entry) => problem(entry))).toEqual(["too-long", "too-long", "too-long"]);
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
