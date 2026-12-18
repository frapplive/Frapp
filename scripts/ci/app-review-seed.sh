#!/usr/bin/env bash
#
# Seeds the App Review chapter on production again (#8243): the fictional
# chapter Apple's reviewer signs in to, in namespace a9900000, with the login
# App Store Connect hands them.
#
#   scripts/ci/app-review-seed.sh [--remove-copied-login]
#
# The hand steps of docs/guides/demo-data.md § Production (App Review) as one
# command, with everything that can refuse first, so a refusal leaves the
# chapter a review may be signed in to as it was:
#
#   1. create the login, or set its password (seed-demo auth). Refuses a login
#      it didn't make, such as one made by hand, before changing anything.
#   2. dry run: the removal and the seed in one transaction that is rolled
#      back. Refuses when the removal would (anything outside the demo chapter
#      pointing at a demo account) or when the seed doesn't fit production's
#      schema (a seed from a newer `main` than production runs).
#   3. remove the old chapter's rows        (seed-demo sql --remove, through psql)
#   4. remove its files                     (seed-demo storage --remove)
#   5. seed the chapter                     (seed-demo sql --reviewer, through psql)
#   6. upload its files                     (seed-demo storage)
#   7. sign in as the reviewer and check    (seed-demo verify --reviewer)
#
# Steps 3 and 4 are no-ops when there is no chapter.
#
# --remove-copied-login, which only the chapter move's `move` job passes
# (#7334), first removes a login with the App Review address that step 1
# didn't make, with its "App Review" chapter (seed-demo sql --copied-login,
# whose comment says what it refuses): the move copies staging's hand-made one
# into production, and the owner chose on 2026-12-18 to remove it so
# production seeds its own. A no-op when there is no such login.
# Each step stops the run when it fails. Step 1 sets the login's password to
# DEMO_PASSWORD every time, so that secret must hold App Store Connect's value.
#
# Who calls it: the "App Review seed" workflow (dispatch), and Deploy
# production's `app-review-seed` job on a run that makes an iPhone store
# build. Both run in the `production` environment, so the owner's approval of
# the run is the go.
#
# Expects, from Infisical `prod`: SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN,
# SUPABASE_DB_PASSWORD, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
# SUPABASE_ANON_KEY, APP_REVIEW_EMAIL and APP_REVIEW_PASSWORD (the login, set
# in `prod` only), which it hands seed-demo.mjs as DEMO_EMAIL and
# DEMO_PASSWORD.
# `supabase` and `psql` on PATH. APP_REVIEW_API_URL overrides the API that
# `verify` signs in through.
#
# The database is reached the way the chapter move reaches it
# (scripts/ci/link-db-url.sh): `supabase link` resolves production's session
# pooler, linked-db-url.mjs refuses any address that isn't production's, and
# psql gets the password as PGPASSWORD. Nothing here names a host. The SQL files carry the login's email,
# so they are written under a temporary directory removed on exit; psql's
# output is discarded, and on a failure the lines where Postgres quotes a row
# (DETAIL, CONTEXT) are held back, because this repository's logs are public.
#
# Unit tests (scripts/ci/__tests__/app-review-seed.test.mjs) stub `supabase`,
# `psql` and seed-demo.mjs (SEED_DEMO) and name a stand-in checkout through
# LINK_ROOT; nothing else sets either.

set -euo pipefail

REMOVE_COPIED_LOGIN=false
case "${1:-}" in
  "") ;;
  --remove-copied-login) REMOVE_COPIED_LOGIN=true ;;
  *) echo "::error::usage: app-review-seed.sh [--remove-copied-login]" >&2; exit 1 ;;
esac

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
NAMESPACE="a9900000"
API_URL="${APP_REVIEW_API_URL:-https://api.frapp.live}"
SEED_DEMO="${SEED_DEMO:-$ROOT/scripts/demo/seed-demo.mjs}"

missing=""
for name in SUPABASE_PROJECT_REF SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_URL \
  SUPABASE_SERVICE_ROLE_KEY SUPABASE_ANON_KEY APP_REVIEW_EMAIL APP_REVIEW_PASSWORD; do
  [ -n "${!name:-}" ] || missing="$missing $name"
done
if [ -n "$missing" ]; then
  echo "::error::Not set:$missing. Each comes from Infisical \`prod\` (docs/internal/environment/ENV_REFERENCE.md § App Review login)." >&2
  exit 1
fi
export DEMO_EMAIL="$APP_REVIEW_EMAIL" DEMO_PASSWORD="$APP_REVIEW_PASSWORD"
# Masked here as well as by the Infisical step, and lowercased too, the way
# seed-demo.mjs prints the address.
echo "::add-mask::$APP_REVIEW_EMAIL"
echo "::add-mask::${APP_REVIEW_EMAIL,,}"
echo "::add-mask::$APP_REVIEW_PASSWORD"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# Refuses unless the injected ref and the linked project are production's.
DB_URL="$(bash "$HERE/link-db-url.sh" production)"

export DEMO_ALLOW_PRODUCTION=true

seed() { node "$SEED_DEMO" "$1" --namespace "$NAMESPACE" "${@:2}"; }

# Runs a SQL file with psql. Output is discarded; on a failure the lines where
# Postgres quotes a row are held back.
run_psql() {
  if ! PGPASSWORD="$SUPABASE_DB_PASSWORD" PGSSLMODE=require PGCONNECT_TIMEOUT=20 PSQLRC=/dev/null \
    psql -X -q -v ON_ERROR_STOP=1 -d "$DB_URL" -f "$1" -o /dev/null 2> "$WORK/psql.log"; then
    grep -vE '^(DETAIL|CONTEXT|LINE [0-9]+):' "$WORK/psql.log" | grep -vE '^\s*\^?\s*$' >&2 || true
    rm -f "$1"
    return 1
  fi
  rm -f "$1"
}

apply_sql() {
  seed sql "$@" > "$WORK/step.sql"
  run_psql "$WORK/step.sql"
}

# Each file seed-demo writes is one transaction: exactly one `BEGIN;` line and
# one `COMMIT;` line. The dry run joins the two into one and ends it with
# ROLLBACK, so it must find exactly those.
one_transaction() {
  [ "$(grep -cx 'BEGIN;' "$1")" = 1 ] && [ "$(grep -cx 'COMMIT;' "$1")" = 1 ] || {
    echo "::error::$2 isn't one BEGIN; ... COMMIT; transaction, so the dry run can't roll it back. Nothing was changed." >&2
    return 1
  }
}

if [ "$REMOVE_COPIED_LOGIN" = true ]; then
  echo "0/7 Removing a copied App Review login the seed didn't make, with its App Review chapter"
  apply_sql --copied-login
fi
echo "1/7 Creating the login, or setting its password"
seed auth
echo "2/7 Dry run of the removal and the seed, rolled back"
seed sql --remove > "$WORK/remove.sql"
seed sql --reviewer > "$WORK/seed.sql"
one_transaction "$WORK/remove.sql" "The removal"
one_transaction "$WORK/seed.sql" "The seed"
{
  grep -vx 'COMMIT;' "$WORK/remove.sql"
  grep -vx 'BEGIN;' "$WORK/seed.sql" | sed 's/^COMMIT;$/ROLLBACK;/'
} > "$WORK/dry-run.sql"
rm -f "$WORK/remove.sql" "$WORK/seed.sql"
run_psql "$WORK/dry-run.sql"
echo "3/7 Removing the old App Review chapter's rows"
apply_sql --remove
echo "4/7 Removing its files"
seed storage --remove
echo "5/7 Seeding the chapter"
apply_sql --reviewer
echo "6/7 Uploading its files"
seed storage
echo "7/7 Signing in as the reviewer"
seed verify --reviewer --api-url "$API_URL"
