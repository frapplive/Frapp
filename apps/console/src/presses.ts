/**
 * What came of a press, for many targets at once (#7182): the facts facts.ts `pressNow` reads, loaded in three queries
 * however many targets there are (the open rows of the line, the newest start of each with its session, and the pull
 * requests' head times). Any kind of press reads the same way, a fix on a pull request or a build, plan or
 * investigation on an issue, so every page that has a button shows the same status after it is pressed.
 */

import type { Db } from "./db.js";
import { clock } from "./day.js";
import { isLive, pressNow, requeues, type PressFacts, type PressNow } from "./facts.js";
import { afterMet, PLACE } from "./plan-standing.js";
import type { QueueKind } from "./queue.js";
import { RUNNING_STARTS, runningCutoffs } from "./session-ties.js";
import { SESSION_OF } from "./session-ties.js";
import { accountWhy, type Account } from "./starts.js";

/** One press target: a kind (queue.ts `QueueKind`, "chore" being a fix) on an issue or pull request. */
export interface PressTarget {
  kind: Exclude<QueueKind, "answer">;
  issue: number;
}

/** How far back a start is read: a start older than the flag time holds no slot and shows nothing (`pressNow`), but a running one can be days old. */
const READ_DAYS = 3;

type Stamp = Date | string;
const date = (value: Stamp) => new Date(value);
const num = (value: string | number | null) => (value === null ? null : Number(value));
const keyOf = (kind: string, issue: number) => `${kind}:${issue}`;

/**
 * Each target's press status, by issue number (one map per call, so ask for one kind per number). Only targets with
 * something to show are in the map. `accounts` (starts.ts `accounts`) says why an account would not pick a start up; it is
 * read only when a start has had no session for `LIVE_MINUTES`, so a page whose presses are all at work pays nothing for it.
 */
export async function pressesOn(db: Db, targets: readonly PressTarget[], now: Date, accounts: () => Promise<readonly Account[]>): Promise<Map<number, PressNow>> {
  const said = new Map<number, PressNow>();
  if (!targets.length) return said;
  const kinds = [...new Set(targets.map((target) => target.kind))];
  const issues = [...new Set(targets.map((target) => target.issue))];
  const chores = [...new Set(targets.filter((target) => target.kind === "chore").map((target) => target.issue))];
  const [rows, starts, heads] = await Promise.all([
    db.query<{ id: string | number; kind: string; issue: number; state: "needs_yes" | "waiting" | "held" | "starting"; after_issue: number | null; after_met: boolean | null; after_pull: string | number | null; reason: string | null; room_confirm: string | null; requeued_from: string | number | null; place: string | number | null }>(
      // The same place and `after` as the Queue page (plan-standing.ts `PLACE`, `afterMet`), read for these targets only.
      `select q.id, q.kind, q.issue, q.state, q.after_issue, q.reason, q.room_confirm, q.requeued_from, ${afterMet("q")} as after_met, ` +
        "(select min(p.number) from console.github_items p where q.after_issue is not null and p.is_pull and p.state = 'open' and p.closes @> to_jsonb(array[q.after_issue])) as after_pull, " +
        `${PLACE} as place from console.agent_queue q where q.state in ('needs_yes', 'waiting', 'held', 'starting') and q.kind = any($1::text[]) and q.issue = any($2::int[]) order by q.id`,
      [kinds, issues],
    ),
    db.query<{
      id: string | number;
      kind: string;
      issue: number;
      account_label: string;
      account_github_id: string | number;
      created_at: Stamp;
      released_at: Stamp | null;
      holds: boolean;
      queue_row: string | number | null;
      limit_until: Stamp | null;
      session: string | null;
      session_started_at: Stamp | null;
      last_seen_at: Stamp | null;
      session_state: string | null;
      note: string | null;
      has_pull: boolean;
    }>(
      // The newest start of each target, with its newest session as the running count reads it (session-ties.ts `SESSION_OF`).
      `with running as (${RUNNING_STARTS}) ` +
        "select distinct on (s.kind, s.issue) s.id, s.kind, s.issue, s.account_label, s.account_github_id, s.created_at, s.released_at, " +
        "exists (select 1 from running r where r.id = s.id) as holds, (select max(q.id) from console.agent_queue q where q.start_id = s.id) as queue_row, l.until as limit_until, " +
        "g.id as session, g.started_at as session_started_at, g.last_seen_at, g.state as session_state, g.note, " +
        "(s.kind = 'build' and (exists (select 1 from console.github_pulls d where g.branch is not null and d.head_ref = g.branch) " +
        "or exists (select 1 from console.github_items p where p.is_pull and p.closes @> to_jsonb(array[s.issue]) and p.created_at >= s.created_at))) as has_pull " +
        "from console.agent_starts s left join console.account_limits l on l.github_id = s.account_github_id and l.label = s.account_label " +
        `left join lateral (select g.* from console.agent_sessions g where ${SESSION_OF} order by g.last_seen_at desc, g.started_at desc, g.id desc limit 1) g on true ` +
        "where s.outcome = 'started' and s.kind = any($3::text[]) and s.issue = any($4::int[]) and s.created_at >= $5 order by s.kind, s.issue, s.id desc",
      [...runningCutoffs(now), kinds, issues, new Date(now.getTime() - READ_DAYS * 86_400_000)],
    ),
    chores.length ? db.query<{ number: number; head_seen_at: Stamp | null }>("select number, head_seen_at from console.github_pulls where number = any($1::int[])", [chores]) : { rows: [] },
  ]);
  // The oldest open row, as a second press is handed it (queue.ts `enter`).
  const rowOf = new Map<string, (typeof rows.rows)[number]>();
  for (const row of rows.rows) if (!rowOf.has(keyOf(row.kind, row.issue))) rowOf.set(keyOf(row.kind, row.issue), row);
  const startOf = new Map(starts.rows.map((row) => [keyOf(row.kind, row.issue), row]));
  const headOf = new Map(heads.rows.map((row) => [row.number, row.head_seen_at === null ? null : date(row.head_seen_at)]));
  const untaken = starts.rows.some((row) => row.session === null && row.released_at === null && !isLive(date(row.created_at), now));
  const known = untaken ? await accounts() : [];
  for (const target of targets) {
    const row = rowOf.get(keyOf(target.kind, target.issue));
    const start = startOf.get(keyOf(target.kind, target.issue));
    const account = start ? known.find((one) => one.githubId === Number(start.account_github_id) && one.label === start.account_label) : undefined;
    const facts: PressFacts = {
      row: row
        ? { id: Number(row.id), kind: row.kind, state: row.state, place: num(row.place), after: row.after_issue, afterMet: row.after_met !== false, afterPull: num(row.after_pull), reason: row.reason, roomConfirm: row.state === "waiting" ? row.room_confirm : null, requeuedFrom: num(row.requeued_from) }
        : null,
      start: start
        ? {
            id: Number(start.id),
            kind: start.kind,
            account: start.account_label,
            sentAt: date(start.created_at),
            released: start.released_at !== null,
            holdsSlot: start.holds,
            row: num(start.queue_row),
            accountWhy: account ? accountWhy(account, now) : null,
            goesBack: account ? requeues(account, now, date(start.created_at)) : false,
            limitUntil: start.limit_until === null ? null : date(start.limit_until),
            session: start.session !== null && start.last_seen_at !== null ? { id: start.session, startedAt: date(start.session_started_at ?? start.last_seen_at), lastSeenAt: date(start.last_seen_at), state: start.session_state, note: start.note } : null,
            pull: start.has_pull,
          }
        : null,
      headSeenAt: target.kind === "chore" ? (headOf.get(target.issue) ?? null) : null,
    };
    const press = pressNow(facts, now, clock);
    if (press) said.set(target.issue, press);
  }
  return said;
}
