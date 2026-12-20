import { AndroidConfig } from "expo/config-plugins";
import fs from "fs";
import os from "os";
import path from "path";

import appJson from "../../app.json";
import {
  addConscryptDependency,
  CONSCRYPT_VERSION,
  installConscryptProvider,
} from "../../plugins/withAndroidConscryptProvider";
import { setDependenciesInfo } from "../../plugins/withAndroidDependenciesInfo";
import withAndroidFilterObscuredTouches, {
  installObscuredTouchFilter,
  setObscuredTouchFilterThemeItem,
} from "../../plugins/withAndroidFilterObscuredTouches";
import {
  BACKUP_DOMAINS,
  applyBackupRulesToManifest,
  writeBackupRules,
} from "../../plugins/withAndroidExcludeDataFromBackup";
import {
  ANDROID_PIN_SET_VALIDITY_DAYS,
  MANAGED_PINNED_HOSTS,
  MANAGED_ROOT_PINS,
} from "../../plugins/managed-cert-pins";
import {
  pinSetExpiration,
  writeNetworkSecurityConfigs,
} from "../../plugins/withAndroidNetworkSecurityConfig";
import {
  copyVerificationMetadata,
  pinWrapperDistribution,
} from "../../plugins/withGradleDependencyVerification";
import {
  MANAGED_CLOUD_AUTH_BASE_URL,
  MANAGED_SYNC_BASE_URL,
} from "../sync/sync-contract";

const DEV_HOSTS = ["10.0.2.2", "127.0.0.1", "localhost"];

// An independent copy of the pin table in docs/sync-trust-model.md, so a change
// to the shared pin module is a visible test change, never a silent one.
const MANAGED_HOSTS = ["managed.ovumcy.cloud", "sync.ovumcy.cloud"];
const ISRG_ROOT_PINS = [
  "C5+lpZ7tcVwmwQIMcRtPbsQtWLABXhQzejna0wHFr8M=", // ISRG Root X1
  "diGVwiVYbubAI3RW4hB9xU8e/CH2GnkuvVFZE8zmgzI=", // ISRG Root X2
  "fk6IOKit1ild5647BH06ujSIq5XbCgqlbYl6ANhhi88=", // ISRG Root YR
  "sCkq5UWXjg+7mKu9lMhhYF5bGLsy7VI/UNW3tccdR7w=", // ISRG Root YE
];

let projectRoot: string;

beforeEach(() => {
  projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ovumcy-android-"));
});

afterEach(() => {
  fs.rmSync(projectRoot, { recursive: true, force: true });
});

function readXml(sourceSet: string, name: string): string {
  return fs.readFileSync(
    path.join(projectRoot, "app", "src", sourceSet, "res", "xml", `${name}.xml`),
    "utf8",
  );
}

function pluginEntries(): unknown[] {
  return appJson.expo.plugins.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
}

describe("Android network security config", () => {
  it.each([undefined, "production", "preview", "development"])(
    "ships no cleartext exception in the main config for EAS profile %s",
    async (profile) => {
      await writeNetworkSecurityConfigs(projectRoot, { EAS_BUILD_PROFILE: profile });

      const main = readXml("main", "network_security_config");
      expect(main).toContain('<base-config cleartextTrafficPermitted="false" />');
      expect(main).not.toContain('cleartextTrafficPermitted="true"');
      for (const host of DEV_HOSTS) {
        expect(main).not.toContain(host);
      }
    },
  );

  it("exempts only the emulator-host/loopback dev addresses in the debug variant and the local profile", async () => {
    await writeNetworkSecurityConfigs(projectRoot, { EAS_BUILD_PROFILE: "local" });

    for (const sourceSet of ["main", "debug"]) {
      const xml = readXml(sourceSet, "network_security_config");
      expect(xml).toContain('<base-config cleartextTrafficPermitted="false" />');
      const cleartextConfigs = [
        ...xml.matchAll(/<domain-config cleartextTrafficPermitted="true">([\s\S]*?)<\/domain-config>/g),
      ];
      expect(cleartextConfigs).toHaveLength(1);
      const domains = [
        ...(cleartextConfigs[0]?.[1] ?? "").matchAll(/<domain [^>]*>([^<]+)<\/domain>/g),
      ].map((m) => m[1]);
      expect(domains).toEqual(DEV_HOSTS);
      expect(xml).not.toContain('includeSubdomains="true"');
    }
  });

  it("is wired into the app config", () => {
    expect(pluginEntries()).toContain("./plugins/withAndroidNetworkSecurityConfig");
  });
});

describe("Android managed-host root pinning", () => {
  // A fixed build clock: 2026-11-28T23:30Z plus 365 days is 2027-11-28 in UTC.
  const BUILD_DATE = new Date("2026-11-28T23:30:00Z");
  const EXPECTED_EXPIRATION = "2027-11-28";

  function pinnedDomainConfigs(xml: string): { host: string; expiration: string; pins: string[] }[] {
    return [...xml.matchAll(/<domain-config>([\s\S]*?)<\/domain-config>/g)].map(([, body = ""]) => ({
      host: /<domain includeSubdomains="false">([^<]+)<\/domain>/.exec(body)?.[1] ?? "",
      expiration: /<pin-set expiration="([^"]+)">/.exec(body)?.[1] ?? "",
      pins: [...body.matchAll(/<pin digest="SHA-256">([^<]+)<\/pin>/g)].map((m) => m[1] ?? ""),
    }));
  }

  it.each([
    ["main", undefined],
    ["main", "production"],
    ["main", "local"],
    ["debug", "production"],
  ])(
    "pins both managed hosts to exactly the four ISRG root keys in the %s config (EAS profile %s)",
    async (sourceSet, profile) => {
      await writeNetworkSecurityConfigs(projectRoot, { EAS_BUILD_PROFILE: profile }, BUILD_DATE);

      const xml = readXml(sourceSet, "network_security_config");
      const configs = pinnedDomainConfigs(xml);
      expect(configs.map((c) => c.host)).toEqual(MANAGED_HOSTS);
      for (const config of configs) {
        expect(config.pins).toEqual(ISRG_ROOT_PINS);
        expect(config.expiration).toBe(EXPECTED_EXPIRATION);
      }
      // Every pin in the file is one of the roots: no leaf or intermediate pin anywhere.
      const allPins = [...xml.matchAll(/<pin digest="SHA-256">([^<]+)<\/pin>/g)].map((m) => m[1]);
      expect(allPins).toHaveLength(MANAGED_HOSTS.length * ISRG_ROOT_PINS.length);
      expect(new Set(allPins)).toEqual(new Set(ISRG_ROOT_PINS));
      expect(xml).toContain('<base-config cleartextTrafficPermitted="false" />');
    },
  );

  it("keeps the release main config free of cleartext with pinning added", async () => {
    await writeNetworkSecurityConfigs(projectRoot, { EAS_BUILD_PROFILE: "production" }, BUILD_DATE);

    const main = readXml("main", "network_security_config");
    expect(main).not.toContain('cleartextTrafficPermitted="true"');
    for (const host of DEV_HOSTS) {
      expect(main).not.toContain(host);
    }
  });

  it("sets the pin-set expiration to the UTC build date plus 365 days", () => {
    expect(pinSetExpiration(BUILD_DATE)).toBe(EXPECTED_EXPIRATION);
    expect(pinSetExpiration(new Date("2027-03-01T00:00:00Z"))).toBe("2028-02-29");
  });

  it("fails the prebuild on an invalid build date instead of writing a malformed expiration", async () => {
    expect(() => pinSetExpiration(new Date("not a date"))).toThrow(/valid build date/);
    await expect(
      writeNetworkSecurityConfigs(projectRoot, {}, new Date(Number.NaN)),
    ).rejects.toThrow(/valid build date/);
  });

  it("holds the documented hosts and root pins in the shared pin module", () => {
    expect([...MANAGED_PINNED_HOSTS]).toEqual(MANAGED_HOSTS);
    expect(MANAGED_ROOT_PINS.map((pin: { spkiSha256: string }) => pin.spkiSha256)).toEqual(
      ISRG_ROOT_PINS,
    );
    expect(ANDROID_PIN_SET_VALIDITY_DAYS).toBe(365);
  });

  it("pins every host the managed clients connect to by default", () => {
    for (const baseURL of [MANAGED_SYNC_BASE_URL, MANAGED_CLOUD_AUTH_BASE_URL]) {
      expect(MANAGED_PINNED_HOSTS).toContain(new URL(baseURL).hostname);
    }
  });
});

describe("Android backup and device-to-device transfer exclusion", () => {
  it("excludes every backup domain from cloud backup and device-to-device transfer", async () => {
    await writeBackupRules(projectRoot);

    const rules = readXml("main", "ovumcy_data_extraction_rules");
    const channels = [...rules.matchAll(/<(cloud-backup|device-transfer)>([\s\S]*?)<\/\1>/g)];
    expect(channels.map((m) => m[1])).toEqual(["cloud-backup", "device-transfer"]);
    for (const [, , body] of channels) {
      expect(body).not.toContain("<include");
      for (const domain of BACKUP_DOMAINS) {
        expect(body).toContain(`<exclude domain="${domain}" path="." />`);
      }
    }

    const legacy = readXml("main", "ovumcy_full_backup_content");
    expect(legacy).not.toContain("<include");
    for (const domain of BACKUP_DOMAINS) {
      expect(legacy).toContain(`<exclude domain="${domain}" path="." />`);
    }
  });

  it("points the manifest at its own rules, replacing expo-secure-store's partial ones", () => {
    const manifest = {
      manifest: {
        $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
        application: [
          {
            $: {
              "android:name": ".MainApplication",
              "android:dataExtractionRules": "@xml/secure_store_data_extraction_rules",
              "android:fullBackupContent": "@xml/secure_store_backup_rules",
            },
          },
        ],
      },
    };

    const result = applyBackupRulesToManifest(manifest as never) as typeof manifest;

    const attrs = result.manifest.application[0]?.$;
    expect(attrs?.["android:dataExtractionRules"]).toBe("@xml/ovumcy_data_extraction_rules");
    expect(attrs?.["android:fullBackupContent"]).toBe("@xml/ovumcy_full_backup_content");
  });

  it("keeps allowBackup off, the exclusion plugin wired, and expo-secure-store's own backup rules disabled", () => {
    expect(appJson.expo.android.allowBackup).toBe(false);
    expect(pluginEntries()).toContain("./plugins/withAndroidExcludeDataFromBackup");
    expect(appJson.expo.plugins).toContainEqual([
      "expo-secure-store",
      { configureAndroidBackup: false },
    ]);
  });
});

describe("Android release permissions", () => {
  // Declared by library manifests or the prebuild template, used by no code path:
  // expo-screen-capture's pre-Android-14 screenshot listener, expo-file-system's
  // legacy external storage, the template's overlay permission, and FCM receive
  // (reminders are local notifications only).
  const UNUSED_PERMISSIONS = [
    "android.permission.READ_MEDIA_IMAGES",
    "android.permission.READ_MEDIA_VIDEO",
    "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "com.google.android.c2dm.permission.RECEIVE",
  ];

  function blockedPermissions(): string[] {
    return (appJson.expo.android as { blockedPermissions?: string[] }).blockedPermissions ?? [];
  }

  it("blocks every unused library permission from the merged manifest", () => {
    expect([...blockedPermissions()].sort()).toEqual([...UNUSED_PERMISSIONS].sort());
  });

  it("keeps DETECT_SCREEN_CAPTURE, which the FLAG_SECURE module needs to start on Android 14+", () => {
    // expo-screen-capture registers Activity.registerScreenCaptureCallback in its
    // module OnCreate on API 34+; without this permission that call throws and
    // the module that sets FLAG_SECURE fails to initialise.
    expect(blockedPermissions()).not.toContain("android.permission.DETECT_SCREEN_CAPTURE");
  });

  it("marks each blocked permission for removal at manifest merge, leaving billing requested", () => {
    const manifest = {
      manifest: {
        $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
        "uses-permission": [
          { $: { "android:name": "com.android.vending.BILLING" } },
          { $: { "android:name": "android.permission.SYSTEM_ALERT_WINDOW" } },
        ],
      },
    };

    const result = AndroidConfig.Permissions.addBlockedPermissions(
      manifest as never,
      blockedPermissions(),
    ) as unknown as { manifest: { "uses-permission": { $: Record<string, string> }[] } };

    const entries = result.manifest["uses-permission"].map((entry) => entry.$);
    for (const permission of UNUSED_PERMISSIONS) {
      expect(entries).toContainEqual({ "android:name": permission, "tools:node": "remove" });
    }
    expect(entries).toContainEqual({ "android:name": "com.android.vending.BILLING" });
    expect(appJson.expo.android.permissions).toEqual(["com.android.vending.BILLING"]);
  });
});

// The MainApplication.kt and app/build.gradle shapes `expo prebuild` writes
// for this SDK (captured 2026-12-10), trimmed to the parts the plugin edits.
const PREBUILT_MAIN_APPLICATION = `package com.ovumcy

import android.app.Application
import android.content.res.Configuration

import expo.modules.ApplicationLifecycleDispatcher

class MainApplication : Application(), ReactApplication {

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }
}
`;

const PREBUILT_APP_BUILD_GRADLE = `android {
    defaultConfig {
        minSdkVersion rootProject.ext.minSdkVersion
    }
}

dependencies {
    // The version of react-native is set by the React Native Gradle Plugin
    implementation("com.facebook.react:react-android")
}
`;

describe("Android bundled Conscrypt provider", () => {
  it("adds the pinned conscrypt-android dependency once", () => {
    const once = addConscryptDependency(PREBUILT_APP_BUILD_GRADLE);
    expect(once).toContain(
      `implementation("org.conscrypt:conscrypt-android:${CONSCRYPT_VERSION}")`,
    );
    expect(CONSCRYPT_VERSION).toBe("2.10.0");
    expect(addConscryptDependency(once)).toBe(once);
  });

  it("replaces an older conscrypt-android version a reused android tree still carries", () => {
    const stale = PREBUILT_APP_BUILD_GRADLE.replace(
      "dependencies {\n",
      'dependencies {\n    implementation "org.conscrypt:conscrypt-android:2.5.2"\n',
    );
    const bumped = addConscryptDependency(stale);

    expect(bumped).not.toContain("2.5.2");
    expect(bumped.match(/conscrypt-android/g)).toHaveLength(1);
    expect(bumped).toContain(`conscrypt-android:${CONSCRYPT_VERSION}`);
    expect(() =>
      addConscryptDependency(
        `${PREBUILT_APP_BUILD_GRADLE}\n// org.conscrypt:conscrypt-android via a catalog\n`,
      ),
    ).toThrow("unrecognized conscrypt-android dependency");
  });

  it("installs Conscrypt first, without its own trust manager, before anything else in onCreate", () => {
    const source = installConscryptProvider(PREBUILT_MAIN_APPLICATION, "kt");

    expect(source).toContain("import java.security.Security");
    expect(source).toContain("import org.conscrypt.Conscrypt");
    expect(source).toContain(
      "Conscrypt.newProviderBuilder().provideTrustManager(false).build(),\n      1,\n    )",
    );
    const onCreate = source.indexOf("override fun onCreate()");
    const install = source.indexOf("Security.insertProviderAt(");
    expect(install).toBeGreaterThan(onCreate);
    expect(install).toBeLessThan(source.indexOf("super.onCreate()"));
    expect(source).toContain("if (conscryptPosition != 1) {");
    expect(installConscryptProvider(source, "kt")).toBe(source);
  });

  it("runs the negotiated-group probe only in debug builds", () => {
    const source = installConscryptProvider(PREBUILT_MAIN_APPLICATION, "kt");
    const probe = source.indexOf("socket.startHandshake()");
    const debugGuard = source.indexOf("if (BuildConfig.DEBUG) {");

    expect(debugGuard).toBeGreaterThan(-1);
    expect(probe).toBeGreaterThan(debugGuard);
    expect(source).toContain("Conscrypt.getGroupName(socket)");
  });

  it("fails the prebuild instead of skipping the provider when the template changed", () => {
    expect(() => addConscryptDependency("android {}\n")).toThrow(
      "no top-level dependencies block",
    );
    expect(() =>
      installConscryptProvider("package com.ovumcy\n\nclass MainApplication\n", "kt"),
    ).toThrow("no onCreate()");
    expect(() => installConscryptProvider(PREBUILT_MAIN_APPLICATION, "java")).toThrow(
      "Kotlin only",
    );
  });

  it("is wired into the app config", () => {
    expect(pluginEntries()).toContain("./plugins/withAndroidConscryptProvider");
  });
});

describe("Android Gradle dependency verification", () => {
  const metadata = fs.readFileSync(
    path.join(__dirname, "../../plugins/gradle/verification-metadata.xml"),
    "utf8",
  );

  it("is wired into the app config", () => {
    expect(pluginEntries()).toContain("./plugins/withGradleDependencyVerification");
  });

  it("verifies metadata as well as artifacts, by sha256 only", () => {
    expect(metadata).toContain("<verify-metadata>true</verify-metadata>");
    expect(metadata).not.toMatch(/<(md5|sha1|sha512)\s/);
  });

  it("covers the Linux aapt2 that EAS resolves and the bundled Conscrypt", () => {
    expect(metadata).toMatch(/<artifact name="aapt2-[^"]+-linux\.jar">/);
    expect(metadata).toContain(
      `<component group="org.conscrypt" name="conscrypt-android" version="${CONSCRYPT_VERSION}">`,
    );
  });

  it("copies the committed file into the generated android/gradle directory", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gradle-verification-"));
    try {
      await copyVerificationMetadata(path.join(__dirname, "../.."), root);
      expect(fs.readFileSync(path.join(root, "gradle", "verification-metadata.xml"), "utf8")).toBe(
        metadata,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("pins the Gradle distribution of the Expo template by sha256", () => {
    const template = [
      "distributionBase=GRADLE_USER_HOME",
      "distributionUrl=https\\://services.gradle.org/distributions/gradle-9.4.1-bin.zip",
      "validateDistributionUrl=true",
    ].join("\n");
    const pinned = pinWrapperDistribution(template);
    expect(pinned).toMatch(/^distributionSha256Sum=[0-9a-f]{64}$/m);
    expect(pinWrapperDistribution(pinned)).toBe(pinned);
    expect(pinWrapperDistribution(`${template}\ndistributionSha256Sum=00\n`)).toBe(pinned);
  });

  it("refuses a Gradle distribution with no pinned checksum", () => {
    expect(() =>
      pinWrapperDistribution(
        "distributionUrl=https\\://services.gradle.org/distributions/gradle-9.9.9-bin.zip\n",
      ),
    ).toThrow(/no pinned sha256 for the Gradle distribution/);
    expect(() => pinWrapperDistribution("distributionBase=GRADLE_USER_HOME\n")).toThrow(
      /\(none\)/,
    );
  });
});

describe("Android dependency report placement", () => {
  it("keeps the dependency report out of the APK and in the App Bundle, once", () => {
    const once = setDependenciesInfo(PREBUILT_APP_BUILD_GRADLE);
    expect(once.startsWith(PREBUILT_APP_BUILD_GRADLE)).toBe(true);
    expect(once).toMatch(
      /android \{\n {4}dependenciesInfo \{\n {8}includeInApk = false\n {8}includeInBundle = true\n {4}\}\n\}\n$/,
    );
    expect(setDependenciesInfo(once)).toBe(once);
  });

  it("fails the prebuild when the template already configures dependenciesInfo", () => {
    expect(() =>
      setDependenciesInfo(
        `${PREBUILT_APP_BUILD_GRADLE}android { dependenciesInfo { includeInApk = true } }\n`,
      ),
    ).toThrow("already configures dependenciesInfo");
  });

  it("is wired into the app config", () => {
    expect(pluginEntries()).toContain("./plugins/withAndroidDependenciesInfo");
  });
});

const PREBUILT_MAIN_ACTIVITY = `package com.ovumcy

import android.os.Bundle
import com.facebook.react.ReactActivity

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    setTheme(R.style.AppTheme);
    super.onCreate(null)
  }
}
`;

describe("Android obscured-touch filter (SF-0020)", () => {
  it("sets the filter on the decor view right after super.onCreate, once", () => {
    const once = installObscuredTouchFilter(PREBUILT_MAIN_ACTIVITY, "kt");
    expect(once).toContain(
      "    super.onCreate(null)\n    // ovumcy-filter-obscured-touches\n    window.decorView.filterTouchesWhenObscured = true\n  }",
    );
    expect(once.indexOf("setTheme")).toBeLessThan(once.indexOf("super.onCreate"));
    expect(installObscuredTouchFilter(once, "kt")).toBe(once);
  });

  it("fails the prebuild on a non-Kotlin activity or one without super.onCreate", () => {
    expect(() => installObscuredTouchFilter(PREBUILT_MAIN_ACTIVITY, "java")).toThrow(
      "not supported",
    );
    expect(() =>
      installObscuredTouchFilter("package com.ovumcy\nclass MainActivity\n", "kt"),
    ).toThrow("no super.onCreate");
  });

  it("sets the filter in the app theme, so views of modal windows carry it too", () => {
    const styles = setObscuredTouchFilterThemeItem({
      resources: {
        style: [
          {
            $: { name: "AppTheme", parent: "Theme.AppCompat.DayNight.NoActionBar" },
            item: [
              { $: { name: "android:textColor" }, _: "@android:color/black" },
              { $: { name: "android:filterTouchesWhenObscured" }, _: "false" },
            ],
          },
        ],
      },
    });
    const appTheme = styles.resources.style?.find(
      (group) => group.$.name === "AppTheme",
    );
    const filterItems = appTheme?.item.filter(
      (item) => item.$.name === "android:filterTouchesWhenObscured",
    );

    expect(filterItems).toEqual([
      { $: { name: "android:filterTouchesWhenObscured" }, _: "true" },
    ]);
    expect(appTheme?.item).toContainEqual({
      $: { name: "android:textColor" },
      _: "@android:color/black",
    });
  });

  it("registers both the theme item and the activity flag at prebuild", () => {
    const config = withAndroidFilterObscuredTouches({
      name: "ovumcy",
      slug: "ovumcy",
    }) as unknown as { mods?: { android?: Record<string, unknown> } };

    expect(typeof config.mods?.android?.styles).toBe("function");
    expect(typeof config.mods?.android?.mainActivity).toBe("function");
  });

  it("runs the theme step when the styles mod is applied", async () => {
    const config = withAndroidFilterObscuredTouches({
      name: "ovumcy",
      slug: "ovumcy",
    }) as unknown as {
      mods: {
        android: {
          styles: (input: Record<string, unknown>) => Promise<{
            modResults: {
              resources: {
                style?: { $: { name: string }; item: { $: { name: string }; _: string }[] }[];
              };
            };
          }>;
        };
      };
    };

    const result = await config.mods.android.styles({
      modRequest: { introspect: true, projectRoot: "." },
      modResults: {
        resources: {
          style: [
            {
              $: { name: "AppTheme", parent: "Theme.AppCompat.DayNight.NoActionBar" },
              item: [],
            },
          ],
        },
      },
      name: "ovumcy",
      slug: "ovumcy",
    });
    const appTheme = result.modResults.resources.style?.find(
      (group) => group.$.name === "AppTheme",
    );

    expect(appTheme?.item).toContainEqual({
      $: { name: "android:filterTouchesWhenObscured" },
      _: "true",
    });
  });

  it("is wired into the app config", () => {
    expect(pluginEntries()).toContain("./plugins/withAndroidFilterObscuredTouches");
  });
});
