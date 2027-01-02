import { utf8ToBytes } from "@noble/hashes/utils.js";

import { OpaqueError } from "../security/opaque-error";
import type { AcceptedPassword } from "../security/opaque-password-rules";
import {
  startNewRecord,
  startProof,
  type OpaqueServer,
  type PreparedSignIn,
  type ProofPurposes,
} from "../security/opaque-sign-in";
import { ScryptError } from "../security/scrypt-error";

/**
 * A password proven to a server without being sent: section 2.6.1 of
 * docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md over the network.
 * The password goes into `opaque-sign-in` and into nothing else.
 */

export type ProofRequest = {
  method: "POST" | "PUT" | "DELETE";
  path: string;
  sessionToken?: string;
  /** Sent as it is: the proof covers exactly these bytes. */
  body: string;
  /** The value of `Ovumcy-Proof`. A credential: it goes into that header and nowhere else. */
  proof?: string;
  maxResponseBytes?: number;
  timeoutMs?: number;
};
/**
 * Given by each API client. It refuses redirects, bounds the answer, and turns a
 * request without an answer into a response of its own instead of throwing.
 */
export type SendProofRequest = (request: ProofRequest) => Promise<Response>;

export type PasswordProofProblem =
  /** Wrong password, a name without an account, or an account without a record: one answer. */
  | "password_wrong"
  /** The server did not prove itself. Not repeated: that would tell it that the password was right. */
  | "server_not_proven"
  /** A missing route, a page or an answer of another form: an old server, or something in between. */
  | "server_answer_unusable"
  /** The phone could not stretch the key. Says nothing about the password. */
  | "stretching_unavailable"
  /** The server names a key-stretching profile that this build does not know. */
  | "app_too_old"
  /** The caller gave up before the action was sent. */
  | "cancelled"
  /** A defect of the app. */
  | "failed";

/**
 * `response` is the last answer of the server, a refusal of the first step included.
 * Its status is not read here: `ok` says only that there is an answer to read.
 * `actionSent` tells whether the action itself ever went out. While it is false,
 * nothing was done at the server.
 */
export type PasswordProofResult = RunEnd & { actionSent: boolean };

/** How one run ends. */
type RunEnd =
  | { ok: true; response: Response }
  | { ok: false; problem: PasswordProofProblem };

/** The answers of both first steps are under 2 KiB. */
export const MAX_PROOF_ANSWER_BYTES = 16 << 10;

type Answer = Record<string, unknown> & { ksf_profile: number };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isAnswer = (value: unknown): value is Answer =>
  isObject(value) && typeof value.ksf_profile === "number";

async function readJSON(response: Response): Promise<unknown> {
  try {
    return await response.clone().json();
  } catch {
    return undefined;
  }
}

async function readErrorKey(response: Response): Promise<string | null> {
  const body = await readJSON(response);
  return isObject(body) && typeof body.error === "string" ? body.error : null;
}

/** A refusal that the API client can read, as opposed to a route that is not there or a page. */
async function isRefusal(response: Response): Promise<boolean> {
  const key = await readErrorKey(response);
  if (response.status === 404 || response.status === 405) {
    return key === "no_pending_password_reset";
  }
  return key !== null || response.status === 429 || response.status >= 500;
}

/** The first step of both flows. Gives the parsed answer, or how the whole flow ends. */
async function askFirst(
  send: SendProofRequest,
  request: { path: string; sessionToken: string | undefined; body: Record<string, unknown> },
): Promise<{ answer: Answer } | { end: RunEnd }> {
  const response = await send({
    method: "POST",
    path: request.path,
    ...(request.sessionToken === undefined ? {} : { sessionToken: request.sessionToken }),
    body: JSON.stringify(request.body),
    maxResponseBytes: MAX_PROOF_ANSWER_BYTES,
  });
  if (!response.ok && (await isRefusal(response))) return { end: { ok: true, response } };
  const answer = response.ok ? await readJSON(response) : undefined;
  return isAnswer(answer)
    ? { answer }
    : { end: { ok: false, problem: "server_answer_unusable" } };
}

function readProblem(error: unknown): PasswordProofProblem {
  if (error instanceof OpaqueError) {
    switch (error.code) {
      case "name-or-password-wrong":
      // No account has a password of that length.
      case "password-too-long":
        return "password_wrong";
      case "server-not-proven":
        return "server_not_proven";
      case "invalid-answer":
        return "server_answer_unusable";
      case "invalid-input":
      case "already-used":
        return "failed";
    }
  }
  if (error instanceof ScryptError) {
    switch (error.code) {
      case "insufficient-memory":
      case "unavailable":
        return "stretching_unavailable";
      case "unsupported-profile":
        return "app_too_old";
      case "invalid-input":
        return "failed";
    }
  }
  return "failed";
}

const isExpired = async (response: Response): Promise<boolean> =>
  response.status === 409 && (await readErrorKey(response)) === "proof_expired";

/**
 * Runs the flow. With `restarts` it runs once more from its beginning when the server
 * says that the proof came too late.
 */
async function runFlow(
  flow: { send: SendProofRequest; restarts: boolean },
  run: (sendAction: SendProofRequest, isRestart: boolean) => Promise<RunEnd>,
): Promise<PasswordProofResult> {
  let actionSent = false;
  const sendAction: SendProofRequest = (request) => {
    actionSent = true;
    return flow.send(request);
  };
  try {
    let end = await run(sendAction, false);
    if (flow.restarts && end.ok && (await isExpired(end.response))) {
      const second = await run(sendAction, true);
      // Given up before its action, it leaves the first answer as the outcome.
      if (second.ok || second.problem !== "cancelled") end = second;
    }
    return { ...end, actionSent };
  } catch (error) {
    return { ok: false, problem: readProblem(error), actionSent };
  }
}

/**
 * These do not start again by themselves after `proof_expired`. Somebody inside the
 * connection can let the action through and answer so all the same. A second run of
 * these would then fail for a reason that hides what the first one did.
 */
const RUNS_ONCE: ReadonlySet<string> = new Set<ProofPurposes[OpaqueServer]>([
  "change-password",
  "delete-account",
  "cancel-reset",
]);

/** Whether an action that went out may never be sent a second time without the person. */
export const runsOnce = (purpose: ProofPurposes[OpaqueServer]): boolean => RUNS_ONCE.has(purpose);

type ActionRequest = Omit<ProofRequest, "body" | "proof" | "sessionToken"> & {
  // Given by the flow: here it would go out unseen with the rest of the request.
  proof?: never;
  sessionToken?: never;
};

/**
 * Proves the password for one request and sends it. The result is the answer to that
 * request, or the reason why it was never sent.
 */
export function sendWithPasswordProof<Server extends OpaqueServer>(
  send: SendProofRequest,
  proof: Readonly<{
    server: Server;
    /** The base address that `send` uses. */
    serverUrl: string;
    purpose: ProofPurposes[Server];
    password: string;
    /** With `change-password` only. */
    newPassword?: AcceptedPassword;
    /** The name for a sign-in, the session for everything else. */
    account:
      | { login: string; deviceID?: string; sessionToken?: never }
      | { sessionToken: string; login?: never; deviceID?: never };
    /** The identifier that the path names. */
    target?: string;
    prepared?: PreparedSignIn;
    /** Looked at right before the action goes out. One that is out is not taken back. */
    signal?: AbortSignal;
    action: ActionRequest & {
      /** The body without any password; `registrationRecord` with `change-password` only. */
      buildBody(registrationRecord: string | undefined): Record<string, unknown>;
    };
  }>,
): Promise<PasswordProofResult> {
  const { account, action } = proof;
  const { login, deviceID, sessionToken } = account;
  const flow = { send, restarts: !runsOnce(proof.purpose) };
  return runFlow(flow, async (sendAction, isRestart) => {
    if ((proof.purpose === "sign-in") !== (login !== undefined)) {
      throw new OpaqueError("invalid-input");
    }
    const pending = await startProof({
      server: proof.server,
      serverUrl: proof.serverUrl,
      purpose: proof.purpose,
      password: proof.password,
      ...(proof.newPassword === undefined ? {} : { newPassword: proof.newPassword }),
      ...(proof.prepared && !isRestart ? { prepared: proof.prepared } : {}),
    });
    try {
      const first = await askFirst(send, {
        path: "/auth/opaque/start",
        sessionToken,
        body: {
          ...(login === undefined ? {} : { login }),
          ...(deviceID ? { device_id: deviceID } : {}),
          purpose: proof.purpose,
          server_name: pending.serverName,
          ke1: pending.ke1,
          ...(pending.registrationRequest === undefined
            ? {}
            : { registration_request: pending.registrationRequest }),
        },
      });
      if ("end" in first) return first.end;
      const { answer } = first;
      const proven = await pending.finish({
        ke2: answer.ke2,
        ksfProfile: answer.ksf_profile,
        registrationResponse: answer.registration_response,
        registrationMac: answer.registration_mac,
      });
      try {
        const { buildBody, ...request } = action;
        const body = JSON.stringify(buildBody(proven.registrationRecord));
        const header = proven.buildHeader({
          ticket: answer.ticket,
          target: proof.target ?? "",
          body: utf8ToBytes(body),
        });
        if (proof.signal?.aborted) return { ok: false, problem: "cancelled" };
        const response = await sendAction({
          ...request,
          ...(sessionToken === undefined ? {} : { sessionToken }),
          body,
          proof: header,
        });
        return { ok: true, response };
      } finally {
        proven.discard();
      }
    } finally {
      pending.discard();
    }
  });
}

/**
 * Makes the record of a password that is being set, for a registration, a guest's upgrade
 * or a reset, and sends the request that stores it. It never starts again by itself, for
 * the reason given at `RUNS_ONCE`.
 */
export function sendWithNewRecord(
  send: SendProofRequest,
  record: Readonly<{
    newPassword: AcceptedPassword;
    sessionToken?: string;
    /** What names the account beside `registration_request`: a login or a reset token. */
    register: Record<string, string>;
    /** As for a proof. */
    signal?: AbortSignal;
    action: ActionRequest & {
      /** `login`: the name that the server gave with its answer, where it names the account. */
      buildBody(made: {
        ticket: string;
        registrationRecord: string;
        login: string | undefined;
      }): Record<string, unknown>;
    };
    /** The server names the account: an answer without a name is none. */
    isNamedByServer?: boolean;
  }>,
): Promise<PasswordProofResult> {
  const { sessionToken, action } = record;
  return runFlow({ send, restarts: false }, async (sendAction) => {
    const pending = await startNewRecord(record.newPassword);
    try {
      const first = await askFirst(send, {
        path: "/auth/opaque/register",
        sessionToken,
        body: { ...record.register, registration_request: pending.registrationRequest },
      });
      if ("end" in first) return first.end;
      const { ticket, registration_response, ksf_profile } = first.answer;
      const login =
        typeof first.answer.login === "string" && first.answer.login !== ""
          ? first.answer.login
          : undefined;
      if (
        typeof ticket !== "string" ||
        ticket === "" ||
        (record.isNamedByServer && login === undefined)
      ) {
        return { ok: false, problem: "server_answer_unusable" };
      }
      const registrationRecord = await pending.finish({
        registrationResponse: registration_response,
        ksfProfile: ksf_profile,
      });
      const { buildBody, ...request } = action;
      if (record.signal?.aborted) return { ok: false, problem: "cancelled" };
      const response = await sendAction({
        ...request,
        ...(sessionToken === undefined ? {} : { sessionToken }),
        body: JSON.stringify(buildBody({ ticket, registrationRecord, login })),
      });
      return { ok: true, response };
    } finally {
      pending.discard();
    }
  });
}
