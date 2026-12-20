import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Release guard for the iOS universal-link association (SF-0002).
 *
 * An iOS production build must not ship while the association file that
 * `associatedDomains` points at is a placeholder, names a different app, or
 * is not actually served by the invite host. The checks:
 *
 *   static  the committed association files (both copies under
 *           `docs/deep-link-hosting/`) carry a real `<TEAMID>.<bundleId>`
 *           appID for this app's bundle id: no placeholder, a 10-character
 *           Apple Team ID, and every copy agrees with the others.
 *   live    `https://<host>/.well-known/apple-app-site-association` for each
 *           `applinks:` domain in `app.json` answers 200 without a redirect,
 *           as `application/json`, and lists the same appID the repo holds.
 *
 * Modes:
 *   --eas-hook   `eas-build-pre-install`: enforced for iOS builds of every
 *                profile except development/local (skip line + exit 0 for
 *                Android builds and unguarded profiles); runs static + live.
 *   --static     static checks only (offline).
 *   --live       static + live checks; the manual pre-release probe.
 *
 * The decision logic is covered by `scripts/verify-aasa.test.mjs`.
 * Plain node, no dependencies: the hook runs before `npm install` on EAS.
 */

const LOG_PREFIX = "aasa-guard:";
const UNGUARDED_EAS_BUILD_PROFILES = new Set(["development", "local"]);
const AASA_PATH = "/.well-known/apple-app-site-association";
const PROBE_TIMEOUT_MS = 10_000;
const MAX_AASA_BODY_BYTES = 128 * 1024;
/**
 * The only hosts the live probe may contact. The probe URL is built from the
 * matching entry here, never from the config value, so a changed or malformed
 * `associatedDomains` entry cannot steer the request elsewhere. Adding an
 * invite host to `app.json` means adding it here in the same change.
 */
export const ALLOWED_AASA_HOSTS = Object.freeze(["invite.ovumcy.cloud"]);
export const REPO_AASA_FILES = [
  "docs/deep-link-hosting/apple-app-site-association",
  "docs/deep-link-hosting/site/.well-known/apple-app-site-association",
];
const TEAM_ID_PATTERN = /^[A-Z0-9]{10}$/;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** appIDs of every applinks detail in a parsed association document. */
export function collectAppIds(aasa) {
  const details = aasa?.applinks?.details;
  if (!Array.isArray(details)) return [];
  return details.flatMap((detail) => {
    const ids = [];
    if (Array.isArray(detail?.appIDs)) ids.push(...detail.appIDs);
    if (typeof detail?.appID === "string") ids.push(detail.appID);
    return ids.filter((id) => typeof id === "string");
  });
}

/**
 * `applinks:` entries of the Expo config, split into concrete hosts and
 * `*.` wildcards. A `?...` suffix (such as Apple's dev-time `?mode=developer`)
 * is not part of the host; it is reported in `suffixed` so the guard can
 * refuse it instead of dropping it silently.
 */
export function parseApplinks(expoConfig) {
  const domains = expoConfig?.ios?.associatedDomains;
  const hosts = [];
  const wildcards = [];
  const suffixed = [];
  if (!Array.isArray(domains)) return { hosts, wildcards, suffixed };
  for (const domain of domains) {
    if (typeof domain !== "string" || !domain.startsWith("applinks:")) continue;
    const [rawHost, ...query] = domain.slice("applinks:".length).split("?");
    const host = rawHost.trim().toLowerCase();
    if (host.length === 0) continue;
    if (query.length > 0) suffixed.push(domain);
    if (host.startsWith("*.")) wildcards.push(host);
    else hosts.push(host);
  }
  return { hosts, wildcards, suffixed };
}

/**
 * Hosts the live probe visits: the concrete `applinks:` hosts. A `*.` wildcard
 * is not a probeable name and the guard refuses it statically, so it never
 * reaches the probe.
 */
export function associatedHosts(expoConfig) {
  return [...new Set(parseApplinks(expoConfig).hosts)];
}

/**
 * Checks one parsed association document against the bundle id. Returns a
 * list of problems (empty = ok) and the appIDs it lists.
 */
export function checkAppIds(aasa, bundleId, label) {
  const problems = [];
  const ids = collectAppIds(aasa);
  if (ids.length === 0) {
    problems.push(`${label}: no appIDs listed.`);
    return { problems, appIds: [] };
  }
  const suffix = `.${bundleId}`;
  for (const id of ids) {
    if (!id.endsWith(suffix)) {
      problems.push(`${label}: an appID does not end with ${suffix}.`);
      continue;
    }
    const team = id.slice(0, -suffix.length);
    if (!TEAM_ID_PATTERN.test(team) || /^(.)\1{9}$/.test(team)) {
      problems.push(`${label}: an appID carries a placeholder or malformed Team ID (expected 10 uppercase letters/digits, not one repeated character).`);
    }
  }
  return { problems, appIds: ids };
}

/** Static checks over the repo copies and app.json. */
export function checkStatic(root = REPO_ROOT) {
  const problems = [];
  const expo = readJson(path.join(root, "app.json")).expo;
  const bundleId = expo?.ios?.bundleIdentifier;
  const hosts = associatedHosts(expo);
  const declared = parseApplinks(expo);
  if (typeof bundleId !== "string" || bundleId.length === 0) {
    problems.push("app.json: ios.bundleIdentifier is missing.");
    return { problems, bundleId, hosts };
  }
  if (declared.hosts.length + declared.wildcards.length === 0) {
    problems.push("app.json: ios.associatedDomains has no applinks: domain.");
  }
  for (const wildcard of declared.wildcards) {
    problems.push(`app.json: applinks wildcard "${wildcard}" cannot be allowlisted or probed; list the concrete host instead.`);
  }
  for (const entry of declared.suffixed) {
    problems.push(`app.json: applinks entry "${entry}" carries a query suffix (such as ?mode=developer) that must not ship in a release build.`);
  }
  for (const host of declared.hosts) {
    if (!ALLOWED_AASA_HOSTS.includes(host)) {
      problems.push(`app.json: applinks host "${host}" is not on the guard's allowlist (ALLOWED_AASA_HOSTS).`);
    }
  }

  const perFile = [];
  for (const file of REPO_AASA_FILES) {
    let parsed;
    try {
      parsed = readJson(path.join(root, file));
    } catch {
      problems.push(`${file}: missing or not valid JSON.`);
      continue;
    }
    const result = checkAppIds(parsed, bundleId, file);
    problems.push(...result.problems);
    perFile.push(result.appIds.slice().sort().join(","));
  }
  if (new Set(perFile).size > 1) {
    problems.push("The two repo copies of the association file list different appIDs.");
  }
  return { problems, bundleId, hosts };
}

class BodyTooLargeError extends Error {}

/** Reads a response body as text, stopping once it passes the size cap. */
async function readCappedText(response) {
  if (!response.body || typeof response.body.getReader !== "function") {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > MAX_AASA_BODY_BYTES) throw new BodyTooLargeError();
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_AASA_BODY_BYTES) {
      await reader.cancel();
      throw new BodyTooLargeError();
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * Live check of one host. `fetchImpl` is injectable for tests; redirects are
 * not followed because the association file must be a direct 200.
 */
export async function checkLiveHost(host, expectedAppIds, bundleId, fetchImpl = fetch) {
  const pinned = ALLOWED_AASA_HOSTS.find((allowed) => allowed === host);
  if (pinned === undefined) {
    return ["live probe: host is not on the allowlist (ALLOWED_AASA_HOSTS); no request was sent."];
  }
  const url = `https://${pinned}${AASA_PATH}`;
  const label = `live ${pinned}`;
  let response;
  try {
    response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
  } catch {
    return [`${label}: request failed (host unreachable).`];
  }
  if (response.status !== 200) {
    return [`${label}: expected HTTP 200 without redirect, got ${response.status}.`];
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(contentType)) {
    return [`${label}: Content-Type must be application/json.`];
  }
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_AASA_BODY_BYTES) {
    return [`${label}: body exceeds the ${MAX_AASA_BODY_BYTES}-byte limit.`];
  }
  let text;
  try {
    text = await readCappedText(response);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return [`${label}: body exceeds the ${MAX_AASA_BODY_BYTES}-byte limit.`];
    }
    return [`${label}: body could not be read.`];
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return [`${label}: body is not valid JSON.`];
  }
  const { problems, appIds } = checkAppIds(body, bundleId, label);
  if (expectedAppIds.some((id) => !appIds.includes(id))) {
    problems.push(`${label}: the served file does not list the appID held in the repo.`);
  }
  if (appIds.some((id) => !expectedAppIds.includes(id))) {
    problems.push(`${label}: the served file lists an appID the repo does not hold (only this repo's appID may be served).`);
  }
  return problems;
}

export async function runChecks({ live }, root = REPO_ROOT, fetchImpl = fetch) {
  const staticResult = checkStatic(root);
  const problems = [...staticResult.problems];
  if (live && problems.length === 0) {
    const expected = collectAppIds(readJson(path.join(root, REPO_AASA_FILES[0])));
    for (const host of staticResult.hosts) {
      problems.push(...(await checkLiveHost(host, expected, staticResult.bundleId, fetchImpl)));
    }
  }
  if (problems.length === 0) {
    console.log(`${LOG_PREFIX} OK (${live ? "static + live" : "static"}).`);
    return 0;
  }
  for (const problem of problems) {
    console.error(`${LOG_PREFIX} FAIL: ${problem}`);
  }
  return 1;
}

/** `eas-build-pre-install` gate: iOS builds of every profile except development/local. */
export async function runEasHook(env = process.env, root = REPO_ROOT, fetchImpl = fetch) {
  const platform = env.EAS_BUILD_PLATFORM;
  const profile = env.EAS_BUILD_PROFILE;
  if (platform !== "ios" || profile === undefined || UNGUARDED_EAS_BUILD_PROFILES.has(profile)) {
    console.log(
      `${LOG_PREFIX} skipped: EAS_BUILD_PLATFORM=${platform ?? "<unset>"} EAS_BUILD_PROFILE=${profile ?? "<unset>"} is not a guarded iOS build.`,
    );
    return 0;
  }
  return runChecks({ live: true }, root, fetchImpl);
}

async function main(argv) {
  const [mode, ...rest] = argv;
  if (rest.length > 0 || mode === undefined) {
    console.error(`${LOG_PREFIX} usage: --eas-hook | --static | --live`);
    return 1;
  }
  if (mode === "--eas-hook") return runEasHook();
  if (mode === "--static") return runChecks({ live: false });
  if (mode === "--live") return runChecks({ live: true });
  console.error(`${LOG_PREFIX} unknown argument "${mode}" (expected --eas-hook, --static or --live).`);
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
