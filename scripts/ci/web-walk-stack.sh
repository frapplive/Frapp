#!/usr/bin/env bash
# Brings up what a signed-in walk of the web app needs on a CI runner: a
# disposable local Supabase with every migration, the demo chapter with its
# president in the new look, the API, and a production build of the web app on
# http://localhost:3000. It leaves them running for the rest of the job, and
# web-walk.sh runs each walk against them (ci.yml `web-app-walk`).
#
# Every value here is the local stack's own (`supabase status`), nothing from
# Infisical, and the web build's NEXT_PUBLIC_* values are the local anon key
# and loopback URLs, public by construction. Locally, the cloud sandbox
# already has the stack: see either spec's header for the commands.
set -euo pipefail
cd "$(dirname "$0")/../.."

# It walks nothing: an argument here is a walk's name, meant for web-walk.sh.
if [ "$#" -gt 0 ]; then
  echo "::error::web-walk-stack.sh takes no argument (got '$*'): run it, then web-walk.sh <walk>"
  exit 2
fi

# The stack itself (Supabase, the demo chapter in the new look, the API on
# :3001) is shared with the phone's emulator proof; it sets `url` and `anon`.
# shellcheck source=demo-stack.sh
source scripts/ci/demo-stack.sh

NEXT_PUBLIC_SUPABASE_URL="$url" \
NEXT_PUBLIC_SUPABASE_ANON_KEY="$anon" \
NEXT_PUBLIC_API_URL="http://127.0.0.1:3001" \
  npm run build -w apps/web
(cd apps/web && npx next start -p 3000 >/tmp/web-walk-web.log 2>&1 &)
for _ in $(seq 1 30); do
  curl -fsS -o /dev/null http://localhost:3000/sign-in && exit 0
  sleep 2
done
echo "::error::the web app never answered on http://localhost:3000/sign-in (its log is below)"
exit 1
