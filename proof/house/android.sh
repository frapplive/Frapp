#!/usr/bin/env bash
# every step has a limit, and nothing left running may hold this script's output open
set -uo pipefail
export OUT="$PWD/out-android" PLATFORM=android; mkdir -p "$OUT"
say() { echo "$(date +%T) $*"; }
a() { timeout -k 5 "${T:-40}" adb "$@" </dev/null; }
say start; a reverse tcp:8099 tcp:8099
a shell settings put secure show_ime_with_hard_keyboard 1
a shell dumpsys package com.google.android.webview | grep -m1 versionName
node host.cjs >"$OUT/host.log" 2>&1 </dev/null & host=$!
say install; T=180 a install -r android/app/build/outputs/apk/release/app-release.apk
say open; T=60 a shell am start -n live.frapp.houseproof/.MainActivity
for _ in $(seq 1 240); do [ -f "$OUT/done" ] && break; sleep 1; done
say measured; cat "$OUT/log.jsonl" 2>/dev/null; grep "shot failed" "$OUT/host.log"
a shell dumpsys gfxinfo live.frapp.houseproof | head -30
[ -f "$OUT/done" ] || { a exec-out screencap -p >"$OUT/stuck.png"; a logcat -d | grep -E "ReactNativeJS|FATAL|AndroidRuntime|chromium" | tail -60; }
pkill -P "$host"; kill -9 "$host"; pkill -9 -f "exec-out screencap"; killall -9 crashpad_handler 2>/dev/null
say end; exit 0
