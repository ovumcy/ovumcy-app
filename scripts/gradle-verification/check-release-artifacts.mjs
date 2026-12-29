#!/usr/bin/env node
// Checks a release APK and AAB before they leave the build:
// - both JS bundles embed every entitlement key id of the production profile
//   (eas.json), so the artifact trusts the production entitlement keys;
// - the APK Signing Block carries no AGP dependency-metadata pair, which AGP
//   encrypts with a fresh key per build and which would make the APK differ
//   between two builds of one commit;
// - the AAB carries the plain dependency report Play reads;
// - neither JS bundle carries the test-only half of the sign-in (src/test/);
// - the code of both carries the name of every local native module (modules/): a
//   build without one passes, and the app fails only when it calls the module.
// Usage: check-release-artifacts.mjs <apk> <aab> <eas.json>
// Exit 0: all hold. Exit 1: one fails. Exit 2: usage or a broken archive.
// docs/security/reproducible-builds.md.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { findEndOfCentralDirectory, zipEntries } from "./compare-android-archives.mjs";

export const DEPENDENCY_METADATA_BLOCK_ID = 0x504b4453;
export const APK_SIGNATURE_V2_BLOCK_ID = 0x7109871a;
export const BUNDLE_DEPENDENCY_REPORT = "BUNDLE-METADATA/com.android.tools.build.libraries/dependencies.pb";
// The names by which JavaScript asks for them. R8 renames the classes.
export const LOCAL_NATIVE_MODULES = ["OvumcyScrypt"];
// A text of src/test/opaque-reference.ts that minification keeps.
export const TEST_ONLY_TEXT = "OpaqueReferenceError";
const SIGNING_BLOCK_MAGIC = "APK Sig Block 42";

export function signingBlockPairIds(apk) {
  const { offset: centralDirectory } = findEndOfCentralDirectory(apk);
  if (centralDirectory < 32 || apk.toString("latin1", centralDirectory - 16, centralDirectory) !== SIGNING_BLOCK_MAGIC) {
    throw new Error("no APK Signing Block before the central directory");
  }
  const size = Number(apk.readBigUInt64LE(centralDirectory - 24));
  const start = centralDirectory - size - 8;
  if (start < 0 || Number(apk.readBigUInt64LE(start)) !== size) throw new Error("malformed APK Signing Block size");
  const ids = [];
  for (let at = start + 8; at < centralDirectory - 24; ) {
    const length = Number(apk.readBigUInt64LE(at));
    if (length < 4 || at + 8 + length > centralDirectory - 24) throw new Error(`malformed APK Signing Block pair at ${at}`);
    ids.push(apk.readUInt32LE(at + 8));
    at += 8 + length;
  }
  return ids;
}

export function productionEntitlementKids(easJson) {
  const raw = easJson?.build?.production?.env?.EXPO_PUBLIC_ENTITLEMENT_PUBKEYS;
  const kids = typeof raw === "string" ? Object.keys(JSON.parse(raw)) : [];
  if (kids.length === 0) throw new Error("the production profile carries no entitlement key ids");
  return kids;
}

function entry(archive, name) {
  for (const found of zipEntries(archive)) if (found.name === name) return found.data;
  return undefined;
}

function dexFiles(archive, folder) {
  return [...zipEntries(archive)]
    .filter(({ name }) => name.startsWith(folder) && /^classes\d*\.dex$/.test(name.slice(folder.length)))
    .map(({ data }) => data);
}

export function checkReleaseArtifacts(apk, aab, easJson) {
  const failures = [];
  const kids = productionEntitlementKids(easJson);
  for (const [label, archive, name] of [
    ["APK", apk, "assets/index.android.bundle"],
    ["AAB", aab, "base/assets/index.android.bundle"],
  ]) {
    const bundle = entry(archive, name);
    if (!bundle) failures.push(`${label}: no ${name}`);
    else for (const kid of kids) if (!bundle.includes(kid)) failures.push(`${label}: bundle lacks production entitlement kid ${kid}`);
    if (bundle?.includes(TEST_ONLY_TEXT)) failures.push(`${label}: bundle carries test-only code (${TEST_ONLY_TEXT})`);
  }
  for (const [label, archive, folder] of [
    ["APK", apk, ""],
    ["AAB", aab, "base/dex/"],
  ]) {
    const dex = dexFiles(archive, folder);
    for (const name of LOCAL_NATIVE_MODULES) {
      // A dex string: its length, the text, a zero byte.
      const string = `${String.fromCharCode(name.length)}${name}\0`;
      if (!dex.some((data) => data.includes(string))) failures.push(`${label}: no local native module ${name}`);
    }
  }
  const ids = signingBlockPairIds(apk);
  if (!ids.includes(APK_SIGNATURE_V2_BLOCK_ID)) failures.push("APK: no v2 signature in the APK Signing Block");
  if (ids.includes(DEPENDENCY_METADATA_BLOCK_ID)) failures.push("APK: the APK Signing Block carries the encrypted dependency metadata");
  if (!entry(aab, BUNDLE_DEPENDENCY_REPORT)) failures.push(`AAB: no ${BUNDLE_DEPENDENCY_REPORT}`);
  return { kids: kids.length, failures };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [apk, aab, eas] = process.argv.slice(2);
  if (!apk || !aab || !eas) {
    console.error("usage: check-release-artifacts.mjs <apk> <aab> <eas.json>");
    process.exit(2);
  }
  let result;
  try {
    result = checkReleaseArtifacts(readFileSync(apk), readFileSync(aab), JSON.parse(readFileSync(eas, "utf8")));
  } catch (error) {
    console.error(`check-release-artifacts: ${error.message}`);
    process.exit(2);
  }
  for (const failure of result.failures) console.error(`check-release-artifacts: ${failure}`);
  if (result.failures.length === 0) {
    console.log(`check-release-artifacts: ${result.kids} production entitlement kid(s) in both bundles; APK without dependency metadata; AAB with it; ${LOCAL_NATIVE_MODULES.length} local native module(s) in both`);
  }
  process.exit(result.failures.length === 0 ? 0 : 1);
}
