import type {
  ManagedCloudPartnerAccessOverview,
  ManagedCloudPartnerInvite,
} from "../../../sync/managed-cloud-api-client";

// Only invites still awaiting a response: an accepted invite already shows up as
// an active grant, and a revoked or expired one can no longer be accepted. An
// unparseable expiry stays listed so it can still be revoked.
export function listPendingPartnerInvites(
  overview: ManagedCloudPartnerAccessOverview | null,
  nowMs: number,
): ManagedCloudPartnerInvite[] {
  return (overview?.owned.invites ?? []).filter(
    (invite) =>
      !invite.acceptedAt &&
      !invite.revokedAt &&
      !(Date.parse(invite.expiresAt) <= nowMs),
  );
}
