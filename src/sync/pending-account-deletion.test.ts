import { createSyncSecretsRecord } from "../security/sync-crypto";
import type { SyncSecretStore } from "../security/sync-secret-store";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import {
  createManagedCloudAPIClient,
  type ManagedCloudAPIClient,
} from "./managed-cloud-api-client";
import { cancelPendingPasswordReset } from "./sync-account-recovery-service";
import { describeSyncAccountTwoFactor } from "./sync-account-session-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
  type SyncSecretsRecord,
} from "./sync-contract";

async function session(fields: Record<string, unknown>) {
  const fetch = jest.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        account_id: "account-1",
        login: "AAAA-BBBB-CCCC-DDDD",
        session_expires_at: "2027-02-01T00:00:00Z",
        sync_entitlement: {
          sync_allowed: false,
          source: "none",
          updated_at: "2027-01-01T00:00:00Z",
          effective_at: "2027-01-01T00:00:00Z",
          explanation: "none",
        },
        totp_enabled: true,
        ...fields,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
  const result = await createManagedCloudAPIClient(
    "https://managed.example",
    fetch,
  ).getSession("session-1");
  if (!result.ok) throw new Error(result.errorCode);
  return result.session;
}

const AT = "2027-01-05T10:00:00Z";

describe("the waiting deletion an Ovumcy Cloud session answer reports", () => {
  it.each([
    ["an older server sends nothing", {}, undefined],
    [
      "a date",
      { pending_account_deletion_effective_at: AT },
      { effectiveAt: AT },
    ],
    [
      "a date that cannot be read",
      { pending_account_deletion_effective_at: "soon" },
      { effectiveAt: null },
    ],
  ])("%s", async (_name, fields, expected) => {
    const view = await session(fields);
    expect(view.pendingAccountDeletion).toEqual(expected);
    expect(view.pendingPasswordReset).toBeUndefined();
  });

  it("reads it beside a held reset", async () => {
    const view = await session({
      pending_password_reset_effective_at: AT,
      pending_account_deletion_effective_at: AT,
    });
    expect(view.pendingPasswordReset).toEqual({ effectiveAt: AT });
    expect(view.pendingAccountDeletion).toEqual({ effectiveAt: AT });
  });
});

const preferences: SyncPreferencesRecord = {
  ...createDefaultSyncPreferencesRecord(),
  mode: "managed",
  setupStatus: "connected",
};
const signedIn = (): SyncSecretsRecord => ({
  ...createSyncSecretsRecord("Pixel 7", new Date("2027-01-02T00:00:00Z")).record,
  managedAuthSessionToken: "session-1",
  managedRefreshToken: "refresh-1",
});

it("reaches the screens with the account's status", async () => {
  const view = await session({ pending_account_deletion_effective_at: AT });
  const client = { getSession: async () => ({ ok: true, session: view }) };
  await expect(
    describeSyncAccountTwoFactor(
      createSyncSecretStoreMock(signedIn()),
      preferences,
      jest.fn(),
      () => client as unknown as ManagedCloudAPIClient,
    ),
  ).resolves.toEqual({
    twoFactorEnabled: true,
    accountLogin: "AAAA-BBBB-CCCC-DDDD",
    pendingAccountDeletion: { effectiveAt: AT },
  });
});

describe("an account deleted at the end of the wait", () => {
  // Every session and refresh token went with the account.
  const gone = () =>
    createManagedCloudAPIClient(
      "https://managed.example",
      jest.fn().mockImplementation(async () =>
        new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
  const noSelfHostedServer = () => {
    throw new Error("a Cloud account never asks a self-hosted server");
  };

  async function expectSignedOutWithTheKeyKept(
    store: SyncSecretStore,
    before: SyncSecretsRecord,
  ) {
    expect(await store.readSyncSecrets()).toMatchObject({
      masterKeyHex: before.masterKeyHex,
      managedAuthSessionToken: null,
      managedRefreshToken: null,
    });
  }

  it("signs this phone out at the next look", async () => {
    const before = signedIn();
    const store = createSyncSecretStoreMock(before);
    await expect(
      describeSyncAccountTwoFactor(store, preferences, noSelfHostedServer, gone),
    ).resolves.toBeNull();
    await expectSignedOutWithTheKeyKept(store, before);
  });

  it("answers a late cancel as signed out, never as cancelled", async () => {
    const before = signedIn();
    const store = createSyncSecretStoreMock(before);
    const late = () =>
      cancelPendingPasswordReset(
        createLocalAppStorageMock(),
        store,
        preferences,
        { currentPassword: "current password" },
        noSelfHostedServer,
        gone,
      );
    await expect(late()).resolves.toEqual({ ok: false, errorCode: "unauthorized" });
    await expectSignedOutWithTheKeyKept(store, before);
    await expect(late()).resolves.toEqual({ ok: false, errorCode: "not_connected" });
  });
});
