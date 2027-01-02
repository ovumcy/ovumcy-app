import { createSyncSecretsRecord } from "../security/sync-crypto";
import { acceptedPassword } from "../test/accepted-password";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import {
  answerFirstSteps,
  createCloudOpaqueServer,
  DRAWN_ACCOUNT_ID,
  PASSWORD,
  TICKET,
} from "../test/opaque-server";
import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIClient,
} from "./managed-cloud-api-client";
import { callWithManagedSession } from "./managed-session-call";
import { resetManagedSessionRefreshStateForTests } from "./managed-session-refresh-service";

// The twelve requests that prove or set a password of an Ovumcy Cloud account, over the
// real proof and a server's half that checks it.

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

const BASE_URL = "https://cloud.example.test";
const SESSION = "session-1";
const NEW_PASSWORD = acceptedPassword("eight amber harbours");
const RECORD = expect.stringMatching(/^[A-Za-z0-9+/]{172}$/) as string;
const NOW = new Date("2027-01-02T08:00:00.000Z");

const signedIn = {
  account_id: "account",
  login: DRAWN_ACCOUNT_ID,
  session_token: "session-2",
  session_expires_at: "2027-02-01T00:00:00Z",
  sync_entitlement: {
    sync_allowed: true,
    source: "trial",
    updated_at: "2027-01-01T00:00:00Z",
    effective_at: "2027-01-01T00:00:00Z",
    explanation: "",
  },
  refresh_token: "refresh-2",
  refresh_token_expires_at: "2027-03-01T00:00:00Z",
};
const recoveryKeyPackage = {
  algorithm: "xchacha20poly1305",
  kdf: "bip39_seed_hkdf_sha256",
  mnemonicWordCount: 12,
  wrapNonceHex: "aa",
  wrappedMasterKeyHex: "bb",
  phraseFingerprintHex: "cc",
} as const;
const rawRecoveryKeyPackage = {
  algorithm: "xchacha20poly1305",
  kdf: "bip39_seed_hkdf_sha256",
  mnemonic_word_count: 12,
  wrap_nonce_hex: "aa",
  wrapped_master_key_hex: "bb",
  phrase_fingerprint_hex: "cc",
};
const stepUp = (currentPassword = PASSWORD) => ({ currentPassword, code: " 123456 " });

type Case = {
  call: (client: ManagedCloudAPIClient, token: string, password?: string) => Promise<unknown>;
  /** The first step; a proof adds its server name and its message. */
  first: Record<string, unknown>;
  action: [method: string, path: string, body: Record<string, unknown>];
  session?: false;
  answer: Record<string, unknown>;
  /** What may never go out a second time by itself. */
  once: boolean;
};

const PROOFS: Record<string, Case> = {
  login: {
    call: (c, _, password = PASSWORD) => c.login({ login: DRAWN_ACCOUNT_ID, password }),
    first: { purpose: "sign-in", login: DRAWN_ACCOUNT_ID },
    action: ["POST", "/auth/login", { login: DRAWN_ACCOUNT_ID, refresh_supported: true }],
    session: false,
    answer: signedIn,
    once: false,
  },
  changePassword: {
    call: (c, token, currentPassword = PASSWORD) =>
      c.changePassword(token, { currentPassword, newPassword: NEW_PASSWORD }),
    first: { purpose: "change-password", registration_request: expect.any(String) },
    action: ["POST", "/auth/change-password", { registration_record: RECORD }],
    answer: { status: "password_changed" },
    once: true,
  },
  deleteAccount: {
    call: (c, token, password) => c.deleteAccount(token, stepUp(password)),
    first: { purpose: "delete-account" },
    action: ["DELETE", "/account", { code: "123456" }],
    answer: { status: "account_deleted" },
    once: true,
  },
  cancelPendingPasswordReset: {
    call: (c, token, currentPassword = PASSWORD) =>
      c.cancelPendingPasswordReset(token, { currentPassword }),
    first: { purpose: "cancel-reset" },
    action: ["DELETE", "/account/pending-reset", {}],
    answer: { status: "pending_reset_cancelled" },
    once: true,
  },
  regenerateRecoveryCode: {
    call: (c, token, password) => c.regenerateRecoveryCode(token, stepUp(password)),
    first: { purpose: "recovery-code" },
    action: ["POST", "/auth/recovery-code/regenerate", { code: "123456" }],
    answer: { recovery_code: "new" },
    once: false,
  },
  replaceRecoveryKey: {
    call: (c, token, password) =>
      c.replaceRecoveryKey(token, {
        ...stepUp(password),
        recoveryKeyPackage,
        expectedPhraseFingerprintHex: "0123456789abcdef",
      }),
    first: { purpose: "recovery-key" },
    action: [
      "PUT",
      "/account/recovery-key",
      {
        recovery_key_package: rawRecoveryKeyPackage,
        expected_phrase_fingerprint_hex: "0123456789abcdef",
        code: "123456",
      },
    ],
    answer: { status: "recovery_key_replaced" },
    once: false,
  },
  issueStatePermission: {
    call: (c, token, password) =>
      c.issueStatePermission(token, {
        ...stepUp(password),
        operation: "phrase_change",
        recoveryKeyID: "key-1",
      }),
    first: { purpose: "state-permission" },
    action: [
      "POST",
      "/account/state-permission",
      { operation: "phrase_change", recovery_key_id: "key-1", code: "123456" },
    ],
    answer: { permission: "once" },
    once: false,
  },
  startTOTPEnrollment: {
    call: (c, token, currentPassword = PASSWORD) =>
      c.startTOTPEnrollment(token, { currentPassword }),
    first: { purpose: "totp-enroll" },
    action: ["POST", "/auth/totp/enroll", {}],
    answer: { secret_base32: "AAAA", provisioning_uri: "otpauth://totp/x" },
    once: false,
  },
  disableTOTP: {
    call: (c, token, password) => c.disableTOTP(token, stepUp(password)),
    first: { purpose: "totp-disable" },
    action: ["POST", "/auth/totp/disable", { code: "123456" }],
    answer: { status: "totp_disabled" },
    once: false,
  },
};
const newRecord = { login: DRAWN_ACCOUNT_ID, ticket: TICKET, registration_record: RECORD };
const RECORDS: Record<string, Case> = {
  register: {
    call: (c) => c.register({ password: NEW_PASSWORD }),
    first: {},
    action: ["POST", "/auth/register", { ...newRecord, refresh_supported: true }],
    session: false,
    answer: { ...signedIn, recovery_code: "code" },
    once: true,
  },
  upgradeGuestAccount: {
    call: (c, token) => c.upgradeGuestAccount(token, { password: NEW_PASSWORD }),
    first: {},
    action: ["POST", "/account/upgrade", newRecord],
    answer: { account_id: "account", login: DRAWN_ACCOUNT_ID, recovery_code: "code" },
    once: true,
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
    once: true,
  },
};
const REQUESTS = { ...PROOFS, ...RECORDS };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const refusal = (error: string, status: number) => () => json({ error }, status);

/** A client of a cloud that answers each action with `answers` in turn. */
function connect(answers: (() => Response)[], signal?: AbortSignal) {
  const server = createCloudOpaqueServer();
  const sent: { url: string; init: RequestInit }[] = [];
  const withProofs = answerFirstSteps(async () => (answers.shift() ?? (() => json({})))(), server);
  const client = createManagedCloudAPIClient(
    BASE_URL,
    async (url, init) => {
      sent.push({ url, init });
      return withProofs(url, init);
    },
    signal,
  );
  const paths = () => sent.map(({ url }) => new URL(url).pathname);
  return { client, server, sent, paths };
}

describe.each(Object.entries(REQUESTS))("%s", (name, test) => {
  const isProof = name in PROOFS;
  const firstPath = `/auth/opaque/${isProof ? "start" : "register"}`;

  it("sends a first step and the action, and the password in neither", async () => {
    const { client, server, sent, paths } = connect([() => json(test.answer)]);
    expect(await test.call(client, SESSION)).toMatchObject({ ok: true });

    expect(paths()).toEqual([firstPath, test.action[1]]);
    const [first, action] = sent.map(({ init }) => ({
      method: init.method,
      headers: new Headers(init.headers),
      body: JSON.parse(String(init.body)) as unknown,
    }));
    expect(first!.body).toEqual({
      ...test.first,
      ...(isProof
        ? { server_name: "cloud.example.test", ke1: expect.any(String) }
        : { registration_request: expect.any(String) }),
    });
    expect([action!.method, action!.body]).toEqual([test.action[0], test.action[2]]);
    for (const { headers } of [first!, action!]) {
      expect(headers.get("Authorization")).toBe(test.session === false ? null : `Bearer ${SESSION}`);
    }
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

  it.each([
    ["a missing route", () => json({ error: "not_found" }, 404)],
    ["a page", () => new Response("<html>", { status: 200 })],
  ])("asks for a newer service after %s, and sends nothing else", async (_, answer) => {
    const fetch = jest.fn(async () => answer());
    expect(await test.call(createManagedCloudAPIClient(BASE_URL, fetch), SESSION)).toEqual({
      ok: false,
      errorCode: "server_update_required",
      notSent: true,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["opaque_not_configured", 503],
    ["server_name_not_allowed", 403],
  ])("tells %s as a fault of the service, not of the connection", async (key, status) => {
    const fetch = jest.fn(async () => json({ error: key }, status));
    expect(await test.call(createManagedCloudAPIClient(BASE_URL, fetch), SESSION)).toEqual({
      ok: false,
      errorCode: "generic",
      notSent: true,
    });
  });

  it("does not repeat an action whose answer was lost, nor say that it was not sent", async () => {
    const lost = () => {
      throw new Error("connection reset");
    };
    const { client, sent } = connect([lost]);
    expect(await test.call(client, SESSION)).toEqual({ ok: false, errorCode: "network_failed" });
    expect(sent).toHaveLength(2);
  });

  it(`${test.once ? "does not start again" : "starts once more"} after proof_expired`, async () => {
    const expired = refusal("proof_expired", 409);
    const { client, sent } = connect([expired, expired]);
    expect(await test.call(client, SESSION)).toEqual({ ok: false, errorCode: "proof_expired" });
    expect(sent).toHaveLength(test.once ? 2 : 4);
  });
});

describe.each(Object.entries(PROOFS))("%s", (name, test) => {
  it("finds a wrong password on the phone and does not send the action", async () => {
    const { client, sent } = connect([]);
    expect(await test.call(client, SESSION, "another quiet lantern")).toEqual({
      ok: false,
      errorCode: name === "login" ? "invalid_credentials" : "invalid_current_password",
      notSent: true,
    });
    expect(sent).toHaveLength(1);
  });
});

describe("a session that ends in the middle", () => {
  beforeEach(() => resetManagedSessionRefreshStateForTests());

  async function runWithRenewal(test: Case, answers: (() => Response)[], firstStep?: Response) {
    const secretStore = createSyncSecretStoreMock({
      ...createSyncSecretsRecord("Pixel 7", NOW).record,
      managedAuthSessionToken: SESSION,
      managedAuthSessionExpiresAt: "2027-02-01T00:00:00.000Z",
      managedRefreshToken: "refresh-1",
      managedRefreshTokenExpiresAt: "2027-03-01T00:00:00.000Z",
    });
    const cloud = connect(answers);
    if (firstStep) {
      const { changeFirst } = cloud.server;
      cloud.server.changeFirst = () => {
        cloud.server.changeFirst = changeFirst;
        return firstStep;
      };
    }
    const renew = connect([() => json(signedIn)]);
    const result = await callWithManagedSession(
      secretStore,
      async (token) => (await test.call(cloud.client, token)) as { ok: true },
      { now: NOW, managedClientFactory: () => renew.client },
    );
    const tokens = cloud.sent.map(({ init }) => new Headers(init.headers).get("Authorization"));
    return { result, paths: cloud.paths(), tokens, renewals: renew.sent.length };
  }

  const WITH_SESSION = Object.entries(REQUESTS).filter(([, { session }]) => session !== false);
  const ONCE = WITH_SESSION.filter(([, { once }]) => once);
  const AGAIN = WITH_SESSION.filter(([, { once }]) => !once);

  it("has these actions that go out once", () => {
    expect(ONCE.map(([name]) => name).sort()).toEqual([
      "cancelPendingPasswordReset",
      "changePassword",
      "deleteAccount",
      "upgradeGuestAccount",
    ]);
  });

  it.each(ONCE)("does not send %s a second time, and says that it may have been done", async (_, test) => {
    const { result, paths, renewals } = await runWithRenewal(test, [
      refusal("unauthorized", 401),
      () => json(test.answer),
    ]);
    expect(result).toEqual({ ok: false, errorCode: "proof_used" });
    expect(paths.filter((path) => path === test.action[1])).toHaveLength(1);
    expect(renewals).toBe(0);
  });

  it.each(AGAIN)("runs %s again from its first step", async (_, test) => {
    const { result, paths, tokens } = await runWithRenewal(test, [
      refusal("unauthorized", 401),
      () => json(test.answer),
    ]);
    expect(result).toMatchObject({ ok: true });
    expect(paths).toEqual(["/auth/opaque/start", test.action[1], "/auth/opaque/start", test.action[1]]);
    expect(tokens).toEqual([SESSION, SESSION, "session-2", "session-2"].map((t) => `Bearer ${t}`));
  });

  it.each(WITH_SESSION)("sends %s once after a renewal at the first step", async (_, test) => {
    const { result, paths } = await runWithRenewal(
      test,
      [() => json(test.answer)],
      json({ error: "unauthorized" }, 401),
    );
    expect(result).toMatchObject({ ok: true });
    expect(paths).toHaveLength(3);
    expect(paths.filter((path) => path === test.action[1])).toHaveLength(1);
  });
});

describe.each(["register", "upgradeGuestAccount"])("the Account ID that %s gets", (name) => {
  const test = RECORDS[name]!;
  const taken = refusal("registration_failed", 409);

  it("is another one when somebody took it meanwhile", async () => {
    const { client, server, sent } = connect([taken, () => json(test.answer)]);
    const names = ["a3f9-0c12-77be-4d01", "b4e8-1d23-88cf-5e12"];
    const { changeFirst } = server;
    server.changeFirst = (answer) => changeFirst({ ...answer, login: names.shift() });
    expect(await test.call(client, SESSION)).toMatchObject({ ok: true });
    const logins = sent
      .filter(({ url }) => url.endsWith(test.action[1]))
      .map(({ init }) => (JSON.parse(String(init.body)) as { login: string }).login);
    expect(logins).toEqual(["a3f9-0c12-77be-4d01", "b4e8-1d23-88cf-5e12"]);
  });

  it("is asked for twice and not more", async () => {
    const { client, sent } = connect([taken, taken, taken]);
    expect(await test.call(client, SESSION)).toEqual({
      ok: false,
      errorCode: "registration_failed",
    });
    expect(sent).toHaveLength(4);
  });

  it.each([undefined, "", 7])("has to be in the answer (%p)", async (login) => {
    const { client, server, sent } = connect([]);
    const { changeFirst } = server;
    server.changeFirst = (answer) => changeFirst({ ...answer, login });
    expect(await test.call(client, SESSION)).toEqual({
      ok: false,
      errorCode: "server_update_required",
      notSent: true,
    });
    expect(sent).toHaveLength(1);
  });
});

describe("the deletion of a guest's account", () => {
  it("goes out as it is: there is no password to prove", async () => {
    const { client, sent, paths } = connect([() => json({ status: "account_deleted" })]);
    expect(await client.deleteAccount(SESSION)).toEqual({ ok: true });
    expect(paths()).toEqual(["/account"]);
    expect(sent[0]!.init.body).toBeUndefined();
  });
});

describe("a closed screen", () => {
  const aborted = () => {
    const controller = new AbortController();
    controller.abort();
    return controller.signal;
  };
  const ACTIONS = Object.entries(REQUESTS).filter(
    ([name]) => !["login", "register", "upgradeGuestAccount"].includes(name),
  );

  it.each(ACTIONS)("has no %s sent", async (_, test) => {
    const { client, sent } = connect([], aborted());
    expect(await test.call(client, SESSION)).toEqual({
      ok: false,
      errorCode: "cancelled",
      notSent: true,
    });
    expect(sent).toHaveLength(1);
  });

  it("has no deletion sent when only the deletion got the signal", async () => {
    const { client, sent } = connect([]);
    expect(await client.deleteAccount(SESSION, stepUp(), { signal: aborted() })).toEqual({
      ok: false,
      errorCode: "cancelled",
      notSent: true,
    });
    expect(sent).toHaveLength(1);
  });
});
