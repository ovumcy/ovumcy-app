export type OpaqueErrorCode =
  /** A wrong password, a name without an account or a wrong record: nothing tells them apart. */
  | "name-or-password-wrong"
  /** A received value has the wrong form: its length, its base64, or it is no usable point. */
  | "invalid-answer"
  /** The server did not prove that it holds the record, or did not authenticate its answer. */
  | "server-not-proven"
  /** More than 1,024 bytes; no account has such a password. */
  | "password-too-long"
  /** An input of the caller has the wrong length or combination; a defect of the caller. */
  | "invalid-input"
  /** A step or a prepared key was used a second time; a defect of the caller. */
  | "already-used";

const MESSAGES: Record<OpaqueErrorCode, string> = {
  "name-or-password-wrong": "Name or password is wrong",
  "invalid-answer": "Invalid answer to the sign-in",
  "server-not-proven": "The server did not prove itself",
  "password-too-long": "Password is too long",
  "invalid-input": "Invalid sign-in input",
  "already-used": "Sign-in step was already used",
};

/** Carries a code and a fixed text only: no cause, no received value, no secret. */
export class OpaqueError extends Error {
  readonly code: OpaqueErrorCode;

  constructor(code: OpaqueErrorCode) {
    super(MESSAGES[code]);
    this.name = "OpaqueError";
    this.code = code;
  }
}
