#!/usr/bin/env bash
# Brings up what a signed-in walk of the web app needs on a CI runner: a
# disposable local Supabase with every migration, the demo chapter with its
# president in the new look, the API, and a production build of the web app.
# Then runs one walk from `apps/web/tests/visual/` against it:
#
#   web-walk-stack.sh app-walk        every screen shows, none stalls, what is
#                                     saved is kept (#8054; ci.yml `web-app-walk`)
#   web-walk-stack.sh request-budget  what each move asks of the network
#                                     (#7604; ci.yml `web-request-budget`)
#
# Every value here is the local stack's own (`supabase status`), nothing from
# Infisical, and the web build's NEXT_PUBLIC_* values are the local anon key
# and loopback URLs, public by construction. Locally, the cloud sandbox
# already has the stack: see either spec's header for the commands.
set -euo pipefail
cd "$(dirname "$0")/../.."

# Each walk skips unless its own variable is set, so the name is checked
# before the five minutes of bringup, not after.
walk="${1:-}"
case "$walk" in
  app-walk) gate=APP_WALK ;;
  request-budget) gate=REQUEST_BUDGET ;;
  *)
    echo "::error::usage: web-walk-stack.sh <app-walk|request-budget> (got '${walk}')"
    exit 2
    ;;
esac

bash scripts/ci/supabase-start-disposable.sh

status="$(supabase status -o env \
  --override-name api.url=SUPABASE_URL \
  --override-name auth.anon_key=SUPABASE_ANON_KEY \
  --override-name auth.service_role_key=SUPABASE_SERVICE_ROLE_KEY)"
# `|| true`: a missing name is reported below, not by `set -e` with no message.
value() { printf '%s\n' "$status" | grep "^$1=" | cut -d'"' -f2 || true; }
url="$(value SUPABASE_URL)"
anon="$(value SUPABASE_ANON_KEY)"
service="$(value SUPABASE_SERVICE_ROLE_KEY)"
for name in url anon service; do
  if [ -z "${!name}" ]; then
    echo "::error::supabase status gave no ${name}; is gotrue running?"
    exit 1
  fi
done
echo "::add-mask::${service}"

# The API's file, as the cloud sandbox writes it (scripts/cloud-sandbox-up.sh);
# Stripe and the check-in secret are placeholders the routes walked never use.
cat >apps/api/.env.local <<EOF
SUPABASE_URL="${url}"
SUPABASE_ANON_KEY="${anon}"
SUPABASE_SERVICE_ROLE_KEY="${service}"
STRIPE_SECRET_KEY=sk_test_placeholder_request_budget
STRIPE_WEBHOOK_SECRET=whsec_placeholder_request_budget
STRIPE_PRICE_ID=price_placeholder_request_budget
EVENT_CHECK_IN_TOKEN_SECRET=request-budget-local-only
PORT=3001
NODE_ENV=development
EOF

db="$(docker ps --format '{{.Names}}' | grep '^supabase_db_' | head -n 1)"
DB_CONTAINER="$db" SUPABASE_URL="$url" bash scripts/demo/setup-demo.sh
# The demo president previews the new look with its notices (#6484's and the
# "new look" one, #8023) and What's new already seen.
docker exec -i "$db" psql -U postgres -d postgres -q -v ON_ERROR_STOP=1 <<'SQL'
insert into public.new_frapp_preview (user_id, switched_on, switched_at, notice_seen_at, announcement_seen_at)
values ('c0ffee00-0000-4000-8000-100000000001', true, now(), now(), now())
on conflict (user_id) do update
  set switched_on = true, switched_at = now(), notice_seen_at = now(),
    announcement_seen_at = now();
-- What's new would open over the sidebar a moment after the first page (the
-- account has seen no entry yet); a version past every entry keeps it shut.
update public.users set whats_new_seen_version = '9999-12-31#9999'
  where id = 'c0ffee00-0000-4000-8000-100000000001';
SQL

npm run build -w apps/api
(cd apps/api && node dist/main >/tmp/web-walk-api.log 2>&1 &)
for _ in $(seq 1 60); do
  curl -fsS http://127.0.0.1:3001/health >/dev/null 2>&1 && break
  sleep 2
done
curl -fsS http://127.0.0.1:3001/health >/dev/null || {
  echo "::error::the API never answered /health"
  tail -n 50 /tmp/web-walk-api.log
  exit 1
}

NEXT_PUBLIC_SUPABASE_URL="$url" \
NEXT_PUBLIC_SUPABASE_ANON_KEY="$anon" \
NEXT_PUBLIC_API_URL="http://127.0.0.1:3001" \
  npm run build -w apps/web
(cd apps/web && npx next start -p 3000 >/tmp/web-walk-web.log 2>&1 &)
for _ in $(seq 1 30); do
  curl -fsS -o /dev/null http://localhost:3000/sign-in && break
  sleep 2
done

cd apps/web
# localhost, not 127.0.0.1: the API allows the dashboard origin
# http://localhost:3000 in development (apps/api/src/interface/http/cors.options.ts).
report="$(mktemp)"
env PLAYWRIGHT_BASE_URL=http://localhost:3000 "${gate}=1" \
  PLAYWRIGHT_JSON_OUTPUT_NAME="$report" \
  npx playwright test "$walk" --trace off --reporter=list,json

# A walk that skipped (its variable renamed away, a `test.skip` left in) exits
# 0 having walked nothing, and `web-app-walk` is a required check. Playwright
# already exits 1 when it collects no tests (docs/ci-cd/quality-gates.md). A
# failed test already ended the script above (`set -e`); the report is read
# for it too, so the verdict does not rest on that one line staying as it is.
node -e '
const { stats } = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
const ran = stats.expected + stats.flaky;
if (stats.unexpected > 0) {
  console.error(`::error::${process.argv[2]}: ${stats.unexpected} test(s) failed.`);
  process.exit(1);
}
if (ran < 1 || stats.skipped > 0) {
  console.error(`::error::${process.argv[2]} ran ${ran} test(s) and skipped ${stats.skipped}: a walk that skips has checked nothing.`);
  process.exit(1);
}
' "$report" "$walk"
