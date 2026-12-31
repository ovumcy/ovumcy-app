import { getPartnerCopy } from "../i18n/partner-copy";
import type { InterfaceLanguage } from "../models/profile";
import type { PartnerShareSecretStore } from "../security/partner-share-secret-store";
import type { SyncSecretStore } from "../security/sync-secret-store";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import type {
  ManagedCloudPartnerAccessGrant,
  ManagedCloudPartnerAccessOverview,
} from "../sync/managed-cloud-api-client";
import type { SyncMode } from "../sync/sync-contract";
import { formatBackupSyncLastSeen } from "./backup-sync-view-service";
import { withdrawAllDataSharingConsent } from "./data-sharing-consent-service";
import {
  loadManagedPartnerAccess,
  revokeManagedPartnerGrant,
  revokeManagedPartnerInvite,
} from "./managed-partner-access-service";
import { clearManagedPartnerGrantKey } from "./managed-partner-share-service";
import { listPendingPartnerInvites } from "./pending-partner-invites";

export type DataSharingConsentWithdrawalDeps = {
  partnerShareSecretStore: PartnerShareSecretStore;
  storage: LocalAppStorage;
  syncSecretStore: SyncSecretStore;
};

export type PartnerGrantsToRevoke = {
  grants: ManagedCloudPartnerAccessGrant[];
  /** Invites nobody has accepted yet: each could still become a grant. */
  pendingInviteIDs: string[];
  /** Partner access may exist that this plan does not name, so nothing is clean. */
  accessMayRemain: boolean;
  /** The cloud session has ended, so this device can neither list nor revoke. */
  signedOut: boolean;
  /** The saved mode, never the screen's unsaved draft. */
  syncMode: SyncMode;
};

function isSignedOutError(errorCode: string): boolean {
  return errorCode === "not_connected" || errorCode === "unauthorized";
}

/** Whether the listing shows a live grant or an invite that can still be accepted. */
export function hasOpenPartnerAccess(
  overview: ManagedCloudPartnerAccessOverview | null,
  now: Date,
): boolean {
  return (
    (overview?.owned.grants ?? []).some((grant) => !grant.revokedAt) ||
    listPendingPartnerInvites(overview, now.getTime()).length > 0
  );
}

/**
 * The live grants and pending invites this owner issued, which the withdrawal
 * revokes. None unless a partner-share consent is stored (any revision); access
 * the last listing still shows then stays, and the plan says so. The listing is
 * fetched fresh so the confirm names every live partner; when that fails, the
 * screen's last listing stands in and the plan says that access may remain.
 */
export async function loadPartnerGrantsToRevokeOnWithdrawal(
  deps: DataSharingConsentWithdrawalDeps,
  lastOverview: ManagedCloudPartnerAccessOverview | null,
  now: Date,
): Promise<PartnerGrantsToRevoke> {
  const record = await deps.storage.readSyncPreferencesRecord();
  const syncMode = record.mode;
  const none = { grants: [], pendingInviteIDs: [], syncMode };
  if (record.dataSharingConsent?.partner_share === undefined) {
    return {
      ...none,
      accessMayRemain: hasOpenPartnerAccess(lastOverview, now),
      signedOut: false,
    };
  }
  const fresh = await loadManagedPartnerAccess(
    deps.syncSecretStore,
    syncMode,
  ).catch(() => null);
  if (fresh && !fresh.ok && isSignedOutError(fresh.errorCode)) {
    return { ...none, accessMayRemain: true, signedOut: true };
  }
  const overview = fresh?.ok ? fresh.value : lastOverview;
  return {
    grants: (overview?.owned.grants ?? []).filter((grant) => !grant.revokedAt),
    pendingInviteIDs: listPendingPartnerInvites(overview, now.getTime()).map(
      (invite) => invite.id,
    ),
    accessMayRemain: !fresh?.ok,
    signedOut: false,
    syncMode,
  };
}

export type DataSharingConsentWithdrawalResult = {
  revokedGrantIDs: string[];
  failedGrantIDs: string[];
  revokedInviteIDs: string[];
  failedInviteIDs: string[];
  keyCleanupFailed: boolean;
  /** The cloud session ended while the revokes ran. */
  signedOut: boolean;
};

/**
 * Withdraws every stored consent, then revokes each grant. The local
 * withdrawal comes first: if it fails nothing is revoked, and a revoke that
 * fails afterwards leaves a live grant that no longer receives updates.
 * A revoked grant loses its local key and generation counter, as a single
 * revoke does; the anti-replay marker for its invite stays. The server cancels
 * every pending invite together with a grant, so the invites are revoked one
 * by one only when no grant was.
 */
export async function withdrawDataSharingConsentAndRevokePartnerGrants(
  deps: DataSharingConsentWithdrawalDeps,
  syncMode: SyncMode,
  grantIDs: readonly string[],
  pendingInviteIDs: readonly string[],
): Promise<DataSharingConsentWithdrawalResult> {
  await withdrawAllDataSharingConsent(deps.storage);

  const result: DataSharingConsentWithdrawalResult = {
    revokedGrantIDs: [],
    failedGrantIDs: [],
    revokedInviteIDs: [],
    failedInviteIDs: [],
    keyCleanupFailed: false,
    signedOut: false,
  };
  for (const grantID of grantIDs) {
    const revoked = await revokeManagedPartnerGrant(
      deps.syncSecretStore,
      syncMode,
      grantID,
    ).catch(() => null);
    if (!revoked?.ok) {
      result.failedGrantIDs.push(grantID);
      result.signedOut ||= revoked !== null && isSignedOutError(revoked.errorCode);
      continue;
    }
    result.revokedGrantIDs.push(grantID);
    try {
      await clearManagedPartnerGrantKey(deps.partnerShareSecretStore, grantID);
    } catch {
      result.keyCleanupFailed = true;
    }
  }
  if (result.revokedGrantIDs.length > 0) {
    return result;
  }
  for (const inviteID of pendingInviteIDs) {
    const revoked = await revokeManagedPartnerInvite(
      deps.syncSecretStore,
      syncMode,
      inviteID,
    ).catch(() => null);
    if (revoked?.ok) {
      result.revokedInviteIDs.push(inviteID);
      continue;
    }
    result.failedInviteIDs.push(inviteID);
    result.signedOut ||= revoked !== null && isSignedOutError(revoked.errorCode);
  }
  return result;
}

/** One line per partner, in the words the partner-access list uses. */
export function buildPartnerRevokeConfirmLines(
  grants: readonly ManagedCloudPartnerAccessGrant[],
  language: InterfaceLanguage,
): string[] {
  const copy = getPartnerCopy(language);
  return grants.map((grant) =>
    [
      copy.activePartnerLabel,
      grant.accessLevel === "full"
        ? copy.accessLevelFull
        : copy.accessLevelSummary,
      `${copy.lastSeenLabel}: ${formatBackupSyncLastSeen(grant.lastSeenAt, language, copy.lastSeenNever)}`,
    ].join(" · "),
  );
}
