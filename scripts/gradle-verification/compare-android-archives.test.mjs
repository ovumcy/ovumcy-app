// Run with: node --test scripts/gradle-verification/compare-android-archives.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { Buffer } from "node:buffer";
import { deflateRawSync } from "node:zlib";

import { compareArchives, readZipEntries } from "./compare-android-archives.mjs";

// Minimal zip writer; CRC fields stay zero because the reader does not use them.
function zip(files, { deflate = false, comment = "" } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuffer = Buffer.from(name);
    const data = Buffer.from(content);
    const stored = deflate ? deflateRawSync(data) : data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(stored.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuffer, stored);
    centrals.push(central, nameBuffer);
    offset += 30 + nameBuffer.length + stored.length;
  }
  const centralBuffer = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(Buffer.byteLength(comment), 20);
  return Buffer.concat([...locals, centralBuffer, eocd, Buffer.from(comment)]);
}

test("reads stored and deflated entries to the same content hashes", () => {
  const files = { "classes.dex": "dex bytes", "res/a.xml": "<a/>" };
  assert.deepEqual(readZipEntries(zip(files)), readZipEntries(zip(files, { deflate: true, comment: "x" })));
});

test("the same contents compare identical even when compression differs", () => {
  const result = compareArchives(zip({ a: "1", b: "2" }), zip({ a: "1", b: "2" }, { deflate: true }));
  assert.equal(result.contentsIdentical, true);
  assert.equal(result.identicalFiles, false);
});

test("a changed, added or removed entry is a difference", () => {
  const result = compareArchives(zip({ a: "1", b: "2", c: "3" }), zip({ a: "1", b: "X", d: "4" }));
  assert.equal(result.contentsIdentical, false);
  assert.deepEqual(result.differ, ["b"]);
  assert.deepEqual(result.onlyInA, ["c"]);
  assert.deepEqual(result.onlyInB, ["d"]);
});

test("signature files are reported apart and do not decide the verdict", () => {
  const result = compareArchives(
    zip({ "classes.dex": "same", "META-INF/CERT.SF": "one", "META-INF/CERT.RSA": "sig1" }),
    zip({ "classes.dex": "same", "META-INF/CERT.SF": "two", "META-INF/KEY.EC": "sig2" }),
  );
  assert.equal(result.contentsIdentical, true);
  assert.deepEqual(result.signatureFiles.sort(), ["META-INF/CERT.RSA", "META-INF/CERT.SF", "META-INF/KEY.EC"]);
});

test("META-INF/MANIFEST.MF is content, not a signature file", () => {
  const result = compareArchives(zip({ "META-INF/MANIFEST.MF": "a" }), zip({ "META-INF/MANIFEST.MF": "b" }));
  assert.deepEqual(result.differ, ["META-INF/MANIFEST.MF"]);
});

test("a file that is not a zip is refused", () => {
  assert.throws(() => readZipEntries(Buffer.from("not a zip at all, just some text bytes")), /not a zip archive/);
});
