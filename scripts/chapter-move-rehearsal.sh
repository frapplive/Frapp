#!/usr/bin/env bash
#
# Practise the chapter move (#7334) on the local Supabase stack, start to
# finish, without touching staging or production.
#
#   scripts/chapter-move-rehearsal.sh
#       The self-test. The demo chapter stands in for staging: seed it, sign
#       its president in, back the stack up, turn the stack into a stand-in
#       production, run the move, and prove the result. Run it after touching
#       db-restore.sh, chapter-move.mjs or chapter-move-run.mjs.
#
#   scripts/chapter-move-rehearsal.sh --backup-dir <dir>
#       The real rehearsal. <dir> is a db-backup.sh directory of STAGING (the
#       nightly offsite dump). The stack must already be at the dump's
#       migrations: the Move rehearsal workflow prepares that. Prints table
#       names and counts only, because the data is a real chapter's and the
#       Actions log is public.
#
#   ... --backup-dir <dir> --files-sample <n>
#       Also copies the first <n> files of each bucket from staging's offsite
#       Storage mirror into the stack (storage-backup-run.mjs move). It reads
#       the mirror, so it needs BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET,
#       BACKUP_S3_ACCESS_KEY_ID and BACKUP_S3_SECRET_ACCESS_KEY. Counts only.
#
# Both end the same way: the plan, the move, every table's count against the
# dump, no row left pointing at nothing, the stand-in production's own waitlist
# row still there, and one member signed in on the moved data.
#
# It REPLACES the local stack's data. Loopback only: the database URL is fixed.
# Procedure for the real thing: docs/ops/database/chapter-move.md.
set -euo pipefail

DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
BACKUP_DIR=""
FILES_SAMPLE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --backup-dir) BACKUP_DIR="${2:-}"; shift 2 ;;
    --files-sample) FILES_SAMPLE="${2:-}"; shift 2 ;;
    -h|--help)    sed -n '2,/^set -euo/p' "$0" | sed '$d;s/^# \?//'; exit 0 ;;
    *) echo "Error: unknown argument '$1'" >&2; exit 2 ;;
  esac
done
if [ -n "$FILES_SAMPLE" ]; then
  # The self-test's stand-in staging has no mirror; only a real dump's files
  # are worth sampling, and the token is checked before anything is replaced.
  [ -n "$BACKUP_DIR" ] || { echo "Error: --files-sample goes with --backup-dir." >&2; exit 2; }
  for name in BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY; do
    [ -n "${!name:-}" ] || { echo "Error: --files-sample reads the offsite mirror, and $name is not set." >&2; exit 2; }
  done
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# The repo's pinned Supabase CLI. On a developer's machine it is resolved as
# db-restore-rehearsal.sh does (scripts/lib/supabase-cli.sh). On an Actions
# runner the workflow's supabase-cli action has already put the same pin on
# PATH, and a second 200 MB install would buy nothing.
if [ "${GITHUB_ACTIONS:-}" = "true" ]; then
  supa() { supabase "$@"; }
  PINNED_CLI_PATH="$PATH"
else
  FRAPP_SUPABASE_CLI_LOG_PREFIX='[move-rehearsal]'
  # shellcheck source=scripts/lib/supabase-cli.sh
  . "$ROOT/scripts/lib/supabase-cli.sh"
  supa() { frapp_supabase "$@"; }
  PINNED_CLI_PATH="$ROOT/.cache/supabase-cli/node_modules/.bin:$PATH"
fi
supa --version >/dev/null || {
  echo "Error: the pinned Supabase CLI could not be run." >&2
  exit 1
}

# Keys for the local stack only. Read into the environment, never printed.
STATUS_ENV="$(supa status -o env 2>/dev/null)"
status_value() { printf '%s\n' "$STATUS_ENV" | sed -n "s/^$1=\"\{0,1\}\([^\"]*\)\"\{0,1\}$/\1/p" | head -1; }
SUPABASE_URL="$(status_value API_URL)"
SUPABASE_SERVICE_ROLE_KEY="$(status_value SERVICE_ROLE_KEY)"
SUPABASE_ANON_KEY="$(status_value ANON_KEY)"
[ -n "$SUPABASE_URL" ] && [ -n "$SUPABASE_SERVICE_ROLE_KEY" ] || {
  echo "Error: the local Supabase stack is not up (scripts/cloud-sandbox-up.sh, or the workflow's start step)." >&2
  exit 1
}
export SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY

sql() { psql "$DB_URL" --no-psqlrc --quiet --tuples-only --no-align --variable ON_ERROR_STOP=1 --command "$1"; }

# Production's own row, which the move must leave alone. An address at
# example.com: nothing here is a person.
MARKER="move-rehearsal-production@example.com"
plant_marker() {
  sql "INSERT INTO public.waitlist_signups (email, site_version, edit_token_hash)
       VALUES ('$MARKER', 'move-rehearsal', encode(gen_random_bytes(32), 'hex'))
       ON CONFLICT (email) DO NOTHING;"
}

if [ -z "$BACKUP_DIR" ]; then
  echo "==> Self-test: the demo chapter stands in for staging"
  bash scripts/demo/setup-demo.sh >/dev/null

  # What staging has that must NOT arrive: a sign-in session, a push token for
  # the Staging app, and a test sign-up on its waitlist.
  DEMO_EMAIL="${DEMO_EMAIL:-marcus.ellison@example.com}"
  DEMO_PASSWORD="${DEMO_PASSWORD:-DemoShowcase!2026}"
  curl --silent --show-error --fail --output /dev/null \
    --header "apikey: $SUPABASE_ANON_KEY" --header "content-type: application/json" \
    --data "{\"email\":\"$DEMO_EMAIL\",\"password\":\"$DEMO_PASSWORD\"}" \
    "$SUPABASE_URL/auth/v1/token?grant_type=password"
  sql "DELETE FROM public.waitlist_signups;
       INSERT INTO public.waitlist_signups (email, site_version, edit_token_hash)
       VALUES ('move-rehearsal-staging@example.com', 'move-rehearsal', encode(gen_random_bytes(32), 'hex'));
       INSERT INTO public.push_tokens (user_id, token)
       SELECT id, 'ExponentPushToken[move-rehearsal]' FROM public.users ORDER BY id LIMIT 1
       ON CONFLICT (token) DO NOTHING;"
  [ "$(sql 'SELECT count(*) FROM auth.sessions')" -gt 0 ] || { echo "Error: the sign-in left no session to clear." >&2; exit 1; }

  echo "==> Backing the stand-in staging up"
  # db-backup.sh writes <out-dir>/<label>/. Its output is pg_dump's warnings
  # about circular foreign keys, which the restore's replica mode answers, so
  # it is shown only when the backup fails.
  if ! PATH="$PINNED_CLI_PATH" bash scripts/db-backup.sh --db-url "$DB_URL" --out-dir "$WORK" --label staging >"$WORK/backup.log" 2>&1; then
    cat "$WORK/backup.log" >&2
    exit 1
  fi
  BACKUP_DIR="$WORK/staging"

  echo "==> Turning the stack into a stand-in production"
  # Different from the dump in ways the move has to undo: every chapter
  # renamed, and staging's test sign-up gone from the waitlist. Nothing is
  # deleted from a table other tables point at, so a run that stops half way
  # leaves a stack the next run can seed again.
  sql "SET session_replication_role = replica;
       UPDATE public.chapters SET name = 'Stand-in production chapter';
       DELETE FROM public.waitlist_signups;"
  EXPECT_CHAPTERS_RENAMED=0
  PRIVATE=""
else
  [ -f "$BACKUP_DIR/data.sql.gz" ] || { echo "Error: no data.sql.gz in $BACKUP_DIR" >&2; exit 2; }
  echo "==> Rehearsal with a real dump of staging"
  EXPECT_CHAPTERS_RENAMED=""
  # A real chapter's rows: keep Postgres from quoting one into the log.
  PRIVATE="--private-data"
fi
plant_marker

echo "==> The plan"
# The plan's table is the result's table with the target's old counts, so it
# is shown only when the plan finds a problem (the step summary has both).
if ! node scripts/chapter-move-run.mjs plan --backup-dir "$BACKUP_DIR" --db-url "$DB_URL" >"$WORK/plan.log"; then
  cat "$WORK/plan.log" >&2
  exit 1
fi

echo "==> The move"
node scripts/chapter-move-run.mjs move --backup-dir "$BACKUP_DIR" --db-url "$DB_URL" $PRIVATE

echo "==> Production's own waitlist row survived, and staging's did not arrive"
WAITLIST="$(sql "SELECT count(*) FILTER (WHERE email = '$MARKER') || '/' || count(*) FROM public.waitlist_signups")"
[ "$WAITLIST" = "1/1" ] || { echo "Error: the waitlist should hold only the stand-in production's row, but holds $WAITLIST (its row / all rows)." >&2; exit 1; }

if [ -n "$EXPECT_CHAPTERS_RENAMED" ]; then
  LEFT="$(sql "SELECT count(*) FROM public.chapters WHERE name = 'Stand-in production chapter'")"
  [ "$LEFT" = "$EXPECT_CHAPTERS_RENAMED" ] || { echo "Error: $LEFT chapter(s) still carry the stand-in production's name, so the load did not replace them." >&2; exit 1; }
fi

echo "==> A member signs in on the moved data"
node scripts/chapter-move-run.mjs signin --db-url "$DB_URL"

if [ -n "$FILES_SAMPLE" ]; then
  # SUPABASE_URL and the service role key are the stack's by now (set above),
  # and `move` refuses any target but a local stack or production.
  echo "==> A sample of the files, from staging's offsite mirror"
  AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY" \
    AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-auto}" \
    node scripts/storage-backup-run.mjs move --from-prefix storage --sample "$FILES_SAMPLE"
fi

echo "==> Move rehearsal PASSED."
