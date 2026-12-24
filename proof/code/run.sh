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
maestro --device "$id" test "$RUNNER_TEMP/allow.yaml" 2>&1 | tee "$out/maestro.log" | tail -15
grep -q 'Allow"... COMPLETED' "$out/maestro.log" || { # No one to press Allow: notifications that arrive quietly need no asking.
  echo "ALLOW NOT PRESSED: quiet notifications"; xcrun simctl io "$id" screenshot "$out/00-allow.png"
  xcrun simctl uninstall "$id" proof.mail; xcrun simctl install "$id" "$RUNNER_TEMP/Mail.app"
  SIMCTL_CHILD_QUIET=1 xcrun simctl launch "$id" proof.mail; sleep 8; }
xcrun simctl spawn "$id" log stream --level debug --style compact --predicate 'category == "TIAppAutofill" OR category == "OneTimeCodeService" OR (subsystem == "com.apple.mobilesafari" AND category == "AutoFill") OR subsystem CONTAINS[c] "AutoFillUI" OR eventMessage CONTAINS[c] "OneTimeCode"' > "$out/ios.log" 2>&1 & logs=$!
push() { # code
  printf '{"aps":{"alert":{"title":"Frapp","subtitle":"Sign in to Frapp","body":"Frapp Sign in to Frapp Your code is %s Enter it where you asked for it. It expires soon."},"sound":"default"}}' "$1" > "$RUNNER_TEMP/p.json"
  xcrun simctl push "$id" proof.mail "$RUNNER_TEMP/p.json"
}
n=0
try() { # mode, before|after: the code comes before the field has the keyboard, or after
  n=$((n + 1)); code="6204$((10 + n))"; name="$(printf %02d $n)-$1-$2"
  xcrun simctl terminate "$id" proof.field 2>/dev/null
  echo "=== $name code $code" | tee -a "$out/ios.log"
  [ "$2" = before ] && { push "$code"; sleep 9; }
  SIMCTL_CHILD_MODE="$1" xcrun simctl launch --console-pty "$id" proof.field > "$out/say.log" 2>&1 & app=$!
  sleep 7
  [ "$2" = after ] && push "$code"
  sleep 3; xcrun simctl io "$id" screenshot "$out/$name-a.png" >/dev/null 2>&1
  sleep 9; xcrun simctl io "$id" screenshot "$out/$name-b.png" >/dev/null 2>&1
  xcrun simctl terminate "$id" proof.field; wait $app; cat "$out/say.log"
}
try plain after
if grep -q "has no appID" "$out/ios.log"; then
  echo "STILL NO APPID: signing it in instead"; : > "$out/ios.log.first"; cat "$out/ios.log" >> "$out/ios.log.first"
  codesign -f -s - --entitlements "$RUNNER_TEMP/Field.ent" "$RUNNER_TEMP/Field.app"; xcrun simctl install "$id" "$RUNNER_TEMP/Field.app"
  try plain after
fi
for m in none clear field0.02 field0.01 field0 wrap0.02 wrap0.01 wrap0; do try "$m" after; done
for m in plain wrap0.02 wrap0; do try "$m" before; done
kill $logs
echo "=== IOS LOG"; cut -c1-520 "$out/ios.log" | head -900
xcrun simctl shutdown "$id"
