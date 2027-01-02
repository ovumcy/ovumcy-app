import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";
import { getRandomBytes } from "expo-crypto";

import { prepareSignIn, type Proof as OpenProof } from "../security/opaque-sign-in";
import { scryptBytes } from "../security/platform-scrypt";
import { ScryptError } from "../security/scrypt-error";
import { acceptedPassword } from "../test/accepted-password";
import {
  createOpaqueServer as createServer,
  PASSWORD,
  stretchForTest,
  TICKET,
  type OpaqueServer,
} from "../test/opaque-server";
import {
  type PasswordProofResult,
  sendWithNewRecord,
  sendWithPasswordProof,
} from "./password-proof";

jest.mock("expo-crypto", () => ({ getRandomBytes: jest.fn() }));
jest.mock("../security/platform-scrypt", () => ({ scryptBytes: jest.fn() }));
// The real steps; the proofs that they gave are kept.
jest.mock("../security/opaque-sign-in", () => {
  const actual = jest.requireActual<typeof import("../security/opaque-sign-in")>(
    "../security/opaque-sign-in",
  );
  const proofs: OpenProof[] = [];
  return {
    ...actual,
    proofs,
    async startProof(...request: Parameters<typeof actual.startProof>) {
      const pending = await actual.startProof(...request);
      return {
        ...pending,
        async finish(...answer: Parameters<typeof pending.finish>) {
          const proof = await pending.finish(...answer);
          proofs.push(proof);
          return proof;
        },
      };
    },
  };
});
const { proofs } = jest.requireMock<{ proofs: OpenProof[] }>("../security/opaque-sign-in");

const random = getRandomBytes as jest.Mock;
const scrypt = scryptBytes as jest.Mock;

const NEW_PASSWORD = acceptedPassword("eight quiet lanterns");
const SERVER_NAME = "sync.example.org";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const page = (status: number) => new Response("<html>Hello</html>", { status });

type Server = OpaqueServer;

type Proof = Parameters<typeof sendWithPasswordProof<"sync">>[1];
const signIn = (server: Server, change: Partial<Proof> = {}) =>
  sendWithPasswordProof<"sync">(server.send, {
    server: "sync",
    serverUrl: `https://${SERVER_NAME}:8443/base`,
    purpose: "sign-in",
    password: PASSWORD,
    account: { login: "anna" },
    action: { method: "POST", path: "/auth/login", buildBody: () => ({ login: "anna" }) },
    ...change,
  });
const changePassword = (server: Server) =>
  signIn(server, {
    purpose: "change-password",
    newPassword: NEW_PASSWORD,
    account: { sessionToken: "session" },
    action: {
      method: "POST",
      path: "/auth/change-password",
      buildBody: (record) => ({ registration_record: record }),
    },
  });
const register = (server: Server) =>
  sendWithNewRecord(server.send, {
    newPassword: NEW_PASSWORD,
    register: { login: "anna" },
    action: {
      method: "POST",
      path: "/auth/register",
      buildBody: ({ ticket, registrationRecord }) => ({
        login: "anna",
        ticket,
        registration_record: registrationRecord,
      }),
    },
  });

async function bodyOf(result: PasswordProofResult) {
  if (!result.ok) throw new Error(result.problem);
  return { status: result.response.status, body: (await result.response.json()) as unknown };
}

/** Everything random that was handed out, to see whether it is overwritten. */
let handedOut: Uint8Array[];
beforeEach(() => {
  handedOut = [];
  random.mockReset().mockImplementation((length: number) => {
    const bytes = randomBytes(length);
    handedOut.push(bytes);
    return bytes;
  });
  scrypt.mockReset().mockImplementation(stretchForTest);
});
const isZero = (bytes: Uint8Array) => bytes.every((byte) => byte === 0);

describe("a request with a proof of the password", () => {
  it("signs in with the name, and sends the bytes that the proof covers", async () => {
    const server = createServer();
    const result = await signIn(server, { account: { login: "anna", deviceID: "phone" } });
    expect(await bodyOf(result)).toEqual({ status: 200, body: { done: true } });
    expect(server.accepted).toEqual([true]);
    const [start, action] = server.requests;
    expect(JSON.parse(start!.body)).toEqual({
      login: "anna",
      device_id: "phone",
      purpose: "sign-in",
      server_name: SERVER_NAME,
      ke1: expect.any(String),
    });
    expect(start).toEqual({
      method: "POST",
      path: "/auth/opaque/start",
      body: expect.any(String),
      maxResponseBytes: 16384,
    });
    expect(action).toEqual({
      method: "POST",
      path: "/auth/login",
      body: '{"login":"anna"}',
      proof: expect.any(String),
    });
  });

  it("names the account of an action by its session, and the target of the path", async () => {
    const server = createServer();
    server.target = "phone";
    const result = await signIn(server, {
      purpose: "remove-device",
      account: { sessionToken: "session" },
      target: "phone",
      action: {
        method: "DELETE",
        path: "/sync/devices/phone",
        timeoutMs: 5,
        maxResponseBytes: 7,
        buildBody: () => ({}),
      },
    });
    expect(result.ok).toBe(true);
    expect(server.accepted).toEqual([true]);
    const [start, action] = server.requests;
    expect(Object.keys(JSON.parse(start!.body) as object)).toEqual([
      "purpose",
      "server_name",
      "ke1",
    ]);
    expect(start!.sessionToken).toBe("session");
    expect(action).toMatchObject({
      method: "DELETE",
      sessionToken: "session",
      body: "{}",
      timeoutMs: 5,
      maxResponseBytes: 7,
    });
  });

  it("changes the password with a record in place of it", async () => {
    const server = createServer();
    expect((await changePassword(server)).ok).toBe(true);
    expect(server.accepted).toEqual([true]);
    const { registration_record: record } = JSON.parse(server.requests[1]!.body) as {
      registration_record: string;
    };
    expect(toByteArray(record)).toHaveLength(129);
  });

  it("sends neither password in any request", async () => {
    const server = createServer();
    await signIn(server);
    await changePassword(server);
    await register(server);
    expect(server.requests).toHaveLength(6);
    const sent = JSON.stringify(server.requests);
    for (const password of [PASSWORD, NEW_PASSWORD]) {
      expect(sent).not.toContain(password);
      expect(sent).not.toContain(fromByteArray(utf8ToBytes(password)));
    }
  });

  it("uses a prepared key once, and makes a new one for the restart", async () => {
    const server = createServer();
    server.actionAnswers = [json({ error: "proof_expired" }, 409)];
    const prepared = prepareSignIn();
    await prepared.ready;
    const take = jest.spyOn(prepared, "take");
    expect((await signIn(server, { prepared })).ok).toBe(true);
    expect(take).toHaveBeenCalledTimes(1);
    const [first, second] = server.requests
      .filter(({ path }) => path === "/auth/opaque/start")
      .map(({ body }) => (JSON.parse(body) as { ke1: string }).ke1);
    expect(second).not.toBe(first);
  });
});

describe("a request with a new record", () => {
  it("asks with the name and stores the record with the ticket", async () => {
    const server = createServer();
    expect((await register(server)).ok).toBe(true);
    const [first, second] = server.requests;
    expect(first).toEqual({
      method: "POST",
      path: "/auth/opaque/register",
      body: expect.any(String),
      maxResponseBytes: 16384,
    });
    expect(Object.keys(JSON.parse(first!.body) as object)).toEqual([
      "login",
      "registration_request",
    ]);
    expect(second).toEqual({ method: "POST", path: "/auth/register", body: expect.any(String) });
    const stored = JSON.parse(second!.body) as Record<string, string>;
    expect(stored).toMatchObject({ login: "anna", ticket: TICKET });
    expect(toByteArray(stored.registration_record!)).toHaveLength(129);
  });

  it("sends the session of a guest with both requests", async () => {
    const server = createServer();
    await sendWithNewRecord(server.send, {
      newPassword: NEW_PASSWORD,
      sessionToken: "guest",
      register: {},
      action: { method: "POST", path: "/account/upgrade", buildBody: () => ({}) },
    });
    expect(server.requests.map(({ sessionToken }) => sessionToken)).toEqual(["guest", "guest"]);
  });

  it.each([undefined, "", 7])("does not go on with the ticket %p", async (ticket) => {
    const server = createServer();
    server.changeFirst = (answer) => json({ ...answer, ticket });
    expect(await register(server)).toEqual({ ok: false, problem: "server_answer_unusable", actionSent: false });
    expect(server.requests).toHaveLength(1);
  });
});

const FLOWS = [["proof", signIn], ["new record", register]] as const;

describe.each(FLOWS)("the first step of a %s", (_, run) => {
  it.each([
    ["a missing route", () => json({ error: "not_found" }, 404)],
    ["a missing route without a body", () => new Response(null, { status: 404 })],
    ["a page for a missing route", () => page(404)],
    ["a route without this method", () => page(405)],
    ["a page that refuses", () => page(403)],
    ["a page", () => page(200)],
    ["an empty answer", () => new Response(null, { status: 200 })],
    ["a list", () => json([])],
    ["nothing", () => json(null)],
    ["an answer without a profile", () => json({ ke2: "", ticket: TICKET })],
    ["a profile as text", () => json({ ksf_profile: "1", ticket: TICKET })],
  ])("says that the answer is unusable after %s, and sends nothing more", async (__, answer) => {
    const server = createServer();
    server.changeFirst = answer;
    expect(await run(server)).toEqual({ ok: false, problem: "server_answer_unusable", actionSent: false });
    expect(server.requests).toHaveLength(1);
  });

  it.each([
    ["a refusal with a key", () => json({ error: "server_name_not_allowed" }, 403), 403],
    ["a limit", () => page(429), 429],
    ["a failing server", () => page(503), 503],
    ["no answer", () => json({ error: "network_failed" }, 599), 599],
    ["no held reset", () => json({ error: "no_pending_password_reset" }, 404), 404],
  ])("hands on %s, and sends nothing more", async (__, answer, status) => {
    const server = createServer();
    server.changeFirst = answer;
    const result = await run(server);
    expect(result).toMatchObject({ ok: true, response: { status, bodyUsed: false } });
    expect(server.requests).toHaveLength(1);
  });

  it("says that the app is too old for an unknown profile", async () => {
    const server = createServer();
    server.changeFirst = (answer) => json({ ...answer, ksf_profile: 2 });
    expect(await run(server)).toEqual({ ok: false, problem: "app_too_old", actionSent: false });
  });

  it.each(["insufficient-memory", "unavailable"] as const)(
    "does not call %s a wrong password",
    async (code) => {
      scrypt.mockRejectedValue(new ScryptError(code));
      const server = createServer();
      expect(await run(server)).toEqual({ ok: false, problem: "stretching_unavailable", actionSent: false });
      expect(server.requests).toHaveLength(1);
    },
  );

  it("reports a defect as one", async () => {
    scrypt.mockRejectedValue(new ScryptError("invalid-input"));
    expect(await run(createServer())).toEqual({ ok: false, problem: "failed", actionSent: false });
    random.mockImplementation(() => {
      throw new Error("no random bytes");
    });
    expect(await run(createServer())).toEqual({ ok: false, problem: "failed", actionSent: false });
  });

  it("deletes its secrets when it is refused, and when the request throws", async () => {
    const server = createServer();
    server.changeFirst = () => page(429);
    await run(server);
    server.changeFirst = () => {
      throw new Error("defect");
    };
    expect(await run(server)).toEqual({ ok: false, problem: "failed", actionSent: false });
    // The client's nonce, 32 bytes in front of each proof, is sent and no secret.
    const secrets = run === signIn ? handedOut.filter((___, index) => index % 3) : handedOut;
    expect(secrets.length).toBeGreaterThan(1);
    expect(secrets.map(isZero)).toEqual(secrets.map(() => true));
  });
});

/** Each action in its shortest form: the purpose, and whether it starts again after `proof_expired`. */
const SESSION_PURPOSES = [
  ["recovery-code", true],
  ["totp-enroll", true],
  ["totp-disable", true],
  ["recovery-key", true],
  ["remove-device", true],
  ["state-write", true],
  ["rekey", true],
  ["delete-account", false],
  ["cancel-reset", false],
] as const;
const actFor = (purpose: (typeof SESSION_PURPOSES)[number][0]) => (server: Server) =>
  signIn(server, {
    purpose,
    account: { sessionToken: "session" },
    action: { method: "POST", path: "/action", buildBody: () => ({}) },
  });

const expired = () => json({ error: "proof_expired" }, 409);

describe("after proof_expired", () => {
  it.each<[string, (server: Server) => Promise<PasswordProofResult>]>([
    ["sign-in", signIn],
    ...SESSION_PURPOSES.filter(([, restarts]) => restarts).map(
      ([purpose]) => [purpose, actFor(purpose)] as [string, ReturnType<typeof actFor>],
    ),
  ])("%s starts once more from its beginning, and only once", async (_, run) => {
    const server = createServer();
    server.actionAnswers = [expired()];
    expect(await bodyOf(await run(server))).toEqual({ status: 200, body: { done: true } });
    const [first, action] = server.paths();
    expect(server.paths()).toEqual([first, action, first, action]);

    server.requests.length = 0;
    server.actionAnswers = [expired(), expired()];
    expect(await bodyOf(await run(server))).toEqual({
      status: 409,
      body: { error: "proof_expired" },
    });
    expect(server.requests).toHaveLength(4);
  });

  it.each<[string, (server: Server) => Promise<PasswordProofResult>]>([
    ["a new record", register],
    ["change-password", changePassword],
    ...SESSION_PURPOSES.filter(([, restarts]) => !restarts).map(
      ([purpose]) => [purpose, actFor(purpose)] as [string, ReturnType<typeof actFor>],
    ),
  ])("%s is not run a second time", async (_, run) => {
    const server = createServer();
    server.actionAnswers = [expired()];
    const result = await run(server);
    expect(result.actionSent).toBe(true);
    expect(await bodyOf(result)).toEqual({ status: 409, body: { error: "proof_expired" } });
    expect(server.requests).toHaveLength(2);
  });

  it("says that the action was sent when only the second run fails before it", async () => {
    const server = createServer();
    server.actionAnswers = [expired()];
    const answerFirst = server.changeFirst;
    let starts = 0;
    server.changeFirst = (answer) => (++starts === 1 ? answerFirst(answer) : page(200));
    expect(await signIn(server)).toEqual({
      ok: false,
      problem: "server_answer_unusable",
      actionSent: true,
    });
  });
});

describe.each(FLOWS)("the answer to the request of a %s", (_, run) => {
  it.each([
    ["a used proof", () => json({ error: "proof_used" }, 409)],
    ["another conflict", () => json({ error: "registration_failed" }, 409)],
    ["the key under another status", () => json({ error: "proof_expired" }, 400)],
    ["a page", () => page(409)],
    ["no answer", () => json({ error: "network_failed" }, 599)],
  ])("does not repeat anything after %s", async (__, answer) => {
    const server = createServer();
    server.actionAnswers = [answer()];
    expect(await run(server)).toMatchObject({
      ok: true,
      actionSent: true,
      response: { bodyUsed: false },
    });
    expect(server.requests).toHaveLength(2);
  });
});

describe("a proof that is not sent", () => {
  it("says so for a wrong password", async () => {
    const server = createServer();
    const result = await signIn(server, { password: "seven quiet lantern" });
    expect(result).toEqual({ ok: false, problem: "password_wrong", actionSent: false });
    expect(server.requests).toHaveLength(1);
  });

  it("asks nobody about a password that no account can have", async () => {
    const server = createServer();
    const result = await signIn(server, { password: "a".repeat(1025) });
    expect(result).toEqual({ ok: false, problem: "password_wrong", actionSent: false });
    expect(server.requests).toHaveLength(0);
  });

  it("does not repeat after a server that did not prove itself", async () => {
    for (const field of ["ke2", "registration_mac"]) {
      const server = createServer();
      server.changeFirst = (answer) => {
        const bytes = toByteArray(answer[field] as string);
        bytes[bytes.length - 1]! ^= 1;
        return json({ ...answer, [field]: fromByteArray(bytes) });
      };
      expect(await changePassword(server)).toEqual({ ok: false, problem: "server_not_proven", actionSent: false });
      expect(server.requests).toHaveLength(1);
    }
  });

  it("does not take a message of another form for a wrong password", async () => {
    for (const change of [{ ke2: "AAAA" }, { ke2: undefined }, { ticket: "a.b" }]) {
      const server = createServer();
      server.changeFirst = (answer) => json({ ...answer, ...change });
      expect(await signIn(server)).toEqual({ ok: false, problem: "server_answer_unusable", actionSent: false });
      expect(server.requests).toHaveLength(1);
    }
  });

  it("is given up when the body cannot be made", async () => {
    const server = createServer();
    proofs.length = 0;
    const result = await signIn(server, {
      action: {
        method: "POST",
        path: "/auth/login",
        buildBody: () => {
          throw new Error("defect");
        },
      },
    });
    expect(result).toEqual({ ok: false, problem: "failed", actionSent: false });
    expect(server.requests).toHaveLength(1);
    expect(proofs).toHaveLength(1);
    expect(() =>
      proofs[0]!.buildHeader({ ticket: TICKET, target: "", body: new Uint8Array(0) }),
    ).toThrow(expect.objectContaining({ code: "already-used" }));
  });

  it.each<[string, Partial<Proof>]>([
    ["a new password beside another purpose", { newPassword: NEW_PASSWORD }],
    ["a session for a sign-in", { account: { sessionToken: "session" } }],
    ["a name for another purpose", { purpose: "remove-device" }],
    [
      "a change to the same password",
      {
        purpose: "change-password",
        newPassword: acceptedPassword(PASSWORD),
        account: { sessionToken: "session" },
      },
    ],
  ])("reports %s as a defect", async (_, change) => {
    const server = createServer();
    expect(await signIn(server, change)).toEqual({ ok: false, problem: "failed", actionSent: false });
    expect(server.requests).toHaveLength(0);
  });
});

describe("a caller that gives up", () => {
  const act = (
    server: Server,
    signal: AbortSignal,
    purpose: "delete-account" | "totp-disable" = "delete-account",
  ) =>
    signIn(server, {
      purpose,
      account: { sessionToken: "session" },
      signal,
      action: { method: "DELETE", path: "/account", buildBody: () => ({}) },
    });

  it("during the first step has nothing sent", async () => {
    const server = createServer();
    const closed = new AbortController();
    const answerFirst = server.changeFirst;
    server.changeFirst = (answer) => {
      closed.abort();
      return answerFirst(answer);
    };
    expect(await act(server, closed.signal)).toEqual({
      ok: false,
      problem: "cancelled",
      actionSent: false,
    });
    expect(server.paths()).toEqual(["/auth/opaque/start"]);
  });

  it("before a restart gets the answer of the first run", async () => {
    const server = createServer();
    const closed = new AbortController();
    const send = server.send.bind(server);
    server.actionAnswers = [expired()];
    server.send = async (request) => {
      if (request.path === "/account") closed.abort();
      return send(request);
    };
    const result = await act(server, closed.signal, "totp-disable");
    expect(await bodyOf(result)).toEqual({ status: 409, body: { error: "proof_expired" } });
    expect(result.actionSent).toBe(true);
    expect(server.paths()).toEqual(["/auth/opaque/start", "/account", "/auth/opaque/start"]);
  });

  it("after the action went out still gets its answer", async () => {
    const server = createServer();
    const closed = new AbortController();
    const send = server.send.bind(server);
    server.send = async (request) => {
      if (request.path === "/account") closed.abort();
      return send(request);
    };
    const result = await act(server, closed.signal);
    expect(await bodyOf(result)).toEqual({ status: 200, body: { done: true } });
    expect(result.actionSent).toBe(true);
  });
});

describe("the type of an accepted password", () => {
  it("is given by the rules alone", () => {
    const root = join(__dirname, "../..");
    const files = ["src", "app"].flatMap((folder) =>
      readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
        .map((file) => join(root, folder, file))
        .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file)),
    );
    expect(files.length).toBeGreaterThan(300);
    const casting = files.filter((file) =>
      /(?:\bas\s+|<)AcceptedPassword\b/.test(readFileSync(file, "utf8")),
    );
    expect(casting.map((file) => relative(root, file).replaceAll("\\", "/")).sort()).toEqual([
      "src/security/opaque-password-rules.ts",
      "src/test/accepted-password.ts",
    ]);
  });
});
