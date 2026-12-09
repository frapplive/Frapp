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
import { accountNeeds, ACCOUNTS_PATH, atWords, NEVER_PICKED_UP, nextTest, nextTestWords, STARTS_AN_HOUR, type Account } from "./starts.js";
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
export function agentsData(accounts: readonly Account[], line: readonly QueueRow[], facts: AccountFacts, now: Date, viewer: number | null = null): AgentsData {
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
        resetsAt: state.state === "out_of_usage" ? state.until.toISOString() : null,
        resetLead: "Comes back in",
        nextTest: state.state === "out_of_usage" ? null : next || null,
        waiting: waiting ? plural(waiting, "start waits on it in the queue", "starts wait on it in the queue") : null,
        lost: lost ? `${plural(lost, "start", "starts")} lost to it in the last ${LOST_DAYS} days: never picked up` : null,
      };
    }),
  };
}

export interface AccountFacts {
  /** What the console was last told about each account's usage limit, by `githubId\nlabel`. */
  limits: ReadonlyMap<string, LimitSaid>;
  /** Starts given back as never picked up in the last LOST_DAYS days, by `githubId\nlabel`. */
  lost: ReadonlyMap<string, number>;
}

/** The two facts the tab adds to starting's own read, in one query: each account's limit report and its lost starts this week. */
export async function accountFacts(db: Db, now: Date): Promise<AccountFacts> {
  const { rows } = await db.query<{ kind: "l" | "s"; github_id: string | number; label: string; hit_at: Date | null; by: string | null; by_agent: boolean | null; lost: string | number | null }>(
    "select 'l' as kind, github_id, label, hit_at, set_by_login as by, by_agent, null::bigint as lost from console.account_limits " +
      "union all " +
      "select 's', account_github_id, account_label, null, null, null, count(*) from console.agent_starts where reason = $1 and created_at > $2 group by account_github_id, account_label",
    [NEVER_PICKED_UP, new Date(now.getTime() - LOST_DAYS * 86_400_000)],
  );
  const limits = new Map<string, LimitSaid>();
  const lost = new Map<string, number>();
  for (const row of rows) {
    const key = `${Number(row.github_id)}\n${row.label}`;
    if (row.kind === "l" && row.hit_at) limits.set(key, { hitAt: new Date(row.hit_at), by: row.by ?? "", byAgent: Boolean(row.by_agent) });
    if (row.kind === "s") lost.set(key, Number(row.lost));
  }
  return { limits, lost };
}
