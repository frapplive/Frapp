#!/usr/bin/env bash
# One iPhone: boots it with the software keyboard, serves the recorded answers, films each walk.
#   APP=... ios.sh <name> <device type>
set -uo pipefail
name="$1"; type="$2"; here="proof/onboarding"
runtime="$(xcrun simctl list runtimes -j | python3 -c 'import json,sys;r=[x for x in json.load(sys.stdin)["runtimes"] if "x86_64" in x.get("supportedArchitectures",["x86_64"]) and x["isAvailable"] and "iOS" in x["name"]];print(r[-1]["identifier"])')"
echo "runtime $runtime"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
id="$(xcrun simctl create "$name" "$type" "$runtime")" || { xcrun simctl list devicetypes | grep iPhone; exit 1; }
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences KeyboardDidShowProductivityTutorial -bool true
open -a Simulator; sleep 20
xcrun simctl install "$id" "$APP"
xcrun simctl spawn "$id" defaults write com.apple.launchservices.schemeapproval "com.apple.CoreSimulator.CoreSimulatorBridge-->frapp" live.frapp.mobile
export MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
bad=0
for walk in ${WALKS:-member new invite}; do
  out="$PWD/out-$name-$walk"
  for try in 1 2; do
    rm -rf "$out"; mkdir -p "$out/shots"
    node "$here/replay.mjs" "$here/$walk.json" >"$out/replay.log" 2>&1 & replay=$!
    xcrun simctl io "$id" recordVideo --codec h264 --force "$out/v.mp4" & rec=$!
    maestro --device "$id" test "$here/$walk.yaml" --test-output-dir "$out/shots" --debug-output "$out/debug" 2>&1 | tail -90
    code="${PIPESTATUS[0]}"
    [ "$code" = 0 ] || xcrun simctl io "$id" screenshot "$out/stopped.png"
    kill -INT $rec; wait $rec; kill $replay; wait $replay 2>/dev/null
    echo "== $name $walk try $try: $code"; grep " 404 " "$out/replay.log" | cut -d' ' -f2- | sort | uniq -c | sort -rn | head -20
    rm -rf "$out/debug"
    [ "$code" = 0 ] && break
    # The first try's film is kept, and the second starts on a phone with nothing left over it.
    if [ "$try" = 1 ]; then
      mv "$out" "$out-first"
      xcrun simctl shutdown "$id"; xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1; sleep 20
    fi
  done
  [ "$code" = 0 ] || bad=1
done
xcrun simctl shutdown "$id"
exit "$bad"
