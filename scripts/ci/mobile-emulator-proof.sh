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
# The login is the local demo seed's (scripts/demo/setup-demo.sh), which
# only a loopback stack accepts; nothing here is a secret.
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"

: "${APK:?the proof APK's path}"
: "${RESULTS:?where to leave each run}"
REPEATS="${REPEATS:-4}"
LIMIT_MS="${LIMIT_MS:-5000}"
flow="$root/apps/mobile/.maestro/proof/channel-hang.yaml"
mkdir -p "$RESULTS"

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
  # Screenshots land in the working directory, so each run keeps its own.
  (cd "$run" && timeout 900 maestro test "$flow" \
    --debug-output "$run/debug" \
    -e PROOF_EMAIL=marcus.ellison@example.com \
    -e 'PROOF_PASSWORD=DemoShowcase!2026' \
    >"$run/maestro.out" 2>&1)
  code=$?
  set -e
  echo "$code" >"$run/exit"
  echo "run_${i}_s=$(( $(date +%s) - started )) exit=$code" >>"$RESULTS/timings.txt"
  grep -h "FRAPP_OPEN_MS" "$run/maestro.out" || true
  if [ "$code" -ne 0 ]; then
    tail -n 40 "$run/maestro.out" || true
    adb exec-out screencap -p >"$run/after-failure.png" || true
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
cat "$RESULTS/timings.txt"

node scripts/ci/emulator-open-times.mjs "$RESULTS" "$LIMIT_MS" 6
