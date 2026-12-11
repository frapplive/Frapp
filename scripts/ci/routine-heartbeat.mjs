#!/usr/bin/env node

// Scheduled watch: every scheduled routine must leave a run record.
//
// The three routines (docs/ci-cd/routines.md) run as Claude scheduled tasks, whose
// run status nothing in this repo can read. That status also says less than it
// looks: on 2026-09-17 three routines died about 7 seconds after firing and
// wrote nothing anywhere, and on 2026-09-30 Hygiene Scan read SUCCEEDED while
// its session had stopped at Phase 0 on a sandbox bringup failure (#2358). Both
// were silent on the board.
//
// So each routine ends its run by commenting one run record on the heartbeat
// issue (routines.md § Run record, the canonical statement of the format):
//
//   routine-run: v1 routine=<slug> outcome=<done|stopped>
//
// This script GETs those comments and judges each routine's most recent
// scheduled fire: no record after it (the 09-17 shape) or a `stopped` one (the
// 09-30 shape) raises one alert, and a `done` record for every routine's latest
// fire closes it. A routine that runs in the cloud sandbox also appends
// `sandbox=<state>`, copied from scripts/ci/sandbox-state.mjs; its latest two
// records both naming a broken sandbox raise the same alert (#5600), because
// such a run can still judge itself `done`. Only comments from the repository owner (or its
// organization's members) count, and the console's own job records, because the
// repository is public and anyone can comment. Timestamps are the server's
// `created_at`, never a date written in a comment.
//
// It judges nothing before its own first run on `main`: until the skills that
// write records have merged, a missing record means nothing. That start comes
// from this workflow's oldest run on `main`, so it needs no date edited in.
//
// The Frapp console's scheduled jobs (#7584) leave the same record, written by
// the console itself as its GitHub App when a job's run ends; see
// `CONSOLE_JOBS` for which comments of the App count. A job is judged by the
// schedule the owner saved in the console, which the console also comments on
// the heartbeat issue (`SCHEDULE_PATTERN`, #7591), so moving a job's days or
// time needs no edit here.
//
// It never PUTs a Routine, a workflow or a comment on the heartbeat issue; its
// only write is the alert. Tests: scripts/ci/__tests__/routine-heartbeat.test.mjs.

import { defineAlert, raiseAlert, resolveAlert } from "./lib/alert-issue.mjs";
import { requireEnv } from "./lib/env.mjs";
import { ghRequest } from "./lib/github.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

export const WORKFLOW_FILE = "routine-heartbeat.yml";
export const DEFAULT_BRANCH = "main";

/** The `routine-state` issue the routines comment their run records on. */
export const HEARTBEAT_ISSUE = 2966;

const HOUR = 60 * 60 * 1000;

/**
 * Each routine's schedule in UTC, as its America/New_York time falls during
 * daylight saving (EDT). That is the earliest UTC time a fire can have: the
 * tasks are stored with `CRON_TZ=America/New_York`, so in EST a fire lands an
 * hour later, never earlier (`list_triggers` on 2026-11-06, in EST, showed
 * Beta Watch's next run at 13:07Z). So enter a changed schedule here as its EDT-time
 * UTC. `weekday` is 0 (Sunday) to 6, or absent for a daily routine. `since` is
 * when the routine's scheduled task was created: a fire before it is not
 * judged, so a routine isn't reported missing for runs it never had.
 * routines.md § Settings links here; a schedule change there moves this row
 * too.
 */
// The three tasks' `created_at` in `list_triggers` was 2026-11-06T19:44:01Z to
// 19:44:08Z.
const CREATED_2026_11_06 = Date.parse("2026-11-06T19:44:00Z");
export const ROUTINES = [
  // 08:07 ET daily.
  {
    slug: "beta-watch",
    name: "Beta Watch",
    minute: 7,
    hour: 12,
    since: CREATED_2026_11_06,
  },
  // Sunday 21:07 ET, which is Monday in UTC: done before Monday's Beta Watch,
  // which fires into the same session.
  {
    slug: "board-sweep",
    name: "Board Sweep",
    minute: 7,
    hour: 1,
    weekday: 1,
    since: CREATED_2026_11_06,
  },
  // Wednesday 23:07 ET, which is Thursday in UTC.
  {
    slug: "weekly-upkeep",
    name: "Weekly Upkeep",
    minute: 7,
    hour: 3,
    weekday: 4,
    since: CREATED_2026_11_06,
  },
];

/**
 * The Frapp console's scheduled jobs (#7584, apps/console/src/job-list.ts): the
 * console starts an agent on a schedule and itself comments the run record when
 * the run ends, as `frapp-console[bot]`. Only the slug and name live here. Each
 * job's days, time and zone come from the newest schedule record the console
 * commented on the heartbeat issue (`consoleJobsFrom`, #7591): one when the
 * owner saves the job in Settings › Jobs, and a copy inside every run record. A
 * job that is off, or has no schedule record in reach, is not judged.
 *
 * Board Sweep is both a routine above and a job here while both run (routines.md
 * § Console jobs): a record counts for the routine only when a person or the
 * routines' account posted it, and for the job only when the console did.
 */
export const CONSOLE_JOBS = [
  { slug: "board-sweep", name: "Board Sweep (console job)" },
  { slug: "backlog-grooming", name: "Backlog grooming (console job)" },
];

// A job's schedule line, as apps/console/src/jobs.ts `scheduleLine` writes it:
// `routine-schedule: v1 job=board-sweep on=yes days=0 at=21:07 zone=America/New_York`.
// Every day is all seven days.
export const SCHEDULE_PATTERN =
  /^routine-schedule: v1 job=([a-z-]+) on=(yes|no) days=([0-6](?:,[0-6]){0,6}) at=(\d\d):(\d\d) zone=([A-Za-z_]+(?:\/[A-Za-z_+-]+){0,2})$/;
// How far back schedule records are read. The console posts one after each save,
// after each due time it skips while a run is stuck, and inside each run record,
// so a job that is on has one in reach whenever the console is up and ticking. A
// job with none in reach is not judged: the console was down that long, which
// the console's own uptime watch reports.
export const SCHEDULE_LOOKBACK_MS = 35 * 24 * 60 * 60 * 1000;

// How much later than the computed fire a real one can land: the hour a
// schedule that follows daylight saving moves in EST. A record counts for a
// fire only once the fire's computed time has passed, never before it, so a
// manual run earlier that day can't stand in for a scheduled run that died.
export const DST_SHIFT_MS = HOUR;
// How long a run gets to start late, finish and post its record before its
// fire is judged. The old Hygiene Scan, now a Weekly Upkeep phase, took about an
// hour. The Board Sweep's three phases may take longer, but its Sunday-night
// fire is judged by Monday's 19:20 run, about 17 hours later.
export const RUN_ALLOWANCE_MS = 4 * HOUR;

export const RECORD_PATTERN =
  /^routine-run: v1 routine=([a-z-]+) outcome=(done|stopped)\b/;
// The optional sandbox field on a record line, as sandbox-state.mjs prints it.
export const SANDBOX_PATTERN =
  /\ssandbox=(done|none|off|failed(?::[a-z][a-z-]*)?)(?=[\s.,;)]|$)/;
// Sandbox states that don't count as down. A `(dependencies)` bringup the
// session repaired already reads `done` (sandbox-state.mjs checks turbo runs),
// so `failed:dependencies` is one it couldn't repair. `off` is a run outside
// the cloud sandbox, such as a manual run from a laptop, where bringup never
// runs.
export const SANDBOX_UP = new Set(["done", "off"]);
// How many of a routine's latest sandbox values must all be down to alert: one
// slow bringup passes, and a broken one still alerts within a week.
export const SANDBOX_DOWN_RUNS = 2;
export const BRINGUP_FAILS_DOC =
  "docs/internal/environment/CLOUD_SANDBOX.md#when-bringup-fails--stop-and-report";
// Markdown a model may wrap the record line in: a quote, a bullet, inline code
// or bold. Stripped before matching, so a record isn't dropped for its markup.
const LEADING_MARKUP = /^(?:[>*_`-]+\s*)+/;

// Pages of heartbeat comments to read. Three routines post about nine records a
// week, and the console's jobs a few more (run records, schedule saves and
// repeats), so the five weeks read fit in a page or two. The issue is public, so a
// flood of other comments could push the records past the cap; a read that
// hits it is reported unreadable rather than judged on part of the list.
const MAX_COMMENT_PAGES = 10;
// GitHub serves at most this many results from a filtered workflow-runs list.
const MAX_LISTED_RUNS = 1000;

// P2, not P1: nothing a member sees breaks, but the backlog quietly stops
// being curated, triaged and swept.
export const ALERT = defineAlert({
  title:
    "A scheduled routine missed or stopped its run — the board is grooming itself less than it looks",
  labels: ["area:ci", "P2"],
});

const DAY = 24 * HOUR;

/** What a zone's clock and calendar read at `at`, written as if it were UTC. */
function wallIn(at, zone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(at))
      .map((part) => [part.type, Number(part.value)]),
  );
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
}

/**
 * The moment a zone's clock reads `wall` (a wall time written as UTC), as the
 * console's day.ts `momentAt` works it out, so both agree on a job's fire: a
 * time the clocks skip is the moment an hour later, one they repeat is its
 * first pass.
 */
function momentAt(wall, zone) {
  const ahead = (at) => wallIn(at, zone) - at;
  const at = wall - ahead(wall - ahead(wall));
  return wallIn(at, zone) === wall ? at : at + HOUR;
}

function validZone(zone) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** A console job's latest fire at or before `at`: its days and time in its zone. */
function lastZonedFire(job, at) {
  const today = Math.floor(wallIn(at, job.zone) / DAY) * DAY;
  for (let back = 0; back <= 8; back += 1) {
    const wallDay = today - back * DAY;
    if (!job.weekdays.includes(new Date(wallDay).getUTCDay())) continue;
    const fire = momentAt(wallDay + job.atMinute * 60 * 1000, job.zone);
    if (fire <= at) return fire;
  }
  return -Infinity;
}

/**
 * The latest instant at or before `at` that matches the schedule, in UTC. A
 * console job carries its zone, and is worked out in it for each date, so
 * daylight saving moves it with the clock.
 */
export function lastScheduledFire(routine, at) {
  if (routine.zone) return lastZonedFire(routine, at);
  const day = new Date(at);
  const fire = Date.UTC(
    day.getUTCFullYear(),
    day.getUTCMonth(),
    day.getUTCDate(),
    routine.hour,
    routine.minute,
  );
  let candidate = fire <= at ? fire : fire - 24 * HOUR;
  if (routine.weekday === undefined) return candidate;
  while (new Date(candidate).getUTCDay() !== routine.weekday)
    candidate -= 24 * HOUR;
  return candidate;
}

/**
 * The fire this run judges: the latest one old enough to have finished, given
 * the daylight-saving shift and the run allowance.
 */
export function dueFire(routine, now) {
  return lastScheduledFire(routine, now - DST_SHIFT_MS - RUN_ALLOWANCE_MS);
}

/**
 * The scheduled fire before `fire`: the sandbox check reads the records of
 * the last two fires.
 */
export function previousFire(routine, fire) {
  return lastScheduledFire(routine, fire - 1);
}

// Whose comments count as run records. The repo is public, so anyone can
// comment on the heartbeat issue: only its owner, the owning organization's
// members, or the account the routines post as may write a record.
// `author_association` depends on who reads it: an organization member whose
// membership is private reads as MEMBER to themselves but as CONTRIBUTOR to the
// workflow's GITHUB_TOKEN, so the heartbeat dropped every record after #7419
// and #3206 stayed open. The routines' account is therefore trusted by login.
const TRUSTED_AUTHORS = new Set(["OWNER", "MEMBER"]);
export const TRUSTED_LOGINS = new Set(["pdcarlson"]);

// The console comments its jobs' records as its GitHub App (#7584), whose
// comments read as neither OWNER nor MEMBER. Every person and agent who
// comments through the console posts as that App too, so the App's comment
// counts only as the console's own record: of a console job, the record line
// first, and its last line the one the console ends a record with
// (apps/console/src/jobs.ts `recordComment`). A comment relayed for someone
// always ends with their signature (`_…, from the Frapp console_`) instead.
export const CONSOLE_LOGIN = "frapp-console[bot]";
export const CONSOLE_RECORD_END = "Recorded by the Frapp console (#7584).";

function trustedAuthor(comment) {
  return (
    TRUSTED_AUTHORS.has(comment?.author_association) ||
    TRUSTED_LOGINS.has(comment?.user?.login)
  );
}

/**
 * The non-empty lines of a comment the console posted as itself, or null for
 * any other: its App's login, and its last line the console's ending.
 */
function consoleSaid(comment) {
  if (comment?.user?.login !== CONSOLE_LOGIN) return null;
  if (typeof comment.body !== "string") return null;
  const said = comment.body
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return said.at(-1)?.endsWith(CONSOLE_RECORD_END) === true ? said : null;
}

function consoleRecord(comment) {
  const slug = consoleSaid(comment)?.[0]?.match(RECORD_PATTERN)?.[1];
  return CONSOLE_JOBS.some((job) => job.slug === slug);
}

/**
 * The run records in a page of issue comments, oldest first. A comment counts
 * only when its author owns the repository, or is a member of the organization
 * that owns it (the repo moved to the frapplive organization on 2026-11-30, and
 * from then on GitHub marks the routines' comments MEMBER, not OWNER), and a
 * line of it is a record; the
 * first non-empty line after the record (outside a code fence marker) is its
 * reason.
 */
export function parseRecords(comments) {
  const records = [];
  for (const comment of comments ?? []) {
    const createdAt = Date.parse(comment?.created_at);
    if (!Number.isFinite(createdAt) || typeof comment.body !== "string")
      continue;
    const lines = comment.body.split("\n").map((line) => line.trim());
    if (!trustedAuthor(comment) && !consoleRecord(comment)) continue;
    const at = lines.findIndex((line) =>
      RECORD_PATTERN.test(line.replace(LEADING_MARKUP, "")),
    );
    if (at === -1) continue;
    const line = lines[at].replace(LEADING_MARKUP, "");
    const [, routine, outcome] = line.match(RECORD_PATTERN);
    // Inline-code markup may close after the field, so drop a trailing run.
    const sandbox = line.replace(/[*_`]+$/, "").match(SANDBOX_PATTERN)?.[1];
    // The reason is the next line of prose, before the attribution footer's rule.
    const rest = lines.slice(at + 1);
    const footer = rest.indexOf("---");
    const reason =
      (footer === -1 ? rest : rest.slice(0, footer)).find(
        (line) => line && !line.startsWith("```"),
      ) ?? "";
    records.push({
      routine,
      outcome,
      fromConsole: comment.user?.login === CONSOLE_LOGIN,
      ...(sandbox ? { sandbox } : {}),
      reason: reason.slice(0, 300),
      createdAt,
      url: comment.html_url ?? "",
    });
  }
  return records.sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * The console's schedule records in a page of issue comments, oldest first.
 * Only the console's own comments count (its App's login and its closing line,
 * as for a record): a save's, which opens with the schedule line, and a run
 * record's, whose schedule line repeats the job's schedule after its reason.
 */
export function parseSchedules(comments) {
  const schedules = [];
  for (const comment of comments ?? []) {
    const createdAt = Date.parse(comment?.created_at);
    const said = consoleSaid(comment);
    if (!Number.isFinite(createdAt) || !said) continue;
    const at = said.findIndex((line) => SCHEDULE_PATTERN.test(line));
    if (at === -1) continue;
    const [, job, on, days, hours, minutes, zone] =
      said[at].match(SCHEDULE_PATTERN);
    // Inside a run record, only the job's own record carries its schedule.
    if (at !== 0 && said[0].match(RECORD_PATTERN)?.[1] !== job) continue;
    if (!CONSOLE_JOBS.some((one) => one.slug === job)) continue;
    if (Number(hours) > 23 || Number(minutes) > 59 || !validZone(zone))
      continue;
    schedules.push({
      job,
      on: on === "yes",
      weekdays: [...new Set(days.split(",").map(Number))].sort((a, b) => a - b),
      atMinute: Number(hours) * 60 + Number(minutes),
      zone,
      saved: at === 0,
      createdAt,
    });
  }
  return schedules.sort((a, b) => a.createdAt - b.createdAt);
}

const scheduleKey = (one) =>
  `${one.on}|${one.weekdays.join(",")}|${one.atMinute}|${one.zone}`;

/**
 * Each console job with the schedule it is judged by: the days, time and zone
 * of the newest record the console posted on its own (a save, or a repeat after
 * a skipped due time), else of the newest run record's copy. A run record
 * posted while the owner saved can carry the schedule from before the save, so
 * it never outranks one. `since` is when the owner last saved a change
 * to it (switched it on, or moved it), so a fire before that save is not
 * judged: a job moved from Sunday to Saturday on a Wednesday isn't missing
 * Saturday's run before the move (#7591). With no such save in reach, every
 * fire is judged. `since` is null for a job that is off or has no record.
 */
export function consoleJobsFrom(schedules) {
  return CONSOLE_JOBS.map((job) => {
    const own = (schedules ?? []).filter((one) => one.job === job.slug);
    const latest = own.filter((one) => one.saved).at(-1) ?? own.at(-1);
    if (!latest?.on) return { ...job, since: null };
    // Each console-posted record is compared with the one before it (a run
    // record's copy only before the first): a repeat or an unchanged save
    // moves nothing, so pressing Save again can't excuse a missed run.
    let since = -Infinity;
    let before = null;
    for (const one of own) {
      if (one.saved) {
        if (!before || scheduleKey(one) !== scheduleKey(before))
          since = one.createdAt;
        before = one;
      } else if (!before?.saved) before = one;
    }
    return {
      ...job,
      weekdays: latest.weekdays,
      atMinute: latest.atMinute,
      zone: latest.zone,
      since,
    };
  });
}

/**
 * Each routine's verdict for its due fire.
 *
 * - `not-judged`: the fire is before `judgeFrom`, the watch's first run, or
 *   before the routine's own `since`.
 * - `missing`: no record since the fire's computed time.
 * - `stopped` / `done`: the newest record since then says so.
 *
 * A judged routine is also `sandboxDown` when its latest SANDBOX_DOWN_RUNS
 * records carrying a sandbox field, since the fire before its due one, all
 * name a sandbox that wasn't up. Records without the field are skipped.
 *
 * `ok` is false when any routine is `missing`, `stopped` or `sandboxDown`.
 */
export function evaluateHeartbeat({ records, now, judgeFrom, schedules = [] }) {
  const jobs = consoleJobsFrom(schedules);
  const routines = [...ROUTINES, ...jobs].map((routine) => {
    const isJob = jobs.includes(routine);
    const base = { slug: routine.slug, name: routine.name };
    // A console job that is off, or whose schedule isn't known, is not judged at all.
    if (routine.since === null) return { ...base, status: "not-judged", off: true };
    const fire = dueFire(routine, now);
    Object.assign(base, { fire });
    if (fire < judgeFrom) return { ...base, status: "not-judged" };
    if (fire < (routine.since ?? -Infinity))
      return {
        ...base,
        status: "not-judged",
        ...(isJob ? { beforeSchedule: true } : { beforeTask: true }),
      };
    const own = records.filter(
      (r) => r.routine === routine.slug && Boolean(r.fromConsole) === isJob,
    );
    const sandboxes = own
      .filter((r) => r.sandbox && r.createdAt >= previousFire(routine, fire))
      .slice(-SANDBOX_DOWN_RUNS)
      .map((r) => r.sandbox);
    const sandbox =
      sandboxes.length === SANDBOX_DOWN_RUNS &&
      sandboxes.every((value) => !SANDBOX_UP.has(value))
        ? { sandboxDown: true, sandboxes }
        : {};
    const latest = own.filter((r) => r.createdAt >= fire).at(-1);
    if (!latest) return { ...base, ...sandbox, status: "missing" };
    return {
      ...base,
      ...sandbox,
      status: latest.outcome,
      reason: latest.reason,
      url: latest.url,
    };
  });
  const failing = routines.filter(
    (r) => r.status === "missing" || r.status === "stopped" || r.sandboxDown,
  );
  return {
    ok: failing.length === 0,
    readable: true,
    routines,
    failing,
    reason:
      failing.length === 0
        ? "every judged routine left a done record for its latest scheduled run"
        : failing.map(describeRoutine).join("; "),
  };
}

function iso(ms) {
  return new Date(ms).toISOString().replace(/:\d\d\.\d{3}Z$/, "Z");
}

export function describeRoutine(r) {
  if (!r.sandboxDown) return describeStatus(r);
  const down = `the cloud sandbox was down on its last ${r.sandboxes.length} runs (${r.sandboxes.map((v) => `sandbox=${v}`).join(", ")})`;
  return r.status === "done"
    ? `${r.name}: ${down}`
    : `${describeStatus(r)}; ${down}`;
}

function describeStatus(r) {
  if (r.status === "missing")
    return `${r.name}: no run record since its ${iso(r.fire)} run`;
  if (r.status === "stopped")
    return `${r.name}: its ${iso(r.fire)} run stopped${r.reason ? ` (${r.reason})` : ""}`;
  if (r.status === "done") return `${r.name}: done`;
  if (r.off)
    return `${r.name}: not judged (switched off, or no schedule record from the console in reach)`;
  if (r.beforeSchedule)
    return `${r.name}: not judged (its ${iso(r.fire)} run predates its saved schedule)`;
  if (r.beforeTask)
    return `${r.name}: not judged (its ${iso(r.fire)} run predates its scheduled task)`;
  return `${r.name}: not judged (its ${iso(r.fire)} run predates this watch)`;
}

function unreadable(reason) {
  return { ok: false, readable: false, routines: [], failing: [], reason };
}

/**
 * When judging starts: the created_at of this workflow's oldest run on `main`,
 * or null when it can't be read. The list is newest first, so the oldest is the
 * last page at one run per page. Past GitHub's 1,000-result limit the last page
 * it serves is the 1,000th-newest run, years before any fire this judges, so
 * that stands in for the oldest.
 */
export async function readJudgeFrom({ token, repo, fetchImpl }) {
  const base = `/repos/${repo}/actions/workflows/${WORKFLOW_FILE}/runs?branch=${encodeURIComponent(DEFAULT_BRANCH)}&per_page=1`;
  const first = await ghRequest({ token, fetchImpl, path: base });
  const total = first.data?.total_count;
  if (!first.ok || !Number.isInteger(total)) return null;
  // The run executing this script is on the list, so an empty one is a misread.
  if (total === 0) return null;
  const last =
    total === 1
      ? first
      : await ghRequest({
          token,
          fetchImpl,
          path: `${base}&page=${Math.min(total, MAX_LISTED_RUNS)}`,
        });
  const createdAt = Date.parse(last.data?.workflow_runs?.[0]?.created_at ?? "");
  return last.ok && Number.isFinite(createdAt) ? createdAt : null;
}

/**
 * Every heartbeat comment updated since `since`, or null when a page can't be
 * read or the last page the cap allows is full, since more may follow it.
 */
export async function readHeartbeatComments({ token, repo, fetchImpl, since }) {
  const comments = [];
  for (let page = 1; page <= MAX_COMMENT_PAGES; page += 1) {
    const { ok, data } = await ghRequest({
      token,
      fetchImpl,
      path:
        `/repos/${repo}/issues/${HEARTBEAT_ISSUE}/comments` +
        `?since=${encodeURIComponent(new Date(since).toISOString())}&per_page=100&page=${page}`,
    });
    if (!ok || !Array.isArray(data)) return null;
    comments.push(...data);
    if (data.length < 100) return comments;
  }
  return null;
}

export async function readHeartbeat({
  token,
  repo,
  fetchImpl,
  now = Date.now(),
}) {
  const judgeFrom = await readJudgeFrom({ token, repo, fetchImpl });
  if (judgeFrom === null) {
    return unreadable(
      `could not read ${WORKFLOW_FILE}'s runs on ${DEFAULT_BRANCH}, so the watch can't tell which runs to judge`,
    );
  }
  // From the oldest fire before a due one, which covers every routine's last
  // two fires for the sandbox check, and far enough back to hold each console
  // job's newest schedule record and the fires it judges.
  const since = Math.min(
    now - SCHEDULE_LOOKBACK_MS,
    ...ROUTINES.map((routine) =>
      previousFire(routine, dueFire(routine, now)),
    ),
  );
  const comments = await readHeartbeatComments({
    token,
    repo,
    fetchImpl,
    since,
  });
  if (comments === null) {
    return unreadable(
      `could not read every run record on #${HEARTBEAT_ISSUE} (a page failed, or more than ${MAX_COMMENT_PAGES * 100} comments since ${new Date(since).toISOString()})`,
    );
  }
  return evaluateHeartbeat({
    records: parseRecords(comments),
    schedules: parseSchedules(comments),
    now,
    judgeFrom,
  });
}

export function buildAlertIssueBody({ verdict, repo, runUrl }) {
  const heartbeat = `https://github.com/${repo}/issues/${HEARTBEAT_ISSUE}`;
  const routinesDoc = `https://github.com/${repo}/blob/main/docs/ci-cd/routines.md#run-record-all-routines`;
  const lines = verdict.readable
    ? verdict.routines.map(
        (r) => `- ${describeRoutine(r)}${r.url ? ` ([record](${r.url}))` : ""}`,
      )
    : [`- ${verdict.reason}`];
  const sandboxDown = verdict.failing.some((r) => r.sandboxDown);
  const missedOrStopped =
    !verdict.readable ||
    verdict.failing.some(
      (r) => r.status === "missing" || r.status === "stopped",
    );
  const lead = [
    missedOrStopped &&
      "left no run record, or left one saying it stopped before doing its job",
    sandboxDown &&
      "ran twice in a row without its cloud sandbox, whatever outcome it recorded",
  ]
    .filter(Boolean)
    .join("; or ");
  const body = [
    `At least one scheduled routine's latest run ${lead}.`,
    "",
    ...lines,
    "",
    `Each routine ends its run by commenting a run record on [the heartbeat issue](${heartbeat}) ([format](${routinesDoc})). No record usually means the session died at startup, which the scheduled task may still report as a failed or even a succeeded run; a \`stopped\` record says why in its next line.`,
    "",
    ...(sandboxDown
      ? [
          `A \`sandbox=\` value other than \`done\` or \`off\` is the run's cloud stack failing to come up, copied from \`scripts/ci/sandbox-state.mjs\`; \`failed:<class>\` names the class bringup gave it. That is the environment's settings, not the repo: match the class against [CLOUD_SANDBOX.md § When bringup fails](https://github.com/${repo}/blob/main/${BRINGUP_FAILS_DOC}) and change what it names in the scheduled session's Claude Code environment.`,
          "",
        ]
      : []),
    `The routines are scheduled tasks bound to the Claude Code session *Frapp scheduled tasks* ([how they run](https://github.com/${repo}/blob/main/docs/ci-cd/routines.md)). Read that session's latest run, and the task's last run in \`list_triggers\`, and fix the cause. A console job (#7584) is started by the Frapp console, which posts its record itself: read the job on the console's Settings › Jobs and its run on Work, and press Run now there once the cause is fixed. Running the routine again posts a fresh record, and the next heartbeat run closes this. Don't post a record by hand to clear it.`,
  ];
  if (runUrl) body.push("", `Run: ${runUrl}`);
  return body.join("\n");
}

export async function runWatchdog({
  verdict,
  token,
  repo,
  runUrl = "",
  fetchImpl,
}) {
  if (!verdict.ok) {
    const raised = await raiseAlert({
      token,
      repo,
      fetchImpl,
      alert: ALERT,
      buildIssueBody: () => buildAlertIssueBody({ verdict, repo, runUrl }),
      buildCommentBody: ({ reopened }) =>
        `${reopened ? "Reopened — " : ""}still failing: ${verdict.reason}${runUrl ? `\n\nRun: ${runUrl}` : ""}`,
      refreshBodyOnRaise: true,
    });
    return { outcome: "fail", alert: raised };
  }

  const resolved = await resolveAlert({
    token,
    repo,
    fetchImpl,
    alert: ALERT,
    buildRecoveryBody: () =>
      `Every judged routine's latest scheduled run left a done record, and no routine's last two runs were both without their cloud sandbox.${runUrl ? `\n\nRun: ${runUrl}` : ""}`,
  });
  // As the other daily watchdogs: a clean run that can't read its alert is red,
  // because a lasting read failure means the next real failure can't raise one
  // either, and a close that left the alert open is red too.
  if (resolved.action === "unread") {
    return { outcome: "fail", resolved: false, lookupOk: false };
  }
  return {
    outcome: resolved.action === "failed" ? "fail" : "pass",
    resolved: resolved.action === "closed",
    lookupOk: true,
  };
}

async function main() {
  const probeOnly = process.argv.includes("--probe-only");
  const token = process.env.GITHUB_TOKEN || process.env.GITHUB_PAT || "";
  if (!token) {
    const message = "GITHUB_TOKEN or GITHUB_PAT is required.";
    console.error(
      process.env.GITHUB_ACTIONS ? `::error::${message}` : `Error: ${message}`,
    );
    process.exit(1);
  }
  const repo = requireEnv("GITHUB_REPOSITORY");

  const verdict = await readHeartbeat({ token, repo });
  for (const routine of verdict.routines) console.log(describeRoutine(routine));
  (verdict.ok ? console.log : console.error)(
    `${verdict.ok ? "PASS" : "FAIL"}: ${verdict.reason}`,
  );
  if (probeOnly) process.exit(verdict.ok ? 0 : 1);

  const runUrl = process.env.RUN_URL ?? "";
  const watchdog = await runWatchdog({ verdict, token, repo, runUrl });
  if (!verdict.ok && watchdog.alert?.action === "failed") {
    console.error(
      "::error::a routine missed or stopped its run, or ran twice without its cloud sandbox, and the alert issue could not be written",
    );
  }
  if (verdict.ok && watchdog.lookupOk === false) {
    console.error(
      "::error::Could not read the alert issues, so no alert was closed this run",
    );
  } else if (verdict.ok && watchdog.outcome === "fail") {
    console.error(
      "::error::every routine is recording its runs but the alert issue could not be closed",
    );
  }
  process.exit(watchdog.outcome === "pass" ? 0 : 1);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`Unhandled error: ${error.stack ?? error.message}`);
    process.exit(1);
  });
}
