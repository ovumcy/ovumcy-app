import { useRef, useState } from "react";
import { Platform } from "react-native";

import {
  acceptManagedPartnerInvite,
  issueManagedPartnerInvite,
  revokeManagedPartnerGrant,
  revokeManagedPartnerInvite,
} from "../../../services/managed-partner-access-service";
import { acceptBackupSyncPartnerInviteAsGuest } from "../../../services/backup-sync-screen-service";
import {
  clearManagedPartnerGrantKey,
  storeAcceptedManagedPartnerGrantKey,
  storeIssuedManagedPartnerInviteKey,
} from "../../../services/managed-partner-share-service";
import {
  clearManagedPartnerInviteToken,
  readManagedPartnerInviteSecret,
  readManagedPartnerInviteToken,
} from "../../../security/managed-partner-invite-token-buffer";
import { derivePartnerShareKeyHex } from "../../../security/partner-share-crypto";
import { isPartnerShareStoreClearedError } from "../../../security/partner-share-secret-store";
import { readManagedEstablishCount } from "../../../sync/managed-session-refresh-service";
import { selectDeviceAuthGateCopy } from "../../../i18n/device-auth-gate-copy";
import { openConfirmation } from "../../confirm/open-confirmation";
import { runDeviceAuthGate } from "../device-auth-gate";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";
import type { ManagedCloudPartnerAccessLevel } from "../../../sync/managed-cloud-api-client";
import { resolvePartnerErrorMessage } from "./backup-sync-partner-errors";
import { listPendingPartnerInvites } from "../../../services/pending-partner-invites";
import { withdrawDataSharingConsent } from "../../../services/data-sharing-consent-service";

function isInviteSecretUsable(inviteToken: string, inviteSecretHex: string): boolean {
  if (inviteSecretHex.length === 0) {
    return false;
  }
  try {
    derivePartnerShareKeyHex(inviteToken, inviteSecretHex);
    return true;
  } catch {
    return false;
  }
}

type AcceptedGrantAwaitingKey = {
  inviteToken: string;
  grant: Parameters<typeof storeAcceptedManagedPartnerGrantKey>[1];
  // Read before the accept request, so a partner-share clear since then still
  // refuses the store.
  clearEpoch: number;
  // The session the grant was accepted under: any establish since (a sign-out
  // and sign-in keeps the partner-share epoch) drops the held grant.
  establishCount: number;
};

/**
 * Partner-access concern (managed-only): issuing/accepting/revoking invites and
 * grants and opening the read-only shared surface. The pending-invite buffer
 * and partner-access snapshot live on the shared core (they cross session
 * boundaries handled elsewhere); this hook owns the owner-side UI state and the
 * per-action share-key lifecycle.
 */
export function useBackupSyncPartnerAccess(core: BackupSyncSessionCore) {
  const acceptedGrantAwaitingKey = useRef<AcceptedGrantAwaitingKey | null>(null);
  const {
    readCurrentTime,
    language,
    partnerCopy,
    partnerShareSecretStore,
    pendingPartnerInviteToken,
    reloadPartnerAccess,
    resetPartnerFeedback,
    router,
    setPartnerErrorMessage,
    setPartnerStatusMessage,
    setPendingPartnerInviteToken,
    setState,
    state,
    storage,
    syncSecretStore,
    viewData,
  } = core;

  const [partnerInviteAccessLevel, setPartnerInviteAccessLevel] =
    useState<ManagedCloudPartnerAccessLevel>("summary");
  const [partnerInviteLink, setPartnerInviteLink] = useState("");
  // The invite the shown link was issued for; empty when unknown.
  const [partnerInviteLinkInviteID, setPartnerInviteLinkInviteID] = useState("");
  const [isPartnerBusy, setIsPartnerBusy] = useState(false);

  // Read before any accept call: accepting consumes the single-use invite,
  // so a link without its secret — or a secret buffered for another
  // token, or a token or secret the key derivation would refuse — must fail
  // before it is redeemed. The derived key is discarded; it is only the
  // same check the post-accept key storage runs.
  function readPendingInviteSecretOrReport(): string {
    const inviteSecretHex =
      readManagedPartnerInviteToken() === pendingPartnerInviteToken
        ? readManagedPartnerInviteSecret()
        : "";
    if (isInviteSecretUsable(pendingPartnerInviteToken, inviteSecretHex)) {
      return inviteSecretHex;
    }
    setPartnerErrorMessage(
      resolvePartnerErrorMessage("invalid_partner_invite", partnerCopy),
    );
    return "";
  }

  async function handleIssuePartnerInvite() {
    if (!state) {
      return;
    }

    resetPartnerFeedback();
    if (!(await core.ensureDataSharingConsent("partner_share"))) {
      return;
    }
    setIsPartnerBusy(true);

    const clearEpoch = partnerShareSecretStore.readPartnerShareClearEpoch();
    const result = await issueManagedPartnerInvite(
      syncSecretStore,
      state.syncPreferences.mode,
      {
        accessLevel: partnerInviteAccessLevel,
      },
    );

    if (!result.ok) {
      setPartnerErrorMessage(resolvePartnerErrorMessage(result.errorCode, partnerCopy));
      setIsPartnerBusy(false);
      return;
    }

    let shareableInviteURL: string;
    try {
      shareableInviteURL = await storeIssuedManagedPartnerInviteKey(
        partnerShareSecretStore,
        result.value,
        partnerInviteAccessLevel,
        clearEpoch,
      );
    } catch {
      // The server already holds the invite, but this device never kept the
      // secret its link needs, so nobody can use it. Cancel it best-effort
      // rather than leave a pending invite the listing shows as usable.
      try {
        await revokeManagedPartnerInvite(
          syncSecretStore,
          state.syncPreferences.mode,
          result.value.invite.id,
        );
      } catch {
        // Nothing more to do: the owner can revoke it from the listing.
      }
      setPartnerErrorMessage(partnerCopy.errors.generic);
      setIsPartnerBusy(false);
      return;
    }

    setPartnerInviteLink(shareableInviteURL);
    setPartnerInviteLinkInviteID(result.value.invite.id);
    setPartnerStatusMessage(partnerCopy.statusInviteIssued);
    await reloadPartnerAccess(state);
    setIsPartnerBusy(false);
  }

  async function handleAcceptPartnerInvite() {
    if (!state || pendingPartnerInviteToken.length === 0) {
      return;
    }

    resetPartnerFeedback();
    const inviteSecretHex = readPendingInviteSecretOrReport();
    if (!inviteSecretHex) {
      return;
    }
    setIsPartnerBusy(true);

    const inviteToken = pendingPartnerInviteToken;
    const held = acceptedGrantAwaitingKey.current;
    if (
      held?.inviteToken === inviteToken &&
      held.establishCount === readManagedEstablishCount()
    ) {
      await finishAcceptedInvite(held, inviteSecretHex, state);
      return;
    }
    acceptedGrantAwaitingKey.current = null;

    const clearEpoch = partnerShareSecretStore.readPartnerShareClearEpoch();
    const result = await acceptManagedPartnerInvite(
      syncSecretStore,
      state.syncPreferences.mode,
      inviteToken,
    );
    if (!result.ok) {
      setPartnerErrorMessage(resolvePartnerErrorMessage(result.errorCode, partnerCopy));
      setIsPartnerBusy(false);
      return;
    }

    await finishAcceptedInvite(
      {
        inviteToken,
        grant: result.value.grant,
        clearEpoch,
        establishCount: readManagedEstablishCount(),
      },
      inviteSecretHex,
      state,
    );
  }

  // The server consumed the invite with the accept, so a grant whose key could
  // not be stored is held here: the user's retry stores the key again rather
  // than re-accepting an invite the server now refuses.
  async function finishAcceptedInvite(
    accepted: AcceptedGrantAwaitingKey,
    inviteSecretHex: string,
    nextState: NonNullable<typeof state>,
  ) {
    acceptedGrantAwaitingKey.current = accepted;
    try {
      await storeAcceptedManagedPartnerGrantKey(
        partnerShareSecretStore,
        accepted.grant,
        accepted.inviteToken,
        inviteSecretHex,
        readCurrentTime(),
        accepted.clearEpoch,
      );
    } catch (error) {
      // A clear since the accept (wipe, disconnect) ended the session the
      // grant belongs to: its key may never be stored, so the retry asks the
      // server again.
      if (isPartnerShareStoreClearedError(error)) {
        acceptedGrantAwaitingKey.current = null;
      }
      setPartnerErrorMessage(partnerCopy.errors.generic);
      setIsPartnerBusy(false);
      return;
    }
    acceptedGrantAwaitingKey.current = null;

    setPartnerStatusMessage(partnerCopy.statusInviteAccepted);
    clearManagedPartnerInviteToken();
    setPendingPartnerInviteToken("");
    router.replace("/backup-sync");
    await reloadPartnerAccess(nextState);
    setIsPartnerBusy(false);
  }

  /**
   * Guest-accept path: reachable only when a pending invite token is buffered
   * and there is no managed session yet (the choice card in
   * SettingsPartnerAccessSection never renders this action otherwise). One
   * explicit tap redeems the invite through the unauthenticated guest
   * endpoint, persists the freshly minted session, and then continues through
   * the exact same post-accept path as `handleAcceptPartnerInvite` above
   * (partner-share key rotation, buffer clearing, reload) so the two entry
   * points can never drift.
   */
  async function handleAcceptPartnerInviteAsGuest() {
    if (
      Platform.OS === "web" ||
      !state ||
      pendingPartnerInviteToken.length === 0
    ) {
      return;
    }

    resetPartnerFeedback();
    const inviteSecretHex = readPendingInviteSecretOrReport();
    if (!inviteSecretHex) {
      return;
    }
    setIsPartnerBusy(true);

    const clearEpoch = partnerShareSecretStore.readPartnerShareClearEpoch();
    const result = await acceptBackupSyncPartnerInviteAsGuest(
      storage,
      syncSecretStore,
      state,
      pendingPartnerInviteToken,
      readCurrentTime(),
    );
    if (!result.ok) {
      setPartnerErrorMessage(resolvePartnerErrorMessage(result.errorCode, partnerCopy));
      setIsPartnerBusy(false);
      return;
    }

    // The guest session is already persisted: adopt its state before the
    // grant key is stored, so a store failure cannot leave the screen on the
    // signed-out state while a live guest session sits in secure storage. The
    // retry then comes through the signed-in accept, which stores the held
    // grant's key without asking the server again.
    setState(result.state);
    await finishAcceptedInvite(
      {
        inviteToken: pendingPartnerInviteToken,
        grant: result.grant,
        clearEpoch,
        // Read after the guest session was persisted, so it is that session.
        establishCount: readManagedEstablishCount(),
      },
      inviteSecretHex,
      result.state,
    );
  }

  /**
   * The explicit "sign in instead" side of the no-session choice. It is
   * intentionally inert with respect to the invite: it never touches
   * `pendingPartnerInviteToken` or calls any accept endpoint, since the
   * token is single-use and must survive this choice untouched (whoever is
   * accepting can still tap "Accept as guest" afterward, or sign in using
   * the account fields already on this screen and then use the
   * ready-to-accept path). It only clears stale partner feedback so a
   * previous guest-accept error does not linger once they choose to sign in
   * instead.
   */
  function handleChoosePartnerSignIn() {
    resetPartnerFeedback();
  }

  // Revoking is confirmed first, then the device challenge; a cancelled or
  // failed challenge returns before any request goes out. Revoking closes
  // access, so a device with no screen lock at all (nothing to challenge)
  // still proceeds after the confirm.
  async function passPartnerRevokeGate(): Promise<boolean> {
    const gateCopy = selectDeviceAuthGateCopy(language);
    const gate = await runDeviceAuthGate(gateCopy.partnerRevokePrompt, gateCopy, {
      allowWebBypass: true,
      proceedWithoutDeviceSecurity: true,
    });
    if (!gate.ok && gate.message) {
      setPartnerErrorMessage(gate.message);
    }
    return gate.ok;
  }

  async function handleRevokePartnerInvite(inviteID: string) {
    if (!state) {
      return;
    }

    resetPartnerFeedback();
    const confirmed = await openConfirmation(
      partnerCopy.revokeInviteLabel,
      viewData.common.confirmAction,
      viewData.common.cancelAction,
    );
    if (!confirmed) {
      return;
    }
    if (!(await passPartnerRevokeGate())) {
      return;
    }

    setIsPartnerBusy(true);
    const result = await revokeManagedPartnerInvite(
      syncSecretStore,
      state.syncPreferences.mode,
      inviteID,
    );
    if (!result.ok) {
      setPartnerErrorMessage(resolvePartnerErrorMessage(result.errorCode, partnerCopy));
      setIsPartnerBusy(false);
      return;
    }

    // The link, with its secret, was for an invite that no longer works. A
    // link issued for another, still-live invite stays: it is shown only once.
    if (partnerInviteLinkInviteID === "" || partnerInviteLinkInviteID === inviteID) {
      setPartnerInviteLink("");
      setPartnerInviteLinkInviteID("");
    }
    // Revoking a partner withdraws the sharing consent: the next invite asks again.
    await withdrawDataSharingConsent(storage, ["partner_share"]).catch(
      () => undefined,
    );
    setPartnerStatusMessage(partnerCopy.statusInviteRevoked);
    await reloadPartnerAccess(state);
    setIsPartnerBusy(false);
  }

  async function handleRevokePartnerGrant(grantID: string) {
    if (!state) {
      return;
    }

    resetPartnerFeedback();
    // The server cancels every open invite together with the access.
    const cancelsInvites =
      listPendingPartnerInvites(core.partnerOverview, readCurrentTime().getTime()).length > 0;
    const confirmed = await openConfirmation(
      cancelsInvites
        ? `${partnerCopy.revokeGrantLabel}\n\n${partnerCopy.revokeGrantCancelsInvites}`
        : partnerCopy.revokeGrantLabel,
      viewData.common.confirmAction,
      viewData.common.cancelAction,
    );
    if (!confirmed) {
      return;
    }
    if (!(await passPartnerRevokeGate())) {
      return;
    }

    setIsPartnerBusy(true);
    const result = await revokeManagedPartnerGrant(
      syncSecretStore,
      state.syncPreferences.mode,
      grantID,
    );
    if (!result.ok) {
      setPartnerErrorMessage(resolvePartnerErrorMessage(result.errorCode, partnerCopy));
      setIsPartnerBusy(false);
      return;
    }

    // Server confirmed revoke — drop the local K_grant and per-grant
    // generation counter so subsequent uploads cannot re-encrypt under a
    // stale key. The anti-replay marker in `consumedInviteIDs[sourceInviteID]`
    // is intentionally preserved (re-issuing the same invite would otherwise
    // become possible). A failure here is non-fatal for the user (server
    // already accepted the revoke), but we surface the generic copy so the
    // local-state divergence doesn't go silent.
    await withdrawDataSharingConsent(storage, ["partner_share"]).catch(
      () => undefined,
    );
    try {
      await clearManagedPartnerGrantKey(partnerShareSecretStore, grantID);
    } catch {
      setPartnerErrorMessage(partnerCopy.errors.generic);
    }

    // The server revoked every pending invite with the grant, so a link still
    // on screen no longer works.
    setPartnerInviteLink("");
    setPartnerStatusMessage(partnerCopy.statusGrantRevoked);
    await reloadPartnerAccess(state);
    setIsPartnerBusy(false);
  }

  function handleOpenPartnerGrant(grantID: string) {
    router.push({
      pathname: "/partner-shared",
      params: {
        grant_id: grantID,
      },
    });
  }

  return {
    partnerInviteAccessLevel,
    setPartnerInviteAccessLevel,
    partnerInviteLink,
    setPartnerInviteLink,
    isPartnerBusy,
    handleIssuePartnerInvite,
    handleAcceptPartnerInvite,
    handleAcceptPartnerInviteAsGuest,
    handleChoosePartnerSignIn,
    handleRevokePartnerInvite,
    handleRevokePartnerGrant,
    handleOpenPartnerGrant,
  };
}
