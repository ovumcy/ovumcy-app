import { clearManagedPartnerInviteToken } from "../security/managed-partner-invite-token-buffer";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { clearWipeScopeSecrets } from "../security/wipe-scope-secrets";
import type { LocalAppStorage } from "../storage/local/storage-contract";
import { runMarkedWipe, type MarkedWipeStores } from "./interrupted-wipe-service";
import { isTypedWord } from "./typed-confirmation";

export const CLEAR_LOCAL_DATA_CONFIRMATION = "CLEAR";

export function isClearLocalDataConfirmationValid(value: string): boolean {
  return isTypedWord(value, CLEAR_LOCAL_DATA_CONFIRMATION);
}

// Resets local storage (which also rotates the local-data key), then deletes
// every wipe-scope SecureStore entry — also when the reset threw, so a failed
// reset never leaves sync or partner secrets behind. `ok: true` only when the
// reset and every secret clear succeeded; a failing clear still lets the
// others run (see `clearWipeScopeSecrets`). One that is ended half way is
// finished at the next start (see `runMarkedWipe`).
export async function clearAllLocalSettingsData(
  storage: LocalAppStorage,
  secretStore: SyncSecretStore,
  wipeScopeSecretStores: MarkedWipeStores,
): Promise<
  | {
      ok: true;
    }
  | {
      ok: false;
      errorCode: "generic";
    }
> {
  // One wipe from before the database reset to after the secret clears: a sync
  // answer arriving, or a flow starting, while either runs must already see it.
  const {
    result: { storageCleared, secretsCleared },
    markCleared,
  } = await runMarkedWipe(wipeScopeSecretStores.wipeMarkStore, async () => {
    let storageOk = true;
    try {
      await storage.clearAllLocalData();
    } catch {
      storageOk = false;
    }

    let secretsOk = true;
    try {
      await clearWipeScopeSecrets(secretStore, wipeScopeSecretStores);
    } catch {
      secretsOk = false;
    }
    return { storageCleared: storageOk, secretsCleared: secretsOk };
  });
  clearManagedPartnerInviteToken();

  return storageCleared && secretsCleared && markCleared
    ? { ok: true }
    : { ok: false, errorCode: "generic" };
}
