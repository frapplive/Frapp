/**
 * The start queue (#7018, Paul 2026-12-06: "what if we just only ever had like
 * 5 sessions working at a time, but we had our own internal queue that we
 * could always reorder?").
 *
 * Every start a person or an agent asks for (a plan, a build, a fix, an
 * investigation, a Hub answer) is a row in `console.agent_queue`. The runner
 * (`runOnce`) starts the top row whenever fewer agents are running than the
 * "At a time" setting allows (settings.ts); a fix starts even past it (#7417),
 * and counts as running. It runs every minute, after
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

import { LIMIT_STOPPED_STARTS, RUNNING_STARTS, runningCutoffs, SESSION_OF, SILENT_SLOT_HOURS } from "./session-ties.js";
import { audit } from "./audit.js";
import type { Db } from "./db.js";
import { fixRefusal, fixTarget } from "./fixes.js";
import { reviewRefusal } from "./stitch-record.js";
import { markAnswer } from "./hub.js";
import { HUB_ENABLED, HUB_OFF } from "./hub-switch.js";
import { incidentTarget, investigateRefusal } from "./investigations.js";
import { afterMet, IN_LINE, NO_BUILD_ANSWER, NO_BUILD_REASON, PLACE } from "./plan-standing.js";
import { atATime, stallSettings } from "./settings.js";
import { edge, reopenCard } from "./queue-rows.js";
import { accountWhy, COUNTED, depthOf, isDepth, kindWord, noDeepWords, type Depth, keptBy, PLAN_OF_START, NO_ROOM_TO_FINISH, NotStarted, notStartable, SAME_START_MINUTES, STEPS_ONLY, type AnyKind, type Placed, type QueueAsk, type QueueKind, type StartAsk, type Started, type Starts } from "./starts.js";
import { blockedRefusal, isLive, requeues, startNowConfirm, type FixJob } from "./facts.js";
import { markLimit } from "./usage.js";
import { holdKey, laterOf, meterHolds, meterStopped } from "./account-hold.js";
import { onAnnounce } from "./changes.js";
import { jobName } from "./job-list.js";
import type { Live } from "./live.js";

export type { Placed, QueueAsk, QueueKind };
export { SILENT_SLOT_HOURS };
import { blockersOfNumbers, item as readItem } from "./work.js";


export type QueueState = "needs_yes" | "waiting" | "held" | "starting" | "started" | "refused" | "removed";

/** A row left as starting this long is one the console did not live to finish starting: it goes back in line. */
const STARTING_SECONDS = 120;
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
  /** Whose account that is: an account is a person and a name, and two people may use the same name. */
  accountGithubId: number | null;
  by: string;
  byGithubId: number;
  /** The connection's name when an agent asked, else null: a person on a page. */
  byAgent: string | null;
  after: number | null;
  /** True once `after` happened, or when there is none (`AFTER_MET`). */
  afterMet: boolean;
  /** The open pull request that closes `after`, when there is one: what the row waits to merge. */
  afterPull: number | null;
  state: QueueState;
  reason: string | null;
  startId: number | null;
  /** Its place among the rows that wait only for a slot, 1 first; null for any other (one whose `after` has not happened, say). */
  place: number | null;
  /** The open card of the plan a build waits on a yes for; null for any other row, or once the card is answered. */
  card: number | null;
  /** The start this row went back in line for, when its account did not pick that one up (#7182); null for any other row. */
  requeuedFrom: number | null;
  /** For a plan or a build, the open issues that block its issue (facts.ts `blockedBy`): it waits until they close (#7181). */
  blockedBy: number[];
  /** While it waits because no account has room for it to finish (pacing.ts): what Start now asks first. Null otherwise. */
  roomConfirm: string | null;
  /** For a job (#7584): the scheduled job it runs (job-list.ts); null for any other row. Its `title` is the job's name. */
  job?: string | null;
  /** The depth the asker picked (#7010); null for its kind's own (a build: its plan's recommendation). */
  depth?: Depth | null;
  createdAt: Date;
}

/** Where a row is moved to: above every row in line, under them all, or right above one of them. */
export type MoveTo = { top: true } | { end: true } | { before: number };

export interface Queue {
  /**
   * Adds a start to the line and runs the line at once. A press on a target already in line or running is answered with
   * that row or start, `already` (#7182). Throws NotStarted when the start itself is refused, now or by the runner straight away.
   */
  add(ask: QueueAsk): Promise<Placed>;
  /** The rows still in line, in order. */
  line(): Promise<QueueRow[]>;
  /** The rows in line for one issue. */
  forIssue(issue: number): Promise<QueueRow[]>;
  /** The starts that hold a slot now, oldest first, each with why (#7196). */
  runningStarts(): Promise<RunningStart[]>;
  /** How many agents are running now: the length of `runningStarts`, so the two cannot disagree. */
  running(): Promise<number>;
  /** Moves a row that has not started to another place in the line, and runs the line. Only the owner reorders (#7018). False when it was not moved. */
  move(id: number, to: MoveTo, who: { githubId: number; login: string; owner: boolean }): Promise<boolean>;
  /** Starts rows from the top while there are free slots. Answers once the pass, and any asked for meanwhile, are done. */
  runOnce(): Promise<void>;
  /** Asks for a pass soon, without waiting for it: a timer or a change calls it. */
  nudge(): void;
  /** Takes a row out of the line. Its asker or the owner may. False when it was no longer in line. */
  cancel(id: number, who: { githubId: number; login: string; owner: boolean }): Promise<boolean>;
  /**
   * Frees the slot a start holds (#7353): it stops counting as running, and the line runs. Nothing on GitHub is touched, and a
   * session of it that calls again carries on as before. Its asker or the owner may, and only while `stuck` says so of the
   * start as it is read here. The write is refused, too, when a session of it called after that read: it is at work again.
   */
  release(start: number, who: { githubId: number; login: string; owner: boolean }, stuck: (holding: RunningStart) => boolean | Promise<boolean>): Promise<Released | NotReleased>;
  /**
   * The owner's "Start now" (#7353): a waiting row drops its `after` (the owner's word overrides the wait), goes to the top
   * of the line, and the line runs. A row whose `after` has not happened is refused unless `again` says the owner was shown
   * that and pressed Start anyway, so a stale or script-less press cannot skip the question.
   */
  startNow(id: number, who: { githubId: number; login: string; owner: boolean }, again: boolean): Promise<StartedNow>;
  /**
   * "Move to another account" (#7732): a build paused at its account's usage limit (`isPaused`) gives up its slot and its
   * work goes to the top of the line for another account, the one named or any with room but the one it left. Its plan
   * stays built: the yes carries over, and the new start takes its plan over once it starts. Its asker or the owner may.
   * The paused session is refused on its next call (get_start, check_in); moves.ts tells it to stop.
   */
  moveStart(start: number, who: { githubId: number; login: string; owner: boolean }, to: { githubId: number; label: string } | null): Promise<Moved | NotMoved>;
  /**
   * The builds Move to another account may move (#7732): each running build paused at its account's limit (`isPaused`),
   * and each build stopped at its limit (session-ties.ts `LIMIT_STOPPED_STARTS`): its session checked in `limit_hit`, or
   * went silent without stopping while its account is out, said or by its meter (#7769). Such a build holds no slot and
   * is in no running list. Oldest first.
   */
  movableStarts(): Promise<RunningStart[]>;
  /** Only the second half of `movableStarts`: a page that has read the running starts already reads only these. */
  stoppedAtLimit(): Promise<RunningStart[]>;
}

/** The builds Move to another account may move, from running starts already read and the ones stopped at the limit (#7732). */
export const movableOf = (running: readonly RunningStart[], stopped: readonly RunningStart[], at: Date): RunningStart[] =>
  [...running.filter((one) => isPaused(one, at) && builds(one)), ...stopped].sort((a, b) => a.start - b.start);

/** What a move did: the start it moved, from which account, its new row in line and the start made from it when one started at once, and what it kept. */
export interface Moved extends Released {
  from: string;
  /** The account named, or null for any with room. */
  to: string | null;
  row: number;
  /** The start made from the row when it started at once; null while it waits in line. */
  started: { id: number; account: string } | null;
  /** Why the row still waits, when it does. */
  reason: string | null;
  /** The session the paused start became, which is told to stop; null when none reached the console. */
  session: string | null;
  issue: number | null;
}

/** Why a move did nothing: the start holds no slot, the person may not, it is not paused, it builds nothing, the account named is the one it is in, or no built plan is found for it. */
export type NotMoved = { refused: "not_holding" | "not_allowed" | "not_paused" | "not_build" | "same_account" | "no_plan" };

/**
 * A start is paused (#7732) the way its tile says so (facts.ts `queueTileOf`): a session of it reached the console, it is
 * not watching its pull request, and its account is at its usage limit now.
 */
/** A start that builds: a build, or a resume of one. Only such a start is moved to another account (#7732). */
export const builds = (one: Pick<RunningStart, "kind" | "resumes">) => one.kind === "build" || (one.kind === "resume" && one.resumes === "build");

export const isPaused = (one: Pick<RunningStart, "session" | "limitUntil">, at: Date) =>
  one.session !== null && one.session.state !== "waiting_for_review" && one.limitUntil !== null && one.limitUntil.getTime() > at.getTime();

/** What came of "Start now": its start, first in line with why it still waits, or why nothing was done. */
export type StartedNow =
  | { started: number; issue: number | null }
  | { top: true; issue: number | null; reason: string | null }
  | { refused: "not_allowed" | "not_waiting" }
  /** It waits on an issue, or for an account with room to finish (pacing.ts): Start now asks first (facts.ts `startNowConfirm`). */
  | { refused: "asks_first"; row: QueueRow }
  | { refused: "not_started"; reason: string };

/** What a release kept: the branch its session was on and that branch's pull request, when there are any. */
export interface Released {
  start: number;
  branch: string | null;
  pull: number | null;
}

/** Why a release freed nothing: the start holds no slot, the person may not, or it is not stuck. */
export type NotReleased = { refused: "not_holding" | "not_allowed" | "not_stuck" };

/**
 * The runner (#7018): a pass every minute, and one whenever an agent or a pull request changes (a check-in done, a merge),
 * so a slot that frees is filled and a row whose `after` was met starts with no press (#7353).
 */
export function runQueueOn(queue: Pick<Queue, "nudge">, live: Live, everyMs = 60_000): void {
  setInterval(() => queue.nudge(), everyMs).unref();
  onAnnounce(live, (change) => {
    if (change.areas.includes("agents") || change.areas.includes("pulls")) queue.nudge();
  });
}

/** "Plan", "Fix", "Investigation": a kind's word (starts.ts `kindWord`) as a row or a tile leads with it. */
export const kindTitle = (kind: AnyKind) => {
  const word = kindWord(kind);
  return `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
};

/** Who asked for a row: the person, and their Claude account's name when an agent asked for them. */
export const rowAsker = (row: Pick<QueueRow, "by" | "byAgent">) => (row.byAgent ? `${row.by} (${row.byAgent})` : row.by);

/** The states of every row the line draws (a build waiting for its yes too), and of one that can still be moved or cancelled: not one being started. */
const LINE_ROWS = "('needs_yes', 'waiting', 'held', 'starting')";
const NOT_STARTED = "('needs_yes', 'waiting', 'held')";



export type TiedBy = "get_start" | "link" | "account_and_issue";

/** One start that holds a slot now, and why. */
export interface RunningStart {
  start: number;
  kind: AnyKind;
  issue: number | null;
  /** The issue's title; null when it has none or the console has not read it. */
  title: string | null;
  account: string;
  accountGithubId: number;
  /** The account's person's login, so two people's accounts of one name are told apart (#7732); absent where not read. */
  accountLogin?: string;
  /** For a resume: the kind of work it picks up (#6887); absent for any other start. */
  resumes?: AnyKind | null;
  /** Who asked for it: with the owner, the one person who may release it. */
  byGithubId: number;
  startedAt: Date;
  /** The row of the line it was started from; null for a start made before the queue. */
  row: number | null;
  /** For a job (#7584): the scheduled job it runs; null or absent for any other start. */
  job?: string | null;
  /** Its newest session; null while none has reached the console: it then holds its slot until `until`. */
  session: { id: string; lastSeenAt: Date; state: string | null; tiedBy: TiedBy; step: { at: number; of: number; name: string | null } | null } | null;
  /** While this is ahead, its account is at its usage limit (usage.ts) or out by its own fresh meter reading (meter.ts `outUntil`): a tile with a session says it is paused, and it holds no slot. */
  limitUntil: Date | null;
  /** When a start with no session yet stops holding its slot. */
  until: Date;
  /** One sentence a person or an agent reads in queue_list. */
  why: string;
}

const clock = (at: Date) => `${at.toISOString().slice(11, 16)}Z`;

/** A row's `after` has happened: the issue is closed, or a pull request that closes it merged. */
const AFTER_MET = afterMet("q");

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
  after_met: boolean | null;
  after_pull: number | string | null;
  state: QueueState;
  reason: string | null;
  start_id: string | number | null;
  created_at: Date | string;
  place: string | number | null;
  card: string | number | null;
  requeued_from: string | number | null;
  resume_card?: string | number | null;
  resumes_start?: string | number | null;
  room_confirm?: string | null;
  pace_waived?: boolean | null;
  scheduled_job?: string | null;
  due_at?: Date | string | null;
  depth?: string | null;
  avoid_github_id?: string | number | null;
  avoid_label?: string | null;
}

/** Its place counts only the rows the runner will start: a build waiting for a yes, a held row, or one waiting after an issue still open, has none. */
const SELECT =
  `select q.*, i.title, ${AFTER_MET} as after_met, ` +
  "(select min(p.number) from console.github_items p where q.after_issue is not null and p.is_pull and p.state = 'open' and p.closes @> to_jsonb(array[q.after_issue])) as after_pull, " +
  // A row whose `after` has not happened waits on that, not on a slot, so it takes no place (plan-standing.ts `PLACE`).
  `${PLACE} as place, ` +
  // The card a build's yes is given on (the newest open one of its plan), as starts.ts reads a plan's card.
  "case when q.state = 'needs_yes' then (select c.id from console.agent_cards c where c.plan_id = q.plan_id and c.state = 'open' order by c.id desc limit 1) end as card " +
  "from console.agent_queue q left join console.github_items i on i.number = q.issue ";
const num = (value: string | number | null) => (value === null ? null : Number(value));

const toRow = (row: QueueRecord): QueueRow => ({
  id: Number(row.id),
  kind: row.kind,
  issue: row.issue,
  // A job has no issue: its row is named for the job.
  title: row.title ?? (row.scheduled_job ? jobName(row.scheduled_job) : null),
  message: num(row.message),
  plan: num(row.plan_id),
  account: row.account_label,
  accountGithubId: num(row.account_github_id),
  by: row.by_login,
  byGithubId: Number(row.by_github_id),
  byAgent: row.by_connection_id !== null ? row.by_label : null,
  after: row.after_issue,
  afterMet: row.after_met !== false,
  afterPull: num(row.after_pull),
  state: row.state,
  reason: row.reason,
  startId: num(row.start_id),
  place: num(row.place),
  card: num(row.card),
  requeuedFrom: num(row.requeued_from ?? null),
  roomConfirm: row.state === "waiting" ? (row.room_confirm ?? null) : null,
  blockedBy: [],
  job: row.scheduled_job ?? null,
  depth: isDepth(row.depth) ? row.depth : null,
  createdAt: new Date(row.created_at),
});

/** A plan or a build waits while its issue is blocked (#7181); a fix, an investigation or an answer does not. */
const WAITS_ON_BLOCKERS = new Set<QueueKind>(["plan", "build"]);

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
  ...(row.kind === "resume" ? { card: num(row.resume_card ?? null), resumesStart: num(row.resumes_start ?? null) } : {}),
  ...(row.kind === "job" ? { scheduledJob: row.scheduled_job ?? null, dueAt: row.due_at ? new Date(row.due_at) : null } : {}),
  ...(row.pace_waived ? { pace: false as const } : {}),
  ...(isDepth(row.depth) ? { depth: row.depth } : {}),
  // A build moved off its account (#7732): starts.ts reads whether the start it names was moved, and builds its plan as it is.
  ...(row.kind === "build" && row.requeued_from !== null ? { movedFrom: Number(row.requeued_from) } : {}),
  ...(row.avoid_github_id != null && row.avoid_label != null ? { avoid: { githubId: Number(row.avoid_github_id), label: row.avoid_label } } : {}),
});

/**
 * A moved build's plan (#7732) stays built while its row waits. When that row leaves the line without starting (refused,
 * cancelled), the plan waits for a yes again, as one whose build never started does, so `backToYes` can open its card.
 */
async function unmove(db: Db, row: { id: string | number; requeued_from: string | number | null; plan_id: string | number | null }): Promise<void> {
  if (row.requeued_from === null || row.plan_id === null) return;
  const { rows: back } = await db.query(
    "update console.agent_plans p set state = 'waiting', build_start_id = null, decided_by_login = null, decided_at = null where p.id = $1 and p.state = 'built' " +
      "and exists (select 1 from console.agent_starts m where m.id = $2 and m.moved_at is not null and m.moved_to_start_id is null) " +
      "and not exists (select 1 from console.agent_plans n where n.issue = p.issue and n.posted_at > p.posted_at and n.id <> p.id) returning p.id",
    [row.plan_id, row.requeued_from],
  );
  // The row is a plain build of a waiting plan from now on: a yes given to it again builds that plan, not the moved one's.
  if (back.length) await db.query("update console.agent_queue set requeued_from = null, avoid_github_id = null, avoid_label = null where id = $1", [row.id]);
}



export function createQueue({
  db,
  starts,
  now = () => new Date(),
  changed = () => {},
  log = () => {},
  hub = HUB_ENABLED,
}: {
  db: Db;
  /** With `accounts`, a start its account did not pick up goes back in line by itself (`requeueUntaken`). */
  starts: Pick<Starts, "start" | "canStore"> & Partial<Pick<Starts, "accounts">>;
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

  type StartRecord = {
      id: string | number;
      kind: AnyKind;
      issue: number | null;
      title: string | null;
      account_github_id: string | number;
      account_label: string;
      by_github_id: string | number;
      created_at: Date | string;
      queue_row: string | number | null;
      limit_until: Date | string | null;
      session: string | null;
      last_seen_at: Date | string | null;
      state: string | null;
      tied_by: TiedBy | null;
      step: number | null;
      steps: number | null;
      step_name: string | null;
      scheduled_job: string | null;
      account_login?: string | null;
      resumes?: AnyKind | null;
  };
  const runningStarts = async (): Promise<RunningStart[]> => toRunning((await db.query<StartRecord>(RUNNING_STARTS, runningCutoffs(now()))).rows);
  /**
   * A build stopped at its account's limit (#7732), read as a running start is: one whose session checked in `limit_hit`,
   * or one silent without stopping while its account is out now, said or by its meter (#7769: an agent cut off mid-run).
   */
  const stoppedAtLimit = async (): Promise<RunningStart[]> => {
    const at = now();
    const [silent, days] = runningCutoffs(at);
    const rows = (await db.query<StartRecord>(LIMIT_STOPPED_STARTS, [days, silent])).rows;
    if (rows.length === 0) return [];
    const [meter, { flagHours }] = await Promise.all([meterHolds(db, at), stallSettings(db)]);
    // Silent: stopped by a limit someone said that still holds, or by its meter when it was at work as the account ran
    // out (account-hold.ts `meterStopped`, the rule Work's paused claims read too), not one abandoned before.
    const stopped = (row: StartRecord) => {
      if (row.state === "limit_hit") return true;
      if (row.limit_until !== null && new Date(row.limit_until).getTime() > at.getTime()) return true;
      const hold = meter.get(holdKey(row.account_github_id, row.account_label));
      return hold !== undefined && meterStopped(hold, row.last_seen_at === null ? null : new Date(row.last_seen_at), flagHours, at);
    };
    const kept = rows.filter(stopped);
    return kept.length ? toRunning(kept) : [];
  };
  const toRunning = async (rows: StartRecord[]): Promise<RunningStart[]> => {
    // An account out of usage by its own fresh meter reading (a window at 100%, not only past its stop line, where what
    // runs still works) pauses what runs in it, as a limit someone said (each row's `limit_until`) does (#7467, account-hold.ts).
    const held = rows.length ? await meterHolds(db, now()) : new Map<string, { until: Date }>();
    return rows.map((row) => {
      const startedAt = new Date(row.created_at);
      const until = new Date(startedAt.getTime() + SILENT_SLOT_HOURS * 3_600_000);
      const session = row.session !== null && row.last_seen_at !== null && row.tied_by !== null ? { id: row.session, lastSeenAt: new Date(row.last_seen_at), state: row.state, tiedBy: row.tied_by, step: row.step !== null && row.steps !== null ? { at: Number(row.step), of: Number(row.steps), name: row.step_name } : null } : null;
      return {
        start: Number(row.id),
        kind: row.kind,
        issue: row.issue,
        // A job has no issue: its tile is named for the job (#7584).
        title: row.title ?? (row.scheduled_job ? jobName(row.scheduled_job) : null),
        job: row.scheduled_job,
        account: row.account_label,
        accountGithubId: Number(row.account_github_id),
        ...(row.account_login ? { accountLogin: row.account_login } : {}),
        ...(row.resumes ? { resumes: row.resumes } : {}),
        byGithubId: Number(row.by_github_id),
        startedAt,
        limitUntil: laterOf(row.limit_until === null ? null : new Date(row.limit_until), held.get(holdKey(row.account_github_id, row.account_label))?.until ?? null),
        row: num(row.queue_row),
        session,
        until,
        why: session
          ? `Its session last called at ${clock(session.lastSeenAt)} and has not stopped (${session.state ?? "no check-in yet"}).`
          : `No session of it has reached the console yet. It holds its slot until ${clock(until)}.`,
      };
    });
  };
  // A paused start (its account out of usage, said or by its meter) keeps its tile but frees its slot (#7467; Paul, 2026-12-08:
  // "paused starts free slots"): it carries on by itself at the reset, and the line goes on in another account meanwhile.
  const runningCount = async () => (await runningStarts()).filter((one) => !one.limitUntil || one.limitUntil.getTime() <= now().getTime()).length;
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
    if (row.kind === "build") await unmove(db, row);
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
    if (row.kind === "review") return reviewRefusal(db, row.issue);
    if (row.kind === "investigate") return investigateRefusal(db, await incidentTarget(db, row.issue), row.issue, now(), row.by_session);
    const found = await readItem(db, row.issue);
    return found ? notStartable(found, row.kind) : `The console's copy of GitHub has no #${row.issue}.`;
  }

  /**
   * A start its account did not pick up goes back in line by itself (#7182, Paul: he should never need to press again):
   * one with no session tied after `LIVE_MINUTES` whose account is out of usage or not picking up starts (facts.ts
   * `requeues`), two of the reasons its Queue tile says Not picked up, both of which pass by themselves. A setup step
   * (signed out, an older prompt) keeps the stuck tile and Release, as a silent start does. It is released by the console, and a
   * row asking the same thing goes to the top of the line, naming it in `requeued_from`; the runner then gives it to
   * another account or keeps it waiting. A build keeps its yes: its plan waits again and the row is `waiting`, not
   * `needs_yes`. A start that never checked in for no known reason keeps its stuck tile and Release too: a session that
   * is only slow would otherwise do the same work twice. True when a row went back.
   */
  async function requeueUntaken(): Promise<boolean> {
    if (!starts.accounts) return false;
    const untaken = (await runningStarts()).filter((one) => one.session === null && one.row !== null && one.kind !== "answer" && !isLive(one.startedAt, now()));
    if (!untaken.length) return false;
    const accounts = await starts.accounts();
    let any = false;
    for (const one of untaken) {
      const account = accounts.find((each) => each.githubId === one.accountGithubId && each.label === one.account);
      if (!account || !requeues(account, now(), one.startedAt)) continue;
      const why = accountWhy(account, now()) ?? `${account.label} did not pick it up.`;
      const put = await db.transaction(async (tx) => {
        await tx.query("select pg_advisory_xact_lock($1::bigint)", [QUEUE_LOCK]);
        // Only while no session of it has turned up: one that tied itself meanwhile is at work.
        const { rows: freed } = await tx.query(
          `update console.agent_starts s set released_at = $2, released_by_login = 'console' where s.id = $1 and s.released_at is null and not exists (select 1 from console.agent_sessions g where ${SESSION_OF}) returning s.id`,
          [one.start, now()],
        );
        if (!freed[0]) return null;
        if (one.kind === "build") {
          // Its plan waits again, unless a newer plan was posted since: then that one is the plan to say yes to, and nothing goes back.
          const { rows: plans } = await tx.query(
            "update console.agent_plans p set state = 'waiting', build_start_id = null, decided_by_login = null, decided_at = null " +
              "where p.build_start_id = $1 and p.state = 'built' and not exists (select 1 from console.agent_plans n where n.issue = p.issue and n.posted_at > p.posted_at and n.id <> p.id) returning p.id",
            [one.start],
          );
          if (!plans[0]) return { row: null };
        }
        const position = await edge(tx, true);
        const { rows } = await tx.query<{ id: string | number }>(
          // A moved build's row keeps the account it avoids (#7732): its start not being picked up does not send it back there.
          "insert into console.agent_queue (kind, issue, message, plan_id, account_github_id, account_label, prefer_github_id, prefer_label, avoid_github_id, avoid_label, by_github_id, by_login, by_connection_id, by_label, by_session, job, may_queue, resume_card, resumes_start, scheduled_job, due_at, depth, position, state, reason, requeued_from, created_at, changed_at) " +
            "select kind, issue, message, plan_id, account_github_id, account_label, prefer_github_id, prefer_label, avoid_github_id, avoid_label, by_github_id, by_login, by_connection_id, by_label, by_session, job, may_queue, resume_card, resumes_start, scheduled_job, due_at, depth, $2, 'waiting', $3, $4, $5, $5 " +
            "from console.agent_queue where id = $1 returning id",
          [one.row, position, why.slice(0, 400), one.start, now()],
        );
        return { row: rows[0] ? Number(rows[0].id) : null };
      });
      if (!put) continue;
      any = true;
      await audit(db, "start_requeued", null, { start: one.start, kind: one.kind, issue: one.issue, account: one.account, row: put.row, why });
    }
    return any;
  }

  /** One pass down the line: start rows from the top while a slot is free. */
  async function onePass() {
    // Until the console holds the key a stored token opens with (connected to GitHub, just after a restart), nothing can start: the line waits as it is.
    if (!starts.canStore()) return;
    // A row the console did not live to finish starting may have started its agent: it leaves the line, and Started says whether it went.
    const { rows: lost } = await db.query<{ id: string | number; kind: QueueKind; requeued_from: string | number | null; plan_id: string | number | null }>(
      "update console.agent_queue set state = 'removed', reason = 'The console restarted while starting it. Started shows whether its agent went.', changed_at = $1 where state = 'starting' and changed_at < $2 returning id, kind, requeued_from, plan_id",
      [now(), new Date(now().getTime() - STARTING_SECONDS * 1000)],
    );
    // A moved build lost this way (#7732) gives its plan back for a yes, as a refused one does; its card opens below.
    for (const row of lost) if (row.kind === "build") await unmove(db, row);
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
        "and not exists (select 1 from console.agent_plans p where p.id = q.plan_id and p.state = 'waiting') " +
        // A build moved off its account (#7732) keeps its plan built: the yes carries over to the start it waits for.
        "and not (q.requeued_from is not null and exists (select 1 from console.agent_starts m join console.agent_plans p on p.id = q.plan_id and p.state = 'built' where m.id = q.requeued_from and m.moved_at is not null and m.moved_to_start_id is null))",
      [now()],
    );
    // A build in line is its plan's yes (#7187), so its plan's card is not left open: rows queued before that was so, or whose
    // card a failed press opened again, are put right here. The card is answered by whoever asked for the build.
    const { rows: closed } = await db.query(
      "update console.agent_cards c set state = 'answered', answer_said = null, relayed_by_connection_id = null, relayed_by_label = null, answered_by_github_id = q.by_github_id, answered_by_login = q.by_login, answered_at = $1 from console.agent_queue q " +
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
    const requeued = await requeueUntaken();
    if (closed.length || unasked.length || requeued) changed();
    const { rows: line } = await db.query<{ id: string | number; named: boolean; waived: boolean; kind: QueueKind; issue: number | null }>(
      // A moved build that avoids its old account is tried on its own, as a named one is: no other row's fullness says anything of it.
      `select q.id, q.kind, q.issue, (q.account_github_id is not null or q.avoid_github_id is not null) as named, q.pace_waived as waived from console.agent_queue q where q.state = 'waiting' and ${AFTER_MET} order by q.position, q.id`,
    );
    if (!line.length) return;
    // A plan or a build whose issue something still open blocks waits where it is (#7181): this pass starts it once they close.
    const blocked = await blockersOfNumbers(db, line.flatMap((row) => (row.issue !== null && WAITS_ON_BLOCKERS.has(row.kind) ? [row.issue] : [])));
    const cap = await atATime(db);
    let running = await runningCount();
    let moved = false;
    // Once a row naming no account finds no room, no other row of its sort will: a fix or an investigation chooses only among the
    // accounts whose task runs the current prompt (starts.ts STEPS_ONLY), so it finding none full says nothing of the rest; the
    // others finding all full says the same of it. Rows naming an account are each tried.
    const full = { steps: false, any: false };
    // Why the row that found no room waits: a row passed over for the same reason says it too (#7182: "In line" says why).
    const fullWhy: { steps: string | null; any: string | null } = { steps: null, any: null };
    // A row no account has room to finish (pacing.ts) says so to the rows of its kind after it, which would find the same: a
    // smaller start (a plan after a build) may still fit, and a fix or an investigation chooses among fewer accounts (STEPS_ONLY),
    // so each kind is tried once.
    const noFinish = new Map<QueueKind, { why: string; confirm: string | null }>();
    // A row this pass passes over for another reason no longer says it waits for room: that was an earlier pass's answer.
    const notForRoom = (id: number | string) => db.query("update console.agent_queue set reason = null, room_confirm = null where id = $1 and state = 'waiting' and room_confirm is not null", [id]);
    for (const next of line) {
      if (next.issue !== null && WAITS_ON_BLOCKERS.has(next.kind) && blocked.has(next.issue)) {
        await notForRoom(next.id);
        continue;
      }
      const steps = STEPS_ONLY(next.kind);
      const paced = noFinish.get(next.kind);
      if (!next.named && !next.waived && paced) {
        await db.query("update console.agent_queue set reason = $2, room_confirm = $3 where id = $1 and state = 'waiting' and (reason is distinct from $2 or room_confirm is distinct from $3)", [
          next.id,
          paced.why,
          paced.confirm,
        ]);
        continue;
      }
      if (!next.named && (full.any || (steps && full.steps))) {
        const why = full.any ? fullWhy.any : fullWhy.steps;
        if (why) await db.query("update console.agent_queue set reason = $2, room_confirm = null where id = $1 and state = 'waiting' and (reason is distinct from $2 or room_confirm is not null)", [next.id, why]);
        continue;
      }
      // At a time stops plans, builds, answers and investigations, never a fix (#7417): a conflicted or red pull request
      // blocks what is stacked on it or waits after it, so a fix starts at once even past the cap. It still counts as running.
      // A Stitch review (#7758) never waits behind the build queue either: it is one short read, and its pull request waits on it.
      if (running >= cap && next.kind !== "chore" && next.kind !== "review") {
        await notForRoom(next.id);
        continue;
      }
      const { rows } = await db.query<QueueRecord>(
        "update console.agent_queue q set state = 'starting', changed_at = $2 where id = $1 and state = 'waiting' returning q.*, null::text as title, null::boolean as after_met, null::bigint as after_pull, null::bigint as place, null::bigint as card",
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
          await db.query("update console.agent_queue set state = 'waiting', reason = $2, room_confirm = $4, changed_at = $3 where id = $1", [id, error.message.slice(0, 400), now(), error.confirm?.slice(0, 400) ?? null]);
          // Anthropic's own 429: the account is marked at its limit for the hour (usage.ts, as its agent would mark it; a person's
          // mark still ahead is kept), so the next pass chooses another account, not it again.
          if (error.code === "http_429" && error.account) await markLimit(db, error.account, { until: new Date(now().getTime() + 3_600_000), by: "console", byAgent: true }, now());
          if (error.code === NO_ROOM_TO_FINISH) {
            if (!next.named && !next.waived) noFinish.set(next.kind, { why: error.message.slice(0, 400), confirm: error.confirm?.slice(0, 400) ?? null });
          } else if (!next.named && next.kind !== "review") {
            // A review goes only to an account whose login may write (#7758): its no-room says nothing of the rest.
            full[steps ? "steps" : "any"] = true;
            fullWhy[steps ? "steps" : "any"] = error.message.slice(0, 400);
          }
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
    const { rows } = await db.query<{ id: string | number; account_label: string; account_github_id: string | number; account_login: string; kind: Started["kind"]; issue: number | null; session_url: string | null; depth: Started["depth"] }>(
      "select id, account_label, account_github_id, account_login, kind, issue, session_url, depth from console.agent_starts where id = $1",
      [startId],
    );
    const row = rows[0];
    if (!row) throw new NotStarted("The start was made, but its record is gone.");
    return { id: Number(row.id), account: row.account_label, accountGithubId: Number(row.account_github_id), accountLogin: row.account_login, kind: row.kind, issue: row.issue, sessionUrl: row.session_url, depth: row.depth };
  }

  async function one(id: number): Promise<QueueRow | null> {
    const { rows } = await db.query<QueueRecord>(`select * from (${SELECT}) r where r.id = $1`, [id]);
    return (await withBlockers(rows))[0] ?? null;
  }

  /** The rows, each plan or build with its issue's open blockers (facts.ts `blockedBy`), read in one go. */
  async function withBlockers(records: readonly QueueRecord[]): Promise<QueueRow[]> {
    const rows = records.map(toRow);
    const issues = rows.flatMap((row) => (row.issue !== null && WAITS_ON_BLOCKERS.has(row.kind) ? [row.issue] : []));
    const blockers = await blockersOfNumbers(db, issues);
    return rows.map((row) => {
      const still = row.issue !== null && WAITS_ON_BLOCKERS.has(row.kind) ? (blockers.get(row.issue) ?? []) : [];
      // It waits on its blockers, not on a slot, so it says no place (as a row whose `after` has not happened).
      return still.length ? { ...row, blockedBy: still, place: null } : row;
    });
  }

  /**
   * A build in line is its plan's yes (#7187): the plan's card, when it is still open, is answered in the same step, with
   * no option picked and by whoever asked for the build. A card answered by its own press is already closed and is left as
   * it is. `reopenCard` (queue-rows.ts) opens exactly such a card again when the row is later refused or cancelled.
   */
  async function yesOnCard(tx: Db, plan: number, ask: QueueAsk, row: number): Promise<void> {
    const { rows } = await tx.query<{ id: string | number; issue: number }>(
      "update console.agent_cards set state = 'answered', answer_option = null, answer_text = null, answer_said = null, relayed_by_connection_id = null, relayed_by_label = null, answered_by_github_id = $2, answered_by_login = $3, answered_at = $4 where plan_id = $1 and state = 'open' returning id, issue",
      [plan, ask.by.githubId, ask.by.login, now()],
    );
    for (const card of rows) {
      await audit(tx, "card_answered", ask.by, { card: Number(card.id), issue: card.issue, option: null, typed: false, start: null, queue_row: row, ...(ask.agent ? { agent: ask.agent.label } : {}) });
    }
  }

  /**
   * The checks that belong to the asking, and the row, as one step: a second press finds the first row. A press on an
   * issue or a pull request whose row is in line, or whose start still holds a slot, is handed that row, `already`
   * (#7182; a build asked for again on its plan since #7187). Only a second answer to one Hub message is refused.
   */
  async function enter(ask: QueueAsk): Promise<{ id: number; already: boolean }> {
    return db.transaction(async (tx) => {
      await tx.query("select pg_advisory_xact_lock($1::bigint)", [QUEUE_LOCK]);
      if (ask.kind === "answer" && !hub) throw new NotStarted(HUB_OFF);
      if (ask.kind === "answer" && (ask.message == null || ask.issue !== null)) throw new NotStarted("An answer is started for one Hub message, and no issue.");
      if (ask.kind === "job" && (ask.issue !== null || !ask.scheduledJob)) throw new NotStarted("A job is started for one of the console's scheduled jobs, and no issue.");
      if (ask.kind !== "answer" && ask.kind !== "job" && ask.issue === null) throw new NotStarted(`A ${kindWord(ask.kind)} is started for one issue.`);
      if (ask.kind === "chore" && !ask.job) throw new NotStarted("A fix is started for one pull request, with its job.");
      if (ask.kind === "resume" && (ask.card == null || ask.resumesStart == null)) throw new NotStarted("A resume is started for one answered card, with the start it picks up.");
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
      // A resume is one per card (#6887): two answered cards on one issue each resume.
      const { rows: inLine } = await tx.query<{ id: string | number }>(
        `select q.id from console.agent_queue q where q.state in ${IN_LINE} and q.kind = $1 and ${ask.kind === "answer" ? "q.message = $2" : ask.kind === "resume" ? "q.resume_card = $2" : ask.kind === "job" ? "q.scheduled_job = $2" : "q.issue = $2"} order by q.id limit 1`,
        [ask.kind, ask.kind === "answer" ? ask.message : ask.kind === "resume" ? ask.card : ask.kind === "job" ? ask.scheduledJob : ask.issue],
      );
      if (ask.kind === "answer") {
        if (inLine.length) throw new NotStarted("An answer to that message is already waiting in line.");
        // An answer has no target to read a status from: one asked for in the last few minutes is refused, as starts.ts refuses it.
        const { rows: recent } = await tx.query(`select 1 from console.agent_starts s where s.kind = 'answer' and s.message = $1 and ${COUNTED} and s.created_at >= $2 limit 1`, [
          ask.message,
          new Date(now().getTime() - SAME_START_MINUTES * 60_000),
        ]);
        if (recent.length) throw new NotStarted(`An answer was asked for that message in the last ${SAME_START_MINUTES} minutes.`);
      } else {
        // Any other press on a target that already has its row in line, or a start that still holds a slot, is handed that
        // row or start (#7182): pressing again never starts a second agent, however long after the first.
        if (inLine[0]) return { id: Number(inLine[0].id), already: true };
        // A build said yes to a plan that waits is a new yes, not a second press: an earlier build on the issue holding its
        // slot (watching its pull request, say) does not swallow it.
        const { rows: holding } = await tx.query<{ queue_row: string | number | null }>(
          // A job has no issue: its run is found by the job it runs.
          `select r.queue_row from (${RUNNING_STARTS}) r where r.kind = $3 and (r.issue = $4 or r.scheduled_job = $5) and r.queue_row is not null order by r.id desc limit 1`,
          [...runningCutoffs(now()), ask.kind, ask.issue, ask.kind === "job" ? (ask.scheduledJob ?? null) : null],
        );
        if (plan === null && ask.kind !== "resume" && holding[0]?.queue_row != null) return { id: Number(holding[0].queue_row), already: true };
        // Asked only to be handed the work under way (fixes.ts, investigations.ts): with none open here, it is refused as before.
        if (ask.onlyIfOpen) throw new NotStarted(ask.onlyIfOpen);
      }
      if (ask.kind === "build" && ask.issue !== null) {
        if (plan === null) throw new NotStarted(`No plan is waiting on #${ask.issue}. Start with a plan.`);
        // The yes: the plan's own row, waiting for it since the plan was posted, takes its place in line.
        const { rows: yes } = await tx.query<{ id: string | number }>(
          "update console.agent_queue set state = 'waiting', reason = null, by_github_id = $2, by_login = $3, by_connection_id = $4, by_label = $5, by_session = $6, " +
            "account_github_id = $7, account_label = $8, after_issue = coalesce($9, after_issue), changed_at = $10, depth = $11 where id = (select id from console.agent_queue where plan_id = $1 and state = 'needs_yes' order by id desc limit 1) returning id",
          [plan, ask.by.githubId, ask.by.login, ask.agent?.connectionId ?? null, ask.agent?.label ?? null, ask.agent?.session ?? null, ask.account?.githubId ?? null, ask.account?.label ?? null, ask.after ?? null, now(), ask.depth ?? null],
        );
        if (yes[0]) {
          const id = Number(yes[0].id);
          await yesOnCard(tx, plan, ask, id);
          return { id, already: false };
        }
      }
      // An answer goes first (#7024: answers before plans); a build said yes to with no row of its own goes first too, as its row would have been;
      // and a fix goes first (#7417), since what is stacked on its pull request waits on it; so does a Stitch review (#7758).
      const position = await edge(tx, ask.kind === "answer" || ask.kind === "build" || ask.kind === "chore" || ask.kind === "review");
      const { rows } = await tx.query<{ id: string | number }>(
        "insert into console.agent_queue (kind, issue, message, plan_id, account_github_id, account_label, prefer_github_id, prefer_label, by_github_id, by_login, by_connection_id, by_label, by_session, job, may_queue, after_issue, position, state, created_at, changed_at, resume_card, resumes_start, scheduled_job, due_at, depth) " +
          "values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 'waiting', $18, $18, $19, $20, $21, $22, $23) returning id",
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
          ask.kind === "resume" ? (ask.card ?? null) : null,
          ask.kind === "resume" ? (ask.resumesStart ?? null) : null,
          ask.kind === "job" ? (ask.scheduledJob ?? null) : null,
          ask.kind === "job" ? (ask.dueAt ?? null) : null,
          ask.depth ?? null,
        ],
      );
      const id = Number(rows[0]?.id);
      if (plan !== null) await yesOnCard(tx, plan, ask, id);
      return { id, already: false };
    });
  }

  /** What a start kept, read when it lets its slot go (starts.ts `keptBy`). */
  const keptOf = (holding: RunningStart) => keptBy(db, holding.kind, holding.issue, holding.session?.id ?? null);

  return {
    async add(ask) {
      // A deep start with nowhere to go is refused now, in words, not left in line to be refused at the top (#7010).
      if (ask.depth === "deep") {
        // A kind that is never deep is refused here as starts.ts would refuse it at the top.
        depthOf(ask, null, null);
        // One small read, the same rule `choose` holds at the top: a deep task stored on an open connection, the named account's when one is named.
        const { rows } = await db.query<{ named: boolean | null; any: boolean }>(
          "select (select exists (select 1 from console.agent_start_addresses where github_id = $1 and label = $2 and depth = 'deep')) as named, " +
            "exists (select 1 from console.agent_start_addresses d join console.agent_connections k on k.github_id = d.github_id and k.label = d.label where d.depth = 'deep' and k.revoked_at is null) as any",
          [ask.account?.githubId ?? null, ask.account?.label ?? null],
        );
        if (ask.account && rows[0]?.named === false) throw new NotStarted(noDeepWords(ask.account.label));
        if (!rows[0]?.any) throw new NotStarted(noDeepWords(null));
      }
      const { id, already } = await enter(ask);
      wanted.add(id);
      try {
        await runOnce();
        const outcome = outcomes.get(id);
        if (outcome instanceof NotStarted && !outcome.noRoom) throw outcome;
        if (outcome && !(outcome instanceof NotStarted)) return { state: "started", row: id, started: outcome, ...(already ? { already: true as const } : {}) };
        const row = await one(id);
        // Another pass may have started or refused it before this one read it.
        if (row?.state === "started" && row.startId !== null) return { state: "started", row: id, started: await startedOf(row.startId), ...(already ? { already: true as const } : {}) };
        if (row?.state === "refused") throw new NotStarted(row.reason ?? "The start was refused.");
        // A build refused when it reached the top goes back to waiting for a yes (`backToYes`). Two asks can hold one row
        // since a second yes is handed the first's (#7187), and the first to finish clears what came of it: the row says it.
        if (row?.state === "needs_yes") throw new NotStarted(row.reason ?? "The build did not start. It needs a yes again.");
        changed();
        return { state: "waiting", row: id, place: row ? row.place : 1, reason: row?.reason ?? null, ...(already ? { already: true as const } : {}) };
      } finally {
        wanted.delete(id);
        outcomes.delete(id);
      }
    },
    async line() {
      const { rows } = await db.query<QueueRecord>(`select * from (${SELECT}) r where r.state in ('needs_yes', 'waiting', 'held', 'starting') order by r.position, r.id`);
      return withBlockers(rows);
    },
    async forIssue(issue) {
      const { rows } = await db.query<QueueRecord>(`select * from (${SELECT}) r where r.issue = $1 and r.state in ('needs_yes', 'waiting', 'held', 'starting') order by r.position, r.id`, [issue]);
      return withBlockers(rows);
    },
    runningStarts,
    running: runningCount,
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
      const { rows } = await db.query<{ id: string | number; issue: number | null; kind: QueueKind; plan_id: string | number | null; requeued_from: string | number | null; was: QueueState }>(
        "update console.agent_queue q set state = 'removed', reason = $3, changed_at = $4 from (select id, state as was from console.agent_queue where id = $1) w " +
          "where q.id = w.id and q.state in ('needs_yes', 'waiting', 'held') and ($2::boolean or q.by_github_id = $5) returning q.id, q.issue, q.kind, q.plan_id, q.requeued_from, w.was",
        [id, who.owner, `Cancelled by ${who.login}.`, now(), who.githubId],
      );
      if (!rows[0]) return false;
      if (rows[0].kind === "build") await unmove(db, rows[0]);
      // A build said yes to and then cancelled takes the yes back: its plan waits for one again, with its card open.
      if (rows[0].kind === "build" && rows[0].was !== "needs_yes" && rows[0].plan_id !== null) await backToYes(id, Number(rows[0].plan_id), `Cancelled by ${who.login}.`);
      await audit(db, "queue_cancelled", who, { row: id, kind: rows[0].kind, issue: rows[0].issue });
      changed();
      return true;
    },
    async startNow(id, who, again) {
      if (!who.owner) return { refused: "not_allowed" };
      const before = await one(id);
      if (before?.state !== "waiting") return { refused: "not_waiting" };
      // Unlike an `after`, a blocker is not the owner's to wave through (#7181): the row starts by itself once it closes.
      if (before.blockedBy.length && before.issue !== null) return { refused: "not_started", reason: blockedRefusal(before.issue, before.blockedBy) };
      const asked = startNowConfirm(before);
      if (asked !== null && !again) return { refused: "asks_first", row: before };
      // Pacing is waived only by a yes to its own question (pacing.ts): a yes to starting before an `after` closes is not one.
      const waives = again && asked !== null && asked === before.roomConfirm;
      const moved = await db.transaction(async (tx) => {
        // Under the line's lock, as `move` is, so a row added or moved meanwhile cannot take the top worked out here.
        await tx.query("select pg_advisory_xact_lock($1::bigint)", [QUEUE_LOCK]);
        const position = await edge(tx, true);
        // Start anyway to the room question waives pacing: the start goes to the account with the most room, which may fill first.
        const { rows } = await tx.query(
          "update console.agent_queue set after_issue = null, reason = null, room_confirm = null, pace_waived = pace_waived or $4, position = $2, changed_at = $3 where id = $1 and state = 'waiting' returning id",
          [id, position, now(), waives],
        );
        return rows.length > 0;
      });
      if (!moved) return { refused: "not_waiting" };
      // The `after` it dropped is kept here, since the row no longer carries it.
      await audit(db, "queue_started_now", who, { row: id, kind: before.kind, issue: before.issue, after: before.after });
      changed();
      // The move is saved whatever the pass does: a pass that fails is logged, as a nudged one is, and the row waits first in line.
      await runOnce().catch((error: unknown) => logged("queue_start_failed", id, error));
      const after = await one(id);
      if (after?.state === "started" && after.startId !== null) return { started: after.startId, issue: before.issue };
      // Refused when it reached the top (its issue closed meanwhile, say): it has left the line, and says why.
      if (after && after.state !== "waiting" && after.state !== "starting") return { refused: "not_started", reason: after.reason ?? "It was not started." };
      // Until the console holds the key a stored token opens with, the pass starts nothing, whatever slots are free.
      if (!starts.canStore()) return { top: true, issue: before.issue, reason: "The console cannot start agents until it is connected to GitHub again." };
      return { top: true, issue: before.issue, reason: after?.reason ?? null };
    },
    async release(start, who, stuck) {
      const holding = (await runningStarts()).find((one) => one.start === start);
      if (!holding) return { refused: "not_holding" };
      if (!who.owner && holding.byGithubId !== who.githubId) return { refused: "not_allowed" };
      if (!(await stuck(holding))) return { refused: "not_stuck" };
      // Only if no session of it called since the read above: one that tied itself or called again meanwhile is at work, not stuck.
      const { rows } = await db.query<{ id: string | number }>(
        "update console.agent_starts s set released_at = $2, released_by_login = $3 where s.id = $1 and s.released_at is null " +
          `and not exists (select 1 from console.agent_sessions g where ${SESSION_OF} and ($4::timestamptz is null or g.last_seen_at > $4::timestamptz)) returning s.id`,
        [start, now(), who.login, holding.session ? holding.session.lastSeenAt : null],
      );
      if (!rows[0]) return { refused: "not_stuck" };
      const released: Released = { start, ...(await keptOf(holding)) };
      await audit(db, "start_released", who, { start, kind: holding.kind, issue: holding.issue, account: holding.account, branch: released.branch, pull: released.pull });
      changed();
      // The slot it held is free: the next row takes it.
      nudge();
      return released;
    },
    async movableStarts() {
      return movableOf(await runningStarts(), await stoppedAtLimit(), now());
    },
    stoppedAtLimit,
    async moveStart(start, who, to) {
      // A build its session stopped at the limit holds no slot, but its work waits all the same: it is moved as a paused one is.
      const running = (await runningStarts()).find((one) => one.start === start);
      const stopped = running ? undefined : (await stoppedAtLimit()).find((one) => one.start === start);
      const holding = running ?? stopped;
      if (!holding) return { refused: "not_holding" };
      if (!who.owner && holding.byGithubId !== who.githubId) return { refused: "not_allowed" };
      if (!stopped && !isPaused(holding, now())) return { refused: "not_paused" };
      if (holding.kind !== "build" && holding.kind !== "resume") return { refused: "not_build" };
      if (to && to.githubId === holding.accountGithubId && to.label === holding.account) return { refused: "same_account" };
      const made = await db.transaction(async (tx): Promise<{ row: number } | NotMoved> => {
        await tx.query("select pg_advisory_xact_lock($1::bigint)", [QUEUE_LOCK]);
        const { rows: found } = await tx.query<{ kind: AnyKind; resumes: AnyKind | null; issue: number | null; depth: string | null; by_github_id: string | number; by_login: string }>(
          "select kind, resumes, issue, depth, by_github_id, by_login from console.agent_starts where id = $1",
          [start],
        );
        const earlier = found[0];
        if (!earlier || (earlier.kind === "resume" && earlier.resumes !== "build")) return { refused: "not_build" };
        // The plan it builds, still built: the yes the new start carries.
        const { rows: plans } = await tx.query<{ id: string | number }>(PLAN_OF_START, [start]);
        const plan = plans[0] ? Number(plans[0].id) : null;
        if (plan === null) return { refused: "no_plan" };
        // Unlike Release, a paused session may have called a moment ago: it is moved all the same, and told to stop.
        const { rows: freed } = await tx.query("update console.agent_starts set released_at = $2, released_by_login = $3, moved_at = $2 where id = $1 and released_at is null returning id", [
          start,
          now(),
          who.login,
        ]);
        if (!freed.length) return { refused: "not_holding" };
        // Its row goes first in line, asked by whoever asked for the start, at the depth it ran at.
        const position = await edge(tx, true);
        const { rows } = await tx.query<{ id: string | number }>(
          "insert into console.agent_queue (kind, issue, plan_id, account_github_id, account_label, avoid_github_id, avoid_label, by_github_id, by_login, depth, position, state, reason, requeued_from, created_at, changed_at) " +
            "values ('build', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'waiting', null, $11, $12, $12) returning id",
          [earlier.issue, plan, to?.githubId ?? null, to?.label ?? null, holding.accountGithubId, holding.account, earlier.by_github_id, earlier.by_login, isDepth(earlier.depth) ? earlier.depth : null, position, start, now()],
        );
        return { row: Number(rows[0]?.id) };
      });
      if ("refused" in made) return made;
      const kept = await keptOf(holding);
      await audit(db, "start_moved", who, { start, kind: holding.kind, issue: holding.issue, from: holding.account, to: to?.label ?? "any", row: made.row, branch: kept.branch, pull: kept.pull }).catch((error: unknown) =>
        logged("queue_record_failed", made.row, error),
      );
      changed();
      // The row is first in line: a pass starts it now when an account has room, and the answer says where it went.
      await runOnce().catch((error: unknown) => logged("queue_start_failed", made.row, error));
      const after = await one(made.row);
      const startedNow = after?.state === "started" && after.startId !== null ? await startedOf(after.startId).catch(() => null) : null;
      return {
        start,
        ...kept,
        from: holding.account,
        to: to?.label ?? null,
        row: made.row,
        started: startedNow ? { id: startedNow.id, account: startedNow.account } : null,
        reason: startedNow ? null : (after?.reason ?? null),
        session: holding.session?.id ?? null,
        issue: holding.issue,
      };
    },
  };
}
