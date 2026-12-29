import { createSyncAPIClient } from "./sync-api-client";
import type { WrappedSyncKeyMetadata } from "./sync-contract";

describe("sync-api-client", () => {
  it('sets redirect: "error" on every request so a 3xx cannot leak the bearer session token', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;

    const client = createSyncAPIClient(
      "https://sync.ovumcy.cloud",
      typedFetchMock,
    );
    await client.login({ login: "alice@example.com", password: "pw" });
    await client.logout("session-1");
    await client.getCapabilities("session-1");

    expect(fetchMock).toHaveBeenCalled();
    for (const call of fetchMock.mock.calls) {
      expect((call[1] as RequestInit).redirect).toBe("error");
    }
  });

  it("maps auth and capability responses from the community sync server contract", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "account-1",
            session_token: "session-1",
            session_expires_at: "2026-03-21T10:00:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            mode: "self_hosted",
            sync_enabled: true,
            recovery_supported: false,
            push_supported: false,
            portal_supported: false,
            advanced_cloud_insights: false,
            max_devices: 5,
            max_blob_bytes: 1024,
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;

    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);
    const loginResult = await client.login({
      login: "alice@example.com",
      password: "correct horse battery staple",
    });
    const capabilitiesResult = await client.getCapabilities("session-1");

    expect(loginResult).toEqual({
      ok: true,
      auth: {
        accountID: "account-1",
        sessionToken: "session-1",
        sessionExpiresAt: "2026-03-21T10:00:00.000Z",
      },
    });
    expect(capabilitiesResult).toEqual({
      ok: true,
      capabilities: {
        mode: "self_hosted",
        syncEnabled: true,
        recoverySupported: false,
        pushSupported: false,
        portalSupported: false,
        advancedCloudInsights: false,
        maxDevices: 5,
        maxBlobBytes: 1024,
      },
    });
    expect(typedFetchMock).toHaveBeenNthCalledWith(
      1,
      "http://127.0.0.1:8080/auth/login",
      expect.objectContaining({
        method: "POST",
      }),
    );
    expect(typedFetchMock).toHaveBeenNthCalledWith(
      2,
      "http://127.0.0.1:8080/sync/capabilities",
      expect.objectContaining({
        method: "GET",
        headers: expect.any(Headers),
      }),
    );
    const headers = typedFetchMock.mock.calls[1]?.[1]?.headers;
    if (!(headers instanceof Headers)) {
      throw new Error("Expected request headers to be a Headers instance");
    }
    expect(headers.get("Authorization")).toBe("Bearer session-1");
  });

  it("sends device and blob payloads using the server snake_case contract", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            device_id: "device-1",
            device_label: "Pixel 7",
            created_at: "2026-03-20T08:00:00.000Z",
            last_seen_at: "2026-03-20T08:00:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            schema_version: 1,
            generation: 123,
            checksum_sha256: "aa",
            ciphertext_base64: "YmFzZTY0",
            ciphertext_size: 6,
            updated_at: "2026-03-20T08:01:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;

    const client = createSyncAPIClient("http://127.0.0.1:8080", typedFetchMock);
    const deviceResult = await client.attachDevice("session-1", {
      deviceID: "device-1",
      deviceLabel: "Pixel 7",
    });
    const blobResult = await client.putBlob("session-1", {
      schemaVersion: 1,
      generation: 123,
      checksumSHA256: "aa",
      ciphertextBase64: "YmFzZTY0",
    });

    expect(deviceResult).toEqual({
      ok: true,
      device: {
        deviceID: "device-1",
        deviceLabel: "Pixel 7",
        createdAt: "2026-03-20T08:00:00.000Z",
        lastSeenAt: "2026-03-20T08:00:00.000Z",
      },
    });
    expect(blobResult).toEqual({
      ok: true,
      blob: {
        schemaVersion: 1,
        generation: 123,
        checksumSHA256: "aa",
        ciphertextBase64: "YmFzZTY0",
        ciphertextSize: 6,
        updatedAt: "2026-03-20T08:01:00.000Z",
      },
    });

    expect(typedFetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        device_id: "device-1",
        device_label: "Pixel 7",
      }),
    );
    expect(typedFetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        schema_version: 1,
        generation: 123,
        checksum_sha256: "aa",
        ciphertext_base64: "YmFzZTY0",
      }),
    );
  });

  it("lists account devices through the snake_case contract", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          devices: [
            {
              device_id: "device-1",
              device_label: "Pixel 7",
              created_at: "2026-03-19T08:00:00.000Z",
              last_seen_at: "2026-03-20T08:00:00.000Z",
            },
            {
              device_id: "device-2",
              device_label: "Old tablet",
              created_at: "2026-03-20T09:00:00.000Z",
              last_seen_at: "2026-03-20T09:30:00.000Z",
            },
          ],
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;

    const client = createSyncAPIClient("http://127.0.0.1:8080", typedFetchMock);

    await expect(client.listDevices("session-1")).resolves.toEqual({
      ok: true,
      devices: [
        {
          deviceID: "device-1",
          deviceLabel: "Pixel 7",
          createdAt: "2026-03-19T08:00:00.000Z",
          lastSeenAt: "2026-03-20T08:00:00.000Z",
        },
        {
          deviceID: "device-2",
          deviceLabel: "Old tablet",
          createdAt: "2026-03-20T09:00:00.000Z",
          lastSeenAt: "2026-03-20T09:30:00.000Z",
        },
      ],
    });
    expect(typedFetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8080/sync/devices",
      expect.objectContaining({
        method: "GET",
      }),
    );
    const headers = typedFetchMock.mock.calls[0]?.[1]?.headers;
    if (!(headers instanceof Headers)) {
      throw new Error("Expected request headers to be a Headers instance");
    }
    expect(headers.get("Authorization")).toBe("Bearer session-1");
  });

  it("rejects a device list payload with malformed entries", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          devices: [{ device_id: "device-1" }],
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;

    const client = createSyncAPIClient("http://127.0.0.1:8080", typedFetchMock);

    await expect(client.listDevices("session-1")).resolves.toEqual({
      ok: false,
      errorCode: "invalid_response",
    });
  });

  it("removes a device through the account-scoped path and maps device_not_found", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "removed" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "device_not_found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;

    const client = createSyncAPIClient("http://127.0.0.1:8080", typedFetchMock);

    await expect(
      client.removeDevice("session-1", { deviceID: "device-2" }),
    ).resolves.toEqual({ ok: true });
    await expect(
      client.removeDevice("session-1", { deviceID: "device-9" }),
    ).resolves.toEqual({
      ok: false,
      errorCode: "device_not_found",
    });
    expect(typedFetchMock).toHaveBeenNthCalledWith(
      1,
      "http://127.0.0.1:8080/sync/devices/device-2",
      expect.objectContaining({
        method: "DELETE",
      }),
    );
    const headers = typedFetchMock.mock.calls[0]?.[1]?.headers;
    if (!(headers instanceof Headers)) {
      throw new Error("Expected request headers to be a Headers instance");
    }
    expect(headers.get("Authorization")).toBe("Bearer session-1");
  });

  it("maps transport failures into stable app error codes", async () => {
    const fetchMock = jest
      .fn()
      .mockRejectedValue(new Error("socket hang up"));
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;

    const client = createSyncAPIClient("http://127.0.0.1:8080", typedFetchMock);

    await expect(
      client.login({ login: "alice@example.com", password: "secret" }),
    ).resolves.toEqual({
      ok: false,
      errorCode: "network_failed",
    });
  });

  it("maps recovery key transport payloads through the snake_case contract", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            algorithm: "xchacha20poly1305",
            kdf: "bip39_seed_hkdf_sha256",
            mnemonic_word_count: 12,
            wrap_nonce_hex: "a".repeat(48),
            wrapped_master_key_hex: "b".repeat(96),
            phrase_fingerprint_hex: "c".repeat(16),
            updated_at: "2026-03-21T10:00:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            algorithm: "xchacha20poly1305",
            kdf: "bip39_seed_hkdf_sha256",
            mnemonic_word_count: 12,
            wrap_nonce_hex: "d".repeat(48),
            wrapped_master_key_hex: "e".repeat(96),
            phrase_fingerprint_hex: "f".repeat(16),
            updated_at: "2026-03-21T10:05:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080", typedFetchMock);

    await expect(client.getRecoveryKey("session-1")).resolves.toEqual({
      ok: true,
      recoveryKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "a".repeat(48),
        wrappedMasterKeyHex: "b".repeat(96),
        phraseFingerprintHex: "c".repeat(16),
      },
    });

    await expect(
      client.putRecoveryKey("session-1", {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "d".repeat(48),
        wrappedMasterKeyHex: "e".repeat(96),
        phraseFingerprintHex: "f".repeat(16),
      }),
    ).resolves.toEqual({
      ok: true,
      recoveryKey: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "d".repeat(48),
        wrappedMasterKeyHex: "e".repeat(96),
        phraseFingerprintHex: "f".repeat(16),
      },
    });

    expect(typedFetchMock).toHaveBeenNthCalledWith(
      1,
      "http://127.0.0.1:8080/sync/recovery-key",
      expect.objectContaining({ method: "GET" }),
    );
    expect(typedFetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonic_word_count: 12,
        wrap_nonce_hex: "d".repeat(48),
        wrapped_master_key_hex: "e".repeat(96),
        phrase_fingerprint_hex: "f".repeat(16),
      }),
    );
  });

  it("surfaces the recovery code that comes back on register", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          session_token: "session-1",
          session_expires_at: "2026-03-21T10:00:00.000Z",
          recovery_code: "abcd1234abcd1234abcd1234abcd1234",
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.register({
      login: "owner@example.com",
      password: "correct horse battery staple",
    });

    expect(result).toEqual({
      ok: true,
      auth: {
        accountID: "account-1",
        sessionToken: "session-1",
        sessionExpiresAt: "2026-03-21T10:00:00.000Z",
        recoveryCode: "abcd1234abcd1234abcd1234abcd1234",
      },
    });
  });

  it("omits recoveryCode from login auth result", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          session_token: "session-1",
          session_expires_at: "2026-03-21T10:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.login({
      login: "owner@example.com",
      password: "correct horse battery staple",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.auth).not.toHaveProperty("recoveryCode");
    }
  });

  it("changes password and forwards bearer token", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "password_changed" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.changePassword("session-1", {
      currentPassword: "old password 12345",
      newPassword: "new password 12345",
    });

    // A server that predates recovery-code rotation sends no code.
    expect(result).toEqual({ ok: true, recoveryCode: null });
    const call = typedFetchMock.mock.calls[0];
    expect(call?.[0]).toBe("http://127.0.0.1:8080/auth/change-password");
    const headers = call?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer session-1");
    expect(call?.[1]?.body).toBe(
      JSON.stringify({
        current_password: "old password 12345",
        new_password: "new password 12345",
      }),
    );
  });

  it("returns the recovery code the server rotated on a password change", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: "password_changed", recovery_code: "ABCD-EFGH-IJKL" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.changePassword("session-1", {
      currentPassword: "old password 12345",
      newPassword: "new password 12345",
      code: "123456",
    });

    expect(result).toEqual({ ok: true, recoveryCode: "ABCD-EFGH-IJKL" });
    expect(typedFetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        current_password: "old password 12345",
        new_password: "new password 12345",
        code: "123456",
      }),
    );
  });

  it("refuses a change-password answer whose recovery code is not a string", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: "password_changed", recovery_code: 42 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    await expect(
      client.changePassword("session-1", {
        currentPassword: "old password 12345",
        newPassword: "new password 12345",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "invalid_response" });
  });

  it("maps change-password error keys", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_current_password" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "weak_new_password" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "new_password_must_differ" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const a = await client.changePassword("session-1", {
      currentPassword: "wrong",
      newPassword: "new password 12345",
    });
    const b = await client.changePassword("session-1", {
      currentPassword: "old password 12345",
      newPassword: "short",
    });
    const c = await client.changePassword("session-1", {
      currentPassword: "same password",
      newPassword: "same password",
    });

    expect(a).toEqual({ ok: false, errorCode: "invalid_current_password" });
    expect(b).toEqual({ ok: false, errorCode: "weak_new_password" });
    expect(c).toEqual({ ok: false, errorCode: "new_password_must_differ" });
  });

  it("forgot-password returns reset token on success", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          reset_token: "reset-token-1",
          reset_token_expires_at: "2026-03-21T11:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.forgotPassword({
      login: "owner@example.com",
      recoveryCode: "abcd1234abcd1234abcd1234abcd1234",
    });

    expect(result).toEqual({
      ok: true,
      result: {
        resetToken: "reset-token-1",
        resetTokenExpiresAt: "2026-03-21T11:00:00.000Z",
      },
    });
    expect(typedFetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        login: "owner@example.com",
        recovery_code: "abcd1234abcd1234abcd1234abcd1234",
      }),
    );
  });

  it("forgot-password maps generic invalid recovery credentials", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "invalid_recovery_credentials" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.forgotPassword({
      login: "ghost@example.com",
      recoveryCode: "00000000000000000000000000000000",
    });

    expect(result).toEqual({
      ok: false,
      errorCode: "invalid_recovery_credentials",
    });
  });

  it("reset-password returns the rotated recovery code", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ recovery_code: "rotated1234rotated1234rotated123" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.resetPassword({
      resetToken: "reset-token-1",
      newPassword: "new password 12345",
    });

    expect(result).toEqual({
      ok: true,
      result: { recoveryCode: "rotated1234rotated1234rotated123" },
    });
  });

  it("reset-password maps invalid_reset_token and weak_new_password", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_reset_token" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "weak_new_password" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const a = await client.resetPassword({
      resetToken: "bad-token",
      newPassword: "new password 12345",
    });
    const b = await client.resetPassword({
      resetToken: "reset-token-1",
      newPassword: "short",
    });

    expect(a).toEqual({ ok: false, errorCode: "invalid_reset_token" });
    expect(b).toEqual({ ok: false, errorCode: "weak_new_password" });
  });

  it("regenerate-recovery-code returns the new code", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ recovery_code: "fresh1234fresh1234fresh1234fresh" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.regenerateRecoveryCode("session-1", {
      currentPassword: "correct password 12345",
    });

    expect(result).toEqual({
      ok: true,
      result: { recoveryCode: "fresh1234fresh1234fresh1234fresh" },
    });
    const call = typedFetchMock.mock.calls[0];
    expect(call?.[0]).toBe(
      "http://127.0.0.1:8080/auth/recovery-code/regenerate",
    );
    const headers = call?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer session-1");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      current_password: "correct password 12345",
    });
  });

  it("regenerate-recovery-code sends the TOTP code in the body", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ recovery_code: "fresh1234fresh1234fresh1234fresh" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    await client.regenerateRecoveryCode("session-1", {
      currentPassword: "correct password 12345",
      code: "123456",
    });

    const call = typedFetchMock.mock.calls[0];
    expect(call?.[0]).toBe(
      "http://127.0.0.1:8080/auth/recovery-code/regenerate",
    );
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      current_password: "correct password 12345",
      code: "123456",
    });
  });

  it("regenerate-recovery-code maps totp_replayed", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "totp_replayed" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.regenerateRecoveryCode("session-1", {
      currentPassword: "correct password 12345",
      code: "123456",
    });

    expect(result).toEqual({ ok: false, errorCode: "totp_replayed" });
  });

  it("regenerate-recovery-code maps invalid_current_password", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "invalid_current_password" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.regenerateRecoveryCode("session-1", {
      currentPassword: "wrong",
    });

    expect(result).toEqual({
      ok: false,
      errorCode: "invalid_current_password",
    });
  });

  it("maps a login response that defers to the TOTP challenge", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          session_token: "",
          session_expires_at: "0001-01-01T00:00:00Z",
          totp_challenge: {
            challenge_id: "challenge-1",
            challenge_expires_at: "2026-05-17T10:05:00.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.login({
      login: "alice@example.com",
      password: "correct horse battery staple",
    });

    expect(result).toEqual({
      ok: true,
      auth: {
        accountID: "account-1",
        sessionToken: "",
        sessionExpiresAt: "0001-01-01T00:00:00Z",
        totpChallenge: {
          challengeID: "challenge-1",
          challengeExpiresAt: "2026-05-17T10:05:00.000Z",
        },
      },
    });
  });

  it("starts a TOTP enrollment and surfaces the secret + provisioning URI", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          secret_base32: "JBSWY3DPEHPK3PXP",
          provisioning_uri:
            "otpauth://totp/ovumcy-sync-community:owner@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ovumcy-sync-community",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.startTOTPEnrollment("session-1", {
      currentPassword: "correct horse battery staple",
    });

    expect(result).toEqual({
      ok: true,
      enrollment: {
        secretBase32: "JBSWY3DPEHPK3PXP",
        provisioningURI:
          "otpauth://totp/ovumcy-sync-community:owner@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ovumcy-sync-community",
      },
    });
    expect(typedFetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8080/auth/totp/enroll",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("maps totp verify status responses", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "totp_enabled" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.verifyTOTPEnrollment("session-1", {
      code: "123456",
    });

    expect(result).toEqual({ ok: true, recoveryCode: null });
  });

  it("returns the rotated recovery code from totp verify", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "totp_enabled",
          recovery_code: "3f9c2a7e1b6d48c0a5e9f3b27d1c6e84",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.verifyTOTPEnrollment("session-1", {
      code: "123456",
    });

    expect(result).toEqual({
      ok: true,
      recoveryCode: "3f9c2a7e1b6d48c0a5e9f3b27d1c6e84",
    });
  });

  it("treats a blank recovery code from totp verify as none", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: "totp_enabled", recovery_code: "   " }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.verifyTOTPEnrollment("session-1", {
      code: "123456",
    });

    expect(result).toEqual({ ok: true, recoveryCode: null });
  });

  it("rejects a non-string recovery code from totp verify as invalid_response", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: "totp_enabled", recovery_code: 42 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.verifyTOTPEnrollment("session-1", {
      code: "123456",
    });

    expect(result).toEqual({ ok: false, errorCode: "invalid_response" });
  });

  it("propagates totp_invalid_code on verify failures", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "totp_invalid_code" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.verifyTOTPEnrollment("session-1", {
      code: "000000",
    });

    expect(result).toEqual({ ok: false, errorCode: "totp_invalid_code" });
  });

  it.each([
    ["verifyTOTPEnrollment", "totp_enrollment_not_started"],
    ["verifyTOTPEnrollment", "totp_enrollment_discarded"],
    ["disableTOTP", "totp_not_enabled"],
  ] as const)(
    "keeps the 409 %s state key %s instead of collapsing it to generic",
    async (method, errorKey) => {
      const fetchMock = jest.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: errorKey }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      );
      const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
      const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

      const result =
        method === "verifyTOTPEnrollment"
          ? await client.verifyTOTPEnrollment("session-1", { code: "123456" })
          : await client.disableTOTP("session-1", {
              currentPassword: "very secure password",
              code: "123456",
            });

      expect(result).toEqual({ ok: false, errorCode: errorKey });
    },
  );

  describe("putRecoveryKey step-up", () => {
    const pkg: WrappedSyncKeyMetadata = {
      algorithm: "xchacha20poly1305",
      kdf: "bip39_seed_hkdf_sha256",
      mnemonicWordCount: 12,
      wrapNonceHex: "d".repeat(48),
      wrappedMasterKeyHex: "e".repeat(96),
      phraseFingerprintHex: "f".repeat(16),
    };

    async function sentBody(stepUp?: { currentPassword: string; code?: string }) {
      const fetchMock = jest.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_current_password" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      );
      const client = createSyncAPIClient(
        "http://127.0.0.1:8080/",
        fetchMock as jest.MockedFunction<typeof fetch>,
      );
      const result = await client.putRecoveryKey("session-1", pkg, stepUp);
      const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
      return {
        result,
        url: fetchMock.mock.calls[0]?.[0] as string,
        body: JSON.parse(init.body as string) as Record<string, unknown>,
      };
    }

    it("maps a managed host's 403 managed_recovery_key_overwrite", async () => {
      const fetchMock = jest.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "managed_recovery_key_overwrite" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }),
      );
      const client = createSyncAPIClient(
        "http://127.0.0.1:8080/",
        fetchMock as jest.MockedFunction<typeof fetch>,
      );

      await expect(client.putRecoveryKey("session-1", pkg)).resolves.toEqual({
        ok: false,
        errorCode: "managed_recovery_key_overwrite",
      });
    });

    it("sends no step-up fields when none is given", async () => {
      const { body, result } = await sentBody();

      expect(body).not.toHaveProperty("current_password");
      expect(body).not.toHaveProperty("code");
      expect(result).toEqual({ ok: false, errorCode: "invalid_current_password" });
    });

    it("sends the password and trimmed code in the body only", async () => {
      const logSpies = (["log", "info", "warn", "error", "debug"] as const).map(
        (level) => jest.spyOn(console, level).mockImplementation(() => {}),
      );
      try {
        const { body, url } = await sentBody({
          currentPassword: "pw-under-test",
          code: " 123456 ",
        });

        expect(body).toMatchObject({ current_password: "pw-under-test", code: "123456" });
        expect(url).not.toContain("pw-under-test");
        expect(url).not.toContain("123456");
        for (const spy of logSpies) {
          expect(spy).not.toHaveBeenCalled();
        }
      } finally {
        logSpies.forEach((spy) => spy.mockRestore());
      }
    });

    it("omits an empty code", async () => {
      const { body } = await sentBody({ currentPassword: "pw", code: "  " });

      expect(body).toHaveProperty("current_password", "pw");
      expect(body).not.toHaveProperty("code");
    });
  });

  it("completes a TOTP challenge and returns a real session", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          session_token: "session-after-totp",
          session_expires_at: "2026-05-18T10:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const result = await client.completeTOTPChallenge({
      challengeID: "challenge-1",
      code: "123456",
    });

    expect(result).toEqual({
      ok: true,
      auth: {
        accountID: "account-1",
        sessionToken: "session-after-totp",
        sessionExpiresAt: "2026-05-18T10:00:00.000Z",
      },
    });
    expect(typedFetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8080/auth/totp/challenge",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("getSession reports the current two-factor state", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ account_id: "a1", login: "u", totp_enabled: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        // Legacy server that omits the field: defaults to disabled.
        new Response(JSON.stringify({ account_id: "a1", login: "u" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    await expect(client.getSession("session-1")).resolves.toEqual({
      ok: true,
      session: { twoFactorEnabled: true },
    });
    await expect(client.getSession("session-1")).resolves.toEqual({
      ok: true,
      session: { twoFactorEnabled: false },
    });
    expect(typedFetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8080/auth/session",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("deletes the self-hosted account with the password in a JSON DELETE /account body and accepts the documented answer", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "account_deleted" }), {
          status: 200,
        }),
      );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    await expect(
      client.deleteAccount("session-1", { currentPassword: "pw-1", code: "  " }),
    ).resolves.toEqual({
      ok: true,
    });
    const call = fetchMock.mock.calls[0];
    expect(call?.[0]).toBe("http://127.0.0.1:8080/account");
    expect(call?.[1]?.method).toBe("DELETE");
    const headers = call?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer session-1");
    expect(headers.get("Content-Type")).toBe("application/json");
    // A blank code is not sent: the server would read it as a wrong code.
    expect(call?.[1]?.body).toBe(JSON.stringify({ current_password: "pw-1" }));
    expect((call?.[1] as RequestInit).redirect).toBe("error");
  });

  it("sends the trimmed TOTP code with the password on account deletion", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "account_deleted" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    await expect(
      client.deleteAccount("session-1", { currentPassword: "pw-1", code: " 123456 " }),
    ).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ current_password: "pw-1", code: "123456" }),
    );
  });

  it("sends only the password on a device removal step-up with a blank code", async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "removed" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080/",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );

    await expect(
      client.removeDevice(
        "session-1",
        { deviceID: "device-2" },
        { currentPassword: "pw-1", code: "  " },
      ),
    ).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("DELETE");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ current_password: "pw-1" }),
    );
  });

  it("maps deleteAccount error keys, including unauthorized and network failure", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockRejectedValueOnce(new Error("offline"));
    const typedFetchMock = fetchMock as jest.MockedFunction<typeof fetch>;
    const client = createSyncAPIClient("http://127.0.0.1:8080/", typedFetchMock);

    const stepUp = { currentPassword: "pw-1" };
    await expect(client.deleteAccount("session-1", stepUp)).resolves.toEqual({
      ok: false,
      errorCode: "unauthorized",
    });
    await expect(client.deleteAccount("session-1", stepUp)).resolves.toEqual({
      ok: false,
      errorCode: "network_failed",
    });
  });

  it.each([
    ["an empty 204", () => new Response(null, { status: 204 })],
    ["an empty 200", () => new Response(null, { status: 200 })],
    [
      "an HTML 200 from a catch-all proxy",
      () =>
        new Response("<html>ok</html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
    ],
    [
      "a 200 with another status key",
      () => new Response(JSON.stringify({ status: "ok" }), { status: 200 }),
    ],
    ["a 200 with a JSON array", () => new Response("[]", { status: 200 })],
    [
      "a 202 with the documented body",
      () =>
        new Response(JSON.stringify({ status: "account_deleted" }), {
          status: 202,
        }),
    ],
  ])("refuses %s as a successful account deletion", async (_name, make) => {
    const fetchMock = jest.fn().mockResolvedValueOnce(make());
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080/",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );

    await expect(
      client.deleteAccount("session-1", { currentPassword: "pw-1" }),
    ).resolves.toEqual({ ok: false, errorCode: "invalid_response" });
  });

  it("refuses an auth answer with an empty or blank session token unless a TOTP challenge rides with it", async () => {
    const answer = (token: string, extra: object = {}) =>
      new Response(
        JSON.stringify({
          account_id: "acct-1",
          session_token: token,
          session_expires_at: "2026-06-01T00:00:00Z",
          ...extra,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(answer(""))
      .mockResolvedValueOnce(answer("   "))
      .mockResolvedValueOnce(
        answer("", {
          totp_challenge: {
            challenge_id: "c1",
            challenge_expires_at: "2026-06-01T00:00:00Z",
          },
        }),
      );
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080/",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );
    const input = { login: "user", password: "pw" };

    await expect(client.login(input)).resolves.toEqual({
      ok: false,
      errorCode: "invalid_response",
    });
    await expect(client.login(input)).resolves.toEqual({
      ok: false,
      errorCode: "invalid_response",
    });
    const challenged = await client.login(input);
    expect(challenged.ok).toBe(true);
  });

  it("sends expected_generation on a blob PUT only when given", async () => {
    const fetchMock = jest.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: "stale_generation" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080/",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );
    const input = {
      schemaVersion: 3,
      generation: 20,
      checksumSHA256: "ab",
      ciphertextBase64: "AA==",
    };

    await expect(
      client.putBlob("session-1", { ...input, expectedGeneration: 10 }),
    ).resolves.toEqual({ ok: false, errorCode: "stale_generation" });
    await client.putBlob("session-1", input);

    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      schema_version: 3,
      generation: 20,
      checksum_sha256: "ab",
      ciphertext_base64: "AA==",
      expected_generation: 10,
    });
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).not.toHaveProperty(
      "expected_generation",
    );
  });

  const REKEY_PACKAGE: WrappedSyncKeyMetadata = {
    algorithm: "xchacha20poly1305",
    kdf: "bip39_seed_hkdf_sha256",
    mnemonicWordCount: 12,
    wrapNonceHex: "a".repeat(48),
    wrappedMasterKeyHex: "b".repeat(96),
    phraseFingerprintHex: "c".repeat(16),
  };
  const REKEY_BLOB = {
    schemaVersion: 3,
    generation: 20,
    checksumSHA256: "d".repeat(64),
    ciphertextBase64: "AA==",
  };

  it("sends the package, the blob and expected_generation in one PUT /sync/rekey", async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          recovery_key: {
            algorithm: "xchacha20poly1305",
            kdf: "bip39_seed_hkdf_sha256",
            mnemonic_word_count: 12,
            wrap_nonce_hex: "a".repeat(48),
            wrapped_master_key_hex: "b".repeat(96),
            phrase_fingerprint_hex: "c".repeat(16),
            updated_at: "2026-03-21T10:00:00.000Z",
          },
          blob: {
            schema_version: 3,
            generation: 20,
            checksum_sha256: "d".repeat(64),
            ciphertext_base64: "AA==",
            ciphertext_size: 1,
            updated_at: "2026-03-21T10:00:01.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080/",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );

    const result = await client.rekey(
      "session-1",
      { recoveryKey: REKEY_PACKAGE, blob: REKEY_BLOB, expectedGeneration: 0 },
      { currentPassword: "pw", code: " 123456 " },
    );

    expect(result).toEqual({
      ok: true,
      blob: {
        schemaVersion: 3,
        generation: 20,
        checksumSHA256: "d".repeat(64),
        ciphertextBase64: "AA==",
        ciphertextSize: 1,
        updatedAt: "2026-03-21T10:00:01.000Z",
      },
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("http://127.0.0.1:8080/sync/rekey");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(init?.body as string)).toEqual({
      recovery_key: {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonic_word_count: 12,
        wrap_nonce_hex: "a".repeat(48),
        wrapped_master_key_hex: "b".repeat(96),
        phrase_fingerprint_hex: "c".repeat(16),
      },
      blob: {
        schema_version: 3,
        generation: 20,
        checksum_sha256: "d".repeat(64),
        ciphertext_base64: "AA==",
      },
      expected_generation: 0,
      current_password: "pw",
      code: "123456",
    });
  });

  it("sends no step-up fields on a rekey without one and maps its refusals", async () => {
    const fetchMock = jest.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: "stale_generation" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );

    await expect(
      client.rekey("session-1", {
        recoveryKey: REKEY_PACKAGE,
        blob: REKEY_BLOB,
        expectedGeneration: 7,
      }),
    ).resolves.toEqual({ ok: false, errorCode: "stale_generation" });
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(body.expected_generation).toBe(7);
    expect(body).not.toHaveProperty("current_password");
    expect(body).not.toHaveProperty("code");
  });

  it("keeps a regeneration's 409 recovery_code_changed as its own code", async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "recovery_code_changed" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );

    await expect(
      client.regenerateRecoveryCode("session-1", { currentPassword: "current password" }),
    ).resolves.toEqual({ ok: false, errorCode: "recovery_code_changed" });
  });

  it("keeps a rekey's 409 recovery_key_conflict as its own code", async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "recovery_key_conflict" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );

    await expect(
      client.rekey("session-1", {
        recoveryKey: REKEY_PACKAGE,
        blob: REKEY_BLOB,
        expectedGeneration: 7,
      }),
    ).resolves.toEqual({ ok: false, errorCode: "recovery_key_conflict" });
  });

  it("refuses a rekey answer without the stored blob as invalid_response", async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ recovery_key: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );

    await expect(
      client.rekey("session-1", {
        recoveryKey: REKEY_PACKAGE,
        blob: REKEY_BLOB,
        expectedGeneration: 0,
      }),
    ).resolves.toEqual({ ok: false, errorCode: "invalid_response" });
  });

  it.each([
    ["atomic_rekey", "atomicRekey"],
    ["blob_create_if_absent", "blobCreateIfAbsent"],
  ] as const)("reports %s only when the capability document says true", async (wire, field) => {
    const document = {
      mode: "self_hosted",
      sync_enabled: true,
      recovery_supported: true,
      push_supported: false,
      portal_supported: false,
      advanced_cloud_insights: false,
      max_devices: 5,
      max_blob_bytes: 1024,
    };
    const respond = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(respond({ ...document, [wire]: true }))
      .mockResolvedValueOnce(respond({ ...document, [wire]: false }))
      .mockResolvedValueOnce(respond({ ...document, [wire]: "yes" }));
    const client = createSyncAPIClient(
      "http://127.0.0.1:8080",
      fetchMock as jest.MockedFunction<typeof fetch>,
    );

    const offered = await client.getCapabilities("session-1");
    const declined = await client.getCapabilities("session-1");
    const malformed = await client.getCapabilities("session-1");

    expect(offered.ok && offered.capabilities[field]).toBe(true);
    expect(declined.ok && declined.capabilities).not.toHaveProperty(field);
    expect(malformed).toEqual({ ok: false, errorCode: "invalid_response" });
  });

  it.each([
    ["a list", { protocol_versions: [1, 2] }, [1, 2]],
    ["none, as an older server", {}, undefined],
    ["an unusable list", { protocol_versions: [1, "2"] }, undefined],
    ["no list at all", { protocol_versions: 2 }, undefined],
  ])("reads the protocols of a server that names %s", async (_, named, protocolVersions) => {
    const body = {
      mode: "self_hosted",
      sync_enabled: true,
      recovery_supported: true,
      push_supported: false,
      portal_supported: false,
      advanced_cloud_insights: false,
      max_devices: 5,
      max_blob_bytes: 1024,
      ...named,
    };
    const answer = new Response(JSON.stringify(body), { status: 200 });
    const client = createSyncAPIClient("http://127.0.0.1:8080", async () => answer);

    const result = await client.getCapabilities("session-1");
    expect(result.ok && result.capabilities.protocolVersions).toEqual(protocolVersions);
  });

  describe("response size bound", () => {
    const CAP = 64 << 20;
    const capabilitiesBody = JSON.stringify({
      mode: "self_hosted",
      sync_enabled: true,
      recovery_supported: true,
      push_supported: false,
      portal_supported: false,
      advanced_cloud_insights: false,
      max_devices: 3,
      max_blob_bytes: 1024,
    });

    it("refuses a response whose Content-Length exceeds the cap without reading the body", async () => {
      const response = new Response(capabilitiesBody, {
        status: 200,
        headers: { "Content-Length": String(CAP + 1) },
      });
      const textSpy = jest.spyOn(response, "text");
      const client = createSyncAPIClient(
        "https://sync.ovumcy.cloud",
        jest.fn().mockResolvedValue(response) as unknown as typeof fetch,
      );

      await expect(client.getCapabilities("session-1")).resolves.toEqual({
        ok: false,
        errorCode: "network_failed",
      });
      expect(textSpy).not.toHaveBeenCalled();
    });

    it("refuses an over-cap body that declares no Content-Length", async () => {
      const chunk = new Uint8Array(1 << 20);
      let sent = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          sent += 1;
          controller.enqueue(chunk);
        },
      });
      let signal: AbortSignal | undefined;
      const client = createSyncAPIClient(
        "https://sync.ovumcy.cloud",
        jest.fn(async (_url: string, init: RequestInit) => {
          signal = init.signal ?? undefined;
          return new Response(body, { status: 200 });
        }) as unknown as typeof fetch,
      );

      await expect(client.getCapabilities("session-1")).resolves.toEqual({
        ok: false,
        errorCode: "network_failed",
      });
      expect(signal?.aborted).toBe(true);
      expect(sent).toBeLessThanOrEqual((CAP >> 20) + 2);
    });

    it("still parses a body within the cap", async () => {
      const client = createSyncAPIClient(
        "https://sync.ovumcy.cloud",
        jest
          .fn()
          .mockResolvedValue(
            new Response(capabilitiesBody, { status: 200 }),
          ) as unknown as typeof fetch,
      );

      const result = await client.getCapabilities("session-1");
      expect(result.ok).toBe(true);
    });
  });
});
