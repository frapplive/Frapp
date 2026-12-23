#!/usr/bin/env bash
# The Android emulator, with its software keyboard shown, on the same flow.
set -uo pipefail
out="$PWD/out-android"; mkdir -p "$out/shots"
a() { timeout -k 5 "${T:-60}" adb "$@" </dev/null; }
a wait-for-device; a reverse tcp:3001 tcp:3001; a reverse tcp:54321 tcp:54321
a shell settings put secure show_ime_with_hard_keyboard 1
node scripts/phone-pictures/replay-server.mjs apps/mobile/pictures/recordings.json >"$out/replay.log" 2>&1 </dev/null & replay=$!
T=240 a install -r -g "$APK"
code=0
timeout 180 adb shell screenrecord --time-limit 170 /sdcard/v.mp4 </dev/null & rec=$!
timeout 600 maestro test apps/mobile/pictures/name-flow.yaml --test-output-dir "$out/shots" --debug-output "$out/debug" </dev/null 2>&1 | tail -60
[ "${PIPESTATUS[0]}" = 0 ] || code=1
[ "$code" = 0 ] || a exec-out screencap -p >"$out/stopped.png"
a shell pkill -INT screenrecord; sleep 3; a pull /sdcard/v.mp4 "$out/v.mp4"
kill $rec $replay 2>/dev/null; sort "$out/replay.log" | uniq -c | sort -rn | head -40
rm -rf "$out/debug"
killall -9 crashpad_handler 2>/dev/null
exit "$code"
