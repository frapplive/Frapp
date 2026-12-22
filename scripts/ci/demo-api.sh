#!/usr/bin/env bash
# Starts the built API on :3001 for a CI walk and waits until it answers,
# stopping the one an earlier call started. demo-stack.sh calls it once the
# stack is up; web-walk.sh calls it again before the budget walk, which needs
# an API nobody has asked anything of. Logs to /tmp/web-walk-api.log.
set -euo pipefail
cd "$(dirname "$0")/../../apps/api"
log=/tmp/web-walk-api.log
pid_file=/tmp/web-walk-api.pid

if [ -f "$pid_file" ]; then
  old="$(cat "$pid_file")"
  kill "$old" 2>/dev/null || true
  for _ in $(seq 1 20); do
    kill -0 "$old" 2>/dev/null || break
    sleep 0.5
  done
  # Still here after 10 s: it would hold the port the new one needs.
  kill -9 "$old" 2>/dev/null || true
fi

node dist/main >>"$log" 2>&1 &
echo "$!" >"$pid_file"
for _ in $(seq 1 60); do
  curl -fsS http://127.0.0.1:3001/health >/dev/null 2>&1 && exit 0
  sleep 2
done
echo "::error::the API never answered /health"
tail -n 50 "$log"
exit 1
