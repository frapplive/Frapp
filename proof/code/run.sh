#!/usr/bin/env bash
# Throwaway: does iOS offer the code, for a field hidden each way?
set -uo pipefail
out="$PWD/out-code"; mkdir -p "$out"
xcrun simctl list runtimes
runtime="$(xcrun simctl list runtimes -j | python3 -c 'import json,sys;r=[x for x in json.load(sys.stdin)["runtimes"] if x["isAvailable"] and "iOS" in x["name"]];print(r[-1]["identifier"])')"
echo "runtime $runtime"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
id="$(xcrun simctl create code "iPhone 17" "$runtime" || xcrun simctl create code "iPhone 16" "$runtime")"
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
open -a Simulator; sleep 25
xcrun simctl install "$id" "$RUNNER_TEMP/Field.app"; xcrun simctl install "$id" "$RUNNER_TEMP/Mail.app"
export MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
printf 'appId: proof.mail\n---\n- launchApp\n- tapOn:\n    text: "Allow"\n    optional: true\n- waitForAnimationToEnd\n' > "$RUNNER_TEMP/allow.yaml"
maestro --device "$id" test "$RUNNER_TEMP/allow.yaml" 2>&1 | tail -15
xcrun simctl spawn "$id" log stream --level debug --style compact --predicate 'eventMessage CONTAINS[c] "one-time" OR eventMessage CONTAINS[c] "one time" OR eventMessage CONTAINS[c] "oneTime" OR eventMessage CONTAINS[c] "autofill" OR category CONTAINS[c] "onetime" OR category CONTAINS[c] "autofill" OR subsystem CONTAINS[c] "autofill"' > "$out/ios.log" 2>&1 & logs=$!
push() { # app title body
  printf '{"aps":{"alert":{"title":"%s","subtitle":"%s","body":"%s"},"sound":"default"}}' "$2" "$3" "$4" > "$RUNNER_TEMP/p.json"
  xcrun simctl push "$id" "$1" "$RUNNER_TEMP/p.json"
}
n=0
for m in none plain clear field0.02 field0.01 field0 wrap0.02 wrap0; do
  n=$((n + 1)); code="62040$n"
  xcrun simctl terminate "$id" proof.field 2>/dev/null
  echo "=== MODE $m code $code" | tee -a "$out/ios.log"
  SIMCTL_CHILD_MODE="$m" xcrun simctl launch --console-pty "$id" proof.field > "$out/say-$m.log" 2>&1 & app=$!
  sleep 8
  push proof.mail "Frapp" "Sign in to Frapp" "Frapp Sign in to Frapp Your code is $code Enter it where you asked for it. It expires soon."
  sleep 3; xcrun simctl io "$id" screenshot "$out/$n-$m-a.png" >/dev/null
  sleep 14; xcrun simctl io "$id" screenshot "$out/$n-$m-b.png" >/dev/null
  if [ "$m" = plain ]; then
    push com.apple.MobileSMS "Frapp" "" "Your Frapp code is 730915"; sleep 8; xcrun simctl io "$id" screenshot "$out/$n-$m-sms.png" >/dev/null
    xcrun simctl openurl "$id" "sms:+15555550100&body=Your%20code%20is%20118822"; sleep 6; xcrun simctl io "$id" screenshot "$out/$n-$m-msg.png" >/dev/null
  fi
  xcrun simctl terminate "$id" proof.field; wait $app; cat "$out/say-$m.log"
done
SIMCTL_CHILD_MODE=plain SIMCTL_CHILD_DUMP=1 xcrun simctl launch --console-pty "$id" proof.field > "$out/dump.log" 2>&1 & app=$!
sleep 45; xcrun simctl terminate "$id" proof.field; wait $app
kill $logs
echo "=== DUMP"; grep METHOD "$out/dump.log" | sort -u | cut -c1-260
echo "=== IOS LOG"; grep -v "^Filtering" "$out/ios.log" | cut -c1-420 | head -1500
xcrun simctl shutdown "$id"
