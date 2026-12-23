#!/usr/bin/env bash
set -uo pipefail
export OUT="$PWD/out-android" PLATFORM=android; mkdir -p "$OUT"
adb reverse tcp:8099 tcp:8099
adb shell settings put secure show_ime_with_hard_keyboard 1
adb shell dumpsys package com.google.android.webview | grep -m1 versionName
node host.cjs & host=$!
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell am start -W -n live.frapp.houseproof/.MainActivity
for _ in $(seq 1 150); do [ -f "$OUT/done" ] && break; sleep 1; done
adb shell dumpsys gfxinfo live.frapp.houseproof | head -30
[ -f "$OUT/done" ] || adb logcat -d | grep -E "ReactNativeJS|FATAL|AndroidRuntime" | tail -40
kill $host
