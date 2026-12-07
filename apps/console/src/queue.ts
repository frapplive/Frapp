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
import { fixRefusal, fixTarget } from "./fixes.js";
import { markAnswer } from "./hub.js";
import { HUB_ENABLED, HUB_OFF } from "./hub-switch.js";
import { incidentTarget, investigateRefusal } from "./investigations.js";
import { IN_LINE, NO_BUILD_ANSWER, NO_BUILD_REASON } from "./plan-standing.js";
import { atATime } from "./settings.js";
import { edge, reopenCard } from "./queue-rows.js";
import { COUNTED, kindWord, NotStarted, notStartable, SAME_START_MINUTES, STEPS_ONLY, type AnyKind, type Placed, type QueueAsk, type QueueKind, type StartAsk, type Started, type Starts, WORK_NOT_OVER } from "./starts.js";
import { markLimit } from "./usage.js";

export type { Placed, QueueAsk, QueueKind };
import { item as readItem } from "./work.js";


export type QueueState = "needs_yes" | "waiting" | "held" | "starting" | "started" | "refused" | "removed";

/** A start that has run this long with no call from its session no longer holds a slot. One constant, so it can move. */
export const SILENT_SLOT_HOURS = 2;
/** A row left as starting this long is one the console did not live to finish starting: it goes back in line. */
const STARTING_SECONDS = 120;
/** A start older than this holds no slot, whatever its session says: the running count reads no further back. */
const RUNNING_DAYS = 3;
/** Rows are added one at a time, so two presses cannot both pass the double-press check. Any number; it names the lock. */
const QUEUE_LOCK = 67_680_029;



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
  /** The open card of the plan a build waits on a yes for; null for any other row, or once the card is answered. */
  card: number | null;
  createdAt: Date;
}

/** Where a row is moved to: above every row in line, under them all, or right above one of them. */
export type MoveTo = { top: true } | { end: true } | { before: number };

/** One start that holds a slot now (`RUNNING`). */
interface RunningStart {
  id: number;
  kind: AnyKind;
  issue: number | null;
  title: string | null;
  account: string;
  at: Date;
  /** The row of the line it was started from; null for a start made before the queue. */
  row: number | null;
  /** The session it became (`SESSION_OF`), the one that called last; null until one has reached the console. */
  session: string | null;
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
  /** The starts that hold those slots, oldest first: as many as `running` counts. */
  runningStarts(): Promise<RunningStart[]>;
  /** Moves a row that has not started to another place in the line, and runs the line. Only the owner reorders (#7018). False when it was not moved. */
  move(id: number, to: MoveTo, who: { githubId: number; login: string; owner: boolean }): Promise<boolean>;
  /** Starts rows from the top while there are free slots. Answers once the pass, and any asked for meanwhile, are done. */
  runOnce(): Promise<void>;
  /** Asks for a pass soon, without waiting for it: a timer or a change calls it. */
  nudge(): void;
  /** Takes a row out of the line. Its asker or the owner may. False when it was no longer in line. */
  cancel(id: number, who: { githubId: number; login: string; owner: boolean }): Promise<boolean>;
}

/** "Waiting for a free slot, number 2 in line.": the one sentence for a waiting row. */
const waitingWords = (place: number) => `Waiting for a free slot, number ${place} in line.`;

/** What a row of the line says of itself, wherever it is drawn: the Queue page and an issue's page. */
export const rowWords = (row: Pick<QueueRow, "state" | "place">) =>
  row.state === "needs_yes"
    ? "Needs your yes"
    : row.state === "held"
      ? "Held"
      : row.state === "starting"
        ? "Starting now"
        : row.place !== null
          ? waitingWords(row.place)
          : "Waiting for a free slot.";

/** "Plan", "Fix", "Investigation": a kind's word (starts.ts `kindWord`) as a row or a tile leads with it. */
export const kindTitle = (kind: AnyKind) => {
  const word = kindWord(kind);
  return `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
};

/** A row's whole line of words: what it says of itself, the issue it waits after, and why it still waits. */
export const rowLine = (row: Pick<QueueRow, "state" | "place" | "after" | "reason">) =>
  `${rowWords(row)}${row.after !== null ? ` · After #${row.after}` : ""}${row.state === "waiting" && row.reason ? ` · ${row.reason}` : ""}`;

/** Who asked for a row: the person, and their Claude account's name when an agent asked for them. */
export const rowAsker = (row: Pick<QueueRow, "by" | "byAgent">) => (row.byAgent ? `${row.by} (${row.byAgent})` : row.by);

/** The states of every row the line draws (a build waiting for its yes too), and of one that can still be moved or cancelled: not one being started. */
const LINE_ROWS = "('needs_yes', 'waiting', 'held', 'starting')";
const NOT_STARTED = "('needs_yes', 'waiting', 'held')";

/**
 * Which sessions a start became: the one it was bound to (an answer, an
 * investigation), or one whose checked-in link names its Claude session.
 */
const SESSION_OF = "(g.id = s.bound_session or (s.session_id is not null and strpos(coalesce(g.session_link, ''), s.session_id) > 0))";
/** Its branch's open pull request is in GitHub's merge queue: the work is done but for the merge. */
const QUEUED_PULL =
  "exists (select 1 from console.github_items q join console.github_pulls d on d.number = q.number where q.is_pull and q.state = 'open' and g.branch is not null and d.head_ref = g.branch and d.auto_merge)";

/**
 * A session that has stopped: it checked in done, at its limit, or blocked;
 * or, for any start but a build, waiting for review, which is where a plan's
 * and an investigation's steps end (a build waits for review while it
 * watches its pull request's checks, so it still runs).
 */
const STOPPED = "(coalesce(g.state, '') in ('done', 'limit_hit', 'blocked') or (s.kind <> 'build' and g.state = 'waiting_for_review'))";

/**
 * A start holds a slot while it is running: Anthropic started it (not a test),
 * made in the last RUNNING_DAYS, and either no session of it has reached the
 * console yet and it was made in the last SILENT_SLOT_HOURS, or a session of
 * it called within that time, has not stopped (`STOPPED`), and its work is not
 * over (starts.ts `WORK_NOT_OVER`: its issue open, its pull request not merged
 * or closed) nor waiting only for the merge queue. $1 is the silent cutoff, $2
 * the RUNNING_DAYS one.
 */
export const RUNNING =
  "s.outcome = 'started' and s.kind <> 'test' and s.created_at >= $2 and (" +
  `(s.created_at >= $1 and not exists (select 1 from console.agent_sessions g where ${SESSION_OF})) ` +
  `or exists (select 1 from console.agent_sessions g where ${SESSION_OF} and g.last_seen_at >= $1 and not ${STOPPED} and ${WORK_NOT_OVER} and not ${QUEUED_PULL}))`;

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
  card: string | number | null;
}

/** Its place counts only the rows the runner will start: a build waiting for a yes, or a held row, has none. */
const SELECT =
  "select q.*, i.title, case when q.state in ('waiting', 'starting') then row_number() over (partition by q.state in ('waiting', 'starting') order by q.position, q.id) end as place, " +
  // The card a build's yes is given on (the newest open one of its plan), as starts.ts reads a plan's card.
  "case when q.state = 'needs_yes' then (select c.id from console.agent_cards c where c.plan_id = q.plan_id and c.state = 'open' order by c.id desc limit 1) end as card " +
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
  place: row.state === "waiting" || row.state === "starting" ? num(row.place) : null,
  card: num(row.card),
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
  hub = HUB_ENABLED,
}: {
  db: Db;
  starts: Pick<Starts, "start" | "canStore">;
  now?: () => Date;
  /** Whether the console has a Hub (hub-switch.ts `HUB_ENABLED`, the default): while it has none, no answer joins the line. */
  hub?: boolean;
  /** Tells open pages the line moved. */
  changed?: () => void;
  log?: (line: string) => void;
}): Queue {
  /** What became of the rows an `add` waits on, kept until it reads them. */
  const outcomes = new Map<number, Started | NotStarted>();
  const wanted = new Set<number>();

  /** `RUNNING`'s two cutoffs at this moment. */
  const cutoffs = () => [new Date(now().getTime() - SILENT_SLOT_HOURS * 3_600_000), new Date(now().getTime() - RUNNING_DAYS * 86_400_000)];
  const runningCount = async () => {
    const { rows } = await db.query<{ n: string | number }>(`select count(*) as n from console.agent_starts s where ${RUNNING}`, cutoffs());
    return Number(rows[0]?.n ?? 0);
  };
  const logged = (event: string, row: number, error: unknown) => log(JSON.stringify({ event, row, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));

  /** Records what a started row did, where the asker reads it. */
  async function started(row: QueueRecord, made: Started) {
    await db.query("update console.agent_queue set state = 'started', start_id = $2, reason = null, changed_at = $3 where id = $1", [row.id, made.id, now()]);
    const by = { githubId: Number(row.by_github_id), login: row.by_login };
    // The agent is started by now: what is written after it must not make it read as not started.
    try {
      // An answer's message says what came of its @Claude (hub.ts), as it did when the Hub started it itself.
      if (row.kind === "answer" && row.message !== null) await markAnswer(db, Number(row.message), { startId: made.id });
      // An agent's ask names its connection, so the log does not read it as the person's own press.
      await audit(db, "agent_started", by, {
        start: made.id,
        kind: row.kind,
        issue: row.issue,
        ...(row.kind === "answer" ? { message: num(row.message) } : {}),
        ...(row.kind === "chore" ? { job: row.job } : {}),
        ...(row.by_connection_id !== null ? { agent: row.by_label } : {}),
        account: made.account,
        queue_row: Number(row.id),
      });
    } catch (error) {
      logged("queue_record_failed", Number(row.id), error);
    }
  }

  async function refused(row: QueueRecord, error: NotStarted | string) {
    const words = (typeof error === "string" ? error : error.message).slice(0, 400);
    // A build said yes to whose plan still waits goes back to waiting for a yes, and its card opens again, as a refused card's yes always did.
    if (row.kind === "build" && row.plan_id !== null && (await backToYes(Number(row.id), Number(row.plan_id), words))) return;
    await db.query("update console.agent_queue set state = 'refused', reason = $2, changed_at = $3 where id = $1", [row.id, words, now()]);
    // An add waiting on this row says the refusal to its asker, who records it (the Hub's own catch); one refused later is recorded here.
    if (row.kind === "answer" && row.message !== null && !wanted.has(Number(row.id)) && typeof error !== "string") {
      // A start that was made and failed stays linked, so the Hub says why from it; one never made says why in words.
      const { rows } = await db.query<{ id: string | number }>("select id from console.agent_starts where message = $1 order by id desc limit 1", [row.message]);
      const made = rows[0] && error.failed ? Number(rows[0].id) : null;
      await markAnswer(db, Number(row.message), made !== null ? { startId: made } : { problem: error.message });
    }
  }

  /** A build row whose plan still waits goes back to needs_yes and its card opens again. False when the plan no longer waits. */
  async function backToYes(id: number, plan: number, words: string): Promise<boolean> {
    const { rows } = await db.query(
      "update console.agent_queue q set state = 'needs_yes', start_id = null, reason = $3, changed_at = $4 where q.id = $1 and exists (select 1 from console.agent_plans p where p.id = $2 and p.state = 'waiting') returning q.id",
      [id, plan, `It did not start: ${words} It needs a yes again.`.slice(0, 400), now()],
    );
    if (!rows.length) return false;
    await reopenCard(db, plan);
    return true;
  }

  /**
   * Why a row may no longer start, said now that it reaches the top: a row can wait for hours, and what was true when it
   * was asked for (not parked, not done by hand, a fix still needed, no investigation under way, the asking connection
   * still open) may not be. starts.ts checks the rest. Null when it may start.
   */
  async function noLonger(row: QueueRecord): Promise<string | null> {
    if (row.by_connection_id !== null) {
      const { rows } = await db.query("select 1 from console.agent_connections where id = $1 and revoked_at is null", [row.by_connection_id]);
      if (!rows.length) return "The connection that asked for it has been ended.";
    }
    if (row.issue === null) return null;
    if (row.kind === "chore") {
      const checked = await fixRefusal(db, await fixTarget(db, row.issue), row.issue, now(), row.by_session);
      return "refusal" in checked ? checked.refusal : null;
    }
    if (row.kind === "investigate") return investigateRefusal(db, await incidentTarget(db, row.issue), row.issue, now(), row.by_session);
    const found = await readItem(db, row.issue);
    return found ? notStartable(found, row.kind) : `The console's copy of GitHub has no #${row.issue}.`;
  }

  /** One pass down the line: start rows from the top while a slot is free. */
  async function onePass() {
    // Until the console holds the key a stored token opens with (connected to GitHub, just after a restart), nothing can start: the line waits as it is.
    if (!starts.canStore()) return;
    // A row the console did not live to finish starting may have started its agent: it leaves the line, and Started says whether it went.
    const { rows: lost } = await db.query<{ plan_id: string | number | null }>(
      "update console.agent_queue set state = 'removed', reason = 'The console restarted while starting it. Started shows whether its agent went.', changed_at = $1 where state = 'starting' and changed_at < $2 returning plan_id",
      [now(), new Date(now().getTime() - STARTING_SECONDS * 1000)],
    );
    // Rows nothing is left to start for leave the line: one whose issue or pull request was closed meanwhile, and a build whose plan no longer waits (built, or replaced).
    const { rows: shut } = await db.query<{ plan_id: string | number | null }>(
      "update console.agent_queue q set state = 'removed', reason = '#' || q.issue || ' was closed.', changed_at = $1 where q.state in ('needs_yes', 'waiting', 'held') and q.issue is not null " +
        "and exists (select 1 from console.github_items i where i.number = q.issue and i.state <> 'open') returning q.plan_id",
      [now()],
    );
    // A build in line answered its plan's card (#7187). One that left the line here without starting takes that yes back
    // while its plan still waits, as a refused or cancelled one does: the card is there to answer again.
    for (const plan of new Set([...lost, ...shut].flatMap((row) => (row.plan_id === null ? [] : [Number(row.plan_id)])))) {
      const { rows: waits } = await db.query("select 1 from console.agent_plans where id = $1 and state = 'waiting'", [plan]);
      if (waits.length) await reopenCard(db, plan);
    }
    await db.query(
      "update console.agent_queue q set state = 'removed', reason = 'Its plan no longer waits.', changed_at = $1 where q.state in ('needs_yes', 'waiting', 'held') and q.kind = 'build' " +
        "and not exists (select 1 from console.agent_plans p where p.id = q.plan_id and p.state = 'waiting')",
      [now()],
    );
    // A build in line is its plan's yes (#7187), so its plan's card is not left open: rows queued before that was so, or whose
    // card a failed press opened again, are put right here. The card is answered by whoever asked for the build.
    const { rows: closed } = await db.query(
      "update console.agent_cards c set state = 'answered', answered_by_github_id = q.by_github_id, answered_by_login = q.by_login, answered_at = $1 from console.agent_queue q " +
        `where q.plan_id = c.plan_id and q.kind = 'build' and q.state in ${IN_LINE} and c.state = 'open' returning c.id`,
      [now()],
    );
    // And a plan answered with something that builds nothing keeps no build waiting for a yes. A row put back since that answer
    // (a build given back, a start refused) is newer than it and stays: that one does need a yes again.
    const { rows: unasked } = await db.query(
      "update console.agent_queue q set state = 'removed', reason = $2, changed_at = $1 where q.state = 'needs_yes' and q.kind = 'build' and exists (" +
        "select 1 from console.agent_cards c where c.id = (select n.id from console.agent_cards n where n.plan_id = q.plan_id order by n.id desc limit 1) " +
        `and c.state = 'answered' and ${NO_BUILD_ANSWER} and c.answered_at >= q.changed_at) returning q.id`,
      [now(), NO_BUILD_REASON],
    );
    if (closed.length || unasked.length) changed();
    const { rows: line } = await db.query<{ id: string | number; named: boolean; kind: QueueKind }>(
      `select q.id, q.kind, q.account_github_id is not null as named from console.agent_queue q where q.state = 'waiting' and ${AFTER_MET} order by q.position, q.id`,
    );
    if (!line.length) return;
    const cap = await atATime(db);
    let running = await runningCount();
    let moved = false;
    // Once a row naming no account finds no room, no other row of its sort will: a fix or an investigation chooses only among the
    // accounts whose task runs the current prompt (starts.ts STEPS_ONLY), so it finding none full says nothing of the rest; the
    // others finding all full says the same of it. Rows naming an account are each tried.
    const full = { steps: false, any: false };
    for (const next of line) {
      const steps = STEPS_ONLY(next.kind);
      if (!next.named && (full.any || (steps && full.steps))) continue;
      if (running >= cap) break;
      const { rows } = await db.query<QueueRecord>(
        "update console.agent_queue q set state = 'starting', changed_at = $2 where id = $1 and state = 'waiting' returning q.*, null::text as title, null::bigint as place, null::bigint as card",
        [next.id, now()],
      );
      const row = rows[0];
      if (!row) continue;
      const id = Number(row.id);
      try {
        const gone = await noLonger(row);
        if (gone) {
          await refused(row, gone);
          if (wanted.has(id)) outcomes.set(id, new NotStarted(gone));
          moved = true;
          continue;
        }
        const made = await starts.start(askOf(row));
        running += 1;
        await started(row, made);
        if (wanted.has(id)) outcomes.set(id, made);
        moved = true;
      } catch (error) {
        if (!(error instanceof NotStarted)) {
          // Not this row's refusal (the database, say): it stays in line, and the pass stops without failing the asks that joined it.
          await db.query("update console.agent_queue set state = 'waiting', changed_at = $2 where id = $1 and state = 'starting'", [id, now()]).catch(() => {});
          logged("queue_start_failed", id, error);
          break;
        }
        if (error.noRoom) {
          await db.query("update console.agent_queue set state = 'waiting', reason = $2, changed_at = $3 where id = $1", [id, error.message.slice(0, 400), now()]);
          // Anthropic's own 429: the account is marked at its limit for the hour (usage.ts, as its agent would mark it; a person's
          // mark still ahead is kept), so the next pass chooses another account, not it again.
          if (error.code === "http_429" && error.account) await markLimit(db, error.account, { until: new Date(now().getTime() + 3_600_000), by: "console", byAgent: true }, now());
          if (!next.named) full[steps ? "steps" : "any"] = true;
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

  const nudge = () => {
    void runOnce().catch((error: unknown) => log(JSON.stringify({ event: "queue_pass_failed", reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" })));
  };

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

  /**
   * A build in line is its plan's yes (#7187): the plan's card, when it is still open, is answered in the same step, with
   * no option picked and by whoever asked for the build. A card answered by its own press is already closed and is left as
   * it is. `reopenCard` (queue-rows.ts) opens exactly such a card again when the row is later refused or cancelled.
   */
  async function yesOnCard(tx: Db, plan: number, ask: QueueAsk, row: number): Promise<void> {
    const { rows } = await tx.query<{ id: string | number; issue: number }>(
      "update console.agent_cards set state = 'answered', answer_option = null, answer_text = null, answered_by_github_id = $2, answered_by_login = $3, answered_at = $4 where plan_id = $1 and state = 'open' returning id, issue",
      [plan, ask.by.githubId, ask.by.login, now()],
    );
    for (const card of rows) {
      await audit(tx, "card_answered", ask.by, { card: Number(card.id), issue: card.issue, option: null, typed: false, start: null, queue_row: row, ...(ask.agent ? { agent: ask.agent.label } : {}) });
    }
  }

  /**
   * The checks that belong to the asking, and the row, as one step: a second press finds the first row and is refused.
   * The one second press that is not an error is a build asked for again on the plan whose build is already in line
   * (#7187): it is handed that row, `already`.
   */
  async function enter(ask: QueueAsk): Promise<{ id: number; already: boolean }> {
    return db.transaction(async (tx) => {
      await tx.query("select pg_advisory_xact_lock($1::bigint)", [QUEUE_LOCK]);
      if (ask.kind === "answer" && !hub) throw new NotStarted(HUB_OFF);
      if (ask.kind === "answer" && (ask.message == null || ask.issue !== null)) throw new NotStarted("An answer is started for one Hub message, and no issue.");
      if (ask.kind !== "answer" && ask.issue === null) throw new NotStarted(`A ${kindWord(ask.kind)} is started for one issue.`);
      if (ask.kind === "chore" && !ask.job) throw new NotStarted("A fix is started for one pull request, with its job.");
      let plan: number | null = null;
      if (ask.kind === "build" && ask.issue !== null) {
        // Read in this transaction: the line's lock is held, and a test database has one connection.
        const { rows: plans } = await tx.query<{ id: string | number; by_session: string | null }>(
          "select id, by_session from console.agent_plans where issue = $1 and state = 'waiting' order by posted_at desc limit 1",
          [ask.issue],
        );
        const waiting = plans[0] ? { id: Number(plans[0].id), bySession: plans[0].by_session } : null;
        if (waiting) {
          // A yes is to the plan that was read. A newer one posted since is not that plan.
          if (ask.plan != null && ask.plan !== waiting.id) throw new NotStarted(`A newer plan was posted on #${ask.issue}. Read it before it is built.`);
          if (ask.agent?.session && ask.agent.session === waiting.bySession) throw new NotStarted("The session that posted a plan does not start its build. A person, or the session they speak to, does.");
          plan = waiting.id;
          // That plan's build is in line already: the yes was given, and this is the same yes again.
          const { rows: same } = await tx.query<{ id: string | number }>(
            `select id from console.agent_queue where plan_id = $1 and kind = 'build' and state in ${IN_LINE} order by id desc limit 1`,
            [plan],
          );
          if (same[0]) {
            const id = Number(same[0].id);
            await yesOnCard(tx, plan, ask, id);
            return { id, already: true };
          }
        }
      }
      // A second press: the same kind on the same issue (or an answer to the same message) still in line.
      const { rows: inLine } = await tx.query<{ id: string | number }>(
        `select q.id from console.agent_queue q where q.state in ${IN_LINE} and q.kind = $1 and ${ask.kind === "answer" ? "q.message = $2" : "q.issue = $2"} limit 1`,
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
      if (ask.kind === "build" && ask.issue !== null) {
        if (plan === null) throw new NotStarted(`No plan is waiting on #${ask.issue}. Start with a plan.`);
        // The yes: the plan's own row, waiting for it since the plan was posted, takes its place in line.
        const { rows: yes } = await tx.query<{ id: string | number }>(
          "update console.agent_queue set state = 'waiting', reason = null, by_github_id = $2, by_login = $3, by_connection_id = $4, by_label = $5, by_session = $6, " +
            "account_github_id = $7, account_label = $8, after_issue = coalesce($9, after_issue), changed_at = $10 where id = (select id from console.agent_queue where plan_id = $1 and state = 'needs_yes' order by id desc limit 1) returning id",
          [plan, ask.by.githubId, ask.by.login, ask.agent?.connectionId ?? null, ask.agent?.label ?? null, ask.agent?.session ?? null, ask.account?.githubId ?? null, ask.account?.label ?? null, ask.after ?? null, now()],
        );
        if (yes[0]) {
          const id = Number(yes[0].id);
          await yesOnCard(tx, plan, ask, id);
          return { id, already: false };
        }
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
      const id = Number(rows[0]?.id);
      if (plan !== null) await yesOnCard(tx, plan, ask, id);
      return { id, already: false };
    });
  }

  return {
    async add(ask) {
      const { id, already } = await enter(ask);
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
        // A build refused when it reached the top goes back to waiting for a yes (`backToYes`). Two asks can hold one row
        // since a second yes is handed the first's (#7187), and the first to finish clears what came of it: the row says it.
        if (row?.state === "needs_yes") throw new NotStarted(row.reason ?? "The build did not start. It needs a yes again.");
        changed();
        return { state: "waiting", row: id, place: row?.place ?? 1, reason: row?.reason ?? null, ...(already ? { already: true as const } : {}) };
      } finally {
        wanted.delete(id);
        outcomes.delete(id);
      }
    },
    async line() {
      const { rows } = await db.query<QueueRecord>(`select * from (${SELECT}) r where r.state in ('needs_yes', 'waiting', 'held', 'starting') order by r.position, r.id`);
      return rows.map(toRow);
    },
    async forIssue(issue) {
      const { rows } = await db.query<QueueRecord>(`select * from (${SELECT}) r where r.issue = $1 and r.state in ('needs_yes', 'waiting', 'held', 'starting') order by r.position, r.id`, [issue]);
      return rows.map(toRow);
    },
    running: runningCount,
    async runningStarts() {
      const { rows } = await db.query<{ id: string | number; kind: AnyKind; issue: number | null; title: string | null; account_label: string; created_at: Date | string; queue_row: string | number | null; session: string | null }>(
        "select s.id, s.kind, s.issue, i.title, s.account_label, s.created_at, (select max(q.id) from console.agent_queue q where q.start_id = s.id) as queue_row, " +
          `(select g.id from console.agent_sessions g where ${SESSION_OF} order by g.last_seen_at desc, g.id limit 1) as session ` +
          `from console.agent_starts s left join console.github_items i on i.number = s.issue where ${RUNNING} order by s.created_at, s.id`,
        cutoffs(),
      );
      return rows.map((row) => ({ id: Number(row.id), kind: row.kind, issue: row.issue, title: row.title, account: row.account_label, at: new Date(row.created_at), row: num(row.queue_row), session: row.session }));
    },
    async move(id, to, who) {
      if (!who.owner) return false;
      const moved = await db.transaction(async (tx) => {
        // Under the line's lock, so a row added or moved meanwhile cannot take the place worked out here.
        await tx.query("select pg_advisory_xact_lock($1::bigint)", [QUEUE_LOCK]);
        const { rows: mine } = await tx.query<{ kind: QueueKind; issue: number | null }>(`select kind, issue from console.agent_queue where id = $1 and state in ${NOT_STARTED}`, [id]);
        const row = mine[0];
        if (!row) return null;
        let position: number;
        if ("before" in to) {
          if (to.before === id) return null;
          // The row it goes before, and the row above that one, itself left out. Halfway between the two; with none above, one whole place up.
          const gap = async () => {
            const { rows: there } = await tx.query<{ position: number | string }>(`select position from console.agent_queue where id = $1 and state in ${LINE_ROWS}`, [to.before]);
            if (!there[0]) return null;
            const under = Number(there[0].position);
            const { rows: above } = await tx.query<{ at: number | string | null }>(
              `select max(position) as at from console.agent_queue where state in ${LINE_ROWS} and id <> $1 and (position, id) < ($2::double precision, $3::bigint)`,
              [id, under, to.before],
            );
            const over = above[0]?.at;
            return { under, over: over === null || over === undefined ? null : Number(over) };
          };
          let found = await gap();
          if (!found) return null;
          const between = ({ under, over }: { under: number; over: number | null }) => (over === null ? under - 1 : (over + under) / 2);
          // Halving the same gap some fifty times leaves no number between its ends. The line is then spaced out again, one whole
          // place apart from its first row, in the order it has, and the gap is read again.
          if (found.over !== null && !(found.over < between(found) && between(found) < found.under)) {
            await tx.query(
              `update console.agent_queue q set position = r.first + r.n - 1 from (select id, row_number() over (order by position, id) as n, min(position) over () as first from console.agent_queue where state in ${LINE_ROWS}) r where q.id = r.id`,
            );
            found = await gap();
            if (!found) return null;
          }
          position = between(found);
        } else position = await edge(tx, "top" in to);
        await tx.query("update console.agent_queue set position = $2, changed_at = $3 where id = $1", [id, position, now()]);
        return row;
      });
      if (!moved) return false;
      await audit(db, "queue_moved", who, { row: id, kind: moved.kind, issue: moved.issue, to: "before" in to ? "before" : "top" in to ? "top" : "end", before: "before" in to ? to.before : null });
      changed();
      // A row moved to the top takes a free slot at once.
      nudge();
      return true;
    },
    runOnce,
    nudge,
    async cancel(id, who) {
      const { rows } = await db.query<{ id: string | number; issue: number | null; kind: QueueKind; plan_id: string | number | null; was: QueueState }>(
        "update console.agent_queue q set state = 'removed', reason = $3, changed_at = $4 from (select id, state as was from console.agent_queue where id = $1) w " +
          "where q.id = w.id and q.state in ('needs_yes', 'waiting', 'held') and ($2::boolean or q.by_github_id = $5) returning q.id, q.issue, q.kind, q.plan_id, w.was",
        [id, who.owner, `Cancelled by ${who.login}.`, now(), who.githubId],
      );
      if (!rows[0]) return false;
      // A build said yes to and then cancelled takes the yes back: its plan waits for one again, with its card open.
      if (rows[0].kind === "build" && rows[0].was !== "needs_yes" && rows[0].plan_id !== null) await backToYes(id, Number(rows[0].plan_id), `Cancelled by ${who.login}.`);
      await audit(db, "queue_cancelled", who, { row: id, kind: rows[0].kind, issue: rows[0].issue });
      changed();
      return true;
    },
  };
}
