#!/usr/bin/env bash
# Throwaway, never merged: one iPhone runs the self-walking sign-in; what it heard goes in the log, with the film.
#   APP=... keys-run.sh <name> <device type>
set -uo pipefail
name="$1"; type="$2"; here="proof/onboarding"; out="$PWD/out-keys-$name"; mkdir -p "$out"
runtime="$(xcrun simctl list runtimes -j | python3 -c 'import json,sys;r=[x for x in json.load(sys.stdin)["runtimes"] if "x86_64" in x.get("supportedArchitectures",["x86_64"]) and x["isAvailable"] and "iOS" in x["name"]];print(r[-1]["identifier"])')"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
id="$(xcrun simctl create "$name" "$type" "$runtime")"
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
open -a Simulator; sleep 30
xcrun simctl install "$id" "$APP"
node "$here/replay.mjs" "$here/member.json" >"$out/replay.log" 2>&1 & replay=$!
node -e 'const fs=require("fs");require("http").createServer((q,s)=>{const t=decodeURIComponent(q.url.slice(1));fs.appendFileSync(process.argv[1],t+"\n");s.end("ok")}).listen(3099)' "$out/heard.log" & ear=$!
for go in 1 2; do
  echo "=== launch $go" >> "$out/heard.log"
  xcrun simctl io "$id" recordVideo --codec h264 --force "$out/v$go.mp4" & rec=$!
  xcrun simctl launch --terminate-running-process "$id" live.frapp.mobile
  for _ in $(seq 1 90); do sleep 10; [ "$(grep -c 'THE END' "$out/heard.log")" -ge "$go" ] && break; done
  kill -INT $rec; wait $rec
done
kill $replay $ear
echo "=== WHAT IT HEARD"; cat "$out/heard.log"; echo "=== THAT IS ALL"
mv "$out/v1.mp4" "$out/v.mp4"
grep -q "THE END" "$out/heard.log"
