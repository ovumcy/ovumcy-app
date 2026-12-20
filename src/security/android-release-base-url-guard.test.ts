import { spawnSync } from "child_process";
import path from "path";

import appJson from "../../app.json";
import { addReleaseBaseUrlGuard } from "../../plugins/withAndroidReleaseBaseUrlGuard";

// SF-0019: the base-URL guard also runs on a local Gradle release build, where no
// EAS build profile is set and "unset" must not read as "exempt".

const repoRoot = path.resolve(__dirname, "..", "..");

const PREBUILT_APP_BUILD_GRADLE = `android {
    defaultConfig {
        minSdkVersion rootProject.ext.minSdkVersion
    }
}

dependencies {
    implementation("com.facebook.react:react-android")
}
`;

const SYNC_VAR = "EXPO_PUBLIC_OVUMCY_SYNC_BASE_URL";
const MANAGED_VAR = "EXPO_PUBLIC_OVUMCY_MANAGED_BASE_URL";

function runGuard(mode: string, env: Record<string, string>) {
  const clean: NodeJS.ProcessEnv = { ...process.env };
  delete clean.EAS_BUILD_PROFILE;
  delete clean[SYNC_VAR];
  delete clean[MANAGED_VAR];
  return spawnSync(process.execPath, ["scripts/verify-base-urls.mjs", mode], {
    cwd: repoRoot,
    env: { ...clean, ...env },
    encoding: "utf8",
  });
}

describe("Android release base-URL guard plugin (SF-0019)", () => {
  it("hooks the guard into the release variant's pre-build task, once", () => {
    const once = addReleaseBaseUrlGuard(PREBUILT_APP_BUILD_GRADLE);
    expect(once.startsWith(PREBUILT_APP_BUILD_GRADLE)).toBe(true);
    expect(once).toContain(
      "commandLine 'node', 'scripts/verify-base-urls.mjs', '--gradle-release'",
    );
    expect(once).toContain("task.name == 'preReleaseBuild'");
    expect(once).toContain(
      "task.dependsOn tasks.named('verifyReleaseBaseUrls')",
    );
    expect(addReleaseBaseUrlGuard(once)).toBe(once);
  });

  it("does not attach the guard to the debug variant", () => {
    const patched = addReleaseBaseUrlGuard(PREBUILT_APP_BUILD_GRADLE);
    expect(patched).not.toContain("preDebugBuild");
  });

  it("is wired into the app config", () => {
    const entries = appJson.expo.plugins.map((entry) =>
      Array.isArray(entry) ? entry[0] : entry,
    );
    expect(entries).toContain("./plugins/withAndroidReleaseBaseUrlGuard");
  });
});

describe("verify-base-urls --gradle-release (SF-0019)", () => {
  it("fails with no build profile and a sync override on a non-canonical host", () => {
    const result = runGuard("--gradle-release", {
      [SYNC_VAR]: "http://127.0.0.1:8080",
    });
    expect(result.status).toBe(1);
    expect(result.stderr + result.stdout).toContain("127.0.0.1:8080");
  });

  it("fails with no build profile and a managed override on a non-canonical host", () => {
    const result = runGuard("--gradle-release", {
      [MANAGED_VAR]: "http://127.0.0.1:8090",
    });
    expect(result.status).toBe(1);
  });

  it("fails for the production and preview profiles", () => {
    for (const profile of ["production", "preview"]) {
      const result = runGuard("--gradle-release", {
        EAS_BUILD_PROFILE: profile,
        [SYNC_VAR]: "http://127.0.0.1:8080",
      });
      expect(result.status).toBe(1);
    }
  });

  it("passes with no build profile and the canonical defaults", () => {
    expect(runGuard("--gradle-release", {}).status).toBe(0);
  });

  it("still skips the development and local profiles, which point at loopback by design", () => {
    expect(
      runGuard("--gradle-release", {
        EAS_BUILD_PROFILE: "development",
        [SYNC_VAR]: "http://127.0.0.1:8080",
      }).status,
    ).toBe(0);
    expect(
      runGuard("--gradle-release", {
        EAS_BUILD_PROFILE: "local",
        [SYNC_VAR]: "http://10.0.2.2:8080",
      }).status,
    ).toBe(0);
  });

  it("leaves the EAS hook unchanged: an unset profile is still skipped there", () => {
    const result = runGuard("--eas-hook", {
      [SYNC_VAR]: "http://127.0.0.1:8080",
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("skipped");
  });

  it("passes its own decision-table self-test", () => {
    expect(runGuard("--self-test", {}).status).toBe(0);
  });
});
