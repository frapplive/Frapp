#!/usr/bin/env bash
# The emulator proof's run (#8066), once the emulator is up: points the
# emulator's loopback at the runner's stack, installs the proof APK, runs the
# channel-hang flow REPEATS times, keeps what each run leaves, and judges the
# open times. Called by mobile-emulator-proof.yml from inside
# ReactiveCircus/android-emulator-runner, which runs each `script:` line in
# its own shell, so everything lives here.
#
#   APK=... RESULTS=... REPEATS=4 LIMIT_MS=5000 mobile-emulator-proof.sh
#
# The login is the local demo seed's, read from scripts/demo/seed-demo.mjs
# (LOCAL_DEMO_*), which only a loopback stack accepts; nothing here is a
# secret.
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"

: "${APK:?set APK to the proof APK path}"
: "${RESULTS:?set RESULTS to where each run is kept}"
REPEATS="${REPEATS:-4}"
LIMIT_MS="${LIMIT_MS:-8000}"
flow="$root/apps/mobile/.maestro/proof/channel-hang.yaml"
mkdir -p "$RESULTS"
login="$(node --input-type=module -e '
import { LOCAL_DEMO_EMAIL, LOCAL_DEMO_PASSWORD } from "./scripts/demo/seed-demo.mjs";
console.log(LOCAL_DEMO_EMAIL); console.log(LOCAL_DEMO_PASSWORD);')"
email="$(printf '%s\n' "$login" | sed -n 1p)"
password="$(printf '%s\n' "$login" | sed -n 2p)"

adb wait-for-device
# The app reaches the API and Supabase on the emulator's own localhost,
# forwarded to the runner's: no emulator host address, no app change.
adb reverse tcp:3001 tcp:3001
adb reverse tcp:54321 tcp:54321
adb reverse --list

adb logcat -c || true
adb logcat -v time >"$RESULTS/logcat.txt" 2>&1 &
logcat=$!

started="$(date +%s)"
adb install -r -g "$APK"
echo "install_s=$(( $(date +%s) - started ))" >>"$RESULTS/timings.txt"

# A recording of the first run only: screenrecord stops at 180 s, and the
# screenshots each open takes cover the rest.
adb shell screenrecord --time-limit 180 /sdcard/proof-run-1.mp4 &
recorder=$!

for i in $(seq 1 "$REPEATS"); do
  run="$RESULTS/run-$i"
  mkdir -p "$run"
  started="$(date +%s)"
  set +e
  # Flattened, so Maestro's log (which holds the flow's console lines) and
  # every screenshot land in this run's folder, not a hidden `.maestro/`.
  (cd "$run" && timeout 900 maestro test "$flow" \
    --debug-output "$run/debug" --flatten-debug-output \
    --test-output-dir "$run/screens" \
    -e "PROOF_EMAIL=$email" \
    -e "PROOF_PASSWORD=$password" \
    >"$run/maestro.out" 2>&1)
  code=$?
  set -e
  echo "$code" >"$run/exit"
  echo "run_${i}_s=$(( $(date +%s) - started )) exit=$code" >>"$RESULTS/timings.txt"
  grep -rh "FRAPP_OPEN_MS" "$run" --include='*.out' --include='*.log' | sed 's/.*FRAPP_OPEN_MS/FRAPP_OPEN_MS/' | sort -u || true
  if [ "$code" -ne 0 ]; then
    tail -n 40 "$run/maestro.out" || true
    adb exec-out screencap -p >"$run/after-failure.png" || true
    # What the screen said when it failed, as text, so the job log alone
    # shows where the flow was (the screenshots need the artifact).
    timeout 120 maestro hierarchy --compact >"$run/hierarchy.csv" 2>/dev/null || true
    echo "::group::${run##*/}: text on screen at the failure"
    grep -oE '(text|accessibilityText|resource-id)=[^;,]+' "$run/hierarchy.csv" | grep -vE '=$' | head -n 80 || true
    echo "::endgroup::"
  fi
  # The hang of 2026-12-15 was Chat home and its channel list drawing each
  # other forever (#8052): the JS thread never rested. Its direct mark is the
  # app's CPU while it sits idle on Chat home, which a healthy tree leaves
  # near zero. Back from the channel the flow ends in, let it settle, then
  # read the app's CPU ticks over 10 s (/proc/<pid>/stat, 100 ticks a
  # second, so ticks / 10 is the percent of one core).
  pid="$(adb shell pidof live.frapp.mobile 2>/dev/null | tr -d '\r' | awk '{print $1}')"
  if [ -n "$pid" ]; then
    adb shell input keyevent 4 || true
    sleep 5
    ticks() { adb shell cat "/proc/$pid/stat" 2>/dev/null | tr -d '\r' | awk '{print $14 + $15}'; }
    before="$(ticks)"
    sleep 10
    after="$(ticks)"
    if [ -n "$before" ] && [ -n "$after" ]; then
      echo "FRAPP_IDLE_CPU $(( (after - before) / 10 ))" | tee "$run/idle-cpu.log"
    fi
  fi
  if [ "$i" -eq 1 ]; then
    kill "$recorder" 2>/dev/null || true
    sleep 2
    adb pull /sdcard/proof-run-1.mp4 "$RESULTS/run-1/recording.mp4" || true
  fi
done

kill "$logcat" 2>/dev/null || true
# What the app said about stalls and moves (#8053, #8060), for the record:
# the release build has no Sentry DSN, so this is all of it there is.
grep -E "Screen stalled|ui\.move|ReactNativeJS" "$RESULTS/logcat.txt" | tail -n 200 >"$RESULTS/app-lines.txt" || true
echo "::group::The app's JS warnings and errors (logcat)"
grep -E "ReactNativeJS" "$RESULTS/logcat.txt" | grep -E " [WE]/" | tail -n 60 || true
echo "::endgroup::"
cat "$RESULTS/timings.txt"

node scripts/ci/emulator-open-times.mjs "$RESULTS" "$LIMIT_MS" 6
