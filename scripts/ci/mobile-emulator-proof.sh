#!/usr/bin/env bash
# The emulator proof's run (#8066), once the emulator is up: points the
# emulator's loopback at the runner's stack, installs the proof APK, runs the
# channel-hang flow REPEATS times, keeps what each run leaves, and judges the
# open times. Called by mobile-emulator-proof.yml from inside
# ReactiveCircus/android-emulator-runner, which runs each `script:` line in
# its own shell, so everything lives here.
#
#   APK=... RESULTS=... REPEATS=4 LIMIT_MS=8000 CPU_LIMIT=30 mobile-emulator-proof.sh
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
CPU_LIMIT="${CPU_LIMIT:-30}"
flow="$root/apps/mobile/.maestro/proof/channel-hang.yaml"
mkdir -p "$RESULTS"
login="$(node --input-type=module -e '
import { LOCAL_DEMO_EMAIL, LOCAL_DEMO_PASSWORD } from "./scripts/demo/seed-demo.mjs";
console.log(LOCAL_DEMO_EMAIL); console.log(LOCAL_DEMO_PASSWORD);')"
email="$(printf '%s\n' "$login" | sed -n 1p)"
password="$(printf '%s\n' "$login" | sed -n 2p)"

# The emulator this run booted, which the runner action names here and adb reads by
# itself. Maestro doesn't: on a second try it could take the first emulator, still closing.
maestro=(maestro)
if [ -n "${ANDROID_SERIAL:-}" ]; then maestro+=(--device "$ANDROID_SERIAL"); fi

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

# Two photos in the phone's gallery for the flow to pick (#8707), where a camera
# puts its own. Read back, so a walk that can't pick them is the app's failure.
node scripts/ci/walk-photo.mjs "$RESULTS/walk-photo-1.jpg" "$RESULTS/walk-photo-2.jpg"
adb shell mkdir -p /sdcard/DCIM/Camera
adb push "$RESULTS/walk-photo-1.jpg" "$RESULTS/walk-photo-2.jpg" /sdcard/DCIM/Camera/
adb shell content call --uri content://media --method scan_volume --arg external_primary
gallery=""
for _ in $(seq 1 20); do
  gallery="$(adb shell content query --uri content://media/external/images/media --projection _display_name || true)"
  case "$gallery" in *walk-photo-1.jpg*walk-photo-2.jpg* | *walk-photo-2.jpg*walk-photo-1.jpg*) break ;; esac
  sleep 1
done
case "$gallery" in
  *walk-photo-1.jpg*walk-photo-2.jpg* | *walk-photo-2.jpg*walk-photo-1.jpg*) ;;
  *) echo "::error::the walk's photos never reached the emulator's gallery: $gallery"; exit 1 ;;
esac

# One run of the flow and the idle sample after it, left in $run.
walk() {
  mkdir -p "$run"
  # A recording of the first run only: screenrecord stops at 180 s, and the
  # screenshots each open takes cover the rest.
  if [ "$i" -eq 1 ]; then
    adb shell screenrecord --time-limit 180 /sdcard/proof-run-1.mp4 &
    recorder=$!
  fi
  api_from="$(wc -l </tmp/web-walk-api.log 2>/dev/null || echo 0)"
  log_from="$(wc -l <"$RESULTS/logcat.txt")"
  started="$(date +%s)"
  since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  set +e
  # Flattened, so Maestro's log (which holds the flow's console lines) and
  # every screenshot land in this run's folder, not a hidden `.maestro/`.
  (cd "$run" && timeout 900 "${maestro[@]}" test "$flow" \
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
    timeout 120 "${maestro[@]}" hierarchy --compact >"$run/hierarchy.csv" 2>/dev/null || true
    echo "::group::${run##*/}: on screen at the failure"
    node scripts/ci/emulator-screen-text.mjs "$run/hierarchy.csv" || true
    echo "::endgroup::"
    # Android's photo library is a process of its own, and a photo it couldn't
    # hand over is in its lines, not the app's. The log names the processes
    # that started since it began; these are any that were up before.
    pids="$(adb shell ps -A -o PID,NAME 2>/dev/null | tr -d '\r' | awk '/live\.frapp\.mobile|providers\.media|photopicker/ {print $1}' || true)"
    echo "::group::${run##*/}: the phone's warnings and errors"
    # shellcheck disable=SC2086
    node scripts/ci/emulator-log-lines.mjs "$RESULTS/logcat.txt" "$log_from" $pids || true
    echo "::endgroup::"
  fi
  # The hang of 2026-12-15 was Chat home and its channel list drawing each
  # other forever (#8052): the JS thread never rested. Its direct mark is the
  # app's CPU while it sits idle on Chat home, which a healthy tree leaves
  # near zero. Back to Chat home (settle-home.yaml), let it settle, then
  # snapshot every thread's CPU ticks twice, 10 s apart
  # (/proc/<pid>/task/*/stat); emulator-open-times.mjs turns them into the
  # JS thread's and the process's share of a core. The snapshots are taken
  # whenever the app has a pid, even if settle-home failed (a busy JS thread
  # can answer Back late), but the sample counts only when it is proven to
  # be Chat home in the foreground: the window in focus is the app's, and
  # Chat home's channel filter is on screen after the second snapshot.
  # Anything else is "unknown", and an unknown sample never counts as a pass.
  set +e
  (cd "$run" && timeout 120 "${maestro[@]}" test "$root/apps/mobile/.maestro/proof/settle-home.yaml" >"$run/settle.out" 2>&1)
  settled=$?
  set -e
  # `|| true`: pidof exits 1 when the app is gone (a crash), which under
  # pipefail would end the script before the verdict is written.
  pid="$(adb shell pidof live.frapp.mobile 2>/dev/null | tr -d '\r' | awk '{print $1}' || true)"
  on=unknown
  echo "settle_exit=$settled" >"$run/settle-exit.txt"
  if [ -n "$pid" ]; then
    sleep 5
    snapshot() { adb shell "cd /proc/$pid/task 2>/dev/null && for t in *; do echo \"\$t \$(cat \$t/stat 2>/dev/null)\"; done" | tr -d '\r'; }
    snapshot >"$run/threads-before.txt" || true
    sleep 10
    snapshot >"$run/threads-after.txt" || true
    adb exec-out screencap -p >"$run/idle-sample.png" || true
    # The resumed activity now, from the activity manager: the window
    # manager's full dump opens with a saved copy from the last ANR, whose
    # focus line can be stale.
    focus="$(adb shell dumpsys activity activities 2>/dev/null | tr -d '\r' | grep -m1 -E 'topResumedActivity|mResumedActivity' || true)"
    echo "$focus" >"$run/idle-focus.txt"
    timeout 120 "${maestro[@]}" hierarchy --compact >"$run/idle-hierarchy.csv" 2>/dev/null || true
    if printf '%s' "$focus" | grep -q 'live.frapp.mobile' && grep -qE 'New message([^s]|$)' "$run/idle-hierarchy.csv"; then
      on=home
    fi
  fi
  echo "FRAPP_IDLE_ON $on" | tee "$run/idle-on.log"
  # What the app asked the API during this run, by method, path and status
  # (its LOG_REQUEST_TRIPS lines, request-trips.middleware.ts), so the job
  # log shows whether the list's reads (unread counts, notification preferences) ran.
  tail -n "+$(( api_from + 1 ))" /tmp/web-walk-api.log 2>/dev/null \
    | sed -nE 's/.*"method":"([A-Z]+)".*"path":"([^"]*)".*"status":([0-9]+).*/\1 \2 \3/p' \
    | sort | uniq -c | sort -rn >"$run/api.txt" || true
  echo "::group::${run##*/}: API requests (count, method, path, status)"
  cat "$run/api.txt"
  echo "::endgroup::"
  echo "::group::${run##*/}: FRAPP_DIAG"
  tail -n "+$(( log_from + 1 ))" "$RESULTS/logcat.txt" | grep "FRAPP_DIAG" | cut -c1-260 || true
  tail -n "+$(( api_from + 1 ))" /tmp/web-walk-api.log | grep -E '"path":"[^"]*/(open|bootstrap|latest|unread)' | cut -c1-400 | head -40 || true
  grep -rhE "Tap on .*(general|philanthropy|intramurals)" "$run" --include='*.log' | sort -u | cut -c1-200 | head -30 || true
  echo "::endgroup::"
  # The key and address demo-stack.sh wrote for the API, of this stack alone.
  node --env-file=apps/api/.env.local scripts/ci/walk-arrived.mjs "$since" "$run/arrived.json"
  if [ "$i" -eq 1 ]; then
    kill "$recorder" 2>/dev/null || true
    sleep 2
    adb pull /sdcard/proof-run-1.mp4 "$run/recording.mp4" || true
  fi
}

# Whether Android closed the app over one of Google's own packages: its WebView
# was replaced, or its Play services, which the app gets fonts from, started
# again. Not when the app had crashed or stopped answering by itself.
google_closed_it() {
  local log
  log="$(tail -n "+$(( log_from + 1 ))" "$RESULTS/logcat.txt")"
  ! grep -qE 'ANR in live\.frapp\.mobile|Process: live\.frapp\.mobile' <<<"$log" \
    && grep -E 'Killing [0-9]+:live\.frapp\.mobile/[^:]*: .*com\.google\.android\.' <<<"$log"
}

for i in $(seq 1 "$REPEATS"); do
  run="$RESULTS/run-$i"
  walk
  # That says nothing of the app, and a new emulator does it in its first
  # minutes: both tries of a deploy's walk lost the app at sign-in on
  # 2026-12-25. So the run starts again, once, now that Google's part is up.
  if { [ "$code" -ne 0 ] || [ "$on" != home ]; } && google_closed_it; then
    echo "::warning title=Android closed the app::one of Google's own packages went away under it, so run $i starts again. What the closed one left is in closed-$i"
    mv "$run" "$RESULTS/closed-$i"
    walk
  fi
done

kill "$logcat" 2>/dev/null || true
# What the app said about stalls and moves (#8053, #8060), for the record:
# the release build has no Sentry DSN, so this is all of it there is.
grep -E "Screen stalled|ui\.move|ReactNativeJS" "$RESULTS/logcat.txt" | tail -n 200 >"$RESULTS/app-lines.txt" || true
echo "::group::The app's JS warnings and errors (logcat)"
node scripts/ci/emulator-log-lines.mjs "$RESULTS/logcat.txt" || true
echo "::endgroup::"
cat "$RESULTS/timings.txt"

node scripts/ci/emulator-open-times.mjs "$RESULTS" "$LIMIT_MS" 6 "$CPU_LIMIT"
