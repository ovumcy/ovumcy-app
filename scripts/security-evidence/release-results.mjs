// Builds the results file of one product at one release (APP-140). What goes in, what is
// computed and how another repository runs this: docs/security/evidence/release-results.md.
//
//   node release-results.mjs check --product <id> --repo <checkout> --table <file> --evidence <file>
//   node release-results.mjs build --product <id> --repo <checkout> --table <file> --evidence <file>
//                                  --pipeline <file> --out <file>
//   node release-results.mjs verify --file <file> --tag <tag> --commit <sha>
//
// Values come from two sides that never mix: the register (typed by people: the requirement table
// and the evidence register) and the pipeline. The output is assembled field by field, so a
// register field that is not named here cannot reach it.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { readJson } from "./files.mjs";
import { validate } from "./json-schema.mjs";
import { buildRows, rowKey, sha256, validateCatalog, validateRegister } from "./lib.mjs";

export const SCHEMA = readJson("release-results.v1.schema.json");
const EVIDENCE_SCHEMA = readJson("evidence-register.schema.json");
const GENERATOR_REPOSITORY = "ovumcy/ovumcy-app";

// Filled by the pipeline or computed here. The register may not carry one at any depth.
export const PIPELINE_FIELDS = [
  "schema_version",
  "notice",
  "release",
  "generated",
  "artifacts",
  "components",
  "pipeline_checks",
  "test_results",
  "standards",
  "documents",
  "summary",
  "gaps",
  "rechecked",
  "outdated",
];

// A preview is made before anything is published, so it has no artifact yet. Its schema differs from
// that of a results file in three places, each of which `verify` refuses.
const PREVIEW_SCHEMA = structuredClone(SCHEMA);
PREVIEW_SCHEMA.properties.notice.const = "Preview made before the release was approved. Not a results file.";
PREVIEW_SCHEMA.properties.artifacts = { type: "array", maxItems: 0 };
PREVIEW_SCHEMA.$defs.kind = { const: "preview" };

const SCOPE_LEVELS = { all: null, L1: ["L1"], "L1-L2": ["L1", "L2"] };
const RECHECKED = ["yes", "partly", "no"];

// --- Shapes of the two inputs, built from the definitions of the output ---

const strict = (properties, optional = []) => ({
  type: "object",
  required: Object.keys(properties).filter((name) => !optional.includes(name)),
  additionalProperties: false,
  properties,
});
const def = (name) => ({ $ref: `#/$defs/${name}` });
const orNull = (schema) => ({ oneOf: [{ type: "null" }, schema] });

export const TABLE_SCHEMA = strict({
  product: def("product_id"),
  requirements: {
    type: "array",
    items: strict(
      {
        standard: def("standard"),
        id: def("requirement_id"),
        component: def("component"),
        status: def("status"),
        assessed: orNull(def("assessed")),
        evidence: {
          type: "array",
          uniqueItems: true,
          items: {
            oneOf: [
              strict({ kind: { const: "ci_test" }, ref: def("test_ref") }),
              strict({ kind: { const: "recorded_run" }, ref: def("run_ref") }),
              strict({ kind: { const: "document" }, ref: def("document_ref") }),
            ],
          },
        },
        // `expired` is computed.
        reason: { enum: [null, ...SCHEMA.$defs.reason.enum.filter((reason) => reason !== "expired")] },
        reason_ref: orNull(def("document_ref")),
        finding_ids: { type: "array", items: { type: "string", pattern: "^SF-[0-9]{4,}$" } },
        notes: { type: "string" },
      },
      ["finding_ids", "notes"],
    ),
  },
  findings: strict({ as_of: def("date"), open: def("open_findings") }),
});

const pipelineSchema = (schema) => strict({
  release: def("release"),
  generated: strict({
    at: def("date_time"),
    kind: def("kind"),
    supersedes: def("supersedes"),
    workflow: def("workflow"),
    run_url: def("run_url"),
  }),
  artifacts: schema.properties.artifacts,
  components: schema.properties.components,
  pipeline_checks: schema.properties.pipeline_checks,
  documents: { type: "array", uniqueItems: true, items: strict({ topic: def("topic"), path: def("document_path") }) },
  test_results: {
    type: "array",
    items: strict({
      ref: def("test_ref"),
      result: { enum: ["pass", "fail", "not_run"] },
      commit: def("commit"),
      finished_at: def("date_time"),
    }),
  },
});

// --- Small rules ---

function pipelineFieldsIn(value, at) {
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([name, child]) => [
    ...(!Array.isArray(value) && PIPELINE_FIELDS.includes(name)
      ? [`${at}.${name}: filled by the pipeline or computed, the register may not carry it`]
      : []),
    ...pipelineFieldsIn(child, `${at}.${name}`),
  ]);
}

// Paths whose change leaves an earlier run valid for the release.
export const isDocument = (path) =>
  /^[^/]+\.md$/.test(path) || /^(docs|changelog\.d)\/.+\.md$/.test(path) || path.startsWith("docs/security/evidence/");

const major = (tag) => {
  const match = /^v(\d+)\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.exec(tag);
  return match && Number(match[1]);
};

const yearBefore = (day) => `${String(Number(day.slice(0, 4)) - 1).padStart(4, "0")}${day.slice(4)}`;

// Heading anchors as GitHub derives them, and explicit <a id="..."> ones.
export function anchorsOf(markdown) {
  const seen = new Map();
  const anchors = new Set();
  let fence = null;
  for (const line of markdown.split(/\r?\n/)) {
    const mark = /^ {0,3}(```|~~~)/.exec(line)?.[1];
    if (mark && (fence === null || fence === mark)) fence = fence === null ? mark : null;
    if (fence !== null) continue;
    for (const explicit of line.matchAll(/<a (?:id|name)="([^"]+)"/g)) anchors.add(explicit[1]);
    const heading = /^ {0,3}#{1,6}\s+(.+?)(?:\s+#+)?\s*$/.exec(line)?.[1];
    if (!heading) continue;
    const slug = heading
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_\- ]/gu, "")
      .replaceAll(" ", "-");
    const repeats = seen.get(slug) ?? 0;
    seen.set(slug, repeats + 1);
    anchors.add(repeats ? `${slug}-${repeats}` : slug);
  }
  return anchors;
}

function memo(fn) {
  const known = new Map();
  return (key) => {
    if (!known.has(key)) known.set(key, fn(key));
    return known.get(key);
  };
}

// The catalog rows this product answers for, in catalog order.
export function expectedRows(config, catalog) {
  return buildRows(catalog, config.components).filter((row) => {
    const levels = SCOPE_LEVELS[config.components[row.component].standards[row.standard]];
    return levels === null || levels.includes(row.level);
  });
}

// --- Requirements ---

// `release` is { commit, major }; `today` is the day the file is made; `testResult(ref)` returns the
// pipeline's result of a mapped test, or undefined.
function buildRequirements({ config, catalog, table, evidence, git, release, today, testResult }) {
  const errors = [];
  const expected = new Map(expectedRows(config, catalog).map((row) => [rowKey(row), row]));
  const runs = new Map(evidence.entries.map((entry) => [entry.id, entry]));
  const typed = new Map();
  for (const row of table.requirements) {
    const key = rowKey({ ...row, requirement_id: row.id });
    if (typed.has(key)) errors.push(`${key}: listed twice`);
    if (!expected.has(key)) errors.push(`${key}: not a requirement in the scope of this product`);
    typed.set(key, row);
  }

  const commit = memo((id) => {
    if (!git.commitExists(id)) return { unknown: true };
    const sameCode = id === release.commit || git.changedPaths(id, release.commit).every(isDocument);
    return {
      sameCode,
      foreign: !sameCode && !git.isAncestor(id, release.commit),
      earlierMajor:
        release.major !== null &&
        git.tagsContaining(id).some((tag) => major(tag) !== null && major(tag) < release.major),
    };
  });
  const problemWith = (id, day) => {
    const known = commit(id);
    if (known.unknown) return "commit is not in the product's repository";
    if (known.foreign) return "commit holds code that is not in the release";
    if (day > today) return "date is in the future";
    return null;
  };
  const documentAt = (id, name) =>
    memo((ref) => {
      const [path, anchor] = ref.split("#");
      const content = git.read(id, path);
      if (content === null) return `document does not exist at the ${name} commit`;
      if (anchor && !anchorsOf(content.toString("utf8")).has(anchor)) return `document has no such heading at the ${name} commit`;
      return null;
    });
  const released = documentAt(release.commit, "release");
  const assessedAt = memo((id) => documentAt(id, "assessed"));
  const isOld = (id, day) => day < yearBefore(today) || commit(id).earlierMajor;

  const requirements = [];
  for (const [key, row] of typed) {
    if (!expected.has(key)) continue;
    const fail = (problem) => errors.push(`${key}: ${problem}`);
    const { assessed } = row;
    let old = false;
    if (assessed) {
      const problem = problemWith(assessed.commit, assessed.date);
      if (problem) {
        fail(`assessed ${problem}`);
        continue;
      }
      old = isOld(assessed.commit, assessed.date);
    }

    const items = [];
    let current = 0;
    for (const { kind, ref } of row.evidence) {
      if (kind === "ci_test") {
        const run = testResult(ref);
        if (!run || run.result === "not_run") fail(`mapped test ${ref} did not run`);
        else if (run.result !== "pass") fail(`mapped test ${ref} failed`);
        else if (run.commit !== release.commit) fail(`mapped test ${ref} ran on another commit`);
        else {
          current += 1;
          items.push({
            kind,
            ref,
            result: "pass",
            commit: run.commit,
            date: run.finished_at.slice(0, 10),
            visibility: config.public ? "public" : "private",
          });
        }
      } else if (kind === "recorded_run") {
        const run = runs.get(ref);
        if (!run) {
          fail(`${ref} is not in the evidence register`);
          continue;
        }
        if (run.source.repository !== config.repository) {
          fail(`${ref} ran on another repository`);
          continue;
        }
        const problem = problemWith(run.source.commit, run.date);
        if (problem) {
          fail(`${ref} ${problem}`);
          continue;
        }
        if (isOld(run.source.commit, run.date)) old = true;
        // A run that ended as blocked or error checked nothing.
        if (commit(run.source.commit).sameCode && ["pass", "fail", "partial"].includes(run.result)) current += 1;
        items.push({
          kind,
          ref,
          result: run.result,
          commit: run.source.commit,
          date: run.date,
          visibility: run.output.visibility,
        });
      } else {
        // The item names the assessed commit, so the document has to be there as well.
        const problem = released(ref) ?? (assessed ? assessedAt(assessed.commit)(ref) : null);
        if (problem) fail(`${ref}: ${problem}`);
        else if (!assessed) fail(`${ref}: a document is evidence only of an assessment`);
        else {
          items.push({
            kind,
            ref,
            result: null,
            commit: assessed.commit,
            date: assessed.date,
            visibility: config.public ? "public" : "private",
          });
        }
      }
    }
    if (row.reason_ref) {
      const problem = released(row.reason_ref);
      if (problem) fail(`reason_ref: ${problem}`);
    }

    const identity = {
      standard: row.standard,
      id: row.id,
      component: row.component,
      level: expected.get(key).level || null,
    };
    const built = {
      ...identity,
      status: row.status,
      assessed: assessed && { commit: assessed.commit, date: assessed.date, method: assessed.method },
      evidence: items,
      rechecked: current === 0 ? "no" : current === row.evidence.length ? "yes" : "partly",
      outdated: false,
      reason: row.reason,
      reason_ref: row.reason_ref,
    };
    // Checked before expiry, so an old row has to be a sound one as well.
    errors.push(...validate(built, SCHEMA.$defs.requirement, SCHEMA, key));
    // Age takes away only what looks good. A known weakness stays visible, marked as outdated.
    requirements.push(
      old && ["PASS", "NOT APPLICABLE"].includes(row.status)
        ? { ...built, status: "NOT TESTED", evidence: [], rechecked: "no", outdated: true, reason: "expired", reason_ref: null }
        : { ...built, outdated: old },
    );
  }

  const order = new Map([...expected.keys()].map((key, index) => [key, index]));
  const position = (row) => order.get(rowKey({ ...row, requirement_id: row.id }));
  requirements.sort((a, b) => position(a) - position(b));
  return { errors, requirements, missing: [...expected.values()].filter((row) => !typed.has(rowKey(row))) };
}

function registerErrors({ product, config, catalog, sources, table, evidence }) {
  const components = { ...readJson("components.json"), ...config.components };
  const shape = [
    ...validateCatalog(catalog, sources),
    ...pipelineFieldsIn(table, "table"),
    ...pipelineFieldsIn(evidence, "evidence register"),
    ...validate(table, TABLE_SCHEMA, SCHEMA, "table"),
    ...validate(evidence, EVIDENCE_SCHEMA, EVIDENCE_SCHEMA, "evidence register"),
  ];
  if (shape.length) return shape;
  return [
    ...(table.product === product ? [] : [`table: is about ${table.product}, not ${product}`]),
    ...validateRegister(evidence, components),
  ];
}

// --- The two entry points ---

// The register alone, against the code it is committed with: for a pull request, before any release.
export function checkRegister({ product, catalog, sources, table, evidence, git, head, today }) {
  const config = readJson("release-products.json")[product];
  const errors = registerErrors({ product, config, catalog, sources, table, evidence });
  if (errors.length) return errors;
  return buildRequirements({
    config,
    catalog,
    table,
    evidence,
    git,
    release: { commit: head, major: null },
    today,
    testResult: () => ({ result: "pass", commit: head, finished_at: `${today}T00:00:00Z` }),
  }).errors;
}

// Returns { errors, file }; `file` is null when there is an error.
export function buildResults({
  product,
  catalog,
  sources,
  table,
  evidence,
  pipeline,
  git,
  generatorCommit,
  registerCommit,
}) {
  const config = readJson("release-products.json")[product];
  const schema = pipeline?.generated?.kind === "preview" ? PREVIEW_SCHEMA : SCHEMA;
  const errors = [
    ...registerErrors({ product, config, catalog, sources, table, evidence }),
    ...validate(pipeline, pipelineSchema(schema), schema, "pipeline"),
  ];
  if (errors.length) return { errors, file: null };

  const { release, generated } = pipeline;
  const today = generated.at.slice(0, 10);
  if (git.tagCommit(release.tag) !== release.commit) {
    return { errors: [`release: tag ${release.tag} does not point to the release commit`], file: null };
  }
  if (table.findings.as_of > today) errors.push("table.findings.as_of: date is in the future");
  const ownRuns = `https://github.com/${config.repository}/actions/runs/`;
  if (!generated.run_url.startsWith(ownRuns)) errors.push("generated.run_url: another repository");
  if (!generated.workflow.startsWith(`${config.repository}/`)) errors.push("generated.workflow: another repository");
  if (["release", "preview"].includes(generated.kind)) {
    if (!generated.workflow.endsWith(`@refs/tags/${release.tag}`)) {
      errors.push("generated.workflow: a release file is made by the run of its tag");
    }
    if (config.register === config.repository && registerCommit !== release.commit) {
      errors.push("register: must be the one committed at the release tag");
    }
  }

  const checkIds = new Set();
  for (const check of pipeline.pipeline_checks) {
    if (checkIds.has(check.id)) errors.push(`check ${check.id}: listed twice`);
    checkIds.add(check.id);
    if (check.result === "not_run") continue;
    if (check.commit !== release.commit) errors.push(`check ${check.id}: ran on another commit`);
    if (!check.run_url.startsWith(ownRuns)) errors.push(`check ${check.id}: run of another repository`);
  }
  const tests = new Map();
  for (const run of pipeline.test_results) {
    if (tests.has(run.ref)) errors.push(`test ${run.ref}: reported twice`);
    tests.set(run.ref, run);
  }

  const built = buildRequirements({
    config,
    catalog,
    table,
    evidence,
    git,
    release: { commit: release.commit, major: major(release.tag) },
    today,
    testResult: (ref) => tests.get(ref),
  });
  errors.push(...built.errors);
  const { requirements } = built;

  const documents = [];
  for (const { topic, path } of pipeline.documents) {
    const content = git.read(release.commit, path);
    if (content === null) errors.push(`document ${path}: does not exist at the release commit`);
    else documents.push({ topic, path, sha256: sha256(content) });
  }

  const scopes = new Map(Object.values(config.components).flatMap((component) => Object.entries(component.standards)));
  const mapped = catalog.standards.map((standard) => standard.key).filter((key) => requirements.some((r) => r.standard === key));
  const notMapped = [...scopes.keys()].filter((key) => !mapped.includes(key));

  const groups = new Map();
  for (const { standard, level, rechecked, status } of requirements) {
    const key = JSON.stringify([standard, level, rechecked]);
    if (!groups.has(key)) groups.set(key, { standard, level, rechecked, counts: {} });
    const { counts } = groups.get(key);
    counts[status] = (counts[status] ?? 0) + 1;
  }
  const summary = [...groups.values()].sort(
    (a, b) =>
      mapped.indexOf(a.standard) - mapped.indexOf(b.standard) ||
      ((a.level ?? "") < (b.level ?? "") ? -1 : (a.level ?? "") > (b.level ?? "") ? 1 : 0) ||
      RECHECKED.indexOf(a.rechecked) - RECHECKED.indexOf(b.rechecked),
  );

  const gap = (code, subject) => ({ code, subject });
  const gaps = [
    ...[...notMapped, ...config.not_mapped].map((key) => gap("standard_not_mapped", key)),
    ...built.missing
      .filter((row) => !notMapped.includes(row.standard))
      .map((row) => gap("requirement_not_listed", rowKey(row))),
    ...pipeline.pipeline_checks.filter((c) => c.result === "not_run").map((c) => gap("check_not_run", c.id)),
    ...(pipeline.components.length ? [] : [gap("component_list_missing", product)]),
    ...SCHEMA.$defs.topic.enum
      .filter((topic) => !documents.some((d) => d.topic === topic))
      .map((topic) => gap("document_missing", topic)),
  ];

  const file = {
    schema_version: SCHEMA.properties.schema_version.const,
    notice: schema.properties.notice.const,
    product: { id: product, repository: config.repository },
    release,
    generated: {
      ...generated,
      generator: { repository: GENERATOR_REPOSITORY, commit: generatorCommit },
      register: { repository: config.register, commit: registerCommit },
    },
    artifacts: pipeline.artifacts,
    components: pipeline.components,
    pipeline_checks: pipeline.pipeline_checks,
    standards: mapped.map((key) => ({
      id: key,
      version: sources[key].version,
      source_sha256: sources[key].sha256 ?? null,
      source_commit: sources[key].commit ?? null,
      scope: scopes.get(key),
    })),
    requirements,
    summary,
    findings: { basis: "declared", as_of: table.findings.as_of, open: table.findings.open },
    documents,
    gaps,
  };
  if (errors.length === 0) errors.push(...validate(file, schema));
  return errors.length ? { errors, file: null } : { errors, file };
}

// The check of a file before it is signed: strict form, and about this tag and commit.
export function verifyFile(file, { tag, commit }) {
  const errors = validate(file, SCHEMA);
  if (errors.length) return errors;
  return [
    ...(file.release.tag === tag ? [] : ["release.tag: another release"]),
    ...(file.release.commit === commit ? [] : ["release.commit: another commit"]),
  ];
}

// --- Git ---

export function gitAt(directory) {
  const run = (...args) => execFileSync("git", ["-C", directory, ...args], { maxBuffer: 1 << 28, stdio: "pipe" });
  const text = (...args) => run(...args).toString("utf8").trim();
  const status = (...args) => spawnSync("git", ["-C", directory, ...args], { stdio: "ignore" }).status;
  const lines = (value) => value.split("\n").filter(Boolean);
  return {
    head: () => text("rev-parse", "HEAD"),
    isShallow: () => text("rev-parse", "--is-shallow-repository") !== "false",
    isClean: () => text("status", "--porcelain", "--untracked-files=all", "--", ".") === "",
    prefix: () => text("rev-parse", "--show-prefix"),
    commitExists: (id) => status("cat-file", "-e", `${id}^{commit}`) === 0,
    tagCommit: (tag) =>
      status("rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`) === 0
        ? text("rev-parse", "--verify", `refs/tags/${tag}^{commit}`)
        : null,
    tagsContaining: (id) => lines(text("tag", "--list", "v*", "--contains", id)),
    isAncestor: (older, newer) => {
      const code = status("merge-base", "--is-ancestor", older, newer);
      if (code !== 0 && code !== 1) throw new Error("git merge-base failed");
      return code === 0;
    },
    changedPaths: (from, to) =>
      run("diff", "--name-only", "--no-renames", "--no-ext-diff", "--ignore-submodules=none", "-z", from, to)
        .toString("utf8")
        .split("\0")
        .filter(Boolean),
    read: (id, path) =>
      status("cat-file", "-e", `${id}:${path}`) === 0 ? run("cat-file", "blob", `${id}:${path}`) : null,
  };
}

// --- Command line ---

const REGISTER_OPTIONS = ["product", "repo", "table", "evidence"];
const OPTIONS = {
  check: REGISTER_OPTIONS,
  build: [...REGISTER_OPTIONS, "pipeline", "out"],
  verify: ["file", "tag", "commit"],
};

function main() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries(
      [...new Set(Object.values(OPTIONS).flat())].map((name) => [name, { type: "string" }]),
    ),
  });
  const [mode] = positionals;
  if (positionals.length !== 1 || !Object.hasOwn(OPTIONS, mode)) {
    throw new Error(`first argument: ${Object.keys(OPTIONS).join(", ")}`);
  }
  for (const name of OPTIONS[mode]) if (!options[name]) throw new Error(`--${name} is required`);
  if (mode === "verify") {
    return report(verifyFile(JSON.parse(readFileSync(options.file, "utf8")), options), "results file: ready to sign");
  }
  if (!Object.hasOwn(readJson("release-products.json"), options.product)) throw new Error("--product: unknown product");

  const git = gitAt(resolve(options.repo));
  // A missing part of the history would hide commits and earlier versions.
  if (git.isShallow()) throw new Error("--repo: needs the full history and all tags (fetch-depth: 0)");
  const parse = (path) => JSON.parse(readFileSync(path, "utf8"));
  const inputs = {
    product: options.product,
    catalog: readJson("catalog.json"),
    sources: readJson("sources.json"),
    git,
  };

  if (mode === "check") {
    const errors = checkRegister({
      ...inputs,
      table: parse(options.table),
      evidence: parse(options.evidence),
      head: git.head(),
      today: new Date().toISOString().slice(0, 10),
    });
    return report(errors, "register: sound");
  }

  const here = dirname(fileURLToPath(import.meta.url));
  for (const directory of [here, resolve(here, "../../docs/security/evidence")]) {
    if (!gitAt(directory).isClean()) throw new Error("generator: differs from its commit");
  }
  const fromCommit = (path) => {
    const at = gitAt(dirname(resolve(path)));
    const commit = at.head();
    const content = at.read(commit, `${at.prefix()}${basename(path)}`);
    if (content === null) throw new Error(`${basename(path)}: is not committed`);
    return { commit, value: JSON.parse(content.toString("utf8")) };
  };
  const table = fromCommit(options.table);
  const evidence = fromCommit(options.evidence);
  if (table.commit !== evidence.commit) throw new Error("--table and --evidence: must come from one commit");
  const { errors, file } = buildResults({
    ...inputs,
    table: table.value,
    evidence: evidence.value,
    pipeline: parse(options.pipeline),
    generatorCommit: gitAt(here).head(),
    registerCommit: table.commit,
  });
  if (file) writeFileSync(options.out, serialize(file));
  return report(errors, `${basename(options.out)}: ${file?.requirements.length} requirements, ${file?.gaps.length} gaps`);
}

export const serialize = (file) => `${JSON.stringify(file, null, 1)}\n`;

function report(errors, success) {
  for (const error of errors) console.error(error);
  if (errors.length) process.exitCode = 1;
  else console.log(success);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    main();
  } catch (error) {
    console.error(`release results: ${error.message}`);
    process.exitCode = 1;
  }
}
