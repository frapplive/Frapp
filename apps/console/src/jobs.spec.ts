import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { JOBS, latestDue, nextDue, scheduleWords } from "./job-list.js";
import { HEARTBEAT_ISSUE, parseClock, parseWeekdays, readJobs, recordComment, recordRuns, recordSchedules, runJobNow, scheduleLine, setJob, tickJobs } from "./jobs.js";
import { createQueue } from "./queue.js";
import { createStarts, PROMPT_VERSION, sealKey, type Fire } from "./starts.js";
import { OWNER, testDatabase } from "./testing/harness.js";
import { markLimit } from "./usage.js";

/**
 * Scheduled jobs (#7584): the console queues a run of each job that is on when it is due, in the owner's time zone; a
 * run is a start of kind `job` that waits in the start queue like any start, and the console records each finished run
 * on the heartbeat issue. Anthropic is never called: `fire` hands each start its own session.
 */

const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");
const owner = { githubId: OWNER.id, login: OWNER.login };
const theOwner = { ...owner, owner: true };
const SLUG = "backlog-grooming";
// Saturday 2026-12-12, 12:00 in New York (EST, UTC-5).
const SATURDAY = new Date("2026-12-12T17:00:00Z");
// Sunday 2026-12-13, 21:07 in New York: the job's default slot.
const SUNDAY_DUE = new Date("2026-12-14T02:07:00Z");

/** Backlog grooming's row as Settings reads it. */
const grooming = async (one: { db: Db; now: () => Date; queue: Parameters<typeof readJobs>[2] }) =>
  (await readJobs(one.db, one.now(), one.queue)).find((job) => job.slug === SLUG);

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

async function desk() {
  const db = await testDatabase();
  open.push(db);
  let clock = SATURDAY;
  const fired: string[] = [];
  const fire: Fire = (_url, _token, text) => {
    fired.push(text);
    return Promise.resolve({ ok: true, sessionId: `session_${fired.length}`, sessionUrl: `https://claude.ai/code/session_${fired.length}` });
  };
  const starts = createStarts({ db, fire, key: () => KEY, now: () => clock, hub: false });
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3) returning id",
    [OWNER.id, OWNER.login, SATURDAY],
  );
  const connection = Number(rows[0]?.id);
  await starts.setAddress(owner, "Account A", URL_A, TOKEN);
  await db.query("update console.agent_start_addresses set prompt_seen_at = $1, prompt_version = $2", [SATURDAY, PROMPT_VERSION]);
  const queue = createQueue({ db, starts, now: () => clock });
  const tick = () => tickJobs({ db, queue, owner, now: clock });
  const posted: { issue: number; body: string }[] = [];
  let refuse = false;
  const record = () =>
    recordRuns({
      db,
      now: clock,
      post: (issue, body) => {
        if (refuse) return Promise.reject(new Error("GitHub said no"));
        posted.push({ issue, body });
        return Promise.resolve();
      },
    });
  /** The session a start made calls get_start, then checks in with `state`. */
  const session = async (start: number, state: string | null) => {
    const id = `mcp-${start}`;
    await db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, state, checked_in_at) values ($1, $2, 'claude', $3, $3, $4, $3) " +
        "on conflict (id) do update set state = excluded.state, last_seen_at = excluded.last_seen_at",
      [id, connection, clock, state],
    );
    return starts.steps(start, { githubId: OWNER.id, label: "Account A" }, id, PROMPT_VERSION);
  };
  const jobStarts = async () => (await db.query<{ id: string | number; scheduled_job: string; due_at: Date | string | null; issue: number | null }>("select id, scheduled_job, due_at, issue from console.agent_starts where kind = 'job' order by id")).rows;
  return {
    db,
    queue,
    fired,
    posted,
    tick,
    record,
    session,
    jobStarts,
    refuse: (value: boolean) => void (refuse = value),
    at: (date: Date) => void (clock = date),
    now: () => clock,
  };
}

describe("due times, in the owner's time zone", () => {
  it("follows the clock across the autumn change: Sunday 21:07 is 01:07Z in EDT and 02:07Z in EST", () => {
    const sunday = { weekdays: [0], atMinute: 21 * 60 + 7 };
    expect(latestDue(sunday, new Date("2026-10-26T03:00:00Z"))?.toISOString()).toBe("2026-10-26T01:07:00.000Z");
    expect(latestDue(sunday, new Date("2026-11-09T03:00:00Z"))?.toISOString()).toBe("2026-11-09T02:07:00.000Z");
    // Just before it, the week before's.
    expect(latestDue(sunday, new Date("2026-11-09T02:06:00Z"))?.toISOString()).toBe("2026-11-02T02:07:00.000Z");
    expect(nextDue(sunday, new Date("2026-11-02T02:07:00Z"))?.toISOString()).toBe("2026-11-09T02:07:00.000Z");
  });

  it("follows the spring change, and every day is an empty list", () => {
    const daily = { weekdays: [], atMinute: 8 * 60 + 7 };
    expect(latestDue(daily, new Date("2026-03-08T11:00:00Z"))?.toISOString()).toBe("2026-03-07T13:07:00.000Z");
    expect(latestDue(daily, new Date("2026-03-08T13:00:00Z"))?.toISOString()).toBe("2026-03-08T12:07:00.000Z");
    expect(scheduleWords(daily)).toBe("Every day at 08:07");
    // 02:30 never comes on the spring change: it runs at 03:30 EDT, an hour later, not at 01:30 EST.
    const skipped = { weekdays: [], atMinute: 2 * 60 + 30 };
    expect(latestDue(skipped, new Date("2026-03-08T08:00:00Z"))?.toISOString()).toBe("2026-03-08T07:30:00.000Z");
    expect(nextDue(skipped, new Date("2026-03-08T06:00:00Z"))?.toISOString()).toBe("2026-03-08T07:30:00.000Z");
    // 01:30 comes twice on the autumn change: its first pass, in EDT.
    expect(latestDue({ weekdays: [], atMinute: 90 }, new Date("2026-11-01T07:00:00Z"))?.toISOString()).toBe("2026-11-01T05:30:00.000Z");
    expect(scheduleWords({ weekdays: [3, 0], atMinute: 7 })).toBe("Sundays, Wednesdays at 00:07");
  });

  it("reads the days and the time from a form", () => {
    expect(parseWeekdays(["3", "0", "3"])).toEqual([0, 3]);
    expect(parseWeekdays(["0", "1", "2", "3", "4", "5", "6"])).toEqual([]);
    expect(() => parseWeekdays([])).toThrow("Pick at least one day.");
    expect(() => parseWeekdays(["7"])).toThrow("Sunday (0) to Saturday (6)");
    expect(parseClock("21:07")).toBe(1267);
    expect(() => parseClock("25:00")).toThrow("as 21:07");
  });
});

describe("the scheduler", () => {
  it("starts nothing for a job that is off, which every job is until the owner turns it on", async () => {
    const one = await desk();
    one.at(new Date(SUNDAY_DUE.getTime() + 60_000));
    expect(await one.tick()).toEqual({ queued: [], skipped: [] });
    expect(one.fired).toHaveLength(0);
    const job = await grooming(one);
    expect(job).toMatchObject({ slug: SLUG, enabled: false, schedule: { weekdays: [0], atMinute: 22 * 60 + 37 }, next: null, lastRun: null });
  });

  it("queues and starts a run once it is due, on no issue, with the job's steps from get_start", async () => {
    const one = await desk();
    await setJob(one.db, theOwner, SLUG, { enabled: true, weekdays: [0], atMinute: 1267 }, one.now());
    // Turned on, nothing starts until its time.
    expect((await one.tick()).queued).toEqual([]);
    expect((await grooming(one))?.next?.toISOString()).toBe(SUNDAY_DUE.toISOString());
    one.at(new Date(SUNDAY_DUE.getTime() + 30_000));
    expect((await one.tick()).queued).toEqual([SLUG]);
    expect(JSON.parse(one.fired[0] ?? "{}")).toMatchObject({ kind: "job", issue: null, plan: null, started_by: OWNER.login });
    const [made] = await one.jobStarts();
    expect(made).toMatchObject({ scheduled_job: SLUG, issue: null });
    expect(new Date(made?.due_at ?? 0).toISOString()).toBe(SUNDAY_DUE.toISOString());
    const steps = await one.session(Number(made?.id), "working");
    expect(steps).toMatchObject({ kind: "job", issue: null, scheduled_job: SLUG, skill: "backlog-grooming" });
    expect(steps.steps).toContain("scheduled job start");
    expect(steps.steps).toContain(".claude/skills/backlog-grooming/SKILL.md");
    // A tick within the same due time queues nothing more.
    one.at(new Date(SUNDAY_DUE.getTime() + 120_000));
    expect((await one.tick()).queued).toEqual([]);
    // Its running tile is named for the job.
    const [running] = await one.queue.runningStarts();
    expect(running).toMatchObject({ kind: "job", job: SLUG, title: "Backlog grooming" });
  });

  it("queues only the newest due time after the console was down, not a backlog", async () => {
    const one = await desk();
    await setJob(one.db, theOwner, SLUG, { enabled: true, weekdays: [], atMinute: 8 * 60 }, one.now());
    // Down from Saturday noon to Tuesday 09:00: three 08:00 runs passed.
    one.at(new Date("2026-12-15T14:00:00Z"));
    expect((await one.tick()).queued).toEqual([SLUG]);
    const made = await one.jobStarts();
    expect(made).toHaveLength(1);
    expect(new Date(made[0]?.due_at ?? 0).toISOString()).toBe("2026-12-15T13:00:00.000Z");
  });

  it("queues one run when two console instances tick at once", async () => {
    const one = await desk();
    await setJob(one.db, theOwner, SLUG, { enabled: true, weekdays: [0], atMinute: 1267 }, one.now());
    one.at(new Date(SUNDAY_DUE.getTime() + 30_000));
    const ticks = await Promise.all([one.tick(), one.tick()]);
    expect(ticks.flatMap((ticked) => ticked.queued)).toEqual([SLUG]);
    expect(await one.jobStarts()).toHaveLength(1);
  });

  it("skips a due time while the run before is still going, and says so on the job", async () => {
    const one = await desk();
    await setJob(one.db, theOwner, SLUG, { enabled: true, weekdays: [], atMinute: 8 * 60 }, one.now());
    one.at(new Date("2026-12-13T13:01:00Z"));
    expect((await one.tick()).queued).toEqual([SLUG]);
    const [made] = await one.jobStarts();
    await one.session(Number(made?.id), "working");
    // The next morning it is still at work.
    one.at(new Date("2026-12-14T13:01:00Z"));
    await one.session(Number(made?.id), "working");
    expect(await one.tick()).toEqual({ queued: [], skipped: [SLUG] });
    expect(await one.jobStarts()).toHaveLength(1);
    expect((await grooming(one))?.note).toContain("the one before was still in line or running");
  });

  it("skips a due time while the run before still waits in line for room", async () => {
    const one = await desk();
    await setJob(one.db, theOwner, SLUG, { enabled: true, weekdays: [], atMinute: 8 * 60 }, one.now());
    // The only account is at its usage limit for two days: the run waits in the start queue.
    await markLimit(one.db, { githubId: OWNER.id, label: "Account A" }, { until: new Date("2026-12-15T00:00:00Z"), by: OWNER.login, byAgent: false }, one.now());
    one.at(new Date("2026-12-13T13:01:00Z"));
    expect((await one.tick()).queued).toEqual([SLUG]);
    expect(one.fired).toHaveLength(0);
    expect((await grooming(one))?.waiting).not.toBeNull();
    one.at(new Date("2026-12-14T13:01:00Z"));
    expect(await one.tick()).toEqual({ queued: [], skipped: [SLUG] });
    const { rows } = await one.db.query("select id from console.agent_queue where kind = 'job'");
    expect(rows).toHaveLength(1);
  });

  it("lets only the owner set a job, and audits each write", async () => {
    const one = await desk();
    await expect(setJob(one.db, { ...owner, owner: false }, SLUG, { enabled: true, weekdays: [0], atMinute: 1 }, one.now())).rejects.toThrow("Only the owner");
    await expect(setJob(one.db, theOwner, "no-such-job", { enabled: true, weekdays: [0], atMinute: 1 }, one.now())).rejects.toThrow("no such job");
    await setJob(one.db, theOwner, SLUG, { enabled: true, weekdays: [1, 3], atMinute: 600 }, one.now());
    const { rows } = await one.db.query<{ action: string; detail: Record<string, unknown> }>("select action, detail from console.audit_log where action = 'job_set'");
    expect(rows).toEqual([{ action: "job_set", detail: { job: SLUG, enabled: true, weekdays: "1,3", at_minute: 600 } }]);
    const job = await grooming(one);
    expect(job).toMatchObject({ enabled: true, schedule: { weekdays: [1, 3], atMinute: 600 }, setBy: OWNER.login });
  });

  it("queues one run of each job due in the same tick", async () => {
    const one = await desk();
    await setJob(one.db, theOwner, "board-sweep", { enabled: true, weekdays: [0], atMinute: 21 * 60 + 7 }, one.now());
    await setJob(one.db, theOwner, SLUG, { enabled: true, weekdays: [0], atMinute: 22 * 60 + 37 }, one.now());
    // Sunday 23:00 in New York: both are due, the console having been down through both times.
    one.at(new Date("2026-12-14T04:00:00Z"));
    expect((await one.tick()).queued).toEqual(["board-sweep", SLUG]);
    expect(await one.tick()).toEqual({ queued: [], skipped: [] });
    const { rows } = await one.db.query<{ scheduled_job: string }>("select scheduled_job from console.agent_queue where kind = 'job' order by id");
    expect(rows.map((row) => row.scheduled_job)).toEqual(["board-sweep", SLUG]);
  });

  it("comments each saved schedule on the heartbeat issue once, and tries again when GitHub refuses (#7591)", async () => {
    const one = await desk();
    const posted: { issue: number; body: string }[] = [];
    let refuse = false;
    const post = (issue: number, body: string) => {
      if (refuse) return Promise.reject(new Error("GitHub said no"));
      posted.push({ issue, body });
      return Promise.resolve();
    };
    const logged: string[] = [];
    const schedules = () => recordSchedules({ db: one.db, post, log: (line) => void logged.push(line) });
    expect(await schedules()).toEqual([]);
    await setJob(one.db, theOwner, SLUG, { enabled: true, weekdays: [6], atMinute: 22 * 60 + 37 }, one.now());
    expect(await schedules()).toEqual([SLUG]);
    expect(await schedules()).toEqual([]);
    expect(posted).toHaveLength(1);
    expect(posted[0]?.issue).toBe(HEARTBEAT_ISSUE);
    const lines = posted[0]?.body.split("\n") ?? [];
    // The line routine-heartbeat.mjs SCHEDULE_PATTERN reads first, the ending it trusts last.
    expect(lines[0]).toBe("routine-schedule: v1 job=backlog-grooming on=yes days=6 at=22:37 zone=America/New_York");
    expect(lines[1]).toBe(`Saved by ${OWNER.login} in the console's Settings › Jobs.`);
    expect(lines.at(-1)).toBe("Recorded by the Frapp console (#7584).");
    expect(scheduleLine(SLUG, { enabled: false, weekdays: [], atMinute: 7 })).toBe("routine-schedule: v1 job=backlog-grooming on=no days=0,1,2,3,4,5,6 at=00:07 zone=America/New_York");
    // Switched off while GitHub refuses: the save stands, the failure is logged with its cause, and the next pass posts it.
    await setJob(one.db, theOwner, SLUG, { enabled: false, weekdays: [6], atMinute: 600 }, one.now());
    refuse = true;
    expect(await schedules()).toEqual([]);
    expect(logged.join("\n")).toContain("GitHub said no");
    expect(await grooming(one)).toMatchObject({ enabled: false, schedule: { weekdays: [6], atMinute: 600 } });
    refuse = false;
    expect(await schedules()).toEqual([SLUG]);
    expect(posted.at(-1)?.body).toMatch(/^routine-schedule: v1 job=backlog-grooming on=no days=6 at=10:00 /);
  });

  it("repeats the schedule when a due time is skipped, so a job whose run is stuck stays judged", async () => {
    const one = await desk();
    const posted: string[] = [];
    const post = (_issue: number, body: string) => {
      posted.push(body);
      return Promise.resolve();
    };
    const schedules = () => recordSchedules({ db: one.db, post });
    await setJob(one.db, theOwner, SLUG, { enabled: true, weekdays: [], atMinute: 8 * 60 }, one.now());
    await schedules();
    await markLimit(one.db, { githubId: OWNER.id, label: "Account A" }, { until: new Date("2026-12-20T00:00:00Z"), by: OWNER.login, byAgent: false }, one.now());
    one.at(new Date("2026-12-13T13:01:00Z"));
    await one.tick();
    expect(await schedules()).toEqual([]);
    one.at(new Date("2026-12-14T13:01:00Z"));
    expect((await one.tick()).skipped).toEqual([SLUG]);
    expect(await schedules()).toEqual([SLUG]);
    expect(posted.at(-1)?.split("\n").slice(0, 2)).toEqual(["routine-schedule: v1 job=backlog-grooming on=yes days=0,1,2,3,4,5,6 at=08:00 zone=America/New_York", "Repeated: a due time was skipped while the run before is still in line or running."]);
  });

  it("shows Board Sweep off at the routine's slot, and grooming after it", async () => {
    const one = await desk();
    const jobs = await readJobs(one.db, one.now(), one.queue);
    expect(jobs.map((job) => [job.slug, job.enabled, job.schedule])).toEqual([
      ["board-sweep", false, { weekdays: [0], atMinute: 21 * 60 + 7 }],
      [SLUG, false, { weekdays: [0], atMinute: 22 * 60 + 37 }],
    ]);
  });

  it("runs a job now for the owner, on or off, and hands a second press the same run", async () => {
    const one = await desk();
    await expect(runJobNow(one.db, one.queue, { ...owner, owner: false }, SLUG)).rejects.toThrow("Only the owner");
    const first = await runJobNow(one.db, one.queue, theOwner, SLUG);
    expect(first.state).toBe("started");
    const { rows: pressed } = await one.db.query<{ detail: Record<string, unknown> }>("select detail from console.audit_log where action = 'job_run_now'");
    expect(pressed).toEqual([{ detail: { job: SLUG } }]);
    const again = await runJobNow(one.db, one.queue, theOwner, SLUG);
    expect(again).toMatchObject({ state: "started", already: true });
    expect(await one.jobStarts()).toHaveLength(1);
  });
});

describe("run records on the heartbeat issue", () => {
  it("writes the routines' record line, with the reason on the next line", () => {
    const body = recordComment({ slug: SLUG, outcome: "done", reason: "Its session checked in done.", start: 7, account: "Account A", sessionUrl: "https://claude.ai/code/session_7" });
    expect(body.split("\n").slice(0, 2)).toEqual(["routine-run: v1 routine=backlog-grooming outcome=done", "Its session checked in done."]);
    // The heartbeat trusts the App's comment only when it ends so (routine-heartbeat.mjs CONSOLE_RECORD_END).
    expect(body.split("\n").at(-1)).toMatch(/Recorded by the Frapp console \(#7584\)\.$/);
    // With the job's schedule, its line comes after the reason, so the heartbeat always has the newest in reach.
    const withSchedule = recordComment({ slug: SLUG, outcome: "done", reason: "Its session checked in done.", start: 7, account: "Account A", sessionUrl: null, schedule: { enabled: true, weekdays: [0], atMinute: 1357 } });
    expect(withSchedule.split("\n")).toEqual([
      "routine-run: v1 routine=backlog-grooming outcome=done",
      "Its session checked in done.",
      "",
      "routine-schedule: v1 job=backlog-grooming on=yes days=0 at=22:37 zone=America/New_York",
      "Start 7 in Account A, no session link. Recorded by the Frapp console (#7584).",
    ]);
  });

  it("records a run done once its session checks in done, and only once", async () => {
    const one = await desk();
    const placed = await runJobNow(one.db, one.queue, theOwner, SLUG);
    const start = placed.state === "started" ? placed.started.id : 0;
    await one.session(start, "working");
    expect(await one.record()).toEqual([]);
    await one.session(start, "done");
    expect(await one.record()).toEqual([start]);
    expect(await one.record()).toEqual([]);
    expect(one.posted).toHaveLength(1);
    expect(one.posted[0]?.issue).toBe(HEARTBEAT_ISSUE);
    expect(one.posted[0]?.body).toMatch(/^routine-run: v1 routine=backlog-grooming outcome=done\n/);
    // A Run now of a job that is off says so: the heartbeat judges nothing of it.
    expect(one.posted[0]?.body).toContain("\nroutine-schedule: v1 job=backlog-grooming on=no days=0 at=22:37 zone=America/New_York\n");
    expect((await grooming(one))?.lastRun).toMatchObject({ start, state: "done" });
  });

  it("records a run stopped when its session goes silent, and tries again when GitHub refuses the comment", async () => {
    const one = await desk();
    const placed = await runJobNow(one.db, one.queue, theOwner, SLUG);
    const start = placed.state === "started" ? placed.started.id : 0;
    await one.session(start, "working");
    // Three hours with no call: it no longer holds a slot.
    one.at(new Date(one.now().getTime() + 3 * 3_600_000));
    one.refuse(true);
    expect(await one.record()).toEqual([]);
    one.refuse(false);
    expect(await one.record()).toEqual([start]);
    expect(one.posted[0]?.body).toMatch(/^routine-run: v1 routine=backlog-grooming outcome=stopped\nIts session went silent/);
  });

  it("records a run that ends waiting for a person's answer on its cards as done: its cards stay open", async () => {
    const one = await desk();
    const placed = await runJobNow(one.db, one.queue, theOwner, SLUG);
    const start = placed.state === "started" ? placed.started.id : 0;
    await one.session(start, "waiting_for_review");
    expect(await one.record()).toEqual([start]);
    expect(one.posted[0]?.body).toMatch(/^routine-run: v1 routine=backlog-grooming outcome=done\n/);
  });

  it("records nothing for a run turned away whose row waits for another account, and says it was put back", async () => {
    const one = await desk();
    const placed = await runJobNow(one.db, one.queue, theOwner, SLUG);
    const start = placed.state === "started" ? placed.started.id : 0;
    // As a 429 leaves it: the start failed, and a row of the job waits in line again.
    await one.db.query("update console.agent_starts set outcome = 'failed', reason = 'http_429' where id = $1", [start]);
    await one.db.query("update console.agent_queue set state = 'waiting', start_id = null where kind = 'job'");
    expect(await one.record()).toEqual([]);
    expect(one.posted).toHaveLength(0);
    expect((await grooming(one))?.lastRun?.state).toBe("retried");
  });

  it("knows every job's skill", () => {
    for (const job of JOBS) expect(job.skill).toMatch(/^[a-z-]+$/);
  });
});
