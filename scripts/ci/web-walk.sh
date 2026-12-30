#!/usr/bin/env bash
# Runs one walk from `apps/web/tests/visual/` against the stack that
# web-walk-stack.sh brought up earlier in the job:
#
#   web-walk.sh app-walk        every screen shows, none stalls, what is
#                               saved is kept (#8054)
#   web-walk.sh request-budget  what each move asks of the network (#7604)
#
# Both are steps of ci.yml's `web-app-walk`: the app walk can fail it, the
# budget walk is advisory.
set -euo pipefail
cd "$(dirname "$0")/../.."

# Each walk skips unless its own variable is set, so an unknown name is refused.
walk="${1:-}"
case "$walk" in
  app-walk) gate=APP_WALK ;;
  request-budget) gate=REQUEST_BUDGET ;;
  *)
    echo "::error::usage: web-walk.sh <app-walk|request-budget> (got '${walk}')"
    exit 2
    ;;
esac
# The app walk also carries the layout floors, which need a signed-in
# chapter since the flip (#6460): every page past sign-in is the new Frapp,
# whose gate draws nothing without one (`tests/visual/signed-in.ts`), and the
# check that nothing drawn moves while a page loads (#7607).
specs=("$walk")
if [ "$walk" = app-walk ]; then specs+=(responsive-floor document-fit nav-fit composer-width menu-floor holds-still settings-fit); fi

# The API answers 100 reads a minute on each route (apps/api/src/app.module.ts),
# and the app walk before this one uses that up: refused reads are asked again,
# and each counts against the move that asked. A restart starts the count over.
if [ "$walk" = request-budget ]; then bash scripts/ci/demo-api.sh; fi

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
