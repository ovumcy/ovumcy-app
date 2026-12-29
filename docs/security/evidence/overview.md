# Security evidence: register, coverage matrix, findings

This directory is where the security and privacy program (APP-124) records what was verified, how,
and with what result, for ovumcy-app (Android, iOS), ovumcy-sync-community and ovumcy-managed.
ovumcy-web is a separate product with its own threat model and is not covered here; only the format
of the results file per release ([release-results.md](release-results.md)) is shared with it.

Nothing here is an independent professional audit or an OWASP certification. The files record
self-assessment results that a third party can re-run.

## Files

| File | What it holds |
|---|---|
| `OWASP_COVERAGE_MATRIX.csv` | One row per requirement per component, keyed by the requirement's exact upstream identifier |
| `EVIDENCE_REGISTER.json` | One entry per run that backs a result: commit, artifact digest, tool and version, command, output hash |
| `SECURITY_FINDINGS.json` | Public derivative of the findings: severity, component, status; unfixed detail withheld |
| `evidence-register.schema.json`, `security-findings.schema.json` | JSON Schemas of the two files above |
| `components.json` | The components, their repository, and which standard each is assessed against, with the issue that owns it |
| `sources.json` | The upstream standards, pinned by version and sha256 (or commit) |
| `catalog.json` | Identifiers extracted from the pinned sources (generated) |
| `PUBLICATION_POLICY.md` | What may be published here and what stays in the private report store |
| `release-results.md`, `release-results.v1.schema.json`, `release-products.json`, `samples/` | Format of the results file per release, the products it covers, and a sample with invented values |
| `reports/` | Report skeletons, each owned by one issue |

## Standards and components

| Standard | Version | Rows per component | Components |
|---|---|---|---|
| OWASP MASVS (all eight categories) | v2.1.0 | 24 controls | `app-android`, `app-ios` |
| OWASP MASWE, with MASTG v2 tests in `test_ids` | v1.0.0 / v2.0.0 | 77 weaknesses per platform | `app-android`, `app-ios` |
| OWASP ASVS (L1, L2 and L3 rows) | 5.0.0 | 345 | `sync-server`, `managed-server` |
| OWASP API Security Top 10 | 2023 | 10 | `sync-server`, `managed-server` |
| OWASP SCVS | 1.0 | 87 | `app-build`, `sync-build`, `managed-build` |
| SLSA build track | v1.0 | 3 levels | `app-build`, `sync-build`, `managed-build` |
| CIS Docker Benchmark (ids via docker-bench-security v1.6.1) | v1.6.0 | 117 | `sync-deploy`, `managed-deploy` |

The matrix carries identifiers, levels and group names only. Requirement text stays upstream
(MASVS, MASWE, MASTG, ASVS and SCVS are CC BY-SA 4.0; the CIS benchmark text is CIS's own):
read it at the pinned source.

The target is ASVS Level 2 plus every applicable Level 3 requirement. All L3 rows are listed; a
baseline audit marks an L3 row `NOT APPLICABLE` only with a reason in `notes`.

## Matrix columns

`standard, version, requirement_id, component, level, group, parent_ids, test_ids, owner_issue`
come from the catalog and must not be edited by hand; `check.mjs` fails on any difference.
`status, evidence_ids, finding_ids, notes` are filled by the audits. Multi-valued cells use `;`.

- `parent_ids`: MASVS controls a MASWE weakness maps to; the ASVS section of an ASVS requirement.
- `test_ids`: MASTG v2 tests for that weakness or control on that platform (deprecated and
  placeholder tests excluded). Empty means MASTG has no test yet; the audit names its own test in
  the evidence entry.
- `level`: ASVS `L1`/`L2`/`L3`; MASWE profiles (`L1`, `L2`, `R` resilience, `P` privacy); SCVS
  lowest level that requires the control.

## Status vocabulary

| Status | Means | Requires |
|---|---|---|
| `PASS` | Verified to hold at the recorded commit or artifact | `evidence_ids` |
| `FAIL` | Verified not to hold | `evidence_ids`, `finding_ids` |
| `PARTIAL` | Holds in part | `evidence_ids`, `finding_ids` |
| `NOT TESTED` | No run backs a result. A test written but not run is still this | nothing |
| `BLOCKED` | Cannot be checked with what is available (no macOS, no iOS device, no Play production artifact, no host access) | reason in `notes` |
| `NOT APPLICABLE` | The requirement does not apply to this component | reason in `notes` |

Every row starts `NOT TESTED`. A result is never entered without the run that produced it.

## Recording a result

1. Run the check at a pinned commit (and artifact digest, when one is under test). Keep the raw
   output: in this directory under `runs/` when it is public under `PUBLICATION_POLICY.md`,
   otherwise in the private report store.
2. Add an entry to `EVIDENCE_REGISTER.json` with the next free `EV-NNNN`, the full 40-hex commit,
   the tool and its version, the exact command (secrets as variable names) and the sha256 of the
   raw output.
3. A failure gets a finding: full detail in the private findings file, a public entry in
   `SECURITY_FINDINGS.json` with the same `SF-NNNN` and `reproduction: "withheld"` until fixed.
4. Set the matrix row's `status`, `evidence_ids`, `finding_ids`.
5. Run `node scripts/security-evidence/check.mjs` and the tests.

## Tooling

```
node scripts/security-evidence/check.mjs            # validate matrix, register, findings
node --test scripts/security-evidence/lib.test.mjs  # tests of the tooling
node scripts/security-evidence/build-matrix.mjs     # regenerate rows after catalog/components change
node scripts/security-evidence/build-catalog.mjs <source-dir>
```

`build-matrix.mjs` keeps the filled columns of rows that still exist and refuses to drop a row that
carries a result. `build-catalog.mjs` verifies every source against `sources.json` before reading
it. To refill `<source-dir>` (a new standard version means new pins in `sources.json`):

```
gh release download v2.1.0 -R OWASP/masvs -p OWASP_MASVS.yaml -D <source-dir>
gh release download v1.0.0 -R OWASP/maswe -p OWASP_MASWE.yaml -D <source-dir>
gh release download latest -R OWASP/ASVS -p '*5.0.0_en.flat.json' -D <source-dir>
gh release download 1.0 -R OWASP/Software-Component-Verification-Standard -p OWASP_SCVS-1.0.json -D <source-dir>
git clone --depth 1 --branch v2.0.0 https://github.com/OWASP/mastg <source-dir>/mastg
git clone --depth 1 --branch v1.6.1 https://github.com/docker/docker-bench-security <source-dir>/docker-bench-security
```

The ASVS release tag is named `latest`, so the sha256 pin, not the tag, identifies the file.
