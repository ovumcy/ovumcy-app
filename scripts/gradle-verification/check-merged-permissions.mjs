#!/usr/bin/env node
// Checks the permissions of the MERGED release manifest (the one Gradle builds
// from the app, every JS package and every AAR/Gradle dependency, after the
// blocked permissions are removed) against the committed allowlist.
// The jest config test only sees the JS packages' own manifests and app.json;
// this check sees what a native dependency merges in.
// Usage: check-merged-permissions.mjs <merged AndroidManifest.xml> [allowlist.json]
// Exit 0: every requested permission is allowed. Exit 1: one is not.
// Exit 2: usage, an unreadable file, or a manifest that requests nothing (a
// wrong file would otherwise pass vacuously).
// docs/security/reproducible-builds.md.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ALLOWLIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "android-permission-allowlist.json");

/** Every permission the manifest requests (`uses-permission` and its SDK-gated variants). */
export function requestedPermissions(manifestXml) {
  const names = new Set();
  const live = withoutXmlComments(manifestXml);
  for (const match of live.matchAll(/<uses-permission(?:-sdk-23|-sdk-m)?\s[^>]*?android:name="([^"]+)"/g)) {
    names.add(match[1]);
  }
  return [...names].sort();
}

// One left-to-right scan, as an XML parser reads comments: removing them and
// re-scanning the result would join the text around a removed comment into a
// new `<!--` and hide a live permission. An unterminated comment hides the rest.
function withoutXmlComments(xml) {
  let out = "";
  let at = 0;
  for (let open = xml.indexOf("<!--"); open !== -1; open = xml.indexOf("<!--", at)) {
    out += xml.slice(at, open);
    const close = xml.indexOf("-->", open + 4);
    if (close === -1) {
      return out;
    }
    at = close + 3;
  }
  return out + xml.slice(at);
}

/** `unexpected`: requested but not allowed (fails). `absent`: allowed but not requested (reported only). */
export function checkMergedPermissions(manifestXml, allowlist) {
  const allowed = Object.keys(allowlist?.allowed ?? {});
  const requested = requestedPermissions(manifestXml);
  return {
    requested,
    unexpected: requested.filter((permission) => !allowed.includes(permission)),
    absent: allowed.filter((permission) => !requested.includes(permission)),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [manifestPath, allowlistPath = DEFAULT_ALLOWLIST] = process.argv.slice(2);
  if (!manifestPath) {
    console.error("usage: check-merged-permissions.mjs <merged AndroidManifest.xml> [allowlist.json]");
    process.exit(2);
  }
  let result;
  try {
    result = checkMergedPermissions(
      readFileSync(manifestPath, "utf8"),
      JSON.parse(readFileSync(allowlistPath, "utf8")),
    );
  } catch (error) {
    console.error(`check-merged-permissions: ${error.message}`);
    process.exit(2);
  }
  if (result.requested.length === 0) {
    console.error("check-merged-permissions: the manifest requests no permission at all; not a merged release manifest");
    process.exit(2);
  }
  for (const permission of result.unexpected) {
    console.error(`check-merged-permissions: the merged release manifest requests ${permission}, which is not on the allowlist`);
  }
  for (const permission of result.absent) {
    console.warn(`check-merged-permissions: allowed ${permission} is not requested (allowlist may be stale)`);
  }
  if (result.unexpected.length === 0) {
    console.log(`check-merged-permissions: ${result.requested.length} merged permission(s), all on the allowlist`);
  }
  process.exit(result.unexpected.length === 0 ? 0 : 1);
}
