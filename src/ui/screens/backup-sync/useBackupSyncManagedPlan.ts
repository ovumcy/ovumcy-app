import {
  handOffCloudPurchases,
  type CloudPurchaseHandoffStatus,
} from "../../../services/cloud-purchase-handoff-service";
import { loadSettingsScreenState } from "../../../services/settings-state-service";
import {
  dismissBillingOffer,
  type ResolvedBillingOffer,
} from "../../../services/offers-service";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";

/**
 * Managed-plan concern: the on-demand plan re-check that recovers from a
 * transient "could not confirm plan" state, and billing-offer dismissal/CTA.
 * Reads the managed billing snapshot through the shared core; never a cached
 * second copy.
 */
export function useBackupSyncManagedPlan(core: BackupSyncSessionCore) {
  const {
    readCurrentTime,
    reloadPartnerAccess,
    resetFeedbackMessages,
    setDismissedOfferIDs,
    setState,
    storage,
    syncSecretStore,
  } = core;

  // Re-fetches the managed billing snapshot on demand so the owner can recover
  // from a transient "could not confirm plan" state without leaving the screen.
  // Every plan check first hands any store purchase still owed to the managed
  // cloud; premium follows only the snapshot read after it.
  async function handleRetryPlanCheck(): Promise<CloudPurchaseHandoffStatus> {
    resetFeedbackMessages();
    const handoff = await handOffCloudPurchases({
      storage,
      secretStore: syncSecretStore,
    });
    const refreshed = await loadSettingsScreenState(
      storage,
      syncSecretStore,
      readCurrentTime(),
    );
    setState(refreshed);
    await reloadPartnerAccess(refreshed);
    return handoff;
  }

  async function handleDismissOffer(offerID: string) {
    const nextDismissedOfferIDs = await dismissBillingOffer(storage, offerID);
    setDismissedOfferIDs(nextDismissedOfferIDs);
  }

  function handleOfferCTAPress(offer: ResolvedBillingOffer) {
    if (offer.action.type === "screen") {
      // v1 renders offers only on the backup-sync screen and the single
      // known screen target IS /backup-sync — navigating again would remount
      // the flow, so this is a deliberate no-op while already here. Other
      // surfaces (stats/settings) get real routing when they adopt OfferCard.
      return;
    }
    // "play_checkout" CTAs are inert until Play Billing lands in a later
    // phase; the card renders them disabled so this branch is unreachable
    // from the UI today.
  }

  return {
    handleRetryPlanCheck,
    handleDismissOffer,
    handleOfferCTAPress,
  };
}
