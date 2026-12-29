// Run with: node --test scripts/security-evidence/lib.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildRows,
  cisLeaves,
  csvToMatrix,
  matrixToCsv,
  mergeRows,
  parseMasvs,
  parseMaswe,
  validateCatalog,
  validateFindings,
  validateMatrix,
  validateRegister,
} from "./lib.mjs";
// The workflow names its test files; this one reaches it through here.
import "./release-results.test.mjs";

const components = {
  "app-android": { platform: "android", standards: { MASWE: "APP-1" } },
  "app-ios": { platform: "ios", standards: { MASWE: "APP-1" } },
  "srv": { standards: { ASVS: "SRV-1" } },
};
const catalog = {
  standards: [
    {
      key: "MASWE",
      version: "v1",
      entries: [
        { id: "MASWE-0001", level: "L2", group: "Storage", parents: ["MASVS-STORAGE-1"], platforms: ["android", "ios"], tests: { android: ["MASTG-TEST-0001"], ios: [] } },
        { id: "MASWE-0032", level: "R", group: "Code", parents: ["MASVS-CODE-1"], platforms: ["android"], tests: { android: [], ios: [] } },
      ],
    },
    { key: "ASVS", version: "5.0.0", entries: [{ id: "V1.1.1", level: "L2", group: "V1 Encoding", parents: ["V1.1"] }] },
  ],
};

const COMMIT = "a".repeat(40);
const evidence = (over = {}) => ({
  id: "EV-0001",
  date: "2026-12-16",
  component: "srv",
  source: { repository: "ovumcy/x", commit: COMMIT },
  artifact: null,
  tool: { name: "jest", version: "30.0.0" },
  command: "npm test",
  result: "pass",
  output: { location: "public:evidence/EV-0001.txt", sha256: "b".repeat(64), visibility: "public" },
  ...over,
});
const finding = (over = {}) => ({
  id: "SF-0001",
  title: "t",
  severity: "high",
  confidence: "confirmed",
  component: "srv",
  source_refs: [{ repository: "ovumcy/x", commit: COMMIT, path: "a.go", line: 1 }],
  evidence_ids: ["EV-0001"],
  impact: "i",
  reproduction: "withheld",
  remediation: { status: "open", issue: "SRV-2" },
  ...over,
});

test("rows follow component platform and standard", () => {
  const rows = buildRows(catalog, components);
  assert.deepEqual(
    rows.map((r) => `${r.standard} ${r.requirement_id} ${r.component} ${r.test_ids}`),
    [
      "MASWE MASWE-0001 app-android MASTG-TEST-0001",
      "MASWE MASWE-0032 app-android ",
      "MASWE MASWE-0001 app-ios ",
      "ASVS V1.1.1 srv ",
    ],
  );
  assert.ok(rows.every((r) => r.status === "NOT TESTED"));
});

test("merge keeps results and refuses to drop a row that has one", () => {
  const gen = buildRows(catalog, components);
  const old = gen.map((r) => ({ ...r }));
  old[3] = { ...old[3], status: "PASS", evidence_ids: "EV-0001" };
  old.push({ ...old[0], requirement_id: "MASWE-9999", status: "FAIL" });
  const { rows, dropped } = mergeRows(gen, old);
  assert.equal(rows[3].status, "PASS");
  assert.equal(rows[3].evidence_ids, "EV-0001");
  assert.deepEqual(dropped.map((r) => r.requirement_id), ["MASWE-9999"]);
});

test("csv round-trips quotes, commas and newlines", () => {
  const rows = buildRows(catalog, components);
  rows[0].notes = 'needs "device", see\nlog';
  assert.deepEqual(csvToMatrix(matrixToCsv(rows)), rows);
});

test("matrix: PASS without evidence, unknown ids and drift are errors", () => {
  const expected = buildRows(catalog, components);
  const rows = expected.map((r) => ({ ...r }));
  rows[0].status = "PASS";
  rows[1].status = "FAIL";
  rows[1].evidence_ids = "EV-0404";
  rows[2].status = "BLOCKED";
  rows[3].level = "L1";
  const errors = validateMatrix(rows, expected, new Set(), new Set());
  assert.ok(errors.some((e) => e.includes("PASS needs an evidence id")));
  assert.ok(errors.some((e) => e.includes("FAIL needs a finding id")));
  assert.ok(errors.some((e) => e.includes("EV-0404 is not in the register")));
  assert.ok(errors.some((e) => e.includes("BLOCKED needs a reason")));
  assert.ok(errors.some((e) => e.includes("column level")));
});

test("matrix: missing, extra, duplicate rows and unknown status", () => {
  const expected = buildRows(catalog, components);
  const rows = [expected[0], expected[0], { ...expected[1], status: "DONE" }, { ...expected[2], requirement_id: "MASWE-7777" }];
  const errors = validateMatrix(rows, expected, new Set(), new Set());
  assert.ok(errors.some((e) => e.includes("duplicate row")));
  assert.ok(errors.some((e) => e.includes('status "DONE"')));
  assert.ok(errors.some((e) => e.includes("MASWE-7777|app-ios is not in the catalog")));
  assert.ok(errors.some((e) => e.includes("V1.1.1|srv is missing")));
});

test("matrix: a complete PASS row validates", () => {
  const expected = buildRows(catalog, components);
  const rows = expected.map((r) => ({ ...r }));
  rows[3] = { ...rows[3], status: "PASS", evidence_ids: "EV-0001" };
  assert.deepEqual(validateMatrix(rows, expected, new Set(["EV-0001"]), new Set()), []);
});

test("register entry needs full commit, digest form, tool version and output hash", () => {
  assert.deepEqual(validateRegister({ entries: [evidence()] }, components), []);
  const bad = evidence({
    source: { repository: "ovumcy/x", commit: "abc1234" },
    artifact: { name: "app.apk", digest: "md5:00" },
    tool: { name: "jest" },
    output: { location: "x", sha256: "", visibility: "internal" },
  });
  const errors = validateRegister({ entries: [bad, evidence()] }, components);
  for (const part of ["40-hex", "sha256:<64 hex>", "tool.version", "output.sha256", "visibility", "duplicate id"]) {
    assert.ok(errors.some((e) => e.includes(part)), part);
  }
});

test("public findings withhold reproduction until fixed", () => {
  const ev = new Set(["EV-0001"]);
  assert.deepEqual(validateFindings({ findings: [finding()] }, components, ev), []);
  const leaked = finding({ reproduction: "curl ..." });
  assert.ok(validateFindings({ findings: [leaked] }, components, ev).some((e) => e.includes("withheld")));
  const fixed = finding({ reproduction: "steps", remediation: { status: "fixed", issue: "SRV-2" } });
  assert.deepEqual(validateFindings({ findings: [fixed] }, components, ev), []);
  const orphan = finding({ evidence_ids: ["EV-0009"], severity: "severe" });
  const errors = validateFindings({ findings: [orphan] }, components, ev);
  assert.ok(errors.some((e) => e.includes("EV-0009")));
  assert.ok(errors.some((e) => e.includes("severity")));
});

test("upstream parsers read the shapes the pinned files use", () => {
  const masvs = parseMasvs(
    ["groups:", "- id: MASVS-STORAGE", "  index: 1", "  title: Storage", "  controls:", "  - id: MASVS-STORAGE-1", "    statement: x"].join("\n"),
  );
  assert.deepEqual(masvs, { groups: { "MASVS-STORAGE": "Storage" }, controls: [{ id: "MASVS-STORAGE-1", group: "MASVS-STORAGE" }] });
  const maswe = parseMaswe(
    [
      "weaknesses:",
      "  MASWE-0001:",
      "    id: MASWE-0001",
      "    platform:",
      "    - android",
      "    profiles: [L1, L2]",
      "    mappings:",
      "      masvs-v1:",
      "      - MSTG-STORAGE-2",
      "      masvs-v2:",
      "      - MASVS-STORAGE-1",
      "      cwe:",
      "      - 200",
    ].join("\n"),
  );
  assert.deepEqual(maswe, [{ id: "MASWE-0001", platforms: ["android"], profiles: ["L1", "L2"], masvs: ["MASVS-STORAGE-1"] }]);
  assert.deepEqual(
    cisLeaves([{ id: "4" }, { id: "4.1" }, { id: "4.10" }, { id: "5" }]).map((e) => e.id),
    ["4.1", "4.10", "5"],
  );
});

test("catalog must match pinned versions and entry counts", () => {
  const sources = { MASWE: { version: "v1", entries: 2 }, ASVS: { version: "5.0.0", entries: 1 } };
  assert.deepEqual(validateCatalog(catalog, sources), []);
  const trimmed = { standards: [{ ...catalog.standards[0], entries: [catalog.standards[0].entries[0]] }, catalog.standards[1]] };
  assert.ok(validateCatalog(trimmed, sources).some((e) => e.includes("MASWE has 1 entries")));
  assert.ok(validateCatalog(catalog, { MASWE: sources.MASWE }).some((e) => e.includes("ASVS has no pinned")));
});

test("merge refuses to drop an annotated NOT TESTED row", () => {
  const gen = buildRows(catalog, components);
  const old = [{ ...gen[0], requirement_id: "MASWE-9998", notes: "needs device" }];
  assert.equal(mergeRows(gen, old).dropped.length, 1);
});

test("register entry must state artifact; accepted finding needs a rationale", () => {
  const { artifact: _omit, ...noArtifact } = evidence();
  assert.ok(validateRegister({ entries: [noArtifact] }, components).some((e) => e.includes("artifact required")));
  const accepted = finding({ remediation: { status: "accepted" } });
  const errors = validateFindings({ findings: [accepted] }, components, new Set(["EV-0001"]));
  assert.ok(errors.some((e) => e.includes("rationale")));
});

test("the committed register, findings and matrix validate", () => {
  const read = (n) => readFileSync(new URL(`../../docs/security/evidence/${n}`, import.meta.url), "utf8");
  const comps = JSON.parse(read("components.json"));
  const register = JSON.parse(read("EVIDENCE_REGISTER.json"));
  const findings = JSON.parse(read("SECURITY_FINDINGS.json"));
  const ev = new Set(register.entries.map((e) => e.id));
  const rows = csvToMatrix(read("OWASP_COVERAGE_MATRIX.csv"));
  const expected = buildRows(JSON.parse(read("catalog.json")), comps);
  assert.deepEqual(validateRegister(register, comps), []);
  assert.deepEqual(validateFindings(findings, comps, ev), []);
  assert.deepEqual(validateMatrix(rows, expected, ev, new Set(findings.findings.map((f) => f.id))), []);
});
