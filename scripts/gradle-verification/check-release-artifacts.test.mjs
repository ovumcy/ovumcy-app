// Run with: node --test scripts/gradle-verification/check-release-artifacts.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { Buffer } from "node:buffer";

import {
  APK_SIGNATURE_V2_BLOCK_ID,
  BUNDLE_DEPENDENCY_REPORT,
  DEPENDENCY_METADATA_BLOCK_ID,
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
const apk = (ids) => zip({ "assets/index.android.bundle": bundle }, { block: signingBlock(ids) });
const aab = (files = {}) =>
  zip({ "base/assets/index.android.bundle": bundle, [BUNDLE_DEPENDENCY_REPORT]: "deps", ...files });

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
  const withoutReport = zip({ "base/assets/index.android.bundle": bundle });
  const { failures } = checkReleaseArtifacts(apk([]), withoutReport, EAS);
  assert.deepEqual(failures, ["APK: no v2 signature in the APK Signing Block", `AAB: no ${BUNDLE_DEPENDENCY_REPORT}`]);
});

test("fails bundles built without the production entitlement keys", () => {
  const plain = "var keys='{}';";
  const { failures } = checkReleaseArtifacts(
    zip({ "assets/index.android.bundle": plain }, { block: signingBlock([APK_SIGNATURE_V2_BLOCK_ID]) }),
    zip({ "base/assets/index.android.bundle": plain, [BUNDLE_DEPENDENCY_REPORT]: "deps" }),
    EAS,
  );
  assert.deepEqual(failures, [`APK: bundle lacks production entitlement kid ${KID}`, `AAB: bundle lacks production entitlement kid ${KID}`]);
});

test("refuses a production profile with no entitlement keys and an APK with no Signing Block", () => {
  assert.throws(() => checkReleaseArtifacts(apk([APK_SIGNATURE_V2_BLOCK_ID]), aab(), { build: {} }), /no entitlement key ids/);
  assert.throws(() => signingBlockPairIds(zip({ a: "1" })), /no APK Signing Block/);
});
