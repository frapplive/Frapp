#!/usr/bin/env bash
# Re-records the answers the phone picture check replays (#8381), from the
# real local stack with the demo chapter:
#
#   1. a local stack with the demo chapter and the API on :3001
#      (CI: `source scripts/ci/demo-stack.sh`; a laptop or the cloud sandbox:
#      the stack, then scripts/demo/setup-demo.sh and `npm run dev:api`);
#   2. bash scripts/phone-pictures/record.sh
#
# It builds the phone app for the web pointed at record-proxy.mjs, walks it
# with record-walk.mjs (the iPhone walk's steps), and writes
# apps/mobile/pictures/recordings.json. Commit that file with the change that
# needed it; the pictures that change with it are reviewed like any other.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

curl -fsS http://127.0.0.1:3001/health >/dev/null || {
  echo "record.sh: no API on :3001; bring up the local stack with the demo chapter first" >&2
  exit 1
}
# The demo member's earlier sign-ins (every recording adds one) would show
# on the phone as other devices still signed in; only this walk's should.
DB_CONTAINER="${DB_CONTAINER:-supabase_db_Frapp}"
docker exec "$DB_CONTAINER" psql -U postgres -qtc \
  "delete from auth.sessions where user_id = (select id from auth.users where email = 'marcus.ellison@example.com')" >/dev/null

anon="$(npm run -s supabase -- status -o env --override-name auth.anon_key=ANON | grep '^ANON=' | cut -d'"' -f2)"
work="$(mktemp -d)"
pids=()
trap 'for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done' EXIT

(cd apps/mobile && EXPO_PUBLIC_API_URL=http://localhost:3101 \
  EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 \
  EXPO_PUBLIC_SUPABASE_ANON_KEY="$anon" \
  EXPO_PUBLIC_WEB_SECURE_STORE=1 \
  npx expo export -p web --output-dir "$work/web" >"$work/export.log" 2>&1) || {
  tail -n 40 "$work/export.log"
  exit 1
}

node scripts/phone-pictures/serve-web.mjs "$work/web" 3002 &
pids+=($!)
# Written aside and moved into place only when the walk passes, so a failed
# walk never leaves a half recording behind.
RECORD_OUT="$work/recordings.json" node scripts/phone-pictures/record-proxy.mjs &
proxy=$!
pids+=("$proxy")
sleep 1

PICTURES_ANON_KEY="$anon" node scripts/phone-pictures/record-walk.mjs
kill -TERM "$proxy"
wait "$proxy"
mv "$work/recordings.json" apps/mobile/pictures/recordings.json
echo "record.sh: wrote apps/mobile/pictures/recordings.json"
