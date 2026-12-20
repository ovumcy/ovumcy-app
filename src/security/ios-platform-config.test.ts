import appJson from "../../app.json";
import { applyLocalCleartextPolicy } from "../../plugins/withIosLocalCleartext";
import { applyPinnedDomains } from "../../plugins/withIosPinnedDomains";

// An independent copy of the pin table in docs/sync-trust-model.md.
const MANAGED_HOSTS = ["managed.ovumcy.cloud", "sync.ovumcy.cloud"];
const ISRG_ROOT_PINS = [
  "C5+lpZ7tcVwmwQIMcRtPbsQtWLABXhQzejna0wHFr8M=", // ISRG Root X1
  "diGVwiVYbubAI3RW4hB9xU8e/CH2GnkuvVFZE8zmgzI=", // ISRG Root X2
  "fk6IOKit1ild5647BH06ujSIq5XbCgqlbYl6ANhhi88=", // ISRG Root YR
  "sCkq5UWXjg+7mKu9lMhhYF5bGLsy7VI/UNW3tccdR7w=", // ISRG Root YE
];

type PinnedDomain = {
  NSIncludesSubdomains?: boolean;
  NSPinnedCAIdentities?: Record<string, string>[];
  NSPinnedLeafIdentities?: unknown;
};
type Ats = Record<string, unknown> & { NSPinnedDomains?: Record<string, PinnedDomain> };
type Plist = Record<string, unknown> & { NSAppTransportSecurity?: Ats };

function apply(plist: Plist): Plist {
  return applyPinnedDomains(plist) as Plist;
}

describe("iOS App Transport Security root pinning", () => {
  it("pins both managed hosts, without subdomains, to exactly the four ISRG root keys", () => {
    const pinned = apply({}).NSAppTransportSecurity?.NSPinnedDomains ?? {};

    expect(Object.keys(pinned).sort()).toEqual(MANAGED_HOSTS);
    for (const host of MANAGED_HOSTS) {
      const entry = pinned[host];
      expect(entry?.NSIncludesSubdomains).toBe(false);
      expect(entry?.NSPinnedCAIdentities).toEqual(
        ISRG_ROOT_PINS.map((pin) => ({ "SPKI-SHA256-BASE64": pin })),
      );
      // Root (CA) identities only: no leaf pin, whose key changes on every ACME renewal.
      expect(entry).not.toHaveProperty("NSPinnedLeafIdentities");
    }
  });

  it("merges into an existing App Transport Security dictionary and keeps its keys", () => {
    const before: Plist = {
      CFBundleName: "Ovumcy",
      NSAppTransportSecurity: {
        NSAllowsArbitraryLoads: false,
        NSAllowsLocalNetworking: true,
        NSExceptionDomains: { localhost: { NSExceptionAllowsInsecureHTTPLoads: true } },
        NSPinnedDomains: {
          "example.org": { NSIncludesSubdomains: true, NSPinnedCAIdentities: [] },
        },
      },
    };

    const after = apply(before);
    const ats = after.NSAppTransportSecurity;

    expect(after.CFBundleName).toBe("Ovumcy");
    expect(ats?.NSAllowsArbitraryLoads).toBe(false);
    expect(ats?.NSAllowsLocalNetworking).toBe(true);
    expect(ats?.NSExceptionDomains).toEqual({
      localhost: { NSExceptionAllowsInsecureHTTPLoads: true },
    });
    expect(Object.keys(ats?.NSPinnedDomains ?? {}).sort()).toEqual([
      "example.org",
      ...MANAGED_HOSTS,
    ]);
    expect(ats?.NSPinnedDomains?.["example.org"]).toEqual({
      NSIncludesSubdomains: true,
      NSPinnedCAIdentities: [],
    });
  });

  it("replaces a stale entry for a managed host with the committed pin set", () => {
    const after = apply({
      NSAppTransportSecurity: {
        NSPinnedDomains: {
          "sync.ovumcy.cloud": {
            NSIncludesSubdomains: true,
            NSPinnedLeafIdentities: [{ "SPKI-SHA256-BASE64": "stale" }],
          },
        },
      },
    });

    const entry = after.NSAppTransportSecurity?.NSPinnedDomains?.["sync.ovumcy.cloud"];
    expect(entry?.NSIncludesSubdomains).toBe(false);
    expect(entry).not.toHaveProperty("NSPinnedLeafIdentities");
    expect(entry?.NSPinnedCAIdentities?.map((identity) => identity["SPKI-SHA256-BASE64"])).toEqual(
      ISRG_ROOT_PINS,
    );
  });

  it("is wired into the app config", () => {
    const entries = appJson.expo.plugins.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
    expect(entries).toContain("./plugins/withIosPinnedDomains");
  });
});

describe("iOS backup exclusion of on-device data stores", () => {
  const APP_DELEGATE = [
    "public class AppDelegate: ExpoAppDelegate {",
    "  public override func application(",
    "    _ application: UIApplication,",
    "    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil",
    "  ) -> Bool {",
    "    return super.application(application, didFinishLaunchingWithOptions: launchOptions)",
    "  }",
    "}",
  ].join("\n");

  type DelegateConfig = { modResults: { language: string; contents: string } };

  function applyExclusion(language: string, contents: string): DelegateConfig {
    let result: DelegateConfig | undefined;
    jest.isolateModules(() => {
      jest.doMock("expo/config-plugins", () => ({
        ...jest.requireActual("expo/config-plugins"),
        withAppDelegate: (config: DelegateConfig, action: (c: DelegateConfig) => DelegateConfig) =>
          action(config),
      }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- the plugin is CommonJS and must load after the mock
      const plugin = require("../../plugins/withIosExcludeDataFromICloudBackup");
      result = plugin({ modResults: { language, contents } });
    });
    if (!result) throw new Error("plugin returned nothing");
    return result;
  }

  it("is wired into the app config", () => {
    const entries = appJson.expo.plugins.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
    expect(entries).toContain("./plugins/withIosExcludeDataFromICloudBackup");
  });

  it("excludes Documents and Application Support from backup before the launch returns", () => {
    const out = applyExclusion("swift", APP_DELEGATE).modResults.contents;

    expect(out).toContain("ovumcyResourceValues.isExcludedFromBackup = true");
    expect(out).toContain("[.documentDirectory, .applicationSupportDirectory]");
    expect(out.indexOf("isExcludedFromBackup")).toBeLessThan(out.indexOf("return super.application("));
  });

  it("inserts the exclusion once when applied twice", () => {
    const once = applyExclusion("swift", APP_DELEGATE).modResults.contents;
    const twice = applyExclusion("swift", once).modResults.contents;

    expect(twice).toBe(once);
  });

  it("fails the build when the AppDelegate has no anchor or is not Swift", () => {
    expect(() => applyExclusion("swift", "class AppDelegate {}")).toThrow();
    expect(() => applyExclusion("objc", APP_DELEGATE)).toThrow(/Swift AppDelegate/);
  });
});

describe("iOS local-network cleartext", () => {
  // The Expo template ships NSAllowsLocalNetworking = true.
  const TEMPLATE: Plist = {
    NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true },
  };

  function ats(profile: string | undefined, plist: Plist = TEMPLATE): Record<string, unknown> {
    return (applyLocalCleartextPolicy(plist, { EAS_BUILD_PROFILE: profile }) as Plist)
      .NSAppTransportSecurity as Record<string, unknown>;
  }

  it.each([undefined, "production", "preview"])(
    "turns local networking off and adds no cleartext exception for profile %s",
    (profile) => {
      const result = ats(profile);
      expect(result.NSAllowsLocalNetworking).toBe(false);
      expect(result.NSAllowsArbitraryLoads).toBe(false);
      expect(result).not.toHaveProperty("NSExceptionDomains");
    },
  );

  it.each(["local", "development"])(
    "exempts only the loopback dev hosts for profile %s",
    (profile) => {
      const result = ats(profile);
      expect(result.NSAllowsLocalNetworking).toBe(false);
      expect(Object.keys(result.NSExceptionDomains as object).sort()).toEqual([
        "127.0.0.1",
        "localhost",
      ]);
    },
  );

  it("drops a stale loopback exception from a release build and keeps other domains", () => {
    const result = ats("production", {
      NSAppTransportSecurity: {
        NSAllowsLocalNetworking: true,
        NSExceptionDomains: {
          localhost: { NSExceptionAllowsInsecureHTTPLoads: true },
          "keep.example": { NSExceptionAllowsInsecureHTTPLoads: false },
        },
      },
    });
    expect(result.NSExceptionDomains).toEqual({
      "keep.example": { NSExceptionAllowsInsecureHTTPLoads: false },
    });
  });

  it("is wired into the app config", () => {
    const entries = appJson.expo.plugins.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
    expect(entries).toContain("./plugins/withIosLocalCleartext");
  });
});

describe("iOS release entitlements and privacy manifest", () => {
  const ios = appJson.expo.ios as Record<string, unknown> & {
    privacyManifests?: {
      NSPrivacyTracking?: boolean;
      NSPrivacyTrackingDomains?: string[];
      NSPrivacyCollectedDataTypes?: unknown[];
      NSPrivacyAccessedAPITypes?: { NSPrivacyAccessedAPIType: string; NSPrivacyAccessedAPITypeReasons: string[] }[];
    };
  };

  function entitlementModsFor(options: Record<string, unknown>): unknown {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const plugin = require("expo-notifications/plugin/build/withNotifications");
    const withNotifications = plugin.default ?? plugin;
    const config = withNotifications({ name: "Ovumcy", slug: "ovumcy-app" }, options);
    return (config.mods?.ios as Record<string, unknown> | undefined)?.entitlements;
  }

  it("does not request the remote-push entitlement: the app only schedules local reminders", () => {
    const entry = appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === "expo-notifications") as
      | [string, Record<string, unknown>]
      | undefined;
    expect(entry?.[1].enableRemoteNotifications).toBe(false);
    expect(entitlementModsFor(entry?.[1] ?? {})).toBeUndefined();
  });

  it("control: the plugin's default options do register the push entitlement", () => {
    expect(entitlementModsFor({})).toBeDefined();
  });

  it("declares no tracking and the account ID, device ID and device label as the only collected data types", () => {
    const manifest = ios.privacyManifests;
    expect(manifest?.NSPrivacyTracking).toBe(false);
    expect(manifest?.NSPrivacyTrackingDomains ?? []).toEqual([]);
    // Apple counts data sent to the developer's server that the developer can read. The managed
    // cloud holds a server-generated account ID (no email); health data, backups and partner
    // projections reach it only as ciphertext, so no health or contact type is declared. Device
    // registration (POST /sync/devices) also sends a random install ID (device ID) and a
    // user-typed device label (other user content), both under the account session.
    const appFunctionality = {
      NSPrivacyCollectedDataTypeLinked: true,
      NSPrivacyCollectedDataTypeTracking: false,
      NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
    };
    expect(manifest?.NSPrivacyCollectedDataTypes).toEqual([
      { NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeUserID", ...appFunctionality },
      { NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeDeviceID", ...appFunctionality },
      { NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeOtherUserContent", ...appFunctionality },
    ]);
  });

  it("declares the required-reason API categories the native dependencies use, with approved reasons", () => {
    const declared = new Map(
      (ios.privacyManifests?.NSPrivacyAccessedAPITypes ?? []).map((t) => [
        t.NSPrivacyAccessedAPIType,
        t.NSPrivacyAccessedAPITypeReasons,
      ]),
    );
    expect(Object.fromEntries(declared)).toEqual({
      NSPrivacyAccessedAPICategoryFileTimestamp: ["C617.1"],
      NSPrivacyAccessedAPICategoryUserDefaults: ["CA92.1"],
      NSPrivacyAccessedAPICategorySystemBootTime: ["35F9.1"],
      NSPrivacyAccessedAPICategoryDiskSpace: ["E174.1"],
    });
  });

  it("covers every category that an installed dependency's own manifest declares", () => {
    const fs = jest.requireActual("fs") as typeof import("fs");
    const path = jest.requireActual("path") as typeof import("path");
    const resolveDir = (name: string) => path.dirname(require.resolve(`${name}/package.json`));
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    const found = new Set<string>();
    const scanned: string[] = [];
    for (const name of Object.keys(pkg.dependencies)) {
      for (const rel of ["ios/PrivacyInfo.xcprivacy", "React/Resources/PrivacyInfo.xcprivacy"]) {
        let file: string;
        try {
          file = path.join(resolveDir(name), rel);
        } catch {
          continue;
        }
        if (!fs.existsSync(file)) continue;
        scanned.push(file);
        const categories = fs.readFileSync(file, "utf8").match(/NSPrivacyAccessedAPICategory\w+/g) ?? [];
        // A manifest that yields no category means the pattern drifted from the file format.
        expect({ file, categories: categories.length > 0 }).toEqual({ file, categories: true });
        for (const category of categories) found.add(category);
      }
    }
    // The scan must find manifests and categories; a vacuous scan would pass any declaration.
    expect(scanned.length).toBeGreaterThan(0);
    expect(found.size).toBeGreaterThan(0);
    const declared = new Set(
      (ios.privacyManifests?.NSPrivacyAccessedAPITypes ?? []).map((t) => t.NSPrivacyAccessedAPIType),
    );
    for (const category of found) expect(declared).toContain(category);
  });
});
