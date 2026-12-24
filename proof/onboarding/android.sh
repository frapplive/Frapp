#!/usr/bin/env bash
# The Android emulator, with its software keyboard shown, on the same walks.
set -uo pipefail
here="proof/onboarding"; bad=0
a() { timeout -k 5 "${T:-60}" adb "$@" </dev/null; }
a wait-for-device; a reverse tcp:3001 tcp:3001; a reverse tcp:54321 tcp:54321
a shell settings put secure show_ime_with_hard_keyboard 1
# A slow machine's launcher stops answering, and its "isn't responding" box covers the app.
a shell settings put global hide_error_dialogs 1
a shell am force-stop com.google.android.apps.nexuslauncher
T=240 a install -r -g "$APK"
sleep 30
for walk in member new invite; do
  out="$PWD/out-android-$walk"; mkdir -p "$out/shots"
  node "$here/replay.mjs" "$here/$walk.json" >"$out/replay.log" 2>&1 </dev/null & replay=$!
  # A recording stops at three minutes, so the walk is filmed in parts.
  ( for n in $(seq 1 16); do timeout 185 adb shell screenrecord --time-limit 170 "/sdcard/$walk$n.mp4" </dev/null; done ) & rec=$!
  timeout 2700 maestro test "$here/$walk.yaml" --test-output-dir "$out/shots" --debug-output "$out/debug" </dev/null 2>&1 | tail -90
  code="${PIPESTATUS[0]}"; [ "$code" = 0 ] || { bad=1; a exec-out screencap -p >"$out/stopped.png"; }
  kill $rec 2>/dev/null; a shell pkill -INT screenrecord; sleep 3
  for n in $(seq 1 16); do a pull "/sdcard/$walk$n.mp4" "$out/v$n.mp4" >/dev/null 2>&1 && echo "file '$out/v$n.mp4'" >>"$out/parts.txt"; done
  "$(node -p 'require("ffmpeg-static")')" -loglevel error -y -f concat -safe 0 -i "$out/parts.txt" -c copy "$out/v.mp4"
  kill $replay 2>/dev/null; wait $replay 2>/dev/null
  echo "== android $walk: $code"; grep " 404 " "$out/replay.log" | cut -d' ' -f2- | sort | uniq -c | sort -rn | head -20
  rm -rf "$out/debug"
done
killall -9 crashpad_handler 2>/dev/null
exit "$bad"
