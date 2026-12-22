import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import type { SyncSecretStore } from "../../../security/sync-secret-store";
import type { PendingPasswordReset } from "../../../sync/pending-password-reset";
import { describeSyncAccountTwoFactor } from "../../../sync/sync-account-session-service";
import type { SyncPreferencesRecord } from "../../../sync/sync-contract";

/**
 * The delayed recovery-code reset waiting on the signed-in account, or null. Read again on every focus, so a cancel made on the account security
 * screen clears the warning here. An unreadable answer changes nothing: it is
 * no evidence that the reset is gone.
 */
export function useBackupSyncPendingReset(
  syncSecretStore: SyncSecretStore,
  savedPreferences: SyncPreferencesRecord | null,
): PendingPasswordReset | null {
  const [pendingReset, setPendingReset] =
    useState<PendingPasswordReset | null>(null);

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
          setPendingReset(session?.pendingPasswordReset ?? null);
        }
      })();
      return () => {
        isActive = false;
      };
    }, [savedPreferences, syncSecretStore]),
  );

  return pendingReset;
}
