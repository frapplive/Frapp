#!/usr/bin/env bash
# Brings up what the request-budget walk needs (#7604) on a CI runner: a
# disposable local Supabase with every migration, the demo chapter with its
# president in the new look, the API, and a production build of the web app.
# Then runs `apps/web/tests/visual/request-budget.spec.ts` against it.
#
# Used by ci.yml's `web-request-budget` job. Every value here is the local
# stack's own (`supabase status`), nothing from Infisical, and the web build's
# NEXT_PUBLIC_* values are the local anon key and loopback URLs, public by
# construction. Locally, the cloud sandbox already has the stack: see the
# spec's header for the two commands.
set -euo pipefail
cd "$(dirname "$0")/../.."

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
(cd apps/api && node dist/main >/tmp/request-budget-api.log 2>&1 &)
for _ in $(seq 1 60); do
  curl -fsS http://127.0.0.1:3001/health >/dev/null 2>&1 && break
  sleep 2
done
curl -fsS http://127.0.0.1:3001/health >/dev/null || {
  echo "::error::the API never answered /health"
  tail -n 50 /tmp/request-budget-api.log
  exit 1
}

NEXT_PUBLIC_SUPABASE_URL="$url" \
NEXT_PUBLIC_SUPABASE_ANON_KEY="$anon" \
NEXT_PUBLIC_API_URL="http://127.0.0.1:3001" \
  npm run build -w apps/web
(cd apps/web && npx next start -p 3000 >/tmp/request-budget-web.log 2>&1 &)
for _ in $(seq 1 30); do
  curl -fsS -o /dev/null http://localhost:3000/sign-in && break
  sleep 2
done

cd apps/web
# localhost, not 127.0.0.1: the API allows the dashboard origin
# http://localhost:3000 in development (apps/api/src/interface/http/cors.options.ts).
PLAYWRIGHT_BASE_URL=http://localhost:3000 REQUEST_BUDGET=1 \
  npx playwright test request-budget --trace off
