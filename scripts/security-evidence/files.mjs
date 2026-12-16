import { existsSync, readFileSync } from "node:fs";

export const EVIDENCE_DIR = new URL("../../docs/security/evidence/", import.meta.url);
export const path = (name) => new URL(name, EVIDENCE_DIR);
export const readJson = (name) => JSON.parse(readFileSync(path(name), "utf8"));
export const readText = (name) => (existsSync(path(name)) ? readFileSync(path(name), "utf8") : null);
export const MATRIX = "OWASP_COVERAGE_MATRIX.csv";
