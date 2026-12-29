// Run with: node --test scripts/security-evidence/release-results.test.mjs
// lib.test.mjs imports this file, so the workflow that runs that one runs these as well.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { readJson } from "./files.mjs";
import { validate } from "./json-schema.mjs";
import { buildRows, STATUSES } from "./lib.mjs";
import {
  anchorsOf,
  buildResults,
  checkRegister,
  expectedRows,
  gitAt,
  isDocument,
  PIPELINE_FIELDS,
  SCHEMA,
  serialize,
  TABLE_SCHEMA,
  verifyFile,
} from "./release-results.mjs";

const SAMPLE = "samples/INVENTED-VALUES.release-results.v1.json";

// Everything below is invented: the requirement identifiers do not exist in ASVS.
const RELEASE = "1".repeat(40);
const GENERATOR = "2".repeat(40);
const SAME_CODE = "6".repeat(40); // only documents changed since
const OTHER_CODE = "7".repeat(40);
const LAST_MAJOR = "8".repeat(40); // shipped in v8.4.0
const FOREIGN_CODE = "9".repeat(40); // newer than the release, or on a branch it does not contain
const UNKNOWN = "a".repeat(40);

const sources = { ASVS: { version: "5.0.0", sha256: "b".repeat(64), entries: 7 } };
const catalog = {
  standards: [
    {
      key: "ASVS",
      version: "5.0.0",
      entries: ["L1", "L2", "L1", "L1", "L2", "L2", "L3"].map((level, i) => ({ id: `V0.0.${i + 1}`, level })),
    },
  ],
};

const fakeGit = {
  commitExists: (id) => [RELEASE, SAME_CODE, OTHER_CODE, LAST_MAJOR, FOREIGN_CODE].includes(id),
  tagCommit: (tag) => ({ "v9.9.0": RELEASE, "v8.4.0": LAST_MAJOR })[tag] ?? null,
  tagsContaining: (id) => (id === LAST_MAJOR ? ["v8.4.0", "v9.9.0"] : ["v9.9.0"]),
  isAncestor: (older, newer) => newer === RELEASE && older !== FOREIGN_CODE,
  changedPaths: (from) => (from === SAME_CODE ? ["CHANGELOG.md", "docs/self-hosted.md"] : ["CHANGELOG.md", "main.go"]),
  read: (id, path) => {
    const documents = {
      "docs/limits.md": id === SAME_CODE ? "# Limits\n" : "# Limits\n\n## Your part (as operator)\n",
      ...(id === RELEASE && { "docs/model.md": "# Model\n" }),
      ...(id !== RELEASE && { "docs/removed.md": "# Removed\n" }),
    };
    return Object.hasOwn(documents, path) ? Buffer.from(documents[path]) : null;
  },
};

const assessed = (over = {}) => ({ commit: OTHER_CODE, date: "2029-12-20", method: "internal-ai-assisted", ...over });
const row = (id, over = {}) => ({
  standard: "ASVS",
  id,
  component: "web-server",
  status: "PASS",
  assessed: assessed(),
  evidence: [{ kind: "ci_test", ref: "internal/api.TestExample" }],
  reason: null,
  reason_ref: null,
  ...over,
});
const run = (id, over = {}) => ({
  id,
  date: "2029-12-20",
  component: "web-server",
  source: { repository: "ovumcy/ovumcy-web", commit: OTHER_CODE },
  artifact: null,
  tool: { name: "example", version: "1.0" },
  command: "example run",
  result: "pass",
  output: { location: "example/output.txt", sha256: "c".repeat(64), visibility: "public" },
  ...over,
});

function inputs() {
  return {
    product: "web",
    catalog,
    sources,
    git: fakeGit,
    generatorCommit: GENERATOR,
    registerCommit: RELEASE,
    table: {
      product: "web",
      requirements: [
        row("V0.0.1"),
        row("V0.0.2", {
          status: "PARTIAL",
          evidence: [
            { kind: "recorded_run", ref: "EV-0001" },
            { kind: "document", ref: "docs/limits.md#your-part-as-operator" },
          ],
          reason: "operator_duty",
          reason_ref: "docs/limits.md#your-part-as-operator",
          finding_ids: ["SF-0001"],
          notes: "an invented note",
        }),
        row("V0.0.3", {
          status: "PARTIAL",
          evidence: [{ kind: "recorded_run", ref: "EV-0002" }],
          reason: "withheld_until_fixed",
        }),
        row("V0.0.4", { assessed: assessed({ date: "2028-11-30" }) }),
        row("V0.0.5", {
          evidence: [
            { kind: "ci_test", ref: "internal/api.TestExample" },
            { kind: "recorded_run", ref: "EV-0001" },
          ],
        }),
      ],
      findings: { as_of: "2030-01-01", open: { critical: 0, high: 0, medium: 1, low: 3, info: 2 } },
    },
    evidence: {
      entries: [
        run("EV-0001", {
          artifact: { name: "example", digest: `sha256:${"d".repeat(64)}` },
          requirements: ["ASVS|V0.0.2|web-server"],
          notes: "an invented note",
        }),
        run("EV-0002", {
          source: { repository: "ovumcy/ovumcy-web", commit: SAME_CODE },
          result: "partial",
          output: { location: "example/private.txt", sha256: "e".repeat(64), visibility: "private" },
        }),
      ],
    },
    pipeline: {
      release: { tag: "v9.9.0", commit: RELEASE, prerelease: false },
      generated: {
        at: "2030-01-02T10:00:00Z",
        kind: "release",
        supersedes: null,
        workflow: "ovumcy/ovumcy-web/.github/workflows/release-binaries.yml@refs/tags/v9.9.0",
        run_url: "https://github.com/ovumcy/ovumcy-web/actions/runs/1",
      },
      artifacts: [{ name: "ghcr.io/ovumcy/ovumcy-web", type: "oci-image", digest: `sha256:${"3".repeat(64)}` }],
      components: [{ format: "SPDX", subject: `sha256:${"4".repeat(64)}`, sha256: "5".repeat(64), packages: 42 }],
      pipeline_checks: [
        {
          id: "test",
          result: "pass",
          commit: RELEASE,
          run_url: "https://github.com/ovumcy/ovumcy-web/actions/runs/2",
          finished_at: "2030-01-02T08:00:00Z",
        },
        { id: "e2e (firefox)", result: "not_run", commit: null, run_url: null, finished_at: null },
      ],
      documents: [
        { topic: "known-limits", path: "docs/limits.md" },
        { topic: "threat-model", path: "docs/model.md" },
      ],
      test_results: [
        { ref: "internal/api.TestExample", result: "pass", commit: RELEASE, finished_at: "2030-01-02T08:00:00Z" },
      ],
    },
  };
}

// Builds from the invented inputs after `change` has edited a copy of them.
function build(change = () => {}) {
  const input = inputs();
  change(input);
  return buildResults(input);
}
const built = (change) => {
  const { errors, file } = build(change);
  assert.deepEqual(errors, []);
  return file;
};
const refused = (change, message) => {
  const { errors, file } = build(change);
  assert.equal(file, null);
  assert.ok(errors.some((error) => message.test(error)), `expected ${message}, got:\n${errors.join("\n")}`);
};
const byId = (file, id) => file.requirements.find((r) => r.id === id);

test("the sample is what the generator makes of the invented inputs", () => {
  const file = built();
  assert.deepEqual(validate(file, SCHEMA), []);
  assert.deepEqual(JSON.parse(serialize(file)), readJson(SAMPLE));
});

// --- Nothing typed in the register leaks ---

const leaves = (value, path = []) =>
  value !== null && typeof value === "object"
    ? Object.entries(value).flatMap(([name, child]) => leaves(child, [...path, name]))
    : [path];
const parentOf = (root, path) => path.slice(0, -1).reduce((node, name) => node[name], root);
const fieldsOf = (schema) => [
  ...Object.entries(schema.properties ?? {}).flatMap(([name, child]) => [name, ...fieldsOf(child)]),
  ...(schema.items ? fieldsOf(schema.items) : []),
  ...(schema.oneOf ?? []).flatMap(fieldsOf),
];

test("a marker in any register field never reaches the file", () => {
  const MARKER = "MARKER-0f3a";
  let reached = 0;
  for (const side of ["table", "evidence"]) {
    for (const path of leaves(inputs()[side])) {
      const { errors, file } = build((input) => {
        parentOf(input[side], path)[path.at(-1)] = MARKER;
      });
      if (file) {
        reached += 1;
        assert.ok(!JSON.stringify(file).includes(MARKER), `${side}.${path.join(".")} reached the file`);
      } else assert.ok(errors.length > 0);
    }
  }
  // The free fields: notes, command, tool, artifact name, output location, listed requirements.
  assert.ok(reached >= 9, `only ${reached} fields accepted the marker, so little was tested`);
});

test("the invented register uses every field a register may have", () => {
  const input = inputs();
  const used = new Set([...leaves(input.table), ...leaves(input.evidence)].flat());
  const allowed = [...fieldsOf(TABLE_SCHEMA), ...fieldsOf(readJson("evidence-register.schema.json"))];
  assert.deepEqual(allowed.filter((name) => !used.has(name)), []);
});

test("a register that carries a pipeline field is refused, at any depth", () => {
  for (const name of PIPELINE_FIELDS) {
    const message = new RegExp(`${name}: filled by the pipeline or computed`);
    refused((input) => (input.table[name] = "yes"), message);
    refused((input) => (input.table.requirements[0].evidence[0][name] = "yes"), message);
    refused((input) => (input.evidence.entries[0][name] = "yes"), message);
  }
});

test("a mapped test carries no typed result", () => {
  refused((input) => (input.table.requirements[0].evidence[0].result = "pass"), /evidence\[0\]: matches 0/);
});

test("an unknown field is refused in the register, in the pipeline values and in the file", () => {
  refused((input) => (input.table.requirements[0].comment = "x"), /requirements\[0\]\.comment: unknown field/);
  refused((input) => (input.evidence.entries[0].comment = "x"), /entries\[0\]\.comment: unknown field/);
  refused((input) => (input.pipeline.release.comment = "x"), /release\.comment: unknown field/);
  refused((input) => (input.pipeline.test_results[0].comment = "x"), /test_results\[0\]\.comment: unknown field/);

  const objects = (value) =>
    value !== null && typeof value === "object"
      ? [...(Array.isArray(value) ? [] : [value]), ...Object.values(value).flatMap(objects)]
      : [];
  const count = objects(built()).length;
  for (let i = 0; i < count; i++) {
    const file = structuredClone(built());
    objects(file)[i].comment = "x";
    assert.notDeepEqual(validate(file, SCHEMA), [], `object ${i} takes an unknown field`);
  }
});

test("no field of the file takes free text", () => {
  const sentence = "The login page can be bypassed with a crafted header";
  const file = built();
  for (const path of leaves(file)) {
    const copy = structuredClone(file);
    parentOf(copy, path)[path.at(-1)] = sentence;
    assert.notDeepEqual(validate(copy, SCHEMA), [], `${path.join(".")} takes a sentence`);
  }
});

// --- A result needs its proof ---

test("PASS needs evidence, and evidence that passed", () => {
  refused((input) => (input.table.requirements[0].evidence = []), /V0\.0\.1.*evidence: lacks an item/);
  refused(
    (input) => (input.table.requirements[0].evidence = [{ kind: "document", ref: "docs/limits.md" }]),
    /V0\.0\.1.*evidence: lacks an item/,
  );
  refused((input) => (input.evidence.entries[0].result = "fail"), /V0\.0\.5.*evidence\[1\]\.result/);
});

test("evidence that is not in the register is refused", () => {
  refused((input) => (input.table.requirements[1].evidence[0].ref = "EV-0009"), /EV-0009 is not in the evidence register/);
});

test("an unknown commit is refused", () => {
  refused((input) => (input.table.requirements[0].assessed.commit = UNKNOWN), /V0\.0\.1.*assessed commit is not in/);
  refused((input) => (input.evidence.entries[0].source.commit = UNKNOWN), /EV-0001 commit is not in/);
});

test("a result from code that is not in the release is refused", () => {
  refused((input) => (input.table.requirements[0].assessed.commit = FOREIGN_CODE), /assessed commit holds code that is not/);
  refused((input) => (input.evidence.entries[0].source.commit = FOREIGN_CODE), /EV-0001 commit holds code that is not/);
});

test("a run on another repository is refused", () => {
  refused((input) => (input.evidence.entries[0].source.repository = "ovumcy/ovumcy-app"), /EV-0001 ran on another repository/);
});

test("a date in the future is refused", () => {
  refused((input) => (input.table.requirements[0].assessed.date = "2030-01-03"), /assessed date is in the future/);
  refused((input) => (input.evidence.entries[0].date = "2030-01-03"), /EV-0001 date is in the future/);
  refused((input) => (input.table.findings.as_of = "2030-01-03"), /as_of: date is in the future/);
});

test("a mapped test has to run and pass on the release commit", () => {
  refused((input) => (input.pipeline.test_results = []), /TestExample did not run/);
  refused((input) => (input.pipeline.test_results[0].result = "not_run"), /TestExample did not run/);
  refused((input) => (input.pipeline.test_results[0].result = "fail"), /TestExample failed/);
  refused((input) => (input.pipeline.test_results[0].commit = SAME_CODE), /TestExample ran on another commit/);
  refused((input) => input.pipeline.test_results.push({ ...input.pipeline.test_results[0], result: "fail" }), /reported twice/);
});

test("a document has to exist at the release commit, with the heading named", () => {
  refused((input) => (input.table.requirements[1].reason_ref = "docs/none.md"), /reason_ref: document does not exist/);
  refused((input) => (input.table.requirements[1].reason_ref = "docs/limits.md#none"), /reason_ref: document has no such heading/);
  refused((input) => (input.table.requirements[1].evidence[1].ref = "docs/none.md"), /docs\/none\.md: document does not exist/);
  refused((input) => (input.pipeline.documents[0].path = "docs/none.md"), /document docs\/none\.md: does not exist/);
});

test("a document used as evidence has to exist at the assessed commit too", () => {
  const evidence = (ref) => (input) => (input.table.requirements[1].evidence[1].ref = ref);
  refused(evidence("docs/removed.md"), /docs\/removed\.md: document does not exist at the release commit/);
  refused(evidence("docs/model.md"), /docs\/model\.md: document does not exist at the assessed commit/);
  refused((input) => (input.table.requirements[1].assessed.commit = SAME_CODE), /no such heading at the assessed commit/);
  // The reason points a reader of this release to a document, so only the release counts.
  built((input) => (input.table.requirements[1].reason_ref = "docs/model.md"));
});

test("a requirement outside the scope, or listed twice, is refused", () => {
  refused((input) => (input.table.requirements[0].id = "V0.0.7"), /V0\.0\.7.*not a requirement in the scope/);
  refused((input) => (input.table.requirements[0].id = "V9.9.9"), /V9\.9\.9.*not a requirement in the scope/);
  refused((input) => (input.table.requirements[0].id = "V0.0.5"), /V0\.0\.5.*listed twice/);
});

// --- What is computed ---

test("rechecked says how much of the evidence is about this release", () => {
  const file = built();
  assert.equal(byId(file, "V0.0.1").rechecked, "yes");
  assert.equal(byId(file, "V0.0.2").rechecked, "no", "a run on other code and a document do not count");
  assert.equal(byId(file, "V0.0.3").rechecked, "yes", "only documents changed since the run");
  assert.equal(byId(file, "V0.0.5").rechecked, "partly");
  for (const result of ["blocked", "error"]) {
    const nothingChecked = built((input) => (input.evidence.entries[1].result = result));
    assert.equal(byId(nothingChecked, "V0.0.3").rechecked, "no", result);
  }
});

test("only documents leave an earlier run valid", () => {
  for (const path of ["README.md", "docs/a/b.md", "changelog.d/x.md", "docs/security/evidence/runs/EV-0001.txt"]) {
    assert.equal(isDocument(path), true, path);
  }
  for (const path of ["main.go", "web/page.md", "docs/vectors.json", "a.md/x.go", "docs/run.sh"]) {
    assert.equal(isDocument(path), false, path);
  }
});

test("a result older than twelve months expires", () => {
  const expired = (date) => built((input) => (input.table.requirements[0].assessed.date = date)).requirements[0];
  assert.equal(expired("2029-01-02").status, "PASS");
  assert.deepEqual(expired("2029-01-01"), {
    standard: "ASVS",
    id: "V0.0.1",
    component: "web-server",
    level: "L1",
    status: "NOT TESTED",
    assessed: assessed({ date: "2029-01-01" }),
    evidence: [],
    rechecked: "no",
    outdated: true,
    reason: "expired",
    reason_ref: null,
  });
  const oldRun = built((input) => (input.evidence.entries[0].date = "2029-01-01"));
  assert.equal(byId(oldRun, "V0.0.5").reason, "expired", "a new assessment does not refresh an old run");
});

test("a result from an earlier major version expires", () => {
  const file = built((input) => {
    input.table.requirements[0].assessed.commit = LAST_MAJOR;
    input.evidence.entries[0].source.commit = LAST_MAJOR;
  });
  for (const id of ["V0.0.1", "V0.0.5"]) assert.equal(byId(file, id).reason, "expired", id);
  assert.equal(byId(file, "V0.0.2").status, "PARTIAL");
  assert.equal(byId(file, "V0.0.2").outdated, true);
});

test("a known weakness stays visible whatever its age", () => {
  const old = { date: "2025-01-01", commit: LAST_MAJOR };
  const fresh = built();
  const withheld = built((input) => (input.table.requirements[2].assessed = assessed(old)));
  assert.deepEqual(byId(withheld, "V0.0.3"), { ...byId(fresh, "V0.0.3"), assessed: assessed(old), outdated: true });

  const known = [
    { status: "FAIL", reason: "known_limit" },
    { status: "PARTIAL", reason: "operator_duty" },
    { status: "BLOCKED", reason: "no_environment" },
  ];
  for (const over of known) {
    const row = byId(built((input) => Object.assign(input.table.requirements[0], over, { assessed: assessed(old) })), "V0.0.1");
    assert.deepEqual([row.status, row.reason, row.outdated, row.evidence.length], [over.status, over.reason, true, 1]);
  }

  const good = built((input) =>
    Object.assign(input.table.requirements[0], { status: "NOT APPLICABLE", reason: "out_of_scope", assessed: assessed(old) }),
  );
  assert.equal(byId(good, "V0.0.1").reason, "expired");
});

test("the schema refuses an outdated PASS or NOT APPLICABLE", () => {
  const file = built();
  file.requirements[0].outdated = true;
  assert.match(validate(file, SCHEMA).join(), /requirements\[0\]\.outdated: must be false/);
  Object.assign(file.requirements[0], { status: "NOT APPLICABLE", reason: "out_of_scope" });
  assert.match(validate(file, SCHEMA).join(), /requirements\[0\]\.outdated: must be false/);
  file.requirements[3].outdated = false;
  assert.match(validate(file, SCHEMA).join(), /requirements\[3\]\.outdated: must be true/);
});

// --- Preview and the check before signing ---

test("a preview has no artifact, says what it is, and cannot be signed", () => {
  const release = { tag: "v9.9.0", commit: RELEASE };
  const preview = (input) => {
    input.pipeline.generated.kind = "preview";
    input.pipeline.artifacts = [];
    input.pipeline.components = [];
  };
  const file = built(preview);
  assert.match(file.notice, /^Preview .* Not a results file\.$/);
  assert.equal(file.generated.kind, "preview");
  assert.deepEqual(file.requirements, built().requirements);
  assert.deepEqual(verifyFile(file, release).map((e) => e.split(":")[0]).sort(), ["$.artifacts", "$.generated.kind", "$.notice"]);

  const { artifacts } = inputs().pipeline;
  refused((input) => (preview(input), (input.pipeline.artifacts = artifacts)), /artifacts: takes at most 0/);
  refused((input) => (preview(input), (input.registerCommit = SAME_CODE)), /register: must be the one committed/);
  refused((input) => (preview(input), (input.pipeline.generated.supersedes = "f".repeat(64))), /supersedes/);
});

test("only a sound file about the given tag and commit can be signed", () => {
  const release = { tag: "v9.9.0", commit: RELEASE };
  assert.deepEqual(verifyFile(built(), release), []);
  assert.match(verifyFile(built(), { ...release, tag: "v9.9.1" }).join(), /another release/);
  assert.match(verifyFile(built(), { ...release, commit: SAME_CODE }).join(), /another commit/);
  assert.match(verifyFile({ ...built(), comment: "x" }, release).join(), /unknown field/);
});

test("`expired` cannot be typed", () => {
  refused((input) => Object.assign(input.table.requirements[0], { status: "NOT TESTED", evidence: [], reason: "expired" }), /reason: must be one of/);
});

test("the summary counts every requirement once, split by rechecked", () => {
  const file = built();
  const total = file.summary.flatMap((group) => Object.values(group.counts)).reduce((a, b) => a + b, 0);
  assert.equal(total, file.requirements.length);
  assert.deepEqual(file.summary, [
    { standard: "ASVS", level: "L1", rechecked: "yes", counts: { PASS: 1, PARTIAL: 1 } },
    { standard: "ASVS", level: "L1", rechecked: "no", counts: { "NOT TESTED": 1 } },
    { standard: "ASVS", level: "L2", rechecked: "partly", counts: { PASS: 1 } },
    { standard: "ASVS", level: "L2", rechecked: "no", counts: { PARTIAL: 1 } },
  ]);
});

test("the gaps name what is missing", () => {
  assert.deepEqual(built().gaps, [
    { code: "standard_not_mapped", subject: "WSTG" },
    { code: "requirement_not_listed", subject: "ASVS|V0.0.6|web-server" },
    { code: "check_not_run", subject: "e2e (firefox)" },
    { code: "document_missing", subject: "residual-risks" },
    { code: "document_missing", subject: "audit-history" },
    { code: "document_missing", subject: "disclosure" },
  ]);
  const empty = built((input) => {
    input.table.requirements = [];
    input.pipeline.components = [];
  });
  assert.deepEqual(empty.standards, []);
  assert.deepEqual(empty.gaps.slice(0, 2).map((g) => g.subject), ["ASVS", "WSTG"]);
  assert.ok(empty.gaps.some((g) => g.code === "component_list_missing"));
});

// --- A weakness that is not fixed yet ---

test("a withheld weakness names the requirement and nothing else", () => {
  const withheld = (change) => (input) => change(input.table.requirements[2], input);
  assert.equal(byId(built(), "V0.0.3").reason_ref, null);
  refused(withheld((r) => (r.reason_ref = "docs/limits.md")), /V0\.0\.3.*reason_ref: must be null/);
  refused(withheld((r) => (r.evidence = [{ kind: "ci_test", ref: "internal/api.TestExample" }])), /V0\.0\.3.*kind/);
  refused(withheld((r) => r.evidence.push({ kind: "document", ref: "docs/limits.md" })), /V0\.0\.3.*kind/);
  refused(withheld((r, input) => (input.evidence.entries[1].output.visibility = "public")), /V0\.0\.3.*visibility/);
});

test("each status takes only the reasons that explain it", () => {
  const change = (over) => (input) => Object.assign(input.table.requirements[0], over);
  refused(change({ reason: "known_limit" }), /V0\.0\.1.*reason/);
  refused(change({ status: "FAIL", reason: null }), /V0\.0\.1.*reason/);
  refused(change({ status: "PARTIAL", evidence: [], reason: "operator_duty" }), /V0\.0\.1.*evidence: needs at least 1/);
  refused(change({ status: "NOT TESTED", reason: "not_run" }), /V0\.0\.1.*evidence: takes at most 0/);
  refused(change({ status: "NOT APPLICABLE", reason: "not_run" }), /V0\.0\.1.*reason/);
  refused(change({ status: "BLOCKED", reason: "no_environment", assessed: null, evidence: [] }), /V0\.0\.1.*assessed: must be object/);
  for (const over of [
    { status: "FAIL", reason: "known_limit" },
    { status: "NOT TESTED", reason: "not_run", assessed: null, evidence: [] },
    { status: "NOT APPLICABLE", reason: "out_of_scope", evidence: [] },
    { status: "BLOCKED", reason: "no_environment", evidence: [] },
  ]) {
    assert.equal(byId(built(change(over)), "V0.0.1").status, over.status);
  }
});

// --- The release the file is about ---

test("the file is about the tagged commit and made by its own run", () => {
  refused((input) => (input.pipeline.release.tag = "v9.9.1"), /tag v9\.9\.1 does not point to the release commit/);
  refused((input) => (input.pipeline.release.tag = "v8.4.0"), /tag v8\.4\.0 does not point/);
  refused((input) => (input.registerCommit = SAME_CODE), /register: must be the one committed at the release tag/);
  refused((input) => (input.pipeline.generated.workflow = input.pipeline.generated.workflow.replace("tags/v9.9.0", "heads/main")), /made by the run of its tag/);
  refused((input) => (input.pipeline.generated.workflow = input.pipeline.generated.workflow.replaceAll("ovumcy-web", "ovumcy-app")), /workflow: another repository/);
  refused((input) => (input.pipeline.generated.run_url = "https://github.com/ovumcy/ovumcy-app/actions/runs/1"), /run_url: another repository/);
  refused((input) => (input.pipeline.pipeline_checks[0].commit = SAME_CODE), /check test: ran on another commit/);
  refused((input) => (input.pipeline.pipeline_checks[0].run_url = "https://github.com/ovumcy/ovumcy-app/actions/runs/1"), /check test: run of another/);
  refused((input) => (input.pipeline.pipeline_checks[1].id = "test"), /check test: listed twice/);
  refused((input) => (input.pipeline.artifacts = []), /artifacts: needs at least 1/);
  refused((input) => (input.table.product = "managed"), /is about managed, not web/);
});

test("a correction names the file it replaces, and only a correction does", () => {
  const change = (kind, supersedes) => (input) => {
    Object.assign(input.pipeline.generated, { kind, supersedes });
    input.pipeline.generated.workflow = input.pipeline.generated.workflow.replace("tags/v9.9.0", "heads/main");
  };
  assert.equal(built(change("correction", "f".repeat(64))).generated.supersedes, "f".repeat(64));
  assert.equal(built(change("late", null)).generated.kind, "late");
  refused(change("correction", null), /supersedes/);
  refused(change("late", "f".repeat(64)), /supersedes/);
});

// --- The schema and the product list ---

test("the schema and the tooling agree on names", () => {
  assert.deepEqual([...SCHEMA.$defs.status.enum].sort(), [...STATUSES].sort());
  assert.deepEqual(Object.keys(SCHEMA.properties.summary.items.properties.counts.properties).sort(), [...STATUSES].sort());
  const products = readJson("release-products.json");
  assert.deepEqual(Object.keys(products).sort(), [...SCHEMA.$defs.product_id.enum].sort());
  assert.deepEqual(readJson("catalog.json").standards.map((s) => s.key).sort(), [...SCHEMA.$defs.standard.enum].sort());
});

test("the product list repeats components.json and covers its rows", () => {
  const components = readJson("components.json");
  const real = readJson("catalog.json");
  for (const [product, config] of Object.entries(readJson("release-products.json"))) {
    const rows = expectedRows(config, real);
    for (const r of rows) {
      const at = `${product} ${r.standard} ${r.requirement_id}`;
      assert.deepEqual(validate(r.requirement_id, SCHEMA.$defs.requirement_id), [], at);
      assert.deepEqual(validate(r.level || null, SCHEMA.$defs.level), [], at);
      assert.deepEqual(validate(`${r.standard}|${r.requirement_id}|${r.component}`, SCHEMA.properties.gaps.items.properties.subject), [], at);
    }
    if (product === "web") {
      assert.equal(rows.length, 253);
      continue;
    }
    const known = Object.fromEntries(Object.keys(config.components).map((name) => [name, components[name]]));
    assert.equal(rows.length, buildRows(real, known).length, product);
    for (const [name, component] of Object.entries(config.components)) {
      assert.equal(components[name].platform, component.platform, name);
      assert.deepEqual(Object.keys(components[name].standards), Object.keys(component.standards), name);
    }
  }
});

test("a schema keyword that is not checked stops the run", () => {
  assert.throws(() => validate({}, { type: "object", minProperties: 1 }), /minProperties is not supported/);
  assert.throws(() => validate({}, { additionalProperties: true }), /must be false/);
});

test("anchors follow GitHub's rule and skip code blocks", () => {
  const markdown = "# A `b` (C 5.0)\n## Same\n## Same\n```\n## Code\n```\n<a id=\"own\"></a>\n## [Link](x.md) ##\n";
  assert.deepEqual([...anchorsOf(markdown)], ["a-b-c-50", "same", "same-1", "own", "link"]);
});

// --- Git and the command line, on a real repository ---

test("the check of a register alone needs no release", () => {
  const { product, table, evidence, git } = inputs();
  const check = (change = () => {}) => {
    const input = { product, catalog, sources, table, evidence, git, head: RELEASE, today: "2030-01-02" };
    change(input);
    return checkRegister(input);
  };
  assert.deepEqual(check(), []);
  assert.match(check((input) => (input.table.requirements[0].evidence = [])).join(), /lacks an item/);
});

test("git answers and the command line refuses a cut history", (t) => {
  const root = mkdtempSync(join(tmpdir(), "release-results-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, "repo");
  mkdirSync(join(repo, "docs"), { recursive: true });
  const git = (...args) =>
    execFileSync(
      "git",
      ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", "-c", "core.autocrlf=false", ...args],
      { stdio: "pipe" },
    ).toString().trim();
  const commit = (path, content) => {
    writeFileSync(join(repo, path), content);
    git("add", ".");
    git("commit", "-q", "-m", path);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q");
  const first = commit("main.go", "1");
  git("tag", "v1.0.0");
  const second = commit("docs/a.md", "# A\n");
  git("tag", "-a", "v2.0.0", "-m", "v2.0.0");

  const at = gitAt(repo);
  assert.equal(at.head(), second);
  assert.equal(at.tagCommit("v2.0.0"), second, "an annotated tag gives its commit");
  assert.equal(at.tagCommit("v3.0.0"), null);
  assert.equal(at.commitExists(first), true);
  assert.equal(at.commitExists(UNKNOWN), false);
  assert.deepEqual(at.tagsContaining(first), ["v1.0.0", "v2.0.0"]);
  assert.deepEqual(at.tagsContaining(second), ["v2.0.0"]);
  assert.equal(at.isAncestor(first, second), true);
  assert.equal(at.isAncestor(second, first), false);
  assert.deepEqual(at.changedPaths(first, second), ["docs/a.md"]);
  assert.equal(at.read(second, "docs/a.md").toString(), "# A\n");
  assert.equal(at.read(first, "docs/a.md"), null);
  assert.equal(at.isClean(), true);
  assert.equal(at.isShallow(), false);

  const table = join(root, "table.json");
  const evidence = join(root, "evidence.json");
  writeFileSync(evidence, JSON.stringify({ entries: [] }));
  const command = (directory, requirements) => {
    writeFileSync(table, JSON.stringify({ product: "web", requirements, findings: { as_of: "2026-12-29", open: { critical: 0, high: 0, medium: 0, low: 0, info: 0 } } }));
    const script = join(dirname(fileURLToPath(import.meta.url)), "release-results.mjs");
    return spawnSync(process.execPath, [script, "check", "--product", "web", "--repo", directory, "--table", table, "--evidence", evidence], { encoding: "utf8" });
  };
  const blank = { ...row("V1.1.1"), status: "NOT TESTED", assessed: null, evidence: [], reason: "not_run" };
  const sound = command(repo, [blank]);
  assert.equal(sound.status, 0, sound.stderr);
  const unsound = command(repo, [{ ...blank, status: "PASS", assessed: assessed({ commit: UNKNOWN, date: "2026-12-01" }) }]);
  assert.equal(unsound.status, 1);
  assert.match(unsound.stderr, /ASVS\|V1\.1\.1\|web-server: assessed commit is not in the product's repository/);

  const shallow = join(root, "shallow");
  execFileSync("git", ["clone", "-q", "--depth", "1", pathToFileURL(repo).href, shallow], { stdio: "pipe" });
  const cut = command(shallow, [blank]);
  assert.equal(cut.status, 1);
  assert.match(cut.stderr, /needs the full history/);
});
