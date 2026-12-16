# Security audit report (public summary)

Owning issue: APP-128 (ovumcy-app), SYNC-36 (ovumcy-sync-community), MNG-72 (ovumcy-managed); the
reassessment section: APP-139. Status: ovumcy-app baseline recorded; the two server repositories not started.

Sanitized derivative of the internal audit reports in the private report store
(`../PUBLICATION_POLICY.md`). Self-assessment, not an independent professional audit.

## Scope and revisions

| Repository | Revision audited | Artifact digest | Date |
|---|---|---|---|
| ovumcy-app | `49a07c88` (source; CI evidence at `668536d0`, same `src/` and `app/`) | none (no APK under test) | 2026-12-16 |
| ovumcy-sync-community | | | |
| ovumcy-managed | | | |

## Method

Standards and identifiers: `../overview.md`. Tools and versions: the evidence register entries.

## Coverage

Counts per standard and component by status, generated from `../OWASP_COVERAGE_MATRIX.csv`.

| Component | PASS | FAIL | PARTIAL | NOT TESTED | BLOCKED | NOT APPLICABLE |
|---|---|---|---|---|---|---|
| app-android (MASVS + MASWE, 101 rows) | 13 | 7 | 30 | 26 | 1 | 24 |
| app-ios (MASVS + MASWE, 101 rows) | 9 | 9 | 25 | 0 | 32 | 26 |

A PASS rests on a run in the register (security unit suites, the privacy verification harness). A
property that holds on reading the source but has no run behind it stays NOT TESTED. No Android
runtime pass (emulator, ADB, instrumentation) and no APK scan ran in this baseline; those rows stay
NOT TESTED. iOS runtime rows are BLOCKED: no macOS and no iOS device.

## Findings

Count by severity and remediation status; one line per finding (`SF-NNNN`, title, severity,
status). Detail of unfixed findings is withheld.

ovumcy-app baseline: 33 findings — critical 0, high 0, medium 8, low 21, info 4. Titles, components
and status: `../SECURITY_FINDINGS.json`.

## Blocked and not applicable

What could not be checked and why; which requirements were ruled out and why.

ovumcy-app: iOS runtime (no macOS, no device); the Play Console data-safety form (no access). The
resilience profile (root, tamper, debugger and instrumentation detection, obfuscation) is NOT
APPLICABLE: a compromised device is out of scope in `SECURITY.md` and the client is open source.
WebView rows are NOT APPLICABLE: the app has no WebView.
