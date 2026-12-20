import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, it } from "node:test";

import { checkLiveHost, checkStatic, runEasHook } from "./verify-aasa.mjs";

const SCRIPT = fileURLToPath(new URL("./verify-aasa.mjs", import.meta.url));
const REAL_ROOT = path.resolve(path.dirname(SCRIPT), "..");
const BUNDLE = "app.ovumcy.mobile";
const GOOD_ID = `ABCDE12345.${BUNDLE}`;

const aasaWith = (...ids) => ({ applinks: { details: [{ appIDs: ids, components: [] }] } });

const roots = [];
function fixtureRoot({ bundle = BUNDLE, domains = ["applinks:invite.example.test"], first, second } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "aasa-"));
  roots.push(root);
  writeFileSync(
    path.join(root, "app.json"),
    JSON.stringify({ expo: { ios: { bundleIdentifier: bundle, associatedDomains: domains } } }),
  );
  const dirs = ["docs/deep-link-hosting", "docs/deep-link-hosting/site/.well-known"];
  for (const dir of dirs) mkdirSync(path.join(root, dir), { recursive: true });
  const body = first ?? aasaWith(GOOD_ID);
  writeFileSync(path.join(root, dirs[0], "apple-app-site-association"), JSON.stringify(body));
  writeFileSync(path.join(root, dirs[1], "apple-app-site-association"), JSON.stringify(second ?? body));
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function response(status, { type = "application/json", body = "" } = {}) {
  return {
    status,
    headers: new Headers(type ? { "content-type": type } : {}),
    text: async () => body,
  };
}

describe("static association checks", () => {
  it("passes for a real Team ID matching the bundle id", () => {
    assert.deepEqual(checkStatic(fixtureRoot()).problems, []);
  });

  it("fails on the placeholder Team ID", () => {
    const root = fixtureRoot({ first: aasaWith(`REPLACE_WITH_TEAM_ID.${BUNDLE}`) });
    assert.match(checkStatic(root).problems.join("\n"), /placeholder or malformed Team ID/);
  });

  it("fails on a lower-case or short Team ID", () => {
    assert.ok(checkStatic(fixtureRoot({ first: aasaWith(`abcde12345.${BUNDLE}`) })).problems.length > 0);
    assert.ok(checkStatic(fixtureRoot({ first: aasaWith(`ABCDE.${BUNDLE}`) })).problems.length > 0);
  });

  it("fails when the appID names another bundle id", () => {
    const root = fixtureRoot({ first: aasaWith("ABCDE12345.app.other.mobile") });
    assert.match(checkStatic(root).problems.join("\n"), /does not end with \.app\.ovumcy\.mobile/);
  });

  it("fails when no appID is listed", () => {
    assert.match(checkStatic(fixtureRoot({ first: { applinks: { details: [] } } })).problems.join("\n"), /no appIDs/);
  });

  it("fails when the two repo copies disagree", () => {
    const root = fixtureRoot({ first: aasaWith(GOOD_ID), second: aasaWith(`ZZZZZ99999.${BUNDLE}`) });
    assert.match(checkStatic(root).problems.join("\n"), /different appIDs/);
  });

  it("fails when app.json has no applinks domain", () => {
    assert.match(checkStatic(fixtureRoot({ domains: ["webcredentials:x.test"] })).problems.join("\n"), /no applinks/);
  });

  it("reports the real repo state (placeholder until the Team ID lands) and agrees with app.json", () => {
    const result = checkStatic(REAL_ROOT);
    const appJson = JSON.parse(readFileSync(path.join(REAL_ROOT, "app.json"), "utf8"));
    assert.equal(result.bundleId, appJson.expo.ios.bundleIdentifier);
    assert.deepEqual(result.hosts, ["invite.ovumcy.cloud"]);
  });
});

describe("live association probe", () => {
  const expected = [GOOD_ID];
  const ok = () => response(200, { body: JSON.stringify(aasaWith(GOOD_ID)) });

  it("passes for a direct 200 JSON file listing the repo appID", async () => {
    assert.deepEqual(await checkLiveHost("h.test", expected, BUNDLE, async () => ok()), []);
  });

  it("requests the well-known path without following redirects", async () => {
    let seen;
    await checkLiveHost("h.test", expected, BUNDLE, async (url, init) => {
      seen = { url, init };
      return ok();
    });
    assert.equal(seen.url, "https://h.test/.well-known/apple-app-site-association");
    assert.equal(seen.init.redirect, "manual");
  });

  it("fails on 404 and on a redirect", async () => {
    assert.match((await checkLiveHost("h.test", expected, BUNDLE, async () => response(404)))[0], /got 404/);
    assert.match((await checkLiveHost("h.test", expected, BUNDLE, async () => response(301)))[0], /got 301/);
  });

  it("fails on a wrong content type, invalid JSON and an unreachable host", async () => {
    const html = async () => response(200, { type: "text/html", body: "<html>" });
    assert.match((await checkLiveHost("h.test", expected, BUNDLE, html))[0], /application\/json/);
    const bad = async () => response(200, { body: "not json" });
    assert.match((await checkLiveHost("h.test", expected, BUNDLE, bad))[0], /not valid JSON/);
    const down = async () => {
      throw new Error("ENOTFOUND");
    };
    assert.match((await checkLiveHost("h.test", expected, BUNDLE, down))[0], /unreachable/);
  });

  it("fails when the served file lists a different or placeholder appID", async () => {
    const other = async () => response(200, { body: JSON.stringify(aasaWith(`ZZZZZ99999.${BUNDLE}`)) });
    assert.match((await checkLiveHost("h.test", expected, BUNDLE, other)).join("\n"), /does not list the appID/);
    const placeholder = async () =>
      response(200, { body: JSON.stringify(aasaWith(`REPLACE_WITH_TEAM_ID.${BUNDLE}`)) });
    assert.match((await checkLiveHost("h.test", expected, BUNDLE, placeholder)).join("\n"), /placeholder/);
  });
});

describe("EAS pre-install gate", () => {
  const noNetwork = async () => {
    throw new Error("must not be called");
  };

  it("skips Android builds, unguarded profiles and an unset environment", async () => {
    const bad = fixtureRoot({ first: aasaWith(`REPLACE_WITH_TEAM_ID.${BUNDLE}`) });
    for (const env of [
      { EAS_BUILD_PLATFORM: "android", EAS_BUILD_PROFILE: "production" },
      { EAS_BUILD_PLATFORM: "ios", EAS_BUILD_PROFILE: "development" },
      { EAS_BUILD_PLATFORM: "ios", EAS_BUILD_PROFILE: "local" },
      {},
    ]) {
      assert.equal(await runEasHook(env, bad, noNetwork), 0);
    }
  });

  it("fails an iOS production or preview build while the placeholder remains", async () => {
    const bad = fixtureRoot({ first: aasaWith(`REPLACE_WITH_TEAM_ID.${BUNDLE}`) });
    for (const profile of ["production", "preview", "staging"]) {
      assert.equal(await runEasHook({ EAS_BUILD_PLATFORM: "ios", EAS_BUILD_PROFILE: profile }, bad, noNetwork), 1);
    }
  });

  it("fails an iOS production build when the live file is not served", async () => {
    const env = { EAS_BUILD_PLATFORM: "ios", EAS_BUILD_PROFILE: "production" };
    assert.equal(await runEasHook(env, fixtureRoot(), async () => response(404)), 1);
  });

  it("passes an iOS production build with a real ID that the host serves", async () => {
    const env = { EAS_BUILD_PLATFORM: "ios", EAS_BUILD_PROFILE: "production" };
    const served = async () => response(200, { body: JSON.stringify(aasaWith(GOOD_ID)) });
    assert.equal(await runEasHook(env, fixtureRoot(), served), 0);
  });

  it("exits non-zero from the CLI on the real repo while the placeholder remains", () => {
    const run = spawnSync(process.execPath, [SCRIPT, "--static"], { encoding: "utf8" });
    const placeholderHeld = readFileSync(
      path.join(REAL_ROOT, "docs/deep-link-hosting/apple-app-site-association"),
      "utf8",
    ).includes("REPLACE_WITH_TEAM_ID");
    assert.equal(run.status, placeholderHeld ? 1 : 0);
    const bad = spawnSync(process.execPath, [SCRIPT, "--nope"], { encoding: "utf8" });
    assert.equal(bad.status, 1);
  });

  it("is wired into the eas-build-pre-install hook", () => {
    const pkg = JSON.parse(readFileSync(path.join(REAL_ROOT, "package.json"), "utf8"));
    assert.match(pkg.scripts["eas-build-pre-install"], /node scripts\/verify-aasa\.mjs --eas-hook/);
  });
});
