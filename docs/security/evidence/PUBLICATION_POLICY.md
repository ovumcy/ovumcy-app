# Publication policy for security evidence

ovumcy-app and ovumcy-sync-community are public repositories. What the security program writes
into them is public the moment it is pushed, and stays in git history after a later deletion.

## Never in a public repository

- Exploitation detail of an unfixed issue: reproduction steps, payloads, proof-of-concept code,
  request sequences, or a source location precise enough to act as one while the issue is open.
- Secrets of any kind: tokens, keys, passwords, connection strings, signing material, including
  test values from a live or shared environment. Commands name the variable, never its value.
- Real health data, real account identifiers, real device identifiers, real IP addresses. Test runs
  use synthetic data only.
- Raw logs or captures that were not reviewed for the three items above.

## Where the rest goes

- **Private report store** — full findings (`SECURITY_FINDINGS.json` in its private form, same
  schema), internal audit reports, raw outputs that carry unfixed detail. Its location is an open
  decision of the program; until it is recorded, such material is not committed to any public
  repository.
- **Public** (this directory) — the coverage matrix, the evidence register, public findings with
  `reproduction: "withheld"` while unfixed, reviewed raw outputs under `runs/`, and the sanitized
  reports under `reports/`.

## When a finding is fixed

Once the fix is released and its `remediation.status` is `fixed` (or the finding is withdrawn as
`false-positive`), its reproduction may be published. A finding that is `accepted` stays withheld:
accepting a risk does not remove it.

## Enforcement

`node scripts/security-evidence/check.mjs` fails when an unfixed public finding carries anything
but `"withheld"` as its reproduction. The other rules are not machine-checkable and are checked in
review of every change to this directory; the repository's secret scanning runs on it as on any
other path.
