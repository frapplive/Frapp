import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  FAIL,
  PASS,
  SKIPPED,
  AUTH_EMAIL_CODE_LENGTH,
  AUTH_SMTP_SENDER_NAME,
  SIGNET_PRODUCT_NAME,
  checkAuthEmailCode,
  checkAuthEmailConfirm,
  checkAuthHook,
  checkAuthLeakedPassword,
  checkAuthRedirects,
  checkAuthSmtp,
  checkInfisicalSyncs,
  checkProjectStatus,
  emailsPerHourFromRateLimit,
  leftoverSignetMailerSubjectKeys,
  readWorkspaceId,
  redactSecrets,
} from "../lib/conformance-checks.mjs";

const SITE_URL = "https://app.frapp.live";
const ADMIN_EMAIL = "no-reply@mail.frapp.live";

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const httpError = (status) => ({ ok: false, status, json: async () => ({}) });

// ── Project status ──────────────────────────────────────────────────────────

test("project status passes only on ACTIVE_HEALTHY", async () => {
  const healthy = await checkProjectStatus({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => ok({ status: "ACTIVE_HEALTHY" }),
  });
  assert.equal(healthy.status, PASS);

  const paused = await checkProjectStatus({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => ok({ status: "INACTIVE" }),
  });
  assert.equal(paused.status, FAIL);
  assert.match(paused.detail, /INACTIVE/);
});

test("project status skips rather than fails when the credential is absent", async () => {
  const result = await checkProjectStatus({ accessToken: "", projectRef: "" });
  assert.equal(result.status, SKIPPED);
});

test("a non-200 from the Management API is a failure, not a skip", async () => {
  const result = await checkProjectStatus({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => httpError(401),
  });
  assert.equal(result.status, FAIL);
});

// ── Auth hook — the #805 regression this workflow exists to catch ───────────

test("auth hook disabled fails and names the trust-model consequence", async () => {
  const result = await checkAuthHook({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => ok({ hook_custom_access_token_enabled: false }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /x-chapter-id/);
});

test("auth hook enabled but pointed at another function is not a pass", async () => {
  const result = await checkAuthHook({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      ok({
        hook_custom_access_token_enabled: true,
        hook_custom_access_token_uri: "pg-functions://postgres/public/some_other_hook",
      }),
  });
  assert.equal(result.status, FAIL);
});

test("auth hook enabled and correctly pointed passes", async () => {
  const result = await checkAuthHook({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      ok({
        hook_custom_access_token_enabled: true,
        hook_custom_access_token_uri: "pg-functions://postgres/public/custom_access_token_hook",
      }),
  });
  assert.equal(result.status, PASS);
});

// ── Auth redirect allow list — a bare origin matches only itself ────────────

const authConfig = (uriAllowList, siteUrl = SITE_URL) =>
  ok({ site_url: siteUrl, uri_allow_list: uriAllowList });

test("allow list holding only bare origins fails and names what is missing", async () => {
  const result = await checkAuthRedirects({
    expectedSiteUrl: SITE_URL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      authConfig("https://app.frapp.live,https://api.frapp.live,frapp://**"),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /https:\/\/app\.frapp\.live\/\*\*/);
  assert.match(result.detail, /invite/);
});

test("allow list missing the mobile scheme fails even with the web wildcard present", async () => {
  const result = await checkAuthRedirects({
    expectedSiteUrl: SITE_URL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      authConfig("https://app.frapp.live,https://app.frapp.live/**"),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /frapp:\/\/\*\*/);
});

test("allow list with the site-url wildcard and the mobile scheme passes", async () => {
  const result = await checkAuthRedirects({
    expectedSiteUrl: SITE_URL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      authConfig(
        "https://app.frapp.live, https://api.frapp.live,exp://localhost:8081,frapp://**,https://app.frapp.live/**",
      ),
  });
  assert.equal(result.status, PASS);
});

test("a trailing slash on site_url does not produce a double-slash requirement", async () => {
  const result = await checkAuthRedirects({
    expectedSiteUrl: SITE_URL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      authConfig("frapp://**,https://app.frapp.live/**", "https://app.frapp.live/"),
  });
  assert.equal(result.status, PASS);
});

test("auth redirects check skips without credentials and fails on a non-200", async () => {
  const skipped = await checkAuthRedirects({ accessToken: "", projectRef: "", fetchImpl: async () => ok({}) });
  assert.equal(skipped.status, SKIPPED);
  const failed = await checkAuthRedirects({
    expectedSiteUrl: SITE_URL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => httpError(403),
  });
  assert.equal(failed.status, FAIL);
});

test("expectedSiteUrl fails when site_url is a different origin even with matching wildcards", async () => {
  const result = await checkAuthRedirects({
    accessToken: "t",
    projectRef: "ref",
    expectedSiteUrl: SITE_URL,
    fetchImpl: async () =>
      authConfig(
        "https://app.example.com,https://app.example.com/**,frapp://**",
        "https://app.example.com",
      ),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /app\.example\.com/);
  assert.match(result.detail, /app\.frapp\.live/);
});

test("expectedSiteUrl still requires the wildcards when the Site URL matches", async () => {
  const missing = await checkAuthRedirects({
    accessToken: "t",
    projectRef: "ref",
    expectedSiteUrl: "https://app.frapp.live",
    fetchImpl: async () => authConfig("https://app.frapp.live", "https://app.frapp.live"),
  });
  assert.equal(missing.status, FAIL);
  assert.match(missing.detail, /https:\/\/app\.frapp\.live\/\*\*/);

  const okResult = await checkAuthRedirects({
    accessToken: "t",
    projectRef: "ref",
    expectedSiteUrl: "https://app.frapp.live/",
    fetchImpl: async () =>
      authConfig("frapp://**,https://app.frapp.live/**", "https://app.frapp.live/"),
  });
  assert.equal(okResult.status, PASS);
});

// ── Auth SMTP — hosted 2/hour cap vs proven Resend 300/hour ─────────────────

const smtpConfig = (overrides = {}) =>
  ok({
    smtp_host: "smtp.resend.com",
    smtp_admin_email: "no-reply@mail.frapp.live",
    smtp_sender_name: "Frapp",
    rate_limit_email_sent: 300,
    smtp_pass: "must-never-appear-in-detail",
    ...overrides,
  });

test("emailsPerHourFromRateLimit reads legacy numbers and count/duration strings", () => {
  assert.equal(emailsPerHourFromRateLimit(300), 300);
  assert.equal(emailsPerHourFromRateLimit(2), 2);
  assert.equal(emailsPerHourFromRateLimit("300"), 300);
  assert.equal(emailsPerHourFromRateLimit("300/1h"), 300);
  assert.equal(emailsPerHourFromRateLimit("600/2h"), 300);
  assert.equal(emailsPerHourFromRateLimit("10/30m"), 20);
  assert.equal(emailsPerHourFromRateLimit("300/24h"), 12.5);
  assert.equal(emailsPerHourFromRateLimit(""), null);
  assert.equal(emailsPerHourFromRateLimit("nope"), null);
});

test("a 300/24h send cap is not 300/hour and fails", async () => {
  const result = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ rate_limit_email_sent: "300/24h" }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /12\.5\/hour/);
});

test("empty smtp_host fails and names the hosted 2/hour cap", async () => {
  const result = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ smtp_host: "" }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /2 messages\/hour/);
  assert.doesNotMatch(result.detail, /must-never-appear-in-detail/);
});

test("a non-Resend smtp_host fails", async () => {
  const result = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ smtp_host: "smtp.mailgun.org" }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /smtp\.mailgun\.org/);
});

test("wrong From address fails even when the host and cap are right", async () => {
  const result = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ smtp_admin_email: "noreply@example.com" }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /noreply@example\.com/);
});

test("SMTP on with the hosted send cap still fails", async () => {
  const result = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ rate_limit_email_sent: 2 }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /2\/hour/);
  assert.match(result.detail, /#1824/);
});

test("Resend host, no-reply@mail.frapp.live, Frapp sender, and 300/hour pass without leaking smtp_pass", async () => {
  const result = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ smtp_host: "SMTP.RESEND.COM", smtp_admin_email: "No-Reply@Mail.Frapp.live" }),
  });
  assert.equal(result.status, PASS);
  assert.match(result.detail, /300\/hour/);
  assert.match(result.detail, /sender=Frapp/);
  assert.doesNotMatch(result.detail, /must-never-appear-in-detail/);
});

test("wrong smtp_sender_name fails even when host, From, and cap are right", async () => {
  assert.equal(AUTH_SMTP_SENDER_NAME, "Frapp");
  const leftover = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ smtp_sender_name: "Signet" }),
  });
  assert.equal(leftover.status, FAIL);
  assert.match(leftover.detail, /smtp_sender_name is "Signet"/);
  assert.match(leftover.detail, /Frapp/);
  assert.doesNotMatch(leftover.detail, /must-never-appear-in-detail/);

  const empty = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ smtp_sender_name: "" }),
  });
  assert.equal(empty.status, FAIL);
  assert.match(empty.detail, /smtp_sender_name is "\(empty\)"/);

  const wrongCase = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ smtp_sender_name: "frapp" }),
  });
  assert.equal(wrongCase.status, FAIL);
  assert.match(wrongCase.detail, /smtp_sender_name is "frapp"/);

  const padded = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => smtpConfig({ smtp_sender_name: "  Frapp  " }),
  });
  assert.equal(padded.status, PASS);
  assert.match(padded.detail, /sender=Frapp/);
});

test("auth SMTP check skips without credentials and fails on a non-200", async () => {
  const skipped = await checkAuthSmtp({ expectedAdminEmail: ADMIN_EMAIL, accessToken: "", projectRef: "", fetchImpl: async () => ok({}) });
  assert.equal(skipped.status, SKIPPED);
  const failed = await checkAuthSmtp({
    expectedAdminEmail: ADMIN_EMAIL,
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => httpError(401),
  });
  assert.equal(failed.status, FAIL);
});

test("empty smtp_host FAILs and names the host, sender and the From it was given", async () => {
  const result = await checkAuthSmtp({
    accessToken: "t",
    projectRef: "ref",
    expectedAdminEmail: "no-reply@mail.frapp.live",
    fetchImpl: async () => smtpConfig({ smtp_host: "" }),
  });
  assert.equal(result.status, FAIL);
  assert.match(
    result.detail,
    /smtp_host=smtp\.resend\.com, smtp_sender_name=Frapp and smtp_admin_email=no-reply@mail\.frapp\.live\./,
  );
  assert.doesNotMatch(result.detail, /must-never-appear-in-detail/);
});

test("expectedAdminEmail is the From this check compares", async () => {
  const wrong = await checkAuthSmtp({
    accessToken: "t",
    projectRef: "ref",
    expectedAdminEmail: ADMIN_EMAIL,
    fetchImpl: async () => smtpConfig({ smtp_admin_email: "no-reply@mail.example.com" }),
  });
  assert.equal(wrong.status, FAIL);
  assert.match(wrong.detail, /mail\.example\.com/);
  assert.match(wrong.detail, /no-reply@mail\.frapp\.live/);

  const right = await checkAuthSmtp({
    accessToken: "t",
    projectRef: "ref",
    expectedAdminEmail: ADMIN_EMAIL,
    fetchImpl: async () => smtpConfig({ smtp_admin_email: "no-reply@mail.frapp.live" }),
  });
  assert.equal(right.status, PASS);
  assert.match(right.detail, /no-reply@mail\.frapp\.live/);
  assert.doesNotMatch(right.detail, /must-never-appear-in-detail/);
});

// ── Auth emails (#6134): a 6-digit code and no link ──

const SIGN_IN_CODE_ONLY =
  "<h2>Sign in to Frapp</h2><p>Your code is <strong>{{ .Token }}</strong>. Enter it where you asked for it. It expires soon.</p><p>If you did not ask to sign in, you can ignore this email.</p>";
const CONFIRMATION_CODE_ONLY =
  "<h2>Confirm your email</h2><p>Your code is <strong>{{ .Token }}</strong>. Enter it where you created your account to finish setting it up. It expires soon.</p><p>If you did not create a Frapp account, you can ignore this email.</p>";

const codeOnlyConfig = (overrides = {}) =>
  ok({
    smtp_host: "smtp.resend.com",
    mailer_subjects_magic_link: "Sign in to Frapp",
    mailer_templates_magic_link_content: SIGN_IN_CODE_ONLY,
    mailer_subjects_confirmation: "Confirm your Frapp account",
    mailer_templates_confirmation_content: CONFIRMATION_CODE_ONLY,
    mailer_otp_length: 6,
    smtp_pass: "must-never-appear-in-detail",
    ...overrides,
  });

const codeOnly = (overrides) =>
  checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => codeOnlyConfig(overrides),
  });

// The bodies the docs say to paste are the repo's own files (#6566,
// frapp-internal/services/sign-in-emails.mdx): judged here by the
// same check the daily run uses, so a file that would fail it fails CI first.
test("the repo's Supabase templates pass the code-only check as pasted", async () => {
  const file = (name) =>
    readFileSync(new URL(`../../../supabase/templates/${name}.html`, import.meta.url), "utf8");
  const result = await codeOnly({
    mailer_templates_magic_link_content: file("sign-in-code"),
    mailer_templates_confirmation_content: file("confirmation"),
  });
  assert.equal(result.status, PASS, result.detail);
});

test("code-only sign-in code and Confirm signup pass without leaking smtp_pass or a body", async () => {
  const result = await codeOnly();
  assert.equal(result.status, PASS);
  assert.equal(result.label, "Auth emails carry a 6-digit code and no link");
  assert.match(result.detail, /code only/);
  assert.doesNotMatch(result.detail, /must-never-appear-in-detail/);
  assert.doesNotMatch(result.detail, /Token/);
});

test("a token_hash link beside the code fails: both projects are code only (#6136)", async () => {
  const result = await codeOnly({
    mailer_templates_magic_link_content:
      '<p>Your code is {{ .Token }}.</p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=magiclink">Sign in to Frapp</a>',
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /mailer_templates_magic_link_content still makes a link/);
});

test("a Confirm signup body that still links fails, whichever link it is", async () => {
  for (const link of [
    '<a href="{{ .ConfirmationURL }}">Confirm</a>',
    '<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Confirm</a>',
  ]) {
    const result = await codeOnly({
      mailer_templates_confirmation_content: `<p>Your code is {{ .Token }}.</p>${link}`,
    });
    assert.equal(result.status, FAIL, link);
    assert.match(result.detail, /mailer_templates_confirmation_content still makes a link/);
  }
});

test("a template that prints no code fails, and so does an empty one", async () => {
  const noCode = await codeOnly({ mailer_templates_magic_link_content: "<h2>Sign in to Frapp</h2>" });
  assert.equal(noCode.status, FAIL);
  assert.match(noCode.detail, /does not print the 6-digit code/);
  const empty = await codeOnly({ mailer_templates_confirmation_content: "  " });
  assert.equal(empty.status, FAIL);
  assert.match(empty.detail, /mailer_templates_confirmation_content is empty/);
});

test("any link fails code-only: a SiteURL href, a literal URL, a bare href", async () => {
  for (const link of [
    '<a href="{{ .SiteURL }}/auth/confirm?token={{ .Token }}">Confirm</a>',
    '<a href="https://app.frapp.live/sign-in">Sign in</a>',
    "Open https://app.frapp.live to continue.",
  ]) {
    const result = await codeOnly({ mailer_templates_confirmation_content: `<p>Your code is {{ .Token }}.</p>${link}` });
    assert.equal(result.status, FAIL, link);
    assert.match(result.detail, /still makes a link/, link);
  }
});

test("the code may be written {{.Token}} without spaces", async () => {
  const result = await codeOnly({
    mailer_templates_confirmation_content: "<p>Your code is {{.Token}}.</p>",
  });
  assert.equal(result.status, PASS);
});

test("the Confirm signup subject is pinned, and a body saying Signet fails", async () => {
  const subject = await codeOnly({ mailer_subjects_confirmation: "Confirm Your Signup" });
  assert.equal(subject.status, FAIL);
  assert.match(subject.detail, /mailer_subjects_confirmation is "Confirm Your Signup"/);
  const signet = await codeOnly({
    mailer_templates_confirmation_content: "<h2>Welcome to Signet</h2><p>{{ .Token }}</p>",
  });
  assert.equal(signet.status, FAIL);
  assert.match(signet.detail, /still says Signet/);
  assert.doesNotMatch(signet.detail, /<h2>/);
});

test("leftoverSignetMailerSubjectKeys names only the Signet inbox titles", () => {
  assert.deepEqual(
    leftoverSignetMailerSubjectKeys({
      mailer_subjects_invite: "You have been invited to Signet",
      mailer_subjects_recovery: "Reset Your Password",
      mailer_subjects_magic_link: "Sign in to signet",
      smtp_pass: "must-never-appear-in-detail",
      mailer_templates_invite_content: "Signet in a body must not count",
    }),
    ["mailer_subjects_invite", "mailer_subjects_magic_link"],
  );
  assert.deepEqual(leftoverSignetMailerSubjectKeys({ mailer_subjects_invite: "You have been invited" }), []);
});

test("a sibling Auth subject that says Signet fails without leaking smtp_pass", async () => {
  const result = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      codeOnlyConfig({ mailer_subjects_invite: "Join Signet" }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /mailer_subjects_invite/);
  assert.match(result.detail, /Signet/);
  assert.doesNotMatch(result.detail, /Join Signet/);
  assert.doesNotMatch(result.detail, /must-never-appear-in-detail/);
});

test("a sign-in code body still saying Signet fails, even with the Frapp subject", async () => {
  const result = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      codeOnlyConfig({
        mailer_templates_magic_link_content:
          "<h2>Sign in to Signet</h2><p>{{ .Token }}</p>",
      }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /still says Signet/);
  assert.doesNotMatch(result.detail, /<h2>/);
  assert.doesNotMatch(result.detail, /must-never-appear-in-detail/);
});

test("a crest image served under its design-system file name is not a Signet leftover", async () => {
  const result = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      codeOnlyConfig({
        mailer_templates_magic_link_content:
          '<img src="cid:signet-emblem-B.png" alt="Frapp"><h2>Sign in to Frapp</h2><p>{{ .Token }}</p>',
      }),
  });
  assert.equal(result.status, PASS);
});

test("SIGNET_PRODUCT_NAME matches the product name, never the design system's lowercase identifiers", () => {
  for (const identifier of [
    '<td background="https://frapp.live/brand/signet-emblem-B.png">',
    '<img class="x"src="https://img.example/?u=https%3A%2F%2Ffrapp.live%2Fbrand%2Fsignet-emblem-B.png">',
    '<svg><use xlink:href="#signet-emblem"/></svg><h2 aria-labelledby="signet-heading">',
    '<p style="color:var(--signet-accent-text)" data-alt="signet-emblem" class="signet-mark">',
  ]) {
    assert.doesNotMatch(identifier, SIGNET_PRODUCT_NAME, identifier);
  }
  for (const name of ["Sign in to Signet", 'alt="SignetCrest"', "SIGNET", "signet-Signet"]) {
    assert.match(name, SIGNET_PRODUCT_NAME, name);
  }
});

test("the body check fails closed on the product name: comments, Outlook blocks, style content and alt", async () => {
  const link = "<p>{{ .Token }}</p>";
  for (const leftover of [
    "<!--[if mso]><center>Sign in to Signet</center><![endif]-->",
    "<!-- Signet crest -->",
    '<img src="/brand/crest.png" alt=Signet>',
    '<img src="/brand/crest.png" alt="SignetCrest">',
    '<style>.brand::before{content:"Signet"}</style>',
    "<h1>SIGNET</h1>",
  ]) {
    const result = await checkAuthEmailCode({
        accessToken: "t",
      projectRef: "ref",
      fetchImpl: async () => codeOnlyConfig({ mailer_templates_magic_link_content: `${leftover}<h2>Sign in to Frapp</h2>${link}` }),
    });
    assert.equal(result.status, FAIL, leftover);
    assert.match(result.detail, /frapp-internal\/services\/supabase-auth-settings\.mdx/);
  }
});

test("a sign-in code email image whose alt or title says Signet fails; a style block naming signet- does not", async () => {
  const link = "<p>{{ .Token }}</p>";
  for (const img of ['<img src="/brand/crest.png" alt="Signet">', '<img src="/brand/crest.png" title="Signet crest">']) {
    const result = await checkAuthEmailCode({
        accessToken: "t",
      projectRef: "ref",
      fetchImpl: async () => codeOnlyConfig({ mailer_templates_magic_link_content: `${img}<h2>Sign in to Frapp</h2>${link}` }),
    });
    assert.equal(result.status, FAIL, img);
    assert.match(result.detail, /still says Signet/);
  }
  const styled = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      codeOnlyConfig({
        mailer_templates_magic_link_content: `<style>.signet-emblem{width:48px}</style><h2>Sign in to Frapp</h2>${link}`,
      }),
  });
  assert.equal(styled.status, PASS);
});

// Production sent 8-digit codes until 2026-12-18 while the apps' boxes took 6:
// nobody could enter one, and the templates-only check stayed green.
test("a code of any length but the apps' own fails, and names the dashboard setting", async () => {
  for (const length of [8, 10, "6", null]) {
    const result = await codeOnly({ mailer_otp_length: length });
    assert.equal(result.status, FAIL, String(length));
    assert.match(result.detail, /mailer_otp_length is /);
    assert.match(result.detail, /Email OTP Length/);
    assert.ok(!result.detail.includes("must-never-appear-in-detail"));
  }
});

test("an auth config with no mailer_otp_length fails rather than passes", async () => {
  const result = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      ok({
        mailer_subjects_magic_link: "Sign in to Frapp",
        mailer_templates_magic_link_content: SIGN_IN_CODE_ONLY,
        mailer_subjects_confirmation: "Confirm your Frapp account",
        mailer_templates_confirmation_content: CONFIRMATION_CODE_ONLY,
      }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /no mailer_otp_length field/);
});

test("the code's length has one value: the check's, the apps' boxes and the local stack's", () => {
  const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
  const apps = /export const EMAIL_CODE_LENGTH = (\d+);/.exec(
    read("packages/hooks/src/auth-error-copy.ts"),
  );
  assert.ok(apps, "EMAIL_CODE_LENGTH is no longer a literal in auth-error-copy.ts");
  assert.equal(Number(apps[1]), AUTH_EMAIL_CODE_LENGTH);
  const emailSection = /\[auth\.email\]\n([\s\S]*?)\n\[/.exec(read("supabase/config.toml"));
  assert.ok(emailSection, "supabase/config.toml has no [auth.email] section");
  const local = /^otp_length = (\d+)$/m.exec(emailSection[1]);
  assert.ok(local, "[auth.email] in supabase/config.toml sets no otp_length");
  assert.equal(Number(local[1]), AUTH_EMAIL_CODE_LENGTH);
});

test("hosted Magic Link subject (Supabase's default) fails", async () => {
  const result = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => codeOnlyConfig({ mailer_subjects_magic_link: "Your Magic Link" }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /Your Magic Link/);
});

test("empty sign-in code body fails and names ConfirmationURL", async () => {
  const result = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => codeOnlyConfig({ mailer_templates_magic_link_content: "   " }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /ConfirmationURL/);
});

test("ConfirmationURL in the sign-in code body fails", async () => {
  const result = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      codeOnlyConfig({
        mailer_templates_magic_link_content: '<p>{{ .Token }}</p><a href="{{ .ConfirmationURL }}">Log In</a>',
      }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /still makes a link/);
  assert.doesNotMatch(result.detail, /must-never-appear-in-detail/);
});

test("Auth email check skips without credentials and fails on a non-200", async () => {
  const skipped = await checkAuthEmailCode({
    accessToken: "",
    projectRef: "",
    fetchImpl: async () => ok({}),
  });
  assert.equal(skipped.status, SKIPPED);
  const failed = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => httpError(401),
  });
  assert.equal(failed.status, FAIL);
});

test("the template is asserted when smtp_host is empty", async () => {
  const result = await checkAuthEmailCode({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () =>
      codeOnlyConfig({
        smtp_host: "",
        mailer_templates_magic_link_content: '<p>{{ .Token }}</p><a href="{{ .ConfirmationURL }}">Log In</a>',
      }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /still makes a link/);
});

// ── Leaked-password protection — off on frapp-prod for weeks, unnoticed (#2289) ──

const leakedPasswordCheck = (config, { projectRef = "ref", urls = [] } = {}) =>
  checkAuthLeakedPassword({
    accessToken: "t",
    projectRef,
    fetchImpl: async (url) => {
      urls.push(String(url));
      return ok(config);
    },
  });

test("leaked-password protection off fails and says where to turn it back on", async () => {
  const result = await leakedPasswordCheck({ password_hibp_enabled: false });
  assert.equal(result.id, "auth-leaked-password");
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /password_hibp_enabled is false/);
  assert.match(result.detail, /Sign In \/ Providers → Email/);
  // #2289's body names Authentication → Policies, which is not where the toggle lives.
  assert.doesNotMatch(result.detail, /Policies/);
  assert.match(result.detail, /#2289/);
});

test("leaked-password protection never set (null) is not a pass", async () => {
  const result = await leakedPasswordCheck({ password_hibp_enabled: null });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /password_hibp_enabled is null/);
});

test("a truthy non-boolean is not a pass either", async () => {
  const result = await leakedPasswordCheck({ password_hibp_enabled: "true" });
  assert.equal(result.status, FAIL);
});

test("a response without password_hibp_enabled fails as unassertable, never skips", async () => {
  // A renamed field must not turn into a check that quietly stops asserting.
  const result = await leakedPasswordCheck({ hook_custom_access_token_enabled: true });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /no password_hibp_enabled field/);
  assert.doesNotMatch(result.detail, /is undefined/);
});

test("leaked-password protection on passes", async () => {
  const result = await leakedPasswordCheck({ password_hibp_enabled: true });
  assert.equal(result.status, PASS);
  assert.equal(result.detail, "password_hibp_enabled=true");
});

test("leaked-password check reads the auth config of the project it was handed", async () => {
  const urls = [];
  await leakedPasswordCheck({ password_hibp_enabled: true }, { projectRef: "hnoyzpidbmizhbqaiity", urls });
  assert.deepEqual(urls, ["https://api.supabase.com/v1/projects/hnoyzpidbmizhbqaiity/config/auth"]);
});

test("leaked-password check skips without credentials and makes no call", async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
    return ok({ password_hibp_enabled: true });
  };
  const noToken = await checkAuthLeakedPassword({ accessToken: "", projectRef: "ref", fetchImpl });
  const noRef = await checkAuthLeakedPassword({ accessToken: "t", projectRef: "", fetchImpl });
  assert.equal(noToken.status, SKIPPED);
  assert.equal(noRef.status, SKIPPED);
  assert.equal(called, false);
});

// ── Email confirmations: what GET /v1/invites/mine's safety rests on (#3776) ──

const emailConfirmCheck = (config) =>
  checkAuthEmailConfirm({ accessToken: "t", projectRef: "ref", fetchImpl: async () => ok(config) });

test("autoconfirm on fails and says why it matters", async () => {
  const result = await emailConfirmCheck({ mailer_autoconfirm: true });
  assert.equal(result.id, "auth-email-confirm");
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /mailer_autoconfirm is true/);
  assert.match(result.detail, /invites\/mine/);
  assert.match(result.detail, /Confirm email/);
});

test("autoconfirm unset (null) is not a pass", async () => {
  const result = await emailConfirmCheck({ mailer_autoconfirm: null });
  assert.equal(result.status, FAIL);
});

test("a response without mailer_autoconfirm fails as unassertable, never skips", async () => {
  const result = await emailConfirmCheck({ password_hibp_enabled: true });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /no mailer_autoconfirm field/);
});

test("confirmations required passes", async () => {
  const result = await emailConfirmCheck({ mailer_autoconfirm: false });
  assert.equal(result.status, PASS);
  assert.equal(result.detail, "mailer_autoconfirm=false");
});

test("every Auth check's skip and HTTP-error rows carry its own id and label", async () => {
  // readAuthConfig builds these rows for every Auth check. A row under the wrong
  // id drops the real id from the run, and canResolveAlert then closes an alert
  // raised for it on a run that asserted nothing.
  const checks = [
    ["auth-hook", checkAuthHook],
    ["auth-redirects", checkAuthRedirects],
    ["auth-smtp", checkAuthSmtp],
    ["auth-email-code", checkAuthEmailCode],
    ["auth-leaked-password", checkAuthLeakedPassword],
    ["auth-email-confirm", checkAuthEmailConfirm],
  ];
  const expected = { expectedSiteUrl: SITE_URL, expectedAdminEmail: ADMIN_EMAIL };
  const labels = new Set();
  for (const [id, check] of checks) {
    // An empty config makes every check assert, and fail, under its own label.
    const asserted = await check({ ...expected, accessToken: "t", projectRef: "ref", fetchImpl: async () => ok({}) });
    const skipped = await check({ ...expected, accessToken: "", projectRef: "ref", fetchImpl: async () => ok({}) });
    const errored = await check({ ...expected, accessToken: "t", projectRef: "ref", fetchImpl: async () => httpError(503) });
    assert.equal(asserted.id, id);
    assert.equal(skipped.status, SKIPPED, id);
    assert.equal(skipped.id, id);
    assert.equal(skipped.label, asserted.label, id);
    assert.equal(errored.status, FAIL, id);
    assert.equal(errored.id, id);
    assert.equal(errored.label, asserted.label, id);
    labels.add(asserted.label);
  }
  assert.equal(labels.size, checks.length, "each Auth check has its own label");
});

test("leaked-password check fails on a Management API error", async () => {
  const result = await checkAuthLeakedPassword({
    accessToken: "t",
    projectRef: "ref",
    fetchImpl: async () => httpError(401),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /HTTP 401/);
});

// ── Infisical syncs ─────────────────────────────────────────────────────────

const infisicalFetch = (syncPayload, { loginStatus = 200, listStatus = 200 } = {}) => async (url) => {
  if (url.includes("universal-auth/login")) {
    return loginStatus === 200
      ? ok({ accessToken: "at" })
      : httpError(loginStatus);
  }
  return listStatus === 200 ? ok(syncPayload) : httpError(listStatus);
};

test("all-succeeded syncs pass", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({
      secretSyncs: [
        { name: "gcp-api-production", syncStatus: "succeeded" },
        { name: "vercel-web-production", syncStatus: "succeeded" },
      ],
    }),
  });
  assert.equal(result.status, PASS);
});

test("a failing sync names the sync — the #834 signature", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({
      secretSyncs: [
        { name: "gcp-api-production", syncStatus: "succeeded" },
        { name: "vercel-landing-production", syncStatus: "failed" },
      ],
    }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /vercel-landing-production/);
});

test("a rejected login explains that the credential is present but refused", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({}, { loginStatus: 401 }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /Client ID/);
});

test("a login that works but may not list the syncs fails, rather than passing on nothing read", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({}, { listStatus: 403 }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /403/);
});

test("an unrecognised response shape fails closed rather than reading as healthy", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({ unexpected: true }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /could not interpret/);
});

test("a sync into another environment is not judged, and one that names none is", async () => {
  const run = (secretSyncs) =>
    checkInfisicalSyncs({
      clientId: "c",
      clientSecret: "s",
      projectId: "p",
      envSlug: "prod",
      fetchImpl: infisicalFetch({ secretSyncs }),
    });
  const prod = { name: "gcp-api-production", syncStatus: "succeeded", environment: { slug: "prod" } };
  const elsewhere = { name: "other-env", syncStatus: "failed", environment: { slug: "staging" } };

  assert.equal((await run([prod, elsewhere])).status, PASS);

  const unnamed = await run([prod, { name: "no-env-field", syncStatus: "failed" }]);
  assert.equal(unnamed.status, FAIL, "a response without the field must not hide a failure");
  assert.match(unnamed.detail, /no-env-field/);

  const none = await run([elsewhere]);
  assert.equal(none.status, FAIL, "production with no sync of its own is drift");
  assert.match(none.detail, /no secret sync returned for prod/);
});

test("zero syncs is a failure — an empty sync list is drift, not health", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({ secretSyncs: [] }),
  });
  assert.equal(result.status, FAIL);
});

// ── Infisical status classification ─────────────────────────────────────────

test("pending / running / never-run syncs are neither a failure nor a pass", async () => {
  // Not FAIL: a sync caught mid-window must not open a P1 about a healthy
  // store. Not PASS either: a sync wedged in `pending` because its destination
  // token was revoked is exactly the #834 signature, and calling that green —
  // which also lets it close an open alert — is the silent failure this
  // workflow exists to end.
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({
      secretSyncs: [
        { name: "gcp-api-production", syncStatus: "succeeded" },
        { name: "vercel-web-production", syncStatus: "pending" },
        { name: "brand-new-sync", syncStatus: null },
      ],
    }),
  });
  assert.equal(result.status, SKIPPED);
  assert.match(result.detail, /vercel-web-production=pending/);
  assert.match(result.detail, /brand-new-sync=never-run/);
});

test("an unrecognised sync status skips rather than passing", async () => {
  // The enum was read from Infisical's source, never observed live. If it is
  // wrong, the classifier must fail safe.
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({
      secretSyncs: [
        { name: "gcp-api-production", syncStatus: "succeeded" },
        { name: "vercel-web-production", syncStatus: "not_synced" },
      ],
    }),
  });
  assert.equal(result.status, SKIPPED, "an unknown status must never read as green");
});

test("PASS requires every sync to have settled succeeded", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({
      secretSyncs: [
        { name: "a", syncStatus: "succeeded" },
        { name: "b", syncStatus: "succeeded" },
      ],
    }),
  });
  assert.equal(result.status, PASS);
});

test("a store where nothing has ever settled is SKIPPED, not PASS", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({
      secretSyncs: [{ name: "a", syncStatus: "pending" }, { name: "b", syncStatus: null }],
    }),
  });
  assert.equal(result.status, SKIPPED);
});

test("a failing sync still FAILs even when every other sync is unsettled", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    fetchImpl: infisicalFetch({
      secretSyncs: [
        { name: "vercel-landing-production", syncStatus: "failed" },
        { name: "b", syncStatus: "pending" },
      ],
    }),
  });
  assert.equal(result.status, FAIL, "a real failure must outrank the cannot-assert case");
});

test("a failing sync surfaces lastSyncMessage, redacted", async () => {
  const result = await checkInfisicalSyncs({
    envSlug: "prod",
    clientId: "c",
    clientSecret: "s",
    projectId: "p",
    redact: (t) => t.replace("hunter2hunter2", "***"),
    fetchImpl: infisicalFetch({
      secretSyncs: [
        {
          name: "vercel-landing-production",
          syncStatus: "failed",
          lastSyncMessage: 'Branch "preview" not found; token hunter2hunter2',
        },
      ],
    }),
  });
  assert.equal(result.status, FAIL);
  assert.match(result.detail, /Branch "preview" not found/);
  assert.doesNotMatch(result.detail, /hunter2hunter2/);
});

// ── .infisical.json ─────────────────────────────────────────────────────────

test("readWorkspaceId reads .infisical.json and returns null on anything malformed", () => {
  assert.equal(
    readWorkspaceId({ path: "x", read: () => JSON.stringify({ workspaceId: "ws-1" }) }),
    "ws-1",
  );
  assert.equal(readWorkspaceId({ path: "x", read: () => "{not json" }), null);
  assert.equal(
    readWorkspaceId({ path: "x", read: () => { throw new Error("ENOENT"); } }),
    null,
  );
});

test("the repo's real .infisical.json exposes a workspaceId", () => {
  // Not a mock: the Infisical assertion depends on this file's shape, so a
  // rename would otherwise only surface as a silent SKIPPED in production.
  assert.ok(readWorkspaceId());
});

// ── Secret redaction ────────────────────────────────────────────────────────
// The job injects the whole production store, and alert issue bodies are NOT
// covered by GitHub's log masking.

test("redactSecrets removes injected secret values from text bound for an issue body", () => {
  const env = {
    SUPABASE_DB_PASSWORD: "sup3rs3cretpassword",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_abcdefghijkl",
    NODE_ENV: "production",
  };
  const leak =
    'failed to connect: key=sb_secret_abcdefghijkl pw=sup3rs3cretpassword env=production';
  const out = redactSecrets(leak, env);
  assert.doesNotMatch(out, /sup3rs3cretpassword/);
  assert.doesNotMatch(out, /sb_secret_abcdefghijkl/);
  // A non-secret-named var of the same value must not be scrubbed away.
  assert.match(out, /env=production/);
});

test("redactSecrets masks a password embedded in a connection URL it has never seen", () => {
  const out = redactSecrets(
    "failed to connect to postgresql://postgres:nEverSeenBefore@db.abc.supabase.co:5432/postgres",
    {},
  );
  assert.doesNotMatch(out, /nEverSeenBefore/);
  assert.match(out, /postgres:\*\*\*@db\.abc\.supabase\.co/);
});

test("redactSecrets ignores short values so it cannot blank out ordinary words", () => {
  assert.equal(redactSecrets("all good", { API_KEY: "abc" }), "all good");
});
