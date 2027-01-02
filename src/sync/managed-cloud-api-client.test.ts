import { createSyncSecretsRecord } from "../security/sync-crypto";
import { acceptedPassword } from "../test/accepted-password";
import {
  answerFirstSteps,
  createCloudOpaqueServer,
  DRAWN_ACCOUNT_ID,
  PASSWORD,
  TICKET,
  type OpaqueServer,
} from "../test/opaque-server";
import {
  createManagedCloudAPIClient as createBareClient,
  isManagedCloudTransportFailure,
} from "./managed-cloud-api-client";

jest.mock("expo-crypto", () => ({
  getRandomBytes: (length: number) =>
    jest.requireActual<typeof import("@noble/hashes/utils.js")>("@noble/hashes/utils.js").randomBytes(length),
}));
jest.mock("../security/platform-scrypt", () => ({
  scryptBytes: (input: Uint8Array) =>
    jest
      .requireActual<typeof import("../test/opaque-server")>("../test/opaque-server")
      .stretchForTest(input),
}));

// The first step of a proof is answered by the server's half, so `fetch` sees the
// actions and every other request only. The account's password is PASSWORD.
function createManagedCloudAPIClient(
  baseURL: string,
  fetch: typeof global.fetch,
  server: OpaqueServer = createCloudOpaqueServer(),
) {
  const answer = fetch as unknown as Parameters<typeof answerFirstSteps>[0];
  return createBareClient(baseURL, answerFirstSteps(answer, server));
}

const NEW_PASSWORD = acceptedPassword("eight amber harbours");
const RECORD = expect.stringMatching(/^[A-Za-z0-9+/]{172}$/) as string;

describe("managed-cloud-api-client", () => {
  it("maps register, session, billing, and sync-session responses", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "account-1",
            login: "a3f9-0c12-77be-4d01",
            session_token: "managed-session-1",
            session_expires_at: "2026-03-24T00:00:00.000Z",
            sync_entitlement: {
              sync_allowed: false,
              source: "default_register",
              updated_at: "2026-03-23T00:00:00.000Z",
              effective_at: "2026-03-23T00:00:00.000Z",
              explanation: "Pending plan.",
            },
          }),
          {
            status: 201,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "account-1",
            login: "a3f9-0c12-77be-4d01",
            session_expires_at: "2026-03-24T00:00:00.000Z",
            sync_entitlement: {
              sync_allowed: true,
              source: "manual_admin",
              updated_at: "2026-03-23T00:10:00.000Z",
              effective_at: "2026-03-23T00:10:00.000Z",
              explanation: "Granted for beta.",
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            has_active_plan: true,
            premium_features: {
              advanced_fertility: true,
              doctor_pdf: true,
              advanced_insights: true,
              extended_reports: true,
              partner_access: true,
              reminders: true,
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "account-1",
            session_token: "sync-session-1",
            session_expires_at: "2026-03-24T01:00:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.register({
        password: NEW_PASSWORD,
      }),
    ).resolves.toEqual({
      ok: true,
      auth: expect.objectContaining({
        accountID: "account-1",
        login: "a3f9-0c12-77be-4d01",
        sessionToken: "managed-session-1",
        entitlement: expect.objectContaining({
          syncAllowed: false,
        }),
      }),
    });

    await expect(client.getSession("managed-session-1")).resolves.toEqual({
      ok: true,
      session: expect.objectContaining({
        accountID: "account-1",
        entitlement: expect.objectContaining({
          syncAllowed: true,
        }),
      }),
    });

    await expect(client.getBillingSnapshot("managed-session-1")).resolves.toEqual({
      ok: true,
      billing: {
        hasActivePlan: true,
        premiumFeatures: {
          advancedFertility: true,
          advancedInsights: true,
          doctorPDF: true,
          extendedReports: true,
          partnerAccess: true,
          reminders: true,
        },
        activeSubscription: null,
        offers: [],
        storeAccountRef: null,
      },
    });

    await expect(client.createSyncSession("managed-session-1")).resolves.toEqual({
      ok: true,
      auth: {
        accountID: "account-1",
        sessionToken: "sync-session-1",
        sessionExpiresAt: "2026-03-24T01:00:00.000Z",
      },
      recoveryPhraseFingerprintHex: null,
    });
  });

  it.each([
    [null, null],
    ["0123456789abcdef", "0123456789abcdef"],
  ])("reads the sync-session phrase fingerprint %p", async (wire, expected) => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          session_token: "sync-session-1",
          session_expires_at: "2026-03-24T01:00:00.000Z",
          recovery_phrase_fingerprint_hex: wire,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(client.createSyncSession("managed-session-1")).resolves.toMatchObject({
      ok: true,
      recoveryPhraseFingerprintHex: expected,
    });
  });

  // A malformed value read as "none known" would let a revoked phrase through.
  it.each(["0123456789ABCDEF", "0123", 42])(
    "refuses a malformed sync-session phrase fingerprint %p",
    async (wire) => {
      const fetch = jest.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            account_id: "account-1",
            session_token: "sync-session-1",
            session_expires_at: "2026-03-24T01:00:00.000Z",
            recovery_phrase_fingerprint_hex: wire,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      const client = createManagedCloudAPIClient(
        "http://127.0.0.1:8090",
        fetch as unknown as typeof global.fetch,
      );

      await expect(client.createSyncSession("managed-session-1")).resolves.toMatchObject({
        ok: false,
      });
    },
  );

  it("parses billing offers tolerantly: malformed entries drop, valid entries survive", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          has_active_plan: true,
          offers: [
            // Valid promo with full copy + play_checkout action.
            {
              id: "offer-1",
              kind: "subscription_promo",
              audience: ["trial"],
              startsAt: "2026-06-01T00:00:00.000Z",
              endsAt: "2026-08-01T00:00:00.000Z",
              copy: {
                en: { title: "Summer deal", body: "Save 20%", cta: "Upgrade" },
                ru: { title: "Летняя акция", body: "Скидка 20%", cta: "Обновить" },
                // Malformed locale entry: dropped, offer survives.
                de: { title: "Nur Titel" },
              },
              action: {
                type: "play_checkout",
                productId: "premium",
                basePlanId: "monthly",
                offerId: "summer20",
              },
            },
            // Announcement pointing at a screen; optional fields absent.
            {
              id: "offer-2",
              kind: "announcement",
              copy: {
                en: { title: "New", body: "Backup got faster", cta: "Open" },
              },
              action: { type: "screen", screen: "backup-sync" },
            },
            // Malformed entries: dropped without failing the snapshot.
            { kind: "subscription_promo" },
            { id: "", kind: "announcement", action: { type: "screen" } },
            { id: "offer-3", kind: "announcement", action: "not-an-object" },
            "not-an-object",
            null,
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8091",
      fetch as unknown as typeof global.fetch,
    );

    const result = await client.getBillingSnapshot("managed-session-1");
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected ok billing snapshot");
    }
    expect(result.billing.offers).toEqual([
      {
        id: "offer-1",
        kind: "subscription_promo",
        audience: ["trial"],
        startsAt: "2026-06-01T00:00:00.000Z",
        endsAt: "2026-08-01T00:00:00.000Z",
        copy: {
          en: { title: "Summer deal", body: "Save 20%", cta: "Upgrade" },
          ru: { title: "Летняя акция", body: "Скидка 20%", cta: "Обновить" },
        },
        action: {
          type: "play_checkout",
          productId: "premium",
          basePlanId: "monthly",
          offerId: "summer20",
          screen: null,
        },
      },
      {
        id: "offer-2",
        kind: "announcement",
        audience: [],
        startsAt: null,
        endsAt: null,
        copy: {
          en: { title: "New", body: "Backup got faster", cta: "Open" },
        },
        action: {
          type: "screen",
          productId: null,
          basePlanId: null,
          offerId: null,
          screen: "backup-sync",
        },
      },
    ]);
  });

  it("maps a missing or invalid offers field to an empty list", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ has_active_plan: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ has_active_plan: true, offers: "corrupted" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8091",
      fetch as unknown as typeof global.fetch,
    );

    const missing = await client.getBillingSnapshot("managed-session-1");
    expect(missing.ok && missing.billing.offers).toEqual([]);
    const invalid = await client.getBillingSnapshot("managed-session-1");
    expect(invalid.ok && invalid.billing.offers).toEqual([]);
  });

  it.each([
    ["a lowercase UUID", "0f8fad5b-d9cb-469f-a165-70867728950e", "0f8fad5b-d9cb-469f-a165-70867728950e"],
    ["an uppercase UUID", "0F8FAD5B-D9CB-469F-A165-70867728950E", "0F8FAD5B-D9CB-469F-A165-70867728950E"],
    ["a login", "owner@example.com", null],
    ["an internal account id", "acct-test-0001", null],
    ["a UUID with a trailing newline", "0f8fad5b-d9cb-469f-a165-70867728950e\n", null],
    ["a braced UUID", "{0f8fad5b-d9cb-469f-a165-70867728950e}", null],
    ["an empty string", "", null],
    ["a number", 42, null],
    ["null", null, null],
  ])("accepts store_account_ref only as a UUID: %s", async (_name, raw, expected) => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ has_active_plan: false, store_account_ref: raw }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8091",
      fetch as unknown as typeof global.fetch,
    );

    const result = await client.getBillingSnapshot("managed-session-1");
    expect(result.ok && result.billing.storeAccountRef).toBe(expected);
  });

  it("hands a Play purchase over in the request body and maps the answering snapshot", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ has_active_plan: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "purchase_bound_to_other_account" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8091",
      fetch as unknown as typeof global.fetch,
    );

    const handed = await client.registerPlayPurchase("managed-session-1", "play-token");
    expect(handed.ok && handed.billing.hasActivePlan).toBe(true);
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:8091/account/billing/play/purchases");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      product_id: "ovumcy_cloud",
      purchase_token: "play-token",
    });
    expect(url).not.toContain("play-token");

    await expect(
      client.registerPlayPurchase("managed-session-1", "play-token"),
    ).resolves.toEqual({ ok: false, errorCode: "purchase_bound_to_other_account" });
  });

  it("refuses a purchase handoff answer that does not state the plan", async () => {
    const fetch = jest.fn().mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8091",
      fetch as unknown as typeof global.fetch,
    );

    const handed = await client.registerPlayPurchase("managed-session-1", "play-token");
    expect(handed.ok).toBe(false);
  });

  it("ignores a billing_management block an older server still sends", async () => {
    // Transition tolerance: the field was dropped from the managed snapshot
    // together with the web-checkout surface, but a server that predates that
    // removal keeps sending it. Parsing must neither fail nor surface it —
    // cancel_at_period_end on the subscription itself is a separate field and
    // still maps, since it feeds the countdown copy.
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          has_active_plan: true,
          active_subscription: {
            status: "active",
            current_period_ends_at: "2026-08-01T00:00:00.000Z",
            cancel_at_period_end: true,
          },
          billing_management: {
            can_manage_renewal: true,
            can_cancel_at_period_end: false,
            can_resume_renewal: true,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8091",
      fetch as unknown as typeof global.fetch,
    );

    const result = await client.getBillingSnapshot("managed-session-1");

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("expected ok billing snapshot");
    }
    expect(result.billing.activeSubscription?.cancelAtPeriodEnd).toBe(true);
    expect(result.billing).not.toHaveProperty("billingManagement");
  });

  it("treats null partner overview lists as empty arrays", async () => {
    // The managed server serializes empty list fields as JSON `null` (a Go nil
    // slice). The overview must still parse, mapping each null list to [].
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          owned: { invites: null, grants: null },
          shared_with_me: null,
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(client.getPartnerAccess("managed-session-1")).resolves.toEqual({
      ok: true,
      overview: {
        owned: { invites: [], grants: [] },
        sharedWithMe: [],
      },
    });
  });

  it("maps partner access lifecycle responses", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            owned: {
              invites: [
                {
                  id: "invite-1",
                  owner_account_id: "owner-1",
                  access_level: "summary",
                  status: "pending",
                  expires_at: "2026-04-10T00:00:00.000Z",
                  created_by: "owner-1",
                  created_at: "2026-04-03T00:00:00.000Z",
                  updated_at: "2026-04-03T00:00:00.000Z",
                },
              ],
              grants: [],
            },
            shared_with_me: [],
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            invite: {
              id: "invite-2",
              owner_account_id: "owner-1",
              access_level: "full",
              status: "pending",
              expires_at: "2026-04-11T00:00:00.000Z",
              created_by: "owner-1",
              created_at: "2026-04-04T00:00:00.000Z",
              updated_at: "2026-04-04T00:00:00.000Z",
            },
            invite_url: "ovumcy://backup-sync?invite_token=invite-token-2-fixture-padding",
          }),
          {
            status: 201,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            invite: {
              id: "invite-2",
              owner_account_id: "owner-1",
              access_level: "full",
              status: "accepted",
              expires_at: "2026-04-11T00:00:00.000Z",
              accepted_at: "2026-04-04T10:00:00.000Z",
              accepted_account_id: "partner-1",
              created_by: "owner-1",
              created_at: "2026-04-04T00:00:00.000Z",
              updated_at: "2026-04-04T10:00:00.000Z",
            },
            grant: {
              id: "grant-1",
              owner_account_id: "owner-1",
              partner_account_id: "partner-1",
              access_level: "full",
              source_invite_id: "invite-2",
              accepted_at: "2026-04-04T10:00:00.000Z",
              last_seen_at: "2026-04-04T10:00:00.000Z",
              created_at: "2026-04-04T10:00:00.000Z",
              updated_at: "2026-04-04T10:00:00.000Z",
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "invite-1",
            owner_account_id: "owner-1",
            access_level: "summary",
            status: "revoked",
            expires_at: "2026-04-10T00:00:00.000Z",
            revoked_at: "2026-04-05T00:00:00.000Z",
            revoked_reason: "Owner revoked partner invite.",
            created_by: "owner-1",
            created_at: "2026-04-03T00:00:00.000Z",
            updated_at: "2026-04-05T00:00:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "grant-1",
            owner_account_id: "owner-1",
            partner_account_id: "partner-1",
            access_level: "full",
            source_invite_id: "invite-2",
            accepted_at: "2026-04-04T10:00:00.000Z",
            last_seen_at: "2026-04-04T10:00:00.000Z",
            revoked_at: "2026-04-05T00:00:00.000Z",
            revoked_reason: "Owner revoked partner access.",
            created_at: "2026-04-04T10:00:00.000Z",
            updated_at: "2026-04-05T00:00:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(client.getPartnerAccess("managed-session-1")).resolves.toEqual({
      ok: true,
      overview: expect.objectContaining({
        owned: expect.objectContaining({
          invites: [
            expect.objectContaining({
              id: "invite-1",
            }),
          ],
        }),
      }),
    });

    await expect(
      client.issuePartnerInvite("managed-session-1", {
        accessLevel: "full",
      }),
    ).resolves.toEqual({
      ok: true,
      result: expect.objectContaining({
        inviteURL: "ovumcy://backup-sync?invite_token=invite-token-2-fixture-padding",
        invite: expect.objectContaining({
          id: "invite-2",
          accessLevel: "full",
        }),
      }),
    });

    await expect(
      client.acceptPartnerInvite("managed-session-1", "invite-token-2-fixture-padding"),
    ).resolves.toEqual({
      ok: true,
      invite: expect.objectContaining({
        status: "accepted",
      }),
      grant: expect.objectContaining({
        id: "grant-1",
      }),
    });

    await expect(
      client.revokePartnerInvite("managed-session-1", "invite-1"),
    ).resolves.toEqual({
      ok: true,
      invite: expect.objectContaining({
        status: "revoked",
      }),
    });

    await expect(
      client.revokePartnerGrant("managed-session-1", "grant-1"),
    ).resolves.toEqual({
      ok: true,
      grant: expect.objectContaining({
        id: "grant-1",
        revokedAt: "2026-04-05T00:00:00.000Z",
      }),
    });
  });

  it("maps partner projection upload and read responses", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            grant_id: "grant-1",
            access_level: "full",
            schema_version: 1,
            checksum_sha256: "deadbeef",
            ciphertext_base64: "c29tZS1jaXBoZXJ0ZXh0",
            ciphertext_size: 15,
            created_at: "2026-04-05T08:00:00.000Z",
            updated_at: "2026-04-05T08:00:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            grant_id: "grant-1",
            access_level: "full",
            schema_version: 1,
            checksum_sha256: "deadbeef",
            ciphertext_base64: "c29tZS1jaXBoZXJ0ZXh0",
            ciphertext_size: 15,
            created_at: "2026-04-05T08:00:00.000Z",
            updated_at: "2026-04-05T08:10:00.000Z",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.upsertPartnerProjection("managed-session-1", "grant-1", {
        schemaVersion: 1,
        checksumSHA256: "deadbeef",
        ciphertextBase64: "c29tZS1jaXBoZXJ0ZXh0",
        ciphertextSize: 15,
        sourceInviteID: "invite-1",
      }),
    ).resolves.toEqual({
      ok: true,
      projection: expect.objectContaining({
        grantID: "grant-1",
        checksumSHA256: "deadbeef",
      }),
    });

    await expect(
      client.getPartnerProjection("managed-session-1", "grant-1"),
    ).resolves.toEqual({
      ok: true,
      projection: expect.objectContaining({
        grantID: "grant-1",
        updatedAt: "2026-04-05T08:10:00.000Z",
      }),
    });
  });

  it("maps the per-owner partner caps on issue, accept and guest accept", async () => {
    const conflict = (error: string) =>
      new Response(JSON.stringify({ error }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      });
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(conflict("partner_invite_limit_reached"))
      .mockResolvedValueOnce(conflict("partner_grant_limit_reached"))
      .mockResolvedValueOnce(conflict("partner_grant_limit_reached"));
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.issuePartnerInvite("managed-session-1", { accessLevel: "summary" }),
    ).resolves.toEqual({ ok: false, errorCode: "partner_invite_limit_reached" });
    await expect(
      client.acceptPartnerInvite("managed-session-1", "invite-token-1"),
    ).resolves.toEqual({ ok: false, errorCode: "partner_grant_limit_reached" });
    await expect(
      client.acceptPartnerInviteAsGuest("invite-token-1"),
    ).resolves.toEqual({ ok: false, errorCode: "partner_grant_limit_reached" });
  });

  it.each([
    ["42", { retryAfterSeconds: 42 }],
    [" 7 ", { retryAfterSeconds: 7 }],
    ["Wed, 21 Oct 2026 07:28:00 GMT", {}],
    ["-5", {}],
    [null, {}],
  ])(
    "surfaces Retry-After %p on a rate-limited projection upload",
    async (retryAfter, expectedExtra) => {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (retryAfter !== null) {
        headers["Retry-After"] = retryAfter;
      }
      const fetch = jest.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "rate_limited" }), {
          status: 429,
          headers,
        }),
      );
      const client = createManagedCloudAPIClient(
        "http://127.0.0.1:8090",
        fetch as unknown as typeof global.fetch,
      );

      await expect(
        client.upsertPartnerProjection("managed-session-1", "grant-1", {
          schemaVersion: 1,
          checksumSHA256: "deadbeef",
          ciphertextBase64: "c29tZS1jaXBoZXJ0ZXh0",
          ciphertextSize: 15,
          sourceInviteID: "invite-1",
        }),
      ).resolves.toEqual({ ok: false, errorCode: "rate_limited", ...expectedExtra });
    },
  );

  function rateLimitedFetch(retryAfter: string) {
    return jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "rate_limited" }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": retryAfter },
      }),
    );
  }

  it("surfaces Retry-After on a rate-limited managed login", async () => {
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      rateLimitedFetch("90") as unknown as typeof global.fetch,
    );

    await expect(
      client.login({ login: "a3f9-0c12-77be-4d01", password: PASSWORD }),
    ).resolves.toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 90 });
  });

  it("surfaces Retry-After on a rate-limited recovery-key replace", async () => {
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      rateLimitedFetch("45") as unknown as typeof global.fetch,
    );

    await expect(
      client.replaceRecoveryKey("managed-session-1", {
        currentPassword: PASSWORD,
        recoveryKeyPackage: createSyncSecretsRecord(
          "Pixel 7",
          new Date("2026-03-20T08:00:00.000Z"),
        ).record.wrappedKey,
      }),
    ).resolves.toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 45 });
  });

  it("surfaces Retry-After on a rate-limited sync-session mint and account delete", async () => {
    const mint = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      rateLimitedFetch("30") as unknown as typeof global.fetch,
    );
    const remove = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      rateLimitedFetch("60") as unknown as typeof global.fetch,
    );

    await expect(mint.createSyncSession("managed-session-1")).resolves.toEqual({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 30,
    });
    await expect(remove.deleteAccount("managed-session-1")).resolves.toEqual({
      ok: false,
      errorCode: "rate_limited",
      retryAfterSeconds: 60,
    });
  });

  it.each([
    ["0", {}],
    ["999999999", { retryAfterSeconds: 3600 }],
  ])("bounds a Retry-After of %p on a write", async (retryAfter, expectedExtra) => {
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      rateLimitedFetch(retryAfter) as unknown as typeof global.fetch,
    );

    await expect(client.createSyncSession("managed-session-1")).resolves.toEqual({
      ok: false,
      errorCode: "rate_limited",
      ...expectedExtra,
    });
  });

  it("keeps no wait from an unparseable Retry-After on a write", async () => {
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      rateLimitedFetch("soon") as unknown as typeof global.fetch,
    );

    await expect(client.createSyncSession("managed-session-1")).resolves.toEqual({
      ok: false,
      errorCode: "rate_limited",
    });
  });

  it("surfaces Retry-After on a rate-limited managed register", async () => {
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      rateLimitedFetch("15") as unknown as typeof global.fetch,
    );

    await expect(
      client.register({ password: NEW_PASSWORD }),
    ).resolves.toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 15 });
  });

  it.each([
    [400, "invalid_request"],
    [404, "account_not_found"],
  ])("maps a %i %s body from the entitlement route to its own code", async (status, error) => {
    const fetch = jest.fn().mockResolvedValueOnce(jsonResponse(status, { error }));
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(client.getEntitlementToken("managed-session-1")).resolves.toEqual({
      ok: false,
      errorCode: error,
    });
  });

  it("maps a 503 sync_not_configured body to its own code, not to network_failed", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(503, { error: "sync_not_configured" }));
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.replaceRecoveryKey("managed-session-1", {
        currentPassword: PASSWORD,
        recoveryKeyPackage: createSyncSecretsRecord(
          "Pixel 7",
          new Date("2026-03-20T08:00:00.000Z"),
        ).record.wrappedKey,
      }),
    ).resolves.toEqual({ ok: false, errorCode: "sync_not_configured" });
  });

  it.each([[404, "entitlement_not_found"]] as const)("keeps a %i %s body generic", async (status, error) => {
    const fetch = jest.fn().mockResolvedValueOnce(jsonResponse(status, { error }));
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.register({ password: NEW_PASSWORD }),
    ).resolves.toEqual({ ok: false, errorCode: "generic" });
  });

  it("sends the encryption-time source_invite_id and maps 409 partner_grant_rekeyed", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "partner_grant_rekeyed" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.upsertPartnerProjection("managed-session-1", "grant-1", {
        schemaVersion: 1,
        checksumSHA256: "deadbeef",
        ciphertextBase64: "c29tZS1jaXBoZXJ0ZXh0",
        ciphertextSize: 15,
        sourceInviteID: "invite-7",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "partner_grant_rekeyed" });

    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:8090/account/partner/grants/grant-1/projection");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({
      schema_version: 1,
      checksum_sha256: "deadbeef",
      ciphertext_base64: "c29tZS1jaXBoZXJ0ZXh0",
      ciphertext_size: 15,
      source_invite_id: "invite-7",
    });
  });

  it("ignores Retry-After on a non-429 failure", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "partner_access_not_found" }), {
        status: 404,
        headers: { "Content-Type": "application/json", "Retry-After": "30" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.upsertPartnerProjection("managed-session-1", "grant-1", {
        schemaVersion: 1,
        checksumSHA256: "deadbeef",
        ciphertextBase64: "c29tZS1jaXBoZXJ0ZXh0",
        ciphertextSize: 15,
        sourceInviteID: "invite-1",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "partner_access_not_found" });
  });

  it("accepts a partner invite as a guest with no Authorization header and maps the session + grant + invite", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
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
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.acceptPartnerInviteAsGuest("invite-token-9-fixture-padding"),
    ).resolves.toEqual({
      ok: true,
      result: {
        accountID: "guest-account-1",
        sessionToken: "guest-session-1",
        sessionExpiresAt: "2026-04-12T00:00:00.000Z",
        grant: expect.objectContaining({
          id: "grant-9",
          partnerAccountID: "guest-account-1",
          accessLevel: "full",
        }),
        invite: expect.objectContaining({
          id: "invite-9",
          status: "accepted",
        }),
      },
    });

    const call = fetch.mock.calls[0];
    expect(call?.[0]).toBe("https://managed.example/auth/partner/invites/accept");
    expect(call?.[1]?.method).toBe("POST");
    // The whole point of the guest endpoint is that it is unauthenticated:
    // no Authorization header is ever sent, unlike every other partner call.
    expect((call?.[1]?.headers as Headers).has("Authorization")).toBe(false);
    // refresh_supported travels on this endpoint too: a guest account has no
    // password, so without it the device would hold a link-minted bearer for
    // the full SESSION_TTL.
    expect(call?.[1]?.body).toBe(
      JSON.stringify({
        invite_token: "invite-token-9-fixture-padding",
        refresh_supported: true,
      }),
    );
  });

  const guestRefreshCases: [
    string,
    Record<string, string>,
    { refreshToken?: string; refreshTokenExpiresAt?: string },
  ][] = [
    [
      "carries both refresh fields through when the server issued a token",
      {
        refresh_token: "guest-refresh-1",
        refresh_token_expires_at: "2026-07-04T00:00:00.000Z",
      },
      {
        refreshToken: "guest-refresh-1",
        refreshTokenExpiresAt: "2026-07-04T00:00:00.000Z",
      },
    ],
    [
      "drops a refresh token that arrived without its expiry",
      { refresh_token: "guest-refresh-1" },
      {},
    ],
    [
      "drops a refresh expiry that arrived without its token",
      { refresh_token_expires_at: "2026-07-04T00:00:00.000Z" },
      {},
    ],
  ];

  it.each(guestRefreshCases)("guest accept %s", async (_label, extraFields, expectedFields) => {
    // Half a credential is worse than none: a token with no expiry would be
    // stored and then used past a deadline the client cannot see, and an
    // expiry with no token marks the session renewable when nothing can
    // renew it.
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "guest-account-1",
          session_token: "guest-session-1",
          session_expires_at: "2026-04-06T00:00:00.000Z",
          ...extraFields,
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
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example",
      fetch as unknown as typeof global.fetch,
    );

    const result = await client.acceptPartnerInviteAsGuest(
      "invite-token-9-fixture-padding",
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.result.refreshToken).toBe(expectedFields.refreshToken);
    expect(result.result.refreshTokenExpiresAt).toBe(
      expectedFields.refreshTokenExpiresAt,
    );
  });

  it("maps guest-accept error keys identically to the logged-in accept path", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "partner_invite_not_found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "partner_invite_expired" }), {
          status: 410,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_partner_invite" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "partner_access_unavailable" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "rate_limited" }), {
          status: 429,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const client = createManagedCloudAPIClient(
      "https://managed.example",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.acceptPartnerInviteAsGuest("unknown-token"),
    ).resolves.toEqual({ ok: false, errorCode: "partner_invite_not_found" });
    await expect(
      client.acceptPartnerInviteAsGuest("expired-token"),
    ).resolves.toEqual({ ok: false, errorCode: "partner_invite_expired" });
    await expect(
      client.acceptPartnerInviteAsGuest("already-used-token"),
    ).resolves.toEqual({ ok: false, errorCode: "invalid_partner_invite" });
    await expect(
      client.acceptPartnerInviteAsGuest("unentitled-owner-token"),
    ).resolves.toEqual({ ok: false, errorCode: "partner_access_unavailable" });
    await expect(
      client.acceptPartnerInviteAsGuest("rate-limited-token"),
    ).resolves.toEqual({ ok: false, errorCode: "rate_limited" });
  });

  it("upgrades a guest account with the caller's existing bearer session and maps the response", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "guest-account-1",
          login: "a3f9-0c12-77be-4d01",
          recovery_code: "fresh1234fresh1234fresh1234fresh",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.upgradeGuestAccount("guest-session-1", {
        password: NEW_PASSWORD,
      }),
    ).resolves.toEqual({
      ok: true,
      result: {
        accountID: "guest-account-1",
        login: "a3f9-0c12-77be-4d01",
        recoveryCode: "fresh1234fresh1234fresh1234fresh",
      },
    });

    const call = fetch.mock.calls[0];
    expect(call?.[0]).toBe("https://managed.example/account/upgrade");
    expect(call?.[1]?.method).toBe("POST");
    // Unlike the guest-accept endpoint, upgrade authenticates with the
    // guest's EXISTING session — the bearer header must be present.
    expect((call?.[1]?.headers as Headers).get("Authorization")).toBe(
      "Bearer guest-session-1",
    );
    expect(JSON.parse(String(call?.[1]?.body))).toStrictEqual({
      login: DRAWN_ACCOUNT_ID,
      ticket: TICKET,
      registration_record: RECORD,
    });
    expect(String(call?.[1]?.body)).not.toContain(NEW_PASSWORD);
  });

  it("maps account-upgrade error keys, including an unrecognized code falling back to generic", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "account_not_guest" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_registration_input" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "registration_failed" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      )
      // The client starts once more after `registration_failed`.
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "registration_failed" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "rate_limited" }), {
          status: 429,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        // A code this app version does not recognize (e.g. from a newer
        // server) must collapse to "generic" rather than leaking an
        // arbitrary string into ManagedCloudAPIErrorCode.
        new Response(JSON.stringify({ error: "some_future_unmapped_code" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const client = createManagedCloudAPIClient(
      "https://managed.example",
      fetch as unknown as typeof global.fetch,
    );
    const input = { password: NEW_PASSWORD };

    // The upgrade went out, so this refusal does not prove that nothing was done.
    await expect(client.upgradeGuestAccount("session-1", input)).resolves.toEqual({
      ok: false,
      errorCode: "proof_used",
    });
    await expect(client.upgradeGuestAccount("session-1", input)).resolves.toEqual({
      ok: false,
      errorCode: "account_not_guest",
    });
    await expect(client.upgradeGuestAccount("session-1", input)).resolves.toEqual({
      ok: false,
      errorCode: "invalid_registration_input",
    });
    await expect(client.upgradeGuestAccount("session-1", input)).resolves.toEqual({
      ok: false,
      errorCode: "registration_failed",
    });
    await expect(client.upgradeGuestAccount("session-1", input)).resolves.toEqual({
      ok: false,
      errorCode: "rate_limited",
    });
    await expect(client.upgradeGuestAccount("session-1", input)).resolves.toEqual({
      ok: false,
      errorCode: "generic",
    });
    expect(fetch).toHaveBeenCalledTimes(7);
  });

  // Transition tolerance: the managed cloud no longer serves reminder-email
  // routes, and `reminder_schedule_unavailable` / `invalid_reminder_schedule`
  // left the client's error-code union with them. A server that predates the
  // removal can still answer any endpoint with one of those bodies, so the
  // reader must degrade it to the generic code instead of throwing or leaking
  // a raw server string.
  it("degrades reminder-schedule error codes an older server still sends", async () => {
    for (const legacyError of [
      "reminder_schedule_unavailable",
      "invalid_reminder_schedule",
    ]) {
      const fetch = jest.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: legacyError }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }),
      );

      const client = createManagedCloudAPIClient(
        "http://127.0.0.1:8090",
        fetch as unknown as typeof global.fetch,
      );

      await expect(
        client.getBillingSnapshot("managed-session-1"),
      ).resolves.toEqual({ ok: false, errorCode: "generic" });
    }
  });

  it("surfaces the recovery code that comes back on register", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "managed-session-1",
          session_expires_at: "2026-03-24T00:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "default_register",
            updated_at: "2026-03-23T00:00:00.000Z",
            effective_at: "2026-03-23T00:00:00.000Z",
            explanation: "Trial active.",
          },
          recovery_code: "abcd1234abcd1234abcd1234abcd1234",
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.register({
      password: NEW_PASSWORD,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.auth.recoveryCode).toBe(
        "abcd1234abcd1234abcd1234abcd1234",
      );
    }
  });

  it("register sends a record, no password, and the name the server drew", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          email: "",
          session_token: "managed-session-1",
          session_expires_at: "2026-03-24T00:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "default_register",
            updated_at: "2026-03-23T00:00:00.000Z",
            effective_at: "2026-03-23T00:00:00.000Z",
            explanation: "Trial active.",
          },
          recovery_code: "abcd1234abcd1234abcd1234abcd1234",
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.register({ password: NEW_PASSWORD });

    expect(fetch.mock.calls[0]?.[0]).toBe("https://managed.example/auth/register");
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toStrictEqual({
      login: DRAWN_ACCOUNT_ID,
      ticket: TICKET,
      registration_record: RECORD,
      refresh_supported: true,
    });
    expect(String(fetch.mock.calls[0]?.[1]?.body)).not.toContain(NEW_PASSWORD);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.auth.login).toBe("a3f9-0c12-77be-4d01");
      expect(result.auth).not.toHaveProperty("email");
    }
  });

  it("login sends the Account ID as login and maps a guest's empty login to an empty string", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "guest-1",
          login: "",
          email: "",
          session_token: "managed-session-1",
          session_expires_at: "2026-03-24T00:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "default_register",
            updated_at: "2026-03-23T00:00:00.000Z",
            effective_at: "2026-03-23T00:00:00.000Z",
            explanation: "Trial active.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.login({ login: "a3f90c1277be4d01", password: PASSWORD });

    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({
      login: "a3f90c1277be4d01",
      refresh_supported: true,
    });
    expect(String(fetch.mock.calls[0]?.[1]?.body)).not.toContain(PASSWORD);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.auth.login).toBe("");
    }
  });

  it("omits recoveryCode on login auth result", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "managed-session-1",
          session_expires_at: "2026-03-24T00:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "default_register",
            updated_at: "2026-03-23T00:00:00.000Z",
            effective_at: "2026-03-23T00:00:00.000Z",
            explanation: "Trial active.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.login({
      login: "a3f9-0c12-77be-4d01",
      password: PASSWORD,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.auth).not.toHaveProperty("recoveryCode");
    }
  });

  it("changes password and forwards bearer token", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "password_changed" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const server = createCloudOpaqueServer();
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
      server,
    );

    const result = await client.changePassword("session-1", {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(result).toEqual({ ok: true });
    expect(server.accepted).toEqual([true]);
    const call = fetch.mock.calls[0];
    expect(call?.[0]).toBe("https://managed.example/auth/change-password");
    expect((call?.[1]?.headers as Headers).get("Authorization")).toBe(
      "Bearer session-1",
    );
    expect(JSON.parse(String(call?.[1]?.body))).toStrictEqual({
      registration_record: RECORD,
    });
    expect(String(call?.[1]?.body)).not.toContain(PASSWORD);
    expect(String(call?.[1]?.body)).not.toContain(NEW_PASSWORD);
  });

  it("maps change-password error keys", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_current_password" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "weak_new_password" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "new_password_must_differ" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    // Found on the phone: nothing is sent, and no answer of the server is used up.
    expect(
      await client.changePassword("session-1", {
        currentPassword: "wrong",
        newPassword: NEW_PASSWORD,
      }),
    ).toEqual({ ok: false, errorCode: "invalid_current_password", notSent: true });
    expect(fetch).not.toHaveBeenCalled();

    const input = { currentPassword: PASSWORD, newPassword: NEW_PASSWORD };
    expect(await client.changePassword("session-1", input)).toEqual({
      ok: false,
      errorCode: "proof_refused",
    });
    expect(await client.changePassword("session-1", input)).toEqual({
      ok: false,
      errorCode: "weak_new_password",
    });
    expect(await client.changePassword("session-1", input)).toEqual({
      ok: false,
      errorCode: "new_password_must_differ",
    });
  });

  it("forgot-password returns reset token; maps generic recovery credential error", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            reset_token: "reset-token-1",
            reset_token_expires_at: "2026-03-23T01:00:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: "invalid_recovery_credentials" }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    expect(
      await client.forgotPassword({
        login: "a3f9-0c12-77be-4d01",
        recoveryCode: "abcd1234abcd1234abcd1234abcd1234",
      }),
    ).toEqual({
      ok: true,
      result: {
        resetToken: "reset-token-1",
        resetTokenExpiresAt: "2026-03-23T01:00:00.000Z",
      },
    });
    expect(fetch.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        login: "a3f9-0c12-77be-4d01",
        recovery_code: "abcd1234abcd1234abcd1234abcd1234",
      }),
    );

    expect(
      await client.forgotPassword({
        login: "a3f9-0c12-77be-4d01",
        recoveryCode: "00000000000000000000000000000000",
      }),
    ).toEqual({
      ok: false,
      errorCode: "invalid_recovery_credentials",
    });
  });

  it("reset-password returns the rotated recovery code; maps invalid_reset_token and weak_new_password", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ recovery_code: "rotated1234rotated1234rotated123" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_reset_token" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "weak_new_password" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    expect(
      await client.resetPassword({
        resetToken: "reset-token-1",
        newPassword: NEW_PASSWORD,
      }),
    ).toEqual({
      ok: true,
      result: { recoveryCode: "rotated1234rotated1234rotated123" },
    });
    expect(String(fetch.mock.calls[0]?.[1]?.body)).not.toContain(NEW_PASSWORD);
    expect(
      await client.resetPassword({
        resetToken: "bad-token",
        newPassword: NEW_PASSWORD,
      }),
    ).toEqual({ ok: false, errorCode: "invalid_reset_token" });
    expect(
      await client.resetPassword({
        resetToken: "reset-token-1",
        newPassword: NEW_PASSWORD,
      }),
    ).toEqual({ ok: false, errorCode: "weak_new_password" });
  });

  it("regenerate-recovery-code rotates code; maps invalid_current_password", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ recovery_code: "fresh1234fresh1234fresh1234fresh" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_current_password" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const ok = await client.regenerateRecoveryCode("session-1", {
      currentPassword: PASSWORD,
    });
    expect(ok).toEqual({
      ok: true,
      result: { recoveryCode: "fresh1234fresh1234fresh1234fresh" },
    });
    const call = fetch.mock.calls[0];
    expect(call?.[0]).toBe(
      "https://managed.example/auth/recovery-code/regenerate",
    );
    expect((call?.[1]?.headers as Headers).get("Authorization")).toBe(
      "Bearer session-1",
    );
    expect(JSON.parse(String(call?.[1]?.body))).toStrictEqual({});

    expect(
      await client.regenerateRecoveryCode("session-1", {
        currentPassword: "wrong",
      }),
    ).toEqual({ ok: false, errorCode: "invalid_current_password", notSent: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(
      await client.regenerateRecoveryCode("session-1", { currentPassword: PASSWORD }),
    ).toEqual({ ok: false, errorCode: "proof_refused" });
  });

  it("regenerate-recovery-code sends the TOTP code in the body and maps totp_replayed", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ recovery_code: "fresh1234fresh1234fresh1234fresh" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "totp_replayed" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await client.regenerateRecoveryCode("session-1", {
      currentPassword: PASSWORD,
      code: "123456",
    });
    const call = fetch.mock.calls[0];
    expect(call?.[0]).toBe(
      "https://managed.example/auth/recovery-code/regenerate",
    );
    expect(JSON.parse(String(call?.[1]?.body))).toStrictEqual({
      code: "123456",
    });

    expect(
      await client.regenerateRecoveryCode("session-1", {
        currentPassword: PASSWORD,
        code: "123456",
      }),
    ).toEqual({ ok: false, errorCode: "totp_replayed" });
  });

  it.each([
    ["without an entitlement, as the service answers now", {}],
    [
      "with an empty entitlement, as it answered before",
      {
        sync_entitlement: {
          sync_allowed: false,
          source: "",
          updated_at: "0001-01-01T00:00:00Z",
          effective_at: "0001-01-01T00:00:00Z",
          explanation: "",
        },
      },
    ],
  ])("maps a managed login response that defers to the TOTP challenge, %s", async (_, entitlement) => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "",
          session_expires_at: "0001-01-01T00:00:00Z",
          ...entitlement,
          totp_challenge: {
            challenge_id: "challenge-1",
            challenge_expires_at: "2026-05-17T10:05:00.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.login({
      login: "a3f9-0c12-77be-4d01",
      password: PASSWORD,
    });

    // Nobody is signed in yet, so the answer says nothing about what the plan allows.
    expect(result).toEqual({
      ok: true,
      auth: {
        accountID: "account-1",
        login: "a3f9-0c12-77be-4d01",
        sessionToken: "",
        sessionExpiresAt: "0001-01-01T00:00:00Z",
        totpChallenge: {
          challengeID: "challenge-1",
          challengeExpiresAt: "2026-05-17T10:05:00.000Z",
        },
      },
    });
  });

  it.each([
    ["a session", {}],
    ["a broken entitlement beside a challenge", { sync_entitlement: {} }],
  ])("refuses a login response without an entitlement for %s", async (_, extra) => {
    const challenge = { challenge_id: "c1", challenge_expires_at: "2026-05-17T10:05:00.000Z" };
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "session-1",
          session_expires_at: "2026-07-21T00:00:00.000Z",
          ...("sync_entitlement" in extra ? { ...extra, totp_challenge: challenge } : {}),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );
    expect(await client.login({ login: "a3f9-0c12-77be-4d01", password: PASSWORD })).toEqual({
      ok: false,
      errorCode: "invalid_response",
    });
  });

  it("starts a managed TOTP enrollment and surfaces the secret + provisioning URI", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          secret_base32: "JBSWY3DPEHPK3PXP",
          provisioning_uri:
            "otpauth://totp/ovumcy-managed:owner@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ovumcy-managed",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.startTOTPEnrollment("managed-session-1", {
      currentPassword: PASSWORD,
    });

    expect(result).toEqual({
      ok: true,
      enrollment: {
        secretBase32: "JBSWY3DPEHPK3PXP",
        provisioningURI:
          "otpauth://totp/ovumcy-managed:owner@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ovumcy-managed",
      },
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://managed.example/auth/totp/enroll",
      expect.objectContaining({ method: "POST" }),
    );
  });

  async function verifyManagedTOTPAnswering(body: Record<string, unknown>) {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );
    const result = await client.verifyTOTPEnrollment("managed-session-1", {
      code: "123456",
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://managed.example/auth/totp/verify",
      expect.objectContaining({ method: "POST" }),
    );
    return result;
  }

  it("returns the rotated managed recovery code from totp verify", async () => {
    await expect(
      verifyManagedTOTPAnswering({
        status: "totp_enabled",
        recovery_code: "3f9c2a7e1b6d48c0a5e9f3b27d1c6e84",
      }),
    ).resolves.toEqual({
      ok: true,
      recoveryCode: "3f9c2a7e1b6d48c0a5e9f3b27d1c6e84",
    });
  });

  it("treats a missing managed recovery code from totp verify as none", async () => {
    await expect(
      verifyManagedTOTPAnswering({ status: "totp_enabled" }),
    ).resolves.toEqual({ ok: true, recoveryCode: null });
  });

  it("treats a blank managed recovery code from totp verify as none", async () => {
    await expect(
      verifyManagedTOTPAnswering({ status: "totp_enabled", recovery_code: "   " }),
    ).resolves.toEqual({ ok: true, recoveryCode: null });
  });

  it("rejects a non-string managed recovery code from totp verify as invalid_response", async () => {
    await expect(
      verifyManagedTOTPAnswering({ status: "totp_enabled", recovery_code: 42 }),
    ).resolves.toEqual({ ok: false, errorCode: "invalid_response" });
  });

  it.each([
    ["verifyTOTPEnrollment", "totp_enrollment_not_started"],
    ["verifyTOTPEnrollment", "totp_enrollment_discarded"],
    ["disableTOTP", "totp_not_enabled"],
  ] as const)(
    "keeps the managed 409 %s state key %s instead of collapsing it to generic",
    async (method, errorKey) => {
      const fetch = jest.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: errorKey }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      );
      const client = createManagedCloudAPIClient(
        "https://managed.example/",
        fetch as unknown as typeof globalThis.fetch,
      );

      const result =
        method === "verifyTOTPEnrollment"
          ? await client.verifyTOTPEnrollment("managed-session-1", {
              code: "123456",
            })
          : await client.disableTOTP("managed-session-1", {
              currentPassword: PASSWORD,
              code: "123456",
            });

      expect(result).toEqual({ ok: false, errorCode: errorKey });
    },
  );

  it("disables managed TOTP", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "totp_disabled" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.disableTOTP("managed-session-1", {
      currentPassword: PASSWORD,
      code: "123456",
    });

    expect(result).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith(
      "https://managed.example/auth/totp/disable",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("propagates totp_challenge_invalid on managed challenge completion failures", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "totp_challenge_invalid" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.completeTOTPChallenge({
      challengeID: "challenge-1",
      code: "123456",
    });

    expect(result).toEqual({ ok: false, errorCode: "totp_challenge_invalid" });
  });

  it("completes a managed TOTP challenge and returns a real session", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "managed-session-after-totp",
          session_expires_at: "2026-05-18T10:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "default_register",
            updated_at: "2026-05-17T10:00:00.000Z",
            effective_at: "2026-05-17T10:00:00.000Z",
            explanation: "Trial active.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.completeTOTPChallenge({
      challengeID: "challenge-1",
      code: "123456",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.auth.sessionToken).toBe("managed-session-after-totp");
      expect(result.auth.login).toBe("a3f9-0c12-77be-4d01");
      expect(result.auth.entitlement.syncAllowed).toBe(true);
    }
  });

  it("takes no second challenge as the answer to a code", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "",
          session_expires_at: "0001-01-01T00:00:00Z",
          totp_challenge: { challenge_id: "c2", challenge_expires_at: "2026-05-17T10:05:00.000Z" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );
    expect(await client.completeTOTPChallenge({ challengeID: "c1", code: "123456" })).toEqual({
      ok: false,
      errorCode: "invalid_response",
    });
  });

  it("maps a signed entitlement-token response and POSTs to /account/entitlements/token", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          token: "header.payload.signature",
          expires_at: "2026-06-14T00:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.getEntitlementToken("managed-session-1");

    expect(result).toEqual({
      ok: true,
      result: {
        token: "header.payload.signature",
        expiresAt: "2026-06-14T00:00:00.000Z",
      },
    });
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe(
      "https://managed.example/account/entitlements/token",
    );
    expect((init as RequestInit).method).toBe("POST");
  });

  it("maps a 503 entitlements_unavailable body to network_failed so the app falls back to the snapshot", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "entitlements_unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(
      client.getEntitlementToken("managed-session-1"),
    ).resolves.toEqual({ ok: false, errorCode: "network_failed" });
  });

  it("refuses an oversize response body as a transport failure and aborts the request", async () => {
    let signal: AbortSignal | undefined;
    const fetch = jest.fn(async (_url: string, init: RequestInit) => {
      signal = init.signal ?? undefined;
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json", "Content-Length": String((64 << 20) + 1) },
      });
    });
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(
      client.getEntitlementToken("managed-session-1"),
    ).resolves.toEqual({ ok: false, errorCode: "network_failed" });
    expect(signal?.aborted).toBe(true);
  });

  it("maps a 403 entitlements_unavailable body to generic, a refusal rather than a transport failure", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "entitlements_unavailable" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(
      client.getEntitlementToken("managed-session-1"),
    ).resolves.toEqual({ ok: false, errorCode: "generic" });
  });

  it.each([
    ["a payload_too_large body", JSON.stringify({ error: "payload_too_large" })],
    ["a bare 413 with no body", ""],
    ["a 413 with a non-JSON body", "<html>Request Entity Too Large</html>"],
  ])("maps a 413 with %s on the projection upload to payload_too_large", async (_label, body) => {
    const fetch = jest.fn().mockResolvedValueOnce(new Response(body, { status: 413 }));
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.upsertPartnerProjection("managed-session-1", "grant-1", {
        schemaVersion: 1,
        checksumSHA256: "deadbeef",
        ciphertextBase64: "c29tZS1jaXBoZXJ0ZXh0",
        ciphertextSize: 15,
        sourceInviteID: "invite-1",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "payload_too_large" });
  });

  it("treats only network_failed as a transport failure", () => {
    expect(isManagedCloudTransportFailure("network_failed")).toBe(true);
    expect(isManagedCloudTransportFailure("generic")).toBe(false);
    expect(isManagedCloudTransportFailure("payload_too_large")).toBe(false);
  });

  it("refuses a projection ciphertext over the 2 MiB cap locally, sending no request", async () => {
    const fetch = jest.fn();
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.upsertPartnerProjection("managed-session-1", "grant-1", {
        schemaVersion: 1,
        checksumSHA256: "deadbeef",
        ciphertextBase64: "c29tZS1jaXBoZXJ0ZXh0",
        ciphertextSize: 2 * 1024 * 1024 + 1,
        sourceInviteID: "invite-1",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "payload_too_large" });
    expect(fetch).not.toHaveBeenCalled();
  });

  // APP-108: the server caps the JSON body at 2 MiB, and base64 inflates the
  // ciphertext by 4/3, so a ciphertext under 2 MiB can still overflow it.
  it("refuses a projection whose JSON body exceeds the 2 MiB server read cap, sending no request", async () => {
    const fetch = jest.fn();
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );
    const ciphertextSize = 1_600_000;

    await expect(
      client.upsertPartnerProjection("managed-session-1", "grant-1", {
        schemaVersion: 1,
        checksumSHA256: "deadbeef",
        ciphertextBase64: "A".repeat(Math.ceil(ciphertextSize / 3) * 4),
        ciphertextSize,
        sourceInviteID: "invite-1",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "payload_too_large" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends a projection whose JSON body is exactly at the 2 MiB read cap", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(new Response("{}", { status: 500 }));
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );
    const input = {
      schemaVersion: 1,
      checksumSHA256: "deadbeef",
      ciphertextBase64: "",
      ciphertextSize: 1_500_000,
      sourceInviteID: "invite-1",
    };
    const envelope = JSON.stringify({
      schema_version: input.schemaVersion,
      checksum_sha256: input.checksumSHA256,
      ciphertext_base64: "",
      ciphertext_size: input.ciphertextSize,
      source_invite_id: input.sourceInviteID,
    }).length;

    await client.upsertPartnerProjection("managed-session-1", "grant-1", {
      ...input,
      ciphertextBase64: "A".repeat(2 * 1024 * 1024 - envelope),
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new TextEncoder().encode(fetch.mock.calls[0][1].body).byteLength).toBe(
      2 * 1024 * 1024,
    );
  });

  it("sends a projection ciphertext of exactly 2 MiB", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(new Response("{}", { status: 500 }));
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await client.upsertPartnerProjection("managed-session-1", "grant-1", {
      schemaVersion: 1,
      checksumSHA256: "deadbeef",
      ciphertextBase64: "c29tZS1jaXBoZXJ0ZXh0",
      ciphertextSize: 2 * 1024 * 1024,
      sourceInviteID: "invite-1",
    });

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("maps an unrecognized 5xx body on the projection upload to network_failed, not payload_too_large", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "something_else" }), { status: 502 }),
    );
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.upsertPartnerProjection("managed-session-1", "grant-1", {
        schemaVersion: 1,
        checksumSHA256: "deadbeef",
        ciphertextBase64: "c29tZS1jaXBoZXJ0ZXh0",
        ciphertextSize: 15,
        sourceInviteID: "invite-1",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "network_failed" });
  });

  it("maps a 503 (signing disabled server-side) to entitlements_not_configured so the app falls back to the snapshot", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "entitlements_not_configured" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(
      client.getEntitlementToken("managed-session-1"),
    ).resolves.toEqual({ ok: false, errorCode: "entitlements_not_configured" });
  });

  it("logs out with the refresh token in the body, and the bearer only when held", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { status: "revoked" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "revoked" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "revoked" }));
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(
      client.logout({ sessionToken: "managed-session-1", refreshToken: "refresh-1" }),
    ).resolves.toEqual({ ok: true });
    await expect(
      client.logout({ sessionToken: null, refreshToken: "refresh-1" }),
    ).resolves.toEqual({ ok: true });
    await expect(
      client.logout({ sessionToken: "managed-session-1", refreshToken: null }),
    ).resolves.toEqual({ ok: true });

    const [both, refreshOnly, bearerOnly] = fetch.mock.calls.map(
      (call) => call[1] as RequestInit & { headers: Headers },
    );
    expect(fetch.mock.calls[0]?.[0]).toBe("https://managed.example/auth/session");
    expect(both?.method).toBe("DELETE");
    expect(both?.redirect).toBe("error");
    expect(both?.headers.get("Authorization")).toBe("Bearer managed-session-1");
    expect(both?.headers.get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(both?.body))).toEqual({ refresh_token: "refresh-1" });
    expect(refreshOnly?.headers.get("Authorization")).toBeNull();
    expect(JSON.parse(String(refreshOnly?.body))).toEqual({
      refresh_token: "refresh-1",
    });
    expect(bearerOnly?.body).toBeUndefined();
    expect(bearerOnly?.headers.get("Content-Type")).toBeNull();
  });

  it.each([
    [401, "unauthorized", "unauthorized"],
    [429, "rate_limited", "rate_limited"],
    [400, "invalid_json", "generic"],
    [500, "internal_error", "network_failed"],
  ])("maps a %i %s logout to %s", async (status, error, expected) => {
    const fetch = jest.fn().mockResolvedValueOnce(jsonResponse(status, { error }));
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(
      client.logout({ sessionToken: null, refreshToken: "refresh-1" }),
    ).resolves.toEqual({ ok: false, errorCode: expected });
  });

  it("never logs the refresh token or puts it in a logout failure", async () => {
    const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map(
      (method) => jest.spyOn(console, method).mockImplementation(() => undefined),
    );
    try {
      const fetch = jest
        .fn()
        .mockRejectedValueOnce(new Error("socket closed refresh-secret-1"))
        .mockResolvedValueOnce(jsonResponse(500, { error: "refresh-secret-1" }))
        .mockResolvedValueOnce(jsonResponse(400, { error: "invalid_json" }));
      const client = createManagedCloudAPIClient(
        "https://managed.example/",
        fetch as unknown as typeof globalThis.fetch,
      );

      const results = [];
      for (let attempt = 0; attempt < 3; attempt += 1) {
        results.push(
          await client.logout({ sessionToken: null, refreshToken: "refresh-secret-1" }),
        );
      }

      expect(results).toEqual([
        { ok: false, errorCode: "network_failed" },
        { ok: false, errorCode: "network_failed" },
        { ok: false, errorCode: "generic" },
      ]);
      for (const spy of consoleSpies) {
        expect(JSON.stringify(spy.mock.calls)).not.toContain("refresh-secret-1");
      }
    } finally {
      consoleSpies.forEach((spy) => spy.mockRestore());
    }
  });

  it("deletes the managed account with a DELETE /account bearer request and accepts the documented answer", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "account_deleted" }), {
          status: 200,
        }),
      );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(client.deleteAccount("managed-session-1")).resolves.toEqual({
      ok: true,
    });
    const call = fetch.mock.calls[0];
    expect(call?.[0]).toBe("https://managed.example/account");
    expect(call?.[1]?.method).toBe("DELETE");
    expect((call?.[1]?.headers as Headers).get("Authorization")).toBe(
      "Bearer managed-session-1",
    );
    expect((call?.[1] as RequestInit).redirect).toBe("error");
    // A guest-partner deletion sends no body at all.
    expect((call?.[1] as RequestInit).body).toBeUndefined();
    expect((call?.[1]?.headers as Headers).get("Content-Type")).toBeNull();
  });

  it("proves the step-up password, and sends the code only when given, in the DELETE /account body", async () => {
    const fetch = jest.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ status: "account_deleted" }), {
          status: 200,
        }),
    );
    const server = createCloudOpaqueServer();
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
      server,
    );

    await expect(
      client.deleteAccount("managed-session-1", {
        currentPassword: PASSWORD,
      }),
    ).resolves.toEqual({ ok: true });
    await expect(
      client.deleteAccount("managed-session-1", {
        currentPassword: PASSWORD,
        code: "123456",
      }),
    ).resolves.toEqual({ ok: true });
    expect(server.accepted).toEqual([true, true]);

    const [passwordOnly, withCode] = fetch.mock.calls;
    expect(passwordOnly?.[0]).toBe("https://managed.example/account");
    expect(passwordOnly?.[1]?.method).toBe("DELETE");
    expect((passwordOnly?.[1]?.headers as Headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(String(passwordOnly?.[1]?.body))).toStrictEqual({});
    expect(JSON.parse(String(withCode?.[1]?.body))).toStrictEqual({
      code: "123456",
    });
  });

  it.each([
    // The password was right for the phone, and the server refused all the same.
    [401, "invalid_current_password", "proof_refused"],
    [401, "totp_invalid_code", "totp_invalid_code"],
    [401, "totp_replayed", "totp_replayed"],
    [429, "rate_limited", "rate_limited"],
    [503, "totp_not_configured", "totp_not_configured"],
    [500, "totp_secret_failed", "totp_secret_failed"],
    [400, "invalid_json", "generic"],
  ])(
    "maps a %i %s on the step-up deleteAccount to %s",
    async (status, error, expected) => {
      const fetch = jest.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error }), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      );
      const client = createManagedCloudAPIClient(
        "https://managed.example/",
        fetch as unknown as typeof globalThis.fetch,
      );

      await expect(
        client.deleteAccount("managed-session-1", {
          currentPassword: PASSWORD,
          code: "123456",
        }),
      ).resolves.toEqual({ ok: false, errorCode: expected });
    },
  );

  it("maps deleteAccount error keys, including unauthorized and network failure", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockRejectedValueOnce(new Error("offline"));
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(client.deleteAccount("managed-session-1")).resolves.toEqual({
      ok: false,
      errorCode: "unauthorized",
    });
    await expect(client.deleteAccount("managed-session-1")).resolves.toEqual({
      ok: false,
      errorCode: "network_failed",
    });
  });

  it("maps a 503 sync_purge_unavailable on deleteAccount to its own code (deletion failed closed, account intact)", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "sync_purge_unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(client.deleteAccount("managed-session-1")).resolves.toEqual({
      ok: false,
      errorCode: "sync_purge_unavailable",
    });
  });
  it("declares refresh support on sign-in and surfaces the issued refresh token", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "managed-session-1",
          session_expires_at: "2026-07-22T00:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "trial",
            updated_at: "2026-07-21T00:00:00.000Z",
            effective_at: "2026-07-21T00:00:00.000Z",
            explanation: "",
          },
          refresh_token: "refresh-1",
          refresh_token_expires_at: "2026-10-19T00:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(
      client.login({ login: "a3f9-0c12-77be-4d01", password: PASSWORD }),
    ).resolves.toEqual({
      ok: true,
      auth: expect.objectContaining({
        sessionToken: "managed-session-1",
        refreshToken: "refresh-1",
        refreshTokenExpiresAt: "2026-10-19T00:00:00.000Z",
      }),
    });

    // The flag is what makes the server issue a short session with a renewable
    // token; without it we would silently keep the long-lived one.
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body));
    expect(body.refresh_supported).toBe(true);
  });

  it("ignores a half-issued refresh pair rather than storing part of a credential", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "managed-session-1",
          session_expires_at: "2026-07-22T00:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "trial",
            updated_at: "2026-07-21T00:00:00.000Z",
            effective_at: "2026-07-21T00:00:00.000Z",
            explanation: "",
          },
          refresh_token: "refresh-1",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    const result = await client.login({
      login: "a3f9-0c12-77be-4d01",
      password: PASSWORD,
    });

    if (!result.ok) {
      throw new Error("expected the login to succeed");
    }
    expect(result.auth.refreshToken).toBeUndefined();
    expect(result.auth.refreshTokenExpiresAt).toBeUndefined();
  });

  it.each([
    ["an empty 204", () => new Response(null, { status: 204 })],
    ["an empty 200", () => new Response(null, { status: 200 })],
    [
      "an HTML 200 from a catch-all proxy",
      () =>
        new Response("<html>ok</html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
    ],
    [
      "a 200 with another status key",
      () => new Response(JSON.stringify({ status: "ok" }), { status: 200 }),
    ],
    ["a 200 with a JSON array", () => new Response("[]", { status: 200 })],
    [
      "a 202 with the documented body",
      () =>
        new Response(JSON.stringify({ status: "account_deleted" }), {
          status: 202,
        }),
    ],
  ])("refuses %s as a successful account deletion", async (_name, make) => {
    const fetch = jest.fn().mockResolvedValueOnce(make());
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(client.deleteAccount("managed-session-1")).resolves.toEqual({
      ok: false,
      errorCode: "invalid_response",
    });
  });

  function authAnswer(overrides: Record<string, unknown>) {
    return new Response(
      JSON.stringify({
        account_id: "account-1",
        login: "a3f9-0c12-77be-4d01",
        session_token: "managed-session-2",
        session_expires_at: "2026-07-23T00:00:00.000Z",
        sync_entitlement: {
          sync_allowed: true,
          source: "trial",
          updated_at: "2026-07-21T00:00:00.000Z",
          effective_at: "2026-07-21T00:00:00.000Z",
          explanation: "",
        },
        ...overrides,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }

  it.each([[""], ["   "]])(
    "refuses an auth answer with the session token %j and no TOTP challenge",
    async (token) => {
      const fetch = jest
        .fn()
        .mockResolvedValueOnce(authAnswer({ session_token: token }));
      const client = createManagedCloudAPIClient(
        "https://managed.example/",
        fetch as unknown as typeof globalThis.fetch,
      );

      await expect(
        client.login({ login: "a3f9-0c12-77be-4d01", password: PASSWORD }),
      ).resolves.toEqual({ ok: false, errorCode: "invalid_response" });
    },
  );

  it("still accepts an empty session token beside a TOTP challenge", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      authAnswer({
        session_token: "",
        totp_challenge: {
          challenge_id: "c1",
          challenge_expires_at: "2026-07-21T00:05:00.000Z",
        },
      }),
    );
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    const result = await client.login({
      login: "a3f9-0c12-77be-4d01",
      password: PASSWORD,
    });
    expect(result.ok).toBe(true);
  });

  it.each([
    ["no refresh token", {}],
    [
      "a TOTP challenge",
      {
        refresh_token: "refresh-2",
        refresh_token_expires_at: "2026-10-19T00:00:00.000Z",
        totp_challenge: {
          challenge_id: "c1",
          challenge_expires_at: "2026-07-21T00:05:00.000Z",
        },
      },
    ],
  ])("refuses a refresh answer with %s", async (_name, extra) => {
    const fetch = jest.fn().mockResolvedValueOnce(authAnswer(extra));
    const client = createManagedCloudAPIClient(
      "https://managed.example/",
      fetch as unknown as typeof globalThis.fetch,
    );

    await expect(client.refreshSession("refresh-1")).resolves.toEqual({
      ok: false,
      errorCode: "invalid_response",
    });
  });

  it("exchanges a refresh token for a rotated session without a bearer header", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          account_id: "account-1",
          login: "a3f9-0c12-77be-4d01",
          session_token: "managed-session-2",
          session_expires_at: "2026-07-23T00:00:00.000Z",
          sync_entitlement: {
            sync_allowed: true,
            source: "trial",
            updated_at: "2026-07-21T00:00:00.000Z",
            effective_at: "2026-07-21T00:00:00.000Z",
            explanation: "",
          },
          refresh_token: "refresh-2",
          refresh_token_expires_at: "2026-10-19T00:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(client.refreshSession("refresh-1")).resolves.toEqual({
      ok: true,
      auth: expect.objectContaining({
        sessionToken: "managed-session-2",
        refreshToken: "refresh-2",
      }),
    });

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(String(url)).toContain("/auth/refresh");
    expect(JSON.parse(String(init?.body))).toEqual({ refresh_token: "refresh-1" });
    // The access session it replaces has usually expired already, so the
    // refresh token in the body is the sole credential.
    expect((init?.headers as Record<string, string>)?.Authorization).toBeUndefined();
  });

  it("sends the retry key beside the refresh token when one is given", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(401, { error: "unauthorized" }));
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await client.refreshSession("refresh-1", "key_AbC-123");

    const [, init] = fetch.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      refresh_token: "refresh-1",
      retry_key: "key_AbC-123",
    });
  });

  it("sends the retry key beside the guest invite token only when one is given", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValue(jsonResponse(400, { error: "invalid_partner_invite" }));
    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await client.acceptPartnerInviteAsGuest("invite-1", "key_AbC-123");
    await client.acceptPartnerInviteAsGuest("invite-1");

    const bodies = fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies).toEqual([
      { invite_token: "invite-1", refresh_supported: true, retry_key: "key_AbC-123" },
      { invite_token: "invite-1", refresh_supported: true },
    ]);
  });

  it("reports a dead refresh chain as unauthorized", async () => {
    const fetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const client = createManagedCloudAPIClient(
      "http://127.0.0.1:8090",
      fetch as unknown as typeof global.fetch,
    );

    await expect(client.refreshSession("refresh-1")).resolves.toEqual({
      ok: false,
      errorCode: "unauthorized",
    });
  });
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
