import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

/**
 * Release guard: a production artifact must never ship the PLACEHOLDER
 * entitlement public key (see the signed-entitlement note in SECURITY.md and
 * the release checklist in issue #51).
 *
 * `decidePubkeyMap()` below is PINNED to `resolveEmbeddedEntitlementPublicKeys()`
 * in `src/security/entitlement-token.ts` and must stay in sync with it: the
 * `EXPO_PUBLIC_ENTITLEMENT_PUBKEYS` env var wins only when it is a non-empty
 * string that parses to a JSON object whose values are all strings; every
 * other state (unset, blank, malformed JSON, wrong shape) makes the app fall
 * back to the embedded placeholder map. This script deliberately re-implements
 * that tiny check instead of importing the TypeScript module so it runs under
 * plain `node` with no dependencies (it is an `eas-build-pre-install` hook,
 * which executes before `npm install` on EAS build workers).
 *
 * Modes:
 *   --production  enforce the check (used at the start of `npm run deploy`);
 *                 also the default for a bare invocation, so the guard fails
 *                 closed when wired without an explicit mode.
 *   --eas-hook    enforce for every EAS_BUILD_PROFILE except development/local,
 *                 which print a skip line and exit 0 so those builds are unaffected.
 *   --self-test   run the decision-table self-test (spawns this script).
 *
 * Output hygiene: messages name the env var, whether it is set, and kid
 * counts. They never echo the env value or any key bytes — the only kid printed
 * is the placeholder's, which is already public in the app source.
 */

const ENV_VAR = "EXPO_PUBLIC_ENTITLEMENT_PUBKEYS";
// Kid of the golden-vector test key embedded as the documented placeholder in
// EMBEDDED_ENTITLEMENT_PUBLIC_KEYS (src/security/entitlement-token.ts).
const PLACEHOLDER_KID = "f07b2e84850badd1";
// Earlier public test kids whose private seeds were published in fixtures.
const RETIRED_TEST_KIDS = ["7d2d5e92d1d68779"];
const TEST_KIDS = [PLACEHOLDER_KID, ...RETIRED_TEST_KIDS];
// Value eas.json carries until the owner pastes the production composite key
// printed by ovumcy-managed `print-entitlement-kid`.
const PENDING_VALUE = "PENDING:print-entitlement-kid";
// mldsa65_pk (1952 B) || ed25519_pk (32 B), unpadded base64url.
const COMPOSITE_PUBLIC_KEY_BYTES = 1984;
const COMPOSITE_PUBLIC_KEY_CHARS = Math.ceil((COMPOSITE_PUBLIC_KEY_BYTES * 4) / 3);
// Profiles exempt from the guard (everything else, production included, is enforced).
// Only these profiles are exempt; any other named profile (preview, a new
// release channel) is guarded so a renamed profile cannot skip the check.
const UNGUARDED_EAS_BUILD_PROFILES = new Set(["development", "local"]);
const LOG_PREFIX = "entitlement-pubkey-guard:";

/**
 * Decides whether the entitlement public-key map that the artifact would embed
 * is safe for production. Mirrors `resolveEmbeddedEntitlementPublicKeys()` in
 * `src/security/entitlement-token.ts` (see the pinning note above).
 *
 * Returns `{ ok, message }`; `message` never contains key material.
 */
function decidePubkeyMap(rawValue) {
  const fallbackNote = `the app would silently fall back to the embedded placeholder entitlement key (kid ${PLACEHOLDER_KID})`;

  if (rawValue === undefined) {
    return {
      ok: false,
      message: `${ENV_VAR} is not set; ${fallbackNote}. Set it to the production kid -> composite public key (base64url) map before building.`,
    };
  }
  if (typeof rawValue !== "string" || rawValue.trim().length === 0) {
    return {
      ok: false,
      message: `${ENV_VAR} is set but blank; ${fallbackNote}.`,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawValue);
  } catch {
    return {
      ok: false,
      message: `${ENV_VAR} is set but is not valid JSON; ${fallbackNote}.`,
    };
  }

  const isStringRecord =
    typeof parsed === "object" &&
    parsed !== null &&
    !Array.isArray(parsed) &&
    Object.values(parsed).every((value) => typeof value === "string");
  if (!isStringRecord) {
    return {
      ok: false,
      message: `${ENV_VAR} is set but is not a JSON object of kid -> base64url strings; ${fallbackNote}.`,
    };
  }

  const kids = Object.keys(parsed);
  const testKid = kids.find((kid) => TEST_KIDS.includes(kid));
  if (testKid !== undefined) {
    return {
      ok: false,
      message: `${ENV_VAR} is set but its key map includes the placeholder kid ${testKid}; production artifacts must ship only production keys.`,
    };
  }

  // An empty map verifies no token at all, so the signed-entitlement gate
  // would silently stay on the snapshot fallback in production.
  if (kids.length === 0) {
    return {
      ok: false,
      message: `${ENV_VAR} is set to an empty key map; production artifacts must carry at least one production entitlement key.`,
    };
  }

  if (Object.values(parsed).includes(PENDING_VALUE)) {
    return {
      ok: false,
      message: `${ENV_VAR} still carries the pending marker: the production composite entitlement key is not provisioned. Run ovumcy-managed print-entitlement-kid on the production signing key and put its kid -> key pair in eas.json.`,
    };
  }

  // Stricter than the app's resolver on purpose: a value that is not a
  // composite ML-DSA-65 + Ed25519 public key whose kid follows the managed
  // rule (first 8 bytes of SHA-256) verifies nothing on device.
  const malformedKids = Object.entries(parsed).filter(
    ([kid, value]) =>
      kid.length === 0 ||
      !new RegExp(`^[A-Za-z0-9_-]{${COMPOSITE_PUBLIC_KEY_CHARS}}$`).test(value) ||
      // The app decoder refuses non-zero padding bits; refuse them here too.
      Buffer.from(value, "base64url").toString("base64url") !== value ||
      deriveKid(value) !== kid,
  );
  if (malformedKids.length > 0) {
    return {
      ok: false,
      message: `${ENV_VAR} has ${malformedKids.length} entry(ies) that are not a kid -> ${COMPOSITE_PUBLIC_KEY_BYTES}-byte composite public key (unpadded base64url) whose kid is the first 8 bytes of its SHA-256.`,
    };
  }

  return {
    ok: true,
    message: `OK: ${ENV_VAR} provides ${kids.length} production entitlement key(s); test kids ${TEST_KIDS.join(", ")} absent.`,
  };
}

function deriveKid(base64UrlKey) {
  return createHash("sha256")
    .update(Buffer.from(base64UrlKey, "base64url"))
    .digest()
    .subarray(0, 8)
    .toString("hex");
}

/** Runs the guard for a production context. Returns the process exit code. */
function runGuard() {
  const verdict = decidePubkeyMap(process.env[ENV_VAR]);
  if (verdict.ok) {
    console.log(`${LOG_PREFIX} ${verdict.message}`);
    return 0;
  }
  console.error(`${LOG_PREFIX} FAIL: ${verdict.message}`);
  return 1;
}

/**
 * EAS lifecycle-hook mode: EAS Build exports EAS_BUILD_PROFILE on the worker;
 * only the production profile is gated so dev/preview/local builds and a local
 * `npm run eas-build-pre-install` stay unaffected.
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
 * Decision-table self-test: spawns this script with controlled env so the arg
 * parsing, context gating, and exit codes are exercised end to end.
 */
function runSelfTest() {
  const scriptPath = fileURLToPath(import.meta.url);
  // Fake production-shaped values, constructed (not literal) so no key-looking
  // key-looking blob appears in this file.
  const fakeKey = Buffer.alloc(COMPOSITE_PUBLIC_KEY_BYTES, 0xaa).toString("base64url");
  const fakeKid = deriveKid(fakeKey);
  const validMap = JSON.stringify({ [fakeKid]: fakeKey });
  const mapWithPlaceholder = JSON.stringify({
    [fakeKid]: fakeKey,
    [PLACEHOLDER_KID]: fakeKey,
  });
  const mapWithRetiredTestKid = JSON.stringify({
    [fakeKid]: fakeKey,
    [RETIRED_TEST_KIDS[0]]: fakeKey,
  });
  const shapeError = "composite public key";

  const cases = [
    // --production: always a production context.
    { name: "[--production] env unset -> FAIL", args: ["--production"], env: {}, exit: 1, text: "is not set" },
    { name: "[--production] env blank -> FAIL", args: ["--production"], env: { [ENV_VAR]: "   " }, exit: 1, text: "set but blank" },
    { name: "[--production] valid production map -> OK", args: ["--production"], env: { [ENV_VAR]: validMap }, exit: 0, text: "OK:" },
    { name: "[--production] map includes placeholder kid -> FAIL", args: ["--production"], env: { [ENV_VAR]: mapWithPlaceholder }, exit: 1, text: "includes the placeholder kid" },
    { name: "[--production] map includes a retired test kid -> FAIL", args: ["--production"], env: { [ENV_VAR]: mapWithRetiredTestKid }, exit: 1, text: "includes the placeholder kid" },
    { name: "[--production] malformed JSON -> FAIL", args: ["--production"], env: { [ENV_VAR]: "{not json" }, exit: 1, text: "not valid JSON" },
    { name: "[--production] JSON but wrong shape -> FAIL", args: ["--production"], env: { [ENV_VAR]: '{"kid":1}' }, exit: 1, text: "not a JSON object of" },
    { name: "[--production] empty JSON object -> FAIL (verifies no token)", args: ["--production"], env: { [ENV_VAR]: "{}" }, exit: 1, text: "empty key map" },
    { name: "[--production] value not a composite key -> FAIL", args: ["--production"], env: { [ENV_VAR]: JSON.stringify({ [fakeKid]: "abc" }) }, exit: 1, text: shapeError },
    { name: "[--production] classical 64-hex Ed25519 value -> FAIL", args: ["--production"], env: { [ENV_VAR]: JSON.stringify({ [fakeKid]: "a".repeat(64) }) }, exit: 1, text: shapeError },
    { name: "[--production] kid not derived from its key -> FAIL", args: ["--production"], env: { [ENV_VAR]: JSON.stringify({ ["b".repeat(16)]: fakeKey }) }, exit: 1, text: shapeError },
    { name: "[--production] non-canonical last character -> FAIL", args: ["--production"], env: { [ENV_VAR]: JSON.stringify({ [fakeKid]: `${fakeKey.slice(0, -1)}r` }) }, exit: 1, text: shapeError },
    { name: "[--production] empty kid -> FAIL", args: ["--production"], env: { [ENV_VAR]: JSON.stringify({ "": fakeKey }) }, exit: 1, text: shapeError },
    { name: "[--production] pending marker -> FAIL", args: ["--production"], env: { [ENV_VAR]: JSON.stringify({ pending: PENDING_VALUE }) }, exit: 1, text: "pending marker" },
    // --eas-hook: every named profile except development/local is guarded.
    { name: "[--eas-hook production] env unset -> FAIL", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "production" }, exit: 1, text: "is not set" },
    { name: "[--eas-hook production] valid production map -> OK", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "production", [ENV_VAR]: validMap }, exit: 0, text: "OK:" },
    { name: "[--eas-hook production] map includes placeholder kid -> FAIL", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "production", [ENV_VAR]: mapWithPlaceholder }, exit: 1, text: "includes the placeholder kid" },
    { name: "[--eas-hook production] malformed JSON -> FAIL", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "production", [ENV_VAR]: "{not json" }, exit: 1, text: "not valid JSON" },
    { name: "[--eas-hook preview] env unset -> FAIL", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "preview" }, exit: 1, text: "is not set" },
    { name: "[--eas-hook staging] unknown profile env unset -> FAIL", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "staging" }, exit: 1, text: "is not set" },
    { name: "[--eas-hook development] malformed JSON -> skip", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "development", [ENV_VAR]: "{not json" }, exit: 0, text: "skipped" },
    { name: "[--eas-hook local] map includes placeholder kid -> skip", args: ["--eas-hook"], env: { EAS_BUILD_PROFILE: "local", [ENV_VAR]: mapWithPlaceholder }, exit: 0, text: "skipped" },
    { name: "[--eas-hook] profile unset -> skip", args: ["--eas-hook"], env: {}, exit: 0, text: "skipped" },
    // CLI stays fail-closed.
    { name: "[bare] no args, env unset -> FAIL (fail-closed default)", args: [], env: {}, exit: 1, text: "is not set" },
    { name: "[cli] unknown argument -> FAIL", args: ["--nope"], env: {}, exit: 1, text: "unknown argument" },
  ];

  for (const testCase of cases) {
    // Start from the parent env minus the two inputs under test, so a value
    // set in the surrounding shell/CI cannot leak into a case.
    const env = { ...process.env };
    delete env[ENV_VAR];
    delete env.EAS_BUILD_PROFILE;
    Object.assign(env, testCase.env);

    const result = spawnSync(process.execPath, [scriptPath, ...testCase.args], {
      env,
      encoding: "utf8",
    });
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
    console.log(`self-test PASS ${testCase.name}`);
  }

  console.log(`${LOG_PREFIX} self-test passed (${cases.length} cases).`);
  return 0;
}

function main(argv) {
  const [mode, ...rest] = argv;
  if (rest.length > 0) {
    console.error(`${LOG_PREFIX} unknown argument "${rest[0]}" (expected a single --production, --eas-hook, or --self-test).`);
    return 1;
  }
  if (mode === "--self-test") {
    return runSelfTest();
  }
  if (mode === "--eas-hook") {
    return runEasHook();
  }
  if (mode === undefined || mode === "--production") {
    return runGuard();
  }
  console.error(`${LOG_PREFIX} unknown argument "${mode}" (expected --production, --eas-hook, or --self-test).`);
  return 1;
}

process.exitCode = main(process.argv.slice(2));
