#!/usr/bin/env bash
# one phone: boots it, plays the proof, prints what it measured and the pictures
set -uo pipefail
name="$1"; type="$2"; export OUT="$PWD/out-$name" PLATFORM=ios; mkdir -p "$OUT"
runtime="$(xcrun simctl list runtimes -j | python3 -c 'import json,sys;r=[x for x in json.load(sys.stdin)["runtimes"] if x["isAvailable"] and "iOS" in x["name"]];print(r[-1]["identifier"])')"
echo "runtime $runtime"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
id="$(xcrun simctl create "$name" "$type" "$runtime" || xcrun simctl create "$name" "iPhone 16 Pro" "$runtime")" || exit 1
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences KeyboardDidShowProductivityTutorial -bool true
open -a Simulator; sleep 20
node host.cjs & host=$!
xcrun simctl install "$id" "$APP"
xcrun simctl io "$id" recordVideo --codec h264 --force "$OUT/v.mp4" & rec=$!
sleep 3; python3 -c 'import time;print("REC", int(time.time()*1000))'
xcrun simctl launch "$id" live.frapp.houseproof
for _ in $(seq 1 120); do [ -f "$OUT/done" ] && break; sleep 1; done
sleep 1; kill -INT $rec; wait $rec; kill $host
# a second, warm start: how long until the first picture
xcrun simctl terminate "$id" live.frapp.houseproof; sleep 2; rm -f "$OUT/done"; mv "$OUT/log.jsonl" "$OUT/first.jsonl"; node host.cjs & host=$!
sleep 1; xcrun simctl launch "$id" live.frapp.houseproof; sleep 8; echo "WARM"; grep -E '"mounted"|"ready"|"drawn"' "$OUT/log.jsonl"; kill $host
xcrun simctl shutdown "$id"
