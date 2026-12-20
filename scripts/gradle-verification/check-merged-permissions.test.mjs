import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, it } from "node:test";

import { checkMergedPermissions, requestedPermissions } from "./check-merged-permissions.mjs";

const SCRIPT = fileURLToPath(new URL("./check-merged-permissions.mjs", import.meta.url));
const ALLOWLIST = JSON.parse(readFileSync(path.join(path.dirname(SCRIPT), "android-permission-allowlist.json"), "utf8"));

const manifestWith = (...names) =>
  `<?xml version="1.0"?><manifest xmlns:android="http://schemas.android.com/apk/res/android">${names
    .map((name) => `<uses-permission android:name="${name}"/>`)
    .join("\n")}<application/></manifest>`;
const allAllowed = () => Object.keys(ALLOWLIST.allowed);

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function run(xml) {
  const dir = mkdtempSync(path.join(tmpdir(), "perm-"));
  dirs.push(dir);
  const file = path.join(dir, "AndroidManifest.xml");
  writeFileSync(file, xml);
  return spawnSync(process.execPath, [SCRIPT, file], { encoding: "utf8" });
}

describe("merged release manifest permissions", () => {
  it("reads every uses-permission variant, whatever the attribute order", () => {
    const xml = `<manifest xmlns:android="x">
      <uses-permission android:maxSdkVersion="28" android:name="android.permission.A"/>
      <uses-permission-sdk-23 android:name="android.permission.B"/>
      <uses-permission android:name="android.permission.A"/>
      <uses-feature android:name="android.hardware.camera"/>
    </manifest>`;
    assert.deepEqual(requestedPermissions(xml), ["android.permission.A", "android.permission.B"]);
  });

  it("ignores a permission named inside an XML comment", () => {
    const xml = `<manifest xmlns:android="x"><!-- <uses-permission android:name="android.permission.COMMENTED"/> -->
      <uses-permission android:name="android.permission.A"/></manifest>`;
    assert.deepEqual(requestedPermissions(xml), ["android.permission.A"]);
  });

  it("keeps a permission that removing a comment would join into a new comment", () => {
    const xml = `<manifest xmlns:android="x"><!<!-- c -->-- <uses-permission android:name="android.permission.LIVE"/> --></manifest>`;
    assert.deepEqual(requestedPermissions(xml), ["android.permission.LIVE"]);
  });

  it("passes when the merged set is the allowlist", () => {
    const result = checkMergedPermissions(manifestWith(...allAllowed()), ALLOWLIST);
    assert.deepEqual(result.unexpected, []);
    assert.deepEqual(result.absent, []);
  });

  it("names a permission a native dependency merged in that is not allowed", () => {
    const result = checkMergedPermissions(
      manifestWith(...allAllowed(), "android.permission.READ_CONTACTS"),
      ALLOWLIST,
    );
    assert.deepEqual(result.unexpected, ["android.permission.READ_CONTACTS"]);
  });

  it("reports an allowed permission that is no longer requested without failing on it", () => {
    const [first, ...rest] = allAllowed();
    const result = checkMergedPermissions(manifestWith(...rest), ALLOWLIST);
    assert.deepEqual(result.absent, [first]);
    assert.deepEqual(result.unexpected, []);
  });

  it("exits 0 for the allowlist, 1 for an extra permission and 2 for a manifest that requests nothing", () => {
    assert.equal(run(manifestWith(...allAllowed())).status, 0);
    const extra = run(manifestWith(...allAllowed(), "android.permission.CAMERA"));
    assert.equal(extra.status, 1);
    assert.match(extra.stderr, /android\.permission\.CAMERA/);
    assert.equal(run("<manifest/>").status, 2);
  });

  it("exits 2 on missing arguments and an unreadable file", () => {
    assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status, 2);
    assert.equal(spawnSync(process.execPath, [SCRIPT, "does-not-exist.xml"], { encoding: "utf8" }).status, 2);
  });

  it("is run by the release build and by CI", () => {
    const root = path.resolve(path.dirname(SCRIPT), "../..");
    const inner = readFileSync(path.join(root, "scripts/gradle-verification/android-release-inner.sh"), "utf8");
    assert.match(inner, /check-merged-permissions\.mjs/);
    const ci = readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
    assert.match(ci, /check-merged-permissions\.test\.mjs/);
  });
});
