// Rebuilds docs/security/evidence/catalog.json from the upstream standards pinned in
// docs/security/evidence/sources.json. Every file is checked against its pinned sha256 and every
// checkout against its pinned commit before a single id is read.
//
//   node scripts/security-evidence/build-catalog.mjs <source-dir>
//
// <source-dir> holds the downloaded release assets and the `mastg` and `docker-bench-security`
// checkouts; docs/security/evidence/README.md lists the commands that fill it.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  asvsLevel,
  cisLeaves,
  parseFrontmatter,
  parseMasvs,
  parseMaswe,
  scvsLevel,
  sha256,
} from "./lib.mjs";

const EVIDENCE_DIR = new URL("../../docs/security/evidence/", import.meta.url);
const srcDir = process.argv[2];
if (!srcDir) {
  console.error("usage: build-catalog.mjs <source-dir>");
  process.exit(2);
}

const sources = JSON.parse(readFileSync(new URL("sources.json", EVIDENCE_DIR), "utf8"));

const pinnedFile = (src) => {
  const buf = readFileSync(join(srcDir, src.file));
  const got = sha256(buf);
  if (got !== src.sha256) throw new Error(`${src.file}: sha256 ${got}, pinned ${src.sha256}`);
  return buf.toString("utf8");
};

const pinnedCheckout = (src) => {
  const dir = join(srcDir, src.checkout);
  const head = execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  if (head !== src.commit) throw new Error(`${src.checkout}: HEAD ${head}, pinned ${src.commit}`);
  return dir;
};

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
  );

const standards = [];

// MASVS controls, MASWE weaknesses, MASTG tests (v2 tests only; v1 tests are all deprecated).
{
  const masvs = parseMasvs(pinnedFile(sources.MASVS));
  const maswe = parseMaswe(pinnedFile(sources.MASWE));
  const mastgDir = pinnedCheckout(sources.MASTG);
  const tests = walk(join(mastgDir, "tests-beta"))
    .filter((p) => /MASTG-TEST-\d+\.md$/.test(p))
    .map((p) => parseFrontmatter(readFileSync(p, "utf8")))
    .filter((t) => t.id && !["deprecated", "placeholder"].includes(t.status));

  const testsFor = (weaknessIds) => {
    const by = { android: new Set(), ios: new Set() };
    for (const t of tests) if (weaknessIds.includes(t.weakness) && by[t.platform]) by[t.platform].add(t.id);
    return { android: [...by.android].sort(), ios: [...by.ios].sort() };
  };

  standards.push({
    key: "MASVS",
    version: sources.MASVS.version,
    entries: masvs.controls.map((c) => {
      const weaknesses = maswe.filter((w) => w.masvs.includes(c.id)).map((w) => w.id);
      return { id: c.id, group: masvs.groups[c.group], parents: [], tests: testsFor(weaknesses) };
    }),
  });
  standards.push({
    key: "MASWE",
    version: sources.MASWE.version,
    entries: maswe.map((w) => {
      if (w.masvs.length === 0) throw new Error(`${w.id} maps to no MASVS control`);
      const group = masvs.controls.find((c) => c.id === w.masvs[0])?.group;
      return {
        id: w.id,
        level: w.profiles.join(";"),
        group: masvs.groups[group],
        parents: w.masvs,
        platforms: w.platforms.length ? w.platforms : ["android", "ios"],
        tests: testsFor([w.id]),
      };
    }),
  });
}

// ASVS 5.0
{
  const asvs = JSON.parse(pinnedFile(sources.ASVS));
  standards.push({
    key: "ASVS",
    version: sources.ASVS.version,
    entries: asvs.requirements.map((r) => ({
      id: r.req_id,
      level: asvsLevel(r.L),
      group: `${r.chapter_id} ${r.chapter_name}`,
      parents: [r.section_id],
    })),
  });
}

// API Security Top 10: ten fixed ids, verified against the pinned edition directory.
standards.push({
  key: "API-TOP10",
  version: sources["API-TOP10"].version,
  entries: sources["API-TOP10"].ids.map((id) => ({ id })),
});

// SCVS 1.0
{
  const scvs = JSON.parse(pinnedFile(sources.SCVS));
  standards.push({
    key: "SCVS",
    version: sources.SCVS.version,
    entries: scvs.map((r) => {
      const chapter = r.file.match(/-(V\d+)-(.+)\.md$/);
      return {
        id: r.id,
        level: scvsLevel(r),
        group: `${chapter[1]} ${chapter[2].replace(/_/g, " ")}`,
      };
    }),
  });
}

// SLSA v1.0 build track: the levels are the spec's identifiers.
standards.push({
  key: "SLSA",
  version: sources.SLSA.version,
  entries: sources.SLSA.ids.map((id) => ({ id })),
});

// CIS Docker Benchmark ids, through docker-bench-security's check list (sections 1-7).
{
  const dir = pinnedCheckout(sources["CIS-DOCKER"]);
  const entries = [];
  for (const f of readdirSync(join(dir, "tests")).filter((n) => /^[1-7]_.+\.sh$/.test(n)).sort()) {
    const text = readFileSync(join(dir, "tests", f), "utf8");
    const group = f.replace(/^\d+_/, "").replace(/\.sh$/, "").replace(/_/g, " ");
    for (const m of text.matchAll(/local id="([\d.]+)"/g)) entries.push({ id: m[1], group: `${f[0]} ${group}` });
  }
  standards.push({ key: "CIS-DOCKER", version: sources["CIS-DOCKER"].version, entries: cisLeaves(entries) });
}

for (const s of standards) {
  const ids = s.entries.map((e) => e.id);
  if (new Set(ids).size !== ids.length) throw new Error(`${s.key}: duplicate ids`);
  if (sources[s.key].entries !== ids.length) {
    console.error(`${s.key}: ${ids.length} entries; pin "entries": ${ids.length} in sources.json after review`);
    process.exitCode = 1;
  }
  console.log(`${s.key} ${s.version}: ${ids.length} entries`);
}

writeFileSync(new URL("catalog.json", EVIDENCE_DIR), JSON.stringify({ standards }, null, 1) + "\n");
