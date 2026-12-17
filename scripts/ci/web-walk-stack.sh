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
# The app walk also carries the layout floors, which need a signed-in
# chapter since the flip (#6460): every page past sign-in is the new Frapp,
# whose gate draws nothing without one (`tests/visual/signed-in.ts`).
specs=("$walk")
if [ "$walk" = app-walk ]; then specs+=(responsive-floor document-fit nav-fit); fi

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
  curl -fsS -o /dev/null http://localhost:3000/sign-in && break
  sleep 2
done

cd apps/web
# localhost, not 127.0.0.1: the API allows the dashboard origin
# http://localhost:3000 in development (apps/api/src/interface/http/cors.options.ts).
report="$(mktemp)"
env PLAYWRIGHT_BASE_URL=http://localhost:3000 "${gate}=1" \
  PLAYWRIGHT_JSON_OUTPUT_NAME="$report" \
  npx playwright test "${specs[@]}" --trace off --reporter=list,json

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
