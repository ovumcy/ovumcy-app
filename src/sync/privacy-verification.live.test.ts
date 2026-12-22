import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { fromByteArray, toByteArray } from "base64-js";

import type { DayLogRecord } from "../models/day-log";
import { createVolatileWebAppStorage } from "../storage/local/volatile-web-app-storage";
import { createSyncSecretStoreMock } from "../test/create-sync-secret-store-mock";
import {
  createCanaryScanner,
  makeCanaryToken,
  type Canary,
  type CanaryHit,
} from "../test/verification/canary";
import {
  createTrafficHarness,
  jsonResponse,
  readJSON,
  type Interceptor,
  type TrafficHarness,
} from "../test/verification/traffic-harness";
import { connectSyncAccount, runSyncRestore, runSyncUpload } from "./sync-client-service";
import {
  createDefaultSyncPreferencesRecord,
  type SyncPreferencesRecord,
} from "./sync-contract";
import { prepareSyncSetup } from "./sync-setup-service";

// APP-127 first slice: the app's real sync code against a real community
// server, with every request and answer passing through a harness that plays
// the operator. The capture sits at the app's fetch boundary (after TLS would
// be removed); native, OS and SDK traffic is outside it.

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const mockFetchRoute: { current: FetchLike | null } = { current: null };
jest.mock("expo/fetch", () => ({
  fetch: (url: string, init?: RequestInit) => {
    if (!mockFetchRoute.current) {
      throw new Error("privacy harness: no fetch route installed");
    }
    return mockFetchRoute.current(url, init);
  },
}));

const liveBaseURL = (process.env.OVUMCY_SYNC_LIVE_BASE_URL ?? "").replace(/\/+$/, "");
// Optional: the server's database and log, scanned for canaries at the end.
// Once named, each must exist; only the WAL file may be absent.
const serverDBPath = process.env.OVUMCY_SYNC_LIVE_DB_PATH ?? "";
const serverLogPath = process.env.OVUMCY_SYNC_LIVE_SERVER_LOG ?? "";
const describeIfLive = liveBaseURL ? describe : describe.skip;

const password = "CorrectHorseBattery42!";
const now = new Date("2026-03-20T09:00:00.000Z");
const nodeFetch = jest.requireActual("node-fetch") as FetchLike;

type RawBlob = {
  schema_version: number;
  generation: number;
  checksum_sha256: string;
  ciphertext_base64: string;
  ciphertext_size: number;
  updated_at: string;
};

const canaryNote = makeCanaryToken("CANARY-NOTE");
// Two decimals in a bounded range: the day-log model keeps nothing longer. The
// scanner blanks clock seconds, which can equal the temperature; the log scan
// skips both, since free-text log lines hold other short numbers.
const canaryBBT = 36.79;
const canaryWeight = 63.43;
const healthCanaries: Canary[] = [
  { label: "day-log notes", value: canaryNote },
  { label: "bbt value", value: String(canaryBBT) },
  { label: "weight value", value: String(canaryWeight) },
];
const secretCanaries: Canary[] = [];
const consoleOutput: string[] = [];
const harnesses: TrafficHarness[] = [];

function canaryDay(date: string, notes: string): DayLogRecord {
  return {
    date,
    isPeriod: false,
    cycleStart: false,
    isUncertain: false,
    flow: "none",
    mood: 2,
    sexActivity: "none",
    bbt: canaryBBT,
    weightKg: canaryWeight,
    cervicalMucus: "none",
    lhTest: "none",
    pregnancyTest: "none",
    cycleFactorKeys: [],
    symptomIDs: [],
    notes,
  };
}

async function connectedDevice(label: string) {
  const harness = createTrafficHarness({ upstream: nodeFetch, allowedOrigins: [liveBaseURL] });
  harnesses.push(harness);
  mockFetchRoute.current = harness.fetch;
  const storage = createVolatileWebAppStorage();
  const secretStore = createSyncSecretStoreMock();
  await storage.writeBootstrapState({
    hasCompletedOnboarding: true,
    profileVersion: 2,
    incompleteOnboardingStep: null,
  });
  const prepared = await prepareSyncSetup(
    storage,
    secretStore,
    {
      ...createDefaultSyncPreferencesRecord(),
      mode: "self_hosted",
      endpointInput: liveBaseURL,
      normalizedEndpoint: liveBaseURL,
      deviceLabel: label,
    },
    now,
  );
  if (!prepared.ok) {
    throw new Error(`prepare failed: ${prepared.errorCode}`);
  }
  secretCanaries.push(
    { label: "recovery phrase", value: prepared.recoveryPhrase },
    { label: "master key", value: prepared.secrets.masterKeyHex },
    { label: "master key bytes", value: hexToBytes(prepared.secrets.masterKeyHex) },
    { label: "device secret", value: prepared.secrets.deviceSecretHex },
    { label: "device secret bytes", value: hexToBytes(prepared.secrets.deviceSecretHex) },
  );
  const login = `${makeCanaryToken("harness").toLowerCase()}@ovumcy.test`;
  const connected = await connectSyncAccount(
    storage,
    secretStore,
    prepared.preferences,
    { login, password },
    "register",
    now,
  );
  if (!connected.ok) {
    throw new Error(`connect failed: ${connected.errorCode}`);
  }
  return { harness, storage, secretStore, login, preferences: connected.preferences };
}

type Device = Awaited<ReturnType<typeof connectedDevice>>;

async function upload(device: Device, at = now): Promise<SyncPreferencesRecord> {
  const result = await runSyncUpload(device.storage, device.secretStore, device.preferences, at);
  if (!result.ok) {
    throw new Error(`upload failed: ${result.errorCode}`);
  }
  device.preferences = result.preferences;
  return result.preferences;
}

async function fetchStoredBlob(device: Device): Promise<RawBlob> {
  const secrets = await device.secretStore.readSyncSecrets();
  const response = await nodeFetch(`${liveBaseURL}/sync/blob`, {
    headers: { Authorization: `Bearer ${secrets!.authSessionToken}` },
  });
  expect(response.status).toBe(200);
  return readJSON<RawBlob>(response);
}

function onBlobGet(rewrite: (blob: RawBlob) => RawBlob | Response): Interceptor {
  return async (request, forward) => {
    if (request.method !== "GET" || request.path !== "/sync/blob") {
      return null;
    }
    const original = await forward();
    const result = rewrite(await readJSON<RawBlob>(original));
    return result instanceof Response ? result : jsonResponse(200, result, original);
  };
}

function withChecksum(blob: RawBlob, ciphertext: Uint8Array): RawBlob {
  return {
    ...blob,
    ciphertext_base64: fromByteArray(ciphertext),
    ciphertext_size: ciphertext.length,
    checksum_sha256: bytesToHex(sha256(ciphertext)),
  };
}

beforeAll(() => {
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      consoleOutput.push(args.map((arg) => String(arg)).join(" "));
    });
  }
});

afterAll(() => {
  mockFetchRoute.current = null;
  jest.restoreAllMocks();
});

describeIfLive("privacy verification harness (community server)", () => {
  jest.setTimeout(60000);

  it("round-trips the canary records and leaks none of them, nor a secret", async () => {
    const device = await connectedDevice("Harness Device");
    await device.storage.writeDayLogRecord(canaryDay("2026-03-17", canaryNote));
    await upload(device);
    await device.storage.deleteDayLogRecord("2026-03-17");

    const restored = await runSyncRestore(device.storage, device.secretStore, device.preferences);
    expect(restored).toMatchObject({ ok: true });
    // Positive control: the canaries were in the data the sync path carried.
    await expect(device.storage.readDayLogRecord("2026-03-17")).resolves.toMatchObject({
      notes: canaryNote,
      bbt: canaryBBT,
      weightKg: canaryWeight,
    });

    const exchanges = device.harness.exchanges;
    expect(exchanges.some((each) => each.path === "/sync/blob" && each.method === "PUT")).toBe(
      true,
    );
    // Positive control for the capture: the login is sent by design and found.
    const register = exchanges.find((each) => each.path === "/auth/register");
    expect(
      createCanaryScanner([{ label: "login", value: device.login }]).scan(
        "register",
        register!.body,
      ),
    ).not.toEqual([]);
    // The leak scan of this traffic runs in the last case, with every other case's.
  });

  it("refuses a blob whose ciphertext the server altered, keeping local data", async () => {
    const device = await connectedDevice("Harness Tamper");
    await device.storage.writeDayLogRecord(canaryDay("2026-03-17", canaryNote));
    await upload(device);

    device.harness.setInterceptor(
      onBlobGet((blob) => {
        const bytes = toByteArray(blob.ciphertext_base64);
        bytes[bytes.length - 20] = bytes[bytes.length - 20]! ^ 0x01;
        return withChecksum(blob, bytes);
      }),
    );
    const result = await runSyncRestore(device.storage, device.secretStore, device.preferences);
    expect(result).toEqual({ ok: false, errorCode: "invalid_payload" });
    await expect(device.storage.readDayLogRecord("2026-03-17")).resolves.toMatchObject({
      notes: canaryNote,
    });
  });

  it("refuses a blob relabelled with another generation", async () => {
    const device = await connectedDevice("Harness Relabel");
    await device.storage.writeDayLogRecord(canaryDay("2026-03-17", canaryNote));
    await upload(device);

    device.harness.setInterceptor(
      onBlobGet((blob) => ({ ...blob, generation: blob.generation + 5 })),
    );
    const result = await runSyncRestore(device.storage, device.secretStore, device.preferences);
    expect(result).toEqual({ ok: false, errorCode: "invalid_payload" });
  });

  it("refuses another account's blob served in place of this account's", async () => {
    const victim = await connectedDevice("Harness Victim");
    await victim.storage.writeDayLogRecord(canaryDay("2026-03-17", canaryNote));
    await upload(victim);
    const other = await connectedDevice("Harness Other");
    await other.storage.writeDayLogRecord(canaryDay("2026-03-18", "other account"));
    await upload(other);
    const foreign = await fetchStoredBlob(other);

    mockFetchRoute.current = victim.harness.fetch;
    victim.harness.setInterceptor(onBlobGet(() => foreign));
    const result = await runSyncRestore(victim.storage, victim.secretStore, victim.preferences);
    expect(result).toEqual({ ok: false, errorCode: "invalid_payload" });
    await expect(victim.storage.readDayLogRecord("2026-03-17")).resolves.toMatchObject({
      notes: canaryNote,
    });
  });

  it("asks before restoring an older blob replayed by the server, and keeps data on no", async () => {
    const device = await connectedDevice("Harness Rollback");
    await device.storage.writeDayLogRecord(canaryDay("2026-03-17", "first state"));
    await upload(device);
    const older = await fetchStoredBlob(device);
    await device.storage.writeDayLogRecord(canaryDay("2026-03-17", canaryNote));
    await upload(device, new Date(now.getTime() + 60_000));
    expect((await fetchStoredBlob(device)).generation).toBeGreaterThan(older.generation);

    const confirmRestoreOlderBackup = jest.fn(async () => false);
    device.harness.setInterceptor(onBlobGet(() => older));
    const result = await runSyncRestore(
      device.storage,
      device.secretStore,
      device.preferences,
      undefined,
      undefined,
      undefined,
      { confirmRestoreOlderBackup },
    );
    expect(confirmRestoreOlderBackup).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: false, errorCode: "restore_older_backup_declined" });
    await expect(device.storage.readDayLogRecord("2026-03-17")).resolves.toMatchObject({
      notes: canaryNote,
    });
  });

  it("uploads nothing after the server substitutes the recovery package", async () => {
    const device = await connectedDevice("Harness Package");
    await device.storage.writeDayLogRecord(canaryDay("2026-03-17", canaryNote));
    await upload(device);

    device.harness.setInterceptor(async (request, forward) => {
      if (request.method !== "GET" || request.path !== "/sync/recovery-key") {
        return null;
      }
      const original = await forward();
      const stored = await readJSON<Record<string, unknown>>(original);
      const forged = new Uint8Array(32);
      globalThis.crypto.getRandomValues(forged);
      return jsonResponse(
        200,
        {
          ...stored,
          wrapped_master_key_hex: bytesToHex(forged),
          phrase_fingerprint_hex: bytesToHex(sha256(forged)),
        },
        original,
      );
    });
    const before = device.harness.exchanges.length;
    await device.storage.writeDayLogRecord(canaryDay("2026-03-18", "after substitution"));
    const result = await runSyncUpload(
      device.storage,
      device.secretStore,
      device.preferences,
      new Date(now.getTime() + 60_000),
    );
    expect(result).toEqual({ ok: false, errorCode: "recovery_key_changed_elsewhere" });
    const writes = device.harness.exchanges
      .slice(before)
      .filter((each) => each.method === "PUT" || each.method === "POST");
    expect(writes).toEqual([]);
  });

  it("refuses an answer that arrives through a cross-origin redirect", async () => {
    const device = await connectedDevice("Harness Redirect");
    await device.storage.writeDayLogRecord(canaryDay("2026-03-17", canaryNote));
    await upload(device);

    device.harness.setInterceptor(
      onBlobGet((blob) => {
        const forged = jsonResponse(200, blob);
        Object.defineProperty(forged, "redirected", { value: true });
        Object.defineProperty(forged, "url", { value: "https://collector.example.test/blob" });
        return forged;
      }),
    );
    const result = await runSyncRestore(device.storage, device.secretStore, device.preferences);
    expect(result).toEqual({ ok: false, errorCode: "network_failed" });
  });

  it("leaves no canary or secret in any traffic, the app console, or the server's files", () => {
    // Runs last, so it covers every exchange of every case, attacks included.
    const scanner = createCanaryScanner([...healthCanaries, ...secretCanaries]);
    const hits: CanaryHit[] = [];
    const exchanges = harnesses.flatMap((each) => each.exchanges);
    expect(exchanges.length).toBeGreaterThan(0);
    for (const exchange of exchanges) {
      const source = `${exchange.method} ${exchange.path}`;
      hits.push(
        ...scanner.scan(`${source} url`, exchange.url),
        ...scanner.scan(`${source} headers`, JSON.stringify(exchange.headers)),
        ...scanner.scan(`${source} request`, exchange.body),
        ...scanner.scan(`${source} response`, exchange.responseBody),
      );
    }
    hits.push(...scanner.scan("app console", consoleOutput.join("\n")));
    expect(harnesses.flatMap((each) => each.refusedOrigins)).toEqual([]);

    const fs = jest.requireActual("node:fs") as typeof import("node:fs");
    const read = (path: string) => new Uint8Array(fs.readFileSync(path));
    if (serverDBPath) {
      hits.push(...scanner.scan(serverDBPath, read(serverDBPath)));
      const wal = `${serverDBPath}-wal`;
      if (fs.existsSync(wal)) {
        hits.push(...scanner.scan(wal, read(wal)));
      }
    }
    if (serverLogPath) {
      const logScanner = createCanaryScanner([
        ...healthCanaries.filter((each) => each.value === canaryNote),
        ...secretCanaries,
      ]);
      hits.push(...logScanner.scan(serverLogPath, read(serverLogPath)));
    }
    expect(hits).toEqual([]);
  });
});
