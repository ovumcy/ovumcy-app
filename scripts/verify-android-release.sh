#!/usr/bin/env bash
# Checks an Ovumcy Android release independently: the files' Sigstore attestations
# and cosign bundles, the tag, and a rebuild from source compared entry by entry.
# Usage: scripts/verify-android-release.sh <tag> <dir with app-release.apk, app-release.aab
#        and their .sigstore.json bundles>
# Needs git, gh, cosign, docker, node. Run from a clone of ovumcy/ovumcy-app.
# docs/security/INDEPENDENT_VERIFICATION_GUIDE.md explains every step and its limits.
set -euo pipefail

tag="${1:?usage: $0 <tag> <artifact-dir>}"
dir="${2:?usage: $0 <tag> <artifact-dir>}"
repo="ovumcy/ovumcy-app"
workflow=".github/workflows/release-artifacts.yml"
identity="https://github.com/$repo/$workflow@refs/tags/$tag"
issuer="https://token.actions.githubusercontent.com"
files=(app-release.apk app-release.aab)
fail=0

step() { printf '\n== %s\n' "$1"; }

step "1. Provenance and SBOM attestations (GitHub attestation store, Rekor)"
for f in "${files[@]}"; do
  gh attestation verify "$dir/$f" --repo "$repo" \
    --signer-workflow "$repo/$workflow" --source-ref "refs/tags/$tag" \
    --predicate-type https://slsa.dev/provenance/v1 || fail=1
  gh attestation verify "$dir/$f" --repo "$repo" \
    --signer-workflow "$repo/$workflow" --source-ref "refs/tags/$tag" \
    --predicate-type https://cyclonedx.org/bom || fail=1
done

step "2. cosign bundles (keyless, bound to the release workflow at this tag)"
signed=("${files[@]}")
[ -f "$dir/gradle-release-runtime-classpath.txt" ] && signed+=(gradle-release-runtime-classpath.txt)
for f in "${signed[@]}"; do
  cosign verify-blob "$dir/$f" --bundle "$dir/$f.sigstore.json" \
    --certificate-identity "$identity" --certificate-oidc-issuer "$issuer" || fail=1
done

step "3. The tag"
git fetch --quiet origin "refs/tags/$tag:refs/tags/$tag"
commit="$(git rev-list -n 1 "$tag")"
echo "$tag -> $commit"
if git verify-tag "$tag" 2>/dev/null; then
  echo "tag signature: valid"
else
  echo "tag signature: absent or not verifiable with your keyring (see the guide)"
fi

step "4. Rebuild from source and compare"
work="$(mktemp -d)"
trap 'git worktree remove --force "$work/src" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
git worktree add --quiet --detach "$work/src" "$commit"
(cd "$work/src" && scripts/gradle-verification/android-release-build.sh "$work/rebuilt")
for f in "${files[@]}"; do
  node "$(git rev-parse --show-toplevel)/scripts/gradle-verification/compare-android-archives.mjs" "$dir/$f" "$work/rebuilt/$f" || fail=1
done

if [ "$fail" = 0 ]; then
  echo
  echo "VERIFIED: $tag attestations, signatures and a rebuild from $commit all match."
else
  echo
  echo "NOT VERIFIED: see the failing step above." >&2
  exit 1
fi
