import type {
  LocalAppStorage,
  LocalBootstrapState,
} from "../storage/local/storage-contract";
import { createDefaultBootstrapState } from "../storage/local/storage-contract";
import { createPlatformLocalAppStorage } from "../storage/local/platform-local-app-storage";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { syncSecretStore as appSyncSecretStore } from "../sync/app-sync-service";
import { loadSyncSetupState } from "../sync/sync-setup-service";

export type EntryHref = "/onboarding" | "/(tabs)/dashboard" | "/backup-sync";

export function buildInitialBootstrapState(): LocalBootstrapState {
  return createDefaultBootstrapState();
}

export function resolveEntryHref(
  state: LocalBootstrapState,
): "/onboarding" | "/(tabs)/dashboard" {
  return state.hasCompletedOnboarding ? "/(tabs)/dashboard" : "/onboarding";
}

export const appStorage = createPlatformLocalAppStorage();

export async function loadBootstrapState(
  storage: LocalAppStorage = appStorage,
): Promise<LocalBootstrapState> {
  return storage.readBootstrapState();
}

// A partner without a diary of their own never finishes the setup, so a stored
// session is the only sign that the shared view is theirs to open.
export async function resolveInitialEntryHref(
  storage: LocalAppStorage = appStorage,
  syncSecretStore: SyncSecretStore = appSyncSecretStore,
): Promise<EntryHref> {
  const state = await loadBootstrapState(storage);
  if (state.hasCompletedOnboarding) {
    return resolveEntryHref(state);
  }
  try {
    const { hasAuthSession } = await loadSyncSetupState(storage, syncSecretStore);
    return hasAuthSession ? "/backup-sync" : resolveEntryHref(state);
  } catch {
    // Sync state never blocks the setup of a local diary.
    return resolveEntryHref(state);
  }
}

export async function readHasCompletedOnboarding(
  storage: LocalAppStorage = appStorage,
): Promise<boolean> {
  const state = await loadBootstrapState(storage);
  return state.hasCompletedOnboarding;
}
