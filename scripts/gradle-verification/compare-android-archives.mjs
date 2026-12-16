#!/usr/bin/env node
// Compares two APKs or AABs entry by entry: the sha256 of every entry's
// uncompressed content. Signature files (META-INF/*.SF, *.RSA, *.EC, *.DSA)
// are listed apart, because they depend on the signing key and, for a bundle,
// on the signing time; everything else must match for the build to count as
// reproduced. Usage: compare-android-archives.mjs <a> <b> [--json]
// Exit 0: contents identical. Exit 1: they differ. Exit 2: usage or a broken archive.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const SIGNATURE_FILE = /^META-INF\/[^/]+\.(?:SF|RSA|EC|DSA)$/i;

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

export function findEndOfCentralDirectory(buffer) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 0xffff); i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip archive: no end-of-central-directory record");
  const count = buffer.readUInt16LE(eocd + 10);
  const offset = buffer.readUInt32LE(eocd + 16);
  if (count === 0xffff || offset === 0xffffffff) throw new Error("zip64 archives are not supported");
  return { count, offset };
}

export function* zipEntries(buffer) {
  const { count, offset } = findEndOfCentralDirectory(buffer);
  let at = offset;
  for (let n = 0; n < count; n += 1) {
    if (buffer.readUInt32LE(at) !== CENTRAL) throw new Error(`bad central directory entry at ${at}`);
    const method = buffer.readUInt16LE(at + 10);
    const compressedSize = buffer.readUInt32LE(at + 20);
    const size = buffer.readUInt32LE(at + 24);
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const commentLength = buffer.readUInt16LE(at + 32);
    const localOffset = buffer.readUInt32LE(at + 42);
    const name = buffer.toString("utf8", at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extraLength + commentLength;

    if (buffer.readUInt32LE(localOffset) !== LOCAL) throw new Error(`bad local header for ${name}`);
    const start = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
    const raw = buffer.subarray(start, start + compressedSize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = inflateRawSync(raw);
    else throw new Error(`${name}: unsupported compression method ${method}`);
    if (data.length !== size) throw new Error(`${name}: size mismatch after decompression`);
    yield { name, data };
  }
}

export function readZipEntries(buffer) {
  const entries = new Map();
  for (const { name, data } of zipEntries(buffer)) {
    if (entries.has(name)) throw new Error(`duplicate entry ${name}`);
    entries.set(name, sha256(data));
  }
  return entries;
}

export function compareArchives(a, b) {
  const left = readZipEntries(a);
  const right = readZipEntries(b);
  const result = { identicalFiles: sha256(a) === sha256(b), onlyInA: [], onlyInB: [], differ: [], signatureFiles: [] };
  for (const [name, hash] of left) {
    if (SIGNATURE_FILE.test(name)) {
      if (right.get(name) !== hash) result.signatureFiles.push(name);
    } else if (!right.has(name)) result.onlyInA.push(name);
    else if (right.get(name) !== hash) result.differ.push(name);
  }
  for (const name of right.keys()) {
    if (left.has(name)) continue;
    if (SIGNATURE_FILE.test(name)) result.signatureFiles.push(name);
    else result.onlyInB.push(name);
  }
  result.contentsIdentical = result.onlyInA.length + result.onlyInB.length + result.differ.length === 0;
  result.entries = left.size;
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [a, b] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  if (!a || !b) {
    console.error("usage: compare-android-archives.mjs <a> <b> [--json]");
    process.exit(2);
  }
  let result;
  try {
    result = compareArchives(readFileSync(a), readFileSync(b));
  } catch (error) {
    console.error(`compare-android-archives: ${error.message}`);
    process.exit(2);
  }
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`${a} vs ${b}: ${result.entries} entries`);
    console.log(`byte-identical files: ${result.identicalFiles ? "yes" : "no"}`);
    console.log(`identical contents (signature files aside): ${result.contentsIdentical ? "yes" : "no"}`);
    for (const key of ["onlyInA", "onlyInB", "differ", "signatureFiles"]) {
      for (const name of result[key]) console.log(`  ${key}: ${name}`);
    }
  }
  process.exit(result.contentsIdentical ? 0 : 1);
}
