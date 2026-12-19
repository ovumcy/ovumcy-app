import fs from "fs";
import os from "os";
import path from "path";

import appJson from "../../app.json";
import { createManagedCloudAPIClient } from "./managed-cloud-api-client";
import {
  appUpdateRequiredResponse,
  isManagedPinSetExpired,
  readPinSetExpiryMs,
} from "./managed-pin-expiry";
import { createSyncAPIClient } from "./sync-api-client";

const EXPIRY = "2027-11-28";
const EXPIRY_MS = Date.parse(`${EXPIRY}T00:00:00Z`);
const MANAGED = "https://managed.ovumcy.cloud/auth/login";
const SYNC = "https://sync.ovumcy.cloud/sync/capabilities";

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
    jest.useFakeTimers({ now: EXPIRY_MS - 60_000 });
    const fetchMock = jest.fn().mockResolvedValue(ok());
    const client = createManagedCloudAPIClient("https://managed.ovumcy.cloud", fetchMock);
    await client.login({ login: "a3f90c1277be4d01", password: "pw" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    jest.setSystemTime(EXPIRY_MS + 60_000);
    const result = await client.login({ login: "a3f90c1277be4d01", password: "pw" });
    expect(result).toEqual({ ok: false, errorCode: "app_update_required" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("self-hosted endpoint is unaffected after the expiry", async () => {
    jest.useFakeTimers({ now: EXPIRY_MS + 86_400_000 * 500 });
    const fetchMock = jest.fn().mockResolvedValue(ok());
    const client = createSyncAPIClient("https://sync.example.org", fetchMock);
    const result = await client.getCapabilities("s");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).not.toEqual({ ok: false, errorCode: "app_update_required" });
  });
});

describe("single source with the Android pin-set expiration", () => {
  type Cfg = { extra?: Record<string, unknown> };

  it("hands the JS bundle the same date the network security config carries", async () => {
    const buildDate = new Date("2026-11-28T23:30:00Z");
    jest.useFakeTimers({ now: buildDate });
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
        result = plugin({ extra: { keep: 1 } });
      });
      await pending;
      const xml = fs.readFileSync(
        path.join(root, "app", "src", "main", "res", "xml", "network_security_config.xml"),
        "utf8",
      );
      const nscExpiry = /<pin-set expiration="([^"]+)">/.exec(xml)?.[1];
      expect(nscExpiry).toBe("2027-11-28");
      expect(result?.extra).toEqual({ keep: 1, managedPinSetExpiration: nscExpiry });
      expect(readPinSetExpiryMs(result?.extra)).toBe(Date.parse(`${nscExpiry}T00:00:00Z`));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("is wired into the app config", () => {
    const entries = appJson.expo.plugins.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
    expect(entries).toContain("./plugins/withAndroidNetworkSecurityConfig");
  });
});
