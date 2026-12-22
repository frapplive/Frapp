// The read-only checks production-auth-conformance.mjs runs against a live
// environment: its Supabase project's Auth settings, and Infisical's secret
// syncs. Each returns { id, label, status, detail }, where status is
//
//   pass       asserted against the live environment, and it held
//   fail       asserted, and it did not hold
//   skipped    could not assert (a missing credential, a sync mid-run)
//
// `skipped` is never `pass`: these exist because settings drifted for months
// with every workflow green (#805, #696, #834), so a check that can't run must
// not look like one that passed.
//
// Unit tests: `scripts/ci/__tests__/conformance-checks.test.mjs`.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export const PASS = "pass";
export const FAIL = "fail";
export const SKIPPED = "skipped";
/** One check's row. */
export const result = (id, label, status, detail) => ({ id, label, status, detail });

/**
 * Infisical workspace id, read from the checked-in .infisical.json rather than
 * an env var — one source of truth, and it cannot drift from what the CLI uses.
 */
export function readWorkspaceId({ path = join(REPO_ROOT, ".infisical.json"), read = readFileSync } = {}) {
  try {
    return JSON.parse(read(path, "utf8"))?.workspaceId ?? null;
  } catch {
    return null;
  }
}

/**
 * Every provider call is bounded. `fetch` has no default timeout, and the job
 * has one only at ten minutes, so one unresponsive socket — the exact condition
 * `checkProjectStatus` exists to detect — could hang the run until
 * it is killed, writing no summary and raising no alert.
 */
const FETCH_TIMEOUT_MS = 20_000;
const withTimeout = (init = {}) => ({
  ...init,
  signal: init.signal ?? AbortSignal.timeout(FETCH_TIMEOUT_MS),
});

/**
 * Scrubs provider-supplied text — Infisical sync messages, thrown-assertion
 * reasons — before it can reach an alert issue body. The job injects the whole
 * production store (`secret-path: "/"`, `include-imports: true`), and GitHub's log
 * masking does NOT apply to issue bodies written via the REST API.
 *
 * Know what this does and does not cover. It masks (a) values of env vars whose
 * NAME matches the pattern below and are at least 8 characters, and (b)
 * `//user:password@` credentials in a URL. It is therefore **name-driven, not
 * content-driven**: a secret whose variable name matches none of those words
 * passes through verbatim. This is a reduction in blast radius, not a
 * guarantee — the durable rule is that nothing this script reports should be
 * carrying credentials in the first place.
 */
export function redactSecrets(text, env = process.env) {
  let out = String(text ?? "");
  // Anything that looks like a URL password, first — it survives value-based
  // redaction when the password is not itself an env var we know about.
  out = out.replace(/\/\/([^\s:/@]+):([^\s@]+)@/g, "//$1:***@");
  const values = Object.entries(env)
    .filter(([name, value]) =>
      typeof value === "string" &&
      value.length >= 8 &&
      /KEY|SECRET|TOKEN|PASSWORD|DSN|HOOK_URL|WEBHOOK|CREDENTIAL/i.test(name))
    .map(([, value]) => value)
    // Longest first, so a value containing another is not partly replaced.
    .sort((a, b) => b.length - a.length);
  for (const value of values) out = out.split(value).join("***");
  return out;
}

/**
 * Sync states that mean "this sync is broken right now".
 *
 * Infisical's `SecretSyncStatus` enum is `pending | running | succeeded |
 * failed` (plus `null` before a sync has ever run). That was read from the
 * open-source backend's `secret-sync-types.ts`, NOT observed against the live
 * API — no call has been made from this branch. The classifier is written so
 * that an unrecognised status skips rather than passes, which is what keeps a
 * wrong enum from becoming a silent green.
 */
export const FAILING_SYNC_STATUSES = new Set(["failed"]);

/**
 * Supabase project is ACTIVE_HEALTHY.
 *
 * Catches the paused-project surprise. A paused project answers reads with
 * errors that read like network flakes, so asserting the status directly is
 * what turns "the app is weird today" into a named cause.
 */
export async function checkProjectStatus({ accessToken, projectRef, fetchImpl = fetch }) {
  const label = "Supabase project is ACTIVE_HEALTHY";
  if (!accessToken || !projectRef) {
    return result("project-status", label, SKIPPED, "SUPABASE_ACCESS_TOKEN / SUPABASE_PROJECT_REF not set");
  }
  const response = await fetchImpl(
    `https://api.supabase.com/v1/projects/${projectRef}`,
    withTimeout({ headers: { Authorization: `Bearer ${accessToken}` } }),
  );
  if (!response.ok) {
    return result("project-status", label, FAIL, `Management API returned HTTP ${response.status}`);
  }
  const data = await response.json();
  const status = data?.status ?? "unknown";
  return status === "ACTIVE_HEALTHY"
    ? result("project-status", label, PASS, `status=${status}`)
    : result("project-status", label, FAIL, `status=${status}, expected ACTIVE_HEALTHY`);
}

/**
 * The project's Auth settings, from the Management API's
 * `GET /v1/projects/{ref}/config/auth`: the one read every Auth check below
 * makes. Returns `{ data }`, or `{ result }` when the check can't assert:
 * SKIPPED without credentials, FAIL on an HTTP error. Each check still makes
 * its own read, so one check's mock or failure never decides another's row.
 */
async function readAuthConfig({ id, label, accessToken, projectRef, fetchImpl }) {
  if (!accessToken || !projectRef) {
    return { result: result(id, label, SKIPPED, "SUPABASE_ACCESS_TOKEN / SUPABASE_PROJECT_REF not set") };
  }
  const response = await fetchImpl(
    `https://api.supabase.com/v1/projects/${projectRef}/config/auth`,
    withTimeout({ headers: { Authorization: `Bearer ${accessToken}` } }),
  );
  if (!response.ok) {
    return { result: result(id, label, FAIL, `Management API returned HTTP ${response.status}`) };
  }
  return { data: await response.json() };
}

/**
 * custom_access_token_hook is enabled.
 *
 * This is the assertion that would have caught #805. Enabling the hook is a
 * dashboard toggle that no migration performs, so it can silently revert (or
 * never be set) while every workflow stays green — and when it is off,
 * ChapterGuard falls back to trusting a client-supplied header.
 */
export async function checkAuthHook({ accessToken, projectRef, fetchImpl = fetch }) {
  const label = "custom_access_token_hook is enabled";
  const read = await readAuthConfig({ id: "auth-hook", label, accessToken, projectRef, fetchImpl });
  if (read.result) return read.result;
  const { data } = read;
  if (data?.hook_custom_access_token_enabled !== true) {
    return result(
      "auth-hook",
      label,
      FAIL,
      "hook_custom_access_token_enabled is not true — ChapterGuard is falling back to the " +
        "client-supplied x-chapter-id header (the pre-#643 trust model). See #805.",
    );
  }
  const uri = data?.hook_custom_access_token_uri ?? "";
  // Enabled-but-pointed-elsewhere is a real state and is not a pass.
  if (!uri.includes("custom_access_token_hook")) {
    return result("auth-hook", label, FAIL, `enabled, but URI points at "${uri}"`);
  }
  return result("auth-hook", label, PASS, `enabled, uri=${uri}`);
}

/**
 * The redirect allow list covers every URL the clients ask GoTrue to send a
 * member back to.
 *
 * GoTrue matches an allow-list entry as a glob, and a bare origin is a glob
 * that matches only itself: `https://app.frapp.live` admits exactly that
 * string, not `https://app.frapp.live/chat`. Every web return address was
 * `${origin}${redirectTo}` — `/chat` by default, `/join?token=…` from an
 * invite — so with only the bare origin listed, GoTrue silently swapped each of
 * those for the Site URL: the email link of the time still signed the member in, but at
 * `/`, and a sign-up made from an invite link arrived without its token. Both
 * hosted projects were in that state until 2026-09-06 (verified with
 * `GET /auth/v1/verify?…&redirect_to=<url>`, which redirects to `redirect_to`
 * when it is allowed and to the Site URL when it is not). Email sends name no
 * return address since #6136, but Google and Apple still do (web's
 * `/auth/callback`), and the mobile app needs `frapp://**` for its OAuth
 * browser fallback (`frapp:///?`). Both are
 * dashboard settings no migration performs, so like the hook above they can
 * revert, or be forgotten on a new project, while every workflow stays green.
 *
 * Read-only: the same GET `checkAuthHook` makes.
 *
 * `site_url` must equal `expectedSiteUrl` (trailing slash ignored). Without
 * this, a project whose Site URL is another origin could still PASS if its
 * allow list held that origin's wildcards.
 */
export async function checkAuthRedirects({
  accessToken,
  projectRef,
  fetchImpl = fetch,
  expectedSiteUrl,
}) {
  const label = "Redirect allow list covers the web app's paths and the mobile scheme";
  const read = await readAuthConfig({ id: "auth-redirects", label, accessToken, projectRef, fetchImpl });
  if (read.result) return read.result;
  const { data } = read;
  const siteUrl = typeof data?.site_url === "string" ? data.site_url.replace(/\/+$/, "") : "";
  if (!siteUrl) {
    return result("auth-redirects", label, FAIL, "site_url is not set");
  }
  const expected = expectedSiteUrl.replace(/\/+$/, "");
  if (siteUrl !== expected) {
    return result(
      "auth-redirects",
      label,
      FAIL,
      `site_url is "${siteUrl}", expected "${expected}" — GoTrue would send members to the wrong host.`,
    );
  }
  const allowed = String(data?.uri_allow_list ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const required = [`${siteUrl}/**`, "frapp://**"];
  const missing = required.filter((entry) => !allowed.includes(entry));
  if (missing.length > 0) {
    return result(
      "auth-redirects",
      label,
      FAIL,
      `uri_allow_list is missing ${missing.map((m) => `"${m}"`).join(" and ")} — a bare origin ` +
        "matches only itself, so GoTrue is dropping the web Google and Apple return paths (and any invite " +
        "token in them) onto the Site URL. See docs/ops/deployment/supabase.md § Auth settings.",
    );
  }
  return result("auth-redirects", label, PASS, `site_url=${siteUrl}; ${required.join(", ")} present`);
}

/**
 * Custom SMTP is on and the send cap is above the hosted 2/hour limit.
 *
 * These are dashboard settings no migration performs. If they revert, the
 * sign-in code / confirm-signup / recovery emails fall back to the hosted mailer and the
 * third member in an hour gets "email rate limit exceeded".
 * Same GET `checkAuthHook` makes. Never put `smtp_pass` in the detail string.
 *
 * `expectedAdminEmail` is the From this check requires. Empty `smtp_host` is a
 * FAIL: SMTP is on (#1824), so unset is a regression, not a state to wait out.
 * It used to SKIP until SMTP was on, which let a switched-off mailer read as a
 * healthy run (#2349).
 */
export const AUTH_SMTP_HOST = "smtp.resend.com";
export const AUTH_SMTP_SENDER_NAME = "Frapp";
export const AUTH_EMAIL_SENT_PER_HOUR_MIN = 300;

/**
 * GoTrue's `rate_limit_email_sent` is emails per hour when it is a number
 * (legacy), or `count/duration` (`300/1h`, `10/30m`) when it is a string.
 * Returns null when the value cannot be parsed.
 */
export function emailsPerHourFromRateLimit(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  const raw = String(value).trim();
  const match = raw.match(/^(\d+(?:\.\d+)?)(?:\/(\d+)(h|m|s))?$/i);
  if (!match) return null;
  const count = Number(match[1]);
  if (!Number.isFinite(count) || count < 0) return null;
  if (!match[2]) return count;
  const quantity = Number(match[2]);
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  const unit = match[3].toLowerCase();
  const hours = unit === "h" ? quantity : unit === "m" ? quantity / 60 : quantity / 3600;
  return count / hours;
}

export async function checkAuthSmtp({
  accessToken,
  projectRef,
  fetchImpl = fetch,
  expectedAdminEmail,
}) {
  const label =
    "Custom SMTP is Resend, the sender is Frapp, and the send cap is at least 300/hour";
  const expectedFrom = expectedAdminEmail.trim().toLowerCase();
  const read = await readAuthConfig({ id: "auth-smtp", label, accessToken, projectRef, fetchImpl });
  if (read.result) return read.result;
  const { data } = read;
  const host = typeof data?.smtp_host === "string" ? data.smtp_host.trim().toLowerCase() : "";
  if (!host) {
    return result(
      "auth-smtp",
      label,
      FAIL,
      `smtp_host is empty — Auth is on the hosted mailer (2 messages/hour). Turn custom SMTP back on: smtp_host=${AUTH_SMTP_HOST}, smtp_sender_name=${AUTH_SMTP_SENDER_NAME} and smtp_admin_email=${expectedFrom}. See #1824.`,
    );
  }
  if (host !== AUTH_SMTP_HOST) {
    return result("auth-smtp", label, FAIL, `smtp_host is "${host}", expected ${AUTH_SMTP_HOST}`);
  }
  const adminEmail =
    typeof data?.smtp_admin_email === "string" ? data.smtp_admin_email.trim().toLowerCase() : "";
  if (adminEmail !== expectedFrom) {
    return result(
      "auth-smtp",
      label,
      FAIL,
      `smtp_admin_email is "${adminEmail || "(empty)"}", expected ${expectedFrom}`,
    );
  }
  const senderName =
    typeof data?.smtp_sender_name === "string" ? data.smtp_sender_name.trim() : "";
  if (senderName !== AUTH_SMTP_SENDER_NAME) {
    return result(
      "auth-smtp",
      label,
      FAIL,
      `smtp_sender_name is "${senderName || "(empty)"}", expected ${AUTH_SMTP_SENDER_NAME}`,
    );
  }
  const perHour = emailsPerHourFromRateLimit(data?.rate_limit_email_sent);
  if (perHour == null) {
    return result(
      "auth-smtp",
      label,
      FAIL,
      `rate_limit_email_sent is unreadable (${JSON.stringify(data?.rate_limit_email_sent)})`,
    );
  }
  if (perHour < AUTH_EMAIL_SENT_PER_HOUR_MIN) {
    return result(
      "auth-smtp",
      label,
      FAIL,
      `rate_limit_email_sent is ${perHour}/hour; need at least ${AUTH_EMAIL_SENT_PER_HOUR_MIN}/hour ` +
        "(the hosted cap is 2/hour even after SMTP is on until this is raised). See #1824.",
    );
  }
  return result(
    "auth-smtp",
    label,
    PASS,
    `host=${host}; from=${adminEmail}; sender=${senderName}; rate_limit_email_sent=${perHour}/hour`,
  );
}

export const AUTH_SIGN_IN_CODE_SUBJECT = "Sign in to Frapp";

/**
 * Inbox titles (`mailer_subjects_*`) must not say Signet, the product's name
 * before ADR-25. Magic Link (Supabase's name for the sign-in code email) is
 * already pinned to {@link AUTH_SIGN_IN_CODE_SUBJECT};
 * this catches sibling subjects (invite, recovery, confirmation, …) the console
 * rename can miss. Returns field keys only — never the subject text,
 * `smtp_pass`, or HTML.
 */
export function leftoverSignetMailerSubjectKeys(data) {
  if (!data || typeof data !== "object") return [];
  return Object.entries(data)
    .filter(
      ([key, value]) =>
        key.startsWith("mailer_subjects_") &&
        typeof value === "string" &&
        /Signet/i.test(value),
    )
    .map(([key]) => key)
    .sort();
}

/**
 * The product name as copy spells it: `Signet`, or `SIGNET` in a heading.
 * ADR-25 keeps "signet" only as the design system's name. What of it can
 * reach an email is lowercase: file names, class names and CSS custom
 * properties (`/brand/signet-emblem-B.png`, `signet-mark`,
 * `--signet-accent-text`). So a case-sensitive match leaves them alone
 * without parsing the HTML. The design system's TypeScript names
 * (`SignetTokens`) and an inlined brand SVG's own text are capitalized and
 * would match, but neither belongs in an Auth email template.
 *
 * It matches anywhere in the body (text, `alt` and `title`, comments,
 * Outlook-only blocks, style content), glued to another word or not. The
 * gaps: the name in lowercase, which the copy never used, and the name split
 * by markup or an entity (`Sig<span>net</span>`, `&#83;ignet`), which no one
 * types.
 */
export const SIGNET_PRODUCT_NAME = /Signet|SIGNET/;

/** The Confirm signup email's inbox title (`docs/ops/deployment/supabase.md`). */
export const AUTH_CONFIRMATION_SUBJECT = "Confirm your Frapp account";

/** Where a template prints the 6-digit code: `{{ .Token }}`. */
export const AUTH_EMAIL_CODE = /\{\{\s*\.Token\s*\}\}/;

/**
 * How many digits an emailed code has. The apps' code boxes take exactly this
 * many (`EMAIL_CODE_LENGTH`, `packages/hooks/src/auth-error-copy.ts`) and the
 * local stack sends this many (`otp_length`, `supabase/config.toml`); a test
 * holds the three equal. A hosted project sets its own in the dashboard
 * (Authentication → Sign In / Providers → Email → "Email OTP Length", 6 to
 * 10), which is `mailer_otp_length` in the Management API's auth config.
 */
export const AUTH_EMAIL_CODE_LENGTH = 6;

/**
 * Anything in a body that makes a link: the template variables that build an
 * auth link (GoTrue's own verify URL, the hashed token a server-side route
 * verifies, the redirect a link lands on, the Site URL), an `href`, or a URL.
 * A code-only email has none of them (#6134).
 */
export const AUTH_EMAIL_LINK = /ConfirmationURL|TokenHash|RedirectTo|SiteURL|href\s*=|https?:\/\//i;

const SIGNET_TEMPLATE_FAULT =
  "still says Signet (a heading, link text, an image's alt or title, a comment or an Outlook-only block; paste the body documented in docs/ops/deployment/supabase.md § Auth settings)";

/**
 * Judge one template body as code-only: it prints `{{ .Token }}`, makes no
 * link, and doesn't spell the product's old name. Returns a reason to fail,
 * or null.
 */
function codeOnlyTemplateFault(field, content) {
  if (!content.trim()) {
    return `${field} is empty — the hosted default is a ConfirmationURL link on *.supabase.co and no code`;
  }
  // The subject is compared exactly, but the body is free text: a heading
  // left on the old name would reach every inbox with nothing red.
  if (SIGNET_PRODUCT_NAME.test(content)) {
    return `${field} ${SIGNET_TEMPLATE_FAULT}`;
  }
  if (!AUTH_EMAIL_CODE.test(content)) {
    return `${field} does not print the 6-digit code ({{ .Token }})`;
  }
  const link = AUTH_EMAIL_LINK.exec(content);
  if (link) {
    return `${field} still makes a link (${link[0]}); every Auth email carries only the code (#6134)`;
  }
  return null;
}

/**
 * Judge the emailed code's length (`mailer_otp_length`). Returns a reason to
 * fail, or null. A response without the field fails rather than passes: it
 * means the API renamed it, and a check that quietly stopped asserting is the
 * silence this file exists to prevent.
 */
function codeLengthFault(data) {
  if (!data || typeof data !== "object" || !Object.hasOwn(data, "mailer_otp_length")) {
    return (
      "the Management API's auth config has no mailer_otp_length field, so this check can't " +
      "tell how many digits the emailed code has. Find the field's new name in the " +
      "config/auth response and update checkAuthEmailCode."
    );
  }
  const length = data.mailer_otp_length;
  if (length !== AUTH_EMAIL_CODE_LENGTH) {
    return (
      `mailer_otp_length is ${JSON.stringify(length)}, but the apps' code boxes take exactly ` +
      `${AUTH_EMAIL_CODE_LENGTH} digits, so nobody can sign in or sign up with an emailed code. ` +
      'Set Authentication → Sign In / Providers → Email → "Email OTP Length" to ' +
      `${AUTH_EMAIL_CODE_LENGTH}.`
    );
  }
  return null;
}

function templateContent(data, field) {
  return typeof data?.[field] === "string" ? data[field] : "";
}

function templateSubject(data, field) {
  return typeof data?.[field] === "string" ? data[field].trim() : "";
}

/**
 * Every Auth email carries a 6-digit code and no link (#6134, Paul
 * 2026-11-26). GoTrue sends
 * **Magic Link** (Supabase's name for the sign-in code email; its fields are
 * `mailer_*_magic_link*`) to a confirmed address and
 * **Confirm signup** to a new one, and both are what the apps send, so both
 * are judged: the body prints `{{ .Token }}`, makes no link
 * ({@link AUTH_EMAIL_LINK}), and doesn't spell the product's old name
 * ({@link SIGNET_PRODUCT_NAME}); the Magic Link subject is
 * {@link AUTH_SIGN_IN_CODE_SUBJECT} and the Confirm signup subject
 * {@link AUTH_CONFIRMATION_SUBJECT}. No `mailer_subjects_*` may say Signet
 * either. The code itself has {@link AUTH_EMAIL_CODE_LENGTH} digits
 * (`mailer_otp_length`): production sent 8 until 2026-12-18 while the apps
 * took 6, so no emailed code could be entered there, with every run green. Invite, recovery and email change aren't sent by either app (no
 * password reset or email change exists, `spec/behavior/observability.md`), so
 * they aren't judged.
 *
 * Dashboard-only; the same GET `checkAuthSmtp` makes. Never put `smtp_pass`
 * or a template's HTML in the detail string. Judged whether or not
 * `smtp_host` is set: an empty host is `checkAuthSmtp`'s FAIL.
 */
export async function checkAuthEmailCode({
  accessToken,
  projectRef,
  fetchImpl = fetch,
}) {
  const label = "Auth emails carry a 6-digit code and no link";
  const fail = (detail) => result("auth-email-code", label, FAIL, detail);
  const read = await readAuthConfig({ id: "auth-email-code", label, accessToken, projectRef, fetchImpl });
  if (read.result) return read.result;
  const { data } = read;
  const leftoverSubjects = leftoverSignetMailerSubjectKeys(data);
  if (leftoverSubjects.length > 0) {
    return fail(`mailer_subjects contain Signet: ${leftoverSubjects.join(", ")}`);
  }
  const subject = templateSubject(data, "mailer_subjects_magic_link");
  if (subject !== AUTH_SIGN_IN_CODE_SUBJECT) {
    return fail(
      `mailer_subjects_magic_link is "${subject || "(empty)"}", expected "${AUTH_SIGN_IN_CODE_SUBJECT}"`,
    );
  }
  const signInCode = templateContent(data, "mailer_templates_magic_link_content");
  const confirmation = templateContent(data, "mailer_templates_confirmation_content");

  const signInCodeFault = codeOnlyTemplateFault("mailer_templates_magic_link_content", signInCode);
  if (signInCodeFault) return fail(signInCodeFault);
  const confirmSubject = templateSubject(data, "mailer_subjects_confirmation");
  if (confirmSubject !== AUTH_CONFIRMATION_SUBJECT) {
    return fail(
      `mailer_subjects_confirmation is "${confirmSubject || "(empty)"}", expected "${AUTH_CONFIRMATION_SUBJECT}"`,
    );
  }
  const confirmFault = codeOnlyTemplateFault("mailer_templates_confirmation_content", confirmation);
  if (confirmFault) return fail(confirmFault);
  const lengthFault = codeLengthFault(data);
  if (lengthFault) return fail(lengthFault);
  return result(
    "auth-email-code",
    label,
    PASS,
    `subjects=${subject} / ${confirmSubject}; code only; ${AUTH_EMAIL_CODE_LENGTH} digits`,
  );
}

/**
 * Email confirmations are required: GoTrue sets `email_confirmed_at` only once
 * the address's owner follows the confirmation link.
 *
 * `GET /v1/invites/mine` (#3776) hands a pending invite's token to any account
 * whose `email_confirmed_at` is set for the address the invite was emailed to,
 * and the token is the whole credential at redeem. With autoconfirm on, GoTrue
 * stamps `email_confirmed_at` at sign-up, so anyone who signs up as an
 * invitee's address would be handed that invite. It is a dashboard toggle
 * (Authentication → Sign In / Providers → Email → "Confirm email"), and before
 * this check nothing would have noticed it change.
 *
 * `mailer_autoconfirm` is the field's name in the Management API's
 * `GET /v1/projects/{ref}/config/auth` response. Only `false` passes. A
 * response without the field FAILs, for the reason given on
 * {@link checkAuthLeakedPassword}.
 *
 * Read-only: the same GET the other Auth checks make ({@link readAuthConfig}).
 */
export async function checkAuthEmailConfirm({ accessToken, projectRef, fetchImpl = fetch }) {
  const id = "auth-email-confirm";
  const label = "Email confirmations are required";
  const read = await readAuthConfig({ id, label, accessToken, projectRef, fetchImpl });
  if (read.result) return read.result;
  const { data } = read;
  if (!data || typeof data !== "object" || !Object.hasOwn(data, "mailer_autoconfirm")) {
    return result(
      id,
      label,
      FAIL,
      "the Management API's auth config has no mailer_autoconfirm field, so this check can't " +
        "tell whether email confirmations are required. Find the field's new name in the " +
        "config/auth response and update checkAuthEmailConfirm.",
    );
  }
  const autoconfirm = data.mailer_autoconfirm;
  if (autoconfirm !== false) {
    return result(
      id,
      label,
      FAIL,
      `mailer_autoconfirm is ${JSON.stringify(autoconfirm)}, so Supabase Auth marks an address ` +
        "confirmed without its owner, and GET /v1/invites/mine would hand that account the " +
        "invites emailed to the address (#3776). Turn on Authentication → Sign In / Providers → " +
        'Email → "Confirm email".',
    );
  }
  return result(id, label, PASS, "mailer_autoconfirm=false");
}

/**
 * Leaked-password protection is on: GoTrue rejects a password that appears in
 * HaveIBeenPwned's Pwned Passwords list.
 *
 * Mobile sign-in is `signInWithPassword`, so with this off a member can pick a
 * password already in credential-stuffing lists. It is a dashboard toggle no
 * migration performs (Authentication → Sign In / Providers → Email → "Prevent
 * use of leaked passwords"; Supabase offers it on the Pro plan and up). It was
 * off on both projects, on `frapp-prod` from about 2026-09-08, with every
 * workflow green, and was found only because a routine happened to read the
 * security advisor (#2289). The owner turned it on for both on 2026-09-29.
 *
 * `password_hibp_enabled` is the field's name in the Management API's
 * `GET /v1/projects/{ref}/config/auth` response schema: a required
 * `boolean | null`, the same response the checks above read. Only `true`
 * passes: `null` is a project that never set it. A response without the field
 * FAILs rather than skips: it means the API renamed it, and a check that
 * quietly stopped asserting is the silence this file exists to prevent.
 *
 * Read-only: the same GET the other Auth checks make ({@link readAuthConfig}).
 */
export async function checkAuthLeakedPassword({ accessToken, projectRef, fetchImpl = fetch }) {
  const id = "auth-leaked-password";
  const label = "Leaked-password protection is on";
  const read = await readAuthConfig({ id, label, accessToken, projectRef, fetchImpl });
  if (read.result) return read.result;
  const { data } = read;
  if (!data || typeof data !== "object" || !Object.hasOwn(data, "password_hibp_enabled")) {
    return result(
      id,
      label,
      FAIL,
      "the Management API's auth config has no password_hibp_enabled field, so this check can't " +
        "tell whether leaked-password protection is on. Find the field's new name in the " +
        "config/auth response and update checkAuthLeakedPassword.",
    );
  }
  const enabled = data.password_hibp_enabled;
  if (enabled !== true) {
    return result(
      id,
      label,
      FAIL,
      `password_hibp_enabled is ${JSON.stringify(enabled)}, so Supabase Auth accepts passwords ` +
        "known from breaches. Turn on Authentication → Sign In / Providers → Email → " +
        '"Prevent use of leaked passwords" (Pro plan and up). See #2289.',
    );
  }
  return result(id, label, PASS, "password_hibp_enabled=true");
}

/**
 * Every Infisical secret sync reports a succeeded status.
 *
 * One workspace holds every environment's syncs. A sync that names another
 * environment than `envSlug` is left out; one that names none is judged, so a
 * renamed field checks too much rather than nothing.
 *
 * Catches the #834 class: a sync failing *now*. It deliberately does not claim
 * more than that — SECRETS_MANAGEMENT.md records the hard-won caveat that "a
 * sync that reports Failed today tells you nothing about what it delivered
 * before it broke — check the destination, not the sync status." So a green
 * here means "no sync is currently broken", not "the destinations are correct".
 */
export async function checkInfisicalSyncs({
  clientId,
  clientSecret,
  projectId,
  envSlug,
  fetchImpl = fetch,
  redact = redactSecrets,
}) {
  const label = "Every Infisical secret sync reports succeeded";
  if (!clientId || !clientSecret || !projectId) {
    return result("infisical-syncs", label, SKIPPED, "INFISICAL_CLIENT_ID / _CLIENT_SECRET / INFISICAL_PROJECT_ID not set");
  }

  const loginResponse = await fetchImpl(
    "https://app.infisical.com/api/v1/auth/universal-auth/login",
    withTimeout({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
    }),
  );
  if (!loginResponse.ok) {
    // 401 here is the #696 signature. Say which of the two causes it is not,
    // because "invalid credentials" reads as revoked when it is usually the
    // wrong ID pasted in (identity ID vs Client ID).
    return result(
      "infisical-syncs",
      label,
      FAIL,
      `universal-auth login returned HTTP ${loginResponse.status}. The credential is present but ` +
        "rejected: revoked, rotated, expired, or INFISICAL_CLIENT_ID holds the identity ID " +
        "rather than the Universal Auth Client ID. See SECRETS_MANAGEMENT.md and #696.",
    );
  }
  const { accessToken } = await loginResponse.json();

  const syncResponse = await fetchImpl(
    `https://app.infisical.com/api/v1/secret-syncs?projectId=${encodeURIComponent(projectId)}`,
    withTimeout({ headers: { Authorization: `Bearer ${accessToken}` } }),
  );
  if (!syncResponse.ok) {
    return result("infisical-syncs", label, FAIL, `secret-syncs returned HTTP ${syncResponse.status}`);
  }
  const payload = await syncResponse.json();
  const all = payload?.secretSyncs ?? null;
  if (!Array.isArray(all)) {
    // Fail closed. An unrecognised shape must not read as "no failing syncs" —
    // that is precisely the silent-green this whole workflow exists to end.
    return result(
      "infisical-syncs",
      label,
      FAIL,
      "could not interpret the secret-syncs response; expected { secretSyncs: [...] }",
    );
  }
  const syncs = all.filter((sync) => (sync?.environment?.slug ?? envSlug) === envSlug);
  if (syncs.length === 0) {
    return result(
      "infisical-syncs",
      label,
      FAIL,
      `no secret sync returned for ${envSlug} — the project is expected to have one (SECRETS_MANAGEMENT.md §5)`,
    );
  }

  // Infisical's SecretSyncStatus enum is `pending | running | succeeded |
  // failed` (read from the open-source backend's secret-sync-types.ts, not
  // observed live), plus null for a sync that has never run.
  //
  // Classification is deliberately three-way and closed at both ends:
  //   any `failed`            -> FAIL
  //   every sync `succeeded`  -> PASS
  //   anything else           -> SKIPPED (we cannot assert the property)
  //
  // The middle case matters twice over. Calling "not succeeded" broken would
  // open a P1 for a sync caught mid-window, or for one flipped back to
  // `pending` by the daily retry sweep in Infisical's queue worker (read from
  // its source, not observed here). But calling it PASS is worse: a status
  // this code does not recognise — or a sync wedged in `pending` because its
  // destination token was revoked — would report green while not delivering,
  // which is the #834 signature going undetected. A skip asserts nothing,
  // reds nothing, and cannot close an open alert, which is the honest answer.
  const statusOf = (sync) => String(sync?.syncStatus ?? "").toLowerCase();
  const failedSyncs = syncs.filter((sync) => FAILING_SYNC_STATUSES.has(statusOf(sync)));
  const settled = syncs.filter((sync) => statusOf(sync) === "succeeded");

  if (failedSyncs.length > 0) {
    const names = failedSyncs.map(
      (s) =>
        `${s?.name ?? "unnamed"}=${s?.syncStatus}` +
        // lastSyncMessage carries the provider's actual error text — the thing
        // that says WHICH branch or scope broke.
        (s?.lastSyncMessage ? ` (${redact(String(s.lastSyncMessage))})` : ""),
    );
    return result("infisical-syncs", label, FAIL, `failing syncs: ${names.join(", ")}`);
  }
  if (settled.length < syncs.length) {
    const unsettled = syncs
      .filter((sync) => statusOf(sync) !== "succeeded")
      .map((s) => `${s?.name ?? "unnamed"}=${s?.syncStatus ?? "never-run"}`);
    return result(
      "infisical-syncs",
      label,
      SKIPPED,
      `cannot assert every sync succeeded — ${unsettled.join(", ")}`,
    );
  }
  return result("infisical-syncs", label, PASS, `all ${settled.length} syncs succeeded`);
}
