#!/usr/bin/env bash
# Throwaway: one iPhone, the code step typed, pressed and pasted into.  APP=... code.sh <name> <device>
set -uo pipefail
name="$1"; here="proof/onboarding"; out="$PWD/out-$name"
# 26.4 and 26.5 are reported to lose what is on the clipboard, so the oldest one here.
runtime="$(xcrun simctl list runtimes -j | python3 -c 'import json,sys;r=[x for x in json.load(sys.stdin)["runtimes"] if x["isAvailable"] and "iOS" in x["name"]];print(r[0]["identifier"])')"
echo "runtime $runtime"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
id="$(xcrun simctl create "$name" "$2" "$runtime" || xcrun simctl create "$name" "iPhone 16" "$runtime")"
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences KeyboardDidShowProductivityTutorial -bool true
xcrun simctl spawn "$id" defaults write com.apple.Accessibility ReduceMotionEnabled -bool true
open -a Simulator; sleep 20
xcrun simctl install "$id" "$APP"
export MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
for try in 1 2; do
  rm -rf "$out"; mkdir -p "$out/shots"
  node "$here/replay.mjs" "$here/member.json" >"$out/replay.log" 2>&1 & replay=$!
  maestro --device "$id" test "$here/code.yaml" --test-output-dir "$out/shots" --debug-output "$out/debug" 2>&1 | tail -70
  code="${PIPESTATUS[0]}"
  [ "$code" = 0 ] || xcrun simctl io "$id" screenshot "$out/stopped.png"
  grep -i "TOKEN" "$out/replay.log"; kill $replay; wait $replay 2>/dev/null; rm -rf "$out/debug"
  echo "== $name try $try: $code"
  # Reached the long press: whatever came of it is the answer.
  find "$out" -name '65-*.png' | grep -q . && break
  xcrun simctl shutdown "$id"; xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1; sleep 20
done
xcrun simctl shutdown "$id"; exit "$code"
