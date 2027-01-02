import { acceptedPassword } from "../test/accepted-password";
import { fromByteArray } from "base64-js";

import { createEmptyDayLogRecord } from "../models/day-log";
import {
  buildSyncPayloadAad,
  createSyncSecretsRecord,
  encryptSyncPayload,
} from "../security/sync-crypto";
import {
  encodeSyncSnapshot,
  SYNC_SNAPSHOT_SCHEMA_VERSION,
} from "../sync/sync-snapshot-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncSecretsRecord,
} from "../sync/sync-contract";
import * as syncClientService from "../sync/sync-client-service";
import { DATA_SHARING_CONSENT_REVISION } from "./data-sharing-consent-service";
import * as syncTotpService from "../sync/sync-totp-service";
import { readSyncSecretsStart } from "../sync/sync-secrets-start";
import { advanceSyncWipeEpoch, readSyncWipeEpoch } from "../sync/sync-wipe-epoch";
import {
  createLocalAppStorageMock,
  lastReplacement,
} from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { createLoadedSettingsStateFixture } from "../test/create-backup-sync-session-core-mock";
import {
  acceptBackupSyncPartnerInviteAsGuest,
  clearUnauthorizedBackupSyncSession,
  completeBackupSyncTOTPChallenge,
  connectBackupSyncAccount,
  disconnectBackupSyncAccount,
  prepareBackupSyncSetup,
  readBackupSyncSessionEpoch,
  recoverBackupSyncAccess,
  restoreBackupSyncSnapshot,
  saveBackupSyncDraft,
  uploadBackupSyncSnapshot,
  adoptBackupSyncRecoveryPhrase,
  upgradeBackupSyncGuestAccount,
} from "./backup-sync-screen-service";
import * as cloudPurchaseHandoffService from "./cloud-purchase-handoff-service";
import { resetGuestAcceptRetryKeyForTests } from "./managed-partner-access-service";
import { createEmptySettingsManagedPremiumAccess } from "./settings-view-service";
import * as settingsStateService from "./settings-state-service";
import { loadSettingsScreenState } from "./settings-state-service";
import { writeNewManagedSession } from "../sync/managed-session-refresh-service";
import { runAsWebPlatform } from "../test/lan-http-platform";
import {
  answerFirstSteps,
  createOpaqueServer,
  putFirstStepsInFrontOfFetch,
} from "../test/opaque-server";

jest.mock("../security/platform-scrypt", () => ({
  scryptBytes: jest.requireActual("../test/opaque-server").stretchForTest,
}));

runAsWebPlatform();

const originalFetch = global.fetch;

// What the password step hands to the code step.
async function startOf(secretStore: Parameters<typeof readSyncSecretsStart>[0]) {
  return (await readSyncSecretsStart(secretStore)).start;
}

const PREPARED_MANAGED_SECRETS: SyncSecretsRecord = {
  device: {
    deviceID: "device-1",
    deviceLabel: "Pixel 7",
    createdAt: "2026-03-19T08:15:00.000Z",
  },
  masterKeyHex: "aa",
  wrappedKey: {
    algorithm: "xchacha20poly1305",
    kdf: "bip39_seed_hkdf_sha256",
    mnemonicWordCount: 12,
    wrapNonceHex: "cc",
    wrappedMasterKeyHex: "dd",
    phraseFingerprintHex: "ee",
  },
  authSessionToken: null,
  managedAuthSessionToken: null,
  managedAuthSessionExpiresAt: null,
  managedRefreshToken: null,
  managedRefreshTokenExpiresAt: null,
};

describe("connectBackupSyncAccount managed plan refresh", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("refreshes the cloud plan to active right after a managed register, without reopening the screen", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);

    // Prepared but not yet connected: plan status starts "unknown".
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    expect(initialState.managedPremiumAccess.planStatus).toBe("unknown");

    global.fetch = jest
      .fn()
      // POST /auth/register
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "acct-1",
            login: "a3f9-0c12-77be-4d01",
            session_token: "managed-session-1",
            session_expires_at: "2026-06-19T08:15:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "billing_subscription",
              updated_at: "2026-03-19T08:15:00.000Z",
              effective_at: "2026-03-19T08:15:00.000Z",
              explanation: "Trial active.",
            },
            recovery_code: "recovery-code-1",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      )
      // GET /account/billing (the refresh added by the fix)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            has_active_plan: true,
            premium_features: {
              doctor_pdf: true,
              advanced_insights: true,
              advanced_fertility: true,
              extended_reports: true,
              partner_access: true,
              reminders: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ) as typeof fetch;
    putFirstStepsInFrontOfFetch();

    const result = await connectBackupSyncAccount(
      storage,
      secretStore,
      initialState,
      { login: "owner@example.com", password: "very-secure-pass" },
      "register",
      new Date(2026, 2, 19),
    );

    expect(result.ok).toBe(true);
    if (!result.ok || !("state" in result)) {
      throw new Error("expected a connected state result");
    }
    expect(result.accountLogin).toBe("a3f9-0c12-77be-4d01");
    expect(result.recoveryCode).toBe("recovery-code-1");
    expect(result.state.managedPremiumAccess).toEqual({
      planStatus: "active",
      doctorPDF: true,
      activeSubscription: null,
      offers: [],
    });
  });

  it("never takes the post-connect plan status from the offline-grace cache when the billing fetch fails", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
      readManagedBillingCacheRecord: jest.fn().mockResolvedValue({
        snapshot: {
          hasActivePlan: true,
          premiumFeatures: {
            advancedFertility: true,
            advancedInsights: true,
            doctorPDF: true,
            extendedReports: true,
            partnerAccess: true,
            reminders: true,
          },
          fetchedAt: new Date().toISOString(),
        },
        dismissedOfferIDs: [],
      }),
    });
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "acct-1",
            login: "a3f9-0c12-77be-4d01",
            session_token: "managed-session-1",
            session_expires_at: "2099-06-19T08:15:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "billing_subscription",
              updated_at: "2026-03-19T08:15:00.000Z",
              effective_at: "2026-03-19T08:15:00.000Z",
              explanation: "Trial active.",
            },
            recovery_code: "recovery-code-1",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockRejectedValueOnce(new Error("network down")) as typeof fetch;
    putFirstStepsInFrontOfFetch();

    const result = await connectBackupSyncAccount(
      storage,
      secretStore,
      initialState,
      { login: "owner@example.com", password: "very-secure-pass" },
      "register",
      new Date(2026, 2, 19),
    );

    expect(result.ok).toBe(true);
    if (!result.ok || !("state" in result)) {
      throw new Error("expected a connected state result");
    }
    expect(result.state.managedPremiumAccess.planStatus).toBe("unknown");
  });

  it("hands an owed store purchase over after sign-in, before the plan is read", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        mode: "managed",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
      }),
    });
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    const handoff = jest
      .spyOn(cloudPurchaseHandoffService, "handOffCloudPurchases")
      .mockResolvedValue("handed_over");
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "acct-1",
            login: "a3f9-0c12-77be-4d01",
            session_token: "managed-session-1",
            session_expires_at: "2099-06-19T08:15:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "billing_subscription",
              updated_at: "2026-03-19T08:15:00.000Z",
              effective_at: "2026-03-19T08:15:00.000Z",
              explanation: "Trial active.",
            },
            recovery_code: "recovery-code-1",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ has_active_plan: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    global.fetch = fetchMock as typeof fetch;
    putFirstStepsInFrontOfFetch();

    const result = await connectBackupSyncAccount(
      storage,
      secretStore,
      initialState,
      { login: "owner@example.com", password: "very-secure-pass" },
      "register",
      new Date(2026, 2, 19),
    );

    expect(result.ok).toBe(true);
    expect(handoff).toHaveBeenCalledTimes(1);
    expect(handoff).toHaveBeenCalledWith({ storage, secretStore });
    const billingCall = fetchMock.mock.calls.findIndex(([url]) =>
      String(url).endsWith("/account/billing"),
    );
    expect(billingCall).toBeGreaterThan(-1);
    expect(handoff.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMock.mock.invocationCallOrder[billingCall]!,
    );
    handoff.mockRestore();
  });
});

describe("acceptBackupSyncPartnerInviteAsGuest", () => {
  beforeEach(() => {
    resetGuestAcceptRetryKeyForTests();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const GUEST_ACCEPT_RESPONSE = {
    account_id: "guest-account-1",
    session_token: "guest-session-1",
    session_expires_at: "2026-04-12T00:00:00.000Z",
    grant: {
      id: "grant-9",
      owner_account_id: "owner-1",
      partner_account_id: "guest-account-1",
      access_level: "full",
      source_invite_id: "invite-9",
      accepted_at: "2026-04-05T08:00:00.000Z",
      last_seen_at: "2026-04-05T08:00:00.000Z",
      created_at: "2026-04-05T08:00:00.000Z",
      updated_at: "2026-04-05T08:00:00.000Z",
    },
    invite: {
      id: "invite-9",
      owner_account_id: "owner-1",
      access_level: "full",
      status: "accepted",
      expires_at: "2026-04-10T00:00:00.000Z",
      accepted_at: "2026-04-05T08:00:00.000Z",
      accepted_account_id: "guest-account-1",
      created_by: "owner-1",
      created_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-05T08:00:00.000Z",
    },
  };

  it("redeems the invite with no bearer, persists the session on a brand-new device, and returns a connected managed state + grant", async () => {
    const storage = createLocalAppStorageMock();
    // A brand-new device: no local sync secrets prepared at all. The guest
    // accept must not require the "prepare local sync" step a normal
    // register/login does.
    const secretStore = createSyncSecretStoreMock();

    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    expect(initialState.hasSyncSession).toBe(false);
    expect(initialState.hasStoredSyncSecrets).toBe(false);

    global.fetch = jest
      .fn()
      // POST /auth/partner/invites/accept (unauthenticated guest accept)
      .mockResolvedValueOnce(
        new Response(JSON.stringify(GUEST_ACCEPT_RESPONSE), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      )
      // GET /account/billing (managed-premium refresh under the new session)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            has_active_plan: false,
            premium_features: {
              advanced_fertility: false,
              advanced_insights: false,
              doctor_pdf: false,
              extended_reports: false,
              partner_access: false,
              reminders: false,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ) as typeof fetch;

    const result = await acceptBackupSyncPartnerInviteAsGuest(
      storage,
      secretStore,
      initialState,
      "invite-token-9-fixture-padding",
      new Date(2026, 3, 5),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected a successful guest-accept result");
    }
    expect(result.grant).toEqual(expect.objectContaining({ id: "grant-9" }));
    expect(result.state.hasSyncSession).toBe(true);
    expect(result.state.syncPreferences.mode).toBe("managed");
    expect(result.state.syncPreferences.setupStatus).toBe("connected");

    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets?.managedAuthSessionToken).toBe("guest-session-1");
    expect(storedSecrets?.authSessionToken).toBeNull();
    expect(storedSecrets?.managedRefreshToken).toBeNull();

    const guestAcceptCall = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(guestAcceptCall[0])).toContain("/auth/partner/invites/accept");
    expect((guestAcceptCall[1]?.headers as Headers).has("Authorization")).toBe(
      false,
    );
  });

  it("persists no guest session when a wipe lands while the accept is in flight", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    global.fetch = jest.fn().mockImplementation(async () => {
      advanceSyncWipeEpoch();
      return new Response(JSON.stringify(GUEST_ACCEPT_RESPONSE), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const result = await acceptBackupSyncPartnerInviteAsGuest(
      storage,
      secretStore,
      initialState,
      "invite-token-9-fixture-padding",
      new Date(2026, 3, 5),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("stores the refresh token the guest accept issued so the guest session renews", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...GUEST_ACCEPT_RESPONSE,
            refresh_token: "guest-refresh-1",
            refresh_token_expires_at: "2026-07-05T00:00:00.000Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValue(
        new Response(JSON.stringify({ error: "network_failed" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      ) as typeof fetch;

    const result = await acceptBackupSyncPartnerInviteAsGuest(
      storage,
      secretStore,
      initialState,
      "invite-token-9-fixture-padding",
      new Date(2026, 3, 5),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected a successful guest-accept result");
    }
    expect(result.state.syncPreferences.guestSessionRenewable).toBe(true);
    expect(result.state.syncPreferences.guestSessionExpiresAt).toBe(
      "2026-07-05T00:00:00.000Z",
    );
    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets).toEqual(
      expect.objectContaining({
        managedAuthSessionToken: "guest-session-1",
        managedAuthSessionExpiresAt: "2026-04-12T00:00:00.000Z",
        managedRefreshToken: "guest-refresh-1",
        managedRefreshTokenExpiresAt: "2026-07-05T00:00:00.000Z",
      }),
    );
  });

  it("forwards each mapped error key and persists no session", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );

    const errorCodes = [
      "partner_invite_not_found",
      "partner_invite_expired",
      "invalid_partner_invite",
      "partner_access_unavailable",
      "rate_limited",
    ] as const;

    for (const errorCode of errorCodes) {
      global.fetch = jest.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: errorCode }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      ) as typeof fetch;

      const result = await acceptBackupSyncPartnerInviteAsGuest(
        storage,
        secretStore,
        initialState,
        "some-token",
        new Date(2026, 3, 5),
      );

      expect(result).toEqual({ ok: false, errorCode });
    }

    // None of the rejected attempts wrote a session.
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("writes no guest session over a managed session that signed in while the accept was in flight", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const signedInElsewhere: SyncSecretsRecord = {
      ...createSyncSecretsRecord("Pixel 7", new Date("2026-04-05T08:00:00.000Z")).record,
      managedAuthSessionToken: "owner-session-1",
      managedAuthSessionExpiresAt: "2026-04-12T00:00:00.000Z",
      managedRefreshToken: "owner-refresh-1",
      managedRefreshTokenExpiresAt: "2026-07-05T00:00:00.000Z",
    };
    global.fetch = jest.fn().mockImplementationOnce(async () => {
      await secretStore.writeSyncSecrets(signedInElsewhere);
      return new Response(JSON.stringify(GUEST_ACCEPT_RESPONSE), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const result = await acceptBackupSyncPartnerInviteAsGuest(
      storage,
      secretStore,
      initialState,
      "invite-token-9-fixture-padding",
      new Date(2026, 3, 5),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(signedInElsewhere);
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
    expect(storage.writeManagedBillingCacheRecord).not.toHaveBeenCalled();
  });

  it("guest accept keeps the retry key when persisting the session fails, and the next tap reuses it", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const acceptedAnswer = () =>
      new Response(JSON.stringify(GUEST_ACCEPT_RESPONSE), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    global.fetch = jest
      .fn()
      .mockImplementationOnce(async () => {
        advanceSyncWipeEpoch();
        return acceptedAnswer();
      })
      .mockImplementationOnce(async () => acceptedAnswer())
      .mockResolvedValue(
        new Response(JSON.stringify({ error: "network_failed" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      ) as typeof fetch;
    const acceptOnce = () =>
      acceptBackupSyncPartnerInviteAsGuest(
        storage,
        secretStore,
        initialState,
        "invite-token-9-fixture-padding",
        new Date(2026, 3, 5),
      );

    await expect(acceptOnce()).resolves.toEqual({
      ok: false,
      errorCode: "sync_not_prepared",
    });
    const retried = await acceptOnce();

    expect(retried.ok).toBe(true);
    const sentKeys = (global.fetch as jest.Mock).mock.calls
      .filter((call) => String(call[0]).includes("/auth/partner/invites/accept"))
      .map(
        (call) => (JSON.parse(String(call[1]?.body)) as { retry_key?: string }).retry_key,
      );
    expect(sentKeys).toHaveLength(2);
    expect(sentKeys[0]).toEqual(expect.any(String));
    expect(sentKeys[1]).toBe(sentKeys[0]);
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ managedAuthSessionToken: "guest-session-1" }),
    );
  });

  it("shares one accept and persist between overlapping accepts of the same invite", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    let releasePersist: () => void = () => undefined;
    const persistGate = new Promise<void>((resolve) => {
      releasePersist = resolve;
    });
    const writeSecrets = secretStore.writeSyncSecrets.bind(secretStore);
    jest.spyOn(secretStore, "writeSyncSecrets").mockImplementation(async (record) => {
      await persistGate;
      return writeSecrets(record);
    });
    global.fetch = jest.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify(GUEST_ACCEPT_RESPONSE), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
    ) as typeof fetch;
    const acceptOnce = () =>
      acceptBackupSyncPartnerInviteAsGuest(
        storage,
        secretStore,
        initialState,
        "invite-token-9-fixture-padding",
        new Date(2026, 3, 5),
      );

    const first = acceptOnce();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const second = acceptOnce();
    releasePersist();
    const [firstResult, secondResult] = await Promise.all([first, second]);

    expect(secondResult).toBe(firstResult);
    expect(
      (global.fetch as jest.Mock).mock.calls.filter((call) =>
        String(call[0]).includes("/auth/partner/invites/accept"),
      ),
    ).toHaveLength(1);
  });

  it("spends the retry key once the guest session is persisted", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    global.fetch = jest.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify(GUEST_ACCEPT_RESPONSE), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
    ) as typeof fetch;
    await acceptBackupSyncPartnerInviteAsGuest(
      storage,
      secretStore,
      initialState,
      "invite-token-9-fixture-padding",
      new Date(2026, 3, 5),
    );
    const firstKey = (
      JSON.parse(String((global.fetch as jest.Mock).mock.calls[0][1]?.body)) as {
        retry_key?: string;
      }
    ).retry_key;
    (global.fetch as jest.Mock).mockClear();

    await acceptBackupSyncPartnerInviteAsGuest(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(),
      initialState,
      "invite-token-9-fixture-padding",
      new Date(2026, 3, 5),
    );
    const secondKey = (
      JSON.parse(String((global.fetch as jest.Mock).mock.calls[0][1]?.body)) as {
        retry_key?: string;
      }
    ).retry_key;

    expect(secondKey).toEqual(expect.any(String));
    expect(secondKey).not.toBe(firstKey);
  });
});

describe("upgradeBackupSyncGuestAccount", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const GUEST_SYNC_PREFERENCES = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "managed" as const,
    setupStatus: "connected" as const,
    guestSessionExpiresAt: "2026-05-05T08:00:00.000Z",
  };

  // Loads a realistic guest-session LoadedSettingsState through the same
  // loadSettingsScreenState path the screen uses on focus, so the test
  // exercises upgradeBackupSyncGuestAccount against the same state shape the
  // real controller would pass it (rather than a hand-built stand-in).
  async function loadGuestState() {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(GUEST_SYNC_PREFERENCES),
    });
    const secretStore = createSyncSecretStoreMock({
      ...PREPARED_MANAGED_SECRETS,
      managedAuthSessionToken: "guest-session-1",
    });

    global.fetch = jest
      .fn()
      // GET /auth/session (loadConnectedSyncCapabilities)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "guest-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-05-05T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: false,
              source: "guest_partner",
              updated_at: "2026-04-05T08:00:00.000Z",
              effective_at: "2026-04-05T08:00:00.000Z",
              explanation: "guest partner",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      // Settings probes the session again to bind the entitlement-token gate;
      // a non-session payload keeps the gate inert so snapshot features stand.
      .mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      // GET /account/billing
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            has_active_plan: false,
            premium_features: {
              advanced_fertility: false,
              advanced_insights: false,
              doctor_pdf: false,
              extended_reports: false,
              partner_access: false,
              reminders: false,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ) as typeof fetch;

    const state = await loadSettingsScreenState(storage, secretStore, new Date(2026, 3, 5));
    expect(state.syncPreferences.guestSessionExpiresAt).toBe(
      "2026-05-05T08:00:00.000Z",
    );
    return { storage, secretStore, state };
  }

  it("returns unauthorized with no managed session and does not touch storage", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(GUEST_SYNC_PREFERENCES),
    });
    const secretStore = createSyncSecretStoreMock();
    const state = await loadSettingsScreenState(storage, secretStore, new Date(2026, 3, 5));

    const result = await upgradeBackupSyncGuestAccount(
      storage,
      secretStore,
      state,
      { password: acceptedPassword("very secure password 12345") },
      new Date(2026, 3, 5),
    );

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected an unauthorized failure");
    }
    expect(result.errorCode).toBe("unauthorized");
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("on success clears the guest marker in the returned state and surfaces the recovery code once", async () => {
    const { storage, secretStore, state } = await loadGuestState();

    global.fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "guest-account-1",
          login: "a3f9-0c12-77be-4d01",
          recovery_code: "fresh1234fresh1234fresh1234fresh",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as typeof fetch;
    putFirstStepsInFrontOfFetch();

    const result = await upgradeBackupSyncGuestAccount(
      storage,
      secretStore,
      state,
      { password: acceptedPassword("very secure password 12345") },
      new Date(2026, 3, 5),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected a successful upgrade result");
    }
    expect(result.login).toBe("a3f9-0c12-77be-4d01");
    expect(result.recoveryCode).toBe("fresh1234fresh1234fresh1234fresh");
    // The one and only local side effect on success: the guest marker is
    // gone from BOTH the draft and saved preferences on the returned state,
    // so the "Keep your access" CTA disappears immediately.
    expect(result.state.syncPreferences.guestSessionExpiresAt).toBeNull();
    expect(result.state.savedSyncPreferences.guestSessionExpiresAt).toBeNull();
    // Still connected — upgrade never revokes or reissues the session.
    expect(result.state.hasSyncSession).toBe(true);

    const [firstStep, upgradeCall] = (global.fetch as jest.Mock).mock.calls;
    expect(String(firstStep[0])).toContain("/auth/opaque/register");
    expect(String(upgradeCall[0])).toContain("/account/upgrade");
    expect((upgradeCall[1]?.headers as Headers).get("Authorization")).toBe(
      "Bearer guest-session-1",
    );
  });

  it.each([
    ["a replaced key", true],
    ["a kept key", false],
  ])("passes the upgrade's account key reset on for %s", async (_label, reset) => {
    const { storage, secretStore, state } = await loadGuestState();
    const upgrade = jest
      .spyOn(syncClientService, "upgradeGuestPartnerAccount")
      .mockResolvedValue({
        ok: true,
        preferences: { ...GUEST_SYNC_PREFERENCES, guestSessionExpiresAt: null },
        accountID: "guest-account-1",
        login: "a3f9-0c12-77be-4d01",
        recoveryCode: "fresh1234fresh1234fresh1234fresh",
        ...(reset ? { accountKeyReset: true as const } : {}),
      });

    try {
      const screenNow = new Date("2026-04-05T09:30:00.000Z");
      const result = await upgradeBackupSyncGuestAccount(
        storage,
        secretStore,
        state,
        { password: acceptedPassword("very secure password 12345") },
        screenNow,
      );

      expect(result.ok && result.accountKeyReset).toBe(reset ? true : undefined);
      // The rekey dates its new device identity with the screen's clock.
      expect(upgrade.mock.calls[0]?.[5]).toBe(screenNow);
    } finally {
      upgrade.mockRestore();
    }
  });

  it.each([
    ["a replaced key", true],
    ["a kept key", false],
  ])("passes an account_not_guest key reset on for %s", async (_label, reset) => {
    const { storage, secretStore, state } = await loadGuestState();
    const upgrade = jest
      .spyOn(syncClientService, "upgradeGuestPartnerAccount")
      .mockResolvedValue({
        ok: false,
        errorCode: "account_not_guest",
        preferences: { ...GUEST_SYNC_PREFERENCES, guestSessionExpiresAt: null },
        ...(reset ? { accountKeyReset: true as const } : {}),
      });
    try {
      const result = await upgradeBackupSyncGuestAccount(
        storage,
        secretStore,
        state,
        { password: acceptedPassword("very secure password 12345") },
        new Date("2026-04-05T09:30:00.000Z"),
      );

      expect(!result.ok && result.accountKeyReset).toBe(reset ? true : undefined);
    } finally {
      upgrade.mockRestore();
    }
  });

  it("clears the guest marker on account_not_guest so the CTA hides even though the call failed", async () => {
    const { storage, secretStore, state } = await loadGuestState();

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "account_not_guest" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "guest-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-05-05T08:00:00.000Z",
            sync_entitlement: {
              sync_allowed: false,
              source: "manual",
              updated_at: "2026-04-05T08:00:00.000Z",
              effective_at: "2026-04-05T08:00:00.000Z",
              explanation: "",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ) as typeof fetch;

    const result = await upgradeBackupSyncGuestAccount(
      storage,
      secretStore,
      state,
      { password: acceptedPassword("very secure password 12345") },
      new Date(2026, 3, 5),
    );

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected an account_not_guest failure");
    }
    expect(result.errorCode).toBe("account_not_guest");
    expect(result.state.syncPreferences.guestSessionExpiresAt).toBeNull();
    expect(result.state.syncPreferences.accountId).toBe("guest-account-1");
  });

  it("drops the sync session from the returned state when a refused upgrade ended a non-renewable guest session", async () => {
    const { storage, secretStore, state } = await loadGuestState();
    expect(state.hasSyncSession).toBe(true);

    global.fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;

    const result = await upgradeBackupSyncGuestAccount(
      storage,
      secretStore,
      state,
      { password: acceptedPassword("very secure password 12345") },
      new Date(2026, 3, 5),
    );

    expect(result).toEqual(
      expect.objectContaining({ ok: false, errorCode: "unauthorized" }),
    );
    expect(result.state.hasSyncSession).toBe(false);
    await expect(secretStore.readSyncSecrets()).resolves.toEqual(
      expect.objectContaining({ managedAuthSessionToken: null }),
    );
  });

  it("leaves the guest marker untouched on a retryable error (invalid_registration_input)", async () => {
    const { storage, secretStore, state } = await loadGuestState();

    global.fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "invalid_registration_input" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;

    const result = await upgradeBackupSyncGuestAccount(
      storage,
      secretStore,
      state,
      { password: acceptedPassword("short") },
      new Date(2026, 3, 5),
    );

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected an invalid_registration_input failure");
    }
    expect(result.errorCode).toBe("invalid_registration_input");
    // Retryable: the guest is still a guest, so the CTA and form must stay
    // exactly as they were for a retry.
    expect(result.state.syncPreferences.guestSessionExpiresAt).toBe(
      "2026-05-05T08:00:00.000Z",
    );
  });
});

describe("prepareBackupSyncSetup", () => {
  it("forwards a device_label_required failure without persisting any secrets", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    const blankLabelState = {
      ...state,
      syncPreferences: { ...state.syncPreferences, deviceLabel: "   " },
    };

    const result = await prepareBackupSyncSetup(
      storage,
      secretStore,
      blankLabelState,
      new Date(2026, 2, 19),
    );

    expect(result).toEqual({ ok: false, errorCode: "device_label_required" });
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
  });
});

describe("saveBackupSyncDraft", () => {
  it("returns the mapped endpoint validation error without touching storage", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    const draftState = {
      ...state,
      syncPreferences: {
        ...state.syncPreferences,
        mode: "self_hosted" as const,
        endpointInput: "http://public-server.example.com",
      },
    };

    const result = await saveBackupSyncDraft(storage, secretStore, draftState);

    expect(result).toEqual({ ok: false, errorCode: "insecure_public_http" });
    expect(storage.writeSyncPreferencesRecord).not.toHaveBeenCalled();
  });

  it("drops hasSyncSession in the rebuilt state when a materially-changed draft clears the locally stored secrets", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
      }),
    });
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    const connectedState = { ...initialState, hasSyncSession: true };
    const draftState = {
      ...connectedState,
      syncPreferences: {
        ...connectedState.syncPreferences,
        endpointInput: "192.168.1.30:8080",
      },
    };

    const result = await saveBackupSyncDraft(storage, secretStore, draftState, {
      allowStoredSecretReset: true,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected an ok draft-save result");
    }
    expect(result.state.hasStoredSyncSecrets).toBe(false);
    // Even though the caller still thought it had a live session, a material
    // change resets local secrets underneath it — the rebuilt state must not
    // keep claiming hasSyncSession, or the UI would show "connected" over
    // dead secrets.
    expect(result.state.hasSyncSession).toBe(false);
    await expect(secretStore.readSyncSecrets()).resolves.toBeNull();
  });

  it("keeps hasSyncSession false for a non-material draft save before ever connecting", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
      }),
    });
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    expect(initialState.hasSyncSession).toBe(false);
    // Same mode/label/endpoint as saved — not a material change, so secrets
    // survive and hasSyncSession stays whatever it already was (false).
    const draftState = {
      ...initialState,
      syncPreferences: { ...initialState.syncPreferences },
    };

    const result = await saveBackupSyncDraft(storage, secretStore, draftState);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected an ok draft-save result");
    }
    expect(result.state.hasStoredSyncSecrets).toBe(true);
    expect(result.state.hasSyncSession).toBe(false);
  });
});

describe("connectBackupSyncAccount additional branches", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("returns login_required without attempting any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await connectBackupSyncAccount(
      storage,
      secretStore,
      state,
      { login: "", password: "very-secure-pass" },
      "login",
      new Date(2026, 2, 19),
    );

    expect(result).toEqual({ ok: false, errorCode: "login_required" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("surfaces a TOTP challenge without persisting any session yet", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );

    global.fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "managed-account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "",
          session_expires_at: "",
          sync_entitlement: {
            sync_allowed: true,
            source: "manual",
            updated_at: "2026-03-19T08:15:00.000Z",
            effective_at: "2026-03-19T08:15:00.000Z",
            explanation: "Trial active.",
          },
          totp_challenge: {
            challenge_id: "chal-1",
            challenge_expires_at: "2026-03-19T08:20:00.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as typeof fetch;
    putFirstStepsInFrontOfFetch("very-secure-pass");

    const result = await connectBackupSyncAccount(
      storage,
      secretStore,
      initialState,
      { login: "a3f9-0c12-77be-4d01", password: "very-secure-pass" },
      "login",
      new Date(2026, 2, 19),
    );

    expect(result.ok).toBe(true);
    if (!result.ok || !("totpChallengeRequired" in result)) {
      throw new Error("expected a totp challenge result");
    }
    expect(result.totpChallengeRequired).toBe(true);
    expect(result.challengeID).toBe("chal-1");
    expect(result.challengeExpiresAt).toBe("2026-03-19T08:20:00.000Z");
    const secrets = await secretStore.readSyncSecrets();
    expect(secrets?.managedAuthSessionToken).toBeNull();
  });

  it("registers a self-hosted account and leaves the prior managed premium access untouched (self-hosted never reads managed billing)", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    // A prior sentinel value proves the self-hosted branch never overwrites
    // managedPremiumAccess with a managed billing fetch — loadManagedBillingSnapshot
    // short-circuits to null for self-hosted mode, so resolveManagedPremiumAccessAfterConnect
    // must fall back to this exact prior value.
    const seededState = {
      ...initialState,
      managedPremiumAccess: {
        ...createEmptySettingsManagedPremiumAccess(),
        planStatus: "inactive" as const,
      },
    };

    const server = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/register") && method === "POST") {
        return new Response(
          JSON.stringify({
            account_id: "self-hosted-account-1",
            session_token: "self-hosted-session-1",
            session_expires_at: "2026-03-20T08:15:00.000Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/sync/capabilities") && method === "GET") {
        return new Response(
          JSON.stringify({
            mode: "self_hosted",
            sync_enabled: true,
            recovery_supported: false,
            push_supported: false,
            portal_supported: false,
            advanced_cloud_insights: false,
            max_devices: 5,
            max_blob_bytes: 1024,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/sync/devices") && method === "POST") {
        return new Response(
          JSON.stringify({
            device_id: "device-1",
            device_label: "Pixel 7",
            created_at: "2026-03-19T08:15:00.000Z",
            last_seen_at: "2026-03-19T08:15:00.000Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    };
    global.fetch = jest.fn(
      answerFirstSteps(server, createOpaqueServer("correct horse battery staple")),
    ) as unknown as typeof fetch;

    const result = await connectBackupSyncAccount(
      storage,
      secretStore,
      seededState,
      { login: "alice", password: "correct horse battery staple" },
      "register",
      new Date(2026, 2, 19),
    );

    expect(result.ok).toBe(true);
    if (!result.ok || "totpChallengeRequired" in result) {
      throw new Error("expected a connected self-hosted state result");
    }
    expect(result.state.syncPreferences.mode).toBe("self_hosted");
    expect(result.state.syncPreferences.setupStatus).toBe("connected");
    expect(result.state.managedPremiumAccess).toEqual(
      seededState.managedPremiumAccess,
    );
  });
});

describe("completeBackupSyncTOTPChallenge", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("rejects a malformed code before any network call", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await completeBackupSyncTOTPChallenge(
      storage,
      secretStore,
      state,
      state.syncPreferences,
      { challengeID: "chal-1", code: "12", start: await startOf(secretStore) },
      new Date(2026, 2, 19),
    );

    expect(result).toEqual({ ok: false, errorCode: "totp_invalid_code" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("forwards a totp_challenge_invalid rejection from the server without finalising a session", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );

    global.fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "totp_challenge_invalid" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;

    const result = await completeBackupSyncTOTPChallenge(
      storage,
      secretStore,
      state,
      state.syncPreferences,
      { challengeID: "chal-1", code: "123456", start: await startOf(secretStore) },
      new Date(2026, 2, 19),
    );

    expect(result).toEqual({ ok: false, errorCode: "totp_challenge_invalid" });
    const secrets = await secretStore.readSyncSecrets();
    expect(secrets?.managedAuthSessionToken).toBeNull();
  });

  it("forwards a finalize failure from the post-challenge session check without marking the session connected", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/totp/challenge") && method === "POST") {
        return new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_token: "totp-session-1",
            session_expires_at: "2026-03-20T08:15:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "manual",
              updated_at: "2026-03-19T08:15:00.000Z",
              effective_at: "2026-03-19T08:15:00.000Z",
              explanation: "Trial active.",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/auth/session") && method === "GET") {
        return new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    }) as typeof fetch;

    const result = await completeBackupSyncTOTPChallenge(
      storage,
      secretStore,
      state,
      state.syncPreferences,
      { challengeID: "chal-1", code: "123456", start: await startOf(secretStore) },
      new Date(2026, 2, 19),
    );

    // The accepted code spent the challenge, so the screen restarts the login.
    expect(result).toEqual({
      ok: false,
      errorCode: "unauthorized",
      challengeSpent: true,
    });
    const secrets = await secretStore.readSyncSecrets();
    expect(secrets?.managedAuthSessionToken).toBeNull();
  });

  it("finalises the session after a valid code and refreshes managed premium access", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/totp/challenge") && method === "POST") {
        return new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_token: "totp-session-1",
            session_expires_at: "2026-03-20T08:15:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "manual",
              updated_at: "2026-03-19T08:15:00.000Z",
              effective_at: "2026-03-19T08:15:00.000Z",
              explanation: "Trial active.",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/auth/session") && method === "GET") {
        return new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-20T08:15:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "manual",
              updated_at: "2026-03-19T08:15:00.000Z",
              effective_at: "2026-03-19T08:15:00.000Z",
              explanation: "Trial active.",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/account/billing") && method === "GET") {
        return new Response(
          JSON.stringify({
            has_active_plan: true,
            premium_features: {
              doctor_pdf: true,
              advanced_insights: true,
              advanced_fertility: true,
              extended_reports: true,
              partner_access: true,
              reminders: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    }) as typeof fetch;

    const result = await completeBackupSyncTOTPChallenge(
      storage,
      secretStore,
      state,
      state.syncPreferences,
      { challengeID: "chal-1", code: "123456", start: await startOf(secretStore) },
      new Date(2026, 2, 19),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected a connected result");
    }
    expect(result.connected).toBe(true);
    expect(result.state.hasSyncSession).toBe(true);
    expect(result.state.syncPreferences.setupStatus).toBe("connected");
    expect(result.state.managedPremiumAccess.planStatus).toBe("active");
    const secrets = await secretStore.readSyncSecrets();
    expect(secrets?.managedAuthSessionToken).toBe("totp-session-1");
  });

  it("dates the replacement device of an account-change TOTP sign-in with the screen's clock", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    const screenNow = new Date("2026-03-19T09:30:00.000Z");
    const session = {
      account_id: "managed-account-2",
      login: "a3f9-0c12-77be-4d01",
      session_expires_at: "2026-03-20T08:15:00.000Z",
      sync_entitlement: {
        sync_allowed: true,
        source: "manual",
        updated_at: "2026-03-19T08:15:00.000Z",
        effective_at: "2026-03-19T08:15:00.000Z",
        explanation: "Trial active.",
      },
    };
    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      if (url.endsWith("/auth/totp/challenge") && method === "POST") {
        return json({ ...session, session_token: "totp-session-2" });
      }
      if (url.endsWith("/auth/session") && method === "GET") {
        return json(session);
      }
      if (url.endsWith("/account/billing") && method === "GET") {
        return json({ has_active_plan: false, premium_features: {} });
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    }) as typeof fetch;

    const result = await completeBackupSyncTOTPChallenge(
      storage,
      secretStore,
      state,
      { ...state.syncPreferences, accountId: "managed-account-1" },
      { challengeID: "chal-1", code: "123456", start: await startOf(secretStore) },
      screenNow,
      { confirmAccountKeyReplacement: async () => true },
    );

    expect(result.ok && result.accountKeyReset).toBe(true);
    const secrets = await secretStore.readSyncSecrets();
    expect(secrets?.device.deviceID).not.toBe(PREPARED_MANAGED_SECRETS.device.deviceID);
    expect(secrets?.device.createdAt).toBe(screenNow.toISOString());
  });

  it("persists the refresh token issued alongside the post-2FA session", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/totp/challenge") && method === "POST") {
        return new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_token: "totp-session-1",
            session_expires_at: "2026-03-20T08:15:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "manual",
              updated_at: "2026-03-19T08:15:00.000Z",
              effective_at: "2026-03-19T08:15:00.000Z",
              explanation: "Trial active.",
            },
            refresh_token: "totp-refresh-1",
            refresh_token_expires_at: "2026-06-17T08:15:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/auth/session") && method === "GET") {
        return new Response(
          JSON.stringify({
            account_id: "managed-account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-20T08:15:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "manual",
              updated_at: "2026-03-19T08:15:00.000Z",
              effective_at: "2026-03-19T08:15:00.000Z",
              explanation: "Trial active.",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/account/billing") && method === "GET") {
        return new Response(
          JSON.stringify({
            has_active_plan: true,
            premium_features: {
              doctor_pdf: true,
              advanced_insights: true,
              advanced_fertility: true,
              extended_reports: true,
              partner_access: true,
              reminders: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    }) as typeof fetch;

    const result = await completeBackupSyncTOTPChallenge(
      storage,
      secretStore,
      state,
      state.syncPreferences,
      { challengeID: "chal-1", code: "123456", start: await startOf(secretStore) },
      new Date(2026, 2, 19),
    );

    expect(result.ok).toBe(true);
    const secrets = await secretStore.readSyncSecrets();
    // A session finalized after the second factor must be as renewable as one
    // from a password-only login; otherwise 2FA users alone would be pushed
    // back to re-entering credentials when the short session expires.
    expect(secrets?.managedAuthSessionToken).toBe("totp-session-1");
    expect(secrets?.managedRefreshToken).toBe("totp-refresh-1");
    expect(secrets?.managedRefreshTokenExpiresAt).toBe("2026-06-17T08:15:00.000Z");
    expect(secrets?.managedAuthSessionExpiresAt).toBe("2026-03-20T08:15:00.000Z");
  });
});

describe("recoverBackupSyncAccess", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("returns login_required before attempting any network recovery", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await recoverBackupSyncAccess(
      storage,
      secretStore,
      state,
      { login: "", password: "correct horse battery staple" },
      "some recovery phrase",
      new Date(2026, 3, 5),
    );

    expect(result).toEqual({ ok: false, errorCode: "login_required" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("recovers self-hosted sync access, attaches a fresh device, and returns a connected state", async () => {
    const originalSecrets = createSyncSecretsRecord(
      "Original device",
      new Date("2026-04-01T08:00:00.000Z"),
    );
    const secretStore = createSyncSecretStoreMock(); // brand-new device: nothing prepared locally yet.
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Recovered Pixel",
      }),
    });
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    expect(initialState.hasStoredSyncSecrets).toBe(false);

    const server = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/login") && method === "POST") {
        return new Response(
          JSON.stringify({
            account_id: "self-hosted-account-1",
            session_token: "recovery-session-1",
            session_expires_at: "2026-04-06T08:00:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/sync/capabilities") && method === "GET") {
        return new Response(
          JSON.stringify({
            mode: "self_hosted",
            sync_enabled: true,
            recovery_supported: true,
            push_supported: false,
            portal_supported: false,
            advanced_cloud_insights: false,
            max_devices: 5,
            max_blob_bytes: 1024,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/sync/recovery-key") && method === "GET") {
        return new Response(
          JSON.stringify({
            algorithm: "xchacha20poly1305",
            kdf: "bip39_seed_hkdf_sha256",
            mnemonic_word_count: 12,
            wrap_nonce_hex: originalSecrets.record.wrappedKey.wrapNonceHex,
            wrapped_master_key_hex:
              originalSecrets.record.wrappedKey.wrappedMasterKeyHex,
            phrase_fingerprint_hex:
              originalSecrets.record.wrappedKey.phraseFingerprintHex,
            updated_at: "2026-04-01T08:00:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/sync/devices") && method === "POST") {
        return new Response(
          JSON.stringify({
            device_id: "recovered-device-1",
            device_label: "Recovered Pixel",
            created_at: "2026-04-05T08:05:00.000Z",
            last_seen_at: "2026-04-05T08:05:00.000Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    };
    global.fetch = jest.fn(
      answerFirstSteps(server, createOpaqueServer("correct horse battery staple")),
    ) as unknown as typeof fetch;

    const result = await recoverBackupSyncAccess(
      storage,
      secretStore,
      initialState,
      { login: "alice@example.com", password: "correct horse battery staple" },
      originalSecrets.recoveryPhrase,
      new Date("2026-04-05T08:05:00.000Z"),
    );

    expect(result.ok).toBe(true);
    if (!result.ok || !("state" in result)) {
      throw new Error("expected a successful recovery result");
    }
    expect(result.state.hasSyncSession).toBe(true);
    expect(result.state.syncPreferences.setupStatus).toBe("connected");
    expect(result.state.syncPreferences.mode).toBe("self_hosted");

    const storedSecrets = await secretStore.readSyncSecrets();
    expect(storedSecrets?.authSessionToken).toBe("recovery-session-1");
    expect(storedSecrets?.masterKeyHex).toBe(originalSecrets.record.masterKeyHex);
  });
});

const UPLOAD_CONSENT_GIVEN_AT = "2026-04-05T08:00:00.000Z";

function uploadConsent(purpose: "managed_sync" | "self_hosted_sync", revision?: string) {
  return {
    [purpose]: {
      revision: revision ?? DATA_SHARING_CONSENT_REVISION,
      givenAt: UPLOAD_CONSENT_GIVEN_AT,
    },
  };
}

describe("uploadBackupSyncSnapshot", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it.each([
    ["no consent is recorded", undefined, "self_hosted"],
    ["the consent is for the other destination", uploadConsent("managed_sync"), "self_hosted"],
    [
      "the consent is for an older revision",
      uploadConsent("self_hosted_sync", "2000-01-01"),
      "self_hosted",
    ],
    ["only the other destination is consented (managed)", uploadConsent("self_hosted_sync"), "managed"],
  ] as const)(
    "refuses with consent_required and no network call when %s",
    async (_label, dataSharingConsent, mode) => {
      const preparedSecrets = createSyncSecretsRecord(
        "Pixel 7",
        new Date("2026-04-05T08:00:00.000Z"),
      );
      const storage = createLocalAppStorageMock({
        readSyncPreferencesRecord: jest.fn().mockResolvedValue({
          ...createDefaultSyncPreferencesRecord(),
          mode,
          ...(mode === "self_hosted"
            ? {
                endpointInput: "192.168.1.20:8080",
                normalizedEndpoint: "http://192.168.1.20:8080",
              }
            : {}),
          deviceLabel: "Pixel 7",
          setupStatus: "local_ready",
          preparedAt: "2026-04-05T08:00:00.000Z",
          dataSharingConsent,
        }),
      });
      const secretStore = createSyncSecretStoreMock({
        ...preparedSecrets.record,
        authSessionToken: "upload-session-1",
      });
      const state = await loadSettingsScreenState(
        storage,
        secretStore,
        new Date(2026, 3, 5),
      );
      const fetchSpy = jest.fn();
      global.fetch = fetchSpy as unknown as typeof fetch;
      const uploadSpy = jest.spyOn(syncClientService, "runSyncUpload");

      const result = await uploadBackupSyncSnapshot(
        storage,
        secretStore,
        state,
        new Date(2026, 3, 5),
      );

      expect(result).toEqual({ ok: false, errorCode: "consent_required" });
      expect(
        await adoptBackupSyncRecoveryPhrase(
          storage,
          secretStore,
          state,
          preparedSecrets.recoveryPhrase,
          () => true,
          { confirmAccountKeyReplacement: async () => true },
        ),
      ).toEqual({ ok: false, errorCode: "consent_required" });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(uploadSpy).not.toHaveBeenCalled();
      uploadSpy.mockRestore();
    },
  );

  it("returns sync_not_prepared without any network call when no local secrets are stored", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        dataSharingConsent: uploadConsent("managed_sync"),
      }),
    });
    const secretStore = createSyncSecretStoreMock();
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await uploadBackupSyncSnapshot(
      storage,
      secretStore,
      state,
      new Date(2026, 3, 5),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("names an unfinished restore instead of asking to prepare sync, without any network call", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        restoreInProgress: true,
        dataSharingConsent: uploadConsent("self_hosted_sync"),
      }),
    });
    const secretStore = createSyncSecretStoreMock(
      createSyncSecretsRecord("Pixel 7", new Date("2026-04-05T08:00:00.000Z")).record,
    );
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await uploadBackupSyncSnapshot(
      storage,
      secretStore,
      state,
      new Date(2026, 3, 5),
    );

    expect(result).toEqual({ ok: false, errorCode: "restore_incomplete" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("uploads a fresh-device snapshot after the no-existing-backup probe and marks the state connected", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-04-05T08:00:00.000Z"),
    );
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-04-05T08:00:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
        dataSharingConsent: uploadConsent("self_hosted_sync"),
      }),
    });
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "upload-session-1",
    });
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/sync/blob") && method === "GET") {
        return new Response(JSON.stringify({ error: "blob_not_found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/sync/capabilities") && method === "GET") {
        return new Response(
          JSON.stringify({
            mode: "self_hosted",
            sync_enabled: true,
            recovery_supported: false,
            push_supported: false,
            portal_supported: false,
            advanced_cloud_insights: false,
            max_devices: 5,
            max_blob_bytes: 16777216,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/sync/blob") && method === "PUT") {
        return new Response(
          JSON.stringify({
            schema_version: SYNC_SNAPSHOT_SCHEMA_VERSION,
            generation: 501,
            checksum_sha256: "checksum-upload-1",
            ciphertext_base64: "ignored-in-this-test",
            ciphertext_size: 0,
            updated_at: "2026-04-05T08:10:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    }) as typeof fetch;

    const result = await uploadBackupSyncSnapshot(
      storage,
      secretStore,
      initialState,
      new Date("2026-04-05T08:10:00.000Z"),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected a successful upload result");
    }
    expect(result.state.hasSyncSession).toBe(true);
    // The floor is the generation the device sent, not the server's echo (501).
    expect(result.state.syncPreferences.lastRemoteGeneration).toBe(
      new Date("2026-04-05T08:10:00.000Z").getTime(),
    );
    expect(result.state.syncPreferences.lastSyncedAt).toBe(
      "2026-04-05T08:10:00.000Z",
    );
    expect(result.state.syncPreferences.setupStatus).toBe("connected");
  });
});

it.each([true, undefined])(
  "passes on from an upload and a restore what came back at the server: %s",
  async (hasReturnedPackage) => {
    const preferences = {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted" as const,
      dataSharingConsent: uploadConsent("self_hosted_sync"),
    };
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue(preferences),
    });
    const secretStore = createSyncSecretStoreMock();
    const now = new Date(2026, 3, 5);
    const state = await loadSettingsScreenState(storage, secretStore, now);
    const done = {
      ok: true as const,
      preferences,
      ...(hasReturnedPackage === undefined ? {} : { hasReturnedPackage }),
    };
    const upload = jest.spyOn(syncClientService, "runSyncUpload").mockResolvedValue(done);
    const restore = jest
      .spyOn(syncClientService, "runSyncRestore")
      .mockResolvedValue({ ...done, entriesLeftOut: 0 });
    try {
      const results = [
        await uploadBackupSyncSnapshot(storage, secretStore, state, now),
        await restoreBackupSyncSnapshot(storage, secretStore, state, now),
      ];
      expect(results.map((one) => one.ok && one.hasReturnedPackage)).toEqual([
        hasReturnedPackage,
        hasReturnedPackage,
      ]);
    } finally {
      upload.mockRestore();
      restore.mockRestore();
    }
  },
);

describe("restoreBackupSyncSnapshot", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("hands the older-backup guard to the sync restore and passes its decline through", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const guard = { confirmRestoreOlderBackup: jest.fn().mockResolvedValue(false) };
    const isScreenOpen = () => true;
    const restoreSpy = jest
      .spyOn(syncClientService, "runSyncRestore")
      .mockResolvedValue({ ok: false, errorCode: "restore_older_backup_declined" });

    try {
      const result = await restoreBackupSyncSnapshot(
        storage,
        secretStore,
        state,
        new Date(2026, 3, 5),
        guard,
        isScreenOpen,
      );

      expect(result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
      expect(restoreSpy).toHaveBeenCalledWith(
        storage,
        secretStore,
        state.savedSyncPreferences,
        undefined,
        undefined,
        undefined,
        guard,
        { isScreenOpen },
      );
    } finally {
      restoreSpy.mockRestore();
    }
  });

  it("returns sync_not_prepared without any network call when no local secrets are stored", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock();
    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const result = await restoreBackupSyncSnapshot(
      storage,
      secretStore,
      state,
      new Date(2026, 3, 5),
    );

    expect(result).toEqual({ ok: false, errorCode: "sync_not_prepared" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("decrypts a remote snapshot, restores canonical local storage, and returns a connected state", async () => {
    const preparedSecrets = createSyncSecretsRecord(
      "Pixel 7",
      new Date("2026-04-05T08:00:00.000Z"),
    );
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        normalizedEndpoint: "http://192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
        preparedAt: "2026-04-05T08:00:00.000Z",
        lastRemoteGeneration: null,
        lastSyncedAt: null,
      }),
    });
    const secretStore = createSyncSecretStoreMock({
      ...preparedSecrets.record,
      authSessionToken: "restore-session-1",
    });
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );

    const dayLog = { ...createEmptyDayLogRecord("2026-03-11"), mood: 5 };
    const snapshotPayload = encodeSyncSnapshot({
      schemaVersion: SYNC_SNAPSHOT_SCHEMA_VERSION,
      createdAt: "2026-04-05T08:12:00.000Z",
      bootstrapState: await storage.readBootstrapState(),
      profile: await storage.readProfileRecord(),
      symptomRecords: await storage.listSymptomRecords(),
      // The second record of a date is left out.
      dayLogs: [dayLog, { ...dayLog, mood: 1 }],
      pregnancies: [],
      kickSessions: [],
      contractionSessions: [],
      postpartumRecords: [],
      screeningResponses: [],
    });
    const encryptedEnvelope = encryptSyncPayload(
      preparedSecrets.record.masterKeyHex,
      snapshotPayload,
      buildSyncPayloadAad(SYNC_SNAPSHOT_SCHEMA_VERSION, 456),
    );
    const ciphertextBytes = new TextEncoder().encode(
      JSON.stringify(encryptedEnvelope),
    );
    const ciphertextBase64 = fromByteArray(ciphertextBytes);

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/sync/blob") && method === "GET") {
        return new Response(
          JSON.stringify({
            schema_version: SYNC_SNAPSHOT_SCHEMA_VERSION,
            generation: 456,
            checksum_sha256: "checksum-restore-1",
            ciphertext_base64: ciphertextBase64,
            ciphertext_size: ciphertextBytes.byteLength,
            updated_at: "2026-04-05T08:12:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    }) as typeof fetch;

    const result = await restoreBackupSyncSnapshot(
      storage,
      secretStore,
      initialState,
      new Date("2026-04-05T08:12:00.000Z"),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected a successful restore result");
    }
    expect(result.state.hasSyncSession).toBe(true);
    expect(result.state.syncPreferences.lastRemoteGeneration).toBe(456);
    expect(result.state.syncPreferences.setupStatus).toBe("connected");
    expect(result.entriesLeftOut).toBe(1);
    expect(storage.replaceAllLocalData).toHaveBeenCalledTimes(1);
    expect(lastReplacement(storage)?.dayLogs).toEqual([dayLog]);
  });
});

describe("disconnectBackupSyncAccount", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("logs out of the managed session and resets to a local-only disconnected state", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        mode: "managed",
        endpointInput: "",
        normalizedEndpoint: "https://sync.ovumcy.cloud",
        deviceLabel: "Pixel 7",
        setupStatus: "connected",
        preparedAt: "2026-03-19T08:15:00.000Z",
        lastRemoteGeneration: 7,
        lastSyncedAt: "2026-03-19T09:00:00.000Z",
      }),
    });
    const secretStore = createSyncSecretStoreMock({
      ...PREPARED_MANAGED_SECRETS,
      managedAuthSessionToken: "managed-session-1",
    });

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/auth/session") && method === "GET") {
        return new Response(
          JSON.stringify({
            account_id: "acct-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-06-19T08:15:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "manual",
              updated_at: "2026-03-19T08:15:00.000Z",
              effective_at: "2026-03-19T08:15:00.000Z",
              explanation: "Trial active.",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/account/billing") && method === "GET") {
        return new Response(
          JSON.stringify({
            has_active_plan: true,
            premium_features: {
              doctor_pdf: true,
              advanced_insights: true,
              advanced_fertility: true,
              extended_reports: true,
              partner_access: true,
              reminders: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/auth/session") && method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected fetch in test: ${method} ${url}`);
    }) as typeof fetch;

    const state = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 2, 19),
    );
    expect(state.hasSyncSession).toBe(true);
    expect(state.managedPremiumAccess.planStatus).toBe("active");

    const result = await disconnectBackupSyncAccount(
      storage,
      secretStore,
      state,
      new Date(2026, 2, 19),
    );

    expect(result.ok).toBe(true);
    expect(result.state.hasSyncSession).toBe(false);
    expect(result.state.managedPremiumAccess).toEqual(
      createEmptySettingsManagedPremiumAccess(),
    );
    const remainingSecrets = await secretStore.readSyncSecrets();
    expect(remainingSecrets?.managedAuthSessionToken).toBeNull();
  });
});

describe("clearUnauthorizedBackupSyncSession", () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockRejectedValue(new Error("offline"));
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("clears local session state without any network call and resets managed premium access", async () => {
    const storage = createLocalAppStorageMock({
      readSyncPreferencesRecord: jest.fn().mockResolvedValue({
        ...createDefaultSyncPreferencesRecord(),
        mode: "self_hosted",
        endpointInput: "192.168.1.20:8080",
        deviceLabel: "Pixel 7",
        setupStatus: "local_ready",
      }),
    });
    const secretStore = createSyncSecretStoreMock({
      ...PREPARED_MANAGED_SECRETS,
      authSessionToken: "stale-session-1",
    });
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );

    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { outcome, state: nextState } = await clearUnauthorizedBackupSyncSession(
      storage,
      secretStore,
      initialState,
      readBackupSyncSessionEpoch(),
      new Date(2026, 3, 5),
    );

    expect(outcome).toBe("signed_out");
    expect(nextState.hasSyncSession).toBe(false);
    expect(nextState.managedPremiumAccess).toEqual(
      createEmptySettingsManagedPremiumAccess(),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    const remainingSecrets = await secretStore.readSyncSecrets();
    expect(remainingSecrets?.authSessionToken).toBeNull();
  });

  it("keeps the current state when the local sign-out cannot finish", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock({
      ...PREPARED_MANAGED_SECRETS,
      authSessionToken: "stale-session-1",
    });
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    jest
      .spyOn(secretStore, "readSyncSecrets")
      .mockRejectedValue(new Error("secure store unavailable"));

    await expect(
      clearUnauthorizedBackupSyncSession(
        storage,
        secretStore,
        initialState,
        readBackupSyncSessionEpoch(),
        new Date(2026, 3, 5),
      ),
    ).resolves.toEqual({ outcome: "kept", state: initialState });
  });

  it("leaves a session established after the unauthorized call signed in", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock({
      ...PREPARED_MANAGED_SECRETS,
      managedAuthSessionToken: "access-old",
    });
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const sessionEpoch = readBackupSyncSessionEpoch();
    const current = await secretStore.readSyncSecrets();
    await writeNewManagedSession(
      secretStore,
      { ...current!, authSessionToken: null, managedAuthSessionToken: "access-new" },
      readSyncWipeEpoch(),
    );

    const cleared = await clearUnauthorizedBackupSyncSession(
      storage,
      secretStore,
      initialState,
      sessionEpoch,
      new Date(2026, 3, 5),
    );
    // The screen shows the standing session, not the refused one's state.
    expect(cleared.outcome).toBe("superseded");
    expect(cleared.state).not.toBe(initialState);
    expect(cleared.state.hasSyncSession).toBe(true);
    expect((await secretStore.readSyncSecrets())?.managedAuthSessionToken).toBe(
      "access-new",
    );
  });

  it("keeps the refusal when the standing session's state cannot load", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock({
      ...PREPARED_MANAGED_SECRETS,
      managedAuthSessionToken: "access-old",
    });
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const sessionEpoch = readBackupSyncSessionEpoch();
    const current = await secretStore.readSyncSecrets();
    await writeNewManagedSession(
      secretStore,
      { ...current!, authSessionToken: null, managedAuthSessionToken: "access-new" },
      readSyncWipeEpoch(),
    );
    jest
      .mocked(storage.readProfileRecord)
      .mockRejectedValueOnce(new Error("database locked"));

    await expect(
      clearUnauthorizedBackupSyncSession(
        storage,
        secretStore,
        initialState,
        sessionEpoch,
        new Date(2026, 3, 5),
      ),
    ).resolves.toEqual({ outcome: "kept", state: initialState });
  });

  it("reports a sign-out when the reload ends the standing session too", async () => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock({
      ...PREPARED_MANAGED_SECRETS,
      managedAuthSessionToken: "access-old",
    });
    const initialState = await loadSettingsScreenState(
      storage,
      secretStore,
      new Date(2026, 3, 5),
    );
    const sessionEpoch = readBackupSyncSessionEpoch();
    const current = await secretStore.readSyncSecrets();
    await writeNewManagedSession(
      secretStore,
      { ...current!, authSessionToken: null, managedAuthSessionToken: "access-new" },
      readSyncWipeEpoch(),
    );
    const reloadSpy = jest
      .spyOn(settingsStateService, "loadSettingsScreenState")
      .mockResolvedValueOnce({ ...initialState, hasSyncSession: false });

    const cleared = await clearUnauthorizedBackupSyncSession(
      storage,
      secretStore,
      initialState,
      sessionEpoch,
      new Date(2026, 3, 5),
    );
    reloadSpy.mockRestore();

    expect(cleared.outcome).toBe("signed_out");
    expect(cleared.state.hasSyncSession).toBe(false);
  });
});

describe("account key reset hand-off to the screen", () => {
  const selfHostedConnected = {
    ...createDefaultSyncPreferencesRecord(),
    mode: "self_hosted" as const,
    endpointInput: "192.168.1.20:8080",
    normalizedEndpoint: "http://192.168.1.20:8080",
    deviceLabel: "Pixel 7",
    setupStatus: "connected" as const,
  };
  const capabilities = {
    mode: "self_hosted",
    syncEnabled: true,
    recoverySupported: true,
    pushSupported: false,
    portalSupported: false,
    advancedCloudInsights: false,
    maxDevices: 5,
    maxBlobBytes: 16 << 20,
  } as const;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["a replaced key", true],
    ["a kept key", false],
  ])("passes the connect's account key reset on for %s", async (_label, reset) => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(storage, secretStore, new Date(2026, 2, 19));
    jest.spyOn(syncClientService, "connectSyncAccount").mockResolvedValue({
      ok: true,
      capabilities,
      preferences: selfHostedConnected,
      ...(reset ? { accountKeyReset: true as const } : {}),
    });

    const result = await connectBackupSyncAccount(
      storage,
      secretStore,
      state,
      { login: "a3f9-0c12-77be-4d01", password: "very-secure-pass" },
      "login",
      new Date(2026, 2, 19),
    );

    expect(result.ok && "state" in result && result.accountKeyReset).toBe(reset ? true : undefined);
  });

  it.each([
    ["a replaced key", true],
    ["a kept key", false],
  ])("passes the TOTP finalize's account key reset on for %s", async (_label, reset) => {
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(PREPARED_MANAGED_SECRETS);
    const state = await loadSettingsScreenState(storage, secretStore, new Date(2026, 2, 19));
    jest.spyOn(syncTotpService, "completeTOTPChallenge").mockResolvedValue({
      ok: true,
      auth: {
        accountID: "account-b",
        sessionToken: "community-after-totp",
        sessionExpiresAt: "2026-03-20T08:00:00.000Z",
      },
    } as Awaited<ReturnType<typeof syncTotpService.completeTOTPChallenge>>);
    jest.spyOn(syncClientService, "finalizeSyncSessionAfterTOTP").mockResolvedValue({
      ok: true,
      capabilities,
      preferences: selfHostedConnected,
      ...(reset ? { accountKeyReset: true as const } : {}),
    });

    const result = await completeBackupSyncTOTPChallenge(
      storage,
      secretStore,
      state,
      selfHostedConnected,
      { challengeID: "chal-1", code: "123456", start: await startOf(secretStore) },
      new Date(2026, 2, 19),
    );

    expect(result.ok && result.accountKeyReset).toBe(reset ? true : undefined);
  });
});

describe("disconnectBackupSyncAccount after a sign-in during the disconnect", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["stands", true],
    ["was already gone at the reload", false],
  ])("reports superseded only while the new session %s", async (_label, standing) => {
    const currentState = createLoadedSettingsStateFixture({ hasSyncSession: true });
    jest.spyOn(syncClientService, "disconnectSyncAccount").mockResolvedValue({
      ok: true,
      preferences: currentState.savedSyncPreferences,
      superseded: true,
      remoteSignOut: "confirmed",
    });
    const reloaded = createLoadedSettingsStateFixture({ hasSyncSession: standing });
    jest
      .spyOn(settingsStateService, "loadSettingsScreenState")
      .mockResolvedValueOnce(reloaded);

    const result = await disconnectBackupSyncAccount(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(null),
      currentState,
      new Date(2026, 2, 19),
    );

    expect(result.superseded).toBe(standing);
    expect(result.state).toBe(reloaded);
  });

  it("falls back to a built state that still holds the new session when the reload fails", async () => {
    const currentState = createLoadedSettingsStateFixture({ hasSyncSession: true });
    jest.spyOn(syncClientService, "disconnectSyncAccount").mockResolvedValue({
      ok: true,
      preferences: { ...currentState.savedSyncPreferences, setupStatus: "connected" },
      superseded: true,
      remoteSignOut: "confirmed",
    });
    jest
      .spyOn(settingsStateService, "loadSettingsScreenState")
      .mockRejectedValueOnce(new Error("storage unavailable"));

    const result = await disconnectBackupSyncAccount(
      createLocalAppStorageMock(),
      createSyncSecretStoreMock(null),
      currentState,
      new Date(2026, 2, 19),
    );

    expect(result.ok).toBe(true);
    expect(result.superseded).toBe(true);
    expect(result.state.hasSyncSession).toBe(true);
  });
});
