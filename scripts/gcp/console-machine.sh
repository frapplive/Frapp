#!/usr/bin/env bash
#
# Takes the console's blank machine to a serving console. Run on the machine
# itself, as root, from a copy of this repository; the owner's one line in
# Cloud Shell does both (frapp-internal/console/rebuilding.mdx):
#
#   gcloud compute ssh console --project=frapp-console --zone=us-east1-b --tunnel-through-iap --quiet \
#     --command='rm -rf /tmp/frapp && mkdir /tmp/frapp && curl -fsSL https://codeload.github.com/frapplive/Frapp/tar.gz/refs/heads/main | tar -xz -C /tmp/frapp --strip-components=1 --wildcards "*/scripts/gcp" && sudo bash /tmp/frapp/scripts/gcp/console-machine.sh'
#
# The machine, its address and its firewall come from console-bootstrap.sh,
# which runs in Cloud Shell. This script is what happens on the machine:
#
#   - Caddy, from Caddy's own package repository: the front door on port 443,
#     with a certificate it gets and renews by itself (console/Caddyfile.template);
#   - Node, one pinned version, checked against its published SHA-256;
#   - the user `console`, which the server runs as and which owns nothing;
#   - the console service, hardened (console/console.service);
#   - the updater and its one-minute timer, which fetch each release the
#     deploy workflow publishes, switch to it, check its health and switch
#     back by themselves (console/console-release.mjs).
#
# Safe to run again: every step looks before it changes anything, and the last
# line says how many things this run changed (0 on a machine already set up).
# Run it again after a change to anything under scripts/gcp/console/ or to
# the Node version below; console code itself needs no visit to the machine.
#
# It writes no secret: the server reads its two from Secret Manager at boot.
#
# Options (the defaults are the real console's, and a test holds them equal
# to `.github/environments.json`):
#   --host <name>              the name people use       (console.frapp.live)
#   --bucket <name>            the releases bucket       (frapp-console-releases)
#
# For the CI job that runs this on a clean Ubuntu 24.04, and nothing else:
#   --test-release-dir <dir>   read releases from a directory laid out like the bucket
#   --test-env <file>          give the server its two values from a file, as there is no Secret Manager
#   --test-agent-range <cidr>  also serve the agent door to this range
# Any of them also makes Caddy sign its own certificate instead of asking for a real one.
#
# Tests: scripts/ci/__tests__/console-machine.test.mjs (the script's own rules)
# and the `console-machine` job in .github/workflows/ci.yml (a real run).

set -euo pipefail

HOST="console.frapp.live"
BUCKET="frapp-console-releases"
TEST_RELEASE_DIR=""
TEST_ENV=""
TEST_AGENT_RANGE=""

# One Node version, pinned with the SHA-256 nodejs.org publishes for it
# (https://nodejs.org/dist/v<version>/SHASUMS256.txt, the linux-x64.tar.xz line).
# Move both together.
NODE_VERSION="24.23.0"
NODE_SHA256="2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369"

# The official Claude CLI the console drives to sign each Claude account in
# and read its usage meter (apps/console/src/claude-cli.ts, #7467): the native
# linux-x64 program, which `@anthropic-ai/claude-code` installs for this
# platform, pinned with the SHA-256 of its package tarball on the npm registry
# (https://registry.npmjs.org/@anthropic-ai/claude-code-linux-x64/-/claude-code-linux-x64-<version>.tgz;
# the registry's sha512 `dist.integrity` matched it on 2026-12-08). Move both
# together, then run this script again on the machine.
CLAUDE_CLI_VERSION="2.1.339"
CLAUDE_CLI_SHA256="cc44a62a1f1c56b38ab06cc0a2290b236fd369d8ceddf311f29eb11b2bf86ca7"

usage() {
  echo "usage: sudo bash scripts/gcp/console-machine.sh [--host <name>] [--bucket <name>]" >&2
  exit 2
}

while (($#)); do
  case "$1" in
    --host | --bucket | --test-release-dir | --test-env | --test-agent-range)
      (($# >= 2)) || usage
      case "$1" in
        --host) HOST="$2" ;;
        --bucket) BUCKET="$2" ;;
        --test-release-dir) TEST_RELEASE_DIR="$2" ;;
        --test-env) TEST_ENV="$2" ;;
        --test-agent-range) TEST_AGENT_RANGE="$2" ;;
      esac
      shift 2
      ;;
    *) usage ;;
  esac
done

[[ "$HOST" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || { echo "--host is not a host name: $HOST" >&2; exit 2; }
[[ "$BUCKET" =~ ^[a-z0-9][a-z0-9._-]*[a-z0-9]$ ]] || { echo "--bucket is not a bucket name: $BUCKET" >&2; exit 2; }
CIDR='^[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}$'
if [[ -n "$TEST_AGENT_RANGE" && ! "$TEST_AGENT_RANGE" =~ $CIDR ]]; then
  echo "--test-agent-range is not an IPv4 range: $TEST_AGENT_RANGE" >&2
  exit 2
fi
TEST_MODE=""
[[ -z "$TEST_RELEASE_DIR$TEST_ENV$TEST_AGENT_RANGE" ]] || TEST_MODE=1

if [[ "$(id -u)" != 0 ]]; then
  echo "Run this as root: sudo bash scripts/gcp/console-machine.sh" >&2
  exit 1
fi
# shellcheck disable=SC1091
if ! (. /etc/os-release && [[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 ]]); then
  echo "This script is written for Ubuntu 24.04, which is what console-bootstrap.sh gives the machine." >&2
  exit 1
fi

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FILES="$HERE/console"
ROOT="/opt/console"
CHANGES=0

step() { printf '\n==> %s\n' "$*"; }
changed() {
  CHANGES=$((CHANGES + 1))
  echo "  changed: $*"
}

# Installs a file only when its content differs. Returns 0 when it wrote.
# Usage: install_file <source> <destination> <mode>
install_file() {
  if [[ -f "$2" ]] && cmp -s "$1" "$2" && [[ "$(stat -c %a "$2")" == "$3" ]]; then
    return 1
  fi
  install -D -o root -g root -m "$3" "$1" "$2"
  changed "$2"
}

step "Packages this script needs"
export DEBIAN_FRONTEND=noninteractive
PACKAGES=(ca-certificates curl gnupg xz-utils debian-keyring debian-archive-keyring apt-transport-https unattended-upgrades)
MISSING=()
for package in "${PACKAGES[@]}"; do
  dpkg-query -W -f='${Status}' "$package" 2>/dev/null | grep -q "install ok installed" || MISSING+=("$package")
done
if ((${#MISSING[@]})); then
  apt-get update -q
  apt-get install -y -q "${MISSING[@]}"
  changed "installed ${MISSING[*]}"
fi

step "Caddy, from Caddy's own package repository"
# https://caddyserver.com/docs/install ("Debian, Ubuntu, Raspbian", stable releases).
KEYRING=/usr/share/keyrings/caddy-stable-archive-keyring.gpg
SOURCES=/etc/apt/sources.list.d/caddy-stable.list
if [[ ! -s "$KEYRING" || ! -s "$SOURCES" ]]; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o "$KEYRING"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' >"$SOURCES"
  chmod o+r "$KEYRING" "$SOURCES"
  changed "Caddy's package repository"
fi
if ! command -v caddy >/dev/null; then
  apt-get update -q
  apt-get install -y -q caddy
  changed "installed caddy"
fi

step "Node $NODE_VERSION"
NODE_DIR="$ROOT/node-v$NODE_VERSION"
if [[ "$("$ROOT/node/bin/node" --version 2>/dev/null || true)" != "v$NODE_VERSION" ]]; then
  DOWNLOAD="$(mktemp)"
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-x64.tar.xz" -o "$DOWNLOAD"
  if ! echo "$NODE_SHA256  $DOWNLOAD" | sha256sum --check --status; then
    rm -f "$DOWNLOAD"
    echo "The Node download does not match its published SHA-256. Nothing was installed." >&2
    exit 1
  fi
  rm -rf "$NODE_DIR"
  mkdir -p "$NODE_DIR"
  tar -xJf "$DOWNLOAD" -C "$NODE_DIR" --strip-components=1 --no-same-owner
  rm -f "$DOWNLOAD"
  ln -sfn "node-v$NODE_VERSION" "$ROOT/node"
  changed "Node $NODE_VERSION"
fi

step "Claude CLI $CLAUDE_CLI_VERSION"
CLI_DIR="$ROOT/claude-cli-$CLAUDE_CLI_VERSION"
if [[ ! -x "$CLI_DIR/claude" || "$(readlink "$ROOT/claude-cli" 2>/dev/null || true)" != "claude-cli-$CLAUDE_CLI_VERSION" ]]; then
  DOWNLOAD="$(mktemp)"
  curl -fsSL "https://registry.npmjs.org/@anthropic-ai/claude-code-linux-x64/-/claude-code-linux-x64-$CLAUDE_CLI_VERSION.tgz" -o "$DOWNLOAD"
  if ! echo "$CLAUDE_CLI_SHA256  $DOWNLOAD" | sha256sum --check --status; then
    rm -f "$DOWNLOAD"
    echo "The Claude CLI download does not match its pinned SHA-256. Nothing was installed." >&2
    exit 1
  fi
  rm -rf "$CLI_DIR"
  install -d -o root -g root -m 755 "$CLI_DIR"
  tar -xzf "$DOWNLOAD" -C "$CLI_DIR" --strip-components=1 --no-same-owner package/claude
  chmod 755 "$CLI_DIR/claude"
  rm -f "$DOWNLOAD"
  ln -sfn "claude-cli-$CLAUDE_CLI_VERSION" "$ROOT/claude-cli"
  changed "Claude CLI $CLAUDE_CLI_VERSION"
fi

step "The user the console runs as"
if ! id console >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin console
  changed "user console"
fi

step "The updater and where it looks for releases"
install -d -o root -g root -m 755 "$ROOT" "$ROOT/releases" "$ROOT/bin" /etc/console
install_file "$FILES/console-release.mjs" "$ROOT/bin/console-release.mjs" 644 || true
install_file "$FILES/console-release-run.mjs" "$ROOT/bin/console-release-run.mjs" 644 || true
SOURCE="gs://$BUCKET"
[[ -z "$TEST_RELEASE_DIR" ]] || SOURCE="file://$TEST_RELEASE_DIR"
RENDERED="$(mktemp)"
# A test machine deploys a release the moment it is published; the real one
# lets a pointer settle for two minutes first (console-release.mjs).
SETTLE=120
[[ -z "$TEST_RELEASE_DIR" ]] || SETTLE=0
printf '{\n  "source": "%s",\n  "healthUrl": "http://127.0.0.1:8080",\n  "settleSeconds": %s\n}\n' "$SOURCE" "$SETTLE" >"$RENDERED"
install_file "$RENDERED" /etc/console/release.json 644 || true
rm -f "$RENDERED"

step "The console service and the updater's timer"
# A changed unit is only read by systemd on a reload, and only applies to a
# running service or timer once that is restarted, so both happen below.
UNITS_CHANGED=""
CONSOLE_UNIT_CHANGED=""
TIMER_CHANGED=""
for unit in console.service console-release.service console-release.timer; do
  if install_file "$FILES/$unit" "/etc/systemd/system/$unit" 644; then
    UNITS_CHANGED=1
    [[ "$unit" != console.service ]] || CONSOLE_UNIT_CHANGED=1
    [[ "$unit" != console-release.timer ]] || TIMER_CHANGED=1
  fi
done
# Only the CI job: the server's two values from a file, where the real
# machine reads Secret Manager, and a releases directory the updater may read.
DROP_IN=/etc/systemd/system/console.service.d/test.conf
if [[ -n "$TEST_ENV" ]]; then
  RENDERED="$(mktemp)"
  printf '[Service]\nEnvironmentFile=%s\n' "$TEST_ENV" >"$RENDERED"
  if install_file "$RENDERED" "$DROP_IN" 644; then
    UNITS_CHANGED=1
    CONSOLE_UNIT_CHANGED=1
  fi
  rm -f "$RENDERED"
elif [[ -e "$DROP_IN" ]]; then
  rm -f "$DROP_IN"
  UNITS_CHANGED=1
  CONSOLE_UNIT_CHANGED=1
  changed "removed $DROP_IN"
fi
if [[ -n "$UNITS_CHANGED" ]]; then systemctl daemon-reload; fi
if [[ -n "$CONSOLE_UNIT_CHANGED" ]] && systemctl is-active --quiet console.service; then
  systemctl restart console.service
  changed "restarted console.service with its new settings"
fi
if [[ -n "$TIMER_CHANGED" ]] && systemctl is-active --quiet console-release.timer; then
  systemctl restart console-release.timer
  changed "restarted console-release.timer with its new settings"
fi
for unit in console.service console-release.timer; do
  if ! systemctl is-enabled --quiet "$unit"; then
    systemctl enable --quiet "$unit"
    changed "enabled $unit"
  fi
done
if ! systemctl is-active --quiet console-release.timer; then
  systemctl start console-release.timer
  changed "started console-release.timer"
fi

step "The front door: $HOST"
RANGES="$(grep -Ev '^[[:space:]]*(#|$)' "$FILES/anthropic-outbound-ranges.txt" | tr '\n' ' ' | sed 's/ $//')"
for range in $RANGES; do
  [[ "$range" =~ $CIDR ]] || { echo "anthropic-outbound-ranges.txt holds something that is not an IPv4 range: $range" >&2; exit 1; }
done
[[ -n "$RANGES" ]] || { echo "anthropic-outbound-ranges.txt holds no range, which would close the agent door to everyone." >&2; exit 1; }
[[ -z "$TEST_AGENT_RANGE" ]] || RANGES="$RANGES $TEST_AGENT_RANGE"
TLS="# The certificate is Caddy's to get and renew."
# On a runner Caddy takes only the address the test calls: the runner's own
# outbound proxy holds 127.0.0.2:443 there, which refuses it every address (#8683).
[[ -z "$TEST_MODE" ]] || TLS='tls internal\n\tbind 127.0.0.1'
RENDERED="$(mktemp)"
sed -e "s|@@HOST@@|$HOST|" -e "s|@@TLS@@|$TLS|" -e "s|@@AGENT_RANGES@@|$RANGES|" "$FILES/Caddyfile.template" >"$RENDERED"
if ! caddy validate --config "$RENDERED" --adapter caddyfile >/dev/null 2>"$RENDERED.err"; then
  cat "$RENDERED.err" >&2
  rm -f "$RENDERED" "$RENDERED.err"
  echo "Caddy refused the front door's config. The one in place was left as it was." >&2
  exit 1
fi
rm -f "$RENDERED.err"
if install_file "$RENDERED" /etc/caddy/Caddyfile 644; then
  if systemctl is-active --quiet caddy; then systemctl reload caddy; fi
fi
rm -f "$RENDERED"
if ! systemctl is-enabled --quiet caddy; then
  systemctl enable --quiet caddy
  changed "enabled caddy"
fi
if ! systemctl is-active --quiet caddy; then
  systemctl start caddy
  changed "started caddy"
fi

step "Fetching the release that is published now"
# The timer would do this within a minute; doing it here means the script
# ends with the console's real state. A failure is the updater's to report
# and the timer's to retry, so it does not fail this script.
systemctl start console-release.service || echo "  The updater's run failed: journalctl -u console-release.service -n 20"

step "Where things stand"
RELEASE="$(basename "$(readlink "$ROOT/current" 2>/dev/null || true)")"
HEALTH="$(curl -s --max-time 10 http://127.0.0.1:8080/healthz || true)"
cat <<SUMMARY
disk:      $(df -h --output=size,avail / | tail -n 1 | xargs)  (size, free)
caddy:     $(systemctl is-active caddy || true)
console:   $(systemctl is-active console.service || true)
release:   ${RELEASE:-none yet; the deploy workflow publishes one on the next merge that changes the console}
health:    ${HEALTH:-no answer on this machine yet}
changes:   $CHANGES
SUMMARY
