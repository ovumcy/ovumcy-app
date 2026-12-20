#!/usr/bin/env bash
# Runs inside gradle-verification.Dockerfile. Input: /in/src.tar (git archive of
# one commit) and SOURCE_DATE_EPOCH (that commit's time). Output: the release
# APK and AAB in /out. See docs/security/reproducible-builds.md.
set -euo pipefail
: "${SOURCE_DATE_EPOCH:?SOURCE_DATE_EPOCH must be the commit time}"
umask 022
export TZ=UTC LC_ALL=C.UTF-8 LANG=C.UTF-8 EAS_BUILD_PROFILE=production

tar -xf /in/src.tar -C /w

# The production profile's build env, read from eas.json, so the JS bundle
# embeds the same values an EAS production build does.
eval "$(node -e '
  const env = require("./eas.json").build.production.env ?? {};
  for (const [key, value] of Object.entries(env)) {
    if (!/^EXPO_PUBLIC_[A-Z0-9_]+$/.test(key)) throw new Error(`unexpected env key ${key}`);
    if (/[\x00-\x1f\x7f]/.test(String(value))) throw new Error(`control character in ${key}`);
    console.log(`export ${key}=${JSON.stringify(String(value)).replace(/\$/g, "\\$").replace(/`/g, "\\`")}`);
  }
')"
node scripts/verify-entitlement-pubkeys.mjs --production
node scripts/verify-base-urls.mjs --production

npm ci --no-audit --no-fund
npx expo prebuild --platform android --no-install --clean

flags=(--no-daemon --no-build-cache --no-configuration-cache)
if [ "${LOW_MEMORY:-0}" = 1 ]; then
  # Docker Desktop with a few GB: one worker, two native compile jobs.
  cat > /tmp/limit-native-jobs.gradle <<'GRADLE'
allprojects {
  ['com.android.application', 'com.android.library'].each { id ->
    plugins.withId(id) {
      android.defaultConfig.externalNativeBuild.cmake.arguments(
        '-DCMAKE_JOB_POOLS=native=2', '-DCMAKE_JOB_POOL_COMPILE=native', '-DCMAKE_JOB_POOL_LINK=native')
    }
  }
}
GRADLE
  flags+=(--max-workers=1 --init-script /tmp/limit-native-jobs.gradle -Pkotlin.compiler.execution.strategy=in-process)
fi

(cd android && ./gradlew "${flags[@]}" :app:assembleRelease :app:bundleRelease)
cp android/app/build/outputs/apk/release/app-release.apk android/app/build/outputs/bundle/release/app-release.aab /out/
node scripts/gradle-verification/check-release-artifacts.mjs /out/app-release.apk /out/app-release.aab eas.json

# The merged release manifest carries what AAR and Gradle dependencies add on top of
# the JS packages' own manifests; every permission in it must be on the allowlist.
merged_manifests="$(find android/app/build/intermediates/merged_manifests/release -name AndroidManifest.xml | sort)"
test -n "$merged_manifests" || { echo "no merged release manifest under android/app/build/intermediates/merged_manifests/release" >&2; exit 1; }
while IFS= read -r merged_manifest; do
  node scripts/gradle-verification/check-merged-permissions.mjs "$merged_manifest"
done <<< "$merged_manifests"
(cd /out && sha256sum app-release.apk app-release.aab > SHA256SUMS)
cat /out/SHA256SUMS

# What ships: the release runtime classpath (Gradle) and the production npm tree.
(cd android && ./gradlew "${flags[@]}" -q :app:dependencies --configuration releaseRuntimeClasspath) > /out/gradle-release-runtime-classpath.txt
npm sbom --omit dev --sbom-format cyclonedx --package-lock-only > /out/sbom.npm.cdx.json
