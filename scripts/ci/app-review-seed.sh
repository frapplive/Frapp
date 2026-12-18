#!/usr/bin/env bash
#
# Seeds the App Review chapter on production again (#8243): the fictional
# chapter Apple's reviewer signs in to, in namespace a9900000, with the login
# App Store Connect hands them.
#
#   scripts/ci/app-review-seed.sh
#
# The six hand steps of docs/guides/demo-data.md § Production (App Review),
# in their order, as one command:
#
#   1. remove the old chapter's rows        (seed-demo sql --remove, through psql)
#   2. remove its files                     (seed-demo storage --remove)
#   3. create the login, or set its password (seed-demo auth)
#   4. seed the chapter                     (seed-demo sql --reviewer, through psql)
#   5. upload its files                     (seed-demo storage)
#   6. sign in as the reviewer and check    (seed-demo verify --reviewer)
#
# Steps 1 and 2 are no-ops when there is no chapter, as after the chapter move.
# Each step stops the run when it fails; step 1 is the one that can refuse, and
# then nothing has changed.
#
# Who calls it: the "App Review seed" workflow (dispatch), and Deploy
# production's `app-review-seed` job on a run that makes an iPhone store
# build. Both run in the `production` environment, so the owner's approval of
# the run is the go.
#
# Expects, from Infisical `prod`: SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN,
# SUPABASE_DB_PASSWORD, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
# SUPABASE_ANON_KEY; and the login as DEMO_EMAIL and DEMO_PASSWORD (the
# `production` environment's APP_REVIEW_EMAIL and APP_REVIEW_PASSWORD).
# `supabase` and `psql` on PATH. APP_REVIEW_API_URL overrides the API that
# `verify` signs in through.
#
# The database is reached the way the chapter move reaches it: `supabase link`
# resolves production's session pooler, scripts/ci/linked-db-url.mjs refuses
# any address that isn't production's, and psql gets the password as
# PGPASSWORD. Nothing here names a host. The SQL files carry the login's email,
# so they are written under a temporary directory removed on exit; psql's
# output is discarded, and on a failure the lines where Postgres quotes a row
# (DETAIL, CONTEXT) are held back, because this repository's logs are public.
#
# Unit tests (scripts/ci/__tests__/app-review-seed.test.mjs) stub `supabase`,
# `psql` and seed-demo.mjs (SEED_DEMO) and name a stand-in checkout through
# LINK_ROOT; nothing else sets either.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
NAMESPACE="a9900000"
API_URL="${APP_REVIEW_API_URL:-https://api.frapp.live}"
SEED_DEMO="${SEED_DEMO:-$ROOT/scripts/demo/seed-demo.mjs}"

missing=""
for name in SUPABASE_PROJECT_REF SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_URL \
  SUPABASE_SERVICE_ROLE_KEY SUPABASE_ANON_KEY DEMO_EMAIL DEMO_PASSWORD; do
  [ -n "${!name:-}" ] || missing="$missing $name"
done
if [ -n "$missing" ]; then
  echo "::error::Not set:$missing. APP_REVIEW_EMAIL and APP_REVIEW_PASSWORD are secrets of the GitHub \`production\` environment (docs/internal/environment/ENV_REFERENCE.md § GitHub Secrets); the rest come from Infisical \`prod\`." >&2
  exit 1
fi

# The project the injected ref names is the one .github/environments.json
# calls production, before anything links it.
bash "$HERE/db-offsite-backup.sh" ref production

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

cd "${LINK_ROOT:-$ROOT}"
supabase link --project-ref "$SUPABASE_PROJECT_REF" > "$WORK/link.log" 2>&1 || { cat "$WORK/link.log" >&2; exit 1; }
# Refuses unless the project just linked is production's.
DB_URL="$(node "$HERE/linked-db-url.mjs" production --file supabase/.temp/pooler-url)"
supabase unlink > /dev/null 2>&1 || true

export DEMO_ALLOW_PRODUCTION=true

seed() { node "$SEED_DEMO" "$1" --namespace "$NAMESPACE" "${@:2}"; }

apply_sql() {
  local file="$WORK/step.sql"
  seed sql "$@" > "$file"
  if ! PGPASSWORD="$SUPABASE_DB_PASSWORD" PGSSLMODE=require PGCONNECT_TIMEOUT=20 PSQLRC=/dev/null \
    psql -X -q -v ON_ERROR_STOP=1 -d "$DB_URL" -f "$file" -o /dev/null 2> "$WORK/psql.log"; then
    grep -vE '^(DETAIL|CONTEXT|LINE [0-9]+):' "$WORK/psql.log" | grep -vE '^\s*\^?\s*$' >&2 || true
    rm -f "$file"
    return 1
  fi
  rm -f "$file"
}

echo "1/6 Removing the old App Review chapter's rows"
apply_sql --remove
echo "2/6 Removing its files"
seed storage --remove
echo "3/6 Creating the login, or setting its password"
seed auth
echo "4/6 Seeding the chapter"
apply_sql --reviewer
echo "5/6 Uploading its files"
seed storage
echo "6/6 Signing in as the reviewer"
seed verify --reviewer --api-url "$API_URL"
