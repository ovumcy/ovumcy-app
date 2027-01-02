import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import type { ProofPurposes } from "../security/opaque-sign-in";
import type { ProofRequest } from "../sync/password-proof";
import {
  answerRegistration,
  answerSignIn,
  authenticateNewRecordAnswer,
  buildCredentialIdentifier,
  buildOpaqueContext,
  confirmAction,
  deriveOpaqueKeyPair,
  finishRegistration,
  startRegistration,
} from "./opaque-reference";

// The server's half of the sign-in, for tests of the app's half. It knows one account,
// `anna` with PASSWORD, until an action brings it another record. Its key stretching is
// one SHA-256, so a test that uses it replaces `scryptBytes` by `stretchForTest`.

export const PASSWORD = "seven quiet lanterns";
export const TICKET = "dGlja2V0";
/** What the cloud (`account`) names a new account. */
export const DRAWN_ACCOUNT_ID = "a3f9-0c12-77be-4d01";

/** For `answerFirstSteps` in front of a fake of the cloud. */
export const createCloudOpaqueServer = (password = PASSWORD): OpaqueServer =>
  createOpaqueServer(password, "account");

/** In place of `scryptBytes`. */
export const stretchForTest = async (input: Uint8Array): Promise<Uint8Array> => sha256(input);
const stretch = (oprfOutput: Uint8Array) => sha256(utf8ToBytes(bytesToHex(oprfOutput)));
const { secretKey, publicKey } = deriveOpaqueKeyPair(randomBytes(32));
const keys = { oprfSeed: randomBytes(32), privateKey: secretKey, publicKey };
const anna = utf8ToBytes(buildCredentialIdentifier("anna"));

function makeRecord(password: string): Uint8Array {
  const typed = utf8ToBytes(password);
  const { blind, request } = startRegistration(typed);
  const response = answerRegistration(keys, anna, request);
  const config = { context: new Uint8Array(0), stretch };
  return finishRegistration(config, typed, blind, response, randomBytes(32)).record;
}
const annasRecord = makeRecord(PASSWORD);

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A server that keeps what arrives and checks the proof of every action that has one. */
export function createOpaqueServer(password = PASSWORD, label: keyof ProofPurposes = "sync") {
  let record = password === PASSWORD ? annasRecord : makeRecord(password);
  const requests: ProofRequest[] = [];
  const accepted: boolean[] = [];
  let session: { sessionKey: Uint8Array; expectedKe3: Uint8Array; purpose: string } | undefined;
  const server = {
    requests,
    /** Whether the proof of each action was right. */
    accepted,
    /** The answers to the actions, in this order; then 200. */
    actionAnswers: [] as Response[],
    /** In place of the answer to the first step. */
    changeFirst: (answer: Record<string, unknown>): Response => json(answer),
    target: "",
    paths: () => requests.map(({ path }) => path),
    async send(request: ProofRequest): Promise<Response> {
      requests.push(request);
      if (request.path === "/auth/opaque/start") {
        const asked = JSON.parse(request.body) as Record<string, string>;
        const context = buildOpaqueContext(label, 1, asked.purpose!, asked.server_name!);
        const answer = answerSignIn(
          { context: utf8ToBytes(context), stretch },
          keys,
          anna,
          record,
          toByteArray(asked.ke1!),
          { maskingNonce: randomBytes(32), nonce: randomBytes(32), seed: randomBytes(32) },
        );
        session = { ...answer, purpose: asked.purpose! };
        let change = {};
        if (asked.registration_request !== undefined) {
          const blinded = toByteArray(asked.registration_request);
          const response = answerRegistration(keys, anna, blinded);
          const mac = { profile: 1, request: blinded, response };
          change = {
            registration_response: fromByteArray(response),
            registration_mac: fromByteArray(authenticateNewRecordAnswer(answer.sessionKey, mac)),
          };
        }
        const ke2 = fromByteArray(answer.ke2);
        return server.changeFirst({ ke2, ksf_profile: 1, ticket: TICKET, ...change });
      }
      if (request.path === "/auth/opaque/register") {
        const asked = JSON.parse(request.body) as Record<string, string>;
        const response = answerRegistration(keys, anna, toByteArray(asked.registration_request!));
        const isNamedHere = label === "account" && asked.reset_token === undefined;
        return server.changeFirst({
          ...(isNamedHere ? { login: DRAWN_ACCOUNT_ID } : {}),
          registration_response: fromByteArray(response),
          ksf_profile: 1,
          ticket: TICKET,
        });
      }
      if (session && request.proof !== undefined) {
        const body = utf8ToBytes(request.body);
        const { purpose, sessionKey, expectedKe3 } = session;
        const confirm = confirmAction(sessionKey, { purpose, target: server.target, body });
        const expected = `${TICKET}.${fromByteArray(expectedKe3)}.${fromByteArray(confirm)}`;
        accepted.push(request.proof === expected);
        session = undefined;
      }
      const answer = server.actionAnswers.shift() ?? json({ done: true });
      const { registration_record } = JSON.parse(request.body || "{}") as Record<string, string>;
      if (answer.ok && registration_record) record = toByteArray(registration_record);
      return answer;
    },
  };
  return server;
}
export type OpaqueServer = ReturnType<typeof createOpaqueServer>;

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * A `fetch` with the server's half in front: the first steps are answered here, and every
 * other request goes on to `answer`.
 */
export function answerFirstSteps(
  answer: Fetch,
  server: OpaqueServer = createOpaqueServer(),
): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init = {}) => {
    const { pathname: path } = new URL(url);
    const request: ProofRequest = {
      method: init.method as ProofRequest["method"],
      path,
      body: String(init.body ?? ""),
    };
    if (path.startsWith("/auth/opaque/")) return server.send(request);
    const proof = new Headers(init.headers).get("Ovumcy-Proof");
    server.actionAnswers = [await answer(url, init)];
    return server.send({ ...request, ...(proof === null ? {} : { proof }) });
  };
}

/** The same in front of a fake that is an own server and the cloud in one. */
export function answerFirstStepsOfBoth(
  answer: Fetch,
  password = PASSWORD,
): ReturnType<typeof answerFirstSteps> {
  const ownServer = answerFirstSteps(answer, createOpaqueServer(password));
  const cloud = answerFirstSteps(answer, createCloudOpaqueServer(password));
  return (url, init) =>
    (new URL(url).host === "managed.ovumcy.cloud" ? cloud : ownServer)(url, init);
}

/** Puts both servers' first steps in front of the `fetch` that a test has installed. */
export function putFirstStepsInFrontOfFetch(password = PASSWORD): void {
  const answer = global.fetch as unknown as Fetch;
  global.fetch = jest.fn(answerFirstStepsOfBoth(answer, password)) as unknown as typeof fetch;
}
