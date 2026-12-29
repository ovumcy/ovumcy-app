#!/usr/bin/env bash
# Installs the test app on the running emulator and waits for its verdict.
# Usage: run-on-emulator.sh <apk>
set -uo pipefail

apk="${1:?usage: $0 <apk>}"
adb install -r "$apk" || exit 1
adb logcat -c
adb shell am start -W -n app.ovumcy.test.scrypt/.MainActivity || exit 1
timeout 300 adb logcat -s ReactNativeJS:V | grep -m1 -E 'SCRYPT_DEVICE_TEST (passed|failed)' >/dev/null
adb logcat -d -s ReactNativeJS:V AndroidRuntime:E
adb logcat -d -s ReactNativeJS:V | grep -q 'SCRYPT_DEVICE_TEST passed'
