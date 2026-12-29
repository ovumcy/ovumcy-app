import type { CertPinStore } from "./cert-pin-store";
import type { DeviceKeyStore } from "./device-key-store";
import type { EntitlementTokenStore } from "./entitlement-token-store";
import type { PartnerShareSecretStore } from "./partner-share-secret-store";
import type { SyncSecretStore } from "./sync-secret-store";
import { clearAccountChangeRecoveryPhrase } from "../sync/account-change-recovery-phrase";
import { dropConfirmedPhraseKeys } from "../sync/confirmed-phrase-keys";
import { clearGuestAcceptRetryKey } from "../sync/guest-accept-retry-key";
import { clearPendingManagedRecoveryRotation } from "../sync/managed-recovery-rotation-service";
import { endManagedSessionRefresh } from "../sync/managed-session-refresh-service";
import { runSyncWipe } from "../sync/sync-wipe-epoch";

// WipeScopeSecretStores names every SecureStore-backed store, besides the
// sync secrets, whose entry belongs to the scope of a destructive local reset
// ("clear local data") and of account deletion. The local-data key is not
// listed: `LocalAppStorage.clearAllLocalData` deletes it and reseeds a fresh
// one as part of the storage reset.
export type WipeScopeSecretStores = {
  certPinStore: Pick<CertPinStore, "clearAll">;
  deviceKeyStore: Pick<DeviceKeyStore, "clearDeviceKeys">;
  entitlementTokenStore: Pick<EntitlementTokenStore, "clearEntitlementToken">;
  partnerShareSecretStore: Pick<
    PartnerShareSecretStore,
    "clearPartnerShareSecrets"
  >;
};

/**
 * Deletes every wipe-scope SecureStore entry: sync secrets, this device's
 * protocol v2 keys, partner-share secrets, the entitlement token and the sync
 * certificate pins. The managed session ends first, so a refresh or token mint
 * still in flight cannot write its result back over the wipe. The clears run as
 * one sync wipe (`runSyncWipe`), so a sync flow awaiting the network when the
 * wipe starts, or one that read the epoch or the secrets while it ran, writes
 * nothing back.
 *
 * Every clear is attempted even when an earlier one throws, so one failing
 * entry never leaves the others behind; the first error is rethrown once all
 * of them have run, so the caller reports the wipe as failed rather than
 * complete. Each clear is an idempotent delete, which makes a retry safe.
 */
export async function clearWipeScopeSecrets(
  syncSecretStore: Pick<SyncSecretStore, "clearSyncSecrets">,
  stores: WipeScopeSecretStores,
): Promise<void> {
  const failures = await runSyncWipe(async () => {
    endManagedSessionRefresh();
    clearPendingManagedRecoveryRotation();
    clearAccountChangeRecoveryPhrase();
    dropConfirmedPhraseKeys();
    clearGuestAcceptRetryKey();
    const clears: (() => Promise<void>)[] = [
      () => syncSecretStore.clearSyncSecrets(),
      () => stores.deviceKeyStore.clearDeviceKeys(),
      () => stores.partnerShareSecretStore.clearPartnerShareSecrets(),
      () => stores.entitlementTokenStore.clearEntitlementToken(),
      () => stores.certPinStore.clearAll(),
    ];

    const errors: unknown[] = [];
    for (const clear of clears) {
      try {
        await clear();
      } catch (error) {
        errors.push(error);
      }
    }
    return errors;
  });

  if (failures.length > 0) {
    throw failures[0];
  }
}
