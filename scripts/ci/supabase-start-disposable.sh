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
# The other failure is the host refusing one of the stack's ports: "failed to
# bind host port 0.0.0.0:54322/tcp: address already in use", on a runner
# nothing else has started a container on (#8385). It ended 3 of
# `web-request-budget`'s 134 runs between 2026-12-14 and 2026-12-16 and
# `web-app-walk` on 2026-12-20 and 12-21, each time on the database, the first
# container started, seconds after the image pulls, and each time for every
# retry (about 40 s). The cause: the stack's ports sit inside Linux's range
# for outgoing connections (32768 to 60999). A connection whose local port is
# 54322, open or closed less than 60 s ago (TIME_WAIT), makes a listen on
# 0.0.0.0:54322 fail with exactly this error, SO_REUSEADDR or not. connect()
# hands out even ports first, which is why it is always 54322 and never the
# API's 54321. The image pulls open the job's most connections just before
# the database starts, and TIME_WAIT outlasts the retries. Proved on a Linux
# box, not caught on a runner: a refusal now logs what holds the port.
#
# So before anything connects, the stack's ports (54320 to 54329, where
# supabase/config.toml and the CLI's defaults put them) are reserved from the
# outgoing range: the kernel then never gives them to a connection, and an
# explicit listen on them still works. A socket opened before this script
# ran can still hold one, so a refused port is still retried after a clean
# stop, with waits that add up to more than TIME_WAIT. A port another
# container holds for good reads differently ("port is already allocated")
# and is not retried. Any other failure fails at once.
#
# SUPABASE_START_RETRY_DELAY is the rate-limit backoff unit in seconds (60 by
# default, so 60/120/180 s between the four attempts),
# SUPABASE_START_PORT_RETRY_DELAY the wait after a refused port (30 by
# default), and SUPABASE_START_RESERVED_PORTS_FILE the kernel's reserved-port
# list. Only the tests change them.

set -uo pipefail

attempts=4
unit="${SUPABASE_START_RETRY_DELAY:-60}"
port_delay="${SUPABASE_START_PORT_RETRY_DELAY:-30}"
reserved_file="${SUPABASE_START_RESERVED_PORTS_FILE:-/proc/sys/net/ipv4/ip_local_reserved_ports}"
stack_ports="54320-54329"
log="$(mktemp)"
trap 'rm -f "$log"' EXIT

# Linux only (every caller runs on ubuntu-latest, with passwordless sudo). The
# list is replaced whole on write, so what the runner already reserved is kept.
if [ -r "$reserved_file" ]; then
  current="$(cat "$reserved_file")"
  if sudo -n sysctl -q -w "net.ipv4.ip_local_reserved_ports=${current:+${current},}${stack_ports}"; then
    echo "Reserved ports ${stack_ports} from outgoing connections (#8385)."
  else
    echo "::warning::could not reserve ports ${stack_ports} from outgoing connections; a pull's connection can take the database's port (#8385)."
  fi
fi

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
    # Name the holder, so a refusal is never left to a guess again (#8385).
    port="$(grep -oE 'failed to bind host port [^ ]*:[0-9]+/' <<<"$ending" | grep -oE '[0-9]+/$' | tr -d / | head -n 1)"
    # Another Docker's wording may not parse: then the whole range is shown.
    if [ -n "$port" ]; then
      echo "What holds port ${port}:"
      sudo -n ss -tanpe "sport = :${port}" || true
    else
      echo "What holds ports ${stack_ports} (the refused one could not be read):"
      sudo -n ss -tanpe "sport >= :${stack_ports%-*} and sport <= :${stack_ports#*-}" || true
    fi
    docker ps -a --format '{{.Names}} {{.Status}} {{.Ports}}' || true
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
