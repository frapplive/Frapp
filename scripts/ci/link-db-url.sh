#!/usr/bin/env bash
#
# Link a hosted Supabase project, print its psql address, and unlink.
#
#   scripts/ci/link-db-url.sh <staging|production> [--auth-version-file <path>]
#
# The one way a CI job reaches a hosted database with psql: the chapter move
# (#7334, .github/workflows/chapter-move.yml) and the App Review seed (#8243,
# scripts/ci/app-review-seed.sh).
#
#   1. db-offsite-backup.sh `ref`: the injected SUPABASE_PROJECT_REF is the one
#      .github/environments.json gives the named environment, before anything
#      links.
#   2. `supabase link`, whose output is shown only when it fails.
#   3. linked-db-url.mjs: the address `link` wrote, refused unless it is the
#      named environment's pooler with no password in it.
#   4. with --auth-version-file, the auth service version `link` wrote
#      (supabase/.temp/gotrue-version), or an empty file when it wrote none.
#   5. `supabase unlink`, so nothing after this reads a linked project.
#
# Prints the address on stdout and nothing else. The caller gives psql the
# password as PGPASSWORD (SUPABASE_DB_PASSWORD). Runs in the repository root,
# or LINK_ROOT (tests).
#
# Unit tests: scripts/ci/__tests__/link-db-url.test.mjs.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"

ENVIRONMENT="${1:-}"
case "$ENVIRONMENT" in
  staging | production) ;;
  *) echo "Usage: link-db-url.sh <staging|production> [--auth-version-file <path>]" >&2; exit 2 ;;
esac
shift
AUTH_VERSION_FILE=""
if [ "${1:-}" = "--auth-version-file" ] && [ -n "${2:-}" ]; then
  AUTH_VERSION_FILE="$2"
elif [ $# -gt 0 ]; then
  echo "Usage: link-db-url.sh <staging|production> [--auth-version-file <path>]" >&2
  exit 2
fi

bash "$HERE/db-offsite-backup.sh" ref "$ENVIRONMENT" >&2

cd "${LINK_ROOT:-$ROOT}"
LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT
supabase link --project-ref "$SUPABASE_PROJECT_REF" > "$LOG" 2>&1 || { cat "$LOG" >&2; exit 1; }
URL="$(node "$HERE/linked-db-url.mjs" "$ENVIRONMENT" --file supabase/.temp/pooler-url)"
if [ -n "$AUTH_VERSION_FILE" ]; then
  cat supabase/.temp/gotrue-version > "$AUTH_VERSION_FILE" 2>/dev/null || : > "$AUTH_VERSION_FILE"
fi
supabase unlink > /dev/null 2>&1 || true
printf '%s\n' "$URL"
