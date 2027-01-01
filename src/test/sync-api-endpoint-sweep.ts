import { acceptedPassword } from "./accepted-password";
import type { SyncAPIClient } from "../sync/sync-api-client";
import { NEW_TYPED_PASSWORD, TYPED_PASSWORD } from "./typed-passwords";

// One call per client method, so a transport sweep (redirect refusal, request
// timeout) covers every endpoint; a new method fails the sweep's key check.
// A method that can carry a password is called with one.
export const SYNC_ENDPOINTS: Record<
  keyof SyncAPIClient,
  (client: SyncAPIClient) => Promise<unknown>
> = {
  attachDevice: (c) => c.attachDevice("s", { deviceID: "d", deviceLabel: "Phone" }),
  listDevices: (c) => c.listDevices("s"),
  removeDevice: (c) =>
    c.removeDevice("s", { deviceID: "d" }, { currentPassword: TYPED_PASSWORD }),
  getBlob: (c) => c.getBlob("s"),
  getCapabilities: (c) => c.getCapabilities("s"),
  getRecoveryKey: (c) => c.getRecoveryKey("s"),
  getSession: (c) => c.getSession("s"),
  login: (c) => c.login({ login: "a", password: TYPED_PASSWORD }),
  logout: (c) => c.logout("s"),
  deleteAccount: (c) => c.deleteAccount("s", { currentPassword: TYPED_PASSWORD }),
  putBlob: (c) =>
    c.putBlob("s", {
      schemaVersion: 3,
      generation: 1,
      checksumSHA256: "00",
      ciphertextBase64: "AA==",
    }),
  getRegistry: (c) => c.getRegistry("s", { fromSeq: 0 }),
  getEpochDelivery: (c) => c.getEpochDelivery("s", { deviceID: "d" }),
  getRecoveryPackage: (c) => c.getRecoveryPackage("s"),
  putBackup: (c) =>
    c.putBackup("s", {
      blob: { schemaVersion: 6, generation: 1, checksumSHA256: "00", ciphertextBase64: "AA==" },
      replaced: null,
    }),
  writeState: (c) =>
    c.writeState("s", {
      operation: "append",
      entries: [],
      deliveries: [],
      recoveryPackage: null,
      blob: null,
      expectedEntry: null,
      replaced: null,
      authorization: { currentPassword: TYPED_PASSWORD },
    }),
  replaceRecoveryPackage: (c) =>
    c.replaceRecoveryPackage("s", {
      recoveryPackage: { body: "AA==", sig: "00" },
      replaces: "00",
      sig: "00",
      expectedEntry: "00",
      expectedGeneration: 0,
    }),
  putRecoveryKey: (c) =>
    c.putRecoveryKey(
      "s",
      {
        algorithm: "xchacha20poly1305",
        kdf: "bip39_seed_hkdf_sha256",
        mnemonicWordCount: 12,
        wrapNonceHex: "00",
        wrappedMasterKeyHex: "00",
        phraseFingerprintHex: "00",
        updatedAt: "2026-01-01T00:00:00Z",
      } as never,
      { currentPassword: TYPED_PASSWORD },
    ),
  rekey: (c) =>
    c.rekey(
      "s",
      {
        recoveryKey: {
          algorithm: "xchacha20poly1305",
          kdf: "bip39_seed_hkdf_sha256",
          mnemonicWordCount: 12,
          wrapNonceHex: "00",
          wrappedMasterKeyHex: "00",
          phraseFingerprintHex: "00",
          updatedAt: "2026-01-01T00:00:00Z",
        } as never,
        blob: { schemaVersion: 3, generation: 1, checksumSHA256: "00", ciphertextBase64: "AA==" },
        expectedGeneration: 0,
      },
      { currentPassword: TYPED_PASSWORD },
    ),
  register: (c) => c.register({ login: "a", password: acceptedPassword(TYPED_PASSWORD) }),
  changePassword: (c) =>
    c.changePassword("s", { currentPassword: TYPED_PASSWORD, newPassword: acceptedPassword(NEW_TYPED_PASSWORD) }),
  forgotPassword: (c) => c.forgotPassword({ login: "a", recoveryCode: "r" }),
  resetPassword: (c) => c.resetPassword({ resetToken: "t", newPassword: acceptedPassword(NEW_TYPED_PASSWORD) }),
  cancelPendingPasswordReset: (c) =>
    c.cancelPendingPasswordReset("s", { currentPassword: TYPED_PASSWORD, code: "123456" }),
  regenerateRecoveryCode: (c) =>
    c.regenerateRecoveryCode("s", { currentPassword: TYPED_PASSWORD }),
  startTOTPEnrollment: (c) => c.startTOTPEnrollment("s", { currentPassword: TYPED_PASSWORD }),
  verifyTOTPEnrollment: (c) => c.verifyTOTPEnrollment("s", { code: "123456" }),
  disableTOTP: (c) => c.disableTOTP("s", { currentPassword: TYPED_PASSWORD, code: "123456" }),
  completeTOTPChallenge: (c) => c.completeTOTPChallenge({ challengeID: "c", code: "123456" }),
};
