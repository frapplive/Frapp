import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { ALERT_LOOKUP_LABEL } from "../lib/alert-issue.mjs";
import { FAIL, PASS, SKIPPED, readWorkspaceId } from "../lib/conformance-checks.mjs";
import { getEnvironment } from "../lib/environments.mjs";
import {
  ALERT,
  DEFAULT_CHECK_IDS,
  FAILING_MARKER,
  PRODUCTION_AUTH_SMTP_ADMIN_EMAIL,
  PRODUCTION_SITE_URL,
  buildAlertCommentBody,
  buildAlertIssueBody,
  buildRecoveryCommentBody,
  buildRunSummary,
  canResolveAlert,
  classifyConformance,
  conformanceExitCode,
  parseFailingIds,
  runProductionAuthConformance,
} from "../production-auth-conformance.mjs";
import { makeFetchMock, quiet } from "./helpers.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WORKFLOW = join(REPO_ROOT, ".github", "workflows", "production-auth-conformance.yml");
const SCRIPT = join(REPO_ROOT, "scripts", "ci", "production-auth-conformance.mjs");
const REQUIRED_CHECKS = join(REPO_ROOT, "scripts", "ci", "lib", "required-checks.mjs");

const PRODUCTION_REF = getEnvironment("production").supabaseProjectRef;
const STAGING_REF = getEnvironment("staging").supabaseProjectRef;

// Production's shape since #6136: both Auth emails carry the 6-digit code and no link.
const FRAPP_AUTH_EMAILS = {
  mailer_subjects_magic_link: "Sign in to Frapp",
  mailer_templates_magic_link_content: "<h2>Sign in to Frapp</h2><p>Your code is {{ .Token }}.</p>",
  mailer_subjects_confirmation: "Confirm your Frapp account",
  mailer_templates_confirmation_content: "<h2>Confirm your email</h2><p>Your code is {{ .Token }}.</p>",
  mailer_otp_length: 6,
};

const ENV = {
  SUPABASE_ACCESS_TOKEN: "tok",
  INFISICAL_CLIENT_ID: "client",
  INFISICAL_CLIENT_SECRET: "client-secret",
};

const HEALTHY_SYNCS = [
  { name: "gcp-api-production", syncStatus: "succeeded", environment: { slug: "prod" } },
];

const HEALTHY_AUTH = {
  hook_custom_access_token_enabled: true,
  hook_custom_access_token_uri: "pg-functions://postgres/public/custom_access_token_hook",
  site_url: PRODUCTION_SITE_URL,
  uri_allow_list: `${PRODUCTION_SITE_URL},${PRODUCTION_SITE_URL}/**,frapp://**`,
  // Production's shape since #1824: Resend SMTP at the production From.
  smtp_host: "smtp.resend.com",
  smtp_admin_email: "no-reply@mail.frapp.live",
  smtp_sender_name: "Frapp",
  rate_limit_email_sent: 300,
  smtp_pass: "must-never-appear-in-detail",
  ...FRAPP_AUTH_EMAILS,
  password_hibp_enabled: true,
  mailer_autoconfirm: false,
};

function jsonOk(body) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function jsonErr(status) {
  return {
    ok: false,
    status,
    json: async () => ({}),
    text: async () => "{}",
  };
}

function combinedFetch({
  auth = HEALTHY_AUTH,
  status = "ACTIVE_HEALTHY",
  secretSyncs = HEALTHY_SYNCS,
  githubRoutes = [],
  projectRef = PRODUCTION_REF,
} = {}) {
  const gh = makeFetchMock(githubRoutes);
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("api.supabase.com")) {
      if (u.includes(`/projects/${projectRef}/config/auth`)) return jsonOk(auth);
      if (u.includes(`/v1/projects/${projectRef}`)) return jsonOk({ status });
      return jsonErr(404);
    }
    if (u.includes("app.infisical.com")) {
      return jsonOk(u.includes("universal-auth/login") ? { accessToken: "at" } : { secretSyncs });
    }
    return gh.fetchImpl(url, init);
  };
  return { fetchImpl, calls: gh.calls };
}

function uncommented(text) {
  return text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
}

describe("identity", () => {
  it("keeps the alert's title, which is how a run finds its own issue", () => {
    assert.equal(ALERT.title, "Production settings have drifted");
  });

  it("pins the production Site URL first users actually hit", () => {
    assert.equal(PRODUCTION_SITE_URL, "https://app.frapp.live");
  });

  it("pins the production Auth SMTP From first users must not burn", () => {
    assert.equal(PRODUCTION_AUTH_SMTP_ADMIN_EMAIL, "no-reply@mail.frapp.live");
  });

  it("the committed production ref is a project ref, and not staging's", () => {
    assert.notEqual(PRODUCTION_REF, STAGING_REF);
    assert.match(PRODUCTION_REF, /^[a-z0-9]{15,20}$/);
  });

  it("names every check the daily run makes", () => {
    assert.deepEqual([...DEFAULT_CHECK_IDS], [
      "project-status",
      "auth-hook",
      "auth-redirects",
      "auth-smtp",
      "auth-email-code",
      "auth-leaked-password",
      "auth-email-confirm",
      "infisical-syncs",
    ]);
  });
});

describe("default assertions", () => {
  it("hits the committed production ref even when SUPABASE_PROJECT_REF is staging", async () => {
    const seen = [];
    const { fetchImpl } = combinedFetch({
      githubRoutes: [{ method: "GET", path: "/issues?state=all", body: [] }],
    });
    const wrapped = async (url, init) => {
      seen.push(String(url));
      return fetchImpl(url, init);
    };
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl: wrapped,
      env: { ...ENV, SUPABASE_PROJECT_REF: STAGING_REF },
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "healthy");
    assert.deepEqual(results.map((r) => r.id), [...DEFAULT_CHECK_IDS]);
    assert.equal(results.every((r) => r.status === PASS), true);
    assert.ok(seen.some((u) => u.includes(PRODUCTION_REF)));
    assert.equal(
      seen.filter((u) => u.includes("api.supabase.com") && u.includes(STAGING_REF)).length,
      0,
      "injected staging ref must not retarget the Management API calls",
    );
  });

  // Left to its default, as the workflow runs it. A single bad response would
  // otherwise file an incident against a healthy production.
  it("asks a provider again after one 502, rather than raising an alert", async (t) => {
    const { fetchImpl, calls } = combinedFetch({
      githubRoutes: [{ method: "GET", path: "/issues?state=all", body: [] }],
    });
    const failedOnce = new Set();
    t.mock.method(globalThis, "fetch", async (url, init) => {
      const key = String(url).includes("secret-syncs") ? "syncs" : /\/v1\/projects\/[^/]+$/.test(String(url)) ? "project" : null;
      if (key && !failedOnce.has(key)) {
        failedOnce.add(key);
        return jsonErr(502);
      }
      return fetchImpl(url, init);
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.deepEqual([...failedOnce].sort(), ["project", "syncs"]);
    assert.equal(outcome, "healthy", JSON.stringify(results.filter((r) => r.status !== PASS)));
    assert.ok(calls.every((c) => c.method === "GET"), "nothing was written to GitHub");
  });

  // Production SMTP is on (#1824), so a switched-off mailer is a regression.
  // It used to SKIP here and the run still read healthy (#2349).
  it("fails the run when production SMTP is switched off, and still asserts the Auth email templates", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        smtp_host: "",
        smtp_admin_email: "",
        smtp_sender_name: "",
        rate_limit_email_sent: 2,
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 908 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    assert.equal(results.some((r) => r.status === SKIPPED), false);
    const smtp = results.find((r) => r.id === "auth-smtp");
    assert.equal(smtp.status, FAIL);
    assert.match(smtp.detail, /smtp_host is empty/);
    assert.match(smtp.detail, /smtp_sender_name=Frapp and smtp_admin_email=no-reply@mail\.frapp\.live/);
    assert.doesNotMatch(smtp.detail, /must-never-appear-in-detail/);
    const emailCode = results.find((r) => r.id === "auth-email-code");
    assert.equal(emailCode.status, PASS);
  });

  it("skips rather than fails when the Management API token is missing — inconclusive, alert stays open", async () => {
    const { fetchImpl, calls } = combinedFetch({
      githubRoutes: [
        {
          method: "GET",
          path: "/issues?state=all",
          body: [
            {
              number: 900,
              state: "open",
              title: ALERT.title,
              body: "`conformance-failing: auth-hook`",
            },
          ],
        },
        { method: "PATCH", path: "/issues/900", body: {} },
      ],
    });
    const { outcome, results, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: { SUPABASE_ACCESS_TOKEN: "", SUPABASE_PROJECT_REF: PRODUCTION_REF },
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "inconclusive");
    assert.ok(results.every((r) => r.status === SKIPPED));
    assert.deepEqual(alert.closed, []);
    assert.equal(
      calls.filter((c) => c.method === "PATCH" && /"state":"closed"/.test(c.body ?? "")).length,
      0,
    );
  });

  it("fails when the hook is disabled", async () => {
    const { fetchImpl, calls } = combinedFetch({
      auth: { ...HEALTHY_AUTH, hook_custom_access_token_enabled: false },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 901 } },
      ],
    });
    const { outcome, results, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const hook = results.find((r) => r.id === "auth-hook");
    assert.equal(hook.status, FAIL);
    assert.match(hook.detail, /x-chapter-id/);
    assert.equal(alert.action, "created");
    const created = calls.find((c) => c.method === "POST" && c.url.includes("/issues"));
    assert.match(created.body, /Production settings have drifted/);
  });

  it("fails when leaked-password protection is off, and the alert names that check", async () => {
    const { fetchImpl, calls } = combinedFetch({
      auth: { ...HEALTHY_AUTH, password_hibp_enabled: false },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 902 } },
      ],
    });
    const { outcome, results, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const row = results.find((r) => r.id === "auth-leaked-password");
    assert.equal(row.status, FAIL);
    assert.match(row.detail, /password_hibp_enabled is false/);
    assert.equal(
      results.filter((r) => r.status === FAIL).map((r) => r.id).join(","),
      "auth-leaked-password",
    );
    assert.equal(alert.action, "created");
    const created = calls.find((c) => c.method === "POST" && c.url.includes("/issues"));
    // The marker is what lets the recovery run close this alert.
    assert.match(created.body, /conformance-failing: auth-leaked-password/);
  });

  it("closes a leaked-password alert once protection is back on", async () => {
    const open = {
      number: 902,
      state: "open",
      title: ALERT.title,
      body: "`conformance-failing: auth-leaked-password`",
    };
    const { fetchImpl } = combinedFetch({
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [open] },
        { method: "POST", path: "/issues/902/comments", body: {} },
        { method: "PATCH", path: "/issues/902", body: {} },
      ],
    });
    const { outcome, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "healthy");
    assert.equal(alert.action, "closed");
    assert.deepEqual(alert.closed, [902]);
  });

  it("fails when production's Infisical sync failed, and asks for the project in .infisical.json", async () => {
    const seen = [];
    const { fetchImpl } = combinedFetch({
      secretSyncs: [
        { name: "gcp-api-production", syncStatus: "failed", environment: { slug: "prod" } },
      ],
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 910 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl: async (url, init) => {
        seen.push(String(url));
        return fetchImpl(url, init);
      },
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const syncs = results.find((r) => r.id === "infisical-syncs");
    assert.equal(syncs.status, FAIL);
    assert.match(syncs.detail, /gcp-api-production=failed/);
    assert.ok(
      seen.some((u) => u.includes(`/secret-syncs?projectId=${readWorkspaceId()}`)),
      "the project comes from the committed .infisical.json, not from a secret",
    );
  });

  it("a failed sync into staging is not production drift", async () => {
    const { fetchImpl } = combinedFetch({
      secretSyncs: [
        ...HEALTHY_SYNCS,
        { name: "gcp-api-staging", syncStatus: "failed", environment: { slug: "staging" } },
      ],
      githubRoutes: [{ method: "GET", path: "/issues?state=all", body: [] }],
    });
    const { outcome } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "healthy");
  });

  it("fails when the mobile scheme is missing from the allow list", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        uri_allow_list: `${PRODUCTION_SITE_URL},${PRODUCTION_SITE_URL}/**`,
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 902 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const redirects = results.find((r) => r.id === "auth-redirects");
    assert.equal(redirects.status, FAIL);
    assert.match(redirects.detail, /frapp:\/\/\*\*/);
  });

  it("fails when site_url is the staging origin even if staging wildcards are present", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        site_url: "https://app.staging.frapp.live",
        uri_allow_list:
          "https://app.staging.frapp.live,https://app.staging.frapp.live/**,frapp://**",
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 903 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const redirects = results.find((r) => r.id === "auth-redirects");
    assert.equal(redirects.status, FAIL);
    assert.match(redirects.detail, /app\.staging\.frapp\.live/);
    assert.match(redirects.detail, /app\.frapp\.live/);
  });

  it("fails the run when production SMTP is on with the burned apex From", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        smtp_host: "smtp.resend.com",
        smtp_admin_email: "invites@frapp.live",
        smtp_sender_name: "Frapp",
        rate_limit_email_sent: 300,
        ...FRAPP_AUTH_EMAILS,
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 904 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const smtp = results.find((r) => r.id === "auth-smtp");
    assert.equal(smtp.status, FAIL);
    assert.match(smtp.detail, /invites@frapp\.live/);
    assert.match(smtp.detail, /no-reply@mail\.frapp\.live/);
    assert.doesNotMatch(smtp.detail, /must-never-appear-in-detail/);
  });

  it("fails the run when production SMTP uses the staging From", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        smtp_host: "smtp.resend.com",
        smtp_admin_email: "no-reply@mail.staging.frapp.live",
        smtp_sender_name: "Frapp",
        rate_limit_email_sent: 300,
        ...FRAPP_AUTH_EMAILS,
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 905 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const smtp = results.find((r) => r.id === "auth-smtp");
    assert.equal(smtp.status, FAIL);
    assert.match(smtp.detail, /mail\.staging\.frapp\.live/);
    assert.match(smtp.detail, /no-reply@mail\.frapp\.live/);
  });

  it("fails the run when production SMTP is on with a leftover Signet sender", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        smtp_host: "smtp.resend.com",
        smtp_admin_email: "no-reply@mail.frapp.live",
        smtp_sender_name: "Signet",
        rate_limit_email_sent: 300,
        ...FRAPP_AUTH_EMAILS,
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 1946 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const smtp = results.find((r) => r.id === "auth-smtp");
    assert.equal(smtp.status, FAIL);
    assert.match(smtp.detail, /smtp_sender_name is "Signet"/);
    assert.match(smtp.detail, /Frapp/);
    assert.doesNotMatch(smtp.detail, /must-never-appear-in-detail/);
  });

  it("passes auth-smtp when production SMTP is Resend, mail.frapp.live, Frapp sender, and 300/hour", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        smtp_host: "smtp.resend.com",
        smtp_admin_email: "no-reply@mail.frapp.live",
        smtp_sender_name: "Frapp",
        rate_limit_email_sent: 300,
        ...FRAPP_AUTH_EMAILS,
      },
      githubRoutes: [{ method: "GET", path: "/issues?state=all", body: [] }],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "healthy");
    const smtp = results.find((r) => r.id === "auth-smtp");
    assert.equal(smtp.status, PASS);
    assert.match(smtp.detail, /no-reply@mail\.frapp\.live/);
    assert.match(smtp.detail, /300\/hour/);
    assert.doesNotMatch(smtp.detail, /must-never-appear-in-detail/);
    assert.equal(results.every((r) => r.status === PASS), true);
  });

  it("fails when production SMTP is on but still at the hosted 2/hour cap", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        smtp_host: "smtp.resend.com",
        smtp_admin_email: "no-reply@mail.frapp.live",
        smtp_sender_name: "Frapp",
        rate_limit_email_sent: 2,
        ...FRAPP_AUTH_EMAILS,
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 906 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const smtp = results.find((r) => r.id === "auth-smtp");
    assert.equal(smtp.status, FAIL);
    assert.match(smtp.detail, /2\/hour/);
  });

  it("fails the run when production SMTP is on with a leftover Signet inbox title", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        smtp_host: "smtp.resend.com",
        smtp_admin_email: "no-reply@mail.frapp.live",
        rate_limit_email_sent: 300,
        ...FRAPP_AUTH_EMAILS,
        mailer_subjects_invite: "Join Signet",
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 1948 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const emailCode = results.find((r) => r.id === "auth-email-code");
    assert.equal(emailCode.status, FAIL);
    assert.match(emailCode.detail, /mailer_subjects_invite/);
    assert.match(emailCode.detail, /Signet/);
    assert.doesNotMatch(emailCode.detail, /Join Signet/);
    assert.doesNotMatch(emailCode.detail, /must-never-appear-in-detail/);
  });

  // What production was on 2026-12-18: healthy templates, an 8-digit code,
  // and apps whose boxes take 6.
  it("fails the run when production's emailed code has 8 digits", async () => {
    const { fetchImpl } = combinedFetch({
      auth: { ...HEALTHY_AUTH, ...FRAPP_AUTH_EMAILS, mailer_otp_length: 8 },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 908 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const emailCode = results.find((r) => r.id === "auth-email-code");
    assert.equal(emailCode.status, FAIL);
    assert.match(emailCode.detail, /mailer_otp_length is 8/);
    assert.match(emailCode.detail, /Email OTP Length/);
  });

  it("fails the run when production SMTP is on but the sign-in code email still links ConfirmationURL", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        smtp_host: "smtp.resend.com",
        smtp_admin_email: "no-reply@mail.frapp.live",
        smtp_sender_name: "Frapp",
        rate_limit_email_sent: 300,
        // Frapp subject so this FAIL is the leftover ConfirmationURL href,
        // not the hosted "Your Magic Link" subject failing first.
        ...FRAPP_AUTH_EMAILS,
        mailer_templates_magic_link_content: '<p>{{ .Token }}</p><a href="{{ .ConfirmationURL }}">Log In</a>',
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 907 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const emailCode = results.find((r) => r.id === "auth-email-code");
    assert.equal(emailCode.status, FAIL);
    assert.match(emailCode.detail, /still makes a link/);
    assert.doesNotMatch(emailCode.detail, /must-never-appear-in-detail/);
    const smtp = results.find((r) => r.id === "auth-smtp");
    assert.equal(smtp.status, PASS);
  });

  it("fails auth-email-code when production's template keeps a token_hash link beside the code (#6136)", async () => {
    const { fetchImpl } = combinedFetch({
      auth: {
        ...HEALTHY_AUTH,
        smtp_host: "smtp.resend.com",
        smtp_admin_email: "no-reply@mail.frapp.live",
        smtp_sender_name: "Frapp",
        rate_limit_email_sent: 300,
        ...FRAPP_AUTH_EMAILS,
        mailer_templates_magic_link_content:
          '<p>Your code is {{ .Token }}.</p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=magiclink">Sign in to Frapp</a>',
      },
      githubRoutes: [
        { method: "GET", path: "/issues?state=all", body: [] },
        { method: "POST", path: "/issues", body: { number: 909 } },
      ],
    });
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      env: ENV,
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    const emailCode = results.find((r) => r.id === "auth-email-code");
    assert.equal(emailCode.status, FAIL);
    assert.match(emailCode.detail, /still makes a link/);
    assert.doesNotMatch(emailCode.detail, /RedirectTo/);
    assert.doesNotMatch(emailCode.detail, /must-never-appear-in-detail/);
  });
});

describe("alert wording", () => {
  it("the alert body names production and keeps the failing marker", () => {
    const body = buildAlertIssueBody({
      results: [{ id: "auth-hook", status: FAIL, label: "hook", detail: "disabled" }],
      runUrl: "",
    });
    assert.match(body, /Production settings have drifted/);
    assert.match(body, /production-auth-conformance/);
    assert.match(body, /frapp-prod/);
    assert.match(body, /conformance-failing:\s*auth-hook/);
    assert.doesNotMatch(body, /smtp_pass/);
  });

  it("the summary, comments and recovery name production", () => {
    const results = [{ id: "auth-hook", status: FAIL, label: "hook", detail: "disabled" }];
    const passing = [{ id: "auth-hook", status: PASS, label: "hook", detail: "enabled" }];
    const summary = buildRunSummary({ outcome: "failed", results, runUrl: "" });
    const comment = buildAlertCommentBody({ results, runUrl: "", reopened: true });
    const failedAgain = buildAlertCommentBody({ results, runUrl: "", reopened: false });
    const recovery = buildRecoveryCommentBody({ results: passing, runUrl: "" });
    const inconclusive = buildRunSummary({
      outcome: "inconclusive",
      results: [{ id: "auth-smtp", status: SKIPPED, label: "smtp", detail: "unset" }],
      runUrl: "",
    });

    assert.match(summary, /## Production Auth conformance/);
    assert.match(summary, /frapp-prod's settings have drifted/);
    assert.match(comment, /Production settings have drifted again/);
    assert.match(failedAgain, /Production settings failed again/);
    assert.match(recovery, /Production settings recovered/);
    assert.match(inconclusive, /proves nothing about production/);
  });
});

describe("reporting and recovery", () => {
  // ── Classification and reporting ────────────────────────────────────────────

  it("skipped assertions never turn the run red", () => {
    const { outcome, skipped, passed } = classifyConformance([
      { status: PASS },
      { status: SKIPPED },
      { status: SKIPPED },
    ]);
    assert.equal(outcome, "healthy");
    assert.equal(skipped.length, 2);
    assert.equal(passed.length, 1);
  });

  it("all-skipped is inconclusive, never healthy", () => {
    const { outcome } = classifyConformance([{ status: SKIPPED }, { status: SKIPPED }]);
    assert.equal(outcome, "inconclusive");
  });

  it("one failure reds the run regardless of how many passed", () => {
    const { outcome, failed } = classifyConformance([
      { status: PASS },
      { status: PASS },
      { status: FAIL },
    ]);
    assert.equal(outcome, "failed");
    assert.equal(failed.length, 1);
  });

  it("the summary never folds a skipped assertion into the pass count", () => {
    const summary = buildRunSummary({
      outcome: "healthy",
      results: [
        { status: PASS, label: "a", detail: "" },
        { status: SKIPPED, label: "b", detail: "no credential" },
      ],
      runUrl: "",
    });
    assert.match(summary, /1 of 2 assertions passed/);
    assert.match(summary, /SKIPPED/);
    assert.match(summary, /A skipped check is not a passing check/);
  });

  it("the alert body lists only the failing assertions and warns off claiming it", () => {
    const body = buildAlertIssueBody({
      results: [
        { status: PASS, label: "healthy thing", detail: "" },
        { status: FAIL, label: "auth hook", detail: "disabled" },
      ],
      runUrl: "https://example/run",
    });
    assert.match(body, /auth hook/);
    assert.doesNotMatch(body, /healthy thing/);
    assert.ok(body.includes(`carries \`${ALERT_LOOKUP_LABEL}\``));
  });

  // ── Orchestration ───────────────────────────────────────────────────────────

  it("a failing run writes the summary, annotates as an error, and raises the alert", async () => {
    const { fetchImpl, calls } = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [] },
      { method: "POST", path: "/issues", body: { number: 900 } },
    ]);
    let summary = "";
    const { outcome, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [async () => ({ id: "x", label: "auth hook", status: FAIL, detail: "disabled" })],
      writeSummary: (s) => { summary = s; },
      logger: quiet,
    });

    assert.equal(outcome, "failed");
    assert.equal(alert.action, "created");
    assert.match(summary, /have drifted/);
    const created = calls.find((c) => c.method === "POST" && c.url.includes("/issues"));
    assert.match(created.body, new RegExp(ALERT.title.slice(0, 20)));
  });

  it("a clean run closes an open alert", async () => {
    const { fetchImpl } = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 900, state: "open", title: ALERT.title }],
      },
      { method: "POST", path: "/comments", body: {} },
      { method: "PATCH", path: "/issues/900", body: {} },
    ]);
    const { outcome, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [async () => ({ id: "x", label: "ok", status: PASS, detail: "" })],
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "healthy");
    assert.deepEqual(alert.closed, [900]);
  });

  it("an all-skipped run does NOT close an open alert by counting as healthy", async () => {
    // Guards the subtle version of the bug this workflow exists to prevent: if
    // every credential vanished, the run must not read as a recovery.
    const { fetchImpl } = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 900, state: "open", title: ALERT.title }],
      },
      { method: "POST", path: "/comments", body: {} },
      { method: "PATCH", path: "/issues/900", body: {} },
    ]);
    let summary = "";
    const { outcome, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [async () => ({ id: "x", label: "ok", status: SKIPPED, detail: "no credential" })],
      writeSummary: (s) => { summary = s; },
      logger: quiet,
    });
    assert.equal(outcome, "inconclusive");
    assert.deepEqual(alert.closed, []);
    assert.match(summary, /Inconclusive — nothing was asserted/);
    assert.match(summary, /left open deliberately/);
  });

  it("an inconclusive run issues no PATCH — the open alert is untouched", async () => {
    const { fetchImpl, calls } = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 900, state: "open", title: ALERT.title }],
      },
      { method: "PATCH", path: "/issues/900", body: {} },
    ]);
    await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [async () => ({ id: "x", label: "ok", status: SKIPPED, detail: "no credential" })],
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(calls.filter((c) => c.method === "PATCH").length, 0);
  });

  it("a partially-skipped run with at least one real pass still resolves", async () => {
    // Some checks assert, one skips: that must still count as evidence of health.
    const { fetchImpl } = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 900, state: "open", title: ALERT.title }],
      },
      { method: "POST", path: "/comments", body: {} },
      { method: "PATCH", path: "/issues/900", body: {} },
    ]);
    const { outcome, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [
        async () => ({ id: "a", label: "asserted", status: PASS, detail: "" }),
        async () => ({ id: "b", label: "skipped", status: SKIPPED, detail: "no credential" }),
      ],
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "healthy");
    assert.deepEqual(alert.closed, [900]);
  });

  it("one assertion throwing is a failure, and the others still report", async () => {
    const { fetchImpl } = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [] },
      { method: "POST", path: "/issues", body: { number: 901 } },
    ]);
    const { outcome, results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [
        async () => { throw new Error("DNS blew up"); },
        async () => ({ id: "y", label: "still ran", status: PASS, detail: "" }),
      ],
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "failed");
    assert.equal(results.length, 2);
    assert.equal(results[1].status, PASS);
    assert.match(results[0].detail, /DNS blew up/);
  });

  // ── Failing-assertion marker and gated recovery ─────────────────────────────

  it("parseFailingIds round-trips the marker the alert body writes", () => {
    const body = buildAlertIssueBody({
      results: [
        { id: "auth-hook", status: FAIL, label: "hook", detail: "disabled" },
        { id: "project-status", status: FAIL, label: "status", detail: "paused" },
        { id: "infisical-syncs", status: PASS, label: "syncs", detail: "" },
      ],
      runUrl: "",
    });
    assert.match(body, new RegExp(FAILING_MARKER));
    assert.deepEqual(parseFailingIds(body), ["auth-hook", "project-status"]);
  });

  it("parseFailingIds returns [] for a body with no marker", () => {
    assert.deepEqual(parseFailingIds("a hand-filed issue"), []);
    assert.deepEqual(parseFailingIds(undefined), []);
  });

  it("canResolveAlert requires the previously-failing assertions to PASS, not merely not-fail", () => {
    const results = [
      { id: "auth-hook", status: SKIPPED },
      { id: "project-status", status: PASS },
    ];
    assert.equal(canResolveAlert({ results, failingIds: ["auth-hook"] }), false);
    assert.equal(canResolveAlert({ results, failingIds: ["project-status"] }), true);
    // No marker (hand-filed or older version) → do not strand the issue.
    assert.equal(canResolveAlert({ results, failingIds: [] }), true);
  });

  it("a run where the alert's failing check merely SKIPPED does not close it", async () => {
    // The headline regression: deleting a secret must not resolve an alert.
    const openAlert = {
      number: 900,
      state: "open",
      title: ALERT.title,
      body: `\`${FAILING_MARKER} auth-smtp\``,
    };
    const { fetchImpl, calls } = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [openAlert] },
      { method: "POST", path: "/comments", body: {} },
      { method: "PATCH", path: "/issues/900", body: {} },
    ]);
    let summary = "";
    const { outcome, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [
        async () => ({ id: "project-status", label: "status", status: PASS, detail: "" }),
        async () => ({ id: "auth-smtp", label: "smtp", status: SKIPPED, detail: "credential gone" }),
      ],
      writeSummary: (s) => { summary = s; },
      logger: quiet,
    });
    assert.equal(outcome, "unproven-recovery");
    assert.deepEqual(alert.closed, []);
    // A body refresh IS expected here — it records what this run proved so the
    // marker narrows. What must not happen is a close.
    const closes = calls.filter(
      (c) => c.method === "PATCH" && /"state":"closed"/.test(c.body ?? ""),
    );
    assert.equal(closes.length, 0, "must not close the issue");
    assert.match(summary, /not cleared/);
  });

  it("a run where the alert's failing check now PASSES does close it", async () => {
    const openAlert = {
      number: 900,
      state: "open",
      title: ALERT.title,
      body: `\`${FAILING_MARKER} auth-smtp\``,
    };
    const { fetchImpl } = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [openAlert] },
      { method: "POST", path: "/comments", body: {} },
      { method: "PATCH", path: "/issues/900", body: {} },
    ]);
    const { outcome, alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [
        async () => ({ id: "auth-smtp", label: "smtp", status: PASS, detail: "" }),
        async () => ({ id: "infisical-syncs", label: "syncs", status: SKIPPED, detail: "credential gone" }),
      ],
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(outcome, "healthy");
    assert.deepEqual(alert.closed, [900]);
  });

  // ── Alert body rendering ────────────────────────────────────────────────────

  it("the alert issue body keeps its paragraph breaks", () => {
    const body = buildAlertIssueBody({
      results: [{ id: "auth-hook", status: FAIL, label: "hook", detail: "disabled" }],
      runUrl: "",
    });
    assert.match(body, /\n\n/, "blank lines must survive — they are the markdown paragraph breaks");
    // The load-bearing warning must start its own paragraph, not be swallowed.
    assert.match(body, /\n\nDo not claim this issue as backlog work/);
  });

  it("the comment builders render the failing assertions and distinguish a reopen", () => {
    const results = [{ id: "auth-hook", status: FAIL, label: "hook", detail: "disabled" }];
    assert.match(buildAlertCommentBody({ results, runUrl: "", reopened: true }), /reopening/);
    assert.match(buildAlertCommentBody({ results, runUrl: "", reopened: false }), /failed again/);
    assert.match(buildAlertCommentBody({ results, runUrl: "", reopened: false }), /hook/);
    assert.match(
      buildRecoveryCommentBody({ results: [{ id: "a", status: PASS }], runUrl: "" }),
      /recovered/i,
    );
  });

  // ── Thrown assertions ───────────────────────────────────────────────────────

  it("a thrown assertion names which check threw and surfaces error.cause", async () => {
    const { fetchImpl } = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [] },
      { method: "POST", path: "/issues", body: { number: 901 } },
    ]);
    const { results } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [
        {
          id: "infisical-syncs",
          label: "Every Infisical secret sync reports succeeded",
          run: async () => {
            throw new TypeError("fetch failed", {
              cause: new Error("getaddrinfo ENOTFOUND app.infisical.com"),
            });
          },
        },
      ],
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(results[0].status, FAIL);
    assert.equal(results[0].id, "infisical-syncs", "the failing check must be identifiable");
    assert.match(results[0].label, /Infisical/);
    assert.match(results[0].detail, /ENOTFOUND/, "error.cause carries the real reason");
  });

  // ── The recovery gate's second half: keeping the marker current ──────────────
  // Verified by mutation during review: with `refreshBodyOnRaise: true` deleted
  // from the raise call, the whole suite stayed green while the gate silently
  // reverted to the bug it was added to fix. These tests fail if it is removed.

  it("re-raising onto an open alert refreshes its body, and the marker accumulates", async () => {
    const openAlert = {
      number: 900,
      state: "open",
      title: ALERT.title,
      body: `\`${FAILING_MARKER} auth-hook\``,
    };
    const { fetchImpl, calls } = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [openAlert] },
      { method: "PATCH", path: "/issues/900", body: {} },
      { method: "POST", path: "/comments", body: {} },
    ]);
    await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [
        // A different check fails today; auth-hook can no longer be asserted.
        async () => ({ id: "infisical-syncs", label: "syncs", status: FAIL, detail: "broken" }),
        async () => ({ id: "auth-hook", label: "hook", status: SKIPPED, detail: "credential gone" }),
      ],
      writeSummary: () => {},
      logger: quiet,
    });

    const patch = calls.find((c) => c.method === "PATCH");
    assert.ok(patch, "an open alert's body must be refreshed so the marker tracks current state");
    const ids = parseFailingIds(JSON.parse(patch.body).body);
    assert.ok(ids.includes("infisical-syncs"), "today's failure joins the marker");
    assert.ok(
      ids.includes("auth-hook"),
      "yesterday's unresolved failure must NOT be dropped — it only leaves the marker by PASSing",
    );
  });

  it("an id leaves the marker only by passing", () => {
    const previousBody = `\`${FAILING_MARKER} auth-hook,project-status\``;
    const body = buildAlertIssueBody({
      results: [
        { id: "auth-hook", status: PASS, label: "hook", detail: "" },
        { id: "project-status", status: SKIPPED, label: "status", detail: "no credential" },
        { id: "infisical-syncs", status: FAIL, label: "syncs", detail: "broken" },
      ],
      runUrl: "",
      previousBody,
    });
    assert.deepEqual(
      parseFailingIds(body).sort(),
      ["infisical-syncs", "project-status"],
      "auth-hook passed so it drops; project-status only skipped so it stays",
    );
  });

  it("the three-day regression the marker exists to prevent", async () => {
    // Day 1 auth-hook fails. Day 2 a different check fails while auth-hook is
    // unassertable. Day 3 that other check recovers, auth-hook still unassertable.
    // Day 3 must NOT close the alert.
    const day1 = buildAlertIssueBody({
      results: [{ id: "auth-hook", status: FAIL, label: "hook", detail: "disabled" }],
      runUrl: "",
      previousBody: null,
    });
    const day2 = buildAlertIssueBody({
      results: [
        { id: "auth-hook", status: SKIPPED, label: "hook", detail: "credential gone" },
        { id: "infisical-syncs", status: FAIL, label: "syncs", detail: "broken" },
      ],
      runUrl: "",
      previousBody: day1,
    });
    const day3Results = [
      { id: "auth-hook", status: SKIPPED, label: "hook", detail: "credential gone" },
      { id: "infisical-syncs", status: PASS, label: "syncs", detail: "" },
    ];
    assert.equal(
      canResolveAlert({ results: day3Results, failingIds: parseFailingIds(day2) }),
      false,
      "the hook may still be disabled; nothing has shown otherwise",
    );
  });

  it("a failed body refresh does not suppress the failure comment", async () => {
    const { fetchImpl, calls } = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 900, state: "open", title: ALERT.title, body: "" }],
      },
      { method: "PATCH", path: "/issues/900", status: 502, body: {} },
      { method: "POST", path: "/comments", body: {} },
    ]);
    const { alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [async () => ({ id: "auth-hook", label: "hook", status: FAIL, detail: "disabled" })],
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(alert.action, "commented", "the alert is already open; a cosmetic refresh failing must not abort");
    assert.equal(alert.bodyRefreshFailed, true, "but it must be surfaced");
    assert.ok(calls.some((c) => c.url.includes("/comments")), "today's failure must still be recorded");
  });

  // ── Round-3: the alert must not become permanently unclosable ────────────────
  // Three sequences, each proven by simulation during review to strand the P1
  // open forever on a healthy production. An alert that can never clear is the
  // alert-fatigue failure this file's own rationale calls the worst outcome.

  it("a reopen starts from a clean marker — a close is proof the old one recovered", async () => {
    // d1 auth-smtp fails -> alert opens, marker [auth-smtp].
    // d2 all pass -> closed. The CLOSED body still carries the old marker.
    // d3 the credential that check reads is removed.
    // d4 auth-hook fails -> reopen. The stale auth-smtp must NOT come back,
    //    or it can never be cleared and the alert is stuck forever.
    const closedBody = buildAlertIssueBody({
      results: [{ id: "auth-smtp", status: FAIL, label: "smtp", detail: "broken" }],
      runUrl: "",
      previousBody: null,
    });
    const { fetchImpl, calls } = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 901, state: "closed", title: ALERT.title, body: closedBody }],
      },
      { method: "PATCH", path: "/issues/901", body: {} },
      { method: "POST", path: "/comments", body: {} },
    ]);
    await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [
        async () => ({ id: "auth-hook", label: "hook", status: FAIL, detail: "disabled" }),
        async () => ({ id: "auth-smtp", label: "smtp", status: SKIPPED, detail: "not provisioned" }),
      ],
      writeSummary: () => {},
      logger: quiet,
    });
    const patch = calls.find((c) => c.method === "PATCH");
    const ids = parseFailingIds(JSON.parse(patch.body).body);
    assert.deepEqual(ids, ["auth-hook"], "the settled incident's marker must not be resurrected");
  });

  it("a marker id the suite no longer emits cannot strand the alert", () => {
    // A check renamed or deleted after the alert was raised can never be marked
    // passing, so requiring it would keep the alert open forever.
    const results = [{ id: "project-status", status: PASS }];
    assert.equal(
      canResolveAlert({ results, failingIds: ["legacy-check"] }),
      true,
      "an id the suite no longer runs is not evidence of an unrecovered failure",
    );
    assert.equal(
      canResolveAlert({ results, failingIds: ["legacy-check", "project-status"] }),
      true,
    );
  });

  it("unproven-recovery records what it proved, so alternating passes converge", async () => {
    // d1: A and B both fail -> marker [A,B].
    // d2: A passes, B skipped -> unproven-recovery. A's proof must be kept.
    // d3: A skipped, B passes -> the marker should now be empty and it closes.
    // Without recording d2's proof the marker stays [A,B] forever.
    const day1 = buildAlertIssueBody({
      results: [
        { id: "a", status: FAIL, label: "A", detail: "x" },
        { id: "b", status: FAIL, label: "B", detail: "y" },
      ],
      runUrl: "",
      previousBody: null,
    });
    assert.deepEqual(parseFailingIds(day1).sort(), ["a", "b"]);

    // Day 2 through the real orchestrator.
    const d2 = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 902, state: "open", title: ALERT.title, body: day1 }],
      },
      { method: "PATCH", path: "/issues/902", body: {} },
      { method: "POST", path: "/comments", body: {} },
    ]);
    const r2 = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl: d2.fetchImpl,
      checks: [
        async () => ({ id: "a", label: "A", status: PASS, detail: "" }),
        async () => ({ id: "b", label: "B", status: SKIPPED, detail: "cannot assert" }),
      ],
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(r2.outcome, "unproven-recovery");
    const day2 = JSON.parse(d2.calls.find((c) => c.method === "PATCH").body).body;
    assert.deepEqual(parseFailingIds(day2), ["b"], "A was proven passing and must drop out");

    // Day 3: B passes, A can no longer be asserted. Marker is [b], b passes -> close.
    const d3 = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 902, state: "open", title: ALERT.title, body: day2 }],
      },
      { method: "POST", path: "/comments", body: {} },
      { method: "PATCH", path: "/issues/902", body: {} },
    ]);
    const r3 = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl: d3.fetchImpl,
      checks: [
        async () => ({ id: "a", label: "A", status: SKIPPED, detail: "cannot assert" }),
        async () => ({ id: "b", label: "B", status: PASS, detail: "" }),
      ],
      writeSummary: () => {},
      logger: quiet,
    });
    assert.equal(r3.outcome, "healthy");
    assert.deepEqual(r3.alert.closed, [902], "each was proven in turn; the alert must converge");
  });

  it("the alert body names what is actually holding it open", () => {
    const previousBody = `\`${FAILING_MARKER} auth-smtp\``;
    const body = buildAlertIssueBody({
      results: [
        { id: "auth-hook", status: FAIL, label: "hook", detail: "disabled" },
        { id: "auth-smtp", status: SKIPPED, label: "smtp", detail: "not provisioned" },
      ],
      runUrl: "",
      previousBody,
    });
    assert.match(body, /Not yet shown to have recovered/);
    assert.match(body, /auth-smtp/);
  });

  it("a failed alert lookup never closes an alert — unreadable is not the same as absent", async () => {
    // Proven during review by faulting exactly this one GET: the gate saw an
    // empty list, fell through, and resolveAlert's own lookup (succeeding
    // moments later) closed an alert whose gated assertion was never proven.
    // Because that assertion is SKIPPED rather than FAIL, no later run reopens
    // it — a permanent silent green.
    let firstLookup = true;
    const patches = [];
    const fetchImpl = async (url, init = {}) => {
      const method = init.method ?? "GET";
      if (method === "GET" && String(url).includes("/issues?state=all")) {
        if (firstLookup) {
          firstLookup = false;
          return { ok: false, status: 500, text: async () => "{}" };
        }
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify([
              {
                number: 100,
                state: "open",
                title: ALERT.title,
                body: `\`${FAILING_MARKER} auth-hook\``,
              },
            ]),
        };
      }
      if (method === "PATCH") patches.push(init.body);
      return { ok: true, status: 200, text: async () => "{}" };
    };

    const { alert } = await runProductionAuthConformance({
      token: "t",
      repo: "o/r",
      fetchImpl,
      checks: [
        async () => ({ id: "project-status", label: "status", status: PASS, detail: "" }),
        async () => ({ id: "auth-hook", label: "hook", status: SKIPPED, detail: "credential gone" }),
      ],
      writeSummary: () => {},
      logger: quiet,
    });

    assert.deepEqual(alert, { action: "unread", closed: [] }, "an unreadable lookup must not close anything");
    assert.equal(
      patches.filter((b) => /"state":"closed"/.test(b ?? "")).length,
      0,
      "no close may be issued when the alert state could not be read",
    );
  });

  // ── A conformant run whose alert can't be read or closed is red (#2627) ─────

  /** A fetch whose Nth `/issues?state=all` GET answers `lookups[N]` (a body, or a status). */
  function issueLookups(lookups, { closeStatus = 200 } = {}) {
    let n = 0;
    const writes = [];
    const fetchImpl = async (url, init = {}) => {
      const method = init.method ?? "GET";
      if (method === "GET" && String(url).includes("/issues?state=all")) {
        const next = lookups[Math.min(n, lookups.length - 1)];
        n += 1;
        return typeof next === "number"
          ? { ok: false, status: next, text: async () => "{}" }
          : { ok: true, status: 200, text: async () => JSON.stringify(next) };
      }
      writes.push({ method, url: String(url), body: init.body ?? "" });
      const status = method === "PATCH" ? closeStatus : 200;
      return { ok: status < 300, status, text: async () => "{}" };
    };
    return { fetchImpl, writes, lookupCount: () => n };
  }

  const allPass = [async () => ({ id: "project-status", label: "status", status: PASS, detail: "" })];

  function linesLogger() {
    const lines = [];
    return { logger: { log: (line) => lines.push(line) }, lines };
  }

  it("a conformant run whose first alert lookup fails is red, and never says an alert is still open", async () => {
    const { fetchImpl, writes } = issueLookups([502]);
    const { logger, lines } = linesLogger();
    const run = await runProductionAuthConformance({
      token: "t", repo: "o/r", fetchImpl, checks: allPass, writeSummary: () => {}, logger,
    });
    assert.equal(run.outcome, "healthy");
    assert.deepEqual(run.alert, { action: "unread", closed: [] });
    assert.equal(conformanceExitCode(run), 1);
    assert.equal(writes.length, 0);
    assert.ok(lines.some((l) => /^::error::.*could not be read/.test(l)));
    assert.ok(!lines.some((l) => /still open/.test(l)));
  });

  it("a conformant run closes an open alert on the gate's one read (#2333)", async () => {
    // The gate reads an open alert it may close and hands that read to
    // resolveAlert. Before #2333 resolveAlert read the same pages again, and a
    // 502 on that second read turned a proven recovery into an unread red run.
    const open = [{ number: 700, state: "open", title: ALERT.title, body: "" }];
    const { fetchImpl, writes, lookupCount } = issueLookups([open, 502]);
    const run = await runProductionAuthConformance({
      token: "t", repo: "o/r", fetchImpl, checks: allPass, writeSummary: () => {}, logger: quiet,
    });
    assert.equal(lookupCount(), 1);
    assert.deepEqual(run.alert, { action: "closed", closed: [700] });
    assert.equal(conformanceExitCode(run), 0);
    assert.ok(writes.some((w) => w.method === "PATCH" && w.url.endsWith("/issues/700")));
  });

  it("a conformant run whose gate read nothing open does not look again, and stays green", async () => {
    // A second read could only fail: the gate already knows nothing is open.
    const { fetchImpl, writes, lookupCount } = issueLookups([[], 502]);
    const run = await runProductionAuthConformance({
      token: "t", repo: "o/r", fetchImpl, checks: allPass, writeSummary: () => {}, logger: quiet,
    });
    assert.equal(lookupCount(), 1);
    assert.deepEqual(run.alert, { action: "none", closed: [] });
    assert.equal(conformanceExitCode(run), 0);
    assert.equal(writes.length, 0);
  });

  it("a conformant run whose alert close fails is red", async () => {
    const open = [{ number: 700, state: "open", title: ALERT.title, body: "" }];
    const { fetchImpl } = issueLookups([open], { closeStatus: 502 });
    const run = await runProductionAuthConformance({
      token: "t", repo: "o/r", fetchImpl, checks: allPass, writeSummary: () => {}, logger: quiet,
    });
    assert.deepEqual(run.alert, { action: "failed", closed: [] });
    assert.equal(conformanceExitCode(run), 1);
  });

  it("conformanceExitCode: only drift or an alert left unknown or open reds the run", () => {
    assert.equal(conformanceExitCode({ outcome: "failed", alert: { action: "created" } }), 1);
    assert.equal(conformanceExitCode({ outcome: "healthy", alert: { action: "closed" } }), 0);
    assert.equal(conformanceExitCode({ outcome: "healthy", alert: { action: "none" } }), 0);
    assert.equal(conformanceExitCode({ outcome: "healthy", alert: { action: "failed" } }), 1);
    assert.equal(conformanceExitCode({ outcome: "healthy", alert: { action: "unread" } }), 1);
    // Left open on purpose: see frapp-internal/alerts/watchdog-schedule.mdx.
    assert.equal(conformanceExitCode({ outcome: "unproven-recovery", alert: { action: "none" } }), 0);
    assert.equal(conformanceExitCode({ outcome: "inconclusive", alert: { action: "none" } }), 0);
  });
});

describe("workflow wiring", () => {
  const workflow = readFileSync(WORKFLOW, "utf8");
  const liveYaml = uncommented(workflow);
  const script = readFileSync(SCRIPT, "utf8");
  const roster = readFileSync(REQUIRED_CHECKS, "utf8");

  it("does not name environment: production — a schedule job that did would suspend on #1435", () => {
    assert.doesNotMatch(liveYaml, /^\s*environment:\s*production\s*$/m);
    assert.doesNotMatch(liveYaml, /environment:\s*production/);
    assert.doesNotMatch(liveYaml, /environment:\s*["']production["']/);
  });

  it("is not a pull_request check, nor a required one", () => {
    assert.doesNotMatch(workflow, /pull_request:/);
    assert.doesNotMatch(roster, /production-auth-conformance/);
  });

  it("injects Infisical prod, continues on a revoked identity, and hands the script that identity", () => {
    assert.match(liveYaml, /env-slug:\s*"prod"/);
    assert.match(liveYaml, /continue-on-error:\s*true/);
    assert.match(liveYaml, /on-missing-credentials:\s*warn/);
    assert.match(workflow, /node scripts\/ci\/production-auth-conformance\.mjs/);
    // Without these the sync check skips every day, which only warns.
    const assertStep = liveYaml.slice(liveYaml.indexOf("name: Assert production"));
    assert.match(assertStep, /INFISICAL_CLIENT_ID: \$\{\{ secrets\.INFISICAL_MACHINE_IDENTITY_ID \}\}/);
    assert.match(assertStep, /INFISICAL_CLIENT_SECRET: \$\{\{ secrets\.INFISICAL_CLIENT_SECRET \}\}/);
  });

  it("the script refuses a GitHub closer in its alert copy", () => {
    assert.doesNotMatch(script, /\b(fixes|closes|close|fix|fixed|resolve|resolves|resolved)\s+#/i);
  });

  it("main() exits with conformanceExitCode, not on the outcome alone", () => {
    // Reverting this to `outcome === "failed"` left every other test green
    // while a clean run with an unclosable alert exited 0 (#2627).
    const main = script.slice(script.indexOf("async function main()"));
    assert.match(main, /const code = conformanceExitCode\(await runProductionAuthConformance\(/);
    assert.match(main, /if \(code !== 0\) process\.exit\(code\)/);
  });

  it("requires GitHub credentials before asserting when invoked as main", () => {
    const main = script.slice(script.indexOf("async function main()"));
    const tokenIdx = main.indexOf('requireEnv("GITHUB_TOKEN")');
    const runIdx = main.indexOf("await runProductionAuthConformance");
    assert.ok(tokenIdx !== -1, "main() must require GITHUB_TOKEN");
    assert.ok(runIdx !== -1, "main() must run the suite");
    assert.ok(tokenIdx < runIdx, "a missing token must not look like a successful watch of production");
  });
});
