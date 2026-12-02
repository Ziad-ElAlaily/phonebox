#!/usr/bin/env bash
# Parse-and-init smoke test of JS files in a real old WebView: the Android 4.4 (API 19)
# emulator's stock Browser, which runs Chromium 30. Boots the toolchain's AVD headless when
# no emulator is attached, loads a page with the files inlined, and reports the SMOKE_* lines.
#
# Usage: webview-smoke.sh [--avd NAME] [--init EXPR] [--wait-ms N] [--fixture BODY.html]
#                         [--timeout SECONDS] [--keep-emulator] FILE.js [FILE.js...]
# Exit status: 0 when every file loaded and init passed, 1 on any SMOKE_ERROR,
#              2 on usage or environment problems (no emulator, no result in time).
set -euo pipefail

TOOL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(git -C "$TOOL_DIR" rev-parse --show-toplevel)"
if [ -z "${TOOLCHAIN:-}" ]; then
  # shellcheck source=env.sh
  TOOLCHAIN_QUIET=1 source "$PROJECT_ROOT/.toolchain/env.sh"
fi

AVD_NAME="${AVD_NAME:-kitkat}"
INIT_EXPR=""
WAIT_MS=1000
FIXTURE=""
TIMEOUT_S=60
BOOT_TIMEOUT_S="${BOOT_TIMEOUT_S:-300}"
KEEP_EMULATOR=0
DEVICE_DIR=/sdcard/phonebox-smoke
SCRIPTS=()

usage() { sed -n '2,9p' "$0"; exit 2; }

while [ $# -gt 0 ]; do
  case "$1" in
    --avd) AVD_NAME="$2"; shift 2 ;;
    --init) INIT_EXPR="$2"; shift 2 ;;
    --wait-ms) WAIT_MS="$2"; shift 2 ;;
    --fixture) FIXTURE="$2"; shift 2 ;;
    --timeout) TIMEOUT_S="$2"; shift 2 ;;
    --keep-emulator) KEEP_EMULATOR=1; shift ;;
    -h|--help) usage ;;
    -*) echo "unknown option: $1" >&2; usage ;;
    *) SCRIPTS+=("$1"); shift ;;
  esac
done
[ ${#SCRIPTS[@]} -gt 0 ] || usage

STARTED_EMULATOR=0
WORK_DIR="$(mktemp -d "$TOOLCHAIN/smoke.XXXXXX")"

cleanup() {
  rm -rf "$WORK_DIR"
  if [ "$STARTED_EMULATOR" = 1 ] && [ "$KEEP_EMULATOR" = 0 ]; then
    adb emu kill > /dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

running_emulator() { adb devices | awk '$1 ~ /^emulator-/ && $2 == "device" {print $1; exit}'; }

# Uses an attached emulator, or boots the AVD headless and waits for Android to finish booting.
ensure_emulator() {
  local serial
  serial="$(running_emulator)"
  if [ -z "$serial" ]; then
    echo "booting AVD $AVD_NAME (log: $TOOLCHAIN/emulator.log)" >&2
    emulator -avd "$AVD_NAME" -no-window -no-audio -no-boot-anim -no-snapshot \
      -gpu swiftshader_indirect > "$TOOLCHAIN/emulator.log" 2>&1 &
    STARTED_EMULATOR=1
  fi
  local waited=0
  until [ -n "$serial" ] \
        && [ "$(adb -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
    sleep 2; waited=$((waited + 2))
    serial="${serial:-$(running_emulator)}"
    if [ "$waited" -ge "$BOOT_TIMEOUT_S" ]; then
      echo "emulator did not boot within ${BOOT_TIMEOUT_S}s; see $TOOLCHAIN/emulator.log" >&2
      exit 2
    fi
  done
  # Every later adb call targets this emulator even when other devices are attached.
  export ANDROID_SERIAL="$serial"
}

# Loads the page in the stock Browser and prints the SMOKE_* lines until SMOKE_DONE or timeout.
run_page() {
  local page="$1" log="$WORK_DIR/logcat.txt" waited=0
  adb shell mkdir -p "$DEVICE_DIR" > /dev/null
  adb push "$page" "$DEVICE_DIR/index.html" > /dev/null
  adb shell am force-stop com.android.browser > /dev/null
  adb logcat -c
  adb shell am start -a android.intent.action.VIEW -d "file://$DEVICE_DIR/index.html" \
    -n com.android.browser/.BrowserActivity > /dev/null
  until grep -q 'SMOKE_DONE' "$log" 2>/dev/null; do
    sleep 1; waited=$((waited + 1))
    adb logcat -d > "$log"
    if [ "$waited" -ge "$TIMEOUT_S" ]; then
      grep -o 'SMOKE_.*' "$log" || true
      echo "no SMOKE_DONE within ${TIMEOUT_S}s (page hung or Browser did not start)" >&2
      exit 2
    fi
  done
  grep -o 'SMOKE_.*' "$log" | sed 's/[[:space:]]*$//'
}

main() {
  python3 -I "$TOOL_DIR/smoke_page.py" --out "$WORK_DIR/index.html" \
    --init "$INIT_EXPR" --wait-ms "$WAIT_MS" ${FIXTURE:+--fixture "$FIXTURE"} "${SCRIPTS[@]}"
  ensure_emulator
  local report
  report="$(run_page "$WORK_DIR/index.html")"
  echo "$report"
  if echo "$report" | grep -q '^SMOKE_DONE errors=0'; then
    echo "PASS"
  else
    echo "FAIL"
    return 1
  fi
}

main
