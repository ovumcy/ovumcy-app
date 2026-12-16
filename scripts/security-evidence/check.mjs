// Validates the coverage matrix, the evidence register and the public findings file together.
//
//   node scripts/security-evidence/check.mjs
import {
  STATUSES,
  buildRows,
  csvToMatrix,
  validateCatalog,
  validateFindings,
  validateMatrix,
  validateRegister,
} from "./lib.mjs";
import { MATRIX, readJson, readText } from "./files.mjs";

const components = readJson("components.json");
const register = readJson("EVIDENCE_REGISTER.json");
const findings = readJson("SECURITY_FINDINGS.json");
const rows = csvToMatrix(readText(MATRIX) ?? "");
const catalog = readJson("catalog.json");
const expected = buildRows(catalog, components);

const evidenceIds = new Set((register.entries ?? []).map((e) => e.id));
const findingIds = new Set((findings.findings ?? []).map((f) => f.id));
const errors = [
  ...validateCatalog(catalog, readJson("sources.json")),
  ...validateRegister(register, components),
  ...validateFindings(findings, components, evidenceIds),
  ...validateMatrix(rows, expected, evidenceIds, findingIds),
];

for (const e of errors) console.error(e);
const counts = Object.fromEntries(STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length]));
console.log(`${rows.length} rows; ${STATUSES.map((s) => `${s} ${counts[s]}`).join(", ")}`);
process.exit(errors.length ? 1 : 0);
