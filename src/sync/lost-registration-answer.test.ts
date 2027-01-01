import { createSyncSecretsRecord } from "../security/sync-crypto";
import { createLocalAppStorageMock } from "../test/create-local-app-storage-mock";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import { answerFirstSteps, createOpaqueServer } from "../test/opaque-server";
import { regenerateSyncAccountRecoveryCode } from "./sync-account-recovery-service";
import { createSyncAPIClient } from "./sync-api-client";
import { connectSyncAccount } from "./sync-client-service";
import { createDefaultSyncPreferencesRecord } from "./sync-contract";

jest.mock("../security/platform-scrypt", () => ({
  scryptBytes: jest.requireActual("../test/opaque-server").stretchForTest,
}));

const NOW = new Date("2026-03-20T08:05:00.000Z");
const CREDENTIALS = { login: "alice", password: "correct horse battery staple" };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// The answers of a community server that makes the account and then loses the
// connection, once, before its answer arrives.
function createServerLosingTheFirstAnswer() {
  let accountExists = false;
  const session = {
    account_id: "account-1",
    session_token: "session-1",
    session_expires_at: "2026-04-20T08:05:00.000Z",
  };
  return async (url: string, init: RequestInit): Promise<Response> => {
    switch (new URL(url).pathname) {
      case "/auth/register":
        if (accountExists) {
          return json(400, { error: "registration_failed" });
        }
        accountExists = true;
        throw new TypeError("Network request failed");
      case "/auth/login":
        return accountExists ? json(200, session) : json(401, { error: "invalid_credentials" });
      case "/sync/capabilities":
        return json(200, {
          mode: "self_hosted",
          sync_enabled: true,
          recovery_supported: true,
          push_supported: false,
          portal_supported: false,
          advanced_cloud_insights: false,
          max_devices: 5,
          max_blob_bytes: 16_777_216,
        });
      case "/sync/devices":
        return json(200, {
          device_id: (JSON.parse(init.body as string) as { device_id: string }).device_id,
          device_label: "Pixel 7",
          created_at: NOW.toISOString(),
          last_seen_at: NOW.toISOString(),
        });
      case "/auth/recovery-code/regenerate":
        // Two-factor is off on a new account, so no code is sent or asked for.
        expect(JSON.parse(init.body as string)).toEqual({});
        return json(200, { recovery_code: "abcd1234abcd1234abcd1234abcd1234" });
      default:
        return json(404, { error: "not_found" });
    }
  };
}

describe("a self-hosted sign-up whose answer is lost", () => {
  it("is named, refuses a second try, and leads to a new recovery code by signing in", async () => {
    const fetchImpl = answerFirstSteps(
      createServerLosingTheFirstAnswer(),
      createOpaqueServer(CREDENTIALS.password),
    );
    const clientFactory = (baseURL: string) => createSyncAPIClient(baseURL, fetchImpl);
    const storage = createLocalAppStorageMock();
    const secretStore = createSyncSecretStoreMock(createSyncSecretsRecord("Pixel 7", NOW).record);
    const connect = (mode: "register" | "login") =>
      connectSyncAccount(
        storage,
        secretStore,
        {
          ...createDefaultSyncPreferencesRecord(),
          mode: "self_hosted",
          endpointInput: "192.168.1.20:8080",
          deviceLabel: "Pixel 7",
        },
        CREDENTIALS,
        mode,
        NOW,
        clientFactory,
      );

    expect(await connect("register")).toEqual({
      ok: false,
      errorCode: "registration_unconfirmed",
    });
    expect(await connect("register")).toEqual({ ok: false, errorCode: "registration_failed" });

    const signedIn = await connect("login");
    if (!signedIn.ok || "totpChallengeRequired" in signedIn) {
      throw new Error("The sign-in did not finish");
    }
    expect(signedIn.recoveryCode).toBeUndefined();

    expect(
      await regenerateSyncAccountRecoveryCode(
        storage,
        secretStore,
        signedIn.preferences,
        { currentPassword: CREDENTIALS.password },
        clientFactory,
      ),
    ).toMatchObject({ ok: true, recoveryCode: "abcd1234abcd1234abcd1234abcd1234" });
  });
});
