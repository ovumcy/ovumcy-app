import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Release guard: a production artifact must never ship a non-canonical sync /
 * managed-cloud base URL (see the release-guard note in `SECURITY.md` and
 * `resolvePublicBaseURL()` in `src/sync/sync-contract.ts`).
 *
 * `decideBaseURL()` below is PINNED to `resolvePublicBaseURL()` in
 * `src/sync/sync-contract.ts` and must stay in sync with it: an env var wins
 * only when it is set to a non-blank (post-trim) string; unset or blank falls
 * back to the embedded canonical default. This script deliberately
 * re-implements that tiny check instead of importing the TypeScript module so
 * it runs under plain `node` with no dependencies (it is an
 * `eas-build-pre-install` hook, which executes before `npm install` on EAS
 * build workers).
 *
 * Unlike the entitlement-pubkey guard (which accepts any well-formed
 * production key map), each base URL has exactly one correct production
 * value: the canonical `https://sync.ovumcy.cloud` / `https://managed.ovumcy.cloud`
 * hosts. Anything else is rejected outright — most commonly a developer's
 * `.env.local` pointing at a local Docker stack, since the Expo CLI loads
 * `.env.local` for ANY build on the machine, including a local
 * `expo export -p web` run from `npm run deploy`.
 *
 * Modes:
 *   --production  enforce the check (used at the start of `npm run deploy`);
 *                 also the default for a bare invocation, so the guard fails
 *                 closed when wired without an explicit mode.
 *   --eas-hook    enforce for every EAS_BUILD_PROFILE except development/local,
 *                 which print a skip line and exit 0 so those builds are unaffected
 *                 (the "local" profile in eas.json intentionally points both
 *                 vars at an Android-emulator loopback host).
 *   --gradle-release
 *                 run by the Android release Gradle build (config plugin
 *                 `withAndroidReleaseBaseUrlGuard`). Same as --eas-hook except an
 *                 unset EAS_BUILD_PROFILE is guarded too: a local Gradle release
 *                 build has no profile, and "unset" must not read as "exempt".
 *                 This mode also evaluates the values as the release bundler
 *                 sees them: a plain `./gradlew assembleRelease` bundles the JS
 *                 through `expo export:embed`, which loads the project's dotenv
 *                 files itself, so each var is the ambient env value if set
 *                 (blank included), else the value from the dotenv files Expo
 *                 loads for a production bundle (`.env.production.local`,
 *                 `.env.local`, `.env.production`, `.env`, in that order, read
 *                 from the working directory = the project root; none when
 *                 `EXPO_NO_DOTENV` is set). That parsing is delegated to
 *                 `@expo/env` (resolved lazily, only in this mode, because
 *                 node_modules exist at Gradle time) so file order, precedence
 *                 and expansion cannot drift from the bundler's. If it cannot be
 *                 loaded the guard fails closed. The `--production` and
 *                 `--eas-hook` paths stay dependency-free and check the ambient
 *                 env only (`--eas-hook` runs before `npm install`;
 *                 `npm run deploy` exports through `export-web.mjs`, which
 *                 disables dotenv loading).
 *   --self-test  run the decision-table self-test (spawns this script).
 *
 * Output hygiene: messages name the env var and whether it is set. On
 * failure they print only the offending URL's `host` (hostname[:port], via
 * `new URL().host`) — never the scheme, path, query string, or credentials.
 * A value read from a dotenv file (--gradle-release) also names that file's
 * basename, nothing else from it.
 */

const CANONICAL_DEFAULTS = {
  EXPO_PUBLIC_OVUMCY_SYNC_BASE_URL: "https://sync.ovumcy.cloud",
  EXPO_PUBLIC_OVUMCY_MANAGED_BASE_URL: "https://managed.ovumcy.cloud",
};
const ENV_VARS = Object.keys(CANONICAL_DEFAULTS);
// Profiles exempt from the guard (everything else, production included, is enforced).
// Only these profiles are exempt; any other named profile (preview, a new
// release channel) is guarded so a renamed profile cannot skip the check.
const UNGUARDED_EAS_BUILD_PROFILES = new Set(["development", "local"]);
const LOG_PREFIX = "base-url-guard:";

/**
 * Returns the URL's host (hostname[:port]) for log hygiene, or a fixed
 * placeholder when the value does not parse as a URL at all. Never returns
 * the scheme, path, query string, or credentials.
 */
function safeHostForLog(rawValue) {
  try {
    const host = new URL(rawValue).host;
    return host.length > 0 ? host : "<no-host>";
  } catch {
    return "<unparseable-url>";
  }
}

/**
 * Decides whether a single base-URL env var is safe for production. Mirrors
 * `resolvePublicBaseURL()` in `src/sync/sync-contract.ts` (see the pinning
 * note above): unset or blank (post-trim) is fine because the app falls back
 * to the embedded canonical default; anything else must match that default
 * exactly.
 *
 * `sourceFile` (optional) is the basename of the dotenv file the value came
 * from; it is named in the message and nothing else from the file is.
 *
 * Returns `{ ok, message }`; `message` never contains more than the env var
 * name, the source file's basename and (on failure) the offending host.
 */
function decideBaseURL(varName, rawValue, sourceFile) {
  const canonical = CANONICAL_DEFAULTS[varName];
  const from = sourceFile === undefined ? "" : ` (from ${sourceFile})`;

  if (rawValue === undefined) {
    return {
      ok: true,
      message: `OK: ${varName} is not set; the build falls back to the canonical default.`,
    };
  }

  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return {
      ok: true,
      message: `OK: ${varName} is set but blank${from}; the build falls back to the canonical default.`,
    };
  }

  if (trimmed === canonical) {
    return {
      ok: true,
      message: `OK: ${varName} is set to the canonical default${from}.`,
    };
  }

  const hostLabel = sourceFile === undefined ? "" : `, from ${sourceFile}`;
  return {
    ok: false,
    message: `${varName} is set to a non-canonical URL (host: ${safeHostForLog(trimmed)}${hostLabel}); production artifacts must use ${canonical} exactly.`,
  };
}

/** Reads a var from the ambient process environment only. */
function readAmbientVar(varName) {
  return { value: process.env[varName], sourceFile: undefined };
}

/**
 * Builds a reader that resolves each var the way the release bundler does
 * (`expo export:embed` -> `@expo/env`): the ambient env wins whenever the var is
 * defined (blank included, the bundler never overwrites a defined var); else
 * the highest-precedence dotenv file for a production bundle that defines it.
 * `@expo/env` does the file selection, parsing and expansion, so the order and
 * the `EXPO_NO_DOTENV` opt-out cannot drift from the bundler's. Throws when
 * `@expo/env` cannot be loaded or the dotenv files are refused; the caller
 * fails closed.
 */
function createBundlerVarReader(projectRoot) {
  const expoEnv = createRequire(import.meta.url)("@expo/env");
  const parsed = expoEnv.parseProjectEnv(projectRoot, { mode: "production", silent: true });
  return (varName) => {
    if (process.env[varName] !== undefined) {
      return { value: process.env[varName], sourceFile: undefined };
    }
    if (!Object.hasOwn(parsed.env, varName)) {
      return { value: undefined, sourceFile: undefined };
    }
    // `files` lists the loaded files highest precedence first.
    const owner = parsed.files.find((file) =>
      Object.hasOwn(expoEnv.parseEnvFiles([file], { systemEnv: process.env }).env, varName),
    );
    return {
      value: parsed.env[varName],
      sourceFile: owner === undefined ? "a dotenv file" : path.basename(owner),
    };
  };
}

/** Runs the guard for a production context. Returns the process exit code. */
function runGuard(readVar = readAmbientVar) {
  let allOk = true;
  for (const varName of ENV_VARS) {
    const { value, sourceFile } = readVar(varName);
    const verdict = decideBaseURL(varName, value, sourceFile);
    if (verdict.ok) {
      console.log(`${LOG_PREFIX} ${verdict.message}`);
    } else {
      console.error(`${LOG_PREFIX} FAIL: ${verdict.message}`);
      allOk = false;
    }
  }
  return allOk ? 0 : 1;
}

/**
 * EAS lifecycle-hook mode: EAS Build exports EAS_BUILD_PROFILE on the worker;
 * only the production profile is gated so dev/preview/local builds and a
 * local `npm run eas-build-pre-install` stay unaffected.
 */
function runEasHook() {
  const profile = process.env.EAS_BUILD_PROFILE;
  if (profile === undefined || UNGUARDED_EAS_BUILD_PROFILES.has(profile)) {
    console.log(
      `${LOG_PREFIX} skipped: EAS_BUILD_PROFILE=${profile ?? "<unset>"} is not a guarded build.`,
    );
    return 0;
  }
  return runGuard();
}

/**
 * Gradle release mode (SF-0019): only an explicitly unguarded profile skips; an
 * unset profile, as on a local release build, is guarded (fail closed). Values
 * are read as the release bundler will see them (ambient env, then the dotenv
 * files `expo export:embed` loads from the working directory), not from the
 * ambient env alone.
 */
function runGradleRelease() {
  const profile = process.env.EAS_BUILD_PROFILE;
  if (profile !== undefined && UNGUARDED_EAS_BUILD_PROFILES.has(profile)) {
    console.log(`${LOG_PREFIX} skipped: EAS_BUILD_PROFILE=${profile} is not a guarded build.`);
    return 0;
  }
  let readVar;
  try {
    readVar = createBundlerVarReader(process.cwd());
  } catch (error) {
    console.error(
      `${LOG_PREFIX} FAIL: cannot evaluate the dotenv files the release bundler loads (${error instanceof Error ? error.message : "unknown error"}); refusing to continue.`,
    );
    return 1;
  }
  return runGuard(readVar);
}

/**
 * Decision-table self-test: spawns this script with controlled env so the arg
 * parsing, context gating, and exit codes are exercised end to end.
 */
function runSelfTest() {
  const scriptPath = fileURLToPath(import.meta.url);
  const [syncVar, managedVar] = ENV_VARS;
  const syncCanonical = CANONICAL_DEFAULTS[syncVar];
  const managedCanonical = CANONICAL_DEFAULTS[managedVar];
  const localhostSyncURL = "http://127.0.0.1:8080";
  const localhostManagedURL = "http://127.0.0.1:8090";

  const cases = [
    // --production: always a production context.
    { name: "[--production] both unset -> OK", args: ["--production"], env: {}, exit: 0, text: "falls back to the canonical default" },
    { name: "[--production] both blank -> OK", args: ["--production"], env: { [syncVar]: "  ", [managedVar]: "\t" }, exit: 0, text: "falls back to the canonical default" },
    { name: "[--production] both canonical -> OK", args: ["--production"], env: { [syncVar]: syncCanonical, [managedVar]: managedCanonical }, exit: 0, text: "is set to the canonical default" },
    { name: "[--production] canonical with surrounding whitespace -> OK", args: ["--production"], env: { [syncVar]: ` ${syncCanonical} ` }, exit: 0, text: "is set to the canonical default" },
    { name: "[--production] sync var overridden to localhost -> FAIL (host only, no scheme)", args: ["--production"], env: { [syncVar]: localhostSyncURL }, exit: 1, text: "host: 127.0.0.1:8080" },
    { name: "[--production] managed var overridden to localhost -> FAIL", args: ["--production"], env: { [managedVar]: localhostManagedURL }, exit: 1, text: "host: 127.0.0.1:8090" },
    { name: "[--production] both overridden -> FAIL naming the canonical target", args: ["--production"], env: { [syncVar]: localhostSyncURL, [managedVar]: localhostManagedURL }, exit: 1, text: "must use https://sync.ovumcy.cloud exactly" },
    { name: "[--production] trailing slash is not an exact match -> FAIL", args: ["--production"], env: { [syncVar]: `${syncCanonical}/` }, exit: 1, text: "non-canonical URL" },
    { name: "[--production] scheme downgrade is not an exact match -> FAIL", args: ["--production"], env: { [syncVar]: syncCanonical.replace("https://", "http://") }, exit: 1, text: "non-canonical URL" },
    { name: "[--production] malformed URL -> FAIL without echoing the raw value", args: ["--production"], env: { [syncVar]: "not a url" }, exit: 1, text: "host: <unparseable-url>" },
    // --eas-hook: every named profile except development/local is guarded.
    { name: "[--eas-hook production] localhost override -> FAIL", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "production", [syncVar]: localhostSyncURL }, exit: 1, text: "host: 127.0.0.1:8080" },
    { name: "[--eas-hook production] both canonical -> OK", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "production", [syncVar]: syncCanonical, [managedVar]: managedCanonical }, exit: 0, text: "is set to the canonical default" },
    { name: "[--eas-hook local] emulator loopback is intentionally unguarded -> skip", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "local", [syncVar]: "http://10.0.2.2:8080", [managedVar]: "http://10.0.2.2:8090" }, exit: 0, text: "skipped" },
    { name: "[--eas-hook preview] localhost override -> FAIL", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "preview", [syncVar]: localhostSyncURL }, exit: 1, text: "host: 127.0.0.1:8080" },
    { name: "[--eas-hook staging] unknown profile with localhost override -> FAIL", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "staging", [syncVar]: localhostSyncURL }, exit: 1, text: "host: 127.0.0.1:8080" },
    { name: "[--eas-hook development] localhost override -> skip", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "development", [syncVar]: localhostSyncURL }, exit: 0, text: "skipped" },
    { name: "[--eas-hook] profile unset -> skip", args: ["--eas-hook"], env: {}, exit: 0, text: "skipped" },
    // --gradle-release: the profile being unset must not exempt the build.
    { name: "[--gradle-release] profile unset, sync localhost override -> FAIL", args: ["--gradle-release"], env: { [syncVar]: localhostSyncURL }, exit: 1, text: "host: 127.0.0.1:8080" },
    { name: "[--gradle-release] profile unset, managed localhost override -> FAIL", args: ["--gradle-release"], env: { [managedVar]: localhostManagedURL }, exit: 1, text: "host: 127.0.0.1:8090" },
    { name: "[--gradle-release] profile unset, both unset -> OK", args: ["--gradle-release"], env: {}, exit: 0, text: "falls back to the canonical default" },
    { name: "[--gradle-release] profile unset, both canonical -> OK", args: ["--gradle-release"], env: { [syncVar]: syncCanonical, [managedVar]: managedCanonical }, exit: 0, text: "is set to the canonical default" },
    { name: "[--gradle-release production] localhost override -> FAIL", args: ["--gradle-release"], env: { EAS_BUILD_PROFILE: "production", [syncVar]: localhostSyncURL }, exit: 1, text: "host: 127.0.0.1:8080" },
    { name: "[--gradle-release preview] localhost override -> FAIL", args: ["--gradle-release"], env: { EAS_BUILD_PROFILE: "preview", [syncVar]: localhostSyncURL }, exit: 1, text: "host: 127.0.0.1:8080" },
    { name: "[--gradle-release local] emulator loopback -> skip", args: ["--gradle-release"], env: { EAS_BUILD_PROFILE: "local", [syncVar]: "http://10.0.2.2:8080" }, exit: 0, text: "skipped" },
    { name: "[--gradle-release development] localhost override -> skip", args: ["--gradle-release"], env: { EAS_BUILD_PROFILE: "development", [syncVar]: localhostSyncURL }, exit: 0, text: "skipped" },
    // --gradle-release also sees what the bundler's dotenv loading would inject
    // (`files` are written to a fresh project root used as the working directory).
    { name: "[--gradle-release] .env.local sync localhost, nothing ambient -> FAIL naming the file", args: ["--gradle-release"], files: { ".env.local": `${syncVar}=${localhostSyncURL}\n` }, env: {}, exit: 1, text: `(host: 127.0.0.1:8080, from .env.local)` },
    { name: "[--gradle-release] .env.local managed localhost -> FAIL", args: ["--gradle-release"], files: { ".env.local": `${managedVar}=${localhostManagedURL}\n` }, env: {}, exit: 1, text: `(host: 127.0.0.1:8090, from .env.local)` },
    { name: "[--gradle-release] .env.production.local localhost -> FAIL naming the file", args: ["--gradle-release"], files: { ".env.production.local": `${syncVar}=${localhostSyncURL}\n` }, env: {}, exit: 1, text: "from .env.production.local)" },
    { name: "[--gradle-release] .env.production localhost -> FAIL naming the file", args: ["--gradle-release"], files: { ".env.production": `${syncVar}=${localhostSyncURL}\n` }, env: {}, exit: 1, text: "from .env.production)" },
    { name: "[--gradle-release] plain .env localhost -> FAIL naming the file", args: ["--gradle-release"], files: { ".env": `${syncVar}=${localhostSyncURL}\n` }, env: {}, exit: 1, text: "from .env)" },
    { name: "[--gradle-release] .env.local localhost, unguarded profile local -> skip", args: ["--gradle-release"], files: { ".env.local": `${syncVar}=${localhostSyncURL}\n` }, env: { EAS_BUILD_PROFILE: "local" }, exit: 0, text: "skipped" },
    { name: "[--gradle-release] .env.development is not loaded for a production bundle -> OK", args: ["--gradle-release"], files: { ".env.development": `${syncVar}=${localhostSyncURL}\n`, ".env.development.local": `${syncVar}=${localhostSyncURL}\n` }, env: {}, exit: 0, text: "falls back to the canonical default" },
    { name: "[--gradle-release] .env.local canonical -> OK naming the file", args: ["--gradle-release"], files: { ".env.local": `${syncVar}=${syncCanonical}\n` }, env: {}, exit: 0, text: "is set to the canonical default (from .env.local)" },
    { name: "[--gradle-release] .env.production.local canonical beats .env.local localhost -> OK", args: ["--gradle-release"], files: { ".env.production.local": `${syncVar}=${syncCanonical}\n`, ".env.local": `${syncVar}=${localhostSyncURL}\n` }, env: {}, exit: 0, text: "is set to the canonical default (from .env.production.local)" },
    { name: "[--gradle-release] .env.production.local localhost beats .env.local canonical -> FAIL", args: ["--gradle-release"], files: { ".env.production.local": `${syncVar}=${localhostSyncURL}\n`, ".env.local": `${syncVar}=${syncCanonical}\n` }, env: {}, exit: 1, text: "from .env.production.local)" },
    { name: "[--gradle-release] ambient canonical beats .env.local localhost -> OK", args: ["--gradle-release"], files: { ".env.local": `${syncVar}=${localhostSyncURL}\n` }, env: { [syncVar]: syncCanonical }, exit: 0, text: "is set to the canonical default." },
    { name: "[--gradle-release] ambient blank beats .env.local localhost -> OK", args: ["--gradle-release"], files: { ".env.local": `${syncVar}=${localhostSyncURL}\n` }, env: { [syncVar]: "" }, exit: 0, text: "is set but blank" },
    { name: "[--gradle-release] ambient localhost beats .env.local canonical -> FAIL", args: ["--gradle-release"], files: { ".env.local": `${syncVar}=${syncCanonical}\n` }, env: { [syncVar]: localhostSyncURL }, exit: 1, text: "host: 127.0.0.1:8080" },
    { name: "[--gradle-release] EXPO_NO_DOTENV=1 ignores .env.local -> OK", args: ["--gradle-release"], files: { ".env.local": `${syncVar}=${localhostSyncURL}\n` }, env: { EXPO_NO_DOTENV: "1" }, exit: 0, text: "falls back to the canonical default" },
    { name: "[--gradle-release] a dotenv file never echoes more than its host", args: ["--gradle-release"], files: { ".env.local": `${syncVar}=http://user:hunter2@127.0.0.1:8080/secret-path?token=abc\n` }, env: {}, exit: 1, text: "(host: 127.0.0.1:8080, from .env.local)", absent: ["hunter2", "secret-path", "token=abc", "http://"] },
    // The ambient-only paths stay dependency-free and never read dotenv files.
    { name: "[--production] ignores .env.local (ambient only) -> OK", args: ["--production"], files: { ".env.local": `${syncVar}=${localhostSyncURL}\n` }, env: {}, exit: 0, text: "falls back to the canonical default" },
    { name: "[--eas-hook production] ignores .env.local (ambient only) -> OK", args: ["--eas-hook"], files: { ".env.local": `${syncVar}=${localhostSyncURL}\n` }, env: { EAS_BUILD_PROFILE: "production" }, exit: 0, text: "falls back to the canonical default" },
    // CLI stays fail-closed on mode dispatch (bare invocation still runs the
    // check, unlike silently no-op-ing), even though "unset" itself is a safe
    // verdict for base URLs.
    { name: "[bare] no args, both canonical -> OK", args: [], env: { [syncVar]: syncCanonical, [managedVar]: managedCanonical }, exit: 0, text: "is set to the canonical default" },
    { name: "[bare] no args, localhost override -> FAIL (fail-closed default still checks)", args: [], env: { [syncVar]: localhostSyncURL }, exit: 1, text: "host: 127.0.0.1:8080" },
    { name: "[cli] unknown argument -> FAIL", args: ["--nope"], env: {}, exit: 1, text: "unknown argument" },
  ];

  for (const testCase of cases) {
    // Start from the parent env minus the inputs under test, so a value set
    // in the surrounding shell/CI cannot leak into a case. Every case runs in
    // a fresh empty project root (the working directory, which --gradle-release
    // reads dotenv files from), so a developer's real .env.local cannot either.
    const env = { ...process.env };
    for (const varName of ENV_VARS) {
      delete env[varName];
    }
    delete env.EAS_BUILD_PROFILE;
    delete env.EXPO_NO_DOTENV;
    Object.assign(env, testCase.env);

    const projectRoot = mkdtempSync(path.join(tmpdir(), "verify-base-urls-"));
    let result;
    try {
      for (const [fileName, contents] of Object.entries(testCase.files ?? {})) {
        writeFileSync(path.join(projectRoot, fileName), contents);
      }
      result = spawnSync(process.execPath, [scriptPath, ...testCase.args], {
        cwd: projectRoot,
        env,
        encoding: "utf8",
      });
    } finally {
      rmSync(projectRoot, { recursive: true, force: true });
    }
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

    assert.strictEqual(
      result.status,
      testCase.exit,
      `${testCase.name}: expected exit ${testCase.exit}, got ${result.status}. Output: ${output}`,
    );
    assert.ok(
      output.includes(testCase.text),
      `${testCase.name}: expected output to include "${testCase.text}". Output: ${output}`,
    );
    for (const forbidden of testCase.absent ?? []) {
      assert.ok(
        !output.includes(forbidden),
        `${testCase.name}: output must not include "${forbidden}". Output: ${output}`,
      );
    }
    console.log(`self-test PASS ${testCase.name}`);
  }

  console.log(`${LOG_PREFIX} self-test passed (${cases.length} cases).`);
  return 0;
}

function main(argv) {
  const [mode, ...rest] = argv;
  if (rest.length > 0) {
    console.error(`${LOG_PREFIX} unknown argument "${rest[0]}" (expected a single --production, --eas-hook, --gradle-release, or --self-test).`);
    return 1;
  }
  if (mode === "--self-test") {
    return runSelfTest();
  }
  if (mode === "--eas-hook") {
    return runEasHook();
  }
  if (mode === "--gradle-release") {
    return runGradleRelease();
  }
  if (mode === undefined || mode === "--production") {
    return runGuard();
  }
  console.error(`${LOG_PREFIX} unknown argument "${mode}" (expected --production, --eas-hook, --gradle-release, or --self-test).`);
  return 1;
}

process.exitCode = main(process.argv.slice(2));
