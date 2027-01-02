import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

import { createEmptyDayLogRecord } from "../models/day-log";
import { createDeviceKeyStore } from "../security/device-key-store";
import { createSyncSecretStore } from "../security/sync-secret-store";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import {
  createInMemorySecureStoreBackend,
  type InMemorySecureStoreBackend,
} from "../test/secure-store-inventory";
import { answerFirstStepsOfBoth } from "../test/opaque-server";
import { createManagedCloudAPIClient } from "./managed-cloud-api-client";
import { PROTOCOL_V2_ENABLED } from "./protocol-v2-switch";
import { createSyncAPIClient } from "./sync-api-client";
import { connectSyncAccount, runSyncRestore, runSyncUpload } from "./sync-client-service";
import { createDefaultSyncPreferencesRecord, type SyncMode } from "./sync-contract";
import { prepareSyncSetup } from "./sync-setup-service";

let mockDrawnBytes = 0;
jest.mock("expo-crypto", () => ({
  // What a password proof draws is no part of the record.
  getRandomBytes: (length: number) =>
    new Error().stack?.includes("opaque-protocol")
      ? crypto.getRandomValues(new Uint8Array(length))
      : Uint8Array.from({ length }, () => {
          mockDrawnBytes += 1;
          return (mockDrawnBytes * 73 + (mockDrawnBytes >> 8)) & 0xff;
        }),
}));
jest.mock("../security/platform-scrypt", () => ({
  scryptBytes: jest.requireActual("../test/opaque-server").stretchForTest,
}));

const NOW = new Date("2026-03-20T08:10:00.000Z");
const LATER = "2026-04-20T08:10:00.000Z";

const digest = (text: string) => bytesToHex(sha256(utf8ToBytes(text))).slice(0, 12);

/** The body as it is, but for what a password proof draws anew each time. */
function readRecorded(body: string): string {
  const drawn = ["ke1", "registration_request", "registration_record"];
  return JSON.stringify(
    JSON.parse(body, (key, value: unknown) => (drawn.includes(key) ? key : value)),
  );
}

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

type Body = Record<string, unknown>;

// A sync server of protocol v1 beside a managed cloud, both of which write down
// every request in the order it came.
function createRecordingServers(run: string[]) {
  let recoveryKey: Body | null = null;
  let blob: Body | null = null;
  const storedBlob = (input: Body) => ({
    ...input,
    ciphertext_size: String(input.ciphertext_base64).length,
    updated_at: NOW.toISOString(),
  });
  const entitlement = {
    sync_allowed: true,
    source: "manual_admin",
    updated_at: NOW.toISOString(),
    effective_at: NOW.toISOString(),
    explanation: "Granted.",
  };
  const account = { account_id: "account-1", session_expires_at: LATER };

  const handlers: Record<string, (body: Body) => Response> = {
    "POST sync.example.test/auth/register": () =>
      answer(201, { ...account, session_token: "sync-session", recovery_code: "code-1" }),
    "POST managed.ovumcy.cloud/auth/register": () =>
      answer(201, {
        ...account,
        login: "a3f9-0c12-77be-4d01",
        session_token: "cloud-session",
        recovery_code: "code-1",
        sync_entitlement: entitlement,
      }),
    "POST sync.example.test/auth/login": () =>
      answer(200, { ...account, account_id: "account-2", session_token: "other-sync-session" }),
    "POST managed.ovumcy.cloud/auth/login": () =>
      answer(200, {
        ...account,
        account_id: "account-2",
        login: "b3f9-0c12-77be-4d02",
        session_token: "other-cloud-session",
        sync_entitlement: entitlement,
      }),
    "GET managed.ovumcy.cloud/auth/session": () =>
      answer(200, { ...account, login: "a3f9-0c12-77be-4d01", sync_entitlement: entitlement }),
    "POST managed.ovumcy.cloud/auth/sync-session": () =>
      answer(200, { ...account, session_token: "sync-session" }),
    "GET /sync/capabilities": () =>
      answer(200, {
        mode: "self_hosted",
        sync_enabled: true,
        recovery_supported: true,
        push_supported: false,
        portal_supported: false,
        advanced_cloud_insights: false,
        max_devices: 5,
        max_blob_bytes: 16 << 20,
        atomic_rekey: true,
        blob_create_if_absent: true,
        protocol_versions: [1, 2],
      }),
    "POST /sync/devices": (body) =>
      answer(201, { ...body, created_at: NOW.toISOString(), last_seen_at: NOW.toISOString() }),
    "GET /sync/recovery-key": () =>
      recoveryKey ? answer(200, recoveryKey) : answer(404, { error: "recovery_package_not_found" }),
    "PUT /sync/recovery-key": (body) => {
      recoveryKey = { ...body, updated_at: NOW.toISOString() };
      return answer(200, recoveryKey);
    },
    "PUT /sync/rekey": (body) => {
      recoveryKey = { ...(body.recovery_key as Body), updated_at: NOW.toISOString() };
      blob = storedBlob(body.blob as Body);
      return answer(200, { recovery_key: recoveryKey, blob });
    },
    "GET /sync/blob": () => (blob ? answer(200, blob) : answer(404, { error: "blob_not_found" })),
    "PUT /sync/blob": (body) => {
      blob = storedBlob(body);
      return answer(200, blob);
    },
  };

  const withProofs = answerFirstStepsOfBoth(async (input, init) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? init.body : "";
    const handler =
      handlers[`${method} ${url.host}${url.pathname}`] ?? handlers[`${method} ${url.pathname}`];
    return handler ? handler(body ? (JSON.parse(body) as Body) : {}) : answer(404, {});
  });
  return async (input: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input);
    const body = typeof init.body === "string" ? init.body : "";
    const headers = new Headers(init.headers);
    const token = headers.get("Authorization") ?? "no token";
    const proof = headers.has("Ovumcy-Proof") ? " with a proof" : "";
    run.push(
      `${init.method ?? "GET"} ${url.host}${url.pathname}${url.search} ${token}${proof}` +
        (body ? ` ${digest(readRecorded(body))}` : ""),
    );
    return withProofs(input, init);
  };
}

function recordingBackend(run: string[]): InMemorySecureStoreBackend {
  const backend = createInMemorySecureStoreBackend();
  return {
    ...backend,
    async deleteItem(key) {
      run.push(`forget ${key}`);
      await backend.deleteItem(key);
    },
    async setItem(key, value) {
      run.push(`keep ${key} ${digest(value)}`);
      await backend.setItem(key, value);
    },
  };
}

// One phone from the setup to another account: prepare, register, two uploads
// of different diaries, restore, sign in elsewhere.
async function recordRun(mode: SyncMode): Promise<string[]> {
  const run: string[] = [];
  const fetchImpl = createRecordingServers(run) as unknown as typeof fetch;
  const syncClient = (baseURL: string) => createSyncAPIClient(baseURL, fetchImpl);
  const cloudClient = (baseURL: string) => createManagedCloudAPIClient(baseURL, fetchImpl);
  const backend = recordingBackend(run);
  const secretStore = createSyncSecretStore(backend);
  const storage = createVolatileWebAppStorage();
  const stepUp = { currentPassword: "very-secure-pass" };

  await storage.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-03-01"), isPeriod: true });
  run.push("-- prepare");
  const prepared = await prepareSyncSetup(
    storage,
    secretStore,
    {
      ...createDefaultSyncPreferencesRecord(),
      mode,
      endpointInput: mode === "self_hosted" ? "https://sync.example.test" : "",
      deviceLabel: "Pixel 7",
    },
    NOW,
    true,
    createDeviceKeyStore(backend),
  );
  if (!prepared.ok) {
    throw new Error(prepared.errorCode);
  }

  run.push("-- register");
  const connected = await connectSyncAccount(
    storage,
    secretStore,
    prepared.preferences,
    { login: "person", password: stepUp.currentPassword },
    "register",
    NOW,
    syncClient,
    cloudClient,
  );
  if (!connected.ok || "totpChallengeRequired" in connected) {
    throw new Error("not connected");
  }

  let { preferences } = connected;
  const upload = async (now: Date) => {
    const uploaded = await runSyncUpload(
      storage,
      secretStore,
      preferences,
      now,
      syncClient,
      cloudClient,
      undefined,
      stepUp,
    );
    if (!uploaded.ok) {
      throw new Error(uploaded.errorCode);
    }
    preferences = uploaded.preferences;
  };
  run.push("-- first upload");
  await upload(new Date(NOW.getTime() + 1_000));
  await storage.writeDayLogRecord({ ...createEmptyDayLogRecord("2026-03-02"), isPeriod: true });
  run.push("-- second upload");
  await upload(new Date(NOW.getTime() + 2_000));

  run.push("-- restore");
  const restored = await runSyncRestore(storage, secretStore, preferences, syncClient, cloudClient);
  if (!restored.ok) {
    throw new Error(restored.errorCode);
  }

  run.push("-- sign in to another account");
  const other = await connectSyncAccount(
    storage,
    secretStore,
    restored.preferences,
    { login: "b3f9-0c12-77be-4d02", password: stepUp.currentPassword },
    "login",
    NOW,
    syncClient,
    cloudClient,
    { confirmAccountKeyReplacement: async () => true },
  );
  if (!other.ok) {
    throw new Error(other.errorCode);
  }

  run.push(`-- kept: ${backend.keys().join(", ")}`);
  run.push(`-- preferences ${digest(JSON.stringify(await storage.readSyncPreferencesRecord()))}`);
  run.push(`-- registry entries ${(await storage.readDeviceRegistryEntries()).length}`);
  return run;
}

// The digests cover the whole request body and the whole stored value. A build
// with the switch off sends and keeps exactly this. Only a change that is meant
// to alter protocol v1, the diary snapshot or the stored preferences is a reason
// to record it anew; work behind the switch never is.
describe("protocol v1 with the switch off", () => {
  beforeEach(() => {
    mockDrawnBytes = 0;
    jest.useFakeTimers({
      now: NOW,
      doNotFake: ["nextTick", "queueMicrotask", "setImmediate", "setTimeout"],
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("is what this build runs", () => {
    expect(PROTOCOL_V2_ENABLED).toBe(false);
  });

  it("sends and keeps the recorded run against an own server", async () => {
    expect(await recordRun("self_hosted")).toEqual([
      "-- prepare",
      "keep ovumcy.sync-secrets cbafca3473bd",
      "forget ovumcy.device-keys-v2",
      "-- register",
      "POST sync.example.test/auth/opaque/register no token 5cfbdd7e43d6",
      "POST sync.example.test/auth/register no token db1e2fabe6d0",
      "GET sync.example.test/sync/capabilities Bearer sync-session",
      "POST sync.example.test/sync/devices Bearer sync-session ed38876c6a92",
      "POST sync.example.test/auth/opaque/start Bearer sync-session bdd7b15a84f7",
      "PUT sync.example.test/sync/recovery-key Bearer sync-session with a proof b741dbf46b24",
      "keep ovumcy.sync-secrets 0e18c19c8fc5",
      "-- first upload",
      "GET sync.example.test/sync/blob Bearer sync-session",
      "GET sync.example.test/sync/capabilities Bearer sync-session",
      "GET sync.example.test/sync/recovery-key Bearer sync-session",
      "PUT sync.example.test/sync/blob Bearer sync-session 11be5ad5d998",
      "-- second upload",
      "GET sync.example.test/sync/capabilities Bearer sync-session",
      "GET sync.example.test/sync/recovery-key Bearer sync-session",
      "PUT sync.example.test/sync/blob Bearer sync-session e810af63c04c",
      "-- restore",
      "GET sync.example.test/sync/blob Bearer sync-session",
      "-- sign in to another account",
      "POST sync.example.test/auth/opaque/start no token 678bf0d1ddce",
      "POST sync.example.test/auth/login no token with a proof dc14b458851b",
      "GET sync.example.test/sync/capabilities Bearer other-sync-session",
      "POST sync.example.test/sync/devices Bearer other-sync-session 0b3cf9528359",
      "keep ovumcy.sync-secrets 553bb9063839",
      "-- kept: ovumcy.sync-secrets",
      "-- preferences 151c31e6266b",
      "-- registry entries 0",
    ]);
  });

  it("sends and keeps the recorded run in the managed cloud", async () => {
    expect(await recordRun("managed")).toEqual([
      "-- prepare",
      "keep ovumcy.sync-secrets cbafca3473bd",
      "forget ovumcy.device-keys-v2",
      "-- register",
      "POST managed.ovumcy.cloud/auth/opaque/register no token 9c9548c12f4d",
      "POST managed.ovumcy.cloud/auth/register no token 96a3566b25c5",
      "keep ovumcy.sync-secrets 1fce103fb284",
      "-- first upload",
      "GET managed.ovumcy.cloud/auth/session Bearer cloud-session",
      "POST managed.ovumcy.cloud/auth/sync-session Bearer cloud-session",
      "keep ovumcy.sync-secrets 7b6b56f4ab26",
      "GET sync.ovumcy.cloud/sync/blob Bearer sync-session",
      "GET sync.ovumcy.cloud/sync/capabilities Bearer sync-session",
      "PUT sync.ovumcy.cloud/sync/recovery-key Bearer sync-session b741dbf46b24",
      "PUT sync.ovumcy.cloud/sync/blob Bearer sync-session 700c6f853489",
      "-- second upload",
      "GET managed.ovumcy.cloud/auth/session Bearer cloud-session",
      "POST managed.ovumcy.cloud/auth/sync-session Bearer cloud-session",
      "keep ovumcy.sync-secrets 7b6b56f4ab26",
      "GET sync.ovumcy.cloud/sync/capabilities Bearer sync-session",
      "PUT sync.ovumcy.cloud/sync/recovery-key Bearer sync-session b741dbf46b24",
      "PUT sync.ovumcy.cloud/sync/blob Bearer sync-session 731cbc552c6c",
      "-- restore",
      "GET managed.ovumcy.cloud/auth/session Bearer cloud-session",
      "POST managed.ovumcy.cloud/auth/sync-session Bearer cloud-session",
      "keep ovumcy.sync-secrets 7b6b56f4ab26",
      "GET sync.ovumcy.cloud/sync/blob Bearer sync-session",
      "-- sign in to another account",
      "POST managed.ovumcy.cloud/auth/opaque/start no token 956091b62f4b",
      "POST managed.ovumcy.cloud/auth/login no token with a proof 4b246473bfa1",
      "keep ovumcy.sync-secrets fe3159fed3ed",
      "-- kept: ovumcy.sync-secrets",
      "-- preferences ad3f82093198",
      "-- registry entries 0",
    ]);
  });
});
