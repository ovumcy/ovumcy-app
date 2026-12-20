import { spawnSync } from "child_process";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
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

const scriptPath = path.join(repoRoot, "scripts", "verify-base-urls.mjs");

const tempRoots: string[] = [];

// A fresh project root holding the given dotenv files. The guard reads dotenv
// files from its working directory, so a developer's real .env.local in the
// repo root must never reach a case.
function makeProjectRoot(files: Record<string, string> = {}): string {
  const root = mkdtempSync(path.join(tmpdir(), "base-url-guard-"));
  tempRoots.push(root);
  for (const [name, contents] of Object.entries(files)) {
    writeFileSync(path.join(root, name), contents);
  }
  return root;
}

afterAll(() => {
  for (const root of tempRoots) {
    rmSync(root, { recursive: true, force: true });
  }
});

function runGuard(
  mode: string,
  env: Record<string, string>,
  files: Record<string, string> = {},
) {
  const clean: NodeJS.ProcessEnv = { ...process.env };
  delete clean.EAS_BUILD_PROFILE;
  delete clean.EXPO_NO_DOTENV;
  delete clean[SYNC_VAR];
  delete clean[MANAGED_VAR];
  return spawnSync(process.execPath, [scriptPath, mode], {
    cwd: makeProjectRoot(files),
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
    // The guard reads dotenv files from its working directory, so the task must
    // run from the project root, where the bundler loads them from.
    expect(once).toContain("workingDir rootProject.projectDir.parentFile");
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

// A plain `./gradlew assembleRelease` bundles the JS through `expo export:embed`,
// which loads the project's dotenv files itself, so the guard must evaluate the
// values as the bundler will see them and not only the ambient environment.
describe("verify-base-urls --gradle-release dotenv files (SF-0019)", () => {
  const localhostSync = "http://127.0.0.1:8080";
  const localhostManaged = "http://127.0.0.1:8090";

  it.each([
    [".env.local", SYNC_VAR, localhostSync, "127.0.0.1:8080"],
    [".env.local", MANAGED_VAR, localhostManaged, "127.0.0.1:8090"],
    [".env.production.local", SYNC_VAR, localhostSync, "127.0.0.1:8080"],
    [".env.production", MANAGED_VAR, localhostManaged, "127.0.0.1:8090"],
    [".env", SYNC_VAR, localhostSync, "127.0.0.1:8080"],
  ])(
    "fails when %s sets %s to a non-canonical host, naming the file",
    (file, variable, value, host) => {
      const result = runGuard(
        "--gradle-release",
        {},
        { [file]: `${variable}=${value}\n` },
      );
      const output = result.stderr + result.stdout;
      expect(result.status).toBe(1);
      expect(output).toContain(variable);
      expect(output).toContain(`(host: ${host}, from ${file})`);
    },
  );

  it("echoes no more than the host of a dotenv value", () => {
    const result = runGuard(
      "--gradle-release",
      {},
      {
        ".env.local": `${SYNC_VAR}=http://user:hunter2@127.0.0.1:8080/secret-path?token=abc\n`,
      },
    );
    const output = result.stderr + result.stdout;
    expect(result.status).toBe(1);
    expect(output).toContain("(host: 127.0.0.1:8080, from .env.local)");
    for (const leaked of ["hunter2", "secret-path", "token=abc", "http://"]) {
      expect(output).not.toContain(leaked);
    }
  });

  it("follows the bundler's file precedence: .env.production.local over .env.local", () => {
    const canonicalWins = runGuard(
      "--gradle-release",
      {},
      {
        ".env.production.local": `${SYNC_VAR}=https://sync.ovumcy.cloud\n`,
        ".env.local": `${SYNC_VAR}=${localhostSync}\n`,
      },
    );
    expect(canonicalWins.status).toBe(0);
    const localhostWins = runGuard(
      "--gradle-release",
      {},
      {
        ".env.production.local": `${SYNC_VAR}=${localhostSync}\n`,
        ".env.local": `${SYNC_VAR}=https://sync.ovumcy.cloud\n`,
      },
    );
    expect(localhostWins.status).toBe(1);
    expect(localhostWins.stderr + localhostWins.stdout).toContain(
      "from .env.production.local",
    );
  });

  it("lets a defined ambient value win over a dotenv file, as the bundler does", () => {
    const files = { ".env.local": `${SYNC_VAR}=${localhostSync}\n` };
    expect(
      runGuard(
        "--gradle-release",
        { [SYNC_VAR]: "https://sync.ovumcy.cloud" },
        files,
      ).status,
    ).toBe(0);
    expect(runGuard("--gradle-release", { [SYNC_VAR]: "" }, files).status).toBe(
      0,
    );
    expect(
      runGuard(
        "--gradle-release",
        { [SYNC_VAR]: localhostSync },
        { ".env.local": `${SYNC_VAR}=https://sync.ovumcy.cloud\n` },
      ).status,
    ).toBe(1);
  });

  it("ignores dotenv files the bundler does not load for a production bundle", () => {
    const result = runGuard(
      "--gradle-release",
      {},
      {
        ".env.development": `${SYNC_VAR}=${localhostSync}\n`,
        ".env.development.local": `${SYNC_VAR}=${localhostSync}\n`,
      },
    );
    expect(result.status).toBe(0);
  });

  it("honours EXPO_NO_DOTENV, under which the bundler loads no dotenv files", () => {
    const result = runGuard(
      "--gradle-release",
      { EXPO_NO_DOTENV: "1" },
      { ".env.local": `${SYNC_VAR}=${localhostSync}\n` },
    );
    expect(result.status).toBe(0);
  });

  it("still skips the development and local profiles despite a loopback dotenv value", () => {
    const files = { ".env.local": `${SYNC_VAR}=${localhostSync}\n` };
    for (const profile of ["development", "local"]) {
      expect(
        runGuard("--gradle-release", { EAS_BUILD_PROFILE: profile }, files)
          .status,
      ).toBe(0);
    }
  });

  it("keeps the dependency-free --production and --eas-hook paths ambient-only", () => {
    const files = { ".env.local": `${SYNC_VAR}=${localhostSync}\n` };
    expect(runGuard("--production", {}, files).status).toBe(0);
    expect(
      runGuard("--eas-hook", { EAS_BUILD_PROFILE: "production" }, files).status,
    ).toBe(0);
  });
});
