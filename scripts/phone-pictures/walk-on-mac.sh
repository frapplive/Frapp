#!/usr/bin/env bash
# The phone picture check's walk (#8381), on a GitHub macOS runner with the
# app already built for the simulator: boots an iPhone, serves the recorded
# answers, walks apps/mobile/pictures/flow.yaml, halves the pictures and
# compares them with apps/mobile/pictures/approved/.
#
#   bash scripts/phone-pictures/walk-on-mac.sh <Frapp.app> <results dir>
#
# Exits 0 when every picture matches its approved one, 1 when a picture is
# new, changed or missing, the walk failed, or it asked for an answer nobody
# recorded. Every picture it took is printed between BEGIN_PNG and END_PNG,
# so a session that can't download artifacts can still look at and approve
# them (pictures-from-log.mjs).
set -euo pipefail

app="${1:?usage: walk-on-mac.sh <Frapp.app> <results dir>}"
results="${2:?usage: walk-on-mac.sh <Frapp.app> <results dir>}"
here="$(cd "$(dirname "$0")" && pwd)"
pictures="$here/../../apps/mobile/pictures"
mkdir -p "$results/shots" "$results/half" "$results/compare"
misses="$results/misses.txt"
failed=0

note() { echo "$*" | tee -a "$results/timings.txt"; }

# The pinned iPhone: the approved pictures were taken on it, and pixels
# compare exactly, so another device or iOS would change every picture. The
# recordings name it too (record-proxy.mjs, the devices list). When the runner
# image drops it, move the pins (here and the job's Xcode in ci.yml) and
# re-approve every picture in one pull request.
DEVICE="${PICTURES_DEVICE:-iPhone 17 Pro}"
RUNTIME="${PICTURES_RUNTIME:-com.apple.CoreSimulator.SimRuntime.iOS-26-4}"
udid="$(xcrun simctl list devices available -j | DEVICE="$DEVICE" RUNTIME="$RUNTIME" node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8")).devices;
  const pick = (d[process.env.RUNTIME] ?? []).find((x) => x.name === process.env.DEVICE);
  if (pick) console.log(pick.udid);')"
if [ -z "$udid" ]; then
  echo "::error::The runner has no $DEVICE on $RUNTIME. Move the phone-pictures pins and re-approve every picture (apps/mobile/pictures/README.md). It has:"
  xcrun simctl list devices available | grep -E "^-- |iPhone" | head -40
  exit 1
fi
started=$(date +%s)
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b
# Reduce Motion stills the season's snow and other motion between pictures.
xcrun simctl spawn "$udid" defaults write com.apple.Accessibility ReduceMotionEnabled -bool true
# Which non-blinking-cursor setting this iOS has, if any (logged only, to
# choose one later; the walk takes cursor screens three times meanwhile).
runtime_root="$(xcrun simctl list runtimes -j | node -e 'const r=JSON.parse(require("fs").readFileSync(0,"utf8")).runtimes.filter(x=>x.isAvailable&&x.platform==="iOS").pop();console.log(r?.runtimeRoot??"")')"
if [ -n "$runtime_root" ]; then
  echo "non-blinking cursor keys: $(grep -rhoa --include='*' -E '[A-Za-z]*NonBlinking[A-Za-z]*' "$runtime_root/System/Library/PrivateFrameworks/AccessibilityUtilities.framework" 2>/dev/null | sort -u | tr '\n' ' ' | head -c 600)"
fi
xcrun simctl status_bar "$udid" override --time "9:41" --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
# The on-screen keyboard, as a phone has, not the Mac's.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl install "$udid" "$app"
note "boot_install_s=$(( $(date +%s) - started ))"

REPLAY_MISSES="$misses" node "$here/replay-server.mjs" "$pictures/recordings.json" > "$results/replay.log" 2>&1 &
replay=$!
trap 'kill "$replay" 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do nc -z 127.0.0.1 3001 && nc -z 127.0.0.1 54321 && break; sleep 0.5; done

bundle_id="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")"
sed "s/^appId: .*/appId: ${bundle_id}/" "$pictures/flow.yaml" > "$results/flow.yaml"

export MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
# The longest one go may take, in seconds: about twice the slowest seen (761,
# 2026-12-21). A crash ends a go at once; this is for a Maestro that stops
# without saying so. Two such goes fit the job's 90 minutes unless the app was
# also built in it (about 50), when the job's own limit ends the second.
GO_LIMIT=1500
walk() {
  node "$here/run-that-ends.mjs" "$GO_LIMIT" maestro --device "$udid" test "$results/flow.yaml" \
    --test-output-dir "$results/shots" --debug-output "$results/maestro" 2>&1 | tee "$results/walk.log"
  return "${PIPESTATUS[0]}"
}
# One more go after any failure: Maestro's iOS driver sometimes misses its
# start window or stops answering mid-walk on a shared runner (runs
# 50578295285, 50589133369), and Maestro then fails or crashes
# (run-that-ends.mjs). A screen that is really broken fails twice.
# The summary counts the second goes, so a check that leans on them shows.
started=$(date +%s)
if ! walk; then
  note "walk_retry=1 ($(grep -oE 'iOS driver not ready in time|.*\.\.\. FAILED.*|.*Exception in thread "main".*|Stopped maestro: .*' "$results/walk.log" | tail -n 2 | tr '\n' ' ' || true))"
  echo "--- Maestro's log from the failed go:"
  find "$results/maestro" -name 'maestro.log' -exec tail -n 40 {} \; 2>/dev/null || true
  echo "--- What the replay server answered on the failed go:"
  cat "$results/replay.log"
  : > "$results/replay.log"
  rm -rf "$results/shots" && mkdir -p "$results/shots"
  xcrun simctl io "$udid" screenshot "$results/shots/zz-first-go-stopped.png" >/dev/null 2>&1 || true
  # A Maestro that was ended didn't put its driver away; the next go starts
  # its own.
  xcrun simctl terminate "$udid" dev.mobile.maestro-driver-iosUITests.xctrunner >/dev/null 2>&1 || true
  walk || failed=1
fi
note "walk_s=$(( $(date +%s) - started ))"
if [ "$failed" = 1 ]; then
  echo "::error::The walk failed twice. Maestro's log, then what the iPhone showed when it stopped:"
  find "$results/maestro" -name 'maestro.log' -exec tail -n 40 {} \; 2>/dev/null || true
  # Past the driver's own start limit above, which this may have to wait out.
  node "$here/run-that-ends.mjs" 330 maestro --device "$udid" hierarchy --compact 2>/dev/null \
    | grep -oE '"(text|accessibilityText|title|resource-id)" *: *"[^"]{1,80}"' | sort -u | head -n 80 || true
  xcrun simctl io "$udid" screenshot "$results/shots/zz-when-it-stopped.png" || true
fi

echo "--- What the replay server answered:"
cat "$results/replay.log"
if [ -s "$misses" ]; then
  echo "::error::The walk asked for answers nobody recorded. Re-record (apps/mobile/pictures/README.md):"
  sort "$misses" | uniq -c
  failed=1
fi

# Half size (603 px wide): plenty to see a layout by, and a fifth of the
# bytes in the repository's history.
# Maestro writes them into a folder named by the time it started.
find "$results/shots" -name '*.png' | while read -r f; do
  case "$(basename "$f")" in zz-*) continue ;; esac
  sips --resampleWidth 603 "$f" --out "$results/half/$(basename "$f")" >/dev/null
done
node "$here/compare.mjs" "$results/half" "$pictures/approved" "$results/compare" || failed=1

for f in "$results"/half/*.png; do
  [ -e "$f" ] || continue
  n="$(basename "$f" .png)"
  echo "BEGIN_PNG $n"
  base64 -i "$f" | fold -w 1000
  echo "END_PNG $n"
done
exit "$failed"
