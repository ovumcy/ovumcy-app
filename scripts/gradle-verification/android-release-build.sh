#!/usr/bin/env bash
# Builds the release APK and AAB of the committed HEAD in the pinned Linux image.
# Usage: android-release-build.sh <output-dir>. Set LOW_MEMORY=1 on Docker Desktop.
# See docs/security/reproducible-builds.md.
set -euo pipefail

out="${1:?usage: $0 <output-dir>}"
root="$(git rev-parse --show-toplevel)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/in" "$work/out" "$out"

mount="$work"
if command -v cygpath >/dev/null; then mount="$(cygpath -m "$work")"; fi

git -C "$root" archive --format=tar -o "$work/in/src.tar" HEAD
epoch="$(git -C "$root" log -1 --format=%ct HEAD)"
docker build -q -t ovumcy-android-build -f "$root/scripts/gradle-verification/gradle-verification.Dockerfile" "$root/scripts/gradle-verification"
MSYS_NO_PATHCONV=1 docker run --rm --name "ovumcy-android-release-$$" \
  -e SOURCE_DATE_EPOCH="$epoch" -e LOW_MEMORY="${LOW_MEMORY:-0}" \
  -v "$mount/in:/in:ro" -v "$mount/out:/out" \
  --entrypoint bash ovumcy-android-build /usr/local/bin/android-release-inner.sh

cp "$work/out/app-release.apk" "$work/out/app-release.aab" "$work/out/SHA256SUMS" "$out/"
echo "built $(git -C "$root" rev-parse HEAD) into $out"
