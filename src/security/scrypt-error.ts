export type ScryptParameters = Readonly<{
  N: number;
  r: number;
  p: number;
  /** Bytes of output. */
  length: number;
}>;

export type ScryptErrorCode =
  /** The server named a key-stretching profile that this build does not accept. */
  | "unsupported-profile"
  /** The input has the wrong length; a defect of the caller. */
  | "invalid-input"
  /** The device could not give the memory. Never to be shown as a wrong password. */
  | "insufficient-memory"
  /** No scrypt here: the native module is missing or did not work. */
  | "unavailable";

const MESSAGES: Record<ScryptErrorCode, string> = {
  "unsupported-profile": "Unsupported key-stretching profile",
  "invalid-input": "Invalid key-stretching input",
  "insufficient-memory": "Not enough memory for key stretching",
  unavailable: "Key stretching is not available",
};

/** Carries a code and a fixed text only: no cause, no input, no output. */
export class ScryptError extends Error {
  readonly code: ScryptErrorCode;

  constructor(code: ScryptErrorCode) {
    super(MESSAGES[code]);
    this.name = "ScryptError";
    this.code = code;
  }
}
