# Supply-chain security report — ovumcy-app

What a user or auditor can verify about how the Android and iOS apps are built and delivered, what
they cannot, and why. Status words: PASS, FAIL, PARTIAL, NOT TESTED, BLOCKED, NOT APPLICABLE. A
PASS names its evidence; a control that exists but has not produced evidence yet is NOT TESTED.

Procedures: [reproducible-builds.md](reproducible-builds.md),
[INDEPENDENT_VERIFICATION_GUIDE.md](INDEPENDENT_VERIFICATION_GUIDE.md),
[supply-chain.md](supply-chain.md), [gradle-dependency-verification.md](gradle-dependency-verification.md).

## Two claims, kept apart

**Claim 1 — the project's release artifact is reproducible.** The release APK and AAB built from a
tag in the pinned image have the same contents on any machine, and the copy the release workflow
produced is attested to that tag. This is a property of the source and the build recipe; the
project controls every input.

**Claim 2 — the app a store delivers can be checked against claim 1.** It depends on what the
store does after upload, which the project does not control. On Google Play it holds only in part
and only by hand; on the App Store it cannot be made at all. Nothing below lets claim 1 stand in
for claim 2.

## Android: how a release reaches a device

**Play App Signing.** An app published as an AAB is signed for delivery by Google with an app
signing key Google holds; the developer only signs the upload with an upload key. The APK on a
device therefore carries Google's signature, never the project's, and a byte comparison with any
project artifact fails by construction.

**App Bundle splits.** Play does not deliver the AAB. It generates a base APK and configuration
splits (ABI, screen density, language) per device, and may add delivery metadata (for example
`com.android.vending.derived.apk.id` in the manifest, and a source stamp). The installed split
set is a function of the AAB *and* Google's generator version *and* the device profile.

**What this leaves checkable.** The DEX, native libraries, resources and JS bundle inside the
splits come from the AAB. Generating splits for the same device from the reproduced AAB with
`bundletool` and comparing entry by entry isolates Google's changes from the project's content —
the manual procedure in the verification guide. Expected differences are signatures and Play's
metadata; anything else is a finding. **Status: BLOCKED** until a production release exists on
Play.

**Code transparency (not adopted).** bundletool can add a code-transparency file to an AAB:
a JWS, signed with a key the developer holds and Google does not, that lists the hashes of the
DEX and native code. Users can then check Play-delivered code against it on the device, without
rebuilding. It closes most of the claim 2 gap for code (not for resources), at the cost of one
more long-lived key to protect. Adopting it is a key-management decision for the owner.

## Android: EAS cloud builds against the pinned image

The `production` profile in `eas.json` builds on Expo's EAS servers. Their build image, toolchain
patch levels and environment are Expo's; they are not pinned by this repository and cannot be
re-created by a third party. An EAS build also auto-increments `versionCode` (`autoIncrement`),
so its manifest differs from the committed one.

Consequence: an artifact from EAS is **not** covered by claim 1, even from the same commit.
Making the Play upload a reproducible artifact means building the AAB in the pinned image (the
release workflow already does) and signing *that* file with the upload key, instead of letting
EAS build it. Signing configuration and the move away from EAS builds for production are owner
decisions; nothing here changes them.

A local `eas build --local` uses the developer machine's toolchain: no better than EAS for
claim 1 unless run inside the pinned image.

## iOS

App Store binaries are encrypted per device (FairPlay) and thinned per device by Apple, and the
signing identity is Apple-managed for distribution. An installed iOS app cannot be compared with
any source build. The iOS build itself has not been made reproducible: there is no macOS host in
this project's tooling. **Status: BLOCKED** (no macOS, no iOS device; App Store delivery is not
verifiable by design).

## Controls and status

| Area | Control | Status | Evidence / reason |
|---|---|---|---|
| Build inputs | Actions pinned by commit SHA, images by digest, lockfile sha512 from npm, `npx` at exact versions, no download piped into an interpreter | PASS | `scripts/check-supply-chain-pins.mjs`, run in the required `quality` job |
| Build inputs | Gradle artifacts verified by sha256 | PASS | `plugins/gradle/verification-metadata.xml`, strict mode in every build |
| Build inputs | Gradle artifacts verified by PGP signature | FAIL | checksums only; Google Maven publishes no PGP signatures, so signatures could cover only the Maven Central part. Open |
| Build inputs | Gradle distribution verified by sha256 | PASS | `distributionSha256Sum` from the verification plugin |
| Build environment | Pinned Linux image: Node, JDK by digest; SDK tools by sha256; SDK/NDK/CMake by version | PASS | `scripts/gradle-verification/gradle-verification.Dockerfile` |
| Build environment | SDK platform revision pinned | PARTIAL | `sdkmanager` installs the newest revision of a platform level; compile stub only |
| Reproducibility | Same commit → same APK/AAB contents on two runners | PASS | `reproducible-build.yml` run [49783740043](https://github.com/ovumcy/ovumcy-app/actions/runs/49783740043) (2026-12-16): APK 1411 and AAB 1485 entries identical; AAB byte-identical, APK file bytes differ outside the entries; run [49844522032](https://github.com/ovumcy/ovumcy-app/actions/runs/49844522032) (2026-12-16, `fce65cd3`): APK and AAB byte-identical files ([reproducible-builds.md](reproducible-builds.md)) |
| Provenance | SLSA provenance on release artifacts | NOT TESTED | `release-artifacts.yml`, runs on the first `v*` tag |
| SBOM | CycloneDX SBOM of the production npm tree, attested | NOT TESTED | same workflow; the Gradle side ships as a dependency listing, not as CycloneDX: PARTIAL |
| Signatures | cosign keyless bundle per artifact | NOT TESTED | same workflow |
| Binary transparency | Attestations and signatures recorded in a public log | NOT TESTED | Sigstore Rekor through the attest and cosign steps; no new infrastructure |
| Source binding | Artifact bound to its commit | NOT TESTED | provenance subject + `SOURCE` file + rebuild comparison |
| Source binding | Signed tags | FAIL | no tag exists yet; signing needs the owner's key |
| Release pipeline | Default workflow token read-only | PASS | repository setting `default_workflow_permissions: read` (measured 2026-12-16) |
| Release pipeline | OIDC only in a job that runs no project code | PASS | `release-artifacts.yml`: `build` has no `id-token`, `attest` runs no `npm` |
| Release pipeline | Protected `release` environment (reviewer, `v*` tags only) | PASS | repository settings (measured 2026-12-16): required reviewer, deployment policy `v*` tags only |
| Release pipeline | `v*` tags created only by admins, never moved or deleted | PASS | tag rulesets on `refs/tags/v*` (measured 2026-12-16) |
| Store delivery | Play-delivered APK compared with the reproduced AAB | BLOCKED | no production release on Play |
| Store delivery | iOS | BLOCKED | see iOS |
| Third-party check | Script and guide | NOT TESTED | `scripts/verify-android-release.sh`, `INDEPENDENT_VERIFICATION_GUIDE.md`; first run on the first `v*` tag |

## OWASP SCVS

Requirement-level rows, by SCVS identifier, belong in the program's coverage matrix with the rest
of the standards. This report maps the SCVS areas to the controls above:

- **V1 Inventory, V2 SBOM** — the SBOM attestation and the Gradle runtime classpath listing.
- **V3 Build environment** — the pinned image, the reproducible-build workflow, the release
  workflow's job split and token scopes.
- **V4 Package management** — the lockfile integrity gate, Gradle checksum verification,
  Dependabot with cooldown, `npm-audit-production`, OSV-Scanner.
- **V5 Component analysis** — `npm-audit-production`, Trivy, OSV-Scanner, CodeQL.
- **V6 Pedigree and provenance** — SLSA provenance, cosign bundles, Rekor, the rebuild comparison.

## Open items

1. First two-runner reproducibility report; record any difference and its cause in
   `reproducible-builds.md`.
2. Gradle PGP signature verification for the Maven Central part.
3. Signed tags (the maintainer's key) and the first Play upload signed from the release workflow's
   AAB: procedure in [android-release-runbook.md](android-release-runbook.md). The release build
   carries the `production` profile's environment and checks, and `check-release-artifacts.mjs`
   confirms the entitlement key ids in the built bundles. Owner decisions: adopting code transparency; publishing the
   artifacts on a GitHub Release (workflow artifacts expire after 90 days; the attestations do
   not).
