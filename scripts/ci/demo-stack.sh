# Sourced, not run: brings up the throwaway stack a walk of the app needs on
# a CI runner, and leaves its loopback Supabase URL and anon key in `url` and
# `anon` for the caller.
#
#   - a disposable local Supabase with every migration
#     (supabase-start-disposable.sh)
#   - the demo chapter (scripts/demo/), with its president previewing the new
#     look and What's new already seen
#   - the API built and answering on http://127.0.0.1:3001 (log:
#     /tmp/web-walk-api.log)
#
# Callers: web-walk-stack.sh (the web walks, ci.yml `web-app-walk` and
# `web-request-budget`) and mobile-emulator-proof.yml (#8066). Every value is
# the local stack's own (`supabase status`), nothing from Infisical; the anon
# key is public by construction and the service key is masked.
#
# Sourced so the caller's `set -euo pipefail` applies and `url`/`anon` stay
# shell variables, never files a later step could upload.
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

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
