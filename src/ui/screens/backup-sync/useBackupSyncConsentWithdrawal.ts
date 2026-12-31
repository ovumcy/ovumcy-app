import { useEffect, useRef, useState } from "react";

import {
  buildDataSharingConsentWithdrawalViewData,
  loadCurrentDataSharingConsentPurposes,
} from "../../../services/data-sharing-consent-service";
import {
  buildPartnerRevokeConfirmLines,
  hasOpenPartnerAccess,
  loadPartnerGrantsToRevokeOnWithdrawal,
  withdrawDataSharingConsentAndRevokePartnerGrants,
  type DataSharingConsentWithdrawalDeps,
} from "../../../services/data-sharing-consent-withdrawal-service";
import type { DataSharingConsentPurpose } from "../../../sync/sync-contract";
import { openConfirmation } from "../../confirm/open-confirmation";
import type { BackupSyncSessionCore } from "./useBackupSyncSessionCore";

type WithdrawalOutcome =
  | "none"
  | "withdrawn"
  | "withdrawnAndRevoked"
  | "revokeFailed"
  | "signedOut"
  | "failed";

// Nothing more is sent, but a partner may still have access or an open invite.
function isUnfinished(outcome: WithdrawalOutcome): boolean {
  return outcome === "revokeFailed" || outcome === "signedOut";
}

type ConsentWithdrawalOptions = {
  /** Cleared once a grant or an invite was revoked: the link no longer works. */
  setPartnerInviteLink?: (link: string) => void;
};

/**
 * Standalone withdrawal of the data-sharing consent. Without live partner
 * grants it is one tap, as easy as the tap that gave it; pending invites are
 * cancelled in the same tap. With a partner-share consent and live grants, one
 * confirm names the partners; on yes every grant is revoked and the consent
 * withdrawn, on dismissal nothing changes. While a partner may keep access the
 * result is an error that stays until a fresh listing shows nothing left. The
 * server backup stays.
 */
export function useBackupSyncConsentWithdrawal(
  core: BackupSyncSessionCore,
  { setPartnerInviteLink }: ConsentWithdrawalOptions = {},
) {
  const {
    dataSharingConsentChangeCount,
    language,
    partnerOverview,
    partnerCopy,
    partnerShareSecretStore,
    readCurrentTime,
    reloadPartnerAccess,
    reloadStoredState,
    state,
    storage,
    syncSecretStore,
    viewData: settingsViewData,
  } = core;
  const [currentPurposes, setCurrentPurposes] = useState<
    DataSharingConsentPurpose[]
  >([]);
  const [outcome, setOutcome] = useState<WithdrawalOutcome>("none");
  const [keyCleanupFailed, setKeyCleanupFailed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  // A load started before a withdrawal must not repaint the purposes it cleared.
  const loadSequenceRef = useRef(0);
  const overviewAtWithdrawalRef = useRef<typeof partnerOverview>(null);
  const viewData = buildDataSharingConsentWithdrawalViewData(
    currentPurposes,
    language,
  );

  // Disconnect, revoke, a mode change and a new acceptance all rewrite the
  // stored consent; each of them also changes one of these inputs.
  useEffect(() => {
    if (!state) {
      return;
    }
    const sequence = ++loadSequenceRef.current;
    loadCurrentDataSharingConsentPurposes(storage).then(
      (purposes) => {
        if (sequence !== loadSequenceRef.current) {
          return;
        }
        setCurrentPurposes(purposes);
        const hasConsent = purposes.length > 0;
        // Only a listing read after the withdrawal shows that nothing is left.
        const nothingLeft =
          partnerOverview !== null &&
          partnerOverview !== overviewAtWithdrawalRef.current &&
          !hasOpenPartnerAccess(partnerOverview, readCurrentTime());
        setOutcome((current) => {
          if (
            isUnfinished(current) &&
            !nothingLeft &&
            !purposes.includes("partner_share")
          ) {
            return current;
          }
          if (hasConsent) {
            return "none";
          }
          return isUnfinished(current) ? "withdrawn" : current;
        });
        if (hasConsent) {
          setKeyCleanupFailed(false);
        }
      },
      () => undefined,
    );
    return () => {
      loadSequenceRef.current += 1;
    };
  }, [
    dataSharingConsentChangeCount,
    partnerOverview,
    readCurrentTime,
    state,
    storage,
  ]);

  // The button is disabled while busy.
  async function handleWithdrawDataSharingConsent() {
    if (!state) {
      return;
    }
    // Still open from an earlier withdrawal: no listing has shown it closed.
    const unfinishedBefore = isUnfinished(outcome) ? outcome : "none";
    setIsBusy(true);
    setOutcome("none");
    setKeyCleanupFailed(false);
    const deps: DataSharingConsentWithdrawalDeps = {
      partnerShareSecretStore,
      storage,
      syncSecretStore,
    };
    try {
      const plan = await loadPartnerGrantsToRevokeOnWithdrawal(
        deps,
        partnerOverview,
        readCurrentTime(),
      );
      const { grants } = plan;
      if (grants.length > 0) {
        const lines = buildPartnerRevokeConfirmLines(grants, language);
        const confirmed = await openConfirmation(
          [viewData.confirmRevoke, ...lines.map((line) => `• ${line}`)].join(
            "\n",
          ),
          viewData.confirmRevokeLabel,
          settingsViewData.common.cancelAction,
        );
        if (!confirmed) {
          setOutcome(unfinishedBefore);
          return;
        }
      }

      loadSequenceRef.current += 1;
      const result = await withdrawDataSharingConsentAndRevokePartnerGrants(
        deps,
        plan.syncMode,
        grants.map((grant) => grant.id),
        plan.pendingInviteIDs,
      );
      // A load started while the write was in flight may have read it unwritten.
      loadSequenceRef.current += 1;
      const signedOut =
        plan.signedOut || result.signedOut || unfinishedBefore === "signedOut";
      const revokeFailed =
        plan.accessMayRemain ||
        unfinishedBefore !== "none" ||
        result.failedGrantIDs.length > 0 ||
        result.failedInviteIDs.length > 0;
      overviewAtWithdrawalRef.current = partnerOverview;
      setCurrentPurposes([]);
      setKeyCleanupFailed(result.keyCleanupFailed);
      setOutcome(
        signedOut
          ? "signedOut"
          : revokeFailed
            ? "revokeFailed"
            : result.revokedGrantIDs.length > 0
              ? "withdrawnAndRevoked"
              : "withdrawn",
      );
      if (result.revokedGrantIDs.length > 0 || result.revokedInviteIDs.length > 0) {
        setPartnerInviteLink?.("");
      }
      if (signedOut) {
        // The screen may still show the ended session, with no sign-in form.
        await reloadStoredState().catch(() => null);
      } else if (
        revokeFailed ||
        grants.length > 0 ||
        plan.pendingInviteIDs.length > 0
      ) {
        await reloadPartnerAccess(state, { askPartnerShareConsent: false }).catch(
          () => undefined,
        );
      }
    } catch {
      setOutcome("failed");
    } finally {
      setIsBusy(false);
    }
  }

  const needsSignIn = outcome === "signedOut" && state?.hasSyncSession === false;
  const outcomeError =
    outcome === "failed"
      ? viewData.failed
      : needsSignIn
        ? viewData.signedOut
        : isUnfinished(outcome)
          ? viewData.revokeFailed
          : "";

  return {
    dataSharingConsentWithdrawal: {
      viewData,
      hasConsent: currentPurposes.length > 0,
      statusMessage:
        outcome === "withdrawn"
          ? viewData.withdrawn
          : outcome === "withdrawnAndRevoked"
            ? viewData.withdrawnAndRevoked
            : "",
      errorMessage: [outcomeError, keyCleanupFailed ? partnerCopy.errors.generic : ""]
        .filter((message) => message.length > 0)
        .join(" "),
      isBusy,
      needsSignIn,
    },
    handleWithdrawDataSharingConsent,
  };
}
