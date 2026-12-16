# Reproducible Android builds

**Claim.** The release APK and AAB built from a commit in the pinned Linux image have the same
contents every time, on any machine with Docker: every archive entry (code, resources, native
libraries, the JS bundle) is byte-identical. Signature files are compared apart (below).

**Not claimed here.** That an EAS cloud build, or the APKs Google Play delivers to a device, match
this artifact. Those are separate claims with their own limits:
[SUPPLY_CHAIN_SECURITY_REPORT.md](SUPPLY_CHAIN_SECURITY_REPORT.md).

## What is pinned

| Input | Pinned by |
|---|---|
| Source | one commit, exported with `git archive` (file times = commit time) |
| Node and npm | `node:24.22.3-bookworm` image digest (same Node as `eas.json` `build.base.node`) |
| JDK | `eclipse-temurin:17-jdk-noble` image digest (17.0.21.1+2) |
| Android SDK command-line tools | build number and sha256 |
| SDK platform, build-tools, NDK, CMake | exact versions in the Dockerfile |
| npm packages, Expo prebuild template | `package-lock.json` sha512 integrity (the template ships inside `expo`) |
| Gradle distribution | `distributionSha256Sum`, written by `plugins/withGradleDependencyVerification.js` |
| Maven artifacts | sha256 in `plugins/gradle/verification-metadata.xml` ([gradle-dependency-verification.md](gradle-dependency-verification.md)) |
| Build environment | `SOURCE_DATE_EPOCH` = commit time, `TZ=UTC`, `C.UTF-8`, fixed path `/w`, umask 022, no build cache |
| Build-time config | the `production` profile's `env` from `eas.json`, `EAS_BUILD_PROFILE=production`, both release guards |

The release signing config is the Expo template's: the release variant is signed with the
template's public debug keystore. That signature proves nothing about origin; it only makes the
APK installable for testing. The upload key and Play App Signing are not involved.

## Build and compare

```sh
scripts/gradle-verification/android-release-build.sh out-a     # LOW_MEMORY=1 on Docker Desktop
scripts/gradle-verification/android-release-build.sh out-b
node scripts/gradle-verification/compare-android-archives.mjs out-a/app-release.apk out-b/app-release.apk
node scripts/gradle-verification/compare-android-archives.mjs out-a/app-release.aab out-b/app-release.aab
```

`compare-android-archives.mjs` hashes every entry's uncompressed content, so a different
compression level or entry order is not a difference, and lists `META-INF/*.SF|RSA|EC|DSA`
separately: a bundle's JAR signature carries a signing time. `META-INF/MANIFEST.MF` is content.
Exit 0 means the contents match.

## CI

`reproducible-build.yml` builds the same commit on two runners and compares: weekly, on demand,
and on pull requests that touch the image, the build scripts or the Gradle plugin. Advisory, not a
required check. The job summary holds both `SHA256SUMS` and the comparison; a run with a
difference fails and lists the entries.

## Results

| Run | Commit | APK | AAB |
|---|---|---|---|
| [49783740043](https://github.com/ovumcy/ovumcy-app/actions/runs/49783740043), 2026-12-16 | `ad1e54fa` | PASS: 1411 entries identical; file bytes differ | PASS: 1485 entries identical; byte-identical |

## Known sources of difference

Recorded here as runs find them; each entry names the entry pattern, the cause and the fix or
why it stays.

- APK file bytes: the two APKs differ as files while every entry, `META-INF/` included, is
  identical, so the difference sits in the container (entry order, alignment, compression, or the
  APK Signing Block outside the entries). Not yet located; it does not affect the contents claim.
  Locating it is the step before claiming a byte-identical APK.

- SDK platform revision: `sdkmanager` installs the newest revision of `platforms;android-37.0`.
  Two builds on different days can see different `android.jar` revisions; it is a compile-time
  stub, so the output does not change unless the stub's API does.
