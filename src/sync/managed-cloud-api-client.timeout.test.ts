import { answerFirstSteps, createCloudOpaqueServer, PASSWORD } from "../test/opaque-server";
import {
  createManagedCloudAPIClient,
  isManagedCloudTransportFailure,
  MANAGED_CLOUD_REQUEST_TIMEOUT_MS,
} from "./managed-cloud-api-client";
import { MANAGED_CLOUD_ENDPOINTS } from "../test/managed-cloud-endpoint-sweep";

jest.mock("expo/fetch", () => ({ fetch: jest.fn() }));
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

const BASE_URL = "https://cloud.example.test/api";
/** Without a path: the server's half knows its routes from the root. */
const ORIGIN = "https://cloud.example.test";

function never(): Promise<never> {
  return new Promise<never>(() => undefined);
}

/** The work on the phone yields to timers, so the deadline starts only once a request is out. */
async function untilSent(fetch: jest.Mock): Promise<void> {
  for (let step = 0; step < 100 && fetch.mock.calls.length === 0; step += 1) {
    await jest.advanceTimersByTimeAsync(1);
  }
  expect(fetch).toHaveBeenCalledTimes(1);
}

/** The endpoints whose action comes after a first step. */
const TWO_STEP_ENDPOINTS = [
  "register",
  "login",
  "deleteAccount",
  "changePassword",
  "resetPassword",
  "cancelPendingPasswordReset",
  "regenerateRecoveryCode",
  "replaceRecoveryKey",
  "issueStatePermission",
  "startTOTPEnrollment",
  "disableTOTP",
  "upgradeGuestAccount",
] as const;

describe("managed-cloud-api-client request timeout", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // For a two-step endpoint this is its first step.
  describe.each(Object.entries(MANAGED_CLOUD_ENDPOINTS))("%s", (_name, call) => {
    it("aborts the request and reports network_failed when it outlives the timeout", async () => {
      const fetch = jest.fn((_url: string, _init: RequestInit) => never());

      const pending = call(createManagedCloudAPIClient(BASE_URL, fetch));
      await untilSent(fetch);
      await jest.advanceTimersByTimeAsync(MANAGED_CLOUD_REQUEST_TIMEOUT_MS);

      await expect(pending).resolves.toEqual(
        expect.objectContaining({ ok: false, errorCode: "network_failed" }),
      );
      expect(fetch.mock.calls[0]![1].signal?.aborted).toBe(true);
    });
  });

  it.each(TWO_STEP_ENDPOINTS)(
    "aborts the action of %s and reports it as sent when it outlives the timeout",
    async (name) => {
      const fetch = jest.fn((_url: string, _init: RequestInit) => never());
      const client = createManagedCloudAPIClient(
        ORIGIN,
        answerFirstSteps(fetch, createCloudOpaqueServer(PASSWORD)),
      );

      const pending = MANAGED_CLOUD_ENDPOINTS[name](client);
      await untilSent(fetch);
      await jest.advanceTimersByTimeAsync(MANAGED_CLOUD_REQUEST_TIMEOUT_MS);

      await expect(pending).resolves.toEqual({ ok: false, errorCode: "network_failed" });
      expect(fetch.mock.calls[0]![1].signal?.aborted).toBe(true);
    },
  );

  it("keeps the request open until the deadline", async () => {
    const fetch = jest.fn((_url: string, _init: RequestInit) => never());
    let settled = false;

    void createManagedCloudAPIClient(BASE_URL, fetch)
      .getSession("s")
      .then(() => {
        settled = true;
      });
    await jest.advanceTimersByTimeAsync(MANAGED_CLOUD_REQUEST_TIMEOUT_MS - 1);

    expect(settled).toBe(false);
    expect(fetch.mock.calls[0]![1].signal?.aborted).toBe(false);
  });

  it("reports network_failed when the headers arrive but the body stalls past the timeout", async () => {
    const stalled = {
      ok: true,
      status: 200,
      redirected: false,
      url: "",
      headers: new Headers({ "Content-Type": "application/json" }),
      text: never,
      json: never,
    } as unknown as Response;
    const fetch = jest.fn(async () => stalled);

    const pending = createManagedCloudAPIClient(BASE_URL, fetch).getSession("s");
    await jest.advanceTimersByTimeAsync(MANAGED_CLOUD_REQUEST_TIMEOUT_MS);

    await expect(pending).resolves.toEqual({ ok: false, errorCode: "network_failed" });
  });

  it("leaves no timer behind once the answer arrives", async () => {
    const fetch = jest.fn(
      async () =>
        new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 }),
    );

    await expect(
      createManagedCloudAPIClient(BASE_URL, fetch).getSession("s"),
    ).resolves.toEqual({ ok: false, errorCode: "unauthorized" });
    expect(jest.getTimerCount()).toBe(0);
  });

  it("keeps Retry-After readable through the buffered response", async () => {
    const fetch = jest.fn(
      async () =>
        new Response(JSON.stringify({ error: "rate_limited" }), {
          status: 429,
          headers: { "Retry-After": "42" },
        }),
    );

    await expect(
      createManagedCloudAPIClient(BASE_URL, fetch).upsertPartnerProjection("s", "grant-1", {
        schemaVersion: 1,
        checksumSHA256: "deadbeef",
        ciphertextBase64: "c29tZS1jaXBoZXJ0ZXh0",
        ciphertextSize: 15,
        sourceInviteID: "invite-1",
      }),
    ).resolves.toEqual({ ok: false, errorCode: "rate_limited", retryAfterSeconds: 42 });
  });
});

describe("managed-cloud-api-client server error classification", () => {
  it.each([
    ["the API's internal_error", 500, JSON.stringify({ error: "internal_error" })],
    ["an unknown error code", 500, JSON.stringify({ error: "boom" })],
    ["no body", 500, ""],
    ["a 501 page", 501, "<html>"],
  ])(
    "maps a %s answer with status %i to generic, a server answer rather than a transport failure",
    async (_label, status, body) => {
      const fetch = jest.fn(async () => new Response(body, { status }));

      const result = await createManagedCloudAPIClient(BASE_URL, fetch).getBillingSnapshot(
        "s",
      );

      expect(result).toEqual({ ok: false, errorCode: "generic" });
      expect(isManagedCloudTransportFailure("generic")).toBe(false);
    },
  );

  it("maps a 500 internal_error at entitlement-token mint to generic", async () => {
    const fetch = jest.fn(
      async () => new Response(JSON.stringify({ error: "internal_error" }), { status: 500 }),
    );

    await expect(
      createManagedCloudAPIClient(BASE_URL, fetch).getEntitlementToken("s"),
    ).resolves.toEqual({ ok: false, errorCode: "generic" });
  });

  it.each([
    [
      "a recovery-key rotation",
      (c: ReturnType<typeof createManagedCloudAPIClient>) =>
        c.replaceRecoveryKey("s", {
          recoveryKeyPackage: {},
          currentPassword: PASSWORD,
        } as never),
    ],
    [
      "an account deletion",
      (c: ReturnType<typeof createManagedCloudAPIClient>) =>
        c.deleteAccount("s", { currentPassword: PASSWORD }),
    ],
  ])(
    "keeps a 500 on %s, a write that may have committed, as network_failed",
    async (_label, call) => {
      const fetch = jest.fn(
        async () => new Response(JSON.stringify({ error: "internal_error" }), { status: 500 }),
      );
      const client = createManagedCloudAPIClient(
        ORIGIN,
        answerFirstSteps(fetch, createCloudOpaqueServer(PASSWORD)),
      );

      await expect(call(client)).resolves.toEqual({ ok: false, errorCode: "network_failed" });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["an unparseable 502 gateway page", 502, "<html>"],
    ["a 503 with no body", 503, ""],
    ["a 504 gateway timeout", 504, "<html>"],
  ])("maps %s to network_failed, a transport failure", async (_label, status, body) => {
    const fetch = jest.fn(async () => new Response(body, { status }));

    await expect(
      createManagedCloudAPIClient(BASE_URL, fetch).getBillingSnapshot("s"),
    ).resolves.toEqual({ ok: false, errorCode: "network_failed" });
  });
});
