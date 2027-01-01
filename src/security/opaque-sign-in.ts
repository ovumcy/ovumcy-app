import { equalBytes } from "@noble/curves/utils.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import { OpaqueError } from "./opaque-error";
import { selectStretchProfile, stretchOprfOutput } from "./opaque-key-stretching";
import { type AcceptedPassword, encodePassword } from "./opaque-password-rules";
import {
  buildCurveTable,
  createKeyShare,
  discardStep,
  finishRegistration,
  finishSignIn,
  type KeyShare,
  type RegistrationStep,
  splitMessage,
  startRegistration,
  startSignIn,
} from "./opaque-protocol";

/**
 * Sign-in without sending the password: what section 2.6.1 of
 * docs/security/protocol/CRYPTOGRAPHIC_PROTOCOL_SPECIFICATION.md adds to OPAQUE.
 * It knows neither network nor storage. Errors are an `OpaqueError`, or a
 * `ScryptError` from the key stretching, which never means a wrong password.
 */

type Bytes = Uint8Array;

type SharedPurpose =
  | "sign-in"
  | "change-password"
  | "recovery-code"
  | "totp-enroll"
  | "totp-disable"
  | "delete-account"
  | "cancel-reset"
  | "recovery-key";

export type ProofPurposes = {
  sync: SharedPurpose | "remove-device" | "state-write" | "rekey";
  account: SharedPurpose | "state-permission";
};
export type OpaqueServer = keyof ProofPurposes;

const REGISTRATION_MAC_BYTES = 32;

function decodeMessage(text: unknown): Bytes {
  let bytes: Bytes | undefined;
  try {
    if (typeof text === "string") bytes = toByteArray(text);
  } catch {
    // Refused below.
  }
  // One text for one message: base64-js also takes other spellings.
  if (!bytes || fromByteArray(bytes) !== text) throw new OpaqueError("invalid-answer");
  return bytes;
}

/** An answer is parsed JSON, so it can be anything. */
function requireObject<Answer>(answer: Answer): Answer {
  if (typeof answer !== "object" || answer === null) throw new OpaqueError("invalid-answer");
  return answer;
}

function u32Prefixed(text: string): Bytes {
  const value = utf8ToBytes(text);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, value.length);
  return concatBytes(length, value);
}

/** Lets taps and key presses through between two pieces of work. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function withPassword<Result>(typed: string, start: (password: Bytes) => Result): Result {
  const password = encodePassword(typed);
  try {
    return start(password);
  } finally {
    password.fill(0);
  }
}

export type PreparedSignIn = {
  /** Resolves when the work is done, or given up. Nobody has to wait for it. */
  readonly ready: Promise<void>;
  /** Gives the key once, and nothing when it is not made yet. Ends the preparation. */
  take(): KeyShare | undefined;
  /** For the moment when the screen closes. */
  discard(): void;
};

/**
 * Does the part of a proof that needs no password, in pieces, while the person is
 * still typing. Call it when a screen that asks for the password opens.
 */
export function prepareSignIn(): PreparedSignIn {
  let share: KeyShare | undefined;
  let ended = false;
  const prepare = async () => {
    await pause();
    if (ended) return;
    buildCurveTable();
    await pause();
    if (ended) return;
    share = createKeyShare();
  };
  const take = () => {
    ended = true;
    const taken = share;
    share = undefined;
    return taken;
  };
  return {
    // The proof makes its own key then, and reports what is wrong.
    ready: prepare().catch(() => undefined),
    take,
    discard() {
      const taken = take();
      if (taken) discardStep(taken);
    },
  };
}

/** The answer to `POST /auth/opaque/register`; the fields are not checked yet. */
export type NewRecordAnswer = Readonly<{ registrationResponse: unknown; ksfProfile: number }>;

export type PendingNewRecord = {
  readonly registrationRequest: string;
  /** Checks the answer and gives `registration_record`. Works once. */
  finish(answer: NewRecordAnswer): Promise<string>;
  /** Overwrites the secrets when no answer comes. */
  discard(): void;
};

async function makeRecord(step: RegistrationStep, profile: number, response: Bytes) {
  const record = await finishRegistration(
    { stretch: (oprfOutput) => stretchOprfOutput(profile, oprfOutput) },
    step,
    response,
  );
  const text = fromByteArray(record);
  // It holds the masking key.
  record.fill(0);
  return text;
}

/** The record of a new account or of a reset. */
export async function startNewRecord(password: AcceptedPassword): Promise<PendingNewRecord> {
  await pause();
  const step = withPassword(password, startRegistration);
  const discard = () => discardStep(step);
  return {
    registrationRequest: fromByteArray(step.request),
    async finish(answer) {
      try {
        const { registrationResponse, ksfProfile } = requireObject(answer);
        selectStretchProfile(ksfProfile);
        return await makeRecord(step, ksfProfile, decodeMessage(registrationResponse));
      } finally {
        discard();
      }
    },
    discard,
  };
}

/** The answer to `POST /auth/opaque/start`; the fields are not checked yet. */
export type ProofAnswer = Readonly<{
  ke2: unknown;
  ksfProfile: number;
  /** Both for a password change only. */
  registrationResponse?: unknown;
  registrationMac?: unknown;
}>;

export type PendingProof = {
  /** `server_name` of the request: both sides compute with it. */
  readonly serverName: string;
  readonly ke1: string;
  /** For a password change. */
  readonly registrationRequest?: string;
  /** Checks the answer. Works once. */
  finish(answer: ProofAnswer): Promise<Proof>;
  /** Overwrites the secrets when no answer comes. A running `finish` then gives no proof. */
  discard(): void;
};

export type Proof = {
  /** For a password change: goes into the body before `buildHeader`. */
  readonly registrationRecord?: string;
  /**
   * The value of `Ovumcy-Proof` for one request with exactly this body. `target`
   * is the identifier that the path names, otherwise empty. Works once.
   */
  buildHeader(action: Readonly<{ ticket: unknown; target: string; body: Bytes }>): string;
  /** Overwrites the session key when no request is sent. */
  discard(): void;
};

/** Visible ASCII without the dot that separates the parts of the header. */
const TICKET = /^[!-\-/-~]+$/;

function createProof(
  purpose: string,
  { ke3, sessionKey }: { ke3: Bytes; sessionKey: Bytes },
  registrationRecord: string | undefined,
): Proof {
  let used = false;
  const discard = () => {
    used = true;
    sessionKey.fill(0);
  };
  return {
    ...(registrationRecord === undefined ? {} : { registrationRecord }),
    buildHeader({ ticket, target, body }) {
      if (used) throw new OpaqueError("already-used");
      try {
        if (typeof ticket !== "string" || !TICKET.test(ticket)) {
          throw new OpaqueError("invalid-answer");
        }
        const confirm = hmac(
          sha256,
          sessionKey,
          concatBytes(
            utf8ToBytes("ovumcy/v2/opaque-confirm"),
            u32Prefixed(purpose),
            u32Prefixed(target),
            sha256(body),
          ),
        );
        return `${ticket}.${fromByteArray(ke3)}.${fromByteArray(confirm)}`;
      } finally {
        discard();
      }
    },
    discard,
  };
}

/**
 * The host alone, as the URL standard writes it: lower case, a number address in
 * its one form, IPv6 in brackets. A final dot goes, as it does on the server.
 */
export function readServerName(serverUrl: string): string {
  let name = "";
  try {
    name = new URL(serverUrl).hostname.replace(/\.$/, "");
  } catch {
    // Refused below.
  }
  if (!name) throw new OpaqueError("invalid-input");
  return name;
}

/**
 * Starts the proof that the person knows the password. `newPassword` belongs to
 * `change-password` and to no other purpose.
 */
export async function startProof<Server extends OpaqueServer>(
  request: Readonly<{
    server: Server;
    purpose: ProofPurposes[Server];
    password: string;
    newPassword?: AcceptedPassword;
    /** The address that both requests go to. */
    serverUrl: string;
    prepared?: PreparedSignIn;
  }>,
): Promise<PendingProof> {
  const { server, purpose, password, newPassword, prepared } = request;
  if ((purpose === "change-password") !== (newPassword !== undefined)) {
    throw new OpaqueError("invalid-input");
  }
  // The server sees neither password, so it cannot refuse this.
  if (newPassword?.normalize("NFC") === password.normalize("NFC")) {
    throw new OpaqueError("invalid-input");
  }
  const serverName = readServerName(request.serverUrl);
  await pause();
  const share = prepared?.take() ?? createKeyShare();
  let signIn: ReturnType<typeof startSignIn>;
  let newRecord: RegistrationStep | undefined;
  try {
    if (newPassword !== undefined) {
      newRecord = withPassword(newPassword, startRegistration);
      await pause();
    }
    signIn = withPassword(password, (bytes) => startSignIn(bytes, share));
  } catch (error) {
    discardStep(share);
    if (newRecord) discardStep(newRecord);
    throw error;
  }

  let discarded = false;
  const wipe = () => {
    discardStep(signIn);
    if (newRecord) discardStep(newRecord);
  };
  return {
    serverName,
    ke1: fromByteArray(signIn.ke1),
    ...(newRecord ? { registrationRequest: fromByteArray(newRecord.request) } : {}),
    async finish(answer) {
      let session: Awaited<ReturnType<typeof finishSignIn>> | undefined;
      try {
        const { ksfProfile } = requireObject(answer);
        selectStretchProfile(ksfProfile);
        const ke2 = decodeMessage(answer.ke2);
        const change = newRecord && {
          step: newRecord,
          response: decodeMessage(answer.registrationResponse),
          mac: splitMessage(decodeMessage(answer.registrationMac), REGISTRATION_MAC_BYTES)[0],
        };
        session = await finishSignIn(
          {
            context: utf8ToBytes(
              `ovumcy/v2/opaque-context/${server}/${ksfProfile}/${purpose}/${serverName}`,
            ),
            stretch: (oprfOutput) => stretchOprfOutput(ksfProfile, oprfOutput),
          },
          signIn,
          ke2,
        );
        let record: string | undefined;
        if (change) {
          const expectedMac = hmac(
            sha256,
            session.sessionKey,
            concatBytes(
              utf8ToBytes("ovumcy/v2/opaque-new-record"),
              Uint8Array.of(ksfProfile),
              change.step.request,
              change.response,
            ),
          );
          if (!equalBytes(change.mac, expectedMac)) throw new OpaqueError("server-not-proven");
          record = await makeRecord(change.step, ksfProfile, change.response);
        }
        // Nobody would overwrite the session key of a proof that nobody waits for.
        if (discarded) throw new OpaqueError("already-used");
        return createProof(purpose, session, record);
      } catch (error) {
        session?.sessionKey.fill(0);
        throw error;
      } finally {
        wipe();
      }
    },
    discard() {
      discarded = true;
      wipe();
    },
  };
}
