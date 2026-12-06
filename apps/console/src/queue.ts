/**
 * The start queue (#7018, Paul 2026-12-06: "what if we just only ever had like
 * 5 sessions working at a time, but we had our own internal queue that we
 * could always reorder?").
 *
 * Every start a person or an agent asks for (a plan, a build, a fix, an
 * investigation, a Hub answer) is a row in `console.agent_queue`. The runner
 * (`runOnce`) starts the top row whenever fewer agents are running than the
 * "At a time" setting allows (settings.ts), and it runs every minute, after
 * every change to an agent or a pull request, and straight after a row is
 * added, so a start with a free slot goes at once as before.
 *
 * The queue decides only when. Which account, the hourly ceiling, the answer
 * reserve and every check on the start itself stay in starts.ts: the runner
 * calls `starts.start` for the row, and a refusal that is only about room
 * (`NotStarted.noRoom`) keeps the row waiting instead of refusing it.
 *
 * A test start from Settings never queues: it proves a stored address and
 * makes one short session.
 */

import { audit } from "./audit.js";
import type { Db } from "./db.js";
import type { FixJob } from "./fix-jobs.js";
import { markAnswer } from "./hub.js";
import { atATime } from "./settings.js";
import { edge } from "./queue-rows.js";
import { COUNTED, NotStarted, type StartAsk, type Started, type Starts, WORK_NOT_OVER } from "./starts.js";

/** The kinds that queue: every kind but a test. */
export type QueueKind = "plan" | "build" | "answer" | "chore" | "investigate";

export type QueueState = "needs_yes" | "waiting" | "held" | "starting" | "started" | "refused" | "removed";

/** The states of a row still in the line: not yet started, refused or removed. */
export const IN_LINE: readonly QueueState[] = ["needs_yes", "waiting", "held", "starting"];

/** A start that has run this long with no call from its session no longer holds a slot. One constant, so it can move. */
export const SILENT_SLOT_HOURS = 2;
/** A row left as starting this long is one the console did not live to finish starting: it goes back in line. */
const STARTING_SECONDS = 120;
/** The same kind of start on the same issue this recent is a second press (the same window as starts.ts). */
const SAME_START_MINUTES = 10;
/** Rows are added one at a time, so two presses cannot both pass the double-press check. Any number; it names the lock. */
const QUEUE_LOCK = 67_680_029;

/** A start asked of the queue: a start, with where it goes in the line and what it waits for. */
export interface QueueAsk extends StartAsk {
  kind: QueueKind;
  /** Waits until this issue is closed, or a pull request that closes it merged. */
  after?: number | null;
}

/** What came of adding a row: started at once, or waiting with its place in line (1 is next). */
export type Placed = { state: "started"; row: number; started: Started } | { state: "waiting"; row: number; place: number; reason: string | null };

/** One row of the line, as a page or a tool shows it. */
export interface QueueRow {
  id: number;
  kind: QueueKind;
  issue: number | null;
  title: string | null;
  message: number | null;
  plan: number | null;
  /** The account named, or null when the console chooses. */
  account: string | null;
  by: string;
  byGithubId: number;
  /** The connection's name when an agent asked, else null: a person on a page. */
  byAgent: string | null;
  after: number | null;
  state: QueueState;
  reason: string | null;
  startId: number | null;
  /** Its place among the rows still in line, 1 first; null once it has left the line. */
  place: number | null;
  createdAt: Date;
}

export interface Queue {
  /** Adds a start to the line and runs the line at once. Throws NotStarted when the start itself is refused, now or by the runner straight away. */
  add(ask: QueueAsk): Promise<Placed>;
  /** The rows still in line, in order. */
  line(): Promise<QueueRow[]>;
  /** The rows in line for one issue. */
  forIssue(issue: number): Promise<QueueRow[]>;
  /** How many agents are running now (`RUNNING`). */
  running(): Promise<number>;
  /** Starts rows from the top while there are free slots. Answers once the pass, and any asked for meanwhile, are done. */
  runOnce(): Promise<void>;
  /** Asks for a pass soon, without waiting for it: a timer or a change calls it. */
  nudge(): void;
  /** Takes a row out of the line. Its asker or the owner may. False when it was no longer in line. */
  cancel(id: number, who: { githubId: number; login: string; owner: boolean }): Promise<boolean>;
}

/** The kind's word in a sentence. */
export const kindWord = (kind: QueueKind) => (kind === "chore" ? "fix" : kind === "investigate" ? "investigation" : kind);

/** "Waiting for a free slot, number 2 in line.": the one sentence for a waiting row. */
export const waitingWords = (place: number) => `Waiting for a free slot, number ${place} in line.`;

/**
 * Which sessions a start became: the one it was bound to (an answer, an
 * investigation), or one whose checked-in link names its Claude session.
 */
const SESSION_OF = "(g.id = s.bound_session or (s.session_id is not null and strpos(coalesce(g.session_link, ''), s.session_id) > 0))";
/** Its branch's open pull request is in GitHub's merge queue: the work is done but for the merge. */
const QUEUED_PULL =
  "exists (select 1 from console.github_items q join console.github_pulls d on d.number = q.number where q.is_pull and q.state = 'open' and g.branch is not null and d.head_ref = g.branch and d.auto_merge)";

/**
 * A start holds a slot while it is running: Anthropic started it (not a test),
 * and either no session of it has reached the console yet and it was made in
 * the last SILENT_SLOT_HOURS, or a session of it called within that time, has
 * not checked in done (or at its limit), and its work is not over
 * (starts.ts `WORK_NOT_OVER`: its issue open, its pull request not merged or
 * closed) nor waiting only for the merge queue. $1 is the silent cutoff.
 */
export const RUNNING =
  "s.outcome = 'started' and s.kind <> 'test' and (" +
  `(s.created_at >= $1 and not exists (select 1 from console.agent_sessions g where ${SESSION_OF})) ` +
  `or exists (select 1 from console.agent_sessions g where ${SESSION_OF} and g.last_seen_at >= $1 and coalesce(g.state, '') not in ('done', 'limit_hit') and ${WORK_NOT_OVER} and not ${QUEUED_PULL}))`;

/** A row's `after` has happened: the issue is closed, or a pull request that closes it merged. */
const AFTER_MET =
  "(q.after_issue is null or exists (select 1 from console.github_items a where a.number = q.after_issue and a.state <> 'open') " +
  "or exists (select 1 from console.github_items m where m.is_pull and m.merged_at is not null and m.closes @> to_jsonb(array[q.after_issue])))";

interface QueueRecord {
  id: string | number;
  kind: QueueKind;
  issue: number | null;
  title: string | null;
  message: string | number | null;
  plan_id: string | number | null;
  account_github_id: string | number | null;
  account_label: string | null;
  prefer_github_id: string | number | null;
  prefer_label: string | null;
  by_github_id: string | number;
  by_login: string;
  by_connection_id: string | number | null;
  by_label: string | null;
  by_session: string | null;
  job: FixJob | null;
  may_queue: boolean | null;
  after_issue: number | null;
  state: QueueState;
  reason: string | null;
  start_id: string | number | null;
  created_at: Date | string;
  place: string | number | null;
}

const SELECT =
  "select q.*, i.title, case when q.state in ('needs_yes', 'waiting', 'held', 'starting') then row_number() over (partition by q.state in ('needs_yes', 'waiting', 'held', 'starting') order by q.position, q.id) end as place " +
  "from console.agent_queue q left join console.github_items i on i.number = q.issue ";
const num = (value: string | number | null) => (value === null ? null : Number(value));

const toRow = (row: QueueRecord): QueueRow => ({
  id: Number(row.id),
  kind: row.kind,
  issue: row.issue,
  title: row.title,
  message: num(row.message),
  plan: num(row.plan_id),
  account: row.account_label,
  by: row.by_login,
  byGithubId: Number(row.by_github_id),
  byAgent: row.by_connection_id !== null ? row.by_label : null,
  after: row.after_issue,
  state: row.state,
  reason: row.reason,
  startId: num(row.start_id),
  place: row.state === "started" || row.state === "refused" || row.state === "removed" ? null : num(row.place),
  createdAt: new Date(row.created_at),
});

/** The start a row asks starts.ts for. */
const askOf = (row: QueueRecord): StartAsk => ({
  kind: row.kind,
  issue: row.issue,
  message: num(row.message),
  plan: num(row.plan_id),
  account: row.account_github_id !== null && row.account_label !== null ? { githubId: Number(row.account_github_id), label: row.account_label } : null,
  prefer: row.prefer_github_id !== null && row.prefer_label !== null ? { githubId: Number(row.prefer_github_id), label: row.prefer_label } : null,
  by: { githubId: Number(row.by_github_id), login: row.by_login },
  ...(row.by_connection_id !== null ? { agent: { connectionId: Number(row.by_connection_id), label: row.by_label ?? "", session: row.by_session } } : {}),
  ...(row.kind === "chore" ? { job: row.job, mayQueue: row.may_queue === true } : {}),
});

export function createQueue({
  db,
  starts,
  now = () => new Date(),
  changed = () => {},
  log = () => {},
}: {
  db: Db;
  starts: Pick<Starts, "start">;
  now?: () => Date;
  /** Tells open pages the line moved. */
  changed?: () => void;
  log?: (line: string) => void;
}): Queue {
  /** What became of the rows an `add` waits on, kept until it reads them. */
  const outcomes = new Map<number, Started | NotStarted>();
  const wanted = new Set<number>();

  const runningCount = async () => {
    const { rows } = await db.query<{ n: string | number }>(`select count(*) as n from console.agent_starts s where ${RUNNING}`, [new Date(now().getTime() - SILENT_SLOT_HOURS * 3_600_000)]);
    return Number(rows[0]?.n ?? 0);
  };

  /** Records what a started row did, where the asker reads it. */
  async function started(row: QueueRecord, made: Started) {
    await db.query("update console.agent_queue set state = 'started', start_id = $2, reason = null, changed_at = $3 where id = $1", [row.id, made.id, now()]);
    const by = { githubId: Number(row.by_github_id), login: row.by_login };
    // An answer's message says what came of its @Claude (hub.ts), as it did when the Hub started it itself.
    if (row.kind === "answer" && row.message !== null) await markAnswer(db, Number(row.message), { startId: made.id });
    await audit(db, "agent_started", by, {
      start: made.id,
      kind: row.kind,
      issue: row.issue,
      ...(row.kind === "answer" ? { message: num(row.message) } : {}),
      ...(row.kind === "chore" ? { job: row.job } : {}),
      account: made.account,
      queue_row: Number(row.id),
    });
  }

  async function refused(row: QueueRecord, error: NotStarted) {
    await db.query("update console.agent_queue set state = 'refused', reason = $2, changed_at = $3 where id = $1", [row.id, error.message.slice(0, 400), now()]);
    if (row.kind === "answer" && row.message !== null) {
      // A start that was made and failed stays linked, so the Hub says why from it; one never made says why in words.
      const { rows } = await db.query<{ id: string | number }>("select id from console.agent_starts where message = $1 order by id desc limit 1", [row.message]);
      const made = rows[0] && error.failed ? Number(rows[0].id) : null;
      await markAnswer(db, Number(row.message), made !== null ? { startId: made } : { problem: error.message });
    }
  }

  /** One pass down the line: start rows from the top while a slot is free. */
  async function onePass() {
    await db.query("update console.agent_queue set state = 'waiting', changed_at = $1 where state = 'starting' and changed_at < $2", [now(), new Date(now().getTime() - STARTING_SECONDS * 1000)]);
    // Rows nothing is left to start for leave the line: one whose issue or pull request was closed meanwhile, and a build whose plan no longer waits (built, or replaced).
    await db.query(
      "update console.agent_queue q set state = 'removed', reason = '#' || q.issue || ' was closed.', changed_at = $1 where q.state in ('needs_yes', 'waiting', 'held') and q.issue is not null " +
        "and exists (select 1 from console.github_items i where i.number = q.issue and i.state <> 'open')",
      [now()],
    );
    await db.query(
      "update console.agent_queue q set state = 'removed', reason = 'Its plan no longer waits.', changed_at = $1 where q.state in ('needs_yes', 'waiting', 'held') and q.kind = 'build' " +
        "and not exists (select 1 from console.agent_plans p where p.id = q.plan_id and p.state = 'waiting')",
      [now()],
    );
    const cap = await atATime(db);
    const { rows: line } = await db.query<{ id: string | number; named: boolean }>(
      `select q.id, q.account_github_id is not null as named from console.agent_queue q where q.state = 'waiting' and ${AFTER_MET} order by q.position, q.id`,
    );
    let moved = false;
    // Once a row naming no account finds no room, no other row naming none will: only rows naming an account are tried after it.
    let anyFull = false;
    for (const next of line) {
      if (anyFull && !next.named) continue;
      if ((await runningCount()) >= cap) break;
      const { rows } = await db.query<QueueRecord>(
        "update console.agent_queue q set state = 'starting', changed_at = $2 where id = $1 and state = 'waiting' returning q.*, null::text as title, null::bigint as place",
        [next.id, now()],
      );
      const row = rows[0];
      if (!row) continue;
      const id = Number(row.id);
      try {
        const made = await starts.start(askOf(row));
        await started(row, made);
        if (wanted.has(id)) outcomes.set(id, made);
        moved = true;
      } catch (error) {
        if (!(error instanceof NotStarted)) {
          await db.query("update console.agent_queue set state = 'waiting', changed_at = $2 where id = $1 and state = 'starting'", [id, now()]);
          log(JSON.stringify({ event: "queue_start_failed", row: id, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
          throw error;
        }
        if (error.noRoom) {
          await db.query("update console.agent_queue set state = 'waiting', reason = $2, changed_at = $3 where id = $1", [id, error.message.slice(0, 400), now()]);
          if (!next.named) anyFull = true;
        } else {
          await refused(row, error);
          moved = true;
        }
        if (wanted.has(id)) outcomes.set(id, error);
      }
    }
    if (moved) changed();
  }

  let pass: Promise<void> | null = null;
  let again = false;
  function runOnce(): Promise<void> {
    if (pass) {
      again = true;
      return pass;
    }
    pass = (async () => {
      try {
        do {
          again = false;
          await onePass();
        } while (again);
      } finally {
        pass = null;
      }
    })();
    return pass;
  }

  /** The start a row made, read back when another pass started it. */
  async function startedOf(startId: number): Promise<Started> {
    const { rows } = await db.query<{ id: string | number; account_label: string; account_github_id: string | number; account_login: string; kind: Started["kind"]; issue: number | null; session_url: string | null }>(
      "select id, account_label, account_github_id, account_login, kind, issue, session_url from console.agent_starts where id = $1",
      [startId],
    );
    const row = rows[0];
    if (!row) throw new NotStarted("The start was made, but its record is gone.");
    return { id: Number(row.id), account: row.account_label, accountGithubId: Number(row.account_github_id), accountLogin: row.account_login, kind: row.kind, issue: row.issue, sessionUrl: row.session_url };
  }

  async function one(id: number): Promise<QueueRow | null> {
    const { rows } = await db.query<QueueRecord>(`select * from (${SELECT}) r where r.id = $1`, [id]);
    return rows[0] ? toRow(rows[0]) : null;
  }

  /** The checks that belong to the asking, and the row, as one step: a second press finds the first row and is refused. */
  async function enter(ask: QueueAsk): Promise<number> {
    return db.transaction(async (tx) => {
      await tx.query("select pg_advisory_xact_lock($1::bigint)", [QUEUE_LOCK]);
      if (ask.kind === "answer" && (ask.message == null || ask.issue !== null)) throw new NotStarted("An answer is started for one Hub message, and no issue.");
      if (ask.kind !== "answer" && ask.issue === null) throw new NotStarted(`A ${kindWord(ask.kind)} is started for one issue.`);
      if (ask.kind === "chore" && !ask.job) throw new NotStarted("A fix is started for one pull request, with its job.");
      // A second press: the same kind on the same issue (or an answer to the same message) still in line.
      const { rows: inLine } = await tx.query<{ id: string | number }>(
        `select q.id from console.agent_queue q where q.state in ('waiting', 'held', 'starting') and q.kind = $1 and ${ask.kind === "answer" ? "q.message = $2" : "q.issue = $2"} limit 1`,
        [ask.kind, ask.kind === "answer" ? ask.message : ask.issue],
      );
      if (inLine.length) throw new NotStarted(ask.kind === "answer" ? "An answer to that message is already waiting in line." : `A ${kindWord(ask.kind)} on #${ask.issue} is already waiting in line.`);
      // Or one started in the last few minutes, as starts.ts refuses it: said now, not once the row reaches the top.
      const { rows: recent } = await tx.query(
        `select 1 from console.agent_starts s where s.kind = $1 and ${ask.kind === "answer" ? "s.message = $2" : "s.issue = $2"} and ${COUNTED} and s.created_at >= $3 limit 1`,
        [ask.kind, ask.kind === "answer" ? ask.message : ask.issue, new Date(now().getTime() - SAME_START_MINUTES * 60_000)],
      );
      if (recent.length)
        throw new NotStarted(
          ask.kind === "answer" ? `An answer was asked for that message in the last ${SAME_START_MINUTES} minutes.` : `A ${kindWord(ask.kind)} was asked for on #${ask.issue} in the last ${SAME_START_MINUTES} minutes.`,
        );
      let plan: number | null = null;
      if (ask.kind === "build" && ask.issue !== null) {
        // Read in this transaction: the line's lock is held, and a test database has one connection.
        const { rows: plans } = await tx.query<{ id: string | number; by_session: string | null }>(
          "select id, by_session from console.agent_plans where issue = $1 and state = 'waiting' order by posted_at desc limit 1",
          [ask.issue],
        );
        const waiting = plans[0] ? { id: Number(plans[0].id), bySession: plans[0].by_session } : null;
        if (!waiting) throw new NotStarted(`No plan is waiting on #${ask.issue}. Start with a plan.`);
        // A yes is to the plan that was read. A newer one posted since is not that plan.
        if (ask.plan != null && ask.plan !== waiting.id) throw new NotStarted(`A newer plan was posted on #${ask.issue}. Read it before it is built.`);
        if (ask.agent?.session && ask.agent.session === waiting.bySession) throw new NotStarted("The session that posted a plan does not start its build. A person, or the session they speak to, does.");
        plan = waiting.id;
        // The yes: the plan's own row, waiting for it since the plan was posted, takes its place in line.
        const { rows: yes } = await tx.query<{ id: string | number }>(
          "update console.agent_queue set state = 'waiting', reason = null, by_github_id = $2, by_login = $3, by_connection_id = $4, by_label = $5, by_session = $6, " +
            "account_github_id = $7, account_label = $8, after_issue = coalesce($9, after_issue), changed_at = $10 where id = (select id from console.agent_queue where plan_id = $1 and state = 'needs_yes' order by id desc limit 1) returning id",
          [plan, ask.by.githubId, ask.by.login, ask.agent?.connectionId ?? null, ask.agent?.label ?? null, ask.agent?.session ?? null, ask.account?.githubId ?? null, ask.account?.label ?? null, ask.after ?? null, now()],
        );
        if (yes[0]) return Number(yes[0].id);
      }
      // An answer goes first (#7024: answers before plans); a build said yes to with no row of its own goes first too, as its row would have been.
      const position = await edge(tx, ask.kind === "answer" || ask.kind === "build");
      const { rows } = await tx.query<{ id: string | number }>(
        "insert into console.agent_queue (kind, issue, message, plan_id, account_github_id, account_label, prefer_github_id, prefer_label, by_github_id, by_login, by_connection_id, by_label, by_session, job, may_queue, after_issue, position, state, created_at, changed_at) " +
          "values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 'waiting', $18, $18) returning id",
        [
          ask.kind,
          ask.issue,
          ask.kind === "answer" ? (ask.message ?? null) : null,
          plan,
          ask.account?.githubId ?? null,
          ask.account?.label ?? null,
          ask.prefer?.githubId ?? null,
          ask.prefer?.label ?? null,
          ask.by.githubId,
          ask.by.login,
          ask.agent?.connectionId ?? null,
          ask.agent?.label ?? null,
          ask.agent?.session ?? null,
          ask.kind === "chore" ? (ask.job ?? null) : null,
          ask.kind === "chore" ? (ask.mayQueue ?? false) : null,
          ask.after ?? null,
          position,
          now(),
        ],
      );
      return Number(rows[0]?.id);
    });
  }

  return {
    async add(ask) {
      const id = await enter(ask);
      wanted.add(id);
      try {
        await runOnce();
        const outcome = outcomes.get(id);
        if (outcome instanceof NotStarted && !outcome.noRoom) throw outcome;
        if (outcome && !(outcome instanceof NotStarted)) return { state: "started", row: id, started: outcome };
        const row = await one(id);
        // Another pass may have started or refused it before this one read it.
        if (row?.state === "started" && row.startId !== null) return { state: "started", row: id, started: await startedOf(row.startId) };
        if (row?.state === "refused") throw new NotStarted(row.reason ?? "The start was refused.");
        changed();
        return { state: "waiting", row: id, place: row?.place ?? 1, reason: row?.reason ?? null };
      } finally {
        wanted.delete(id);
        outcomes.delete(id);
      }
    },
    async line() {
      const { rows } = await db.query<QueueRecord>(`select * from (${SELECT}) r where r.state in ('needs_yes', 'waiting', 'held', 'starting') order by r.place`);
      return rows.map(toRow);
    },
    async forIssue(issue) {
      const { rows } = await db.query<QueueRecord>(`select * from (${SELECT}) r where r.issue = $1 and r.state in ('needs_yes', 'waiting', 'held', 'starting') order by r.place`, [issue]);
      return rows.map(toRow);
    },
    running: runningCount,
    runOnce,
    nudge() {
      void runOnce().catch((error: unknown) => log(JSON.stringify({ event: "queue_pass_failed", reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" })));
    },
    async cancel(id, who) {
      const { rows } = await db.query<{ id: string | number; issue: number | null; kind: QueueKind }>(
        "update console.agent_queue set state = 'removed', reason = $3, changed_at = $4 where id = $1 and state in ('needs_yes', 'waiting', 'held') and ($2::boolean or by_github_id = $5) returning id, issue, kind",
        [id, who.owner, `Cancelled by ${who.login}.`, now(), who.githubId],
      );
      if (!rows[0]) return false;
      await audit(db, "queue_cancelled", who, { row: id, kind: rows[0].kind, issue: rows[0].issue });
      changed();
      return true;
    },
  };
}
