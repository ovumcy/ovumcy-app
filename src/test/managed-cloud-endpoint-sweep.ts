import type { ManagedCloudAPIClient } from "../sync/managed-cloud-api-client";
import { acceptedPassword } from "./accepted-password";
import { NEW_TYPED_PASSWORD, TYPED_PASSWORD } from "./typed-passwords";

const newPassword = acceptedPassword(NEW_TYPED_PASSWORD);

// Typed against the client, so a new endpoint fails to compile until it is
// listed here and covered by the sweep. A method that can carry a password is
// called with one.
export const MANAGED_CLOUD_ENDPOINTS: {
  [K in keyof ManagedCloudAPIClient]: (
    client: ManagedCloudAPIClient,
  ) => Promise<unknown>;
} = {
  register: (c) => c.register({ password: acceptedPassword(TYPED_PASSWORD) }),
  login: (c) => c.login({ login: "a3f9-0c12-77be-4d01", password: TYPED_PASSWORD }),
  logout: (c) => c.logout({ sessionToken: "s", refreshToken: "r" }),
  deleteAccount: (c) => c.deleteAccount("s", { currentPassword: TYPED_PASSWORD }),
  changePassword: (c) =>
    c.changePassword("s", { currentPassword: TYPED_PASSWORD, newPassword }),
  forgotPassword: (c) => c.forgotPassword({} as never),
  resetPassword: (c) => c.resetPassword({ resetToken: "t", newPassword }),
  cancelPendingPasswordReset: (c) =>
    c.cancelPendingPasswordReset("s", { currentPassword: TYPED_PASSWORD }),
  regenerateRecoveryCode: (c) =>
    c.regenerateRecoveryCode("s", { currentPassword: TYPED_PASSWORD }),
  replaceRecoveryKey: (c) =>
    c.replaceRecoveryKey("s", {
      recoveryKeyPackage: {},
      currentPassword: TYPED_PASSWORD,
    } as never),
  issueStatePermission: (c) =>
    c.issueStatePermission("s", {
      currentPassword: TYPED_PASSWORD,
      operation: "phrase_change",
      recoveryKeyID: "00",
    }),
  startTOTPEnrollment: (c) => c.startTOTPEnrollment("s", { currentPassword: TYPED_PASSWORD }),
  verifyTOTPEnrollment: (c) => c.verifyTOTPEnrollment("s", {} as never),
  disableTOTP: (c) => c.disableTOTP("s", { currentPassword: TYPED_PASSWORD, code: "123456" }),
  completeTOTPChallenge: (c) => c.completeTOTPChallenge({} as never),
  refreshSession: (c) => c.refreshSession("r"),
  getSession: (c) => c.getSession("s"),
  createSyncSession: (c) => c.createSyncSession("s"),
  getBillingSnapshot: (c) => c.getBillingSnapshot("s"),
  registerPlayPurchase: (c) => c.registerPlayPurchase("s", "purchase-token"),
  getEntitlementToken: (c) => c.getEntitlementToken("s"),
  getPartnerAccess: (c) => c.getPartnerAccess("s"),
  getPartnerProjection: (c) => c.getPartnerProjection("s", "grant-1"),
  issuePartnerInvite: (c) => c.issuePartnerInvite("s", {} as never),
  acceptPartnerInvite: (c) => c.acceptPartnerInvite("s", "invite-token"),
  acceptPartnerInviteAsGuest: (c) => c.acceptPartnerInviteAsGuest("invite-token"),
  upgradeGuestAccount: (c) =>
    c.upgradeGuestAccount("s", { password: acceptedPassword(TYPED_PASSWORD) }),
  revokePartnerInvite: (c) => c.revokePartnerInvite("s", "invite-1"),
  revokePartnerGrant: (c) => c.revokePartnerGrant("s", "grant-1"),
  upsertPartnerProjection: (c) =>
    c.upsertPartnerProjection("s", "grant-1", { ciphertextSize: 1 } as never),
};
