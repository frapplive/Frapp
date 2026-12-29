#!/usr/bin/env node
// What Google makes of the public site, asked weekly and after each Promote
// (#9329). Each run:
//
//   1. reads the sitemaps the live robots.txt names, and every page in them;
//   2. opens each page, which has to answer and not say `noindex`;
//   3. hands Google the sitemaps, and asks it about each page;
//   4. checks the web app isn't listed while its switch in
//      packages/validation/search-indexing.mjs is off.
//
// Step 2 is there because Google answers from its last visit, which can be
// weeks old: only opening the page shows what the release that just went out
// did to it.
//
// ── What raises the alert ───────────────────────────────────────────────────
// A page that is blocked, broken or listed under another address, a sitemap
// Google found errors in, an app page that is listed, and anything that
// couldn't be read, since a check that lost its access must not look like a
// clean site. A page Google simply hasn't listed counts only after
// LEFT_OUT_AFTER_DAYS: a new page is normally left out for a while. Until then
// it is in the run's summary.
//
// One alert holds the list. A run comments on it only when the list changed,
// and closes it when the list is empty.
//
// ── What it can't do ────────────────────────────────────────────────────────
// Google has no API for Search Console's "Request indexing" and "Validate fix"
// buttons. Those stay with the owner.
//
// ── Sign-in ─────────────────────────────────────────────────────────────────
// No key: the job signs in as `frapp-search`, which holds no role in the Google
// project. Its access is being an owner of the Search Console property, which it
// proves with a DNS record. scripts/gcp/search-console.sh sets that up.
//
// Env inputs:
//   GITHUB_TOKEN         — required (issues: write), for the alert issue
//   GITHUB_REPOSITORY    — required, owner/repo
//   ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN
//                        — set by GitHub on a job with `id-token: write`
//   RUN_URL              — optional, html_url of this run
//   GITHUB_STEP_SUMMARY  — optional, written when present
//
// Exit codes:
//   0 — nothing is wrong, and no alert is open (any that was is now closed)
//   1 — something is wrong or unreadable (the alert is raised), or the alert
//       issue could not be written, read or closed
//
// Unit tests: scripts/ci/__tests__/search-console.test.mjs
// (`npm run test:ci-scripts`).

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

import { SEARCH_INDEXING } from "../../packages/validation/search-indexing.mjs";
import { defineAlert, findAlertIssuesDetailed, markerLine, raiseAlert, resolveAlert } from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { providerIdsFor } from "./lib/environments.mjs";
import { googleAccessToken, readGoogleJson } from "./lib/gcp.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { oneLine } from "./lib/one-line.mjs";
import { HOSTS } from "./lib/release-rings.mjs";

const SITE = `https://${HOSTS.landing}`;
/** Pages of the web app a signed-out visitor, or a search engine, can land on. */
export const APP_PAGES = ["/", "/join", "/sign-in"].map((path) => `https://${HOSTS.stable}${path}`);

/** The Search Console property: the whole domain, every host under it. */
export const PROPERTY = "sc-domain:frapp.live";
const API = "https://searchconsole.googleapis.com";
const SCOPE = "https://www.googleapis.com/auth/webmasters";
// Submitting a sitemap twice and asking about a page twice both change nothing.
const RETRY_METHODS = new Set(["GET", "PUT", "POST"]);
/** Google looks a page up while the request waits, which can take far longer than a plain read. */
const GOOGLE_TIMEOUT_MS = 30_000;
/**
 * How long a run spends on pages. When the site or Google stalls, what is left
 * is reported instead of asked, so the alert goes out before the job's own limit
 * stops it. That limit is twice this, for the last page, the sign-in, the
 * sitemaps and the alert, each with its own retries.
 */
export const PAGES_LIMIT_MS = 15 * 60_000;

/** How much of a problem's text is kept: Google's reason, without letting a bad day outgrow an issue's body. */
const PROBLEM_LIMIT = 300;

/** How long Google may leave a page out before that is worth saying. */
export const LEFT_OUT_AFTER_DAYS = 42;
/** The first day the live site let Google read both sitemaps. No page is older than this to Google. */
export const LISTED_SINCE = "2026-12-28";

// Title is the lookup key: it must stay stable. The label and assignee come
// from lib/alert-issue.mjs, like every other watchdog's.
export const ALERT = defineAlert({
  title: "The site's Google listing has a problem, or could not be checked",
  labels: ["area:landing", "P3"],
});

// ── The site ────────────────────────────────────────────────────────────────

async function readText(url, fetchImpl) {
  const response = await fetchWithRetry(url, {}, { fetchImpl });
  const text = await response.text();
  if (!response.ok) throw new Error(`it answers HTTP ${response.status}`);
  return text;
}

/** The sitemaps a robots.txt names. */
export function sitemapsIn(robots) {
  return [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map((match) => match[1]);
}

/** The page addresses a sitemap lists. */
export function pagesIn(sitemap) {
  return [...sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => match[1].replaceAll("&amp;", "&"));
}

const HIDES = /\bnoindex\b/i;

/** What a visitor who opens the page now finds wrong with it, or "". */
async function faultOnThePage(page, fetchImpl) {
  const response = await fetchWithRetry(page, { redirect: "manual" }, { fetchImpl });
  if (response.status !== 200) return `opening it answers HTTP ${response.status}`;
  const html = await response.text();
  const metas = (html.match(/<meta\b[^>]*>/gi) ?? []).filter((tag) => /\bname=["'](?:robots|googlebot)["']/i.test(tag));
  if (HIDES.test(response.headers.get("x-robots-tag") ?? "") || metas.some((tag) => HIDES.test(tag))) {
    return "it tells search engines not to list it";
  }
  return "";
}

// ── How old a page is ───────────────────────────────────────────────────────

/** The address path a source file is served at, or null for a file that isn't a page. */
function pathOf(file) {
  const landing = file.match(/^apps\/landing\/app\/(?:(.+)\/)?page\.tsx$/);
  if (landing) return `/${landing[1] ?? ""}`;
  const help = file.match(/^(help(?:\/.+)?)\.mdx$/);
  return help ? `/${help[1].replace(/\/index$/, "")}` : null;
}

/**
 * The day each page's file was last added, by address path, from
 * `git log --diff-filter=A --format=@%cs --name-only`, newest first. A page that
 * moved counts from its move, because to Google the new address is a new page.
 */
export function addedDatesIn(log) {
  const added = new Map();
  let day = "";
  for (const line of log.split("\n")) {
    if (line.startsWith("@")) day = line.slice(1);
    const path = pathOf(line);
    if (path && !added.has(path)) added.set(path, day);
  }
  return added;
}

function readAddedDates() {
  const args = ["log", "--no-renames", "--diff-filter=A", "--format=@%cs", "--name-only", "--", "apps/landing/app", "help"];
  return addedDatesIn(execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
}

/** Has Google had long enough to list this page? One with no known date counts from LISTED_SINCE. */
export function isDue({ page, added, now }) {
  const since = [added.get(new URL(page).pathname) ?? "", LISTED_SINCE].sort().at(-1);
  return now - new Date(`${since}T00:00:00Z`) >= LEFT_OUT_AFTER_DAYS * 86_400_000;
}

// ── Google ──────────────────────────────────────────────────────────────────

/** One Search Console call. Throws with Google's own reason on a refusal. */
function searchConsole({ accessToken, fetchImpl }) {
  return async (method, path, body) => {
    const response = await fetchWithRetry(
      `${API}${path}`,
      {
        method,
        headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
      { fetchImpl, retryMethods: RETRY_METHODS, timeoutMs: GOOGLE_TIMEOUT_MS },
    );
    return readGoogleJson(response, "Search Console");
  };
}

const sitemapsPath = `/webmasters/v3/sites/${encodeURIComponent(PROPERTY)}/sitemaps`;

/** What Google saw on its last visit to a page: the API's `indexStatusResult`. */
async function askAbout(page, ask) {
  const body = await ask("POST", "/v1/urlInspection/index:inspect", {
    inspectionUrl: page,
    siteUrl: PROPERTY,
    languageCode: "en-US",
  });
  const seen = body.inspectionResult?.indexStatusResult;
  if (!seen?.verdict) throw new Error("Google's answer says nothing about it");
  return seen;
}

const sameAddress = (a, b) => new URL(a).href.replace(/\/$/, "") === new URL(b).href.replace(/\/$/, "");

/** What stopped Google on its last visit to a page it should list, or "". */
export function faultGoogleSaw(page, seen) {
  if (seen.robotsTxtState === "DISALLOWED") return "robots.txt turned Google away";
  if (seen.indexingState?.startsWith("BLOCKED")) return `the page told Google not to list it (${seen.indexingState})`;
  if (seen.pageFetchState && !["SUCCESSFUL", "PAGE_FETCH_STATE_UNSPECIFIED"].includes(seen.pageFetchState)) {
    return `Google couldn't open it (${seen.pageFetchState})`;
  }
  if (seen.googleCanonical && !sameAddress(seen.googleCanonical, page)) return `Google lists it as ${seen.googleCanonical}`;
  return seen.verdict === "FAIL" ? `Google reports an error: ${seen.coverageState}` : "";
}

/** Is the page in Google's results? A blocked page can be, as a bare address. */
export function isListed(seen) {
  return seen.verdict === "PASS" || /^(submitted and )?indexed\b/i.test(seen.coverageState ?? "");
}

// ── The check ───────────────────────────────────────────────────────────────

/**
 * Everything wrong, and the pages still waiting for Google. A problem is
 * `{ where, what, kind, lastVisit }`; `kind` stands in for `what` when telling
 * whether the list changed, for wording Google varies from week to week.
 */
async function checkSite({ fetchImpl, signIn, added, clock, indexing }) {
  const started = clock();
  const problems = [];
  const waiting = [];
  let listed = 0;
  const report = (where, what, { kind = what, lastVisit = "" } = {}) =>
    problems.push({ where, what: oneLine(what).slice(0, PROBLEM_LIMIT), kind, lastVisit });
  /** A step whose failure is a problem of its own: null, and the reason is reported. */
  const attempt = async (where, step, failed = "couldn't be read") => {
    try {
      return await step();
    } catch (error) {
      report(where, `${failed}: ${error.message}`, { kind: failed });
      return null;
    }
  };
  /** `step` for each page in turn, until the time is up. */
  const forEachPage = async (list, missed, step) => {
    for (const [done, page] of list.entries()) {
      if (clock() - started >= PAGES_LIMIT_MS) {
        report("This check", `ran out of time, with ${list.length - done} of ${list.length} pages ${missed}`, { kind: missed });
        return;
      }
      await step(page);
    }
  };

  const sitemaps = [];
  const pages = [];
  if (indexing.landing) {
    const robots = `${SITE}/robots.txt`;
    const named = await attempt(robots, async () => sitemapsIn(await readText(robots, fetchImpl)));
    if (named?.length === 0) report(robots, "names no sitemap");
    for (const sitemap of named ?? []) {
      sitemaps.push(sitemap);
      const found = await attempt(sitemap, async () => pagesIn(await readText(sitemap, fetchImpl)));
      if (found?.length === 0) report(sitemap, "lists no pages");
      pages.push(...(found ?? []));
    }
  }
  await forEachPage(pages, "not opened", async (page) => {
    const fault = await attempt(page, () => faultOnThePage(page, fetchImpl));
    if (fault) report(page, fault);
  });

  // Signing in and the first read fail together when the access is gone, so
  // that is said once, not once per page.
  const google = await attempt("Search Console", async () => {
    const ask = searchConsole({ accessToken: await signIn(), fetchImpl });
    return { ask, known: (await ask("GET", sitemapsPath)).sitemap ?? [] };
  });
  if (!google) return { problems, waiting, listed };

  for (const sitemap of sitemaps) {
    // Read before the submission, which sets the sitemap back to unread.
    const errors = Number(google.known.find((entry) => entry.path === sitemap)?.errors ?? 0);
    if (errors > 0) report(sitemap, `Google found ${errors} ${errors === 1 ? "error" : "errors"} in it`);
    const submit = () => google.ask("PUT", `${sitemapsPath}/${encodeURIComponent(sitemap)}`);
    await attempt(sitemap, submit, "Google wouldn't take it");
  }
  const hidden = indexing.web ? [] : APP_PAGES;
  await forEachPage([...hidden, ...pages], "not asked about", async (page) => {
    const seen = await attempt(page, () => askAbout(page, google.ask));
    if (!seen) return;
    const lastVisit = seen.lastCrawlTime?.slice(0, 10) ?? "";
    if (hidden.includes(page)) {
      if (isListed(seen)) report(page, "Google lists it, and the app is meant to stay hidden", { lastVisit });
      return;
    }
    const fault = faultGoogleSaw(page, seen);
    if (fault) report(page, fault, { lastVisit });
    else if (isListed(seen)) listed += 1;
    else if (isDue({ page, added, now: started })) report(page, `Google left it out: ${seen.coverageState}`, { kind: "left out", lastVisit });
    else waiting.push({ where: page, what: oneLine(seen.coverageState), lastVisit });
  });
  return { problems, waiting, listed };
}

// ── Reporting ───────────────────────────────────────────────────────────────

const MARKER_PREFIX = "<!-- search-console:";

/** The hidden line the alert's body keeps its list in, so a later run can tell whether it changed. */
export function markerFor(problems) {
  const keys = problems.map(({ where, kind }) => `${where} ${kind}`).sort();
  return `${MARKER_PREFIX} ${createHash("sha256").update(keys.join("\n")).digest("hex").slice(0, 16)} -->`;
}

function buildTable(rows) {
  const cell = (text) => text.replaceAll("|", "\\|");
  return [
    "| Where | What | Google's last visit |",
    "| --- | --- | --- |",
    ...rows.map(({ where, what, lastVisit }) => `| ${cell(where)} | ${cell(what)} | ${lastVisit} |`),
  ].join("\n");
}

const runLine = (runUrl) => (runUrl ? `Run: ${runUrl}` : "");

function buildIssueBody({ problems, runUrl }) {
  return [
    "The Google check (`search-console.yml`) runs weekly and after each Promote. Its last run found:",
    "",
    buildTable(problems),
    "",
    "**A page that is blocked, or doesn't open.** Fix the page. Google's answer is from its last visit, so after the fix " +
      "goes live, open [Search Console](https://search.google.com/search-console), paste the address in the bar at the top " +
      "and press **Request indexing**.",
    "",
    `**A page Google left out.** It is still not listed ${LEFT_OUT_AFTER_DAYS} days after it was added. Usually little links to ` +
      "it, or it says little that another page doesn't.",
    "",
    "**Search Console couldn't be read.** HTTP 403 means the check's Google account no longer owns the `frapp.live` " +
      "property. It proves that with a `google-site-verification` DNS record of its own, so look for that first. " +
      "`scripts/gcp/search-console.sh` shows the record it needs and puts the account back.",
    "",
    "The first run that finds nothing closes this.",
    "",
    runLine(runUrl),
    "",
    markerFor(problems),
  ].join("\n");
}

function buildCommentBody({ problems, runUrl, reopened }) {
  return [reopened ? "**Reopened.** The check found:" : "The list changed. Now:", "", buildTable(problems), "", runLine(runUrl)]
    .join("\n")
    .trim();
}

function buildRecoveryBody({ listed, runUrl }) {
  return [`**Cleared.** Nothing is wrong. Google lists ${listed} pages.`, "", runLine(runUrl)].join("\n").trim();
}

function buildSummary({ problems, waiting, listed, action }) {
  const part = (title, rows) => (rows.length > 0 ? ["", `### ${title}`, "", buildTable(rows)] : []);
  return [
    "## Google check",
    "",
    `Google lists **${listed}** pages. Problems: **${problems.length}**. Waiting for Google: ${waiting.length}. Alert: ${action}.`,
    ...part("Problems", problems),
    ...part(`Not listed yet, and newer than ${LEFT_OUT_AFTER_DAYS} days`, waiting),
  ].join("\n");
}

function defaultWriteSummary(markdown) {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (path) appendFileSync(path, `${markdown}\n`);
}

// ── Run ─────────────────────────────────────────────────────────────────────

/** Sign in as the search account, through this job's GitHub identity. */
function signInToGoogle({ env, fetchImpl }) {
  const { automationProvider: provider, searchAccount: serviceAccount } = providerIdsFor("production");
  return googleAccessToken({ provider, serviceAccount, scope: SCOPE, env, fetchImpl });
}

/** Raise, leave or close the alert. Returns the action: one of lib/alert-issue.mjs's, or "unchanged". */
async function updateAlert({ token, repo, fetchImpl, problems, listed, runUrl, logger }) {
  const lookup = await findAlertIssuesDetailed({ token, repo, fetchImpl, alert: ALERT });
  const common = { token, repo, fetchImpl, alert: ALERT, lookup };
  if (problems.length === 0) {
    return (await resolveAlert({ ...common, buildRecoveryBody: () => buildRecoveryBody({ listed, runUrl }) })).action;
  }
  const open = lookup.issues.find((issue) => issue.state === "open");
  if (open && markerLine(open.body, MARKER_PREFIX) === markerFor(problems)) return "unchanged";
  const raised = await raiseAlert({
    ...common,
    buildIssueBody: () => buildIssueBody({ problems, runUrl }),
    buildCommentBody: ({ reopened }) => buildCommentBody({ problems, runUrl, reopened }),
    // The body holds the list and its marker, so it has to track this run.
    refreshBodyOnRaise: true,
  });
  if (raised.bodyRefreshFailed) {
    logger.log("::warning::The comment was posted, but the alert's body still holds the old list, so the next run comments again.");
  }
  return raised.action;
}

/** Check the site, then raise, leave or close the alert. Returns `{ problems, waiting, listed, action }`. */
export async function runSearchConsole({
  token,
  repo,
  env = process.env,
  fetchImpl = fetch,
  signIn = () => signInToGoogle({ env, fetchImpl }),
  added = readAddedDates(),
  clock = Date.now,
  indexing = SEARCH_INDEXING,
  runUrl = env.RUN_URL ?? "",
  writeSummary = defaultWriteSummary,
  logger = console,
} = {}) {
  const found = await checkSite({ fetchImpl, signIn, added, clock, indexing });
  for (const { where, what } of found.problems) logger.log(`::error::${where}: ${what}`);
  for (const { where, what } of found.waiting) logger.log(`[search-console] waiting for Google: ${where}: ${what}`);

  const action = await updateAlert({ token, repo, fetchImpl, ...found, runUrl, logger });
  if (action === "failed") logger.log("::error::The alert issue could not be written or closed.");
  if (action === "unread") logger.log("::error::The alert issues could not be read, so none was closed.");
  logger.log(`[search-console] ${found.listed} pages listed, ${found.problems.length} problems, alert: ${action}`);
  writeSummary(buildSummary({ ...found, action }));
  return { ...found, action };
}

/** 0 only when nothing is wrong and no alert is left open. */
export function exitCodeFor({ problems, action }) {
  return problems.length === 0 && (action === "none" || action === "closed") ? 0 : 1;
}

if (isInvokedDirectly(import.meta.url)) {
  try {
    const token = requireEnv("GITHUB_TOKEN");
    const repo = requireEnv("GITHUB_REPOSITORY");
    process.exitCode = exitCodeFor(await runSearchConsole({ token, repo }));
  } catch (error) {
    console.error(`::error::${oneLine(error.message)}`);
    process.exitCode = 1;
  }
}
