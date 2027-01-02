import { acceptedPassword } from "../test/accepted-password";
import {
  answerFirstSteps,
  createOpaqueServer,
  PASSWORD,
  TICKET,
  type OpaqueServer,
} from "../test/opaque-server";
import {
  createSyncAPIClient,
  SYNC_BLOB_TRANSFER_TIMEOUT_MS,
  SYNC_REQUEST_TIMEOUT_MS,
  type SyncAPIClient,
} from "./sync-api-client";

// The thirteen requests that prove or set a password, over the real proof and a server's
// half that checks it.

jest.mock("expo-crypto", () => ({
  getRandomBytes: (length: number) =>
    jest.requireActual<typeof import("@noble/hashes/utils.js")>("@noble/hashes/utils.js").randomBytes(length),
}));
const mockScrypt = jest.fn();
jest.mock("../security/platform-scrypt", () => ({
  scryptBytes: (input: Uint8Array) => mockScrypt(input),
}));

const BASE_URL = "https://sync.example.test";
const SESSION = "session-of-anna";
const NEW_PASSWORD = acceptedPassword("eight amber harbours");

const recoveryKey = {
  algorithm: "xchacha20poly1305",
  kdf: "bip39_seed_hkdf_sha256",
  mnemonicWordCount: 12,
  wrapNonceHex: "aa",
  wrappedMasterKeyHex: "bb",
  phraseFingerprintHex: "cc",
} as const;
const rawRecoveryKey = {
  algorithm: "xchacha20poly1305",
  kdf: "bip39_seed_hkdf_sha256",
  mnemonic_word_count: 12,
  wrap_nonce_hex: "aa",
  wrapped_master_key_hex: "bb",
  phrase_fingerprint_hex: "cc",
};
const blob = { schemaVersion: 6, generation: 3, checksumSHA256: "dd", ciphertextBase64: "AAAA" };
const rawBlob = {
  schema_version: 6,
  generation: 3,
  checksum_sha256: "dd",
  ciphertext_base64: "AAAA",
};
const storedBlob = { ...rawBlob, ciphertext_size: 3, updated_at: "2027-01-01T00:00:00Z" };
const signedIn = {
  account_id: "account",
  session_token: "token",
  session_expires_at: "2027-02-01T00:00:00Z",
};
const stepUp = (currentPassword = PASSWORD) => ({ currentPassword, code: " 123456 " });
const RECORD = expect.stringMatching(/^[A-Za-z0-9+/]{172}$/) as string;

type Case = {
  call: (client: SyncAPIClient, password?: string) => Promise<unknown>;
  /** The first step; a proof adds its server name and its message. */
  first: Record<string, string>;
  action: [method: string, path: string, body: Record<string, unknown>];
  session?: false;
  target?: string;
  answer: Record<string, unknown>;
  /** Whether it starts again by itself after `proof_expired`. */
  restarts: boolean;
};

const PROOFS: Record<string, Case> = {
  login: {
    call: (c, password = PASSWORD) => c.login({ login: "anna", password, deviceID: "phone-1" }),
    first: { purpose: "sign-in", login: "anna", device_id: "phone-1" },
    action: ["POST", "/auth/login", { login: "anna" }],
    session: false,
    answer: signedIn,
    restarts: true,
  },
  changePassword: {
    call: (c, password) =>
      c.changePassword(SESSION, { ...stepUp(password), newPassword: NEW_PASSWORD }),
    first: { purpose: "change-password", registration_request: expect.any(String) as string },
    action: [
      "POST",
      "/auth/change-password",
      { registration_record: RECORD, code: "123456" },
    ],
    answer: { status: "password_changed", recovery_code: "new" },
    restarts: false,
  },
  cancelPendingPasswordReset: {
    call: (c, password) => c.cancelPendingPasswordReset(SESSION, stepUp(password)),
    first: { purpose: "cancel-reset" },
    action: ["DELETE", "/account/pending-reset", { code: "123456" }],
    answer: { recovery_code: "new" },
    restarts: false,
  },
  regenerateRecoveryCode: {
    call: (c, password) => c.regenerateRecoveryCode(SESSION, stepUp(password)),
    first: { purpose: "recovery-code" },
    action: ["POST", "/auth/recovery-code/regenerate", { code: "123456" }],
    answer: { recovery_code: "new" },
    restarts: true,
  },
  startTOTPEnrollment: {
    call: (c, password = PASSWORD) =>
      c.startTOTPEnrollment(SESSION, { currentPassword: password }),
    first: { purpose: "totp-enroll" },
    action: ["POST", "/auth/totp/enroll", {}],
    answer: { secret_base32: "AAAA", provisioning_uri: "otpauth://totp/x" },
    restarts: true,
  },
  disableTOTP: {
    call: (c, password) => c.disableTOTP(SESSION, stepUp(password)),
    first: { purpose: "totp-disable" },
    action: ["POST", "/auth/totp/disable", { code: "123456" }],
    answer: { status: "disabled" },
    restarts: true,
  },
  deleteAccount: {
    call: (c, password) => c.deleteAccount(SESSION, stepUp(password)),
    first: { purpose: "delete-account" },
    action: ["DELETE", "/account", { code: "123456" }],
    answer: { status: "account_deleted" },
    restarts: false,
  },
  removeDevice: {
    call: (c, password) => c.removeDevice(SESSION, { deviceID: "tablet 2" }, stepUp(password)),
    first: { purpose: "remove-device" },
    action: ["DELETE", "/sync/devices/tablet%202", { code: "123456" }],
    target: "tablet 2",
    answer: { status: "removed" },
    restarts: true,
  },
  putRecoveryKey: {
    call: (c, password) => c.putRecoveryKey(SESSION, recoveryKey, stepUp(password)),
    first: { purpose: "recovery-key" },
    action: ["PUT", "/sync/recovery-key", { ...rawRecoveryKey, code: "123456" }],
    answer: { ...rawRecoveryKey, updated_at: "2027-01-01T00:00:00Z" },
    restarts: true,
  },
  rekey: {
    call: (c, password) =>
      c.rekey(SESSION, { recoveryKey, blob, expectedGeneration: 2 }, stepUp(password)),
    first: { purpose: "rekey" },
    action: [
      "PUT",
      "/sync/rekey",
      { recovery_key: rawRecoveryKey, blob: rawBlob, expected_generation: 2, code: "123456" },
    ],
    answer: {
      recovery_key: { ...rawRecoveryKey, updated_at: "2027-01-01T00:00:00Z" },
      blob: storedBlob,
    },
    restarts: true,
  },
  writeState: {
    call: (c, password) =>
      c.writeState(SESSION, {
        operation: "start_over",
        entries: [{ body: "AA==", sig: "00" }],
        deliveries: [],
        recoveryPackage: null,
        blob: null,
        expectedEntry: null,
        replaced: null,
        authorization: stepUp(password),
      }),
    first: { purpose: "state-write" },
    action: [
      "POST",
      "/sync/state",
      {
        operation: "start_over",
        entries: [{ body: "AA==", sig: "00" }],
        deliveries: [],
        recovery_package: null,
        blob: null,
        expected_registry_hash: null,
        expected_generation: 0,
        code: "123456",
      },
    ],
    answer: { newest: { seq: 0, entry_hash: "00" }, generation: 0 },
    restarts: true,
  },
};

const RECORDS: Record<string, Case> = {
  register: {
    call: (c) => c.register({ login: "anna", password: NEW_PASSWORD }),
    first: { login: "anna" },
    action: ["POST", "/auth/register", { login: "anna", ticket: TICKET, registration_record: RECORD }],
    session: false,
    answer: signedIn,
    restarts: false,
  },
  resetPassword: {
    call: (c) =>
      c.resetPassword({ resetToken: "reset", newPassword: NEW_PASSWORD, code: "123456" }),
    first: { reset_token: "reset" },
    action: [
      "POST",
      "/auth/reset-password",
      { reset_token: "reset", ticket: TICKET, registration_record: RECORD, code: "123456" },
    ],
    session: false,
    answer: { recovery_code: "new" },
    restarts: false,
  },
};

const REQUESTS = { ...PROOFS, ...RECORDS };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const refusal = (error: string, status: number) => () => json({ error }, status);

/** A client of a server that answers each action with `answers` in turn. */
function connect(answers: (() => Response)[], baseURL = BASE_URL) {
  const server: OpaqueServer = createOpaqueServer();
  const sent: { url: string; init: RequestInit }[] = [];
  const withProofs = answerFirstSteps(async () => (answers.shift() ?? (() => json({})))(), server);
  const client = createSyncAPIClient(baseURL, async (url, init) => {
    sent.push({ url, init });
    return withProofs(url, init);
  });
  return { client, server, sent };
}

beforeEach(() => {
  const { stretchForTest } = jest.requireActual<typeof import("../test/opaque-server")>(
    "../test/opaque-server",
  );
  mockScrypt.mockReset().mockImplementation(stretchForTest);
});

describe.each(Object.entries(REQUESTS))("%s", (name, test) => {
  const isProof = name in PROOFS;

  it("sends a first step and the action, and the password in neither", async () => {
    const { client, server, sent } = connect([() => json(test.answer)]);
    server.target = test.target ?? "";
    expect(await test.call(client)).toMatchObject({ ok: true });

    expect(sent.map(({ url }) => url)).toEqual([
      `${BASE_URL}/auth/opaque/${isProof ? "start" : "register"}`,
      `${BASE_URL}${test.action[1]}`,
    ]);
    const [first, action] = sent.map(({ init }) => ({
      method: init.method,
      headers: new Headers(init.headers),
      body: JSON.parse(String(init.body)) as unknown,
    }));
    expect(first!.body).toEqual({
      ...test.first,
      ...(isProof
        ? { server_name: "sync.example.test", ke1: expect.any(String) }
        : { registration_request: expect.any(String) }),
    });
    expect([action!.method, action!.body]).toEqual([test.action[0], test.action[2]]);
    for (const { headers } of [first!, action!]) {
      expect(headers.get("Authorization")).toBe(
        test.session === false ? null : `Bearer ${SESSION}`,
      );
      expect(headers.get("Content-Type")).toBe("application/json");
    }
    expect(first!.headers.has("Ovumcy-Proof")).toBe(false);
    // The server's half compares the proof with the bytes that arrived.
    expect(action!.headers.has("Ovumcy-Proof")).toBe(isProof);
    expect(server.accepted).toEqual(isProof ? [true] : []);

    const everything = JSON.stringify(
      sent.map(({ url, init }) => [decodeURIComponent(url), [...new Headers(init.headers)], init.body]),
    );
    for (const password of [PASSWORD, NEW_PASSWORD]) {
      expect(everything).not.toContain(password);
      expect(everything).not.toContain(Buffer.from(password).toString("base64"));
    }
  });

  it("asks for a newer server when the route is missing, and sends nothing else", async () => {
    const sent: string[] = [];
    const client = createSyncAPIClient(BASE_URL, async (url) => {
      sent.push(url);
      return json({ error: "not_found" }, 404);
    });
    expect(await test.call(client)).toEqual({
      ok: false,
      errorCode: "server_update_required",
      notSent: true,
    });
    expect(sent).toHaveLength(1);
  });

  it("says that nothing was sent when the first step gets no answer", async () => {
    const fetch = jest.fn().mockRejectedValue(new Error("offline"));
    expect(await test.call(createSyncAPIClient(BASE_URL, fetch))).toEqual({
      ok: false,
      errorCode: "network_failed",
      notSent: true,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not claim that after the answer to the action was lost, and does not repeat it", async () => {
    const lost = () => {
      throw new Error("connection reset");
    };
    const { client, sent } = connect([lost]);
    expect(await test.call(client)).toEqual({ ok: false, errorCode: "network_failed" });
    expect(sent).toHaveLength(2);
  });

  it.each([
    ["proof_used", 409, "proof_used"],
    ["invalid_credentials", 401, "proof_refused"],
    ["invalid_current_password", 401, "proof_refused"],
    ["invalid_proof", 400, "generic"],
    ["unauthorized", 401, "unauthorized"],
  ])("reads %s from the action", async (key, status, errorCode) => {
    const { client, sent } = connect([refusal(key, status)]);
    expect(await test.call(client)).toEqual({ ok: false, errorCode });
    expect(sent).toHaveLength(2);
  });

  it(`${test.restarts ? "starts once more" : "does not start again"} after proof_expired`, async () => {
    const expired = refusal("proof_expired", 409);
    const { client, sent } = connect([expired, expired]);
    expect(await test.call(client)).toEqual({ ok: false, errorCode: "proof_expired" });
    expect(sent).toHaveLength(test.restarts ? 4 : 2);
  });

  it("names the wait that the first step asks for", async () => {
    const fetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "rate_limited" }), {
        status: 429,
        headers: { "Retry-After": "90" },
      }),
    );
    expect(await test.call(createSyncAPIClient(BASE_URL, fetch))).toEqual({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 90,
      notSent: true,
    });
  });

  it("does not blame the password when the phone cannot stretch it", async () => {
    const { ScryptError } = jest.requireActual<typeof import("../security/scrypt-error")>(
      "../security/scrypt-error",
    );
    mockScrypt.mockRejectedValue(new ScryptError("insufficient-memory"));
    const { client, sent } = connect([]);
    expect(await test.call(client)).toEqual({
      ok: false,
      errorCode: "stretching_unavailable",
      notSent: true,
    });
    expect(sent).toHaveLength(1);
  });
});

describe.each(Object.entries(PROOFS))("%s", (name, test) => {
  it("finds a wrong password on the phone and does not send the action", async () => {
    const { client, sent } = connect([]);
    expect(await test.call(client, "another quiet lantern")).toEqual({
      ok: false,
      errorCode: name === "login" ? "invalid_credentials" : "invalid_current_password",
      notSent: true,
    });
    expect(sent).toHaveLength(1);
  });

  it.each([
    ["password_reset_required", 409],
    ["server_name_not_allowed", 403],
  ])("passes %s of the first step on", async (key, status) => {
    const fetch = jest.fn().mockResolvedValue(json({ error: key }, status));
    expect(await test.call(createSyncAPIClient(BASE_URL, fetch))).toEqual({
      ok: false,
      errorCode: key,
      notSent: true,
    });
  });
});

it.each(["login", "changePassword", "regenerateRecoveryCode", "resetPassword"])(
  "%s takes an answer that it cannot read neither for a refusal nor for a success",
  async (name) => {
    const { client, sent } = connect([() => new Response("<html>", { status: 200 })]);
    expect(await REQUESTS[name]!.call(client)).toEqual({ ok: false, errorCode: "invalid_response" });
    expect(sent).toHaveLength(2);
  },
);

describe("the two requests of one proof", () => {
  it("go to the same address, and the proof names its host", async () => {
    const { client, sent } = connect([() => json(signedIn)], "https://SYNC.example.test:8443/");
    await client.login({ login: "anna", password: PASSWORD });
    expect(sent.map(({ url }) => new URL(url).origin)).toEqual([
      "https://sync.example.test:8443",
      "https://sync.example.test:8443",
    ]);
    expect(JSON.parse(String(sent[0]!.init.body))).toMatchObject({
      server_name: "sync.example.test",
    });
  });

  it("names no device where none is given", async () => {
    const { client, sent } = connect([() => json(signedIn)]);
    await client.login({ login: "anna", password: PASSWORD });
    expect(JSON.parse(String(sent[0]!.init.body))).not.toHaveProperty("device_id");
  });
});

describe("an action without a password", () => {
  it.each<[string, (client: SyncAPIClient) => Promise<unknown>, unknown]>([
    ["removeDevice", (c) => c.removeDevice(SESSION, { deviceID: "d" }), undefined],
    ["putRecoveryKey", (c) => c.putRecoveryKey(SESSION, recoveryKey), rawRecoveryKey],
  ])("%s goes out at once and without a proof", async (_, call, body) => {
    const { client, sent } = connect([() => json({ status: "ok" })]);
    await call(client);
    expect(sent).toHaveLength(1);
    const { init } = sent[0]!;
    expect(new Headers(init.headers).has("Ovumcy-Proof")).toBe(false);
    expect(init.body === undefined ? undefined : JSON.parse(String(init.body))).toEqual(body);
  });

  it("keeps the meaning of a refusal that asks for one", async () => {
    const { client } = connect([refusal("invalid_current_password", 401)]);
    expect(await client.removeDevice(SESSION, { deviceID: "d" })).toEqual({
      ok: false,
      errorCode: "invalid_current_password",
    });
  });
});

describe("a caller that gives up", () => {
  it.each<[string, (client: SyncAPIClient, signal: AbortSignal) => Promise<unknown>]>([
    ["deleteAccount", (c, signal) => c.deleteAccount(SESSION, stepUp(), { signal })],
    [
      "removeDevice",
      (c, signal) => c.removeDevice(SESSION, { deviceID: "d" }, stepUp(), { signal }),
    ],
  ])("has no %s sent", async (_, call) => {
    const closed = new AbortController();
    const { client, server, sent } = connect([]);
    const answerFirst = server.changeFirst;
    server.changeFirst = (answer) => {
      closed.abort();
      return answerFirst(answer);
    };
    expect(await call(client, closed.signal)).toEqual({
      ok: false,
      errorCode: "cancelled",
      notSent: true,
    });
    expect(sent).toHaveLength(1);
  });
});

describe("a screen that closes during the first step", () => {
  const { login: _login, ...ofAccount } = PROOFS;
  it.each(Object.entries({ ...ofAccount, resetPassword: RECORDS.resetPassword! }))(
    "has no %s sent",
    async (_, { call }) => {
      const closed = new AbortController();
      const server = createOpaqueServer();
      const answerFirst = server.changeFirst;
      server.changeFirst = (answer) => {
        closed.abort();
        return answerFirst(answer);
      };
      const fetch = answerFirstSteps(async () => new Response("{}"), server);
      const client = createSyncAPIClient(BASE_URL, fetch, closed.signal);
      expect(await call(client)).toEqual({ ok: false, errorCode: "cancelled", notSent: true });
      expect(server.paths()).toHaveLength(1);
    },
  );
});

describe("the deadline of a large action", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it.each(["rekey", "writeState"])("%s has the time of a backup, not of its first step", async (name) => {
    const server = createOpaqueServer();
    const withProofs = answerFirstSteps(() => new Promise<never>(() => undefined), server);
    const sent: string[] = [];
    const client = createSyncAPIClient(BASE_URL, (url, init) => {
      sent.push(url);
      return withProofs(url, init);
    });
    let settled = false;
    const pending = REQUESTS[name]!.call(client).then((result) => {
      settled = true;
      return result;
    });
    while (sent.length < 2) await jest.advanceTimersByTimeAsync(1);
    await jest.advanceTimersByTimeAsync(SYNC_REQUEST_TIMEOUT_MS + 1000);
    expect(settled).toBe(false);
    await jest.advanceTimersByTimeAsync(SYNC_BLOB_TRANSFER_TIMEOUT_MS);
    expect(await pending).toEqual({ ok: false, errorCode: "network_failed" });
  });
});
