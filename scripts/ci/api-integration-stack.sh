#!/usr/bin/env bash
# Brings up the disposable local Supabase stack and runs the API's
# live-database integration suite (`npm run test:integration -w apps/api`)
# against it (#1568; ci.yml `api-integration-tests`).
#
# Every value is the local stack's own (`supabase status`, read by
# disposable-stack-env.sh), nothing from Infisical; the service-role key is
# masked and exported without writing `.env.local` (`loadLocalEnv` in
# `apps/api/test/integration/stack.ts` lets exported values win).
set -euo pipefail
cd "$(dirname "$0")/../.."

shopt -s nullglob
specs=(apps/api/test/integration/*.integration-spec.ts)
shopt -u nullglob
expected_suites="${#specs[@]}"
if [ "$expected_suites" -lt 1 ]; then
  echo "::error::no apps/api/test/integration/*.integration-spec.ts files found"
  exit 1
fi

# Starts the disposable stack and sets `url`, `anon`, and `service` (masked).
# shellcheck source=disposable-stack-env.sh
source scripts/ci/disposable-stack-env.sh

export SUPABASE_URL="$url"
export SUPABASE_SERVICE_ROLE_KEY="$service"

report="$(mktemp)"
trap 'rm -f "$report"' EXIT

INTEGRATION_REQUIRE_STACK=1 \
  npm run test:integration -w apps/api -- --json --outputFile="$report"

# A suite that skipped (a stray `it.skip`, `describe.skip`, or a spec file that
# stopped being collected) exits 0 having checked nothing. A failed test already
# ended the script above (`set -e`); the report is read for it too, so the
# verdict does not rest on that one line staying as it is.
node -e '
const report = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
const expectedSuites = Number(process.argv[2]);
if (report.numFailedTests > 0 || report.numFailedTestSuites > 0) {
  console.error(`::error::api-integration-tests: ${report.numFailedTests} test(s) and ${report.numFailedTestSuites} suite(s) failed.`);
  process.exit(1);
}
if (report.numPendingTests > 0 || report.numTodoTests > 0) {
  console.error(`::error::api-integration-tests: ${report.numPendingTests} pending and ${report.numTodoTests} todo test(s): a suite that skips has checked nothing.`);
  process.exit(1);
}
if (report.numTotalTestSuites < expectedSuites) {
  console.error(`::error::api-integration-tests ran ${report.numTotalTestSuites} suite(s), expected at least ${expectedSuites}: a suite that stopped being collected has checked nothing.`);
  process.exit(1);
}
' "$report" "$expected_suites"
