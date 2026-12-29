// Run with: node --test scripts/gradle-verification/check-release-artifacts.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { Buffer } from "node:buffer";
import { readFileSync, readdirSync } from "node:fs";

import {
  APK_SIGNATURE_V2_BLOCK_ID,
  BUNDLE_DEPENDENCY_REPORT,
  DEPENDENCY_METADATA_BLOCK_ID,
  LOCAL_NATIVE_MODULES,
  TEST_ONLY_TEXT,
  checkReleaseArtifacts,
  signingBlockPairIds,
} from "./check-release-artifacts.mjs";

function u64(value) {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  return buffer;
}

function signingBlock(ids) {
  const pairs = ids.map((id) => {
    const value = Buffer.alloc(8, 0xab);
    const idBuffer = Buffer.alloc(4);
    idBuffer.writeUInt32LE(id);
    return Buffer.concat([u64(4 + value.length), idBuffer, value]);
  });
  const body = Buffer.concat(pairs);
  const size = body.length + 24;
  return Buffer.concat([u64(size), body, u64(size), Buffer.from("APK Sig Block 42")]);
}

// Stored entries only; CRC fields stay zero because the reader does not use them.
function zip(files, { block } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuffer = Buffer.from(name);
    const data = Buffer.from(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuffer, data);
    centrals.push(central, nameBuffer);
    offset += 30 + nameBuffer.length + data.length;
  }
  const blockBuffer = block ?? Buffer.alloc(0);
  const centralBuffer = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset + blockBuffer.length, 16);
  return Buffer.concat([...locals, blockBuffer, centralBuffer, eocd]);
}

const KID = "c609881d781aa780";
const EAS = {
  build: { production: { env: { EXPO_PUBLIC_ENTITLEMENT_PUBKEYS: JSON.stringify({ [KID]: "public-key" }) } } },
};
const bundle = `var keys='{"${KID}":"public-key"}';`;
const dex = "dex\n039\0\x04LA1;\0\x0cOvumcyScrypt\0";
const apk = (ids, files = {}) =>
  zip({ "assets/index.android.bundle": bundle, "classes2.dex": dex, ...files }, { block: signingBlock(ids) });
const aab = (files = {}) =>
  zip({
    "base/assets/index.android.bundle": bundle,
    "base/dex/classes.dex": dex,
    [BUNDLE_DEPENDENCY_REPORT]: "deps",
    ...files,
  });

test("reads the pair ids of the APK Signing Block", () => {
  assert.deepEqual(signingBlockPairIds(apk([APK_SIGNATURE_V2_BLOCK_ID, DEPENDENCY_METADATA_BLOCK_ID])), [
    APK_SIGNATURE_V2_BLOCK_ID,
    DEPENDENCY_METADATA_BLOCK_ID,
  ]);
});

test("passes an APK without dependency metadata and an AAB with the report", () => {
  assert.deepEqual(checkReleaseArtifacts(apk([APK_SIGNATURE_V2_BLOCK_ID]), aab(), EAS), { kids: 1, failures: [] });
});

test("fails an APK whose Signing Block carries the encrypted dependency metadata", () => {
  const { failures } = checkReleaseArtifacts(apk([APK_SIGNATURE_V2_BLOCK_ID, DEPENDENCY_METADATA_BLOCK_ID]), aab(), EAS);
  assert.deepEqual(failures, ["APK: the APK Signing Block carries the encrypted dependency metadata"]);
});

test("fails an AAB without the dependency report and an unsigned APK", () => {
  const withoutReport = zip({ "base/assets/index.android.bundle": bundle, "base/dex/classes.dex": dex });
  const { failures } = checkReleaseArtifacts(apk([]), withoutReport, EAS);
  assert.deepEqual(failures, ["APK: no v2 signature in the APK Signing Block", `AAB: no ${BUNDLE_DEPENDENCY_REPORT}`]);
});

test("fails bundles built without the production entitlement keys", () => {
  const plain = "var keys='{}';";
  const { failures } = checkReleaseArtifacts(
    apk([APK_SIGNATURE_V2_BLOCK_ID], { "assets/index.android.bundle": plain }),
    aab({ "base/assets/index.android.bundle": plain }),
    EAS,
  );
  assert.deepEqual(failures, [`APK: bundle lacks production entitlement kid ${KID}`, `AAB: bundle lacks production entitlement kid ${KID}`]);
});

test("fails bundles that carry the test-only half of the sign-in", () => {
  const reference = readFileSync(new URL("../../src/test/opaque-reference.ts", import.meta.url), "utf8");
  assert.ok(reference.includes(`"${TEST_ONLY_TEXT}"`));
  const carrying = `${bundle}var name="${TEST_ONLY_TEXT}";`;
  const { failures } = checkReleaseArtifacts(
    apk([APK_SIGNATURE_V2_BLOCK_ID], { "assets/index.android.bundle": carrying }),
    aab({ "base/assets/index.android.bundle": carrying }),
    EAS,
  );
  assert.deepEqual(
    failures,
    ["APK", "AAB"].map((label) => `${label}: bundle carries test-only code (${TEST_ONLY_TEXT})`),
  );
});

test("fails an APK and an AAB built without the local native module", () => {
  const name = "OvumcyScrypt";
  const other = "dex\n039\0\x1fLapp/ovumcy/mobile/MainActivity;\0\x0dOvumcyScrypt2\0";
  const { failures } = checkReleaseArtifacts(
    // The name outside the code does not count.
    apk([APK_SIGNATURE_V2_BLOCK_ID], { "classes2.dex": other, "assets/notes.txt": dex }),
    aab({ "base/dex/classes.dex": other }),
    EAS,
  );
  assert.deepEqual(failures, [`APK: no local native module ${name}`, `AAB: no local native module ${name}`]);
});

test("lists the name of every module that modules/ declares for Android", () => {
  const root = new URL("../../modules/", import.meta.url);
  const declared = readdirSync(root).flatMap((folder) => {
    const config = JSON.parse(readFileSync(new URL(`${folder}/expo-module.config.json`, root), "utf8"));
    return (config.android?.modules ?? []).map((name) => {
      const source = new URL(`${folder}/android/src/main/java/${name.replaceAll(".", "/")}.kt`, root);
      return /^\s*Name\("(\w+)"\)/m.exec(readFileSync(source, "utf8"))?.[1];
    });
  });
  assert.deepEqual(LOCAL_NATIVE_MODULES, declared);
});

test("refuses a production profile with no entitlement keys and an APK with no Signing Block", () => {
  assert.throws(() => checkReleaseArtifacts(apk([APK_SIGNATURE_V2_BLOCK_ID]), aab(), { build: {} }), /no entitlement key ids/);
  assert.throws(() => signingBlockPairIds(zip({ a: "1" })), /no APK Signing Block/);
});
