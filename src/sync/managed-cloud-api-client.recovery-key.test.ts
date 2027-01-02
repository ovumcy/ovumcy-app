import { answerFirstSteps, createCloudOpaqueServer, PASSWORD } from "../test/opaque-server";
import { createManagedCloudAPIClient } from "./managed-cloud-api-client";
import type { WrappedSyncKeyMetadata } from "./sync-contract";

jest.mock("expo-crypto", () => ({
  getRandomBytes: (length: number) =>
    jest.requireActual<typeof import("@noble/hashes/utils.js")>("@noble/hashes/utils.js").randomBytes(length),
}));
jest.mock("../security/platform-scrypt", () => ({
  scryptBytes: (input: Uint8Array) =>
    jest
      .requireActual<typeof import("../test/opaque-server")>("../test/opaque-server")
      .stretchForTest(input),
}));

const PACKAGE: WrappedSyncKeyMetadata = {
  algorithm: "xchacha20poly1305",
  kdf: "bip39_seed_hkdf_sha256",
  mnemonicWordCount: 12,
  wrapNonceHex: "aa".repeat(24),
  wrappedMasterKeyHex: "bb".repeat(48),
  phraseFingerprintHex: "cc".repeat(32),
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("managed-cloud-api-client issueStatePermission", () => {
  const input = {
    currentPassword: PASSWORD,
    operation: "phrase_change" as const,
    recoveryKeyID: "ab".repeat(16),
  };
  const ask = (fetch: jest.Mock, code?: string) =>
    createClient(fetch).issueStatePermission("managed-session-1", {
      ...input,
      ...(code === undefined ? {} : { code }),
    });

  it.each([
    [undefined, {}],
    [" ", {}],
    [" 123456 ", { code: "123456" }],
  ])("names the operation and the new key, with the code %j", async (code, sent) => {
    const fetch = jest.fn().mockResolvedValueOnce(jsonResponse(200, { permission: "one use" }));
    await expect(ask(fetch, code)).resolves.toEqual({ ok: true, permission: "one use" });
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://managed.example/account/state-permission");
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    expect((init.headers as Headers).get("Authorization")).toBe("Bearer managed-session-1");
    expect(JSON.parse(String(init.body))).toStrictEqual({
      operation: "phrase_change",
      recovery_key_id: input.recoveryKeyID,
      ...sent,
    });
    expect(String(init.body)).not.toContain(PASSWORD);
  });

  it.each([[{}], [{ permission: "" }], [{ permission: 1 }], [null]])(
    "takes no answer without a permission: %j",
    async (answer) => {
      const fetch = jest.fn().mockResolvedValueOnce(jsonResponse(200, answer));
      await expect(ask(fetch)).resolves.toEqual({ ok: false, errorCode: "invalid_response" });
    },
  );

  it.each([
    [400, "invalid_json", "server_update_required"],
    // The password was right for the phone, and the server refused all the same.
    [401, "invalid_current_password", "proof_refused"],
    [401, "totp_invalid_code", "totp_invalid_code"],
    [401, "totp_replayed", "totp_replayed"],
    [409, "sync_account_lapsed", "sync_account_lapsed"],
    [502, "sync_bridge_unavailable", "sync_bridge_unavailable"],
  ])("maps %i %s to %s", async (status, error, errorCode) => {
    const fetch = jest.fn().mockResolvedValueOnce(jsonResponse(status, { error }));
    await expect(ask(fetch)).resolves.toEqual({ ok: false, errorCode });
  });
});

function createClient(fetch: jest.Mock) {
  return createManagedCloudAPIClient(
    "https://managed.example/",
    answerFirstSteps(fetch, createCloudOpaqueServer()),
  );
}

describe("managed-cloud-api-client replaceRecoveryKey", () => {
  it("PUTs the step-up and the snake_case package, with the code only when given", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { status: "recovery_key_replaced" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "recovery_key_replaced" }));
    const client = createClient(fetch);

    await expect(
      client.replaceRecoveryKey("managed-session-1", {
        currentPassword: PASSWORD,
        recoveryKeyPackage: PACKAGE,
      }),
    ).resolves.toEqual({ ok: true });
    await expect(
      client.replaceRecoveryKey("managed-session-1", {
        currentPassword: PASSWORD,
        code: "123456",
        recoveryKeyPackage: PACKAGE,
      }),
    ).resolves.toEqual({ ok: true });

    const [passwordOnly, withCode] = fetch.mock.calls;
    expect(passwordOnly?.[0]).toBe("https://managed.example/account/recovery-key");
    expect(passwordOnly?.[1]?.method).toBe("PUT");
    expect((passwordOnly?.[1]?.headers as Headers).get("Authorization")).toBe(
      "Bearer managed-session-1",
    );
    expect((passwordOnly?.[1] as RequestInit).redirect).toBe("error");
    const expectedPackage = {
      algorithm: "xchacha20poly1305",
      kdf: "bip39_seed_hkdf_sha256",
      mnemonic_word_count: 12,
      wrap_nonce_hex: PACKAGE.wrapNonceHex,
      wrapped_master_key_hex: PACKAGE.wrappedMasterKeyHex,
      phrase_fingerprint_hex: PACKAGE.phraseFingerprintHex,
    };
    // additionalProperties: false at both levels — no extra key may appear.
    expect(JSON.parse(String(passwordOnly?.[1]?.body))).toStrictEqual({
      recovery_key_package: expectedPackage,
    });
    expect(JSON.parse(String(withCode?.[1]?.body))).toStrictEqual({
      code: "123456",
      recovery_key_package: expectedPackage,
    });
  });

  it("sends the expected fingerprint top-level only when given", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { status: "recovery_key_replaced" }));

    await expect(
      createClient(fetch).replaceRecoveryKey("managed-session-1", {
        currentPassword: PASSWORD,
        code: "123456",
        recoveryKeyPackage: PACKAGE,
        expectedPhraseFingerprintHex: "0123456789abcdef",
      }),
    ).resolves.toEqual({ ok: true });

    const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      "code",
      "expected_phrase_fingerprint_hex",
      "recovery_key_package",
    ]);
    expect(body.expected_phrase_fingerprint_hex).toBe("0123456789abcdef");
    expect(body.recovery_key_package).not.toHaveProperty("expected_phrase_fingerprint_hex");
  });

  it("sends expect_absent top-level as true only when asked, never with a fingerprint", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { status: "recovery_key_replaced" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "recovery_key_replaced" }));
    const client = createClient(fetch);

    await client.replaceRecoveryKey("s", {
      currentPassword: PASSWORD,
      recoveryKeyPackage: PACKAGE,
      expectAbsent: true,
    });
    await client.replaceRecoveryKey("s", {
      currentPassword: PASSWORD,
      recoveryKeyPackage: PACKAGE,
      expectedPhraseFingerprintHex: "0123456789abcdef",
    });

    const absent = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(Object.keys(absent).sort()).toEqual(["expect_absent", "recovery_key_package"]);
    expect(absent.expect_absent).toBe(true);
    expect(absent.recovery_key_package).not.toHaveProperty("expect_absent");
    const expected = JSON.parse(String(fetch.mock.calls[1]?.[1]?.body)) as Record<string, unknown>;
    expect(expected).not.toHaveProperty("expect_absent");
  });

  it("treats a 200 with another status as an unreadable answer", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(jsonResponse(200, { status: "ok" }));

    await expect(
      createClient(fetch).replaceRecoveryKey("s", {
        currentPassword: PASSWORD,
        recoveryKeyPackage: PACKAGE,
      }),
    ).resolves.toEqual({ ok: false, errorCode: "invalid_response" });
  });

  it.each([
    // A server without the `expect_absent` field rejects the body as unknown
    // JSON: fail closed under a name that says the service needs an update.
    [400, "invalid_json", "server_update_required"],
    [500, "invalid_json", "network_failed"],
    [400, "invalid_recovery_package", "invalid_recovery_package"],
    [401, "invalid_current_password", "proof_refused"],
    [401, "totp_invalid_code", "totp_invalid_code"],
    [401, "totp_replayed", "totp_replayed"],
    [401, "unauthorized", "unauthorized"],
    [404, "sync_account_not_found", "sync_account_not_found"],
    [409, "recovery_key_conflict", "recovery_key_conflict"],
    [429, "rate_limited", "rate_limited"],
    [502, "sync_bridge_unavailable", "sync_bridge_unavailable"],
    [503, "totp_not_configured", "totp_not_configured"],
  ] as const)("maps %i %s to %s", async (status, error, expected) => {
    const fetch = jest.fn().mockResolvedValueOnce(jsonResponse(status, { error }));

    await expect(
      createClient(fetch).replaceRecoveryKey("s", {
        currentPassword: PASSWORD,
        recoveryKeyPackage: PACKAGE,
      }),
    ).resolves.toEqual({ ok: false, errorCode: expected });
  });

  it("reports a thrown fetch as network_failed", async () => {
    const fetch = jest.fn().mockRejectedValueOnce(new Error("offline"));

    await expect(
      createClient(fetch).replaceRecoveryKey("s", {
        currentPassword: PASSWORD,
        recoveryKeyPackage: PACKAGE,
      }),
    ).resolves.toEqual({ ok: false, errorCode: "network_failed" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
