/**
 * Saved state (#7177): each issue's and pull request's state, worked out
 * when something about it changes and kept in `console.item_now`, and each
 * person's sidebar, kept in `console.sidebar_now`. A page or a tool then
 * reads a row instead of working the state out again from tens of queries.
 *
 * Nothing here decides a state. Every value is what facts.ts says (`stateOf`,
 * `pullNow`, `openPullState`) and what stalls.ts's Stuck list says
 * (`stuckFixes`), written down. A reader that cannot trust the rows (the
 * first refresh has not landed, or the last one failed) works it out on read
 * as before, so a page is never wrong because of these tables, and never
 * fails because of them.
 *
 * When the rows are written: after every change announced in this process
 * (changes.ts `onAnnounce`, the one place every change passes), and on a
 * minute's tick for rows whose state the clock alone can change (`stale_at`).
 * A refresh works out every row and writes only the ones that changed, so a
 * check-in on one issue rewrites that issue's rows alone.
 */

import type { Area, Change } from "./changes.js";
import type { Db } from "./db.js";
import { jobOf, LIVE_MINUTES, openPullState, PULL_SYMBOL, pullNow, pullStateOf, STATE_SYMBOL, stateOf, type Label, type PullNow, type StuckFix, type Symbol, type WorkState } from "./facts.js";
import type { Person } from "./home.js";
import { stuckFixes } from "./stalls.js";
import { detached } from "./timing.js";
import { FACT_COLUMNS, factsOf, type FactRecord } from "./work.js";

/** How long a closed issue or pull request keeps its row after the copy last changed it. */
const CLOSED_KEPT_MS = 86_400_000;

/** One saved row. */
export interface ItemNow {
  number: number;
  isPull: boolean;
  state: WorkState | PullNow;
  symbol: Symbol;
  stuckFix: StuckFix | null;
  reasons: string[];
  /** The earliest moment the clock alone could change it; null when only an event can. */
  staleAt: Date | null;
}

interface ItemRecord extends FactRecord {
  number: number;
  is_pull: boolean;
  title: string;
  state: string;
  state_reason: string | null;
  labels: Label[];
  draft: boolean;
  closes: number[];
  merged_at: Date | string | null;
}

/** Every row as facts.ts and the Stuck list say it now: open issues and pull requests, and closed ones changed in the last day. */
export async function itemsNow(db: Db, now: Date): Promise<ItemNow[]> {
  const [{ rows }, fixes] = await Promise.all([
    db.query<ItemRecord>(
      `select i.number, i.is_pull, i.title, i.state, i.state_reason, i.labels, i.draft, i.closes, i.merged_at, ${FACT_COLUMNS} ` +
        "from console.github_items i left join console.github_pulls p on p.number = i.number where i.state = 'open' or i.updated_at > $1",
      [new Date(now.getTime() - CLOSED_KEPT_MS)],
    ),
    stuckFixes(db, now),
  ]);
  return rows.map((row): ItemNow => {
    const stuckFix = fixes.get(row.number) ?? null;
    if (!row.is_pull) {
      const state = stateOf(row);
      return { number: row.number, isPull: false, state, symbol: STATE_SYMBOL[state], stuckFix, reasons: [], staleAt: null };
    }
    const state = pullStateOf(row);
    const facts = factsOf(row);
    const stands = pullNow({ state, facts });
    const open = state === "open" || state === "draft";
    const symbol = open
      ? openPullState({ number: row.number, title: row.title, state, closes: row.closes, mergedAt: null, headRef: row.head_ref, facts }).symbol
      : PULL_SYMBOL[state];
    // One that needs a fix but is not stuck has someone on it now; it turns stuck once they have been gone the live time, with no event.
    const staleAt = jobOf({ number: row.number, state, facts }) && !stuckFix ? new Date(now.getTime() + LIVE_MINUTES * 60_000) : null;
    return { number: row.number, isPull: true, state: stands.state, symbol, stuckFix, reasons: stands.reasons, staleAt };
  });
}

interface SavedRecord {
  number: number;
  is_pull: boolean;
  state: string;
  symbol: string;
  stuck_fix: string | null;
  reasons: string[];
  stale_at: Date | string | null;
}

/** What a reader sees of a row; `stale_at` moving alone is not a change. */
const sameAs = (saved: SavedRecord, item: ItemNow) =>
  saved.is_pull === item.isPull &&
  saved.state === item.state &&
  saved.symbol === item.symbol &&
  saved.stuck_fix === item.stuckFix &&
  JSON.stringify(saved.reasons) === JSON.stringify(item.reasons) &&
  (saved.stale_at === null) === (item.staleAt === null);

/**
 * Works every row out again and writes the ones that changed: a new or
 * different state, or a `stale_at` that has passed. Rows that left the set
 * (closed more than a day ago) are removed. Returns the numbers written.
 */
export async function refreshItems(db: Db, now: Date): Promise<number[]> {
  const [items, { rows: saved }] = await Promise.all([
    itemsNow(db, now),
    db.query<SavedRecord>("select number, is_pull, state, symbol, stuck_fix, reasons, stale_at from console.item_now"),
  ]);
  const before = new Map(saved.map((row) => [row.number, row]));
  const changed = items.filter((item) => {
    const was = before.get(item.number);
    return !was || !sameAs(was, item) || (was.stale_at !== null && new Date(was.stale_at).getTime() <= now.getTime());
  });
  const kept = new Set(items.map((item) => item.number));
  const gone = saved.filter((row) => !kept.has(row.number)).map((row) => row.number);
  if (changed.length) {
    const rows = changed.map((item) => ({
      number: item.number,
      is_pull: item.isPull,
      state: item.state,
      symbol: item.symbol,
      stuck_fix: item.stuckFix,
      reasons: item.reasons,
      stale_at: item.staleAt?.toISOString() ?? null,
    }));
    await db.query(
      "insert into console.item_now (number, is_pull, state, symbol, stuck_fix, reasons, stale_at, computed_at) " +
        "select x.number, x.is_pull, x.state, x.symbol, x.stuck_fix, x.reasons, x.stale_at, $2 " +
        "from jsonb_to_recordset($1::jsonb) as x(number integer, is_pull boolean, state text, symbol text, stuck_fix text, reasons jsonb, stale_at timestamptz) " +
        "on conflict (number) do update set is_pull = excluded.is_pull, state = excluded.state, symbol = excluded.symbol, stuck_fix = excluded.stuck_fix, " +
        "reasons = excluded.reasons, stale_at = excluded.stale_at, computed_at = excluded.computed_at, " +
        // The version counts changes a reader sees, not a `stale_at` written again.
        "version = console.item_now.version + case when (console.item_now.state, console.item_now.symbol, console.item_now.stuck_fix, console.item_now.reasons) " +
        "is not distinct from (excluded.state, excluded.symbol, excluded.stuck_fix, excluded.reasons) then 0 else 1 end",
      [JSON.stringify(rows), now],
    );
  }
  if (gone.length) await db.query("delete from console.item_now where number = any($1::int[])", [gone]);
  return [...changed.map((item) => item.number), ...gone];
}

/** How many open pull requests are ready to merge, from the saved rows (facts.ts `isReadyToMerge`). */
export async function readyToMergeSaved(db: Db): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>("select count(*) as n from console.item_now where is_pull and state = 'ready_to_merge'");
  return Number(rows[0]?.n ?? 0);
}

/** One stuck thing as the Roadmap counts it: a claim, or a pull request with the issues it closes. */
export type StuckSaved = { kind: "claim"; number: number } | { kind: "pull"; number: number; closes: readonly number[] };

/** Everything stuck now, from the saved rows: what stalls.ts `stuckNow` lists, without its words. */
export async function stuckSaved(db: Db): Promise<StuckSaved[]> {
  const { rows } = await db.query<{ number: number; is_pull: boolean; closes: number[] | null }>(
    "select n.number, n.is_pull, i.closes from console.item_now n left join console.github_items i on i.number = n.number where n.stuck_fix is not null order by n.number",
  );
  return rows.map((row) => (row.is_pull ? { kind: "pull", number: row.number, closes: row.closes ?? [] } : { kind: "claim", number: row.number }));
}

// ── Keeping them current ─────────────────────────────────────────────────────

/** A change to these is written at once, and a reader waits for it: a merge, a check turning green, a stall flagged. */
const AT_ONCE: readonly Area[] = ["issues", "pulls", "stalls"];
/** A change to these can move a row too (an agent turning up on a broken pull request), but comes with every tool call, so it is written at most this often. */
const NOW_AND_THEN: readonly Area[] = ["agents", "plans"];
const NOW_AND_THEN_MS = 5_000;
/** Sidebars are written again after a change at most this often; a page read in between works its own out, and saves it. */
const SIDEBARS_EVERY_MS = 2_000;
/** A saved sidebar older than this is worked out again on read: its words move with the clock ("no call for 14 minutes"). */
const SIDEBAR_FRESH_MS = 60_000;
/** The tick: rows whose `stale_at` passed are written again, and every row at least every few ticks. */
const TICK_MS = 60_000;
const FULL_EVERY_TICKS = 5;

/** What the sidebar is, as the saved state keeps it: JSON, with its one date. */
export interface Revivable {
  agents: readonly { until?: Date | string | null }[];
}

export interface SavedState<S extends Revivable> {
  /** Called from `onAnnounce` for every change. */
  heard(change: Change): void;
  /** Writes every row now. */
  refresh(): Promise<void>;
  /**
   * True when the rows can be read: a refresh landed after the newest change that could move them, and the last one did not
   * fail. A reader never waits for one on its way: working it out on read is no slower than waiting, so it does that instead.
   */
  settled(): Promise<boolean>;
  /** `person`'s sidebar: the saved one when it is from after the newest change and not old, else worked out and saved. */
  sidebar(person: Person): Promise<S>;
  /** Stops the tick and any write waiting to start. */
  stop(): void;
}

export function createSavedState<S extends Revivable>({
  db,
  now,
  log,
  people,
  sidebarOf,
}: {
  db: Db;
  now: () => Date;
  log: (line: string) => void;
  /** Everyone on the allowlist: whose sidebars are kept. */
  people: () => readonly Person[];
  /** Works one person's sidebar out (http/sidebar.ts `readSidebar`). */
  sidebarOf: (person: Person, now: Date) => Promise<S>;
}): SavedState<S> {
  // Behind every write, outside the meter of the request that made the change: a page counts what it waited on, not this.
  const behind = <T>(work: () => Promise<T>) => detached(work);
  const failed = (what: string) => (error: unknown) => log(JSON.stringify({ event: "saved_state_failed", what, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));

  let trusted = false;
  // Changes heard that could move a row, and how many of them the last refresh that landed had seen.
  let owed = 0;
  let landed = -1;
  let running: Promise<void> | null = null;
  let again = false;
  let later: NodeJS.Timeout | undefined;
  let lastRun = 0;

  const once = async () => {
    lastRun = Date.now();
    const through = owed;
    try {
      await refreshItems(db, now());
      trusted = true;
      landed = through;
    } catch (error) {
      // Readers work it out on read until a refresh lands again.
      trusted = false;
      failed("items")(error);
    }
  };
  const runSoon = (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    running = behind(async () => {
      do {
        again = false;
        await once();
      } while (again);
    }).finally(() => {
      running = null;
    });
    return running;
  };
  const runLater = () => {
    if (later || running) {
      if (running) again = true;
      return;
    }
    later = setTimeout(
      () => {
        later = undefined;
        void runSoon();
      },
      Math.max(0, lastRun + NOW_AND_THEN_MS - Date.now()),
    );
    later.unref();
  };

  // The sidebars: which change this process has heard, and whose saved row is from before it.
  const boot = `${process.pid}.${Date.now().toString(36)}`;
  let heardCount = 0;
  const version = () => `${boot}:${heardCount}`;
  let sidebarsLater: NodeJS.Timeout | undefined;
  const keyOf = (person: Person) => `${person.githubId}:${person.owner}`;
  /** What this process saved for each person, so a row it knows is behind is not read only to be thrown away. A restart knows none. */
  const savedRows = new Map<string, { version: string; at: number; lapses: number | null }>();
  /** The moment an agent's running symbol lapses (pages.ts `SidebarAgent.until`): the page draws itself again then, to show it. */
  const lapsesAt = (body: S) => {
    const times = body.agents.flatMap((agent) => (agent.until ? [new Date(agent.until).getTime()] : []));
    return times.length ? Math.min(...times) : null;
  };
  const save = (person: Person, body: S, at: string) => {
    const computed = now();
    return behind(() =>
      db.query(
        "insert into console.sidebar_now (person_key, body, version, computed_at) values ($1, $2::jsonb, $3, $4) " +
          "on conflict (person_key) do update set body = excluded.body, version = excluded.version, computed_at = excluded.computed_at",
        [keyOf(person), JSON.stringify(body), at, computed],
      ),
    )
      .then(() => void savedRows.set(keyOf(person), { version: at, at: computed.getTime(), lapses: lapsesAt(body) }))
      .catch(failed("sidebar"));
  };
  const workOut = async (person: Person) => {
    const at = version();
    const body = await sidebarOf(person, now());
    // Saved only when no change came while it was worked out; else the next read works it out again.
    if (at === version()) void save(person, body, at);
    return body;
  };
  const sidebarsSoon = () => {
    if (sidebarsLater) return;
    sidebarsLater = setTimeout(() => {
      sidebarsLater = undefined;
      void behind(async () => {
        for (const person of people()) {
          if (savedRows.get(keyOf(person))?.version === version()) continue;
          await workOut(person);
        }
      }).catch(failed("sidebars"));
    }, SIDEBARS_EVERY_MS);
    sidebarsLater.unref();
  };

  let ticks = 0;
  const tick = setInterval(() => {
    ticks += 1;
    void behind(async () => {
      const { rows } = await db.query<{ n: string | number }>("select count(*) as n from console.item_now where stale_at <= $1", [now()]);
      if (Number(rows[0]?.n ?? 0) > 0 || ticks % FULL_EVERY_TICKS === 0 || !trusted) await runSoon();
    }).catch(failed("tick"));
  }, TICK_MS);
  tick.unref();

  return {
    heard(change) {
      if (change.areas.some((area) => AT_ONCE.includes(area))) {
        owed += 1;
        void runSoon();
      } else if (change.areas.some((area) => NOW_AND_THEN.includes(area))) {
        owed += 1;
        runLater();
      }
      // The sidebar's counts come from nearly everything (http/server.ts): all but the playbook and Health.
      if (change.areas.some((area) => area !== "playbook" && area !== "health")) {
        heardCount += 1;
        sidebarsSoon();
      }
    },
    refresh: runSoon,
    settled: () => Promise.resolve(trusted && landed === owed),
    async sidebar(person) {
      const at = version();
      const moment = now().getTime();
      const known = savedRows.get(keyOf(person));
      // Read only a row this process saved after the newest change, not old, and not past a lapse; else worked out, with no query wasted.
      if (known && known.version === at && moment - known.at < SIDEBAR_FRESH_MS && (known.lapses === null || known.lapses > moment)) {
        const { rows } = await db.query<{ body: S; version: string }>("select body, version from console.sidebar_now where person_key = $1", [keyOf(person)]);
        const row = rows[0];
        if (row && row.version === at) return { ...row.body, agents: row.body.agents.map((agent) => (agent.until ? { ...agent, until: new Date(agent.until) } : agent)) };
      }
      return workOut(person);
    },
    stop() {
      clearInterval(tick);
      clearTimeout(later);
      clearTimeout(sidebarsLater);
    },
  };
}
