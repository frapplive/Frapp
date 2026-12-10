/**
 * Health › Agents (#7183): one row per connected Claude account, with its one
 * state in the glossary's words (facts.ts `accountState`), where that fact
 * came from, the agents running in it, its room in the 5-hour window (pacing.ts),
 * the starts waiting on it in the queue and the starts lost to it this week. Every word the tab shows is written here,
 * so the page types none.
 *
 * "Out of usage" is what an agent reported with `limit_hit`, what a person
 * entered, or, for an account signed in to the machine's Claude CLI, its own
 * usage meter reading near full (meter.ts); "Not picking up" is a start that
 * went untaken (starts.ts `silentSince`). The row's hover says which.
 */

import type { Db } from "./db.js";
import { ACCOUNT_WORD, accountState, type AccountState } from "./facts.js";
import type { QueueRow } from "./queue.js";
import type { MeterLimit } from "./claude-cli.js";
import { DEFAULT_METER_STOPS, METER_STOPS_KEY, meterStopsOf, type MeterStops } from "./settings.js";
import { accountNeeds, ACCOUNTS_PATH, METER_FRESH_MINUTES, atWords, NEVER_PICKED_UP, nextTest, nextTestWords, type Account } from "./starts.js";
import { WORK_PATH, type AgentsData, type StatusSymbol } from "../web/routes.js";
import { plural } from "./http/text.js";
import { hasRoom, nextRoom, paceKey, roomFor, soonWords, type Pacing } from "./pacing.js";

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

/** Where an account's own person puts a setup step right. An older saved prompt goes to Starting agents, which holds the prompt to copy. */
function setupOf(needs: NonNullable<ReturnType<typeof accountNeeds>>): AgentsData["accounts"][number]["action"] {
  return needs.kind === "prompt" ? { kind: "setup", label: "Set up", href: ACCOUNTS_PATH, outside: false } : { kind: "setup", label: "Set up", href: needs.fix.href, outside: needs.fix.outside };
}

/** How long ago a reading was taken: "4 min ago", "3 h ago", "2 days ago". */
export function agoWords(then: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - then.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.floor(hours / 24)} days ago`;
}

/**
 * A model id as people say it (#7129): "claude-opus-5-5" is "Opus 5.5", "claude-sonnet-4-20250514" is "Sonnet 4";
 * a dated id and a "[1m]" tail read the same. Anything else is shown as sent.
 */
export function modelWords(model: string): string {
  const named = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[\w+\])?$/.exec(model);
  if (!named) return model;
  return `${named[1]!.charAt(0).toUpperCase()}${named[1]!.slice(1)} ${named[2]}${named[3] === undefined ? "" : `.${named[3]}`}`;
}

/**
 * The row's one line (#7467 step 3, drawn on the liveness page and picked by Paul 2026-12-09 "Build as drawn"). A
 * connected account is judged by its meter: Full until its reset, with the starts paused there; Sign-in ended when the
 * reader no longer hears from it. Starts not taken is three untaken starts while its meter has room (starts.ts
 * `SILENT_SINCE`); an account with no meter connected still says so, with when it last took a start.
 */
export function rowWords(state: AccountState, meter: AgentsData["accounts"][number]["meter"], paused: number, now: Date, room: string | null = null): string {
  if (state.state === "needs_setup") return stateWords(state);
  if (meter.state === "stale") return meter.readAt ? `Sign-in ended · read ${agoWords(new Date(meter.readAt), now)}` : "Usage not read yet";
  if (state.state === "out_of_usage") return `Full until ${atWords(state.until)}${paused ? ` · ${paused} paused` : ""}`;
  if (state.state === "not_picking_up") return meter.state === "on" ? "Starts not taken" : `Usage not connected · no start taken since ${atWords(state.since)}`;
  return meter.state === "none" ? "Usage not connected" : (room ?? "Ready");
}

/**
 * What the row says of its room under the 5-hour line (pacing.ts; the pacing page, picked as drawn 2026-12-09): "No room
 * for another · next room about 2:40 PM", "Room: its window resets in 8 min" when only the reset makes room, or
 * "Room for 2 more builds". Null without a fresh reading, or when the owner turned pacing off.
 */
export function roomWords(pacing: Pacing | undefined, key: string, now: Date): string | null {
  const pace = pacing?.keepRoom ? pacing.paces.get(key) : undefined;
  if (!pacing || !pace) return null;
  const stop = pacing.stops.session;
  // A plan is the smallest start: with no room for one, nothing goes there.
  if (!hasRoom(pace, "plan", pacing.expected, stop, now)) {
    const next = nextRoom(pace, "plan", pacing.expected, stop, now);
    return `No room for another${next ? ` · next room about ${soonWords(next, now)}` : ""}`;
  }
  const builds = roomFor(pace, "build", pacing.expected, stop, now);
  if (builds === 0) return "Room for plans and fixes";
  // The window is nearly over: it resets before a build would finish, so what a build uses lands mostly in the next one, and a
  // count of builds here would be one the window cannot hold.
  if (pace.resetsAt && (pace.resetsAt.getTime() - now.getTime() < pacing.expected.build.minutes * 60_000 || pace.used + pace.needed + pacing.expected.build.use > stop))
    return `Room: its window resets in ${Math.max(1, Math.round((pace.resetsAt.getTime() - now.getTime()) / 60_000))} min`;
  return builds === Infinity ? "Ready" : `Room for ${plural(builds, "more build", "more builds")}`;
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
      // Every press is only offered to the account's own person: the pages and starts it leads to act on the reader's
      // own account by its name, and two people may use the same name.
      const mine = viewer !== null && account.githubId === viewer;
      const waiting = line.filter((row) => row.accountGithubId === account.githubId && row.account === account.label && row.state === "waiting").length;
      const lost = facts.lost.get(key) ?? 0;
      const next = nextTestWords(nextTest(account), now);
      const pace = facts.pacing?.keepRoom ? facts.pacing.paces.get(paceKey(account.githubId, account.label)) : undefined;
      // Only an account starts can go to is paced on its row: one out of usage or needing its person draws no room.
      const meter = meterOf(facts.meters?.get(key) ?? null, now, facts.stops, pace?.needed ?? 0, pace !== undefined && state.state === "ready");
      const paused = facts.paused?.get(key) ?? 0;
      const model = facts.models?.get(key) ?? null;
      const word = rowWords(state, meter, paused, now, roomWords(facts.pacing, paceKey(account.githubId, account.label), now));
      const running = facts.running?.get(key) ?? 0;
      // Connecting acts on a sign-in kept for its own person (#7467): only they are offered it, and only where the machine has the CLI.
      const signIn = mine && cliInstalled;
      // One action, only when something needs a press: a setup step first, then the usage sign-in, then a test for starts not taken.
      const action: AgentsData["accounts"][number]["action"] = !mine
        ? null
        : needs
          ? setupOf(needs)
          : signIn && meter.state === "stale"
            ? { kind: "reconnect" }
            : signIn && meter.state === "none"
              ? { kind: "connect" }
              : state.state === "not_picking_up"
                ? { kind: "test" }
                : null;
      const about = [
        word,
        needs?.words,
        sourceWords(state, facts.limits.get(key) ?? null),
        meter.readAt ? `Usage read ${agoWords(new Date(meter.readAt), now)}` : null,
        // An account with a deep task (#7010) says what each of its two tasks runs on.
        account.deep
          ? `Standard agents run on ${facts.tasks?.get(taskKey(account.githubId, account.label, "standard")) ?? model ?? "a model not reported yet"}; deep ones on ${facts.tasks?.get(taskKey(account.githubId, account.label, "deep")) ?? "a model not reported yet"}`
          : model
            ? `Its agents run on ${model}`
            : null,
        state.state === "out_of_usage" ? null : next || null,
        lost ? `${plural(lost, "start", "starts")} lost to it in the last ${LOST_DAYS} days: never picked up` : null,
      ]
        .filter(Boolean)
        .join(". ");
      return {
        label: account.label,
        person: account.login,
        state: state.state,
        symbol: ACCOUNT_SYMBOL[state.state],
        word,
        about,
        reason: needs?.words ?? null,
        running: plural(running, "agent", "agents"),
        model,
        meter,
        action,
        menu: {
          test: mine,
          // The usage sign-in is in ⋯ whenever it is not the row's own action (a setup step can take that place).
          connect: signIn && meter.state === "none" && action?.kind !== "connect",
          reconnect: signIn && meter.state !== "none" && action?.kind !== "reconnect",
          disconnect: signIn && meter.state !== "none",
          history: meter.state !== "none",
          starting: mine ? ACCOUNTS_PATH : null,
          waiting: waiting ? { words: `${plural(waiting, "start", "starts")} waiting in line`, href: WORK_PATH } : null,
        },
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
 * hearing from the account, which is its sign-in ending or the meter refusing: its last reading is still drawn, with its
 * age; "none" when it was never connected.
 */
export function meterOf(said: MeterSaid | null, now: Date, stops: MeterStops = DEFAULT_METER_STOPS, needed = 0, paced = false): AgentsData["accounts"][number]["meter"] {
  const state = !said ? "none" : now.getTime() - said.readAt.getTime() <= METER_FRESH_MINUTES * 60_000 ? "on" : "stale";
  const window = (kind: string, name: string, stop: number) => {
    const one = said?.limits.find((limit) => limit.kind === kind);
    // A reset the page cannot read as a time is left out: drawing it would throw (Intl) and take the whole tab down.
    const reset = one?.resetsAt && Number.isFinite(Date.parse(one.resetsAt)) ? one.resetsAt : null;
    // A reset already past says nothing about now: the window has started over, so a stale reading does not draw it.
    const resetsAt = reset && Date.parse(reset) > now.getTime() ? reset : null;
    // Down, never up: 94.6% is below a 95% stop line, and starting still sends agents there (meter.ts compares the exact value).
    const percent = one ? Math.floor(one.percent) : null;
    // A 5-hour window with no reset time has no use in it since it last reset: it is not running.
    // On a paced 5-hour window (pacing.ts): what its running agents still need before it resets, drawn striped after what
    // is used, and the room left for more up to the stop line.
    const pacedHere = paced && kind === "session" && percent !== null && state === "on";
    const need = pacedHere && percent !== null ? Math.max(0, Math.min(100 - percent, needed)) : 0;
    const room = pacedHere && percent !== null ? Math.max(0, stop - percent - need) : 0;
    return { name, percent, resetsAt, running: one ? Boolean(one.resetsAt) || one.percent > 0 : false, stop, needed: need, room };
  };
  // A sign-in whose first reading never came is kept with a reading at time 0 (meter-connect-http.ts): never read.
  return { state, readAt: said && said.readAt.getTime() > 0 ? said.readAt.toISOString() : null, windows: [window("session", "5-hour", stops.session), window("weekly_all", "Week", stops.weekly)] };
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
  /** Running starts paused at the account's usage limit (queue.ts `runningStarts`), by `githubId\nlabel`. */
  paused?: ReadonlyMap<string, number>;
  /** The model its newest agent said it runs on, as people say it (#7129), by `githubId\nlabel`. */
  models?: ReadonlyMap<string, string>;
  /** The same per task (#7010), by `taskKey`: read so an account with a deep task says what each runs on. */
  tasks?: ReadonlyMap<string, string>;
  /** Agents running in it now, paused ones too (queue.ts `runningStarts`), by `githubId\nlabel`. */
  running?: ReadonlyMap<string, number>;
  /** Each account's 5-hour pace (pacing.ts `readPacing`); absent where the caller read none. */
  pacing?: Pacing;
}

/** How far back an agent's word on its model counts for its account's row. */
export const MODEL_DAYS = 3;

/**
 * What each of an account's tasks runs on (#7010), as its agents said it on check_in: the newest model a session a
 * start of that task became (the session that read its steps) reported, within MODEL_DAYS, as people say it. By
 * `githubId\nlabel\ndepth`; a task none of whose agents said is absent.
 */
const TASK_MODELS =
  "select distinct on (s.account_github_id, s.account_label, s.depth) s.depth, s.account_github_id as github_id, s.account_label as label, g.model " +
  "from console.agent_starts s join console.agent_sessions g on g.id = s.bound_session where g.model is not null and g.checked_in_at > $1 " +
  "order by s.account_github_id, s.account_label, s.depth, g.checked_in_at desc";
export async function taskModels(db: Db, now: Date): Promise<Map<string, string>> {
  const { rows } = await db.query<{ github_id: string | number; label: string; depth: string; model: string }>(TASK_MODELS, [new Date(now.getTime() - MODEL_DAYS * 86_400_000)]);
  return new Map(rows.map((row) => [taskKey(Number(row.github_id), row.label, row.depth), modelWords(row.model)]));
}
/** The key `taskModels` reads by. */
export const taskKey = (githubId: number, label: string, depth: string) => `${githubId}\n${label}\n${depth}`;

/**
 * The facts the tab adds to starting's own read, in two queries read side by side: each account's limit report, its
 * lost starts this week, its last meter reading and the meter's stop lines in one; the model its agents said in the other.
 */
export async function accountFacts(db: Db, now: Date): Promise<AccountFacts> {
  const [{ rows }, { rows: models_ }] = await Promise.all([
    db.query<{ kind: "l" | "s" | "m" | "c"; github_id: string | number; label: string; hit_at: Date | null; by: string | null; by_agent: boolean | null; lost: string | number | null; limits: unknown }>(
    "select 'l' as kind, github_id, label, hit_at, set_by_login as by, by_agent, null::bigint as lost, null::jsonb as limits from console.account_limits " +
      "union all " +
      "select 's', account_github_id, account_label, null, null, null, count(*), null from console.agent_starts where reason = $1 and created_at > $2 group by account_github_id, account_label " +
      "union all " +
      "select 'm', github_id, label, read_at, null, null, null, limits from console.account_meters " +
      "union all " +
      "select 'c', 0, key, null, null, null, null, value from console.settings where key = $3",
    [NEVER_PICKED_UP, new Date(now.getTime() - LOST_DAYS * 86_400_000), METER_STOPS_KEY],
    ),
    // The newest model an agent of each account said, within MODEL_DAYS (#7129), and of each of its tasks (#7010), in one read.
    db.query<{ depth: string | null; github_id: string | number; label: string; model: string }>(
      "(select distinct on (k.github_id, k.label) null::text as depth, k.github_id, k.label, g.model from console.agent_sessions g join console.agent_connections k on k.id = g.connection_id " +
        "where g.model is not null and g.checked_in_at > $1 order by k.github_id, k.label, g.checked_in_at desc) " +
        `union all (${TASK_MODELS})`,
      [new Date(now.getTime() - MODEL_DAYS * 86_400_000)],
    ),
  ]);
  const said = models_.filter((row) => row.depth === null);
  const tasks = new Map(models_.flatMap((row) => (row.depth === null ? [] : [[taskKey(Number(row.github_id), row.label, row.depth), modelWords(row.model)] as const])));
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
  const models = new Map(said.map((row) => [`${Number(row.github_id)}\n${row.label}`, modelWords(row.model)]));
  return { limits, lost, meters, stops, models, tasks };
}
