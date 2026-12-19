#!/usr/bin/env bash
# One-run privacy verification (APP-127): the shared crypto test vectors, the
# metadata BEFORE measurement and the live privacy harness against a throwaway
# ovumcy-sync-community server built from the commit this checkout pins.
# Needs Go, Node 24, curl and openssl; writes only under .tmp/verify-privacy/.
# Usage: scripts/verify-privacy.sh   (from the repository root, after npm ci)
set -euo pipefail

dir=.tmp/verify-privacy
port="${OVUMCY_VERIFY_PORT:-18080}"
server_pid=""
cleanup() {
  if [ -n "$server_pid" ]; then kill "$server_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT

mkdir -p "$dir"
rm -f "$dir/sync.sqlite" "$dir/sync.sqlite-wal" "$dir/sync.sqlite-shm" "$dir/sync.log" "$dir/privacy-harness.json"

pin="$(node -p 'require("./cross-repo-manifest.json").repos["ovumcy-sync-community"].commit')"
echo "sync-community pin: $pin"
GOBIN="$PWD/$dir" GOFLAGS=-trimpath go install "github.com/ovumcy/ovumcy-sync-community/cmd/ovumcy-sync-community@$pin"

export BIND_ADDR="127.0.0.1:$port" DB_PATH="$PWD/$dir/sync.sqlite"
export AUTH_RATE_LIMIT_COUNT=1000 SYNC_RATE_LIMIT_COUNT=1000
FIELD_ENCRYPTION_KEY="$(openssl rand -hex 32)"
export FIELD_ENCRYPTION_KEY
./.tmp/verify-privacy/ovumcy-sync-community migrate
./.tmp/verify-privacy/ovumcy-sync-community serve > "$dir/sync.log" 2>&1 &
server_pid=$!
for _ in $(seq 60); do
  curl -sf "http://127.0.0.1:$port/healthz" > /dev/null && break
  sleep 1
done
curl -sf "http://127.0.0.1:$port/healthz" > /dev/null

npx jest --ci src/security/crypto-test-vectors.test.ts src/test/verification/
OVUMCY_SYNC_LIVE_BASE_URL="http://127.0.0.1:$port" \
OVUMCY_SYNC_LIVE_DB_PATH="$DB_PATH" \
OVUMCY_SYNC_LIVE_SERVER_LOG="$PWD/$dir/sync.log" \
  npm run test:verify:privacy -- --json --outputFile="$dir/privacy-harness.json"
node -e '
  const r = require(require("path").resolve(process.argv[1]));
  if (r.numPassedTests === 0 || r.numPendingTests > 0 || r.numFailedTests > 0) {
    console.error(`privacy harness did not pass: passed=${r.numPassedTests} pending=${r.numPendingTests} failed=${r.numFailedTests}`);
    process.exit(1);
  }
  console.log(`privacy harness: ${r.numPassedTests} passed`);
' "$dir/privacy-harness.json"
echo VERIFIED
