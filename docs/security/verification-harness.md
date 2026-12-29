# Privacy verification harness

Checks that a sync server operator sees no health data or key material, and that the app refuses
what a hostile operator can send. It runs the app's real sync code against a real
ovumcy-sync-community server; every request and answer passes through a harness that records it
and, per case, rewrites it the way an operator controlling the server could.

Code: `src/test/verification/` (canary scanner, traffic harness, with their own tests) and
`src/sync/privacy-verification.live.test.ts` (the cases). CI runs it in the `Sync live contract`
workflow against the server commit pinned in `cross-repo-manifest.json` and keeps the Jest result as
the `privacy-harness-result` artifact.

## Running it

```sh
# A throwaway server, as the CI job starts it (see .github/workflows/sync-live.yml):
# BIND_ADDR=127.0.0.1:8080 DB_PATH=/tmp/sync.sqlite FIELD_ENCRYPTION_KEY=$(openssl rand -hex 32)
#   ovumcy-sync-community migrate && ovumcy-sync-community serve > /tmp/sync.log 2>&1
OVUMCY_SYNC_LIVE_BASE_URL=http://127.0.0.1:8080 \
OVUMCY_SYNC_LIVE_DB_PATH=/tmp/sync.sqlite \
OVUMCY_SYNC_LIVE_SERVER_LOG=/tmp/sync.log \
  npm run test:verify:privacy
```

Without `OVUMCY_SYNC_LIVE_BASE_URL` the suite is skipped. The two file variables are optional;
without them the server-side scan is skipped and the network checks still run.

## Canary method

Each run mints values unique to it and plants them in a day log: a note, a temperature and a
weight. The recovery phrase and master key of every account the run creates are
added as canaries too. A canary counts as found in any of these forms: plain, lower or upper case,
percent-encoded, hex, UTF-16LE, standard or URL-safe base64 at every byte alignment, and its
SHA-256 as hex, base64 or raw bytes (a bare hash of a low-entropy value lets the holder guess it).

Encrypted-looking output is not taken as proof: the check is that the canary is absent in every
form, and a positive control shows the path carried it (the restored record holds the canaries;
the login, sent by design, is found in the registration request).

Keys are also matched as raw bytes and the encodings of those bytes.

Scanned, in the last case so that every case's traffic is covered: every URL, header, request
body and response body; the app's console output; and, when configured, the server's SQLite
database, its WAL file and its log. A configured file that is missing fails the run. The log scan
leaves out the two short numeric canaries, which free-text log lines could match by chance.

The day-log model keeps no longer temperature or weight, and `36.79` is also how second 36 of a
server timestamp reads. The scanner therefore blanks the seconds of a full `hh:mm:ss.fraction`
clock time before it matches; the same number anywhere else is still a hit.

## Operator attacks (today's protocol)

| Case | The operator | Expected app behaviour |
|---|---|---|
| Altered ciphertext | flips one byte and recomputes the checksum | restore refused, local data kept |
| Relabelled generation | serves the blob under another generation | restore refused |
| Another account's blob | serves a different account's valid blob | restore refused, nothing written |
| Replayed older blob | serves this account's earlier blob | the user is asked; on no, local data kept |
| Substituted recovery package | answers with another wrapped key and fingerprint | upload stops, nothing written |
| Cross-origin redirect | answers through a redirect to another host | answer refused |

## Test vectors

`docs/security/test-vectors/` holds one vector per cryptographic format with its exact bytes and
the mutations a reader must refuse; `src/security/crypto-test-vectors.test.ts` checks the app's
encrypt and decrypt paths against it on every pull request. See the README there.

## Metadata, before the metadata stage

`src/test/verification/metadata-baseline.test.ts` measures what the size of the stored blob tells
the operator: it grows by about 480 bytes per logged day, changes with a pregnancy record and with
note length, and carries no padding. The numbers are evidence EV-0009
(`docs/security/evidence/runs/EV-0009-metadata-before.json`); the assertions pin today's leak, so
padding has to change them on purpose.

`src/test/verification/partner-push-baseline.test.ts` does the same for the partner summaries sent
to the managed cloud: a full-level one grows by about 480 bytes per logged day. Evidence EV-0015
(`docs/security/evidence/runs/EV-0015-partner-push-before.json`) holds the numbers from before pushes
were tied to a change, when every app start, return to the foreground and saved day uploaded one per
live grant; the run is repeatable at the commit named in the register.
`src/services/managed-partner-push-cadence.test.ts` counts the requests of the present rule.

Request timing on a device is not measured yet; battery and CPU are BLOCKED (no device or emulator).

## CI gates

| Gate | Where | Blocks on |
|---|---|---|
| Pull request | `npm test` (`quality`), `Sync live contract` pin leg, `gitleaks`, `Security` (npm audit, Trivy), `Security evidence` | a failing vector, privacy harness case, secret, vulnerable dependency or invalid evidence file |
| Release | `release-gate` job in `release-artifacts.yml` (`scripts/security-evidence/release-gate.mjs`) | a tagged commit whose required security checks did not all pass, or an open confirmed high or critical app finding in `SECURITY_FINDINGS.json` |
| Scheduled | `privacy-extended.yml`, nightly and on demand | the harness against the server's current main, and `scripts/verify-privacy.sh` run as a third party would |

## One run

`scripts/verify-privacy.sh` builds the pinned server with `go install`, starts it on a temporary
database, and runs the vectors, the metadata measurement and the privacy harness with the server-side
scan; it prints `VERIFIED` only when all of them pass. See
[INDEPENDENT_VERIFICATION_GUIDE.md](INDEPENDENT_VERIFICATION_GUIDE.md#privacy-checks-in-one-run).

## Limits of this check

- The capture sits at the app's JavaScript fetch boundary. Traffic from native code, the OS, DNS
  or third-party SDKs is not seen; that needs an emulator behind a TLS proxy (not built yet).
- Community sync in self-hosted mode only. Managed cloud, partner sharing, device enrollment and
  revocation, account recovery, billing and account deletion are not driven yet.
- Rollback and fork resistance are checked only in the replay case above; the wider properties
  belong to the state-chain and fork-consistency stages of the security program.
- iOS runtime: BLOCKED (no macOS host and no device). Play purchases: BLOCKED (no production
  artifact).

A passing run is evidence for the cases above at the commit it ran on, nothing broader.
