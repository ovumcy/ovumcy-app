#!/usr/bin/env bash
# Runs inside gradle-verification.Dockerfile. Input: /in/src.tar (git archive of
# one commit). Output: /out/verification-metadata.xml (write mode) or a strict
# build against the committed file (check mode).
set -euo pipefail

mode="${1:-write}"
tasks=(:app:assembleRelease :app:bundleRelease :app:assembleDebug)
# Parallel clang jobs inside CMake builds crash the Docker VM: a Ninja job pool
# caps them. The Maven artifacts resolved do not depend on it.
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
# One worker and in-process Kotlin: Docker Desktop's default few GB run out otherwise.
flags=(--max-workers=1 --init-script /tmp/limit-native-jobs.gradle
  -Pkotlin.compiler.execution.strategy=in-process -PreactNativeArchitectures=x86_64)

tar -xf /in/src.tar -C /w
npm ci --no-audit --no-fund
npx expo prebuild --platform android --no-install --clean

target=android/gradle/verification-metadata.xml
if [ "$mode" = write ]; then
  # Start from the configuration only, so entries for dependencies the build
  # no longer resolves drop out instead of accumulating.
  cat > "$target" <<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<verification-metadata xmlns="https://schema.gradle.org/dependency-verification" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="https://schema.gradle.org/dependency-verification https://schema.gradle.org/dependency-verification/dependency-verification-1.3.xsd">
   <configuration>
      <verify-metadata>true</verify-metadata>
      <verify-signatures>false</verify-signatures>
      <trusted-artifacts>
         <trust file=".*-javadoc[.]jar" regex="true"/>
         <trust file=".*-sources[.]jar" regex="true"/>
      </trusted-artifacts>
   </configuration>
   <components>
   </components>
</verification-metadata>
XML
  # One Gradle run per task: a single run over all three outgrows the container
  # memory and is OOM-killed. Each run merges its entries into the file.
  for task in "${tasks[@]}"; do
    (cd android && ./gradlew --write-verification-metadata sha256 "$task" "${flags[@]}")
  done
  cp "$target" /out/verification-metadata.xml
fi

# Strict pass; in check mode against the committed file prebuild copied in.
# Resolution re-verifies every artifact even for up-to-date tasks.
# No `gradlew clean`: the RN native clean task fails on a regenerated CMake tree.
for task in "${tasks[@]}"; do
  (cd android && ./gradlew "$task" "${flags[@]}")
done
echo "dependency verification: strict build passed ($mode)"
