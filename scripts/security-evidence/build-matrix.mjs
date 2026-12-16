// Regenerates OWASP_COVERAGE_MATRIX.csv from catalog.json and components.json. Rows that
// already exist keep their status, evidence, findings and notes; new rows start NOT TESTED.
// A row that leaves the catalog while it still carries a result stops the run.
//
//   node scripts/security-evidence/build-matrix.mjs
import { writeFileSync } from "node:fs";

import { buildRows, csvToMatrix, matrixToCsv, mergeRows } from "./lib.mjs";
import { MATRIX, path, readJson, readText } from "./files.mjs";

const generated = buildRows(readJson("catalog.json"), readJson("components.json"));
const current = readText(MATRIX);
const { rows, dropped } = mergeRows(generated, current ? csvToMatrix(current) : []);
if (dropped.length) {
  for (const r of dropped) {
    console.error(`dropped with a result: ${r.standard} ${r.requirement_id} ${r.component} (${r.status})`);
  }
  process.exit(1);
}
writeFileSync(path(MATRIX), matrixToCsv(rows));
console.log(`${MATRIX}: ${rows.length} rows`);
