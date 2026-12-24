// Whether one of Deploy production's release alerts is open, as `app_alerts=open` or `app_alerts=none`.
//
// `validate` runs it, and `mobile-outcome`, `desktop-outcome` and `lake-outcome` read the answer:
// a run whose release jobs all succeeded has an alert to close only when one is open, and otherwise
// starts none of the three (#8841). It writes `none` only after reading the issues and finding all closed or
// absent. A read that fails writes `open`, because a job that wasn't needed costs a minute and an
// alert that never closes misleads.
//
// Env: GITHUB_TOKEN (issues: read), GITHUB_REPOSITORY, GITHUB_OUTPUT.
//
// Unit tests: scripts/ci/__tests__/app-alerts-open.test.mjs.

import { appendFileSync } from "node:fs";

import { findAlertIssuesDetailed } from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { PRODUCTION_DESKTOP_CONFIG, PRODUCTION_LAKE_CONFIG, PRODUCTION_MOBILE_CONFIG } from "./mobile-release-alert.mjs";

export async function appAlerts({ token, repo, fetchImpl = fetch }) {
  for (const { alert } of [PRODUCTION_MOBILE_CONFIG, PRODUCTION_DESKTOP_CONFIG, PRODUCTION_LAKE_CONFIG]) {
    const { issues, lookupOk } = await findAlertIssuesDetailed({ token, repo, fetchImpl, alert });
    if (!lookupOk || issues.some((issue) => issue.state !== "closed")) return "open";
  }
  return "none";
}

export async function main({ env = process.env, fetchImpl = fetch, log = console.log } = {}) {
  const token = requireEnv("GITHUB_TOKEN", { env });
  const repo = requireEnv("GITHUB_REPOSITORY", { env });
  const answer = await appAlerts({ token, repo, fetchImpl });
  log(`App alerts: ${answer}.`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `app_alerts=${answer}\n`);
}

if (isInvokedDirectly(import.meta.url)) await main();
