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
  EXPORT_SUBDIRECTORY,
  PROVIDER_PATH_FILES,
  writeCacheOnlyProviderPaths,
} from "../../plugins/withAndroidCacheOnlyFileProviders";
import { EXPORT_CACHE_SUBDIRECTORY } from "../services/export-cache-directory";
import {
  REMOVED_COMPONENTS,
  applyStripPushComponents,
} from "../../plugins/withAndroidStripPushComponents";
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
  // The vendor launcher-badge permissions are declared by the ShortcutBadger
  // library expo-notifications bundles; the app never sets a badge count.
  const BADGE_PERMISSIONS = [
    "com.htc.launcher.permission.READ_SETTINGS",
    "com.htc.launcher.permission.UPDATE_SHORTCUT",
    "com.sonyericsson.home.permission.BROADCAST_BADGE",
    "com.sec.android.provider.badge.permission.READ",
    "com.sec.android.provider.badge.permission.WRITE",
    "com.huawei.android.launcher.permission.CHANGE_BADGE",
    "com.huawei.android.launcher.permission.READ_SETTINGS",
    "com.huawei.android.launcher.permission.WRITE_SETTINGS",
    "android.permission.READ_APP_BADGE",
    "com.oppo.launcher.permission.READ_SETTINGS",
    "com.oppo.launcher.permission.WRITE_SETTINGS",
    "me.everything.badger.permission.BADGE_COUNT_READ",
    "me.everything.badger.permission.BADGE_COUNT_WRITE",
    "com.sonymobile.home.permission.PROVIDER_INSERT_BADGE",
    "com.anddoes.launcher.permission.UPDATE_COUNT",
    "com.majeur.launcher.permission.UPDATE_BADGE",
  ];
  const UNUSED_PERMISSIONS = [
    "android.permission.READ_MEDIA_IMAGES",
    "android.permission.READ_MEDIA_VIDEO",
    "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "com.google.android.c2dm.permission.RECEIVE",
    ...BADGE_PERMISSIONS,
  ];

  // The complete release permission set and why each is requested. A permission
  // missing here fails the allowlist test below, so adding one is deliberate.
  // The list lives in a JSON file the release build also reads: it asserts the
  // MERGED release manifest (dependencies' AARs included) against the same set.
  const ALLOWED_PERMISSIONS: Record<string, string> = (
    JSON.parse(
      fs.readFileSync(
        path.join(
          __dirname,
          "../../scripts/gradle-verification/android-permission-allowlist.json",
        ),
        "utf8",
      ),
    ) as { allowed: Record<string, string> }
  ).allowed;

  // Permissions declared by the JS libraries' own Android manifests, read from
  // the installed packages, so a dependency bump that adds one is seen here.
  // Permissions merged in from AAR/Gradle dependencies are NOT visible here;
  // the release build checks the merged manifest (check-merged-permissions.mjs).
  function libraryDeclaredPermissions(): string[] {
    const modulesDir = path.join(__dirname, "../../node_modules");
    const names = new Set<string>();
    const scan = (dir: string) => {
      const manifest = path.join(dir, "android", "src", "main", "AndroidManifest.xml");
      if (!fs.existsSync(manifest)) return;
      for (const m of fs
        .readFileSync(manifest, "utf8")
        .matchAll(/<uses-permission[^>]*android:name="([^"]+)"/g)) {
        names.add(m[1] ?? "");
      }
    };
    for (const entry of fs.readdirSync(modulesDir)) {
      if (entry.startsWith("@")) {
        for (const inner of fs.readdirSync(path.join(modulesDir, entry))) {
          scan(path.join(modulesDir, entry, inner));
        }
      } else {
        scan(path.join(modulesDir, entry));
      }
    }
    return [...names];
  }

  it("requests nothing beyond the allowlist: every library and app permission is allowed or blocked", () => {
    const requested = new Set([
      ...libraryDeclaredPermissions(),
      ...(appJson.expo.android.permissions as string[]),
    ]);
    const unexpected = [...requested].filter(
      (permission) =>
        !(permission in ALLOWED_PERMISSIONS) && !blockedPermissions().includes(permission),
    );
    expect(unexpected).toEqual([]);
  });

  it("keeps the allowlist and the blocklist disjoint, and every allowed permission justified", () => {
    for (const [permission, reason] of Object.entries(ALLOWED_PERMISSIONS)) {
      expect(blockedPermissions()).not.toContain(permission);
      expect(reason.length).toBeGreaterThan(0);
    }
    expect(Object.keys(ALLOWED_PERMISSIONS)).toHaveLength(12);
  });

  it("blocks every launcher-badge permission", () => {
    for (const permission of BADGE_PERMISSIONS) {
      expect(blockedPermissions()).toContain(permission);
    }
  });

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

describe("Android push-messaging components", () => {
  type Entry = { $: Record<string, string> };
  type Manifest = {
    manifest: { $: Record<string, string>; application: Record<string, Entry[] | unknown>[] };
  };

  const templateManifest = (): Manifest => ({
    manifest: {
      $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
      application: [
        {
          $: { "android:name": ".MainApplication" },
          activity: [{ $: { "android:name": ".MainActivity" } }],
        },
      ],
    },
  });

  it("marks every Firebase messaging entry point for removal at manifest merge", () => {
    const result = applyStripPushComponents(templateManifest() as never) as unknown as Manifest;
    const application = result.manifest.application[0] ?? {};

    expect(result.manifest.$["xmlns:tools"]).toBe("http://schemas.android.com/tools");
    for (const [tag, names] of Object.entries(REMOVED_COMPONENTS)) {
      const entries = (application[tag] as Entry[]).map((entry) => entry.$);
      for (const name of names as string[]) {
        expect(entries).toContainEqual({ "android:name": name, "tools:node": "remove" });
      }
    }
  });

  it("removes the exported instance-id receiver, the Firebase init provider and the transport services", () => {
    expect(REMOVED_COMPONENTS.receiver).toContain("com.google.firebase.iid.FirebaseInstanceIdReceiver");
    expect(REMOVED_COMPONENTS.provider).toEqual(["com.google.firebase.provider.FirebaseInitProvider"]);
    expect(REMOVED_COMPONENTS.service).toEqual(
      expect.arrayContaining([
        "expo.modules.notifications.service.ExpoFirebaseMessagingService",
        "com.google.firebase.messaging.FirebaseMessagingService",
        "com.google.firebase.components.ComponentDiscoveryService",
      ]),
    );
  });

  it("never removes what local reminders need: the notification receiver, its forwarder activity and the app's own components", () => {
    const result = applyStripPushComponents(templateManifest() as never) as unknown as Manifest;
    const application = result.manifest.application[0] ?? {};
    const removed = Object.values(REMOVED_COMPONENTS).flat();

    expect(removed).not.toContain("expo.modules.notifications.service.NotificationsService");
    expect(removed).not.toContain("expo.modules.notifications.service.NotificationForwarderActivity");
    expect((application.activity as Entry[]).map((entry) => entry.$)).toEqual([
      { "android:name": ".MainActivity" },
    ]);
  });

  it("is idempotent and upgrades an existing entry instead of duplicating it", () => {
    const manifest = templateManifest();
    manifest.manifest.application[0] = {
      ...manifest.manifest.application[0],
      provider: [{ $: { "android:name": "com.google.firebase.provider.FirebaseInitProvider" } }],
    };
    const once = applyStripPushComponents(manifest as never);
    const twice = applyStripPushComponents(JSON.parse(JSON.stringify(once)));

    expect(twice).toEqual(once);
    const providers = (manifest.manifest.application[0]?.provider as Entry[]) ?? [];
    expect(providers).toEqual([
      {
        $: {
          "android:name": "com.google.firebase.provider.FirebaseInitProvider",
          "tools:node": "remove",
        },
      },
    ]);
  });

  it("is wired into the app config", () => {
    expect(pluginEntries()).toContain("./plugins/withAndroidStripPushComponents");
  });
});

describe("Android FileProvider paths", () => {
  it("overrides both library providers' path files with the cache directory alone", async () => {
    await writeCacheOnlyProviderPaths(projectRoot);

    expect([...PROVIDER_PATH_FILES].sort()).toEqual([
      "file_system_provider_paths",
      "sharing_provider_paths",
    ]);
    for (const name of PROVIDER_PATH_FILES) {
      const xml = readXml("main", name);
      const roots = [...xml.matchAll(/<([a-z-]+-path)\s/g)].map((m) => m[1]);
      expect(roots).toEqual(["cache-path"]);
      // Never the whole cache: `path="."` would let a content URI name any cache entry.
      expect(xml).toContain(`path="${EXPORT_CACHE_SUBDIRECTORY}/"`);
      expect(xml).not.toContain('path="."');
      expect(xml).not.toMatch(/external|files-path|root-path/);
    }
  });

  it("is wired into the app config", () => {
    expect(pluginEntries()).toContain("./plugins/withAndroidCacheOnlyFileProviders");
  });

  it("matches where exports are written: the exports subdirectory of the cache", () => {
    expect(EXPORT_SUBDIRECTORY).toBe(EXPORT_CACHE_SUBDIRECTORY);
    const delivery = fs.readFileSync(
      path.join(__dirname, "../services/export-delivery.native.ts"),
      "utf8",
    );
    expect(delivery).toMatch(
      /new File\(\s*Paths\.cache,\s*EXPORT_CACHE_SUBDIRECTORY,\s*artifact\.filename,?\s*\)/,
    );
  });

  it("has exactly one export writer: no other source file touches the cache directory", () => {
    const root = path.join(__dirname, "../..");
    const writers: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
          if (/Paths\.cache|cacheDirectory/.test(fs.readFileSync(full, "utf8"))) {
            writers.push(path.relative(root, full).replace(/\\/g, "/"));
          }
        }
      }
    };
    walk(path.join(root, "src"));
    walk(path.join(root, "app"));
    // The delivery writer and the cleanup that removes what it wrote (with its typings).
    expect(writers.sort()).toEqual([
      "src/services/export-artifact-cleanup.d.ts",
      "src/services/export-artifact-cleanup.native.ts",
      "src/services/export-delivery.native.ts",
    ]);
  });
});

describe("Android minimum SDK", () => {
  it("pins minSdkVersion 24 in the build properties, so a change is deliberate", () => {
    const entry = appJson.expo.plugins.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === "expo-build-properties",
    ) as [string, { android: { minSdkVersion?: number } }] | undefined;
    expect(entry?.[1].android.minSdkVersion).toBe(24);
  });
});
