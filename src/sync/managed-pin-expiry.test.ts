import fs from "fs";
import os from "os";
import path from "path";

import appJson from "../../app.json";
import { answerFirstSteps, createCloudOpaqueServer, PASSWORD } from "../test/opaque-server";
import { createManagedCloudAPIClient } from "./managed-cloud-api-client";
import {
  appUpdateRequiredResponse,
  isManagedPinSetExpired,
  readPinSetExpiryMs,
} from "./managed-pin-expiry";
import { createSyncAPIClient } from "./sync-api-client";

const EXPIRY = "2027-11-28";
const EXPIRY_MS = Date.parse(`${EXPIRY}T00:00:00+14:00`);
const MANAGED = "https://managed.ovumcy.cloud/auth/login";
const SYNC = "https://sync.ovumcy.cloud/sync/capabilities";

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

let mockExtra: unknown;
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));

beforeEach(() => {
  mockExtra = { managedPinSetExpiration: EXPIRY };
});

afterEach(() => {
  jest.useRealTimers();
});

describe("managed pin-set expiry guard", () => {
  it("allows the pinned hosts before the expiry and refuses them from it", () => {
    expect(isManagedPinSetExpired(MANAGED, EXPIRY_MS - 1)).toBe(false);
    expect(isManagedPinSetExpired(SYNC, EXPIRY_MS - 1)).toBe(false);
    expect(isManagedPinSetExpired(MANAGED, EXPIRY_MS)).toBe(true);
    expect(isManagedPinSetExpired(SYNC, EXPIRY_MS + 86_400_000 * 400)).toBe(true);
  });

  it("refuses from the expiry date's midnight in the earliest time zone", () => {
    expect(isManagedPinSetExpired(MANAGED, Date.parse("2027-11-27T09:59:59Z"))).toBe(false);
    expect(isManagedPinSetExpired(MANAGED, Date.parse("2027-11-27T10:00:00Z"))).toBe(true);
    // Midnight of the expiry date in UTC+3, where Android has already dropped the pins.
    expect(isManagedPinSetExpired(SYNC, Date.parse("2027-11-27T21:00:00Z"))).toBe(true);
  });

  it("never touches self-hosted or look-alike hosts, however late the clock", () => {
    const late = EXPIRY_MS + 86_400_000 * 1000;
    for (const url of [
      "https://sync.example.org/sync/blob",
      "http://192.168.1.20:8080/sync/blob",
      "https://sync.ovumcy.cloud.attacker.example/x",
      "https://evil.example/?h=sync.ovumcy.cloud",
      "not a url",
    ]) {
      expect(isManagedPinSetExpired(url, late)).toBe(false);
    }
  });

  it("reads a missing or malformed build expiry as no expiry", () => {
    for (const extra of [null, {},{ managedPinSetExpiration: 5 }, { managedPinSetExpiration: "2027-13-99" }, { managedPinSetExpiration: "soon" }]) {
      expect(readPinSetExpiryMs(extra)).toBeNull();
    }
    expect(readPinSetExpiryMs({ managedPinSetExpiration: EXPIRY })).toBe(EXPIRY_MS);
    expect(isManagedPinSetExpired(MANAGED, EXPIRY_MS + 1, null)).toBe(false);
  });

  it("answers with a typed update-required response", async () => {
    const response = appUpdateRequiredResponse();
    expect(response.status).toBe(426);
    expect(await response.json()).toEqual({ error: "app_update_required" });
  });

  it("is read from the Expo config extra by default", () => {
    mockExtra = { managedPinSetExpiration: EXPIRY };
    expect(readPinSetExpiryMs()).toBe(EXPIRY_MS);
    mockExtra = undefined;
    expect(readPinSetExpiryMs()).toBeNull();
  });
});

describe("clients refuse the pinned hosts past the expiry", () => {
  const ok = () =>
    new Response(JSON.stringify({}), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  it("sync client: allowed before, typed refusal after with no request sent", async () => {
    jest.useFakeTimers({ now: EXPIRY_MS - 60_000 });
    const fetchMock = jest.fn().mockResolvedValue(ok());
    const client = createSyncAPIClient("https://sync.ovumcy.cloud", fetchMock);
    await client.getCapabilities("s");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    jest.setSystemTime(EXPIRY_MS + 60_000);
    const result = await client.getCapabilities("s");
    expect(result).toEqual({ ok: false, errorCode: "app_update_required" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("managed client: allowed before, typed refusal after with no request sent", async () => {
    // The proof yields to timers, so they advance on their own.
    jest.useFakeTimers({ now: EXPIRY_MS - 60_000, advanceTimers: true });
    const fetchMock = jest.fn(
      answerFirstSteps(jest.fn().mockResolvedValue(ok()), createCloudOpaqueServer()),
    );
    const client = createManagedCloudAPIClient("https://managed.ovumcy.cloud", fetchMock);
    await client.login({ login: "a3f90c1277be4d01", password: PASSWORD });
    // The first step and the sign-in itself.
    expect(fetchMock).toHaveBeenCalledTimes(2);

    jest.setSystemTime(EXPIRY_MS + 60_000);
    const result = await client.login({ login: "a3f90c1277be4d01", password: PASSWORD });
    expect(result).toEqual({ ok: false, errorCode: "app_update_required", notSent: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("self-hosted endpoint is unaffected after the expiry", async () => {
    jest.useFakeTimers({ now: EXPIRY_MS + 86_400_000 * 500 });
    const fetchMock = jest.fn().mockResolvedValue(ok());
    const client = createSyncAPIClient("https://sync.example.org", fetchMock);
    const result = await client.getCapabilities("s");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).not.toEqual({ ok: false, errorCode: "app_update_required" });
  });

  it("a server that sends the key itself never triggers the update prompt", async () => {
    jest.useFakeTimers({ now: EXPIRY_MS - 60_000, advanceTimers: true });
    const spoofed = () =>
      new Response(JSON.stringify({ error: "app_update_required" }), {
        status: 426,
        headers: { "Content-Type": "application/json" },
      });
    const syncClient = createSyncAPIClient(
      "https://sync.example.org",
      jest.fn().mockResolvedValue(spoofed()),
    );
    const syncResult = await syncClient.getCapabilities("s");
    expect(syncResult).toMatchObject({ ok: false });
    expect(syncResult).not.toEqual({ ok: false, errorCode: "app_update_required" });

    const managedClient = createManagedCloudAPIClient(
      "https://managed.ovumcy.cloud",
      jest.fn().mockResolvedValue(spoofed()),
    );
    const managedResult = await managedClient.login({ login: "a3f90c1277be4d01", password: "pw" });
    expect(managedResult).toMatchObject({ ok: false });
    expect(managedResult).not.toMatchObject({ errorCode: "app_update_required" });

    // The same from the route of the action, behind a first step that was answered.
    const actionFetch = jest.fn().mockResolvedValue(spoofed());
    const actionResult = await createManagedCloudAPIClient(
      "https://managed.ovumcy.cloud",
      answerFirstSteps(actionFetch, createCloudOpaqueServer()),
    ).login({ login: "a3f90c1277be4d01", password: PASSWORD });
    expect(actionFetch).toHaveBeenCalledTimes(1);
    expect(actionResult).toMatchObject({ ok: false });
    expect(actionResult).not.toMatchObject({ errorCode: "app_update_required" });
  });
});

describe("single source with the Android pin-set expiration", () => {
  type Cfg = { extra?: Record<string, unknown> };

  it("hands the JS bundle the same date the network security config carries", async () => {
    const buildDate = new Date("2026-11-28T23:30:00Z");
    jest.useFakeTimers({ now: buildDate, advanceTimers: true });
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "ovumcy-pinexp-"));
    try {
      let result: Cfg | undefined;
      let pending: Promise<unknown> = Promise.resolve();
      jest.isolateModules(() => {
        jest.doMock("expo/config-plugins", () => ({
          ...jest.requireActual("expo/config-plugins"),
          withDangerousMod: (config: Cfg, [, action]: [string, (c: unknown) => Promise<unknown>]) => {
            pending = action({ ...config, modRequest: { platformProjectRoot: root } });
            return config;
          },
          withAndroidManifest: (config: Cfg) => config,
        }));
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS plugin must load after the mock
        const plugin = require("../../plugins/withAndroidNetworkSecurityConfig");
        result = plugin({ extra: { keep: 1 }, _internal: { projectRoot: root } });
      });
      await pending;
      const xml = fs.readFileSync(
        path.join(root, "app", "src", "main", "res", "xml", "network_security_config.xml"),
        "utf8",
      );
      const nscExpiry = /<pin-set expiration="([^"]+)">/.exec(xml)?.[1];
      expect(nscExpiry).toBe("2027-11-28");
      expect(result?.extra).toEqual({ keep: 1, managedPinSetExpiration: nscExpiry });
      expect(readPinSetExpiryMs(result?.extra)).toBe(Date.parse(`${nscExpiry}T00:00:00+14:00`));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("embeds the prebuilt XML date when the config is evaluated again days later", () => {
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ovumcy-pinexp-"));
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS plugin
      const { withPinSetExpiryExtra } = require("../../plugins/withAndroidNetworkSecurityConfig");
      const later = new Date("2026-12-04T10:00:00Z");
      expect(withPinSetExpiryExtra({}, later, projectRoot).extra).toEqual({
        managedPinSetExpiration: "2027-12-04",
      });
      const xmlDir = path.join(projectRoot, "android", "app", "src", "main", "res", "xml");
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(
        path.join(xmlDir, "network_security_config.xml"),
        '<pin-set expiration="2027-11-28">',
      );
      expect(withPinSetExpiryExtra({}, later, projectRoot).extra).toEqual({
        managedPinSetExpiration: "2027-11-28",
      });
      fs.writeFileSync(path.join(xmlDir, "network_security_config.xml"), "<pin-set>");
      expect(withPinSetExpiryExtra({}, later, projectRoot).extra).toEqual({
        managedPinSetExpiration: "2027-12-04",
      });
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });

  it("treats a trailing-dot spelling of a pinned host as that host", () => {
    expect(
      isManagedPinSetExpired("https://sync.ovumcy.cloud./sync/blob", EXPIRY_MS, EXPIRY_MS),
    ).toBe(true);
    expect(
      isManagedPinSetExpired("https://MANAGED.ovumcy.cloud.:443/x", EXPIRY_MS, EXPIRY_MS),
    ).toBe(true);
    expect(
      isManagedPinSetExpired("https://sync.ovumcy.cloud.evil.example/x", EXPIRY_MS, EXPIRY_MS),
    ).toBe(false);
  });

  it("is wired into the app config", () => {
    const entries = appJson.expo.plugins.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
    expect(entries).toContain("./plugins/withAndroidNetworkSecurityConfig");
  });
});
