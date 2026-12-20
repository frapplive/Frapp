#!/usr/bin/env bash
# Start the disposable Supabase stack a CI job applies migrations to (#2609).
#
# Six jobs start one: migration-drift-gate.yml's `migration-replay` (a required
# check on every PR that touches supabase/migrations/), _deploy.yml's
# production rehearsal, move-rehearsal.yml's rehearsal of the chapter move
# (#7334, which also needs auth: a member signs in on the moved data),
# ci.yml's `api-integration-tests` (#1568, the API's live-PostgREST suite), and
# ci.yml's two walks of the web app, `web-app-walk`
# (#8054) and `web-request-budget` (#7604), which also need auth, storage (the
# demo seed uploads files) and realtime (the app they walk subscribes). All
# call this script, so they start the same stack.
# The exclusion list is part of what a rehearsal rehearses, and a second copy of
# it would be a different rehearsal.
#
# Only what those need a real server for. Studio, imgproxy, the edge
# runtime, the log pipeline and the pooler contribute nothing to an apply and
# cost image pulls on every run.
#
# ghcr.io rate-limits image pulls (`toomanyrequests`). Once the CLI's own pull
# retries run out, `start` fails: it failed `migration-replay` three runs in a
# row (#2609). So this retries, but only when that is the error `start` exits
# with, judged from the last lines of its output: the CLI also prints rate
# limits it recovered from, and grepping the whole log would retry unrelated
# failures. A clean stop runs between attempts. Whole images already pulled
# stay cached, so each attempt pulls only what the last one didn't finish.
#
# The other failure it retries is the host refusing one of the stack's ports:
# "failed to bind host port 0.0.0.0:54322/tcp: address already in use", on a
# runner nothing else has started a container on. It ended 3 of
# `web-request-budget`'s 134 runs between 2026-12-14 and 2026-12-16, each time
# on the database, the first container started, seconds after the image pulls.
# The stack's ports (54321 to 54327) sit inside Linux's range for outgoing
# connections (32768 to 60999), so the likely holder is one of the pulls' own
# connections; that is a reading of the logs, not something reproduced. Either
# way it is the runner's state and not the commit's, so a clean stop, a short
# wait and another start is the answer, and since #8054 one of the callers is
# a required check that would drop a pull request from the merge queue on it.
# A port another container holds for good reads differently ("port is already
# allocated") and is not retried. Any other failure fails at once.
#
# SUPABASE_START_RETRY_DELAY is the rate-limit backoff unit in seconds (60 by
# default, so 60/120/180 s between the four attempts), and
# SUPABASE_START_PORT_RETRY_DELAY the wait after a refused port (10 by
# default). Only the tests change them.

set -uo pipefail

attempts=4
unit="${SUPABASE_START_RETRY_DELAY:-60}"
port_delay="${SUPABASE_START_PORT_RETRY_DELAY:-10}"
log="$(mktemp)"
trap 'rm -f "$log"' EXIT

for attempt in $(seq 1 "$attempts"); do
  if supabase start -x studio,imgproxy,edge-runtime,logflare,vector,pooler,mailpit 2>&1 | tee "$log"; then
    exit 0
  fi
  # A herestring, not `tail | grep -q`: under pipefail, grep -q exiting on
  # its match can SIGPIPE a tail still writing and read as "no match"
  # (scripts/lib/cloud-sandbox-common.sh bans the pipe for the same reason).
  ending="$(tail -n 3 "$log")"
  if grep -q 'toomanyrequests' <<<"$ending"; then
    why="ghcr.io rate-limited an image pull"
    still="ghcr.io still rate-limited image pulls"
    delay=$((attempt * unit))
  elif grep -q 'failed to bind host port.*address already in use' <<<"$ending"; then
    why="the runner refused one of the stack's ports"
    still="the runner still refused one of the stack's ports"
    delay="$port_delay"
  else
    echo "::error::supabase start failed (attempt ${attempt}/${attempts}), not on a registry rate limit or a refused port; not retrying."
    exit 1
  fi
  if [ "$attempt" -eq "$attempts" ]; then
    echo "::error::${still} after ${attempts} attempts; giving up."
    exit 1
  fi
  echo "::warning::${why} (attempt ${attempt}/${attempts}); retrying in ${delay}s."
  supabase stop --no-backup || true
  sleep "$delay"
done
