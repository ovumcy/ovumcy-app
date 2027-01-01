import { createAuthenticator, encodeBase32, readCodeAt } from "./authenticator";

/**
 * The secret of the test vectors in RFC 6238, appendix B, which the standard prints as plain
 * text. It is encoded here, because the secret scanner takes the encoded one for a real one.
 * The codes there have eight digits, and the ones below are their last six.
 */
const SECRET = encodeBase32(new TextEncoder().encode("12345678901234567890"));

afterEach(() => jest.useRealTimers());

describe("the authenticator of the tests", () => {
  it.each([
    [59, "287082"],
    [1_111_111_109, "081804"],
    [1_111_111_111, "050471"],
    [1_234_567_890, "005924"],
    [2_000_000_000, "279037"],
    [20_000_000_000, "353130"],
  ])("shows at second %i what the standard says", (second, code) => {
    expect(readCodeAt(SECRET, second * 1000)).toBe(code);
  });

  it("gives no code twice, and waits for the next one", async () => {
    jest.useFakeTimers({ now: 90_000 });
    const { readCode } = createAuthenticator(SECRET);
    expect(await readCode()).toBe(readCodeAt(SECRET, 60_000));
    expect(await readCode()).toBe(readCodeAt(SECRET, 90_000));
    const next = readCode();
    await jest.advanceTimersByTimeAsync(30_000);
    expect(await next).toBe(readCodeAt(SECRET, 120_000));
  });

  it("gives a wrong code that is none of the codes around now", async () => {
    jest.useFakeTimers({ now: 90_000 });
    const wrong = await createAuthenticator(SECRET).readWrongCode();
    expect(wrong).toMatch(/^\d{6}$/);
    for (const at of [30_000, 60_000, 90_000, 120_000, 150_000]) {
      expect(readCodeAt(SECRET, at)).not.toBe(wrong);
    }
  });

  it("takes no text that is no secret", () => {
    expect(() => readCodeAt("no secret", 0)).toThrow("no base32 secret");
  });
});
