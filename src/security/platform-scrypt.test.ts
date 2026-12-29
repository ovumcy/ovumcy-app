import { hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { requireOptionalNativeModule } from "expo";

import published from "../../docs/security/test-vectors/opaque-published.json";
import { scryptBytes as nativeScrypt } from "./platform-scrypt.native";
import { scryptBytes as webScrypt } from "./platform-scrypt.web";

const mockScryptAsync = jest.fn();
jest.mock("@noble/hashes/scrypt.js", () => {
  const actual = jest.requireActual("@noble/hashes/scrypt.js");
  return { ...actual, scryptAsync: (...args: unknown[]) => mockScryptAsync(...args) };
});
jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn() }));

const requireModule = requireOptionalNativeModule as jest.Mock;
const PASSPHRASE = utf8ToBytes("61".repeat(32));
const SALT = new Uint8Array(16);
const PARAMETERS = { N: 16, r: 1, p: 1, length: 32 };

const failure = async (run: Promise<unknown>) => {
  const error: unknown = await run.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  return error as Error & { code: string; cause?: unknown };
};

beforeEach(() => {
  requireModule.mockReset();
  mockScryptAsync
    .mockReset()
    .mockImplementation(jest.requireActual("@noble/hashes/scrypt.js").scryptAsync);
});

describe("scrypt on web", () => {
  it.each(published.rfc7914)(
    "gives the published value of RFC 7914, $id",
    async ({ passphrase, salt, N, r, p, output }) => {
      await expect(
        webScrypt(utf8ToBytes(passphrase), utf8ToBytes(salt), { N, r, p, length: 64 }),
      ).resolves.toEqual(hexToBytes(output));
    },
  );

  it.each([
    [new RangeError("Array buffer allocation failed"), "insufficient-memory"],
    [new Error("secret detail"), "unavailable"],
  ])("reports %s as %s without the original text", async (reason, code) => {
    mockScryptAsync.mockRejectedValue(reason);
    const error = await failure(webScrypt(PASSPHRASE, SALT, PARAMETERS));
    expect(error).toMatchObject({ name: "ScryptError", code });
    expect(error.message).not.toContain(reason.message);
    expect(error.cause).toBeUndefined();
  });

  it.each([1.5, -1, 0])("does not call the parameter %p a lack of memory", async (p) => {
    expect((await failure(webScrypt(PASSPHRASE, SALT, { ...PARAMETERS, p }))).code).toBe(
      "unavailable",
    );
  });
});

describe("scrypt on a phone", () => {
  it("hands the bytes and parameters to the native module and returns its bytes", async () => {
    const output = new Uint8Array(32).fill(7);
    const scryptAsync = jest.fn().mockResolvedValue(output);
    requireModule.mockReturnValue({ scryptAsync });

    await expect(
      nativeScrypt(PASSPHRASE, SALT, { N: 32768, r: 8, p: 3, length: 32 }),
    ).resolves.toBe(output);
    expect(requireModule).toHaveBeenCalledWith("OvumcyScrypt");
    expect(scryptAsync).toHaveBeenCalledWith(PASSPHRASE, SALT, 32768, 8, 3, 32);
  });

  it("says that stretching is unavailable where the module is missing, without a slow fallback", async () => {
    requireModule.mockReturnValue(null);
    const error = await failure(nativeScrypt(PASSPHRASE, SALT, PARAMETERS));
    expect(error.code).toBe("unavailable");
    expect(mockScryptAsync).not.toHaveBeenCalled();
  });

  it.each([
    ["ERR_SCRYPT_MEMORY", "insufficient-memory"],
    ["ERR_SCRYPT_PARAMETERS", "unavailable"],
    ["ERR_SCRYPT_UNAVAILABLE", "unavailable"],
    ["ERR_UNEXPECTED", "unavailable"],
  ])("maps the native code %s to %s without the native text", async (nativeCode, code) => {
    const reason = Object.assign(new Error("secret detail"), { code: nativeCode });
    requireModule.mockReturnValue({ scryptAsync: jest.fn().mockRejectedValue(reason) });
    const error = await failure(nativeScrypt(PASSPHRASE, SALT, PARAMETERS));
    expect(error).toMatchObject({ name: "ScryptError", code });
    expect(error.message).not.toContain("secret");
    expect(error.cause).toBeUndefined();
  });

  it("survives a rejection that is not an error", async () => {
    requireModule.mockReturnValue({ scryptAsync: jest.fn().mockRejectedValue(null) });
    expect((await failure(nativeScrypt(PASSPHRASE, SALT, PARAMETERS))).code).toBe("unavailable");
  });

  it("refuses a result of another length and overwrites it", async () => {
    const output = new Uint8Array(31).fill(7);
    requireModule.mockReturnValue({ scryptAsync: jest.fn().mockResolvedValue(output) });
    expect((await failure(nativeScrypt(PASSPHRASE, SALT, PARAMETERS))).code).toBe("unavailable");
    expect(output).toEqual(new Uint8Array(31));
  });

  it("refuses a result that is not bytes", async () => {
    requireModule.mockReturnValue({ scryptAsync: jest.fn().mockResolvedValue("00".repeat(32)) });
    expect((await failure(nativeScrypt(PASSPHRASE, SALT, PARAMETERS))).code).toBe("unavailable");
  });
});
