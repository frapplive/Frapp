#!/usr/bin/env bash
# The Android emulator, with its software keyboard shown, on the same flow.
set -uo pipefail
out="$PWD/out-android"; mkdir -p "$out/shots"
a() { timeout -k 5 "${T:-60}" adb "$@" </dev/null; }
a wait-for-device; a reverse tcp:3001 tcp:3001; a reverse tcp:54321 tcp:54321
a shell settings put secure show_ime_with_hard_keyboard 1
# A slow machine's launcher stops answering, and its "isn't responding" box covers the app.
a shell settings put global hide_error_dialogs 1
a shell am force-stop com.google.android.apps.nexuslauncher
node scripts/phone-pictures/replay-server.mjs apps/mobile/pictures/recordings.json >"$out/replay.log" 2>&1 </dev/null & replay=$!
T=240 a install -r -g "$APK"
code=0
sleep 30
# A recording stops at three minutes, so the walk is filmed in parts.
( for n in 1 2 3 4; do timeout 185 adb shell screenrecord --time-limit 170 "/sdcard/v$n.mp4" </dev/null; done ) & rec=$!
timeout 600 maestro test apps/mobile/pictures/name-flow.yaml --test-output-dir "$out/shots" --debug-output "$out/debug" </dev/null 2>&1 | tail -60
[ "${PIPESTATUS[0]}" = 0 ] || code=1
[ "$code" = 0 ] || a exec-out screencap -p >"$out/stopped.png"
kill $rec 2>/dev/null; a shell pkill -INT screenrecord; sleep 3
for n in 1 2 3 4; do a pull "/sdcard/v$n.mp4" "$out/v$n.mp4" >/dev/null 2>&1 && echo "file '$out/v$n.mp4'" >>"$out/parts.txt"; done
"$(node -p 'require("ffmpeg-static")')" -loglevel error -y -f concat -safe 0 -i "$out/parts.txt" -c copy "$out/v.mp4"
kill $replay 2>/dev/null; sort "$out/replay.log" | uniq -c | sort -rn | head -40
rm -rf "$out/debug"
killall -9 crashpad_handler 2>/dev/null
exit "$code"
