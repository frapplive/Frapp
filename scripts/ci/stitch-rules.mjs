#!/usr/bin/env node
// Stitch rules (#7774): the check a Stitch Loop pull request runs into before a
// person has to. Google's Stitch Loop opens pull requests as
// `google-labs-stitch[bot]` on `stitch/…` branches, and it pushes a fix when a
// check on its pull request fails (docs/ci-cd/stitch-loop.md). A rule it is
// only told in its workspace skill is one it may skip; a rule written as a
// failing check with one plain sentence saying what to change is one it repairs
// by itself. So each failure below is one sentence that names the fix.
//
// Three rules, all reported at once, never stopping at the first:
//
// 1. Lane. The body's first line is `Lane: Fast`, `Lane: Core` or `Lane: Hold`
//    (its second line when the first is `Stacked on #N`), or a commit message of
//    the pull request has a `Lane:` line, for when Stitch cannot edit a body. The
//    strictest lane stated counts, and it is not lower than the lane its paths
//    take. The paths' lane comes from apps/console/src/stitch-lanes.ts, imported
//    here, so the console's lane chip and this check cannot disagree about a path.
// 2. Overlap. No file it changes is also changed by an open pull request opened
//    before it (from this repository's own branches, not a draft), unless that
//    one is in the stack it sits on: its base is that pull request's branch, or
//    the branch of one further down, and its body begins `Stacked on #N` naming
//    the nearest. The earlier pull request wins: only the later one goes red, and
//    it clears itself by waiting for the earlier one to merge and running
//    `npm run merge:main`. Files merge:main settles by itself do not count
//    (`settledByMerge`).
// 3. Spec. When it changes non-test code under `apps/api/src` or `packages/`
//    and its body says `Spec impact: None` or `Docs impact: None`, every page in
//    `spec/` or `docs/` that mentions a name it changes (a function or class in a
//    changed line or hunk header, or the file's stem) is either changed by it or
//    named in its body (or on a `Spec checked:` line of a commit message). Every
//    such page is named in one run. Naming a page is a one-line fix that says "I
//    read it and it still holds", which is what keeps the rule's false positives
//    cheap.
//
// Posture: advisory (docs/ci-cd/quality-gates.md). It runs from
// .github/workflows/stitch-rules.yml on `workflow_run` of PR base guard, so it
// never shows on a pull request that is not Stitch's, and it runs from main's
// copy of this file, so a Stitch branch cannot change its own rules. It posts
// its verdict as a check run named "Stitch rules" on the pull request's head.
//
// Env inputs:
//   GITHUB_TOKEN       required; pull-requests read, checks write
//   GITHUB_REPOSITORY  owner/name
//   PULL_NUMBER        the pull request, when the workflow_run payload names it
//   HEAD_BRANCH        its head branch, to find it when the payload does not
//   GITHUB_STEP_SUMMARY  where the job summary goes
//   STITCH_RULES_DRY_RUN=1  print the verdict, post no check run
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { LANE_WORD, LANES, STITCH_LOGIN, laneOf, pinOnly } from "../../apps/console/src/stitch-lanes.ts";
import { CONTRACT_ARTIFACTS } from "../check-api-contract-drift.mjs";
import { ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** The check run's name on the pull request. */
export const CHECK_NAME = "Stitch rules";

/** The branch prefix Stitch's pull requests use. */
export const STITCH_BRANCH_PREFIX = "stitch/";

/** Whether a pull request is Stitch's: its head branch or its author says so. */
export const isStitchPull = ({ headRef, author }) => String(headRef ?? "").startsWith(STITCH_BRANCH_PREFIX) || author === STITCH_LOGIN;

/** The lines of a body that have any text, trimmed, with HTML comments and markdown emphasis taken off. */
function bodyLines(body) {
  const text = String(body ?? "").replace(/<!--[\s\S]*?-->/g, "");
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/[*_`]/g, "").trim())
    .filter(Boolean);
}

const LANE_LINE = /^lane\s*:\s*(fast|core|hold)\b/i;
const STACKED_LINE = /^stacked\s+on\s+#(\d+)\b/i;

/** The `Stacked on #N` a body begins with, or null. */
export function stackedOn(body) {
  const found = STACKED_LINE.exec(bodyLines(body)[0] ?? "");
  return found ? Number(found[1]) : null;
}

/**
 * The lane a pull request states, and where. The body states it on its first line, or on its second when the first
 * is `Stacked on #N` (a stacked pull request needs both, and that line comes first). A commit states it on a `Lane:`
 * line of its message, for when Stitch cannot edit a body; every commit of the pull request is read, so a later
 * commit (the merge `npm run merge:main` makes) does not drop it. The strictest lane stated anywhere counts, so a
 * `Lane: Hold` commit raises a body that says Core. Null when nothing states one.
 * @param {string} body
 * @param {string[]} commitMessages every commit's message, any order
 * @returns {{ lane: "fast" | "core" | "hold", from: "body" | "commit" } | null}
 */
export function statedLane(body, commitMessages = []) {
  const lines = bodyLines(body);
  const laneLine = STACKED_LINE.test(lines[0] ?? "") ? lines[1] : lines[0];
  const found = [];
  const inBody = LANE_LINE.exec(laneLine ?? "");
  if (inBody) found.push({ lane: inBody[1].toLowerCase(), from: "body" });
  for (const message of commitMessages) {
    for (const line of String(message ?? "").split(/\r?\n/)) {
      const trailer = LANE_LINE.exec(line.trim());
      if (trailer) found.push({ lane: trailer[1].toLowerCase(), from: "commit" });
    }
  }
  if (!found.length) return null;
  return found.reduce((best, one) => (LANES.indexOf(one.lane) > LANES.indexOf(best.lane) ? one : best));
}

/**
 * The paths a pull request's files count at: each file's own, and a renamed file's old path too, so moving a held file
 * out of its folder is still held (the console reads them the same way).
 */
export const pathsOf = (files) => [...new Set(files.flatMap((file) => [file.filename, file.previous_filename].filter(Boolean)))];

const FIRST_LINE_HELP = "the body's first line (its second, after a `Stacked on #N` line)";

/** Rule 1. Answers the failures, one sentence each. */
export function laneFailures({ files, body, commitMessages = [] }) {
  const pinOnlyWorkflows = new Set(files.filter((file) => pinOnly(file.patch)).map((file) => file.filename));
  const floor = laneOf(pathsOf(files), pinOnlyWorkflows);
  const stated = statedLane(body, commitMessages);
  const word = LANE_WORD[floor.lane];
  if (!stated) {
    return [`This pull request states no lane: its paths make it \`Lane: ${word}\` (decided by ${listPaths(floor.deciding)}), so put \`Lane: ${word}\` on ${FIRST_LINE_HELP}, or on a line of a commit message.`];
  }
  if (LANES.indexOf(stated.lane) < LANES.indexOf(floor.lane)) {
    return [
      `This pull request says \`Lane: ${LANE_WORD[stated.lane]}\`, but ${listPaths(floor.deciding)} ${floor.deciding.length === 1 ? "is" : "are"} ${word} lane (${floor.groups.join(", ")}). Put \`Lane: ${word}\` on ${FIRST_LINE_HELP}, or on a line of a new commit's message.`,
    ];
  }
  return [];
}

const listPaths = (paths, most = 3) => {
  const shown = paths.slice(0, most).map((path) => `\`${path}\``);
  if (paths.length > most) shown.push(`${paths.length - most} more`);
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : (shown[0] ?? "its paths");
};

/**
 * Files `npm run merge:main` settles by itself, so two pull requests both changing one is no conflict to wait on: the
 * regenerated contract (CONTRACT_ARTIFACTS, which merge:main regenerates), a barrel `index.ts`, and a What's new line
 * (each its own file, folded by a bot). The lockfile is not one: merge:main stops on a lockfile conflict and leaves it
 * to the author (resolve-added-lines-conflict.mjs refuses it).
 */
export function settledByMerge(path) {
  if (CONTRACT_ARTIFACTS.includes(path)) return true;
  if (/(^|\/)index\.tsx?$/.test(path)) return true;
  if (path.startsWith("packages/validation/release-notes/")) return true;
  return false;
}

/** Whether `other` was opened before `pull`: by time, and by number for two opened in the same second. */
const openedBefore = (other, pull) => {
  const [a, b] = [Date.parse(other.createdAt), Date.parse(pull.createdAt)];
  return a < b || (a === b && other.number < pull.number);
};

/**
 * The pull requests a stacked one sits on, nearest first: the one whose branch is its base, the one whose branch is
 * that one's base, and so on. Only when the body says `Stacked on` the nearest one, as AGENTS.md § Stacked pull
 * requests asks; its branch already holds every link below, so none of them is an overlap.
 */
function stackBelow(pull, others) {
  const nearest = stackedOn(pull.body);
  const below = [];
  let base = pull.baseRef;
  for (let link = others.find((one) => one.headRef === base); link && !below.includes(link.number); link = others.find((one) => one.headRef === base)) {
    below.push(link.number);
    base = link.baseRef;
  }
  return below[0] === nearest ? new Set(below) : new Set();
}

/**
 * Rule 2. `pull` is `{ number, createdAt, baseRef, body }`; `others` the open pull requests from this repository's own
 * branches that are not drafts, each `{ number, createdAt, headRef, baseRef, files: string[] }`. Only one opened before
 * this one counts, and none of the stack it sits on.
 */
export function overlapFailures({ pull, files, others }) {
  const mine = new Set(pathsOf(files).filter((path) => !settledByMerge(path)));
  const stack = stackBelow(pull, others);
  const failures = [];
  const earlier = others
    .filter((other) => other.number !== pull.number && openedBefore(other, pull) && !stack.has(other.number))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.number - b.number);
  for (const other of earlier) {
    const shared = other.files.filter((path) => mine.has(path));
    if (!shared.length) continue;
    failures.push(
      `${listPaths(shared)} ${shared.length === 1 ? "is" : "are"} also changed by #${other.number}, opened first. Wait for #${other.number} to merge, then run \`npm run merge:main\` and push; or base this branch on #${other.number}'s branch and begin the body with \`Stacked on #${other.number}\` (then the lane on the next line).`,
    );
  }
  return failures;
}

/** The body's Spec or Docs impact line says None. */
export function saysNoSpecImpact(body) {
  return /\b(?:spec|docs)\s+impact\s*:\s*none\b/i.test(String(body ?? "").replace(/[*_`]/g, ""));
}

const TEST_PATH = /(\.(spec|test|e2e-spec)\.[cm]?[jt]sx?$)|(^|\/)(__tests__|test|tests)\//;
const CODE_PATH = /\.[cm]?[jt]sx?$/;

/** Whether rule 3 reads this file: non-test code under the API's source or a package, not a generated contract file. */
export const specScoped = (path) =>
  (path.startsWith("apps/api/src/") || path.startsWith("packages/")) && CODE_PATH.test(path) && !TEST_PATH.test(path) && !CONTRACT_ARTIFACTS.includes(path);

/** Stems and names too general to say which page describes them. */
const GENERIC = new Set([
  "cache", "index", "types", "type", "utils", "util", "helpers", "helper", "constants", "config", "main", "module", "service",
  "controller", "client", "server", "common", "shared", "constructor", "render", "handle", "handler", "create", "update",
  "delete", "remove", "build", "parse", "format", "value", "result", "options", "default", "schema", "logger", "errors", "error",
  "events", "event", "store", "state", "context", "provider", "hooks", "query", "queries", "mutation", "request", "response",
]);

/**
 * Whether a name says which page describes it: camelCase or PascalCase with a capital inside (`mergeHeldPage`), or a
 * stem joined by a hyphen or a dot (`request-reads`, `chat-attachment.service`). A plain word such as `exists`,
 * `channels` or `bootstrap` names too much prose to mean the code, so it is never a name here.
 */
export function distinctive(name) {
  if (name.length < 6 || GENERIC.has(name.toLowerCase())) return false;
  return /[a-z0-9][A-Z]/.test(name) || /^[A-Za-z0-9]+(?:[-.][A-Za-z0-9]+)+$/.test(name);
}

const KEYWORDS = new Set(["if", "for", "while", "switch", "catch", "return", "function", "typeof", "await", "new", "super", "else", "do", "try"]);

const DECLARATIONS = [
  /\b(?:class|interface|enum|type)\s+([A-Za-z_$][\w$]*)/g,
  /\bfunction\*?\s+([A-Za-z_$][\w$]*)/g,
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>/g,
  /^\s*(?:(?:public|private|protected|static|async|readonly|override)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^={;]+)?\{\s*$/g,
];

/** The names a line declares; with `enclosing`, functions and methods only. */
function declaredNames(line, { enclosing = false } = {}) {
  const names = [];
  for (const pattern of enclosing ? DECLARATIONS.slice(1) : DECLARATIONS) {
    pattern.lastIndex = 0;
    for (const found of line.matchAll(pattern)) if (!KEYWORDS.has(found[1])) names.push(found[1]);
  }
  return names;
}

/**
 * The names a pull request changes, by file: functions, classes and types declared on a changed line or named by a
 * hunk header (the function the hunk sits in), and the file's stem. Only `distinctive` names: six characters or more,
 * not generic, and camelCase or joined by a hyphen or a dot.
 * @returns {Map<string, string>} name → the file it came from
 */
export function changedNames(files) {
  const names = new Map();
  const add = (name, file) => {
    if (!distinctive(name)) return;
    if (!names.has(name)) names.set(name, file);
  };
  for (const file of files) {
    if (!specScoped(file.filename)) continue;
    const stem = file.filename.split("/").at(-1).replace(/\.[^.]+$/, "");
    add(stem, file.filename);
    // A stem like `chat-attachment.service` also names `chat-attachment`.
    const bare = stem.replace(/\.(service|controller|module|repository|guard|dto|hook|store)$/, "");
    if (bare !== stem) add(bare, file.filename);
    for (const line of String(file.patch ?? "").split("\n")) {
      if (line.startsWith("+++") || line.startsWith("---")) continue;
      if (line.startsWith("@@")) {
        // A hunk header names what the hunk sits inside. A class or type there only encloses the change (one method of
        // a large class), so only a function or method it names counts.
        for (const name of declaredNames(line.replace(/^@@[^@]*@@/, ""), { enclosing: true })) add(name, file.filename);
      } else if (line.startsWith("+") || line.startsWith("-")) {
        for (const name of declaredNames(line.slice(1))) add(name, file.filename);
      }
    }
  }
  return names;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Which pages mention which names, as `git grep -w` would: a name is a match where no letter, digit or underscore
 * touches it. `pages` is `{ path, text }[]`.
 * @returns {Map<string, string[]>} page → names it mentions, in the order the names were given
 */
export function pagesMentioning(names, pages) {
  const tests = [...names].map((name) => ({ name, test: new RegExp(`(?<![\\w])${escape(name)}(?![\\w])`) }));
  const found = new Map();
  for (const page of pages) {
    const hits = tests.filter(({ test }) => test.test(page.text)).map(({ name }) => name);
    if (hits.length) found.set(page.path, hits);
  }
  return found;
}

/** Whether the body, or a `Spec checked:` line in any commit's message, names this page. */
const namedIn = (page, body, commitMessages) => {
  if (String(body ?? "").includes(page)) return true;
  return commitMessages.some((message) =>
    String(message ?? "")
      .split(/\r?\n/)
      .some((line) => /^spec checked\s*:/i.test(line.trim()) && line.includes(page)),
  );
};

/**
 * Rule 3. `pages` is every page under spec/ and docs/ as `{ path, text }`. A page the pull request changes, or names,
 * passes.
 */
export function specFailures({ files, body, commitMessages = [], pages }) {
  if (!saysNoSpecImpact(body)) return [];
  if (!files.some((file) => specScoped(file.filename))) return [];
  const changed = new Set(pathsOf(files));
  const names = changedNames(files);
  // Every page, so one round of fixes clears the rule; the ones that mention the most changed names first.
  return [...pagesMentioning(names.keys(), pages)]
    .filter(([page]) => !changed.has(page) && !namedIn(page, body, commitMessages))
    .sort((a, b) => b[1].length - a[1].length)
    .map(([page, hits]) => {
      const shown = hits.slice(0, 3).map((name) => `\`${name}\``).join(", ");
      return `The body says the spec or docs impact is None, but \`${page}\` mentions ${shown}, which this pull request changes. Update that page, or name it on the Spec impact line to say you read it and it still holds.`;
    });
}


/**
 * Pages rule 3 does not read: they record what happened or what was decided, not what the code does now, so a change
 * never makes them stale. ADRs keep their reasons as written (AGENTS.md § ADR discipline); the migration ledger,
 * promotion log, rollback playbook and performance reports are histories.
 */
export const RECORD_PAGES = [/^spec\/architecture\/adr\//, /^docs\/ops\/database\//, /^docs\/ops\/db-rollback-playbook\.md$/, /^docs\/performance\/reports\.md$/];

/** Every markdown page under spec/ and docs/ in a checkout, as `{ path, text }`, less the RECORD_PAGES. */
export function readPages(root = REPO_ROOT) {
  const pages = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".md")) {
        const path = relative(root, full).split("\\").join("/");
        if (!RECORD_PAGES.some((test) => test.test(path))) pages.push({ path, text: readFileSync(full, "utf8") });
      }
    }
  };
  for (const top of ["spec", "docs"]) walk(join(root, top));
  return pages;
}

/** All three rules, every failure at once. */
export function evaluate({ pull, files, others, commitMessages = [], pages }) {
  return {
    lane: laneFailures({ files, body: pull.body, commitMessages }),
    overlap: overlapFailures({ pull, files, others }),
    spec: specFailures({ files, body: pull.body, commitMessages, pages }),
  };
}

/** The check run's title and text, and the job summary. */
export function verdictText(verdict, pull) {
  const failures = [...verdict.lane, ...verdict.overlap, ...verdict.spec];
  const title = failures.length ? `${failures.length} rule${failures.length === 1 ? "" : "s"} to fix` : "Lane, overlap and spec rules pass";
  const section = (name, list) => `### ${name}\n\n${list.length ? list.map((line) => `- ${line}`).join("\n") : "- Passes."}`;
  const text = [
    failures.length
      ? `Pull request #${pull.number} breaks ${failures.length === 1 ? "a rule" : "rules"} this repository keeps for Stitch pull requests. Each line says what to change; push the fix or edit the body, and this check runs again.`
      : `Pull request #${pull.number} keeps the lane, overlap and spec rules.`,
    section("Lane", verdict.lane),
    section("Overlap", verdict.overlap),
    section("Spec", verdict.spec),
    "The rules and why: docs/ci-cd/stitch-loop.md, section \"The Stitch rules check\".",
  ].join("\n\n");
  return { failed: failures.length > 0, title, text };
}

/**
 * Text made safe as a workflow command's data: a file path can hold a newline, and a line it starts with `::` would be
 * run as a workflow command of its own. The runner reads `%25`, `%0D` and `%0A` back as the characters.
 */
export const commandData = (text) => String(text).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");

/** Every page of a list endpoint, 100 at a time, up to `most` items. */
async function readAll(get, path, most = 3000) {
  const items = [];
  for (let page = 1; items.length < most; page += 1) {
    const res = await get(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    if (!res.ok) throw new Error(`Could not read ${path.split("?")[0]} (HTTP ${res.status}). Re-run this job.`);
    items.push(...res.data);
    if (res.data.length < 100) break;
  }
  return items;
}

/** Runs the check. Answers the exit code: 0 when the verdict was posted (pass or fail), 1 when it could not check. */
export async function main({ env = process.env, fetchImpl = fetch, log = console.log, pages = null } = {}) {
  const repo = env.GITHUB_REPOSITORY;
  const token = env.GITHUB_TOKEN;
  try {
    if (!repo || !token) throw new Error("GITHUB_REPOSITORY and GITHUB_TOKEN must both be set.");
    const get = (path) => ghRequest({ token, fetchImpl, path: `/repos/${repo}${path}`, retry: true });
    let number = Number(env.PULL_NUMBER) || null;
    if (!number && env.HEAD_BRANCH) {
      const owner = repo.split("/")[0];
      const res = await get(`/pulls?state=open&head=${encodeURIComponent(`${owner}:${env.HEAD_BRANCH}`)}`);
      number = res.ok ? (res.data?.[0]?.number ?? null) : null;
    }
    if (!number) {
      log(`Stitch rules: no open pull request for ${env.HEAD_BRANCH ?? "this run"}; nothing to check.`);
      return 0;
    }
    const res = await get(`/pulls/${number}`);
    if (!res.ok) throw new Error(`Could not read pull request #${number} (HTTP ${res.status}). Re-run this job.`);
    const pr = res.data;
    if (pr.state !== "open" || !isStitchPull({ headRef: pr.head?.ref, author: pr.user?.login })) {
      log(`Stitch rules: #${number} is not an open Stitch pull request; nothing to check.`);
      return 0;
    }
    const files = await readAll(get, `/pulls/${number}/files`);
    // Every commit's message: a `Lane:` or `Spec checked:` line on an earlier commit still counts after a later push.
    const commitMessages = (await readAll(get, `/pulls/${number}/commits`, 250)).map((one) => one.commit?.message ?? "");
    const pull = { number, createdAt: pr.created_at, baseRef: pr.base?.ref, body: pr.body ?? "" };
    // Only this repository's own branches and not drafts: a fork's pull request can't be stacked on, and a draft or a
    // stranger's may never merge, so neither is one Stitch can wait for.
    const open = (await readAll(get, "/pulls?state=open", 1000)).filter((one) => one.head?.repo?.full_name === repo && !one.draft);
    const others = [];
    for (const other of open) {
      if (other.number === number) continue;
      const entry = { number: other.number, createdAt: other.created_at, headRef: other.head?.ref, baseRef: other.base?.ref, files: [] };
      if (openedBefore(entry, pull)) entry.files = pathsOf(await readAll(get, `/pulls/${other.number}/files`));
      others.push(entry);
    }
    const verdict = evaluate({ pull, files, others, commitMessages, pages: pages ?? readPages() });
    const { failed, title, text } = verdictText(verdict, pull);
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `## ${CHECK_NAME}: ${title}\n\n${text}\n`);
    for (const line of [...verdict.lane, ...verdict.overlap, ...verdict.spec]) log(`::warning title=${CHECK_NAME}::${commandData(line)}`);
    log(`Stitch rules on #${number}: ${title}.`);
    if (env.STITCH_RULES_DRY_RUN === "1") {
      log(text);
      return 0;
    }
    const posted = await ghRequest({
      token,
      fetchImpl,
      method: "POST",
      path: `/repos/${repo}/check-runs`,
      body: {
        name: CHECK_NAME,
        head_sha: pr.head.sha,
        status: "completed",
        conclusion: failed ? "failure" : "success",
        output: { title, summary: text.slice(0, 65000) },
      },
    });
    if (!posted.ok) throw new Error(`Could not post the check run (HTTP ${posted.status}).`);
    return 0;
  } catch (error) {
    log(`::error title=${CHECK_NAME} could not check::${error.message}`);
    return 1;
  }
}

if (isInvokedDirectly(import.meta.url)) {
  process.exitCode = await main();
}
