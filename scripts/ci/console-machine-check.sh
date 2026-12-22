#!/usr/bin/env bash
#
# Runs the console's machine script for real, on the clean Ubuntu 24.04 that
# the `console-machine` job in ci.yml gives it, and checks what #6610 asks of
# the machine:
#
#   - scripts/gcp/console-machine.sh takes a blank machine to a serving
#     console, behind Caddy, as its own unprivileged user;
#   - a second run changes nothing;
#   - a release that fails its health check is rolled back by the machine
#     itself, and a good one after it is deployed;
#   - the agent door answers a listed range and closes everyone else's
#     connection without an HTTP response;
#   - a killed console comes back;
#   - a restart during a stream of calls loses none of them: Caddy holds
#     each request until the new process listens (#6886).
#
# Everything is the real thing except three stand-ins, each a test-only option
# of the machine script: releases come from a directory laid out like the
# bucket (written by the real publish code), the server's two values come from
# a file where the real machine reads Secret Manager, and Caddy signs its own
# certificate. The database is the job's Postgres container
# (scripts/ci/start-postgres.sh, on 127.0.0.1:5432).
#
# It installs packages and system services on the machine it runs on, so it
# refuses to run anywhere but CI.

set -euo pipefail

if [[ "${CI:-}" != "true" ]]; then
  echo "This installs packages and services on the machine it runs on. It is for the console-machine CI job." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

HOST="console.frapp.live"
# Outside /tmp and /home: the updater's unit sees neither.
BUCKET="/var/lib/console-test/bucket"
ENV_FILE="/etc/console-test.env"
A="$(printf 'a%.0s' {1..40})"
B="$(printf 'b%.0s' {1..40})"
C="$(printf 'c%.0s' {1..40})"
MACHINE=(sudo bash scripts/gcp/console-machine.sh --test-release-dir "$BUCKET" --test-env "$ENV_FILE")

say() { printf '\n── %s\n' "$*"; }
fail() {
  echo "FAILED: $*" >&2
  exit 1
}
diagnose() {
  echo "::group::What the machine says"
  sudo systemctl status console.service console-release.service console-release.timer caddy --no-pager -l || true
  # Who holds which port: Caddy twice found 443 taken on a runner (#8683).
  sudo ss -ltnp || true
  sudo journalctl -u console.service -u console-release.service -u caddy -n 150 --no-pager || true
  ls -la /opt/console /opt/console/releases 2>/dev/null || true
  sudo cat /opt/console/state.json 2>/dev/null || true
  echo "::endgroup::"
}
# On any failing exit: `fail` leaves through `exit`, which an ERR trap never sees.
trap 'status=$?; [[ $status -eq 0 ]] || diagnose; exit $status' EXIT

# A request through the front door, as a browser on the internet would make it.
door() { curl -sk --max-time 10 --resolve "$HOST:443:127.0.0.1" "$@"; }
health() { door "https://$HOST/healthz" || true; }
# Waits until the front door reports this release healthy.
serving() {
  local release="$1" i
  for i in $(seq 1 45); do
    if [[ "$(health)" == *"\"ok\":true"*"\"release\":\"$release\""* ]]; then return 0; fi
    sleep 2
  done
  fail "the front door never reported release $release healthy; last answer: $(health)"
}
active() { basename "$(readlink /opt/console/current)"; }

# Builds the console as <release> and publishes it into the test bucket with
# the real publish code; `broken` swaps in a server that exits at once.
publish() {
  local release="$1" dist="apps/console/dist"
  CONSOLE_RELEASE="$release" npm run --silent build -w frapp-console
  if [[ "${2:-}" == broken ]]; then echo 'process.exit(1);' >"$dist/server.mjs"; fi
  sudo env "PATH=$PATH" node --input-type=module -e '
    import { cpSync, mkdirSync } from "node:fs";
    import { dirname } from "node:path";
    import { publish } from "./scripts/ci/console-publish.mjs";
    const [dist, release, bucket] = process.argv.slice(1);
    const gcloud = async ([, from, to]) => {
      const target = to.replace("gs://test", bucket);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(from, target);
    };
    await publish({ dist, release, bucket: "test", gcloud });
  ' "$dist" "$release" "$BUCKET"
  sudo chmod -R a+rX "$(dirname "$BUCKET")"
}

say "A releases directory and the server's two values"
sudo mkdir -p "$BUCKET"
printf 'DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/postgres\nSUPABASE_PUBLISHABLE_KEY=sb_publishable_test\n' | sudo tee "$ENV_FILE" >/dev/null
sudo chmod 600 "$ENV_FILE"
publish "$A"

say "First run: a blank machine to a serving console"
"${MACHINE[@]}"
serving "$A"
[[ "$(active)" == "$A" ]] || fail "current points at $(active)"
door "https://$HOST/" | grep -q "Continue with GitHub" || fail "the sign-in page is not what the front door serves"
[[ "$(door -o /dev/null -w '%{http_code}' "https://$HOST/agents")" == 303 ]] || fail "a signed-out visit to a page was not sent to the sign-in page"
PID="$(systemctl show -p MainPID --value console.service)"
[[ "$(ps -o user= -p "$PID" | xargs)" == console ]] || fail "the console runs as $(ps -o user= -p "$PID")"
LISTENING="$(ss -Hltn 'sport = :8080' | awk '{print $4}')"
[[ "$LISTENING" == "127.0.0.1:8080" ]] || fail "the console listens on $LISTENING, which the network could reach"
if sudo -u console test -w /opt/console/current/server.mjs; then fail "the console's user can rewrite its own release"; fi
# The Claude CLI the console drives (#7467): installed, runnable by the console's user, and with a state directory only it may enter.
sudo -u console env HOME=/tmp /opt/console/claude-cli/claude --version | grep -q . || fail "the console's user cannot run the Claude CLI"
[[ "$(sudo stat -c '%U %a' /var/lib/console)" == "console 700" ]] || fail "the console's state directory is $(sudo stat -c '%U %a' /var/lib/console)"

say "The agent door is closed to an address that is not Anthropic's"
if CODE="$(door -o /dev/null -w '%{http_code}' "https://$HOST/agent/anything")"; then
  fail "an unlisted address got HTTP $CODE from the agent door"
fi
[[ "$CODE" == 000 ]] || fail "an unlisted address got HTTP $CODE from the agent door"

say "Second run: nothing changes"
SECOND="$("${MACHINE[@]}")"
echo "$SECOND"
grep -qE '^changes: +0$' <<<"$SECOND" || fail "a second run changed something"
[[ "$(systemctl show -p MainPID --value console.service)" == "$PID" ]] || fail "a second run restarted the console"

say "A release that fails its health check is rolled back by the machine"
publish "$B" broken
sudo systemctl start console-release.service
[[ "$(active)" == "$A" ]] || fail "after a broken release, current points at $(active)"
serving "$A"
sudo journalctl -u console-release.service --no-pager | grep -q '"event":"rolled_back"' || fail "the updater did not report a rollback"
sudo grep -q "$B" /opt/console/state.json || fail "the broken release was not remembered"
sudo systemctl start console-release.service
[[ "$(active)" == "$A" ]] || fail "the broken release was tried a second time"

say "A good release after it is deployed"
publish "$C"
sudo systemctl start console-release.service
[[ "$(active)" == "$C" ]] || fail "after a good release, current points at $(active)"
serving "$C"

say "A killed console comes back"
sudo systemctl kill --signal=KILL console.service
sleep 1
serving "$C"

say "The agent door opens to a listed range, and reaches the console"
"${MACHINE[@]}" --test-agent-range 127.0.0.1/32 >/dev/null
sleep 2
CODE="$(door -o /dev/null -w '%{http_code}' "https://$HOST/agent/anything")" || fail "a listed address got no answer from the agent door"
# 404 is the console's own answer for an address the door does not have.
[[ "$CODE" == 404 ]] || fail "a listed address got HTTP $CODE from the agent door"

say "A restart during a stream of calls loses none of them"
# About 20 requests a second through the front door, half of them POSTs to the
# agent door (the console answers 401 without a token), while the console is
# restarted twice. Anything but the console's own answer (a 502 from Caddy,
# no answer at all) is a lost call.
STREAM="$(mktemp)"
node --input-type=module -e '
  import https from "node:https";
  const [host, seconds] = [process.argv[1], Number(process.argv[2])];
  const agent = new https.Agent({ keepAlive: true, maxSockets: 50, rejectUnauthorized: false, servername: host });
  let sent = 0, worst = 0;
  const lost = [];
  const one = (post) => new Promise((resolve) => {
    const began = Date.now();
    const request = https.request({ host: "127.0.0.1", port: 443, agent, path: post ? "/agent/mcp" : "/livez", method: post ? "POST" : "GET", headers: { Host: host, ...(post ? { "content-type": "application/json" } : {}) }, timeout: 60000 }, (response) => {
      response.resume();
      response.on("end", () => {
        worst = Math.max(worst, Date.now() - began);
        if (response.statusCode !== (post ? 401 : 200)) lost.push(`${post ? "POST" : "GET"} ${response.statusCode}`);
        resolve();
      });
    });
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", (error) => { lost.push(error.code ?? error.message); resolve(); });
    if (post) request.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    request.end();
  });
  const pending = [];
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) pending.push(one(sent++ % 2 === 1));
  await Promise.all(pending);
  console.log(JSON.stringify({ sent, lost: lost.length, worst_ms: worst, first_lost: lost.slice(0, 5) }));
  agent.destroy();
' "$HOST" 25 >"$STREAM" &
STREAMING=$!
sleep 4
sudo systemctl restart console.service
sleep 8
sudo systemctl restart console.service
wait "$STREAMING"
cat "$STREAM"
grep -q '"lost":0,' "$STREAM" || fail "calls were lost while the console restarted: $(cat "$STREAM")"
sudo journalctl -u console.service --no-pager | grep -q '"event":"stopping"' || fail "the console did not log its stop"

trap - EXIT
say "All of it holds."
