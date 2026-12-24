#!/usr/bin/env bash
# Throwaway, never merged: one iPhone, on which the app walks itself (drive.sh) while it is filmed.
#   APP=... drive-run.sh <name> <device type> <walk>
set -uo pipefail
name="$1"; type="$2"; here="proof/onboarding"
runtime="$(xcrun simctl list runtimes -j | python3 -c 'import json,sys;r=[x for x in json.load(sys.stdin)["runtimes"] if "x86_64" in x.get("supportedArchitectures",["x86_64"]) and x["isAvailable"] and "iOS" in x["name"]];print(r[-1]["identifier"])')"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
id="$(xcrun simctl create "$name" "$type" "$runtime")" || { xcrun simctl list devicetypes | grep iPhone; exit 1; }
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
xcrun simctl spawn "$id" defaults write com.apple.keyboard.preferences KeyboardDidShowProductivityTutorial -bool true
open -a Simulator; sleep 30
walk="$3"; out="$PWD/out-$name-$walk"; mkdir -p "$out"; code=1
for try in 1 2; do
  # Every try is the first launch after the phone starts: a later one freezes for minutes on these Macs.
  xcrun simctl uninstall "$id" live.frapp.mobile; xcrun simctl keychain "$id" reset; xcrun simctl install "$id" "$APP"; sleep 20
  node "$here/replay.mjs" "$here/$walk.json" >"$out/replay.log" 2>&1 & replay=$!
  node -e '
    const fs=require("fs"),[,file,walk]=process.argv; fs.writeFileSync(file,"");
    require("http").createServer((q,s)=>{ if(q.url==="/walk") return s.end(walk); fs.appendFileSync(file,new Date().toISOString().slice(14,23)+" "+decodeURIComponent(q.url.slice(5))+"\n"); s.end("ok") }).listen(3099)' "$out/heard.log" "$walk" & ear=$!
  xcrun simctl io "$id" recordVideo --codec h264 --force "$out/v.mp4" & rec=$!
  sleep 4; echo "launched $(date +%M:%S)"
  xcrun simctl launch "$id" live.frapp.mobile
  for _ in $(seq 1 130); do sleep 5; grep -q "THE END" "$out/heard.log" && break; done
  grep -q "THE END$" "$out/heard.log"; code=$?
  [ "$code" = 0 ] || xcrun simctl io "$id" screenshot "$out/stopped-$try.png"
  kill -INT $rec; wait $rec; kill $replay $ear; wait $replay $ear 2>/dev/null
  echo "== $name $walk try $try: $code"; cat "$out/heard.log"; grep " 404 " "$out/replay.log" | cut -d' ' -f2- | sort | uniq -c | sort -rn | head -20
  echo "== every request"; tail -260 "$out/replay.log" | cut -c1-170
  [ "$code" = 0 ] && break
  cp "$out/heard.log" "$out/heard-$try.log"
  [ "$try" = 1 ] && { mv "$out/v.mp4" "$out/first.mp4"; xcrun simctl shutdown "$id"; xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b | tail -1; sleep 30; }
done
xcrun simctl shutdown "$id"
exit "$code"
