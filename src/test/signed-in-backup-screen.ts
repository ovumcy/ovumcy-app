import { createSyncSecretsRecord } from "../security/sync-crypto";
import { DATA_SHARING_CONSENT_REVISION } from "../services/data-sharing-consent-service";
import {
  createDefaultSyncPreferencesRecord,
  MANAGED_SYNC_BASE_URL,
  type SyncPreferencesRecord,
} from "../sync/sync-contract";
import { bindSessionToken } from "../sync/sync-session-token";
import { createSettingsStorageMock } from "./create-settings-storage-mock";
import { createSyncSecretStoreMock } from "./create-sync-secret-store-mock";

export const NOW = new Date("2026-12-26T10:00:00.000Z");
const HOME = "https://192.168.1.20:8080";

export type Mode = "self_hosted" | "managed";

/** A device that is signed in and has agreed to share its data. */
export function createDevice({ mode = "self_hosted" as Mode } = {}) {
  const consent = { revision: DATA_SHARING_CONSENT_REVISION, givenAt: NOW.toISOString() };
  const preferences: SyncPreferencesRecord = {
    ...createDefaultSyncPreferencesRecord(),
    mode,
    endpointInput: mode === "managed" ? "" : HOME,
    normalizedEndpoint: mode === "managed" ? MANAGED_SYNC_BASE_URL : HOME,
    deviceLabel: "Pixel 7",
    preparedAt: NOW.toISOString(),
    setupStatus: "connected",
    accountId: "account-a",
    dataSharingConsent: { managed_sync: consent, self_hosted_sync: consent },
  };
  const { record } = createSyncSecretsRecord("Pixel 7", NOW);
  return {
    storage: createSettingsStorageMock({
      readSyncPreferencesRecord: jest.fn(async () => preferences),
      readDayLogSummary: jest.fn(async () => ({
        totalEntries: 1,
        hasData: true,
        dateFrom: null,
        dateTo: null,
      })),
    }),
    secretStore: createSyncSecretStoreMock({
      ...record,
      ...(mode === "managed"
        ? {
            managedAuthSessionToken: "made-up-cloud",
            ...bindSessionToken("made-up-session", MANAGED_SYNC_BASE_URL),
          }
        : bindSessionToken("made-up-session", HOME)),
    }),
  };
}

/** What the sync screen itself asks a server; the runs behind it are answered elsewhere. */
export function answerFromServer(url: string): Response {
  const session = { account_id: "account-a", session_expires_at: "2027-01-26T10:00:00.000Z" };
  const answers: Record<string, object> = {
    "/auth/session": {
      ...session,
      login: "0123456789abcdef",
      sync_entitlement: {
        sync_allowed: true,
        source: "manual",
        updated_at: NOW.toISOString(),
        effective_at: NOW.toISOString(),
        explanation: "",
      },
    },
    "/auth/sync-session": {
      ...session,
      session_token: "made-up-cloud-sync",
      recovery_phrase_fingerprint_hex: null,
    },
    "/account/billing": { has_active_plan: true, premium_features: {} },
    "/account/partner/access": { owned: { invites: [], grants: [] }, shared_with_me: [] },
    "/sync/capabilities": {
      mode: url.startsWith(HOME) ? "self_hosted" : "managed",
      sync_enabled: true,
      recovery_supported: true,
      push_supported: false,
      portal_supported: false,
      advanced_cloud_insights: false,
      max_devices: 5,
      max_blob_bytes: 16 << 20,
    },
  };
  const answer = answers[new URL(url).pathname];
  return new Response(JSON.stringify(answer ?? {}), {
    status: answer ? 200 : 404,
    headers: { "Content-Type": "application/json" },
  });
}
