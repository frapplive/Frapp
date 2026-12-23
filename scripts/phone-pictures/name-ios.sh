#!/usr/bin/env bash
# One iPhone: boots it with the software keyboard, serves the recorded answers, films the flow.
#   APP=... name-ios.sh <name> <device type>
set -uo pipefail
name="$1"; type="$2"; out="$PWD/out-$name"; mkdir -p "$out/shots"
runtime="$(xcrun simctl list runtimes -j | python3 -c 'import json,sys;r=[x for x in json.load(sys.stdin)["runtimes"] if x["isAvailable"] and "iOS" in x["name"]];print(r[-1]["identifier"])')"
echo "runtime $runtime"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
id="$(xcrun simctl create "$name" "$type" "$runtime")" || { xcrun simctl list devicetypes | grep iPhone; exit 1; }
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences KeyboardDidShowProductivityTutorial -bool true
open -a Simulator; sleep 15
node scripts/phone-pictures/replay-server.mjs apps/mobile/pictures/recordings.json >"$out/replay.log" 2>&1 & replay=$!
xcrun simctl install "$id" "$APP"
export MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
walk() { maestro --device "$id" test apps/mobile/pictures/name-flow.yaml --test-output-dir "$out/shots" --debug-output "$out/debug" 2>&1 | tail -60; return "${PIPESTATUS[0]}"; }
code=0
xcrun simctl io "$id" recordVideo --codec h264 --force "$out/v.mp4" & rec=$!
walk || { rm -rf "$out/shots"; walk || code=1; }
kill -INT $rec; wait $rec
[ "$code" = 0 ] || xcrun simctl io "$id" screenshot "$out/stopped.png"
kill $replay; cat "$out/replay.log" | sort | uniq -c | sort -rn | head -40
rm -rf "$out/debug"
xcrun simctl shutdown "$id"
exit "$code"
