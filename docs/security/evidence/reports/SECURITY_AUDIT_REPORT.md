# Security audit report (public summary)

Owning issue: APP-128 (ovumcy-app), SYNC-36 (ovumcy-sync-community), MNG-72 (ovumcy-managed); the
reassessment section: APP-139. Status: ovumcy-app, ovumcy-sync-community and ovumcy-managed
baselines recorded.

Sanitized derivative of the internal audit reports in the private report store
(`../PUBLICATION_POLICY.md`). Self-assessment, not an independent professional audit.

## Scope and revisions

| Repository | Revision audited | Artifact digest | Date |
|---|---|---|---|
| ovumcy-app | `49a07c88` (source; CI evidence at `668536d0`, same `src/` and `app/`) | none (no APK under test) | 2026-12-16 |
| ovumcy-sync-community | `2d543993` (source; a local image built from it for the container checks) | none published (local build, id in EV-0113) | 2026-12-19 |
| ovumcy-managed | `79a87618` (source; local image build for the image checks) | none (local build only, not pushed) | 2026-12-19 |

## Method

Standards and identifiers: `../overview.md`. Tools and versions: the evidence register entries.

## Coverage

Counts per standard and component by status, generated from `../OWASP_COVERAGE_MATRIX.csv`.

| Component | PASS | FAIL | PARTIAL | NOT TESTED | BLOCKED | NOT APPLICABLE |
|---|---|---|---|---|---|---|
| app-android (MASVS + MASWE, 101 rows) | 15 | 7 | 34 | 20 | 1 | 24 |
| app-ios (MASVS + MASWE, 101 rows) | 9 | 9 | 25 | 0 | 32 | 26 |
| sync-server (ASVS + API Top 10, 355 rows) | 44 | 16 | 61 | 85 | 7 | 142 |
| sync-build (SCVS, 87 rows; the SLSA rows belong to SYNC-43) | 38 | 2 | 9 | 14 | 3 | 21 |
| sync-deploy (CIS Docker, 117 rows) | 31 | 4 | 3 | 1 | 69 | 9 |
| managed-server (ASVS + API Top 10, 355 rows) | 8 | 11 | 35 | 146 | 19 | 136 |
| managed-build (SCVS, 87 rows) | 2 | 0 | 8 | 55 | 5 | 17 |
| managed-deploy (CIS Docker, 117 rows) | 0 | 5 | 4 | 31 | 67 | 10 |

A PASS rests on a run in the register (security unit suites, the privacy verification harness). A
property that holds on reading the source but has no run behind it stays NOT TESTED. A second
pass scanned the release APK of the reproducible build (MobSF, a credential-format scan), the tree
with Semgrep, and the npm and Gradle dependency sets with OSV-Scanner (EV-0010 to EV-0012). No
Android runtime pass (emulator, ADB, instrumentation) has run; those rows stay NOT TESTED. iOS runtime rows are BLOCKED: no macOS and no iOS device.

ovumcy-sync-community follows the same rule. Runs: the Go test suite, gosec, Semgrep, staticcheck,
go vet, govulncheck, OSV-Scanner, gitleaks, Trivy (source and image), hand-driven API tests and an
unauthenticated OWASP ZAP API scan against a local container, docker-bench-security. Not run:
concurrency races, rate-limit trips, enumeration timing, oversized bodies and headers, an
authenticated ZAP pass, the race detector.

ovumcy-managed follows the same rule: a PASS rests on a run — the full test suite at the commit
(EV-0206), hand-driven API tests and a ZAP API scan against a local instance (EV-0212, EV-0213),
static scanners (EV-0200 to EV-0205) or the repository settings read (EV-0214). A row that holds on
the manual source review alone (EV-0207 to EV-0211, unfixed detail private) is NOT TESTED and says
so in its notes; FAIL and PARTIAL rows may rest on that review. SLSA rows belong to MNG-77.

## Findings

Count by severity and remediation status; one line per finding (`SF-NNNN`, title, severity,
status). Detail of unfixed findings is withheld.

ovumcy-app baseline: 37 findings — critical 0, high 0, medium 8, low 24, info 5; 3 fixed, 34 open.
Titles, components and status: `../SECURITY_FINDINGS.json`.

ovumcy-sync-community baseline: 55 findings (SF-0100 to SF-0154) — critical 0, high 0, medium 4,
low 23, info 28, all open. Most are documentation, logging, hardening and policy gaps; none gave a
cross-account read or write in review or in the local tests.

ovumcy-managed baseline: 35 findings (SF-0200 to SF-0234) — critical 0, high 0, medium 1, low 16,
info 18; 32 open, 1 in progress, 1 fixed after the baseline, 1 accepted.

## Blocked and not applicable

What could not be checked and why; which requirements were ruled out and why.

ovumcy-app: iOS runtime (no macOS, no device); the Play Console data-safety form (no access). The
resilience profile (root, tamper, debugger and instrumentation detection, obfuscation) is NOT
APPLICABLE: a compromised device is out of scope in `SECURITY.md` and the client is open source.
WebView rows are NOT APPLICABLE: the app has no WebView.

ovumcy-sync-community: CIS sections 1–3 and 6 and the operator's TLS edge are BLOCKED (no access to
a production host). NOT APPLICABLE: ASVS V3 browser rows (JSON API, no pages or cookies), V9 (no
self-contained tokens), V10 (no OAuth or OIDC), V17 (no WebRTC), MFA types the server does not
offer, CIS section 7 (no swarm), SCVS procurement rows.

ovumcy-managed: the production host, Docker daemon, reverse proxy and TLS configuration were not
available (CIS Docker sections 1-3, 5.1-5.3 and 6, transport-security and HSTS rows are BLOCKED), nor
real Google Play purchases, notifications and refunds (store-backed flows BLOCKED). Published SBOMs
were not fetched (SBOM content rows NOT TESTED). OAuth/OIDC client, resource-server and provider
rows, browser-frontend, file-handling and WebRTC rows are NOT APPLICABLE: the service is a JSON API
with opaque bearer sessions and no such role; swarm rows: compose only.
