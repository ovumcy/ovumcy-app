import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import type { SyncSecretStore } from "../../../security/sync-secret-store";
import type {
  PendingAccountDeletion,
  PendingPasswordReset,
} from "../../../sync/pending-password-reset";
import { describeSyncAccountTwoFactor } from "../../../sync/sync-account-session-service";
import type { SyncPreferencesRecord } from "../../../sync/sync-contract";

type Waiting = {
  pendingReset: PendingPasswordReset | null;
  pendingDeletion: PendingAccountDeletion | null;
};

/**
 * The delayed recovery-code reset and account deletion waiting on the signed-in
 * account, or null when neither does. Read again on every focus, so a cancel
 * made on the account security screen clears the warning here. An unreadable
 * answer changes nothing: it is no evidence that either is gone.
 */
export function useBackupSyncPendingReset(
  syncSecretStore: SyncSecretStore,
  savedPreferences: SyncPreferencesRecord | null,
): Waiting | null {
  const [waiting, setWaiting] = useState<Waiting | null>(null);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      void (async () => {
        const session = savedPreferences
          ? await describeSyncAccountTwoFactor(
              syncSecretStore,
              savedPreferences,
            ).catch(() => null)
          : null;
        if (isActive && (session || !savedPreferences)) {
          const pendingReset = session?.pendingPasswordReset ?? null;
          const pendingDeletion = session?.pendingAccountDeletion ?? null;
          setWaiting(
            pendingReset || pendingDeletion
              ? { pendingReset, pendingDeletion }
              : null,
          );
        }
      })();
      return () => {
        isActive = false;
      };
    }, [savedPreferences, syncSecretStore]),
  );

  return waiting;
}
