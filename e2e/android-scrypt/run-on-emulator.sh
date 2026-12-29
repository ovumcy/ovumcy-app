#!/usr/bin/env bash
# Installs the test app on the running emulator and waits for its verdict.
# Usage: run-on-emulator.sh <apk>
set -uo pipefail

apk="${1:?usage: $0 <apk>}"
adb install -r "$apk" || exit 1
adb logcat -c
adb shell am start -W -n app.ovumcy.test.scrypt/.MainActivity || exit 1
for _ in $(seq 100); do
  adb logcat -d -s ReactNativeJS:V | grep -qE 'SCRYPT_DEVICE_TEST (passed|failed)' && break
  sleep 3
done
adb logcat -d -s ReactNativeJS:V AndroidRuntime:E
adb logcat -d -s ReactNativeJS:V | grep -q 'SCRYPT_DEVICE_TEST passed'
