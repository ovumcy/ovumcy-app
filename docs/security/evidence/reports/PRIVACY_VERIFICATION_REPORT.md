# Privacy verification report

Owning issue: APP-127; metadata before/after measurements: APP-133. Status: baseline (BEFORE) runs
recorded; the emulator capture and the managed flows are not run yet.

What the server operator and the network can observe, measured rather than asserted. Method and
commands: [verification-harness.md](../../verification-harness.md).

## Setup

Harness: `src/test/verification/`, `src/sync/privacy-verification.live.test.ts`,
`src/security/crypto-test-vectors.test.ts`. Server: ovumcy-sync-community at the commit pinned in
`cross-repo-manifest.json`, self-hosted mode, throwaway SQLite database. Data: synthetic canary
records minted per run (note, temperature, weight) plus each account's recovery phrase, master key
and device secret.

## Network observations

Community sync, at the app's fetch boundary: no canary or key in any encoding in any URL, header or
body (EV-0002). Native, OS, DNS and SDK traffic: NOT TESTED (needs the emulator behind a TLS proxy).
Managed cloud, partner sharing, device enrollment and revocation, recovery, billing, account
deletion: NOT TESTED.

## Operator-visible data

Server database, WAL and log hold no canary or key (EV-0002). Stored blob size reveals the number
of logged days (about 480 bytes each), a pregnancy record and note length; no padding; the
generation is upload wall-clock time in the clear (EV-0009).

## Malicious-server runs

Altered ciphertext, relabelled generation, another account's blob, substituted recovery package
and cross-origin redirect are refused; a replayed older blob asks the user and keeps local data on
no (EV-0002). Every format's mutated vectors are refused by the app's readers (EV-0008).

## Limits

The checks above, at the commits they ran on, nothing broader. iOS runtime: BLOCKED (no macOS host,
no device). Play purchases: BLOCKED (no production artifact). Request timing, battery and CPU: not
measured (timing NOT TESTED, battery and CPU BLOCKED: no device or emulator).
