import type { PartnerShareAccessLevel } from "../models/partner-share";
import {
  deriveGrantSubkeyHex,
  derivePartnerShareKeyHex,
} from "../security/partner-share-crypto";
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

type ServerGrant = {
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
  const projections = new Map<string, StoredProjection>();
  // Answers the next projection uploads instead of storing them.
  const refusals: Response[] = [];

  const upstream = async (url: string, init?: RequestInit): Promise<Response> => {
    const path = new URL(url).pathname;
    if (path === "/account/billing") {
      return jsonResponse(200, {
        has_active_plan: true,
        premium_features: { partner_access: true },
      });
    }
    if (path === "/account/partner/access") {
      return jsonResponse(200, {
        owned: {
          invites: [],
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
    const projection = /^\/account\/partner\/grants\/([^/]+)\/projection$/.exec(path);
    const grant = grants.find((candidate) => candidate.id === projection?.[1]);
    if (grant && init?.method === "PUT") {
      const refusal = refusals.shift();
      if (refusal) {
        return refusal;
      }
      const body = JSON.parse(String(init.body)) as Pick<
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
    }
    return jsonResponse(404, { error: "not_found" });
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

  let partnerSecretsItem: string | null = null;
  const openPartnerShareSecretStore = () =>
    createPartnerShareSecretStore({
      deleteItem: async (key) => {
        if (key.endsWith("-v2")) {
          partnerSecretsItem = null;
        }
      },
      getItem: async () => partnerSecretsItem,
      setItem: async (_key, value) => {
        partnerSecretsItem = value;
      },
    });
  const partnerShareSecretStore = openPartnerShareSecretStore();

  const inviteKeyHex = (inviteID: string) =>
    derivePartnerShareKeyHex(`${inviteID}-token-with-fixture-padding`, "ab".repeat(32));
  await partnerShareSecretStore.mutatePartnerShareSecrets((record) => {
    for (const grant of grants) {
      record.pendingInviteKeysByInviteID[grant.sourceInviteID] = inviteKeyHex(grant.sourceInviteID);
      record.pendingInviteAccessLevelsByInviteID[grant.sourceInviteID] = grant.accessLevel;
    }
  });

  return {
    storage: database.storage,
    syncSecretStore,
    partnerShareSecretStore,
    // The same stored entry read by a restarted app.
    openPartnerShareSecretStore,
    partnerSecretsItem: () => partnerSecretsItem,
    grants,
    projections,
    grantKeyHex: (grantID: string) => {
      const grant = grants.find((candidate) => candidate.id === grantID)!;
      return deriveGrantSubkeyHex(inviteKeyHex(grant.sourceInviteID), {
        grantID,
        ownerAccountID: OWNER,
        sourceInviteID: grant.sourceInviteID,
      });
    },
    refuseNextUpload(response: Response) {
      refusals.push(response);
    },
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
