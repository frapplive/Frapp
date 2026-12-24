#!/usr/bin/env node
// Scheduled conformance check for production's settings: frapp-prod's Auth hook,
// redirect allow list, Auth SMTP, the Auth email templates, leaked-password
// protection and required email confirmations, and Infisical's sync into
// production.
//
// Every one is a dashboard setting no migration or deploy performs, so it can
// revert with every workflow green: the redirect allow list lost its wildcards
// until 2026-09-06, `active_chapter_id` was off after #643 shipped (#805), and
// the Infisical credential was dead for 71 days (#696, #763).
//
// SMTP is on (#1824), so an empty host FAILs: the check requires
// `Frapp <no-reply@mail.frapp.live>` at >=300/hour and FAILs a burned apex From
// (`invites@frapp.live`). The Magic Link (Supabase's name for the sign-in code
// email) and Confirm signup bodies must print the 6-digit code and make no link
// (#6134, #6136).
//
// The checks themselves are lib/conformance-checks.mjs; this file runs them,
// reports, and owns the one alert issue. A check that can't run is SKIPPED,
// shown apart from the passes, and never closes the alert. A run where nothing
// failed is still red when its alert could not be read or closed, because a
// green run would hide a P1 left open (conformanceExitCode).
//
// ── Why this job does NOT say `environment: production` ─────────────────────
// A scheduled job must never wait for a person. While `production` had required
// reviewers, a scheduled job that named it waited on them and expired without
// probing (#1435). It has none since #7341, but this job must not depend on that.
// Infisical `env-slug: "prod"` is the folder name, not that GitHub environment.
//
// ── Why the project ref is NOT `SUPABASE_PROJECT_REF` ───────────────────────
// Infisical injects that name from whichever folder the workflow asked for.
// A wrong slug there would watch another project and report it as production.
// The committed ref in `.github/environments.json` cannot make that mistake.
//
// Env inputs:
//   GITHUB_TOKEN          — required (issues: write) for the alert upsert
//   GITHUB_REPOSITORY     — required, owner/repo
//   SUPABASE_ACCESS_TOKEN — Management API token, read-only, production project only
//   INFISICAL_CLIENT_ID, INFISICAL_CLIENT_SECRET — the machine identity (the
//                           Client ID, not the identity ID: SECRETS_MANAGEMENT.md)
//   RUN_URL               — html_url of this run, for the alert body

import { appendFileSync } from "node:fs";

import {
  ALERT_LOOKUP_LABEL,
  defineAlert,
  findAlertIssuesDetailed,
  raiseAlert,
  resolveAlert,
  withAgentNote,
} from "./lib/alert-issue.mjs";
import { getEnvironment } from "./lib/environments.mjs";
import { requireEnv } from "./lib/env.mjs";
import { ghRequest } from "./lib/github.mjs";
import {
  FAIL,
  PASS,
  SKIPPED,
  checkAuthEmailCode,
  checkAuthEmailConfirm,
  checkAuthHook,
  checkAuthLeakedPassword,
  checkAuthRedirects,
  checkAuthSmtp,
  checkInfisicalSyncs,
  checkProjectStatus,
  readWorkspaceId,
  redactSecrets,
  result,
} from "./lib/conformance-checks.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { ALERT_ESCALATION } from "./lib/ops-docs.mjs";

export const PRODUCTION_SITE_URL = "https://app.frapp.live";
export const PRODUCTION_AUTH_SMTP_ADMIN_EMAIL = "no-reply@mail.frapp.live";

export const DEFAULT_CHECK_IDS = Object.freeze([
  "project-status",
  "auth-hook",
  "auth-redirects",
  "auth-smtp",
  "auth-email-code",
  "auth-leaked-password",
  "auth-email-confirm",
  "infisical-syncs",
]);

// Title is the lookup key, matched exactly, so it must stay stable.
export const ALERT = defineAlert({
  title: "Production settings have drifted",
  labels: ["area:ci", "P1"],
});

/**
 * Marker line carried in the alert issue body naming the assertions that were
 * failing when it was last raised.
 *
 * Recovery is decided against THIS list, not against a pass count. Without it,
 * an alert raised by `auth-hook` closes as "recovered" on a later run where
 * `auth-hook` merely SKIPPED (its credential vanished) and unrelated checks
 * passed — i.e. deleting a secret resolves the alert. Deliberately a visible
 * backticked line rather than an HTML comment: #800 proves HTML comments do not
 * survive round-tripping through the GitHub MCP that agents read issues with.
 */
export const FAILING_MARKER = "conformance-failing:";

/** Reads the failing-assertion ids out of an alert issue body. */
export function parseFailingIds(body) {
  const match = String(body ?? "").match(
    new RegExp(`${FAILING_MARKER}\\s*([^\`\\n]*)`),
  );
  if (!match) return [];
  return match[1]
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

// ── Reporting ───────────────────────────────────────────────────────────────

/**
 * Pure classifier. Any FAIL reds the run; SKIPPED never does.
 *
 * The third outcome is the important one. If nothing failed but nothing passed
 * either — every assertion skipped because its credential vanished — that is
 * NOT health, and it must never close an open alert. `deploy-alert.mjs` draws
 * the same line for the same reason: a run that proved nothing is not evidence
 * of recovery, and treating it as one silences a live outage. This is the
 * silent-green failure mode the whole workflow exists to end, so it would be
 * particularly bad to reintroduce it here.
 */
export function classifyConformance(results) {
  const failed = results.filter((r) => r.status === FAIL);
  const skipped = results.filter((r) => r.status === SKIPPED);
  const passed = results.filter((r) => r.status === PASS);
  let outcome = "healthy";
  if (failed.length > 0) outcome = "failed";
  else if (passed.length === 0) outcome = "inconclusive";
  return { outcome, failed, skipped, passed };
}

/**
 * May a clean-looking run close this open alert?
 *
 * Only if every assertion the alert was raised for is now actually PASSing.
 * Aggregate counts are not enough: an alert raised by `auth-hook` would
 * otherwise close on a run where `auth-hook` merely SKIPPED — its credential
 * deleted or renamed — while unrelated checks passed. Deleting a secret would
 * resolve the alert and production would go unwatched.
 *
 * An alert with no parseable marker (hand-filed, or written by an older
 * version) falls back to "close it", matching the previous behaviour rather
 * than stranding an issue nobody can clear.
 */
export function canResolveAlert({ results, failingIds }) {
  if (!failingIds || failingIds.length === 0) return true;
  const passing = new Set(
    results.filter((r) => r.status === PASS).map((r) => r.id),
  );
  // Ids the suite no longer emits at all — a check renamed or deleted since
  // the alert was raised — are not evidence of an unrecovered failure, and
  // nothing could ever mark them passing. Without this they are sticky
  // forever and the alert can never close.
  const emitted = new Set(results.map((r) => r.id));
  return failingIds.filter((id) => emitted.has(id)).every((id) => passing.has(id));
}

const ICON = { [PASS]: "✅", [FAIL]: "❌", [SKIPPED]: "⏭️" };

export function buildRunSummary({ outcome, results, runUrl }) {
  const { failed, skipped, passed } = classifyConformance(results);
  const total = results.length;
  const healthy = `**frapp-prod's settings are conformant** — ${passed.length} of ${total} assertions passed.`;
  const headline = {
    failed: `**frapp-prod's settings have drifted** — ${failed.length} of ${total} assertions failed.`,
    healthy,
    inconclusive:
      `**Inconclusive — nothing was asserted.** All ${total} assertions skipped, so this run ` +
      "proves nothing about production. Any open alert is left open deliberately.",
    "unproven-recovery":
      `**Nothing failed, but the open alert is not cleared.** ${passed.length} of ${total} ` +
      "assertions passed; the ones this alert was raised for could not be asserted, so closing it " +
      "would report a recovery nobody proved.",
  }[outcome] ?? healthy;
  const lines = [
    "## Production Auth conformance",
    "",
    headline,
    "",
    "| | Assertion | Detail |",
    "| --- | --- | --- |",
    ...results.map((r) => `| ${ICON[r.status]} ${r.status.toUpperCase()} | ${r.label} | ${r.detail} |`),
  ];
  if (skipped.length > 0) {
    lines.push(
      "",
      `⏭️ **${skipped.length} assertion(s) could not run.** A skipped check is not a passing check — ` +
        "it is reported separately on purpose, because silence is the failure mode this workflow exists to end.",
    );
  }
  if (runUrl) lines.push("", `- Run: ${runUrl}`);
  return lines.join("\n");
}

/**
 * @param previousBody the alert's existing body on a refresh, or null on create.
 *
 * The marker is the UNION of what is failing now and what the alert already
 * recorded but still cannot be shown to pass. Writing only the current failure
 * set reintroduced the very bug the marker exists to prevent, one run later:
 * an alert raised for `auth-hook` whose next run failed on something else would
 * drop `auth-hook` from the gate, and the run after that would close it while
 * the hook was still disabled. An id leaves the marker only by PASSing.
 */
export function buildAlertIssueBody({ results, runUrl, previousBody = null }) {
  const { failed } = classifyConformance(results);
  const passingNow = new Set(
    results.filter((r) => r.status === PASS).map((r) => r.id),
  );
  const carriedOver = parseFailingIds(previousBody).filter(
    (id) => !passingNow.has(id),
  );
  const markerIds = [...new Set([...failed.map((r) => r.id), ...carriedOver])];
  const lines = [
    "## Production settings have drifted",
    "",
    "This issue is **opened and closed automatically** by `.github/workflows/production-auth-conformance.yml`",
    "(`scripts/ci/production-auth-conformance.mjs`). While it is open, `frapp-prod`'s settings have drifted from the",
    "state the repository expects. It closes itself on the next clean scheduled run.",
    "",
    `Do not claim this issue as backlog work — it carries \`${ALERT_LOOKUP_LABEL}\` and tracks live state, not a`,
    "unit of work. Fix the underlying drift and it resolves on its own.",
    "",
    "### Failing assertions",
    "",
    ...(failed.length > 0
      ? failed.map((r) => `- **${r.label}** — ${r.detail}`)
      : ["_Nothing is failing right now._"]),
    "",
    ...(carriedOver.length > 0
      ? [
          "### Not yet shown to have recovered",
          "",
          "These were failing when this alert was last raised and still cannot be asserted, so the",
          "alert stays open. They are what is holding it open — not the list above.",
          "",
          ...carriedOver.map((id) => `- \`${id}\``),
          "",
        ]
      : []),
    "### Why this workflow exists",
    "",
    "Most checks in this repo run when someone pushes, so a setting changed in a dashboard is invisible to",
    "them: the Infisical credential was dead for 71 days (#696/#763), and `custom_access_token_hook` was",
    "never enabled after #643 shipped (#805). This one runs every day.",
    "",
    "### Recovery state",
    "",
    "This alert closes only when the assertions listed below pass again — not merely when nothing",
    "fails, since an assertion that stops being *runnable* would otherwise read as a recovery.",
    "",
    // Machine-readable and deliberately visible: HTML comments do not survive
    // the GitHub MCP round-trip that agents read issues through (#800).
    `\`${FAILING_MARKER} ${markerIds.join(",")}\``,
  ];
  // Only the optional trailing run link is conditional. A blanket
  // `.filter(line => line !== "")` stripped every intentional blank line and
  // collapsed the whole body into one paragraph — burying the "do not claim
  // this issue" warning that stops agents picking the alert up as backlog.
  if (runUrl) lines.push("", `- Run: ${runUrl}`);
  return lines.join("\n");
}

export function buildAlertCommentBody({ results, runUrl, reopened }) {
  const { failed } = classifyConformance(results);
  const lines = [
    reopened
      ? "**Production settings have drifted again** — reopening."
      : "**Production settings failed again.**",
    "",
    ...failed.map((r) => `- **${r.label}** — ${r.detail}`),
  ];
  if (runUrl) lines.push("", `- Run: ${runUrl}`);
  lines.push(
    "",
    "_Posted automatically by `scripts/ci/production-auth-conformance.mjs`. Closes itself on the next clean run._",
  );
  return lines.join("\n");
}

export function buildRecoveryCommentBody({ results, runUrl }) {
  const { passed, skipped } = classifyConformance(results);
  const lines = [
    "**Production settings recovered.** Closing.",
    "",
    `${passed.length} assertion(s) passed${skipped.length > 0 ? `, ${skipped.length} skipped` : ""}.`,
  ];
  if (runUrl) lines.push("", `- Run: ${runUrl}`);
  lines.push(
    "",
    "_Closed automatically by `scripts/ci/production-auth-conformance.mjs` after a clean run._",
  );
  return lines.join("\n");
}

// ── Orchestration ───────────────────────────────────────────────────────────

function defaultWriteSummary(summary) {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path) appendFileSync(path, `${summary}\n`);
}

function defaultChecks({ env, production, fetchImpl }) {
  const accessToken = env.SUPABASE_ACCESS_TOKEN;
  const projectRef = production.supabaseProjectRef;
  return [
    {
      id: "project-status",
      label: "Supabase project is ACTIVE_HEALTHY",
      run: () => checkProjectStatus({ accessToken, projectRef, fetchImpl }),
    },
    {
      id: "auth-hook",
      label: "custom_access_token_hook is enabled",
      run: () => checkAuthHook({ accessToken, projectRef, fetchImpl }),
    },
    {
      id: "auth-redirects",
      label: "Redirect allow list covers the web app's paths and the mobile scheme",
      run: () =>
        checkAuthRedirects({
          accessToken,
          projectRef,
          fetchImpl,
          expectedSiteUrl: PRODUCTION_SITE_URL,
        }),
    },
    {
      id: "auth-smtp",
      label: "Custom SMTP is Resend at no-reply@mail.frapp.live",
      run: () =>
        checkAuthSmtp({
          accessToken,
          projectRef,
          fetchImpl,
          expectedAdminEmail: PRODUCTION_AUTH_SMTP_ADMIN_EMAIL,
        }),
    },
    {
      id: "auth-email-code",
      label: "Auth emails carry a 6-digit code and no link",
      run: () => checkAuthEmailCode({ accessToken, projectRef, fetchImpl }),
    },
    {
      id: "auth-leaked-password",
      label: "Leaked-password protection is on",
      run: () => checkAuthLeakedPassword({ accessToken, projectRef, fetchImpl }),
    },
    {
      id: "auth-email-confirm",
      label: "Email confirmations are required",
      run: () => checkAuthEmailConfirm({ accessToken, projectRef, fetchImpl }),
    },
    {
      id: "infisical-syncs",
      label: "Every Infisical secret sync reports succeeded",
      run: () =>
        checkInfisicalSyncs({
          clientId: env.INFISICAL_CLIENT_ID,
          clientSecret: env.INFISICAL_CLIENT_SECRET,
          projectId: readWorkspaceId(),
          envSlug: production.infisicalEnvSlug,
          fetchImpl,
        }),
    },
  ];
}

/**
 * Runs the DEFAULT_CHECK_IDS assertions, reports, and upserts/resolves the
 * alert issue.
 *
 * Each assertion runs in its own try/catch: one provider throwing (DNS blip,
 * TLS error) must not stop the rest from reporting. A thrown assertion is a
 * FAIL, not a skip: nothing proved the property held.
 */
export async function runProductionAuthConformance({
  token,
  repo,
  env = process.env,
  // Left out, each side uses its own: the checks retry (`resilientFetch`), and
  // `ghRequest` must not be handed that one.
  fetchImpl,
  checks,
  writeSummary = defaultWriteSummary,
  logger = console,
  runUrl = env.RUN_URL ?? "",
  getEnvironmentImpl = getEnvironment,
} = {}) {
  const toRun =
    checks ??
    // The project ref and the Infisical slug come from the committed
    // environment map, never from the injected environment.
    defaultChecks({ env, production: getEnvironmentImpl("production"), fetchImpl });

  const results = [];
  for (const check of toRun) {
    const run = typeof check === "function" ? check : check.run;
    const id = typeof check === "function" ? "unknown" : check.id;
    const label = typeof check === "function" ? "assertion threw" : check.label;
    try {
      results.push(await run());
    } catch (error) {
      // undici puts the real reason (ENOTFOUND, ECONNRESET) on `cause`; the
      // message alone is just "fetch failed".
      const reason = [error?.message ?? String(error), error?.cause?.message]
        .filter(Boolean)
        .join(": ");
      results.push(result(id, label, FAIL, `assertion threw — ${redactSecrets(reason, env)}`));
    }
  }

  const { outcome, failed, skipped } = classifyConformance(results);

  for (const r of failed) logger.log?.(`::error::${r.label} — ${r.detail}`);
  for (const r of skipped) logger.log?.(`::warning::SKIPPED ${r.label} — ${r.detail}`);

  if (outcome === "failed") {
    writeSummary(buildRunSummary({ outcome, results, runUrl }));
    const alert = await raiseAlert({
      token,
      repo,
      fetchImpl,
      alert: ALERT,
      buildIssueBody: (previousBody) =>
        buildAlertIssueBody({ results, runUrl, previousBody }),
      buildCommentBody: ({ reopened }) =>
        buildAlertCommentBody({ results, runUrl, reopened }),
      // The body carries the failing-assertion marker that gates recovery, so
      // it must track the current failure set, not the first one ever seen.
      refreshBodyOnRaise: true,
    });
    logger.log?.(
      alert.action === "failed"
        ? "::error::Production conformance failed and the alert issue could not be written."
        : `[production-auth-conformance] alert issue #${alert.issueNumber} ${alert.action}`,
    );
    if (alert.bodyRefreshFailed) {
      logger.log?.(
        "::warning::Alert comment posted, but its body could not be refreshed — " +
          "the failing-assertion marker may be stale.",
      );
    }
    return { outcome, results, alert };
  }

  if (outcome === "inconclusive") {
    writeSummary(buildRunSummary({ outcome, results, runUrl }));
    logger.log?.(
      "::warning::Production conformance asserted nothing — every check skipped. " +
        "Any open alert is left open.",
    );
    return { outcome, results, alert: { action: "none", closed: [] } };
  }

  // Recovery is gated on the assertions the open alert names, not on this
  // run's pass count, so read them before deciding to close.
  const lookup = await findAlertIssuesDetailed({
    token,
    repo,
    fetchImpl,
    alert: ALERT,
  });
  const { issues: allAlerts, lookupOk } = lookup;

  // Falling through on a failed lookup would let a transient 5xx close an
  // alert whose gated assertion was never proven. "I could not read the alerts"
  // must never mean "there are none", so it reds the run (conformanceExitCode).
  if (!lookupOk) {
    writeSummary(buildRunSummary({ outcome, results, runUrl }));
    logger.log?.(PRODUCTION_ALERT_UNREAD);
    return { outcome, results, alert: { action: "unread", closed: [] } };
  }

  const openAlerts = allAlerts.filter((issue) => issue.state === "open");

  // The gate just read that nothing is open, so there is nothing to close.
  if (openAlerts.length === 0) {
    writeSummary(buildRunSummary({ outcome, results, runUrl }));
    return { outcome, results, alert: { action: "none", closed: [] } };
  }

  const failingIds = openAlerts.flatMap((issue) => parseFailingIds(issue.body));
  if (!canResolveAlert({ results, failingIds })) {
    const unresolved = failingIds.filter(
      (id) => !results.some((r) => r.id === id && r.status === PASS),
    );
    writeSummary(buildRunSummary({ outcome: "unproven-recovery", results, runUrl }));

    // Record what this run did prove. The marker only ever narrows on a failing
    // raise, so without this two gated assertions that pass on alternating days
    // would keep the alert open though each was shown healthy.
    for (const issue of openAlerts) {
      await ghRequest({
        token,
        fetchImpl,
        method: "PATCH",
        path: `/repos/${repo}/issues/${issue.number}`,
        // The lib appends the agent note to every body it writes; this is
        // the one body write outside it, so it adds the note itself.
        body: {
          body: withAgentNote(buildAlertIssueBody({ results, runUrl, previousBody: issue.body })),
        },
      });
    }
    logger.log?.(
      `::warning::Nothing failed, but ${unresolved.join(", ")} could not be asserted — ` +
        "leaving the alert open.",
    );
    return {
      outcome: "unproven-recovery",
      results,
      alert: { action: "none", closed: [] },
    };
  }

  writeSummary(buildRunSummary({ outcome, results, runUrl }));
  // The gate's own read is handed on, so the close doesn't read the same
  // pages again (#2333).
  const alert = await resolveAlert({
    token,
    repo,
    fetchImpl,
    alert: ALERT,
    buildRecoveryBody: () => buildRecoveryCommentBody({ results, runUrl }),
    lookup,
  });
  if (alert.action === "closed") {
    logger.log?.(`[production-auth-conformance] closed alert issue(s): ${alert.closed.join(", ")}`);
  } else if (alert.action === "failed") {
    logger.log?.(
      "::error::Production's settings are conformant but the alert issue could not be closed. " +
        `It is still open; if this persists, the owner closes it by hand (${ALERT_ESCALATION}).`,
    );
  }
  return { outcome, results, alert };
}

const PRODUCTION_ALERT_UNREAD =
  "::error::Production's settings are conformant, but the alert issues could not be read, " +
  "so none was closed this run. The next run reads them again.";

/**
 * The run's exit code. This script IS the check (unlike deploy-alert, a
 * watchdog over an already-red job), so a drifted environment reds the run.
 * So does a conformant run whose alert could not be read or closed: exiting 0
 * there would hide a P1 left open on a healthy environment, every day (#2627).
 * An unproven recovery and an inconclusive run leave the alert open on purpose
 * and exit 0 (frapp-internal/alerts/watchdog-schedule.mdx).
 */
export function conformanceExitCode({ outcome, alert }) {
  if (outcome === "failed") return 1;
  return alert?.action === "failed" || alert?.action === "unread" ? 1 : 0;
}

// ── CLI entry ───────────────────────────────────────────────────────────────

async function main() {
  const token = requireEnv("GITHUB_TOKEN");
  const repo = requireEnv("GITHUB_REPOSITORY");
  const code = conformanceExitCode(await runProductionAuthConformance({ token, repo }));
  if (code !== 0) process.exit(code);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`Unhandled error: ${error.stack ?? error.message}`);
    process.exit(1);
  });
}
