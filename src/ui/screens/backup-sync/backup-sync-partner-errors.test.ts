import { getPartnerCopy } from "../../../i18n/partner-copy";
import { syncProofCopy } from "../../../i18n/sync-proof-copy";
import { SYNC_PROOF_ERROR_CODES } from "../../../sync/sync-proof-error";
import {
  resolveGuestUpgradeErrorMessage,
  resolvePartnerErrorMessage,
} from "./backup-sync-partner-errors";

const copy = getPartnerCopy("en");

describe("resolvePartnerErrorMessage", () => {
  it.each([
    ["not_connected", copy.errors.notConnected],
    ["unauthorized", copy.errors.sessionExpired],
    ["invalid_partner_invite", copy.errors.invalidPartnerInvite],
    ["partner_invite_not_found", copy.errors.partnerInviteNotFound],
    ["partner_invite_expired", copy.errors.partnerInviteExpired],
    ["partner_access_unavailable", copy.errors.partnerAccessUnavailable],
    ["partner_access_not_found", copy.errors.partnerAccessNotFound],
    ["partner_invite_limit_reached", copy.errors.partnerInviteLimitReached],
    ["partner_grant_limit_reached", copy.errors.partnerGrantLimitReached],
    ["partner_grant_rekeyed", copy.grantReshareRequiredHint],
    ["rate_limited", copy.errors.rateLimited],
    ["network_failed", copy.errors.networkFailed],
  ])("maps %s to its dedicated copy", (errorCode, expected) => {
    expect(resolvePartnerErrorMessage(errorCode, copy)).toBe(expected);
  });

  it("falls back to the generic message for an unmapped error code", () => {
    expect(resolvePartnerErrorMessage("some_future_code", copy)).toBe(
      copy.errors.generic,
    );
  });
});

describe("resolveGuestUpgradeErrorMessage", () => {
  it.each([
    ["unauthorized", copy.guestUpgrade.errors.unauthorized],
    ["account_not_guest", copy.guestUpgrade.alreadyUpgradedMessage],
    [
      "invalid_registration_input",
      copy.guestUpgrade.errors.invalidRegistrationInput,
    ],
    ["registration_failed", copy.guestUpgrade.errors.registrationFailed],
    ["rate_limited", copy.guestUpgrade.errors.rateLimited],
    // network_failed deliberately reuses the shared (non-guestUpgrade) copy
    // key -- see the doc comment on resolveGuestUpgradeErrorMessage.
    ["network_failed", copy.errors.networkFailed],
  ])("maps %s to its dedicated copy", (errorCode, expected) => {
    expect(resolveGuestUpgradeErrorMessage(errorCode, copy, syncProofCopy.en)).toBe(expected);
  });

  it.each(SYNC_PROOF_ERROR_CODES)("tells %s in the sentence of the proof", (errorCode) => {
    expect(resolveGuestUpgradeErrorMessage(errorCode, copy, syncProofCopy.en)).toBe(
      syncProofCopy.en[errorCode],
    );
  });

  it("falls back to the guest-upgrade generic message for an unmapped error code", () => {
    expect(resolveGuestUpgradeErrorMessage("some_future_code", copy, syncProofCopy.en)).toBe(
      copy.guestUpgrade.errors.generic,
    );
  });
});
