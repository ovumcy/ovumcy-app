# Independent verification of an Android release

How anyone, without trusting the Ovumcy maintainers, checks that a release APK or AAB was built
from the public source at a given tag. The claims and their limits are in
[SUPPLY_CHAIN_SECURITY_REPORT.md](SUPPLY_CHAIN_SECURITY_REPORT.md); this page is the procedure.

## What you can check, and what you cannot

| Question | Checkable | How |
|---|---|---|
| Was this APK/AAB produced by the project's release workflow at this tag? | yes | step 1 and 2: Sigstore attestations and cosign bundle, recorded in the public Rekor log |
| Does the tag's source rebuild to the same contents? | yes | step 4: rebuild in the pinned image, entry-by-entry comparison |
| Which dependencies are inside? | yes | the npm SBOM attestation, and `gradle-release-runtime-classpath.txt` with its cosign bundle |
| Is the APK Google Play installed on my phone built from that source? | partly, by hand | "Play-delivered APKs" below; not automated |
| Is the iOS app built from that source? | no | App Store binaries are encrypted per device and cannot be compared (BLOCKED) |

## Requirements

`git`, a current [`gh`](https://cli.github.com/) (the script uses `gh attestation verify --source-ref`),
[`cosign`](https://docs.sigstore.dev/cosign/system_config/installation/) 3.x (the release workflow writes 3.x bundles), Docker with about 40 GB of free disk and 8 GB of memory (set `LOW_MEMORY=1` below
that), Node 24. Linux or macOS; on Windows use Git Bash. A rebuild takes one to three hours.

## Getting the files

The release workflow (`.github/workflows/release-artifacts.yml`) keeps `app-release.apk`,
`app-release.aab`, their `.sigstore.json` bundles, `SHA256SUMS`, `SOURCE` and the dependency
inventories as workflow artifacts of the tag's run (Actions → "Android release artifacts" → the
run for the tag). Where a release page attaches them, use those.

## Running the check

```sh
git clone https://github.com/ovumcy/ovumcy-app && cd ovumcy-app
scripts/verify-android-release.sh v1.2.3 /path/to/downloaded/files
```

The script exits 0 and prints `VERIFIED` only when every step passes.

1. **Provenance and SBOM.** `gh attestation verify` checks the SLSA provenance and the CycloneDX
   SBOM attestations: signed by a
   short-lived Sigstore certificate issued to the release workflow of `ovumcy/ovumcy-app` running
   for `refs/tags/<tag>`, and present in Rekor. It names the commit the workflow built.
2. **cosign bundle.** The same binding checked with cosign alone, without GitHub's API:
   certificate identity `https://github.com/ovumcy/ovumcy-app/.github/workflows/release-artifacts.yml@refs/tags/<tag>`,
   issuer `https://token.actions.githubusercontent.com`.
3. **Tag.** Resolves the tag to its commit and checks its signature when it has one. An unsigned
   tag is reported, not failed: the binding of artifact to commit rests on steps 1, 2 and 4.
4. **Rebuild.** Checks the tagged commit out into a temporary worktree, builds it with that
   commit's own pinned recipe ([reproducible-builds.md](reproducible-builds.md)) and compares the
   result with the downloaded files entry by entry. Signature files under `META-INF/` are listed
   but do not decide the result.

Steps 1 and 2 prove where a file came from; step 4 proves what it contains. Step 4 alone, run by
someone else on their own machine, is the check that does not depend on GitHub or Sigstore.

## Play-delivered APKs (manual, partial)

Play does not install the uploaded AAB. It re-signs it with the app signing key Google holds
(Play App Signing) and generates per-device split APKs from it. So:

- A Play-installed APK is never byte-identical to anything the project publishes; its signature
  is Google's.
- The split APKs' contents can still be compared with splits generated from the reproduced AAB:
  pull them (`adb shell pm path <package>`, then `adb pull` each path), generate splits for the
  same device from the rebuilt AAB with Google's
  [bundletool](https://developer.android.com/tools/bundletool) (`build-apks --connected-device`),
  and compare each pair with `compare-android-archives.mjs`. Expected differences: signature
  files, and anything Play adds (for example the source stamp and the `stamp-cert-sha256` entry,
  or a version-specific `AndroidManifest.xml` change). Any other difference is a finding.
- This needs a production release on Play. Until one exists the comparison is **BLOCKED** and no
  result is claimed.

## Privacy checks in one run

Separate from the release check above: this one shows what a sync server operator can see and
what the app refuses from a hostile one. It needs Go, Node 24, `curl` and `openssl`, and takes a few
minutes.

```sh
git clone https://github.com/ovumcy/ovumcy-app && cd ovumcy-app
npm ci
scripts/verify-privacy.sh
```

The script builds ovumcy-sync-community at the commit `cross-repo-manifest.json` pins, starts it on
`127.0.0.1:18080` (`OVUMCY_VERIFY_PORT` changes the port) with a database under
`.tmp/verify-privacy/`, and runs, against the app's real code:

- the cryptographic test vectors in `docs/security/test-vectors/`;
- the metadata measurement (stored blob size against account content);
- the privacy harness: synthetic canary records, the operator attacks listed in
  [verification-harness.md](verification-harness.md), and a scan of every request and answer, the
  app's console and the server's database, WAL and log for any canary or key in any encoding.

It prints `VERIFIED` only when all of them pass. The canaries are new on every run, so the output
differs between runs; compare the list of passed cases with evidence EV-0002 and EV-0008 in
`docs/security/evidence/EVIDENCE_REGISTER.json`, not a hash. What it does not cover is listed under
"Limits of this check" in verification-harness.md.

## Reporting a mismatch

A difference in step 4 outside `META-INF/` signature files is a security-relevant finding. Report
it privately as described in [SECURITY.md](../../SECURITY.md), with the script's output and both
`SHA256SUMS`.
