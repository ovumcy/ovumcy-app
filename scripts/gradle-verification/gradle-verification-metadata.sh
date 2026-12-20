#!/usr/bin/env bash
# Regenerates (write) or checks (check) plugins/gradle/verification-metadata.xml
# from the committed HEAD in a pinned Linux container. See
# docs/security/gradle-dependency-verification.md.
set -euo pipefail

mode="${1:-write}"
case "$mode" in write|check) ;; *) echo "usage: $0 [write|check]" >&2; exit 2 ;; esac

root="$(git rev-parse --show-toplevel)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/in" "$work/out"

mount="$work"
# Git Bash on Windows: give Docker a native path and stop MSYS rewriting -v.
if command -v cygpath >/dev/null; then mount="$(cygpath -m "$work")"; fi

git -C "$root" archive --format=tar -o "$work/in/src.tar" HEAD
docker build -q -t ovumcy-gradle-verification -f "$root/scripts/gradle-verification/gradle-verification.Dockerfile" "$root/scripts/gradle-verification"
MSYS_NO_PATHCONV=1 docker run --rm --name "ovumcy-gradle-verification-$$" --user "$(id -u):$(id -g)" \
  -v "$mount/in:/in:ro" -v "$mount/out:/out" \
  ovumcy-gradle-verification "$mode"

if [ "$mode" = write ]; then
  cp "$work/out/verification-metadata.xml" "$root/plugins/gradle/verification-metadata.xml"
  echo "wrote plugins/gradle/verification-metadata.xml from $(git -C "$root" rev-parse --short HEAD)"
fi
