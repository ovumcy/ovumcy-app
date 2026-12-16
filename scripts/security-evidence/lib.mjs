// Coverage matrix, evidence register and findings file of the APP-124 program.
// Node built-ins only, so CI runs it without `npm ci`. See docs/security/evidence/README.md.
import { createHash } from "node:crypto";

export const STATUSES = ["PASS", "FAIL", "PARTIAL", "NOT TESTED", "BLOCKED", "NOT APPLICABLE"];

export const MATRIX_COLUMNS = [
  "standard",
  "version",
  "requirement_id",
  "component",
  "level",
  "group",
  "parent_ids",
  "test_ids",
  "owner_issue",
  "status",
  "evidence_ids",
  "finding_ids",
  "notes",
];

// Columns derived from the catalog; hand edits to them are drift and fail the check.
export const DERIVED_COLUMNS = MATRIX_COLUMNS.slice(0, 9);

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

export const rowKey = (r) => `${r.standard}|${r.requirement_id}|${r.component}`;

const list = (v) => (v ? v.split(";").map((s) => s.trim()).filter(Boolean) : []);
export { list as splitList };

// --- CSV (RFC 4180 subset: quoted fields, doubled quotes, LF or CRLF) ---

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const csvField = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function matrixToCsv(rows) {
  const lines = [MATRIX_COLUMNS.join(",")];
  for (const r of rows) lines.push(MATRIX_COLUMNS.map((c) => csvField(r[c] ?? "")).join(","));
  return lines.join("\n") + "\n";
}

export function csvToMatrix(text) {
  const [header, ...body] = parseCsv(text);
  if (!header || header.join(",") !== MATRIX_COLUMNS.join(",")) {
    throw new Error(`matrix header must be: ${MATRIX_COLUMNS.join(",")}`);
  }
  return body
    .filter((cells) => !(cells.length === 1 && cells[0] === ""))
    .map((cells, i) => {
      if (cells.length !== MATRIX_COLUMNS.length) {
        throw new Error(`matrix line ${i + 2}: ${cells.length} cells, expected ${MATRIX_COLUMNS.length}`);
      }
      return Object.fromEntries(MATRIX_COLUMNS.map((c, j) => [c, cells[j]]));
    });
}

// --- Catalog extraction from the pinned upstream files ---

export function parseMasvs(yaml) {
  const groups = {};
  const controls = [];
  let group = null;
  for (const line of yaml.split(/\r?\n/)) {
    let m;
    if ((m = line.match(/^- id: (MASVS-[A-Z]+)$/))) {
      group = m[1];
      groups[group] = null;
    } else if ((m = line.match(/^ {2}title: (.+)$/)) && group && groups[group] === null) {
      groups[group] = m[1].trim();
    } else if ((m = line.match(/^ {2}- id: (MASVS-[A-Z]+-\d+)$/))) {
      controls.push({ id: m[1], group });
    }
  }
  return { groups, controls };
}

export function parseMaswe(yaml) {
  const out = [];
  let cur = null;
  let key = null;
  let sub = null;
  for (const line of yaml.split(/\r?\n/)) {
    let m;
    if ((m = line.match(/^ {2}(MASWE-\d{4}):\s*$/))) {
      cur = { id: m[1], platforms: [], profiles: [], masvs: [] };
      out.push(cur);
      key = sub = null;
    } else if (!cur) continue;
    else if ((m = line.match(/^ {4}([\w-]+):/))) {
      key = m[1];
      sub = null;
      const inline = line.match(/^ {4}[\w-]+:\s*\[(.*)\]\s*$/);
      if (inline && (key === "platform" || key === "profiles")) {
        const vals = inline[1].split(",").map((s) => s.trim()).filter(Boolean);
        (key === "platform" ? cur.platforms : cur.profiles).push(...vals);
      }
    } else if ((m = line.match(/^ {4}- (.+)$/))) {
      if (key === "platform") cur.platforms.push(m[1].trim());
      if (key === "profiles") cur.profiles.push(m[1].trim());
    } else if (key === "mappings" && (m = line.match(/^ {6}([\w-]+):/))) {
      sub = m[1];
    } else if (key === "mappings" && sub === "masvs-v2" && (m = line.match(/^ {6}- (MASVS-[A-Z]+-\d+)\s*$/))) {
      cur.masvs.push(m[1]);
    }
  }
  return out;
}

export function parseFrontmatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const fm = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].trim();
  }
  return fm;
}

export function asvsLevel(l) {
  if (!["1", "2", "3"].includes(String(l))) throw new Error(`ASVS level ${l}`);
  return `L${l}`;
}

export function scvsLevel(r) {
  if (r.l1) return "L1";
  if (r.l2) return "L2";
  if (r.l3) return "L3";
  throw new Error(`SCVS ${r.id} has no level`);
}

// docker-bench-security check ids, leaves only (section headers like "4" are not checks).
export function cisLeaves(entries) {
  const ids = entries.map((e) => e.id);
  return entries.filter((e) => !ids.some((o) => o !== e.id && o.startsWith(`${e.id}.`)));
}

// --- Matrix rows ---

// components: { [component]: { standards: { [standard]: ownerIssue }, platform? } }
export function buildRows(catalog, components) {
  const rows = [];
  const add = (std, entry, component, extra = {}) => {
    const owner = components[component]?.standards?.[std.key];
    if (!owner) return;
    rows.push({
      standard: std.key,
      version: std.version,
      requirement_id: entry.id,
      component,
      level: entry.level ?? "",
      group: entry.group ?? "",
      parent_ids: (entry.parents ?? []).join(";"),
      test_ids: (extra.tests ?? []).join(";"),
      owner_issue: owner,
      status: "NOT TESTED",
      evidence_ids: "",
      finding_ids: "",
      notes: "",
    });
  };
  for (const std of catalog.standards) {
    for (const [component, def] of Object.entries(components)) {
      if (!def.standards?.[std.key]) continue;
      for (const entry of std.entries) {
        if (entry.platforms && !entry.platforms.includes(def.platform)) continue;
        add(std, entry, component, { tests: entry.tests?.[def.platform] ?? entry.tests?.all ?? [] });
      }
    }
  }
  return rows;
}

// Keep the human-filled columns of rows that still exist; new rows start NOT TESTED.
export function mergeRows(generated, existing) {
  const old = new Map(existing.map((r) => [rowKey(r), r]));
  const genKeys = new Set(generated.map(rowKey));
  const rows = generated.map((g) => {
    const o = old.get(rowKey(g));
    if (!o) return g;
    return { ...g, status: o.status, evidence_ids: o.evidence_ids, finding_ids: o.finding_ids, notes: o.notes };
  });
  const filled = (r) => r.status !== "NOT TESTED" || r.evidence_ids || r.finding_ids || r.notes;
  const dropped = existing.filter((r) => !genKeys.has(rowKey(r)) && filled(r));
  return { rows, dropped };
}

// catalog.json is generated; a hand edit that drops ids from it would also drop matrix rows
// unnoticed, so its versions and entry counts must match the pins in sources.json.
export function validateCatalog(catalog, sources) {
  const errors = [];
  const keys = catalog.standards.map((s) => s.key);
  for (const [key, src] of Object.entries(sources)) {
    if (src.entries === undefined) continue;
    const std = catalog.standards.find((s) => s.key === key);
    if (!std) {
      errors.push(`catalog: standard ${key} is missing`);
      continue;
    }
    if (std.version !== src.version) errors.push(`catalog: ${key} version ${std.version}, pinned ${src.version}`);
    if (std.entries.length !== src.entries) {
      errors.push(`catalog: ${key} has ${std.entries.length} entries, sources.json pins ${src.entries}`);
    }
  }
  for (const k of keys) if (sources[k]?.entries === undefined) errors.push(`catalog: ${k} has no pinned entry count`);
  return errors;
}

// --- Validation ---

const ID = { evidence: /^EV-\d{4,}$/, finding: /^SF-\d{4,}$/ };
const COMMIT = /^[0-9a-f]{40}$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const SEVERITIES = ["critical", "high", "medium", "low", "info"];
const CONFIDENCE = ["confirmed", "likely", "possible"];
const REMEDIATION = ["open", "in-progress", "fixed", "accepted", "false-positive"];
const RESULTS = ["pass", "fail", "partial", "blocked", "error"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validateRegister(register, components) {
  const errors = [];
  if (!register || !Array.isArray(register.entries)) return ["register: `entries` must be an array"];
  const seen = new Set();
  for (const [i, e] of register.entries.entries()) {
    const at = `register[${i}] ${e?.id ?? ""}`;
    if (!ID.evidence.test(e.id ?? "")) errors.push(`${at}: id must match EV-NNNN`);
    if (seen.has(e.id)) errors.push(`${at}: duplicate id`);
    seen.add(e.id);
    if (!DATE.test(e.date ?? "")) errors.push(`${at}: date must be YYYY-MM-DD`);
    if (!components[e.component]) errors.push(`${at}: unknown component ${e.component}`);
    if (!e.source?.repository) errors.push(`${at}: source.repository required`);
    if (!COMMIT.test(e.source?.commit ?? "")) errors.push(`${at}: source.commit must be a full 40-hex SHA`);
    if (!("artifact" in e)) errors.push(`${at}: artifact required (null when only source is checked)`);
    else if (e.artifact !== null) {
      if (!e.artifact.name) errors.push(`${at}: artifact.name required when artifact is set`);
      if (!DIGEST.test(e.artifact.digest ?? "")) errors.push(`${at}: artifact.digest must be sha256:<64 hex>`);
    }
    if (!e.tool?.name || !e.tool?.version) errors.push(`${at}: tool.name and tool.version required`);
    if (!e.command) errors.push(`${at}: command required`);
    if (!RESULTS.includes(e.result)) errors.push(`${at}: result must be one of ${RESULTS.join(", ")}`);
    if (!e.output?.location) errors.push(`${at}: output.location required`);
    if (!/^[0-9a-f]{64}$/.test(e.output?.sha256 ?? "")) errors.push(`${at}: output.sha256 must be 64 hex`);
    if (!["public", "private"].includes(e.output?.visibility)) {
      errors.push(`${at}: output.visibility must be public or private`);
    }
  }
  return errors;
}

export function validateFindings(findings, components, evidenceIds) {
  const errors = [];
  if (!findings || !Array.isArray(findings.findings)) return ["findings: `findings` must be an array"];
  const seen = new Set();
  for (const [i, f] of findings.findings.entries()) {
    const at = `findings[${i}] ${f?.id ?? ""}`;
    if (!ID.finding.test(f.id ?? "")) errors.push(`${at}: id must match SF-NNNN`);
    if (seen.has(f.id)) errors.push(`${at}: duplicate id`);
    seen.add(f.id);
    if (!f.title) errors.push(`${at}: title required`);
    if (!SEVERITIES.includes(f.severity)) errors.push(`${at}: severity must be one of ${SEVERITIES.join(", ")}`);
    if (!CONFIDENCE.includes(f.confidence)) errors.push(`${at}: confidence must be one of ${CONFIDENCE.join(", ")}`);
    if (!components[f.component]) errors.push(`${at}: unknown component ${f.component}`);
    if (!Array.isArray(f.source_refs) || f.source_refs.length === 0) errors.push(`${at}: source_refs required`);
    for (const ref of f.source_refs ?? []) {
      if (!ref.repository || !COMMIT.test(ref.commit ?? "") || !ref.path) {
        errors.push(`${at}: each source_ref needs repository, 40-hex commit and path`);
      }
    }
    for (const ev of f.evidence_ids ?? []) {
      if (!evidenceIds.has(ev)) errors.push(`${at}: evidence ${ev} is not in the register`);
    }
    if (!f.impact) errors.push(`${at}: impact required`);
    if (!REMEDIATION.includes(f.remediation?.status)) {
      errors.push(`${at}: remediation.status must be one of ${REMEDIATION.join(", ")}`);
    }
    if (["accepted", "false-positive"].includes(f.remediation?.status) && !f.remediation?.rationale) {
      errors.push(`${at}: remediation.rationale required for ${f.remediation.status}`);
    }
    // Public file: an unfixed finding carries no reproduction detail (PUBLICATION_POLICY.md).
    const closed = ["fixed", "false-positive"].includes(f.remediation?.status);
    if (!closed && f.reproduction !== "withheld") {
      errors.push(`${at}: an unfixed finding's reproduction must be "withheld" in the public file`);
    }
    if (closed && !f.reproduction) errors.push(`${at}: reproduction required once fixed`);
  }
  return errors;
}

export function validateMatrix(rows, expected, evidenceIds, findingIds) {
  const errors = [];
  const seen = new Set();
  for (const [i, r] of rows.entries()) {
    const at = `matrix line ${i + 2} (${r.standard} ${r.requirement_id} ${r.component})`;
    const k = rowKey(r);
    if (seen.has(k)) errors.push(`${at}: duplicate row`);
    seen.add(k);
    if (!STATUSES.includes(r.status)) errors.push(`${at}: status "${r.status}" not in ${STATUSES.join(" / ")}`);
    const ev = list(r.evidence_ids);
    const fi = list(r.finding_ids);
    if (["PASS", "FAIL", "PARTIAL"].includes(r.status) && ev.length === 0) {
      errors.push(`${at}: ${r.status} needs an evidence id`);
    }
    if (["FAIL", "PARTIAL"].includes(r.status) && fi.length === 0) {
      errors.push(`${at}: ${r.status} needs a finding id`);
    }
    if (["BLOCKED", "NOT APPLICABLE"].includes(r.status) && !r.notes.trim()) {
      errors.push(`${at}: ${r.status} needs a reason in notes`);
    }
    for (const e of ev) if (!evidenceIds.has(e)) errors.push(`${at}: evidence ${e} is not in the register`);
    for (const f of fi) if (!findingIds.has(f)) errors.push(`${at}: finding ${f} is not in the findings file`);
  }
  const want = new Map(expected.map((r) => [rowKey(r), r]));
  for (const r of rows) {
    const w = want.get(rowKey(r));
    if (!w) {
      errors.push(`matrix: row ${rowKey(r)} is not in the catalog`);
      continue;
    }
    for (const c of DERIVED_COLUMNS) {
      if (w[c] !== r[c]) errors.push(`matrix: ${rowKey(r)} column ${c} is "${r[c]}", catalog says "${w[c]}"`);
    }
  }
  for (const k of want.keys()) if (!seen.has(k)) errors.push(`matrix: catalog row ${k} is missing`);
  return errors;
}
