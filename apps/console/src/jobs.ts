/**
 * Scheduled jobs (#7584, Paul 2026-12-10): the console starts an agent on a schedule, in whichever connected account
 * has room, instead of a Claude scheduled task in one account. Which jobs there are, and their steps, is job-list.ts.
 *
 * - The owner turns a job on and sets its days and time in Settings › Jobs (`setJob`); Run now queues one run at once
 *   (`runJobNow`). A job with no row in console.jobs is off, at its default days and time.
 * - Every minute `tickJobs` queues a run of each job that is on and has a due time it has not dealt with. Only the
 *   newest due time is queued (a console that was down does not catch up on a backlog), and a run is skipped, with a
 *   note on the job, while its previous run is still in line or running. A run waits in the start queue like any start
 *   (queue.ts): the queue picks the account, paces it as a build (pacing.ts), and starts it when an account has room.
 * - `recordRuns` comments each finished run's record on the heartbeat issue, in the routines' format
 *   (docs/ci-cd/routines.md § Run record), so scripts/ci/routine-heartbeat.mjs watches console jobs as it watches the
 *   routines. The console writes it, not the agent: a session that dies writes nothing.
 * - The heartbeat judges a job by the schedule the owner saved (#7591), which it reads from the same issue.
 *   `recordSchedules` comments a schedule record there (`scheduleComment`) after each save, and again after a due time
 *   skipped while a run is stuck, so a job that is on keeps one in reach though no run ends. It works from the audit
 *   log, so a comment GitHub refused is tried again on the next pass. Each run record repeats the schedule line too.
 */

import { audit, type Actor } from "./audit.js";
import { ZONE } from "./day.js";
import type { Db } from "./db.js";
import { NotAllowed, NotValid } from "./github-act.js";
import { clockOf, EVERY_DAY, JOBS, scheduledJobOf, latestDue, nextDue, type JobDefinition } from "./job-list.js";
import type { Queue } from "./queue.js";
import { RUNNING_STARTS, runningCutoffs, SESSION_OF } from "./session-ties.js";
import { NotStarted, type Placed } from "./starts.js";

/** The `routine-state` issue every routine comments its run record on (routine-heartbeat.mjs `HEARTBEAT_ISSUE`). */
export const HEARTBEAT_ISSUE = 2966;
/** How far back the record sweep looks for a run it has not recorded. */
const RECORD_DAYS = 7;

/** A job as Settings shows it: its definition, the owner's settings, and how its runs went. */
export interface JobState extends JobDefinition {
  enabled: boolean;
  /** The days and time in force: the owner's, or the definition's default where no row is. */
  schedule: { weekdays: number[]; atMinute: number };
  next: Date | null;
  /** Why the newest due time was skipped; null when it was not. */
  note: string | null;
  setBy: string | null;
  setAt: Date | null;
  /** A run waiting in the start queue, or null. */
  waiting: { row: number; reason: string | null } | null;
  /** Its newest start, and what came of it. */
  lastRun: { start: number; at: Date; account: string; state: RunOutcome["state"]; sessionUrl: string | null } | null;
}

interface JobRecord {
  slug: string;
  enabled: boolean;
  weekdays: number[] | null;
  at_minute: number;
  last_due_at: Date | string | null;
  note: string | null;
  set_by_login: string | null;
  set_at: Date | string | null;
}

const stamp = (value: Date | string | null) => (value === null ? null : new Date(value));

async function storedRows(db: Db): Promise<Map<string, JobRecord>> {
  const { rows } = await db.query<JobRecord>("select slug, enabled, weekdays, at_minute, last_due_at, note, set_by_login, set_at from console.jobs");
  return new Map(rows.map((row) => [row.slug, row]));
}

/** The schedule in force for a job: its row's, else its definition's default. */
const scheduleOf = (job: JobDefinition, row: JobRecord | undefined) =>
  row ? { weekdays: (row.weekdays ?? []).map(Number), atMinute: Number(row.at_minute) } : { weekdays: [...job.weekdays], atMinute: job.atMinute };

/** One job start, as both Settings and the record sweep read it. */
interface RunRecord {
  id: string | number;
  scheduled_job: string;
  created_at: Date | string;
  outcome: string;
  reason: string | null;
  account_label: string;
  session_url: string | null;
  released_at: Date | string | null;
  run_recorded_at: Date | string | null;
  requeued: boolean;
  waits_again: boolean;
  state: string | null;
}

const RUN_SELECT =
  "select s.id, s.scheduled_job, s.created_at, s.outcome, s.reason, s.account_label, s.session_url, s.released_at, s.run_recorded_at, " +
  "exists (select 1 from console.agent_queue q where q.requeued_from = s.id) as requeued, " +
  // A start Anthropic turned away for the account's limit leaves its row waiting in line for another account.
  "(s.outcome = 'failed' and exists (select 1 from console.agent_queue q where q.scheduled_job = s.scheduled_job and q.state in ('waiting', 'held', 'starting') and q.created_at <= s.created_at)) as waits_again, " +
  `(select g.state from console.agent_sessions g where ${SESSION_OF} order by g.last_seen_at desc limit 1) as state ` +
  "from console.agent_starts s where s.kind = 'job' ";

/** A session that checked in this way finished its job: done, or waiting for a person to answer the cards it left. */
const FINISHED = new Set(["done", "waiting_for_review"]);
const STOPPED_WORDS: Record<string, string> = {
  blocked: "Its session checked in blocked.",
  limit_hit: "Its account hit its usage limit.",
};

/**
 * How a job's run stands: the one rule Settings › Jobs and the record sweep share. `retried` is a start the queue put back
 * in line, or one Anthropic turned away whose row waits for another account: the run that does start is the one that
 * counts. `running` is a start that still holds a slot, or has not been heard from yet.
 */
export type RunOutcome = { state: "running" } | { state: "retried" } | { state: "done"; reason: string } | { state: "stopped"; reason: string };
function outcomeOf(row: RunRecord, live: ReadonlySet<number>): RunOutcome {
  if (row.requeued || row.waits_again) return { state: "retried" };
  if (row.state !== null && FINISHED.has(row.state))
    return { state: "done", reason: row.state === "done" ? "Its session checked in done." : "Its session finished, leaving questions on cards for a person." };
  if (row.outcome === "failed") return { state: "stopped", reason: `It did not start (${row.reason ?? "failed"}).` };
  if (row.outcome === "asked" || live.has(Number(row.id))) return { state: "running" };
  if (row.released_at !== null) return { state: "stopped", reason: "It was released before it finished." };
  return { state: "stopped", reason: STOPPED_WORDS[row.state ?? ""] ?? "Its session went silent before it checked in done." };
}

/** The ids of the starts that hold a slot now (session-ties.ts RUNNING_STARTS). */
async function liveStarts(db: Db, now: Date): Promise<Set<number>> {
  const { rows } = await db.query<{ id: string | number }>(RUNNING_STARTS, runningCutoffs(now));
  return new Set(rows.map((one) => Number(one.id)));
}

/** Every job the code knows, as Settings shows it. */
export async function readJobs(db: Db, now: Date, queue: Pick<Queue, "line">): Promise<JobState[]> {
  const stored = await storedRows(db);
  const line = await queue.line();
  const { rows: starts } = await db.query<RunRecord>(`select distinct on (r.scheduled_job) r.* from (${RUN_SELECT}) r order by r.scheduled_job, r.id desc`);
  const live = starts.length ? await liveStarts(db, now) : new Set<number>();
  return JOBS.map((job) => {
    const row = stored.get(job.slug);
    const schedule = scheduleOf(job, row);
    const enabled = row?.enabled === true;
    const queued = line.find((one) => one.job === job.slug && one.state !== "starting");
    const last = starts.find((one) => one.scheduled_job === job.slug);
    return {
      ...job,
      enabled,
      schedule,
      next: enabled ? nextDue(schedule, now) : null,
      note: row?.note ?? null,
      setBy: row?.set_by_login ?? null,
      setAt: stamp(row?.set_at ?? null),
      waiting: queued ? { row: queued.id, reason: queued.reason } : null,
      lastRun: last ? { start: Number(last.id), at: new Date(last.created_at), account: last.account_label, state: outcomeOf(last, live).state, sessionUrl: last.session_url } : null,
    };
  });
}

/** The days a form sends ("0", "1" … "6", each a value of the same field), or why they cannot be taken. */
export function parseWeekdays(values: readonly string[]): number[] {
  const days = values.map((value) => Number(value));
  if (days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw new NotValid("Each day is Sunday (0) to Saturday (6).");
  if (!days.length) throw new NotValid("Pick at least one day.");
  const set = [...new Set(days)].sort((a, b) => a - b);
  // Every day is stored as none, which the schedule reads as every day.
  return set.length === 7 ? [] : set;
}

/** "21:07" from a form's time field, as minutes after midnight, or why it cannot be taken. */
export function parseClock(text: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  const hours = Number(match?.[1]);
  const minutes = Number(match?.[2]);
  if (!match || hours > 23 || minutes > 59) throw new NotValid("The time is a time of day, as 21:07.");
  return hours * 60 + minutes;
}

/** The ending the heartbeat trusts a console comment by (routine-heartbeat.mjs `CONSOLE_RECORD_END`). */
const RECORDED_BY = "Recorded by the Frapp console (#7584).";

/**
 * A job's schedule as one line, in the format routine-heartbeat.mjs `SCHEDULE_PATTERN` reads (routines.md § Console
 * jobs): `routine-schedule: v1 job=board-sweep on=yes days=0 at=21:07 zone=America/New_York`. Every day is all seven.
 */
export function scheduleLine(slug: string, value: { enabled: boolean; weekdays: readonly number[]; atMinute: number }): string {
  const days = [...new Set(value.weekdays.length ? value.weekdays : EVERY_DAY)].sort((a, b) => a - b).join(",");
  return `routine-schedule: v1 job=${slug} on=${value.enabled ? "yes" : "no"} days=${days} at=${clockOf(value.atMinute)} zone=${ZONE}`;
}

/** The schedule record on the heartbeat issue: the schedule line first, why it was posted, and the console's ending last. */
export const scheduleComment = (slug: string, value: { enabled: boolean; weekdays: readonly number[]; atMinute: number }, why: string) =>
  [scheduleLine(slug, value), why, "", RECORDED_BY].join("\n");

/**
 * Turns a job on or off and sets its days and time. Only the owner may, and the write is audited. Turned on, the
 * newest due time already passed counts as dealt with, so switching a job on never starts it at once: Run now does.
 * The audit row is what `recordSchedules` comments the new schedule on the heartbeat issue from.
 */
export async function setJob(db: Db, by: Actor & { owner: boolean }, slug: string, value: { enabled: boolean; weekdays: number[]; atMinute: number }, now: Date): Promise<void> {
  if (!by.owner) throw new NotAllowed("Only the owner changes the console's settings.");
  const job = scheduledJobOf(slug);
  if (!job) throw new NotValid("The console has no such job.");
  if (!Number.isInteger(value.atMinute) || value.atMinute < 0 || value.atMinute > 1439) throw new NotValid("The time is a time of day, as 21:07.");
  if (value.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw new NotValid("Each day is Sunday (0) to Saturday (6).");
  const passed = latestDue(value, now);
  await db.query(
    "insert into console.jobs (slug, enabled, weekdays, at_minute, last_due_at, note, set_by_login, set_at) values ($1, $2, $3::smallint[], $4, $5, null, $6, $7) " +
      // Off to on, or a new schedule, starts from now: a due time already passed is not run late.
      "on conflict (slug) do update set enabled = excluded.enabled, weekdays = excluded.weekdays, at_minute = excluded.at_minute, " +
      "last_due_at = greatest(console.jobs.last_due_at, excluded.last_due_at), note = null, set_by_login = excluded.set_by_login, set_at = excluded.set_at",
    [slug, value.enabled, value.weekdays, value.atMinute, passed, by.login, now],
  );
  await audit(db, "job_set", by, { job: slug, enabled: value.enabled, weekdays: value.weekdays.join(",") || "every", at_minute: value.atMinute });
}

/** What leads to a schedule record: the owner's save, or a due time skipped while the run before is stuck. */
const SCHEDULE_TRIGGERS = ["job_set", "job_skipped"];

/**
 * Comments each job's schedule on the heartbeat issue when a save or a skipped due time in the audit log is newer than
 * the job's last schedule record (#7591), so the heartbeat judges the schedule the owner set: switched off, it stops
 * judging; moved, it judges the new slot. A job skipped while its run waits for room keeps a record in reach, so a job
 * that stopped running is still judged missing. A comment GitHub refuses is tried again on the next pass. Answers the
 * jobs recorded.
 */
export async function recordSchedules({ db, post, log = () => {} }: { db: Db; post: (issue: number, body: string) => Promise<void>; log?: (line: string) => void }): Promise<string[]> {
  const { rows } = await db.query<{ job: string; action: string; actor_login: string | null; id: string | number }>(
    "select distinct on (detail->>'job') detail->>'job' as job, action, actor_login, id from console.audit_log " +
      "where action = any($1::text[]) and detail ? 'job' order by detail->>'job', id desc",
    [[...SCHEDULE_TRIGGERS, "job_schedule_recorded"]],
  );
  const due = rows.filter((row) => SCHEDULE_TRIGGERS.includes(row.action) && scheduledJobOf(row.job));
  if (!due.length) return [];
  const stored = await storedRows(db);
  const recorded: string[] = [];
  for (const row of due) {
    const job = scheduledJobOf(row.job) as JobDefinition;
    const kept = stored.get(job.slug);
    const value = { enabled: kept?.enabled === true, ...scheduleOf(job, kept) };
    const why = row.action === "job_set" ? `Saved by ${row.actor_login ?? "the owner"} in the console's Settings › Jobs.` : "Repeated: a due time was skipped while the run before is still in line or running.";
    try {
      await post(HEARTBEAT_ISSUE, scheduleComment(job.slug, value, why));
      await audit(db, "job_schedule_recorded", null, { job: job.slug, after: Number(row.id) });
      recorded.push(job.slug);
    } catch (error) {
      log(JSON.stringify({ event: "job_schedule_record_failed", job: job.slug, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
    }
  }
  return recorded;
}

/** The owner's Run now: one run of the job joins the start queue at once, whether or not the job is on. The press is audited before it is tried. */
export async function runJobNow(db: Db, queue: Pick<Queue, "add">, by: Actor & { owner: boolean }, slug: string): Promise<Placed> {
  if (!by.owner) throw new NotAllowed("Only the owner runs a job by hand.");
  if (!scheduledJobOf(slug)) throw new NotValid("The console has no such job.");
  await audit(db, "job_run_now", by, { job: slug });
  return queue.add({ kind: "job", issue: null, account: null, by: { githubId: by.githubId, login: by.login }, scheduledJob: slug, dueAt: null });
}

/** Whether a run of the job is still in line or running: a new due time is then skipped, not stacked. */
async function inFlight(queue: Pick<Queue, "line" | "runningStarts">, slug: string): Promise<boolean> {
  if ((await queue.line()).some((row) => row.job === slug)) return true;
  return (await queue.runningStarts()).some((start) => start.job === slug);
}

/**
 * One minute's pass: queues a run of each job that is on and due. `owner` is who a scheduled run is asked by: the
 * person who turns jobs on. Answers the jobs queued and the jobs skipped.
 */
export async function tickJobs({
  db,
  queue,
  owner,
  now,
  log = () => {},
}: {
  db: Db;
  queue: Pick<Queue, "add" | "line" | "runningStarts">;
  owner: Actor;
  now: Date;
  log?: (line: string) => void;
}): Promise<{ queued: string[]; skipped: string[] }> {
  const stored = await storedRows(db);
  const queued: string[] = [];
  const skipped: string[] = [];
  for (const job of JOBS) {
    const row = stored.get(job.slug);
    if (!row?.enabled) continue;
    const due = latestDue(scheduleOf(job, row), now);
    const dealt = stamp(row.last_due_at);
    if (!due || (dealt && due.getTime() <= dealt.getTime())) continue;
    // The claim: one console instance moves last_due_at past this due time, and only that one queues it.
    const { rows: claimed } = await db.query("update console.jobs set last_due_at = $2, note = null where slug = $1 and enabled and (last_due_at is null or last_due_at < $2) returning slug", [job.slug, due]);
    if (!claimed.length) continue;
    // From here the due time is taken: whatever goes wrong is said on the job, so a run is never lost without a word.
    try {
      if (await inFlight(queue, job.slug)) {
        await db.query("update console.jobs set note = $2 where slug = $1", [job.slug, `Skipped the run due ${due.toISOString()}: the one before was still in line or running.`]);
        await audit(db, "job_skipped", null, { job: job.slug, due: due.toISOString() });
        skipped.push(job.slug);
        continue;
      }
      const placed = await queue.add({ kind: "job", issue: null, account: null, by: owner, scheduledJob: job.slug, dueAt: due });
      await audit(db, "job_queued", null, { job: job.slug, due: due.toISOString(), queue_row: placed.row });
      queued.push(job.slug);
    } catch (error) {
      const words = error instanceof Error ? error.message.slice(0, 300) : "unknown";
      await db.query("update console.jobs set note = $2 where slug = $1", [job.slug, `The run due ${due.toISOString()} was not queued: ${words}`]).catch(() => {});
      // A refusal is the job's to show; anything else (the database) is logged too.
      if (!(error instanceof NotStarted)) log(JSON.stringify({ event: "job_queue_failed", job: job.slug, reason: words }));
    }
  }
  return { queued, skipped };
}

/** The record line, in the format routines.md § Run record states and routine-heartbeat.mjs `RECORD_PATTERN` reads. */
const recordLine = (slug: string, outcome: "done" | "stopped") => `routine-run: v1 routine=${slug} outcome=${outcome}`;

/**
 * A run record's comment: the line, the reason on the next line, the job's schedule line when the code still knows the
 * job (so the heartbeat always has its newest schedule in reach), and where the run was.
 */
export function recordComment(run: {
  slug: string;
  outcome: "done" | "stopped";
  reason: string;
  start: number;
  account: string;
  sessionUrl: string | null;
  schedule?: { enabled: boolean; weekdays: readonly number[]; atMinute: number } | null;
}): string {
  const where = run.sessionUrl ? `[its session](${run.sessionUrl})` : "no session link";
  return [recordLine(run.slug, run.outcome), run.reason, "", ...(run.schedule ? [scheduleLine(run.slug, run.schedule)] : []), `Start ${run.start} in ${run.account}, ${where}. ${RECORDED_BY}`].join("\n");
}

/**
 * Records each finished job run on the heartbeat issue (#7584): `done` when its session finished (`outcomeOf`), `stopped`
 * when it failed to start, was released, stopped otherwise, or went silent. A retried start is marked with no comment: the
 * run that does start is recorded. Each run is recorded once: the row is marked before the comment, and unmarked when the
 * comment cannot be posted. Answers the starts recorded.
 */
export async function recordRuns({ db, post, now, log = () => {} }: { db: Db; post: (issue: number, body: string) => Promise<void>; now: Date; log?: (line: string) => void }): Promise<number[]> {
  const { rows } = await db.query<RunRecord>(`${RUN_SELECT}and s.run_recorded_at is null and s.outcome <> 'asked' and s.created_at >= $1 order by s.id`, [new Date(now.getTime() - RECORD_DAYS * 86_400_000)]);
  if (!rows.length) return [];
  const live = await liveStarts(db, now);
  const stored = await storedRows(db);
  /** The schedule in force for the run's job, as its record repeats it; none for a job the code no longer knows. */
  const scheduleFor = (slug: string) => {
    const job = scheduledJobOf(slug);
    if (!job) return null;
    const row = stored.get(slug);
    return { enabled: row?.enabled === true, ...scheduleOf(job, row) };
  };
  const recorded: number[] = [];
  for (const row of rows) {
    const id = Number(row.id);
    const run = outcomeOf(row, live);
    if (run.state === "running") continue;
    const { rows: mine } = await db.query("update console.agent_starts set run_recorded_at = $2 where id = $1 and run_recorded_at is null returning id", [id, now]);
    if (!mine.length || run.state === "retried") continue;
    try {
      await post(HEARTBEAT_ISSUE, recordComment({ slug: row.scheduled_job, outcome: run.state, reason: run.reason, start: id, account: row.account_label, sessionUrl: row.session_url, schedule: scheduleFor(row.scheduled_job) }));
      await audit(db, "job_recorded", null, { start: id, job: row.scheduled_job, outcome: run.state });
      recorded.push(id);
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 200) : "unknown";
      // Unmarked, the next pass posts it again. Should that fail too, the run is never recorded: said so in the log.
      const cleared = await db.query("update console.agent_starts set run_recorded_at = null where id = $1", [id]).then(
        () => true,
        () => false,
      );
      log(JSON.stringify({ event: cleared ? "job_record_failed" : "job_record_lost", start: id, reason }));
    }
  }
  return recorded;
}
