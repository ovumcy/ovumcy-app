import { createManagedCloudAPIClient } from "./managed-cloud-api-client";
import { createSyncAPIClient } from "./sync-api-client";

const CODE = "rotated1234rotated1234rotated123";
const EFFECTIVE_AT = "2026-12-24T10:00:00Z";

function answering(status: number, body: unknown) {
  return jest.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

const managed = (fetch: jest.Mock) =>
  createManagedCloudAPIClient(
    "https://managed.example",
    fetch as unknown as typeof globalThis.fetch,
  );
const selfHosted = (fetch: jest.Mock) =>
  createSyncAPIClient(
    "http://127.0.0.1:8080",
    fetch as unknown as typeof globalThis.fetch,
  );

const sentBody = (fetch: jest.Mock) =>
  JSON.parse(fetch.mock.calls[0]?.[1]?.body as string);

describe.each([
  ["Ovumcy Cloud", managed],
  ["self-hosted", selfHosted],
] as const)("held password reset on the wire (%s)", (_label, create) => {
  const reset = (body: unknown, code?: string) => {
    const fetch = answering(200, body);
    return {
      fetch,
      result: create(fetch).resetPassword({
        resetToken: "reset-token-1",
        newPassword: "new password 12345",
        ...(code === undefined ? {} : { code }),
      }),
    };
  };

  it("sends no code field unless one was given", async () => {
    const without = reset({ recovery_code: CODE });
    await without.result;
    expect(sentBody(without.fetch)).toEqual({
      reset_token: "reset-token-1",
      new_password: "new password 12345",
    });

    const withCode = reset({ recovery_code: CODE }, "123456");
    await withCode.result;
    expect(sentBody(withCode.fetch)).toEqual({
      reset_token: "reset-token-1",
      new_password: "new password 12345",
      code: "123456",
    });
  });

  it.each([
    ["no state from an older server", {}, undefined],
    ["completed", { reset_state: "completed" }, undefined],
    [
      "pending with a time",
      { reset_state: "pending", effective_at: EFFECTIVE_AT },
      { effectiveAt: EFFECTIVE_AT },
    ],
    ["pending without a time", { reset_state: "pending" }, { effectiveAt: null }],
    [
      "pending with an unreadable time",
      { reset_state: "pending", effective_at: "soon" },
      { effectiveAt: null },
    ],
    [
      "a state this version does not know",
      { reset_state: "queued" },
      { effectiveAt: null },
    ],
    ["a malformed state", { reset_state: 1 }, { effectiveAt: null }],
  ])("keeps the recovery code and reads %s", async (_case, state, pending) => {
    await expect(
      reset({ recovery_code: CODE, ...state }).result,
    ).resolves.toEqual({
      ok: true,
      result: { recoveryCode: CODE, ...(pending ? { pending } : {}) },
    });
  });

  it.each([
    [true, true],
    [false, undefined],
    [undefined, undefined],
  ])("reads totp_required_for_immediate_reset %s", async (sent, read) => {
    const fetch = answering(200, {
      reset_token: "reset-token-1",
      reset_token_expires_at: "2026-12-22T10:15:00Z",
      ...(sent === undefined ? {} : { totp_required_for_immediate_reset: sent }),
    });
    const result = await create(fetch).forgotPassword({
      login: "a3f9-0c12-77be-4d01",
      recoveryCode: CODE,
    });
    expect(result.ok && result.result.totpRequiredForImmediateReset).toBe(read);
  });

  it("maps a refused cancel to its error", async () => {
    for (const [status, error] of [
      [401, "invalid_current_password"],
      [404, "no_pending_password_reset"],
    ] as const) {
      await expect(
        create(answering(status, { error })).cancelPendingPasswordReset(
          "session-1",
          { currentPassword: "current password", code: "123456" },
        ),
      ).resolves.toEqual({ ok: false, errorCode: error });
    }
  });
});

describe("cancelling a held reset on the wire", () => {
  it("sends only the password to Ovumcy Cloud", async () => {
    const fetch = answering(200, { status: "pending_reset_cancelled" });
    await expect(
      managed(fetch).cancelPendingPasswordReset("session-1", {
        currentPassword: "current password",
      }),
    ).resolves.toEqual({ ok: true });
    expect(fetch.mock.calls[0]?.[0]).toBe(
      "https://managed.example/account/pending-reset",
    );
    expect(fetch.mock.calls[0]?.[1]?.method).toBe("DELETE");
    expect(sentBody(fetch)).toEqual({ current_password: "current password" });
  });

  it("does not take another status from Ovumcy Cloud for a cancel", async () => {
    await expect(
      managed(answering(200, { status: "ok" })).cancelPendingPasswordReset(
        "session-1",
        { currentPassword: "current password" },
      ),
    ).resolves.toEqual({ ok: false, errorCode: "invalid_response" });
  });

  it("does not take a blank recovery code from a self-hosted server", async () => {
    await expect(
      selfHosted(
        answering(200, { status: "pending_reset_cancelled", recovery_code: "" }),
      ).cancelPendingPasswordReset("session-1", {
        currentPassword: "current password",
        code: "123456",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "invalid_response" });
  });

  it("sends password and code to a self-hosted server and returns the new recovery code", async () => {
    const fetch = answering(200, {
      status: "pending_reset_cancelled",
      recovery_code: CODE,
    });
    await expect(
      selfHosted(fetch).cancelPendingPasswordReset("session-1", {
        currentPassword: "current password",
        code: "123456",
      }),
    ).resolves.toEqual({ ok: true, recoveryCode: CODE });
    expect(fetch.mock.calls[0]?.[0]).toBe(
      "http://127.0.0.1:8080/account/pending-reset",
    );
    expect(fetch.mock.calls[0]?.[1]?.method).toBe("DELETE");
    expect(sentBody(fetch)).toEqual({
      current_password: "current password",
      code: "123456",
    });
  });
});

describe("the held reset a self-hosted session answer reports", () => {
  it.each([
    [{}, undefined],
    [
      { pending_password_reset_effective_at: EFFECTIVE_AT },
      { effectiveAt: EFFECTIVE_AT },
    ],
    [{ pending_password_reset_effective_at: "soon" }, { effectiveAt: null }],
  ])("reads %j", async (fields, pending) => {
    const result = await selfHosted(
      answering(200, {
        account_id: "account-1",
        login: "owner",
        totp_enabled: true,
        ...fields,
      }),
    ).getSession("session-1");
    expect(result).toMatchObject({ ok: true });
    expect(JSON.stringify(result).includes("pendingPasswordReset")).toBe(
      pending !== undefined,
    );
    if (pending) {
      expect(JSON.stringify(result)).toContain(
        `"pendingPasswordReset":${JSON.stringify(pending)}`,
      );
    }
  });
});
