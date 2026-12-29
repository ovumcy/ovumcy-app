import type { PartnerShareAccessLevel } from "../models/partner-share";
import { deriveGrantSubkeyHex, derivePartnerShareKeyHex } from "../security/partner-share-crypto";
import { createPartnerShareSecretStore } from "../security/partner-share-secret-store";
import { recordDataSharingConsent } from "../services/data-sharing-consent-service";
import {
  createDefaultSyncPreferencesRecord,
  MANAGED_CLOUD_AUTH_BASE_URL,
  type SyncSecretsRecord,
} from "../sync/sync-contract";
import { createNodeSqliteStorage } from "./create-node-sqlite-storage";
import { createSyncSecretStoreMock } from "./create-sync-secret-store-mock";
import {
  createTrafficHarness,
  jsonResponse,
  type CapturedExchange,
} from "./verification/traffic-harness";

// An owner's phone with a real diary and real key stores, and the managed cloud
// it talks to, held at the fetch boundary. Everything between the two is the
// app's own code, so a test counts the requests a server would count.

const OWNER = "owner-1";
const STAMP = "2026-12-01T08:00:00.000Z";

export type ServerGrant = {
  id: string;
  accessLevel: PartnerShareAccessLevel;
  sourceInviteID: string;
  revokedAt: string | null;
};

export type StoredProjection = {
  grant_id: string;
  access_level: PartnerShareAccessLevel;
  schema_version: number;
  checksum_sha256: string;
  ciphertext_base64: string;
  ciphertext_size: number;
  created_at: string;
  updated_at: string;
};

export type PartnerPushWorld = Awaited<ReturnType<typeof createPartnerPushWorld>>;

export async function createPartnerPushWorld(levels: readonly PartnerShareAccessLevel[]) {
  const grants: ServerGrant[] = levels.map((accessLevel, index) => ({
    id: `grant-${index + 1}`,
    accessLevel,
    sourceInviteID: `invite-${index + 1}`,
    revokedAt: null,
  }));
  // Invites the cloud lists as issued and not accepted.
  const openInvites: Pick<ServerGrant, "accessLevel" | "sourceInviteID">[] = [];
  const projections = new Map<string, StoredProjection>();
  // What the cloud does instead of its normal answer; a throw is no connection.
  const cloud: { answer: (path: string) => Response | null } = { answer: () => null };

  const upstream = async (url: string, init?: RequestInit): Promise<Response> => {
    const path = new URL(url).pathname;
    const scripted = cloud.answer(path);
    if (scripted) {
      return scripted;
    }
    if (path === "/account/billing") {
      return jsonResponse(200, {
        has_active_plan: true,
        premium_features: { partner_access: true },
      });
    }
    if (path === "/account/partner/access") {
      return jsonResponse(200, {
        owned: {
          invites: openInvites.map((invite) => ({
            id: invite.sourceInviteID,
            owner_account_id: OWNER,
            access_level: invite.accessLevel,
            status: "pending",
            expires_at: STAMP,
            accepted_at: null,
            revoked_at: null,
            created_by: OWNER,
            created_at: STAMP,
            updated_at: STAMP,
          })),
          grants: grants.map((grant) => ({
            id: grant.id,
            owner_account_id: OWNER,
            partner_account_id: `partner-of-${grant.id}`,
            access_level: grant.accessLevel,
            source_invite_id: grant.sourceInviteID,
            accepted_at: STAMP,
            revoked_at: grant.revokedAt,
            created_at: STAMP,
            updated_at: STAMP,
          })),
        },
        shared_with_me: [],
      });
    }
    // The only other request a push makes is the projection PUT; for any other
    // path the lookup finds no grant and throws.
    const grant = grants.find(
      (candidate) => path === `/account/partner/grants/${candidate.id}/projection`,
    )!;
    const body = JSON.parse(String(init!.body)) as Pick<
      StoredProjection,
      "schema_version" | "checksum_sha256" | "ciphertext_base64" | "ciphertext_size"
    >;
    const stored: StoredProjection = {
      grant_id: grant.id,
      access_level: grant.accessLevel,
      schema_version: body.schema_version,
      checksum_sha256: body.checksum_sha256,
      ciphertext_base64: body.ciphertext_base64,
      ciphertext_size: body.ciphertext_size,
      created_at: STAMP,
      updated_at: STAMP,
    };
    projections.set(grant.id, stored);
    return jsonResponse(200, stored);
  };

  const harness = createTrafficHarness({
    upstream,
    allowedOrigins: [MANAGED_CLOUD_AUTH_BASE_URL],
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = harness.fetch as typeof globalThis.fetch;

  const database = createNodeSqliteStorage();
  await database.storage.writeSyncPreferencesRecord({
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed",
  });
  await recordDataSharingConsent(database.storage, "partner_share", new Date(STAMP));

  const syncSecretStore = createSyncSecretStoreMock({
    device: { deviceID: "device-1", deviceLabel: "Phone", createdAt: STAMP },
    masterKeyHex: "11".repeat(32),
    wrappedKey: {
      algorithm: "xchacha20poly1305",
      kdf: "bip39_seed_hkdf_sha256",
      mnemonicWordCount: 12,
      wrapNonceHex: "22".repeat(24),
      wrappedMasterKeyHex: "33".repeat(48),
      phraseFingerprintHex: "44".repeat(8),
    },
    authSessionToken: null,
    managedAuthSessionToken: "managed-session-1",
    managedAuthSessionExpiresAt: null,
    managedRefreshToken: null,
    managedRefreshTokenExpiresAt: null,
  } as SyncSecretsRecord);

  const secureItems = new Map<string, string>();
  const openPartnerShareSecretStore = () =>
    createPartnerShareSecretStore({
      deleteItem: async (key) => void secureItems.delete(key),
      getItem: async (key) => secureItems.get(key) ?? null,
      setItem: async (key, value) => void secureItems.set(key, value),
    });
  const partnerShareSecretStore = openPartnerShareSecretStore();

  const inviteKeyHex = (inviteID: string) =>
    derivePartnerShareKeyHex(`${inviteID}-token-with-fixture-padding`, "ab".repeat(32));
  const holdInvite = (invite: Pick<ServerGrant, "accessLevel" | "sourceInviteID">) =>
    partnerShareSecretStore.mutatePartnerShareSecrets((record) => {
      record.pendingInviteKeysByInviteID[invite.sourceInviteID] = inviteKeyHex(
        invite.sourceInviteID,
      );
      record.pendingInviteAccessLevelsByInviteID[invite.sourceInviteID] = invite.accessLevel;
    });
  for (const grant of grants) {
    await holdInvite(grant);
  }

  return {
    storage: database.storage,
    syncSecretStore,
    partnerShareSecretStore,
    // The same stored entry read by a restarted app.
    openPartnerShareSecretStore,
    // Stores the key of an invite issued on this phone.
    holdInvite,
    cloud,
    grants,
    openInvites,
    projections,
    grantKeyHex: (grant: ServerGrant) =>
      deriveGrantSubkeyHex(inviteKeyHex(grant.sourceInviteID), {
        grantID: grant.id,
        ownerAccountID: OWNER,
        sourceInviteID: grant.sourceInviteID,
      }),
    // Every request the action made, then forgotten.
    async requestsDuring(action: () => Promise<unknown>): Promise<CapturedExchange[]> {
      harness.exchanges.length = 0;
      await action();
      return harness.exchanges.splice(0);
    },
    close() {
      globalThis.fetch = originalFetch;
      database.close();
    },
  };
}

export function projectionUploads(exchanges: readonly CapturedExchange[]): CapturedExchange[] {
  return exchanges.filter(
    (exchange) => exchange.method === "PUT" && exchange.path.endsWith("/projection"),
  );
}
