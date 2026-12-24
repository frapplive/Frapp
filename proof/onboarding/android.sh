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
( while sleep 1; do echo "$(date +%T) $(timeout 5 adb shell dumpsys input_method </dev/null 2>/dev/null | grep -oE "mInputShown=[a-z]+|mServedView=[A-Za-z.]+" | sort -u | tr "\n" " ")"; done ) >"$PWD/ime.txt" 2>&1 & ime=$!
for walk in ${WALKS:-member new invite}; do
  for try in 1 2; do
  a logcat -c; json="$here/$walk.json"; case "$walk" in chat) json="$here/chat.json";; letgo) json="$here/new.json";; esac
  out="$PWD/out-android-$walk"; rm -rf "$out"; mkdir -p "$out/shots"; a shell rm -f "/sdcard/$walk*.mp4"
  node "$here/replay.mjs" "$json" >"$out/replay.log" 2>&1 </dev/null & replay=$!
  # A recording stops at three minutes, so the walk is filmed in parts.
  ( for n in $(seq 1 16); do timeout 185 adb shell screenrecord --time-limit 170 "/sdcard/$walk$n.mp4" </dev/null; done ) & rec=$!
  timeout 2700 maestro test "$here/$walk.yaml" --test-output-dir "$out/shots" --debug-output "$out/debug" </dev/null 2>&1 | tail -90
  code="${PIPESTATUS[0]}"
  # Into the app: filmed, with nothing waiting for a screen that never holds still.
  [ "$walk" = member ] && sleep 60
  # The app stops for three seconds as each keyboard opens (variant.sh). A Pixel 6, 1080 by 2400.
  if [ "$walk $code" = "chat 0" ]; then
    pic() { a exec-out screencap -p >"$out/shots/$1.png"; }
    a shell input tap 311 1297; sleep 15; pic 64-chat
    a shell input tap 393 2273; sleep 14; pic 65-chat-after-the-stall
    a shell input text h; sleep 6; pic 66-chat-one-letter
    a shell input text ello; sleep 6; pic 67-chat-typed
    a shell input keyevent 4; sleep 5; pic 68-keyboard-away
    a shell input tap 393 2273; sleep 14; pic 69-again-after-the-stall
    a shell input text there; sleep 6; pic 690-again-typed
  fi
  [ "$code" = 0 ] || a exec-out screencap -p >"$out/stopped.png"
  kill $rec 2>/dev/null; a shell pkill -INT screenrecord; sleep 3
  for n in $(seq 1 16); do a pull "/sdcard/$walk$n.mp4" "$out/v$n.mp4" >/dev/null 2>&1 && echo "file '$out/v$n.mp4'" >>"$out/parts.txt"; done
  "$(node -p 'require("ffmpeg-static")')" -loglevel error -y -f concat -safe 0 -i "$out/parts.txt" -c copy "$out/v.mp4"
  kill $replay 2>/dev/null; wait $replay 2>/dev/null
  echo "== android $walk try $try: $code"; grep " 404 " "$out/replay.log" | cut -d' ' -f2- | sort | uniq -c | sort -rn | head -20
  echo "-- what the app said"; a logcat -d -v time -s ReactNativeJS | grep FILM | tail -200; a logcat -d -v time | grep -E "ActivityManager.*(Killing|died).*frapp|Choreographer.*Skipped|OpenGLRenderer.*Davey" | tail -40
  rm -rf "$out/debug"
  [ "$code" = 0 ] && break
  done
  [ "$code" = 0 ] || bad=1
done
kill "$ime" 2>/dev/null; echo "-- the keyboard, by the second"; uniq -f1 "$PWD/ime.txt" | tail -150
killall -9 crashpad_handler 2>/dev/null
exit "$bad"
