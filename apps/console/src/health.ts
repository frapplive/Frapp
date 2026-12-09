/**
 * Health › Agents (#7183): one row per connected Claude account, with its one
 * state in the glossary's words (facts.ts `accountState`), where that fact
 * came from, its starts this hour, the starts waiting on it in the queue and
 * the starts lost to it this week. Every word the tab shows is written here,
 * so the page types none.
 *
 * "Out of usage" is what an agent reported with `limit_hit`, what a person
 * entered, or, for an account signed in to the machine's Claude CLI, its own
 * usage meter reading near full (meter.ts); "Not picking up" is a start that
 * went untaken (starts.ts `silentSince`). The source line says which.
 */

import type { Db } from "./db.js";
import { ACCOUNT_WORD, accountState, type AccountState } from "./facts.js";
import type { QueueRow } from "./queue.js";
import type { MeterLimit } from "./claude-cli.js";
import { DEFAULT_METER_STOPS, METER_STOPS_KEY, meterStopsOf, type MeterStops } from "./settings.js";
import { accountNeeds, ACCOUNTS_PATH, METER_FRESH_MINUTES, atWords, NEVER_PICKED_UP, nextTest, nextTestWords, STARTS_AN_HOUR, type Account } from "./starts.js";
import type { AgentsData, LineAction, StatusSymbol } from "../web/routes.js";
import { plural } from "./http/text.js";

/** How far back "lost to it" counts. */
export const LOST_DAYS = 7;

/** The symbol each state draws: green when an agent can start in it, amber when it waits on time or a look, red when its person must act. */
export const ACCOUNT_SYMBOL: Record<AccountState["state"], StatusSymbol> = { ready: "ok", out_of_usage: "wt", not_picking_up: "wt", needs_setup: "bad" };

/** "Out of usage until December 8 at 3:00 PM": the state's word with its time, the one line a row leads with. */
export function stateWords(state: AccountState): string {
  if (state.state === "out_of_usage") return `${ACCOUNT_WORD.out_of_usage} until ${atWords(state.until)}`;
  if (state.state === "not_picking_up") return `${ACCOUNT_WORD.not_picking_up} since ${atWords(state.since)}`;
  return ACCOUNT_WORD[state.state];
}

/** What the console was told about an account's usage limit (console.account_limits). */
export interface LimitSaid {
  hitAt: Date;
  by: string;
  byAgent: boolean;
}

/** Where the state came from, in words: an agent's report, a person's entry, or a start that was never picked up. Null for Ready. */
export function sourceWords(state: AccountState, limit: LimitSaid | null): string | null {
  if (state.state === "out_of_usage") {
    if (state.meter) return "Its usage meter is near full";
    if (!limit) return null;
    return limit.byAgent ? `Reported by an agent in ${limit.by} on ${atWords(limit.hitAt)}` : `Entered by ${limit.by} on ${atWords(limit.hitAt)}`;
  }
  if (state.state === "not_picking_up") return `A start made on ${atWords(state.since)} was never picked up, and nothing from the account has checked in since`;
  return null;
}

/**
 * Where an account's own person puts it right. An older saved prompt goes to Starting agents, which holds the prompt to
 * copy, the link to Claude's tasks and the test start together; not picking up goes there too, for its test start.
 */
function fixOf(state: AccountState, needs: ReturnType<typeof accountNeeds>): LineAction | null {
  if (needs) return needs.kind === "prompt" ? { label: "Set up", href: ACCOUNTS_PATH, outside: false } : { label: "Set up", href: needs.fix.href, outside: needs.fix.outside };
  return state.state === "not_picking_up" ? { label: "Starting agents", href: ACCOUNTS_PATH, outside: false } : null;
}


/**
 * The tab's rows from what starting already reads (starts.ts `accounts`), the line (queue.ts), and what `accountFacts`
 * read: in the accounts' own order.
 */
export function agentsData(accounts: readonly Account[], line: readonly QueueRow[], facts: AccountFacts, now: Date, viewer: number | null = null, cliInstalled = false): AgentsData {
  return {
    accounts: accounts.map((account) => {
      const state = accountState(account, now);
      const key = `${account.githubId}\n${account.label}`;
      const needs = state.state === "needs_setup" ? accountNeeds(account) : null;
      // The fix is only offered to the account's own person: the pages it leads to act on the reader's own account by its
      // name, and two people may use the same name. Not picking up is put right on Starting agents, with a test start.
      const mine = viewer !== null && account.githubId === viewer;
      const setup = mine ? fixOf(state, needs) : null;
      const waiting = line.filter((row) => row.accountGithubId === account.githubId && row.account === account.label && row.state === "waiting").length;
      const lost = facts.lost.get(key) ?? 0;
      const next = nextTestWords(nextTest(account), now);
      const meter = meterOf(facts.meters?.get(key) ?? null, now, facts.stops);
      return {
        label: account.label,
        person: account.login,
        state: state.state,
        symbol: ACCOUNT_SYMBOL[state.state],
        word: stateWords(state),
        source: sourceWords(state, facts.limits.get(key) ?? null),
        reason: needs?.words ?? null,
        setup,
        hour: `${account.startedLastHour} of ${STARTS_AN_HOUR}`,
        hourWords: "Starts this hour",
        nextTest: state.state === "out_of_usage" ? null : next || null,
        waiting: waiting ? plural(waiting, "start waits on it in the queue", "starts wait on it in the queue") : null,
        lost: lost ? `${plural(lost, "start", "starts")} lost to it in the last ${LOST_DAYS} days: never picked up` : null,
        meter,
        // Connecting acts on a sign-in kept for its own person (#7467): only they are offered it, and only where the machine has the CLI.
        connect: mine && cliInstalled && meter.state !== "on" ? (meter.state === "none" ? "connect" : "reconnect") : null,
        disconnect: mine && cliInstalled && meter.state !== "none",
      };
    }),
  };
}

/** An account's last meter reading (meter.ts), as the row draws it. */
export interface MeterSaid {
  readAt: Date;
  limits: readonly MeterLimit[];
}

/**
 * The row's two meters: the 5-hour window and the week, each with where new starts stop (meter.ts). "on" while the
 * reading is fresh enough for starting to trust it (starts.ts METER_FRESH_MINUTES); "stale" when the reader has stopped
 * hearing from the account, which is its sign-in ending or the meter refusing; "none" when it was never connected.
 */
export function meterOf(said: MeterSaid | null, now: Date, stops: MeterStops = DEFAULT_METER_STOPS): AgentsData["accounts"][number]["meter"] {
  const state = !said ? "none" : now.getTime() - said.readAt.getTime() <= METER_FRESH_MINUTES * 60_000 ? "on" : "stale";
  const window = (kind: string, name: string, stop: number) => {
    const one = state === "on" ? said?.limits.find((limit) => limit.kind === kind) : undefined;
    // A reset the page cannot read as a time is left out: drawing it would throw (Intl) and take the whole tab down.
    const resetsAt = one?.resetsAt && Number.isFinite(Date.parse(one.resetsAt)) ? one.resetsAt : null;
    // Down, never up: 84.6% is below an 85% stop line, and starting still sends agents there (meter.ts compares the exact value).
    return { name, percent: one ? Math.floor(one.percent) : null, resetsAt, stop };
  };
  return { state, windows: [window("session", "5 h", stops.session), window("weekly_all", "Week", stops.weekly)] };
}

export interface AccountFacts {
  /** Where new starts stop on the meter (settings.ts `meterStops`); the defaults where the caller read none. */
  stops?: MeterStops;
  /** Each account's last meter reading, by `githubId\nlabel` (#7467); absent where the caller read none. */
  meters?: ReadonlyMap<string, MeterSaid>;
  /** What the console was last told about each account's usage limit, by `githubId\nlabel`. */
  limits: ReadonlyMap<string, LimitSaid>;
  /** Starts given back as never picked up in the last LOST_DAYS days, by `githubId\nlabel`. */
  lost: ReadonlyMap<string, number>;
}

/** The facts the tab adds to starting's own read, in one query: each account's limit report, its lost starts this week and its last meter reading, and the meter's stop lines. */
export async function accountFacts(db: Db, now: Date): Promise<AccountFacts> {
  const { rows } = await db.query<{ kind: "l" | "s" | "m" | "c"; github_id: string | number; label: string; hit_at: Date | null; by: string | null; by_agent: boolean | null; lost: string | number | null; limits: unknown }>(
    "select 'l' as kind, github_id, label, hit_at, set_by_login as by, by_agent, null::bigint as lost, null::jsonb as limits from console.account_limits " +
      "union all " +
      "select 's', account_github_id, account_label, null, null, null, count(*), null from console.agent_starts where reason = $1 and created_at > $2 group by account_github_id, account_label " +
      "union all " +
      "select 'm', github_id, label, read_at, null, null, null, limits from console.account_meters " +
      "union all " +
      "select 'c', 0, key, null, null, null, null, value from console.settings where key = $3",
    [NEVER_PICKED_UP, new Date(now.getTime() - LOST_DAYS * 86_400_000), METER_STOPS_KEY],
  );
  const limits = new Map<string, LimitSaid>();
  const lost = new Map<string, number>();
  const meters = new Map<string, MeterSaid>();
  let stops: MeterStops = { ...DEFAULT_METER_STOPS };
  for (const row of rows) {
    if (row.kind === "c") stops = meterStopsOf(row.limits);
    const key = `${Number(row.github_id)}\n${row.label}`;
    if (row.kind === "l" && row.hit_at) limits.set(key, { hitAt: new Date(row.hit_at), by: row.by ?? "", byAgent: Boolean(row.by_agent) });
    if (row.kind === "s") lost.set(key, Number(row.lost));
    if (row.kind === "m" && row.hit_at) meters.set(key, { readAt: new Date(row.hit_at), limits: Array.isArray(row.limits) ? (row.limits as MeterLimit[]) : [] });
  }
  return { limits, lost, meters, stops };
}
