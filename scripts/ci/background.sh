#!/usr/bin/env bash
# Runs a slow command beside a job's other steps, and hands its result to the
# step that needs it:
#
#   background.sh start  <name> <command...>   starts it and returns at once
#   background.sh finish <name> <command...>   waits for the one started under
#                                              that name, prints what it wrote,
#                                              and exits as it did
#
# A second `finish` exits the same way without waiting or printing it again, so
# two steps can need the same thing.
#
# `finish` runs the command itself when nothing was started under the name, so
# a script that finishes one works the same in a job that never started it.
# ci.yml's `web-app-walk` starts Supabase and the API's build this way: they
# were 80 of the seconds its stack took, with nothing else running.
set -uo pipefail

usage() {
  echo "::error::usage: background.sh <start|finish> <name> <command...> (got '$*')"
  exit 2
}
[ "$#" -ge 3 ] || usage "$@"
verb="$1"
name="$2"
shift 2
dir="${RUNNER_TEMP:-/tmp}/background"
log="$dir/$name.log"
pid_file="$dir/$name.pid"
status_file="$dir/$name.status"
# Holds the status once a `finish` has given it to a step.
handed_file="$dir/$name.handed"

case "$verb" in
  start)
    mkdir -p "$dir"
    rm -f "$status_file" "$handed_file"
    # Its own session, so it outlives this step's shell. The status is written
    # last, by a rename, so `finish` never reads half of it.
    # shellcheck disable=SC2016
    setsid bash -c '
      status_file="$1"; shift
      "$@"
      echo "$?" >"$status_file.part" && mv "$status_file.part" "$status_file"
    ' background "$status_file" "$@" >"$log" 2>&1 </dev/null &
    echo "$!" >"$pid_file"
    echo "Started '$name' beside the next steps: $*"
    ;;
  finish)
    if [ ! -f "$pid_file" ]; then
      "$@"
      exit
    fi
    if [ -f "$handed_file" ]; then
      status="$(cat "$handed_file")"
      echo "'$name' already finished with status ${status}; an earlier step shows what it wrote."
      exit "$status"
    fi
    pid="$(cat "$pid_file")"
    waited="$SECONDS"
    while [ ! -f "$status_file" ] && kill -0 "$pid" 2>/dev/null; do sleep 0.5; done
    echo "Waited $((SECONDS - waited))s for '$name', started earlier in this job. What it wrote:"
    cat "$log"
    if [ ! -f "$status_file" ]; then
      echo "::error::'$name' was stopped before it finished; its last lines are above."
      exit 1
    fi
    mv "$status_file" "$handed_file"
    exit "$(cat "$handed_file")"
    ;;
  *) usage "$verb" "$name" "$@" ;;
esac
