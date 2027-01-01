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
weight. The recovery phrase, the master key and the password of every account the run creates are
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

## Operator attacks (the next sync protocol)

That protocol is switched off in every build. These cases run the whole app on up to three devices,
against a real server at the pinned commit or against the double in `src/test/sync-state-server.ts`,
and compare the diary record by record. What the app cannot notice is listed as such; the promises
are in [the trust model](../sync-trust-model.md), "Signed Device List".

| The server | Expected app behaviour | Checked by |
|---|---|---|
| Got an older copy of its database back and shows an older backup | restore refused; the backup is replaced only after a yes | `cannot pass an older backup off as the newest one` in `sync-state-restored-server.live.test.ts` |
| Shows the list from before a removal and a new phrase to the device that made them | refused; after a yes that device puts both back, and the removed device and the old phrase open nothing again | `gets a removal and a new phrase back from the device that made them`, same file |
| Shows that older list to a new device | **not noticed by the phrase**; the removed device stands in the list that is shown, and the code of a device that knows the newer list fits none in it | `shows a new device by its codes that a list is older than the devices know`, same file |
| Goes on with that older list together with the removed device | **not noticed** by a device that has not seen the removal: the removed device can open what it uploads meanwhile. Once it is shown the other list it refuses, keeps its diary, and the phrase leads back. A device that has seen the removal refuses at once | `is followed by a device that has not seen it, which then refuses the other list`, `gets nothing from the device that made it, whatever the removed one adds` in `sync-state-hostile-server.test.ts` |
| Hides everything | a listed device refuses and sends nothing under the earlier protocol; **a new device** takes it for an account without a backup, and stores nothing there | `gets nothing under an earlier protocol from a listed device that enters its phrase`, `is taken for an account without a backup by a new device, which stores nothing`, same file |
| Says that it stored a backup, and did not | **believed** until the next sync of that device, which refuses the older one and asks | `is believed for the time being, and is found out by the next sync`, same file |
| Shows any earlier state, or parts of several, in any order of actions | no device accepts a list or a backup behind what it knows, and no diary changes except by a restore | `sync-state-hostile-server.property.test.ts` |
| Has lost everything | the device brings back list, phrase and diary | `gets list, phrase and diary back when it has lost everything` in `sync-state-restored-server.live.test.ts` |
| Is cut off at any request of a removal or a phrase change | the change is there whole or not at all, and the app then says which phrase opens the backup | `sync-state-devices.live.test.ts` |
| Does not know the protocol | the app asks for an update of the server and stores nothing there | `sync-state-old-server.live.test.ts` |
| Changes one byte of the backup, shows it under another generation, or shows the backup of another account | refused by a listed device and by a new one, and not replaced by an upload; both diaries stay as they are, and the phrase is not blamed | `cannot pass off a backup …` in `privacy-verification-v2.live.test.ts` |
| Changes one byte of the recovery package, or shows that of another account | a new device stores nothing and is not in the list; a listed device goes on with its backups | `cannot pass off a recovery package …`, same file |
| Redirects to another host, or answers from one | the request does not reach that host, and the answer is refused | `cannot send a request on to another host`, `cannot answer from another host`, same file |

The last case of that file is the canary scan for this protocol: made-up notes, a temperature, a weight
and device names, the phrases, the keys of phrase, devices and backup, and the key of today's protocol
are in no traffic and no console output, and in no file of the server's database. The log scan leaves
out the two numbers, as above. The passwords are canaries too: the server gets a proof and never the
password itself.

The account on a server of one's own, in `sync-state-account.live.test.ts`:

| The case | Expected behaviour | Checked by |
|---|---|---|
| A backup with every kind of record | arrives whole on another device, and comes back | `carries every kind of record to another device` |
| The password without the code of the second factor | no session and no diary | `gives no session for the password alone once it wants a code` |
| A password reset with the recovery code alone | waits; list, backup and old password stay; its cancel signs the device out and gives a new recovery code, and the new password never signs in | `holds a password reset without a code, and takes its cancel` |
| Five wrong codes | the sixth is refused with a time to wait, also where it is right; nothing is changed | `looks at no more than five wrong codes, and changes nothing` |
| The account is deleted | the number of rows in every table is as before the account, another account syncs on, and the other device keeps its diary | `is gone from the database after its deletion, and no other one is touched` |

For an account of Ovumcy Cloud the account service remembers the newest entry of the list, and gives
a permission for each start-over, phrase change and removal with a new phrase. These cases run the
app against both servers at their pinned commits, in `sync-state.managed.live.test.ts`:

| The case | Expected behaviour | Checked by |
|---|---|---|
| The sync server got an older copy of its database back | refused by every device, also by one that still opens the older backup; the device that has the list puts it back | `is refused, and gets its list back from the device that has it` |
| The same, and no device has the list | refused; the account begins again only after a yes, with a backup of the diary on that device | `is refused without a device that has the list, and begins again after a yes` |
| The sync server has nothing left, and a device that was taken out of the list finishes a start-over from before | asked again first; after a no, the device that has the list puts everything back, also only after a yes, because its list could be older than the lost one | `is not replaced by a start-over from before without a new yes, and comes back whole` |
| The same, and a device that never was in the list uploads its first backup | the start-over from before does not go out with it, and is asked about again | `gets no start-over from before as the first backup of a device without a list` |
| Someone sends the permission of a start-over again | refused by the sync server | `lets a device in no list start over, with a permission for one time` |
| The app ends before or after the request of a removal or a phrase change | the change is there whole or not at all, and the next try finishes it | `a removal with a new phrase goes out, finishes both`, `a phrase change goes out, has one phrase that opens the backup and names it` |
| The plan ends and comes back | nothing is stored meanwhile, and diary, list and backup are as before | `keeps the diary, the list and the backup as they were`, `finishes a phrase change that the end of the plan stopped` |
| The account wants a code at sign-in | no device is taken in, removed or given a new phrase without a code; a wrong or used code changes nothing, and one code is enough for a change whose answer was lost | `takes a device in only with the code`, `removes a device together with a new phrase once, after a wrong code and a used one`, `changes the phrase once, after a wrong code and a used one`, `changes nothing where the person stops after a wrong code`, `makes one change of a request whose answer was lost, for one code` |
| The sync server has nothing left and the account service names no list, and a device finishes a start-over from before | asked again first | `takes a start-over from before only after a new yes, also where nobody names a list` |
| The same, and the first backup of a device, whose answer was lost, goes out again | **not asked about**; the device with the newer list keeps its diary and puts list and backup back | `loses no diary where a first backup without an answer goes out again, and nobody knows of a list` |
| A backup with every kind of record | arrives whole on another device, and comes back | `carries every kind of record to another device` |
| The account is new, its plan ends, and comes back | it begins with a trial; the app and the account service say the same each time about whether it may sync | `begins with a trial, and says each time whether it may sync` |
| The account is deleted | the number of rows in every table of both databases is as before the account, but for one note of the sync server that the sessions of this id have ended; another account syncs on | `is gone from both servers after its deletion, and no other one is touched` |
| Someone reads the traffic, the databases and the logs of both servers | no made-up record, device name, phrase, key or password in the files, and none but the password in the traffic | `leaves no record, device name, phrase or key where an operator can read it` |

Not covered by them: the hosted service as it is deployed, and an account service that works together
with a dishonest sync server.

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
to the managed cloud: they are padded, so a size shows only the step a diary falls in. Evidence
EV-0015 (`docs/security/evidence/runs/EV-0015-partner-push-before.json`) holds the numbers from
before that: a full-level one grew by about 480 bytes per logged day, and every app start, return to
the foreground and saved day uploaded one per live grant.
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
- For today's protocol rollback is checked only in the replay case above. For the next one a list
  that was split in two is refused by a device that has seen the other half; two devices do not
  compare what each was shown.
- iOS runtime: BLOCKED (no macOS host and no device). Play purchases: BLOCKED (no production
  artifact).

A passing run is evidence for the cases above at the commit it ran on, nothing broader.
