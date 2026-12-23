#!/usr/bin/env bash
# Brings up the disposable local Supabase stack and runs the API's
# live-database integration suite (`npm run test:integration -w apps/api`)
# against it (#1568; a step of ci.yml's `web-app-walk`).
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

# --forceExit: a connection a spec left open must not hold a required check once
# every test has reported. The report is written before Jest exits.
jest_status=0
INTEGRATION_REQUIRE_STACK=1 \
  npm run test:integration -w apps/api -- --forceExit --json --outputFile="$report" || jest_status=$?

# A suite that skipped (a stray `it.skip`, `describe.skip`, or a spec file that
# stopped being collected) exits 0 having checked nothing. Also parse the report
# when Jest exits non-zero so GitHub Actions annotations name the failing spec.
node -e '
const fs = require("node:fs");
const path = require("node:path");
const reportPath = process.argv[1];
const expectedSuites = Number(process.argv[2]);
const jestStatus = Number(process.argv[3] ?? 0);
const raw = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, "utf8").trim() : "";
if (!raw) {
  console.error(`::error::live database tests: Jest exited ${jestStatus} without writing a JSON report (check globalSetup or stack reachability).`);
  process.exit(jestStatus || 1);
}
const report = JSON.parse(raw);
if (report.numFailedTests > 0 || report.numFailedTestSuites > 0) {
  const clean = (s) => String(s || "").replace(/\x1b\[[0-9;]*m/g, "");
  for (const r of (report.testResults || []).filter((x) => x.status === "failed").slice(0, 8)) {
    const name = path.relative(process.cwd(), r.name || "unknown");
    const firstFail = (r.assertionResults || []).find((a) => a.status === "failed");
    const detail = clean(firstFail?.failureMessages?.[0] || r.message || "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .slice(0, 3)
      .join(" | ")
      .slice(0, 300);
    console.error(`::error::${name}: ${detail || "failed"}`);
  }
  console.error(`::error::live database tests: ${report.numFailedTests} test(s) and ${report.numFailedTestSuites} suite(s) failed.`);
  process.exit(1);
}
if (report.numPendingTests > 0 || report.numTodoTests > 0) {
  console.error(`::error::live database tests: ${report.numPendingTests} pending and ${report.numTodoTests} todo test(s): a suite that skips has checked nothing.`);
  process.exit(1);
}
if (report.numTotalTestSuites < expectedSuites) {
  console.error(`::error::live database tests: ran ${report.numTotalTestSuites} suite(s), expected at least ${expectedSuites}: a suite that stopped being collected has checked nothing.`);
  process.exit(1);
}
if (jestStatus !== 0) {
  console.error(`::error::live database tests: Jest exited ${jestStatus}.`);
  process.exit(jestStatus);
}
' "$report" "$expected_suites" "$jest_status"
