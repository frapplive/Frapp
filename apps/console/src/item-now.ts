/**
 * Saved state (#7177): each issue's and pull request's state, worked out
 * when something about it changes and kept in `console.item_now`. A page or
 * a tool then reads a row instead of working the state out again from tens
 * of queries.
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
 * A change that names items works out only those and what moves with them;
 * one that names none, and every fifteenth tick, works out every row (#7776:
 * a full read of every open item on each CI check was most of the console's
 * database egress). Either way only rows that changed are written, and this
 * process, their only writer, keeps what it wrote instead of reading it back.
 */

import { itemOf, type Area, type Change } from "./changes.js";
import type { Db } from "./db.js";
import { LIVE_MINUTES, openPullState, PULL_SYMBOL, pullNow, pullStateOf, STATE_SYMBOL, stateOf, type Label, type PullNow, type StuckFix, type Symbol, type WorkState } from "./facts.js";
import { fixPullOf, fixViews } from "./fixes.js";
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
  /** Set when the clock alone could change it (someone is on a red pull request, and may go quiet): the tick writes it again by then. Null when only an event can. */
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
  author_login: string | null;
}

const ITEM_SELECT = `select i.number, i.is_pull, i.title, i.state, i.state_reason, i.labels, i.draft, i.closes, i.merged_at, i.author_login, ${FACT_COLUMNS} from console.github_items i left join console.github_pulls p on p.number = i.number where (i.state = 'open' or i.updated_at > $1)`;

/**
 * Every row as facts.ts and the Stuck list say it now: open issues and pull requests, and closed ones changed in the
 * last day. With `numbers`, only those and what moves with them (#7776): the pull requests that close them or whose
 * branch a session on them names, and the issues a named pull request closes, since who is on one is read across them
 * (fixes.ts `fixViews`). `fixes` is
 * the Stuck list's fix of each, when the caller already read it.
 */
export async function itemsNow(db: Db, now: Date, { numbers = null, fixes: given }: { numbers?: readonly number[] | null; fixes?: Map<number, StuckFix> } = {}): Promise<ItemNow[]> {
  const since = new Date(now.getTime() - CLOSED_KEPT_MS);
  if (numbers !== null && numbers.length === 0) return [];
  const [{ rows }, fixes] = await Promise.all([
    numbers === null
      ? db.query<ItemRecord>(ITEM_SELECT, [since])
      : db.query<ItemRecord>(
          `${ITEM_SELECT} and (i.number = any($2::int[]) ` +
            "or i.number in (select c.n::int from console.github_items n, jsonb_array_elements_text(n.closes) c(n) where n.number = any($2::int[]) and n.is_pull) " +
            "or (i.is_pull and i.closes <> '[]'::jsonb and exists (select 1 from jsonb_array_elements_text(i.closes) c where c::int = any($2::int[]))) " +
            // A session ties itself to a pull request by its branch too (fixes.ts `fixFacts`), whatever the pull request closes.
            "or (i.is_pull and p.head_ref in (select s.branch from console.agent_sessions s where s.working_on = any($2::int[]) and s.branch is not null)))",
          [since, [...new Set(numbers)]],
        ),
    given ? Promise.resolve(given) : stuckFixes(db, now),
  ]);
  // Who is on each red pull request now (fixes.ts `fixViews`): one someone is live on, or a fix is on its way to, turns
  // stuck by the clock alone once they go quiet, so its row says so.
  const pulls = rows.flatMap((row) => (row.is_pull ? [fixPullOf({ number: row.number, state: pullStateOf(row), facts: factsOf(row), closes: row.closes, author: row.author_login ?? "" })] : []));
  const views = await fixViews(db, pulls, now);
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
    // Someone is on it now: it turns stuck once they have been gone the live time, with no event. The tick looks again by then.
    const view = views.get(row.number);
    const staleAt = view && view.kind !== "fix" && !stuckFix ? new Date(now.getTime() + LIVE_MINUTES * 60_000) : null;
    return { number: row.number, isPull: true, state: stands.state, symbol, stuckFix, reasons: stands.reasons, staleAt };
  });
}

/** A saved row as this process holds it: what it last wrote to `console.item_now`. */
interface Saved {
  isPull: boolean;
  state: string;
  symbol: string;
  stuckFix: string | null;
  reasons: string[];
  staleAt: number | null;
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
const sameAs = (saved: Saved, item: ItemNow) =>
  saved.isPull === item.isPull &&
  saved.state === item.state &&
  saved.symbol === item.symbol &&
  saved.stuckFix === item.stuckFix &&
  JSON.stringify(saved.reasons) === JSON.stringify(item.reasons) &&
  (saved.staleAt === null) === (item.staleAt === null);

const savedOf = (item: ItemNow): Saved => ({
  isPull: item.isPull,
  state: item.state,
  symbol: item.symbol,
  stuckFix: item.stuckFix,
  reasons: item.reasons,
  staleAt: item.staleAt?.getTime() ?? null,
});

/** The rows as stored: read once when this process first refreshes, then kept as it writes them (it is their only writer, #7776). */
export async function readSaved(db: Db): Promise<Map<number, Saved>> {
  const { rows } = await db.query<SavedRecord>("select number, is_pull, state, symbol, stuck_fix, reasons, stale_at from console.item_now");
  return new Map(
    rows.map((row) => [
      row.number,
      { isPull: row.is_pull, state: row.state, symbol: row.symbol, stuckFix: row.stuck_fix, reasons: row.reasons, staleAt: row.stale_at === null ? null : new Date(row.stale_at).getTime() },
    ]),
  );
}

/**
 * Works rows out again and writes the ones that changed: a new or different state, or a `stale_at` that has passed.
 * Rows that left the set (closed more than a day ago) are removed. Returns the numbers written.
 *
 * `saved` is what the table holds, kept by the caller and brought up to date here, so the table is never read back
 * (#7776). Without `numbers` every row is worked out. With them only those, what moves with them (`itemsNow`), the
 * rows whose `stale_at` has passed and the rows whose Stuck fix changed: the rest are as they were, since a row is
 * worked out from its own facts, its pair's sessions and the Stuck list alone.
 */
export async function refreshItems(db: Db, now: Date, { saved: kept, numbers = null }: { saved?: Map<number, Saved>; numbers?: readonly number[] | null } = {}): Promise<number[]> {
  const saved = kept ?? (await readSaved(db));
  const fixes = await stuckFixes(db, now);
  let wanted: number[] | null = null;
  if (numbers !== null) {
    const due = new Set(numbers);
    for (const [number, row] of saved) {
      if ((row.staleAt !== null && row.staleAt <= now.getTime()) || row.stuckFix !== (fixes.get(number) ?? null)) due.add(number);
    }
    // A stuck item the table does not hold yet is worked out too.
    for (const number of fixes.keys()) if (!saved.has(number)) due.add(number);
    wanted = [...due];
  }
  const items = await itemsNow(db, now, { numbers: wanted, fixes });
  const changed = items.filter((item) => {
    const was = saved.get(item.number);
    return !was || !sameAs(was, item) || (was.staleAt !== null && was.staleAt <= now.getTime());
  });
  const found = new Set(items.map((item) => item.number));
  const asked = wanted === null ? null : new Set(wanted);
  // A full refresh drops every row it did not work out; a targeted one only those it asked for and did not find.
  const gone = [...saved.keys()].filter((number) => !found.has(number) && (asked === null || asked.has(number)));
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
    for (const item of changed) saved.set(item.number, savedOf(item));
  }
  if (gone.length) {
    await db.query("delete from console.item_now where number = any($1::int[])", [gone]);
    for (const number of gone) saved.delete(number);
  }
  return [...changed.map((item) => item.number), ...gone];
}

/** How many open pull requests are ready to merge, from the saved rows (facts.ts `isReadyToMerge`). */
export async function readyToMergeSaved(db: Db): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>("select count(*) as n from console.item_now where is_pull and state = 'ready_to_merge'");
  return Number(rows[0]?.n ?? 0);
}

/** One stuck thing as the Roadmap counts it: a claim, or a pull request with the issues it closes. */
export type StuckSaved = { kind: "claim"; number: number } | { kind: "pull"; number: number; closes: readonly number[] };

/**
 * Everything stuck now, from the saved rows: what stalls.ts `stuckNow` lists, without its words. Null while any row could
 * have turned stuck with the clock alone since it was written (its `stale_at` is set): who is on a red pull request is
 * a live fact, so the reader works the list out itself then.
 */
export async function stuckSaved(db: Db): Promise<StuckSaved[] | null> {
  const { rows } = await db.query<{ number: number; is_pull: boolean; closes: number[] | null; clock: boolean }>(
    "select n.number, n.is_pull, i.closes, n.stale_at is not null as clock from console.item_now n left join console.github_items i on i.number = n.number " +
      "where n.stuck_fix is not null or n.stale_at is not null order by n.number",
  );
  if (rows.some((row) => row.clock)) return null;
  return rows.map((row) => (row.is_pull ? { kind: "pull", number: row.number, closes: row.closes ?? [] } : { kind: "claim", number: row.number }));
}

// ── Keeping them current ─────────────────────────────────────────────────────

/** A change to these is written at once, and a reader waits for it: a merge, a check turning green, a stall flagged. */
const AT_ONCE: readonly Area[] = ["issues", "pulls", "stalls"];
/** A change to these can move a row too (an agent turning up on a broken pull request), but comes with every tool call, so it is written at most this often. */
const NOW_AND_THEN: readonly Area[] = ["agents", "plans"];
const NOW_AND_THEN_MS = 5_000;
/** The tick: rows whose `stale_at` passed are written again, and every row at least every few ticks. */
const TICK_MS = 60_000;
/** Every row is worked out in full this often (was every five ticks): what no change named is caught here (#7776). */
const FULL_EVERY_TICKS = 15;

export interface SavedState {
  /** Called from `onAnnounce` for every change. */
  heard(change: Change): void;
  /** Writes every row now. */
  refresh(): Promise<void>;
  /**
   * True when the rows can be read: a refresh landed after the newest change that could move them, and the last one did not
   * fail. A reader never waits for one on its way: working it out on read is no slower than waiting, so it does that instead.
   */
  settled(): Promise<boolean>;
  /** As `settled`, and no row waits on the clock (`stale_at` set): when the saved Stuck list can be read (`stuckSaved`). */
  stuckSettled(): Promise<boolean>;
  /** Stops the tick and any write waiting to start. */
  stop(): void;
}

export function createSavedState({ db, now, log }: { db: Db; now: () => Date; log: (line: string) => void }): SavedState {
  // Behind every write, outside the meter of the request that made the change: a page counts what it waited on, not this.
  const behind = <T>(work: () => Promise<T>) => detached(work);
  const failed = (what: string) => (error: unknown) => log(JSON.stringify({ event: "saved_state_failed", what, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));

  let trusted = false;
  // What the table holds, as this process last wrote it (#7776): read once, then kept. Null until read, and after a
  // write failed, since what landed is then not known.
  let saved: Map<number, Saved> | null = null;
  // Changes heard that could move a row, and how many of them the last refresh that landed had seen.
  let owed = 0;
  let landed = -1;
  // What the next refresh works out: every row, or the items the changes named.
  let full = true;
  const named = new Set<number>();
  let running: Promise<void> | null = null;
  let again = false;
  let later: NodeJS.Timeout | undefined;
  let lastRun = 0;

  const clock = () => !saved || [...saved.values()].some((row) => row.staleAt !== null);

  const once = async () => {
    lastRun = Date.now();
    const through = owed;
    const whole = full || !trusted || saved === null;
    const numbers = whole ? null : [...named];
    full = false;
    named.clear();
    try {
      // A whole refresh reads the table again (every fifteen minutes, about 100 KB), so what this process holds of it
      // can never drift from it for long, whatever wrote it.
      if (whole || saved === null) saved = await readSaved(db);
      await refreshItems(db, now(), { saved, numbers });
      trusted = true;
      landed = through;
    } catch (error) {
      // Readers work it out on read until a refresh lands again, which works every row out from the table as it stands.
      trusted = false;
      saved = null;
      full = true;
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
  /** What a change names for the next refresh: its items, or every row when it names none. */
  const take = (change: Change) => {
    const items = change.facts.flatMap((fact) => {
      const number = itemOf(fact);
      return number === null ? [] : [number];
    });
    if (items.length === 0) full = true;
    for (const number of items) named.add(number);
  };

  let ticks = 0;
  const tick = setInterval(() => {
    ticks += 1;
    const due = saved !== null && [...saved.values()].some((row) => row.staleAt !== null && row.staleAt <= now().getTime());
    if (ticks % FULL_EVERY_TICKS === 0) full = true;
    if (due || full || !trusted) void runSoon().catch(failed("tick"));
  }, TICK_MS);
  tick.unref();

  return {
    heard(change) {
      if (change.areas.some((area) => AT_ONCE.includes(area))) {
        owed += 1;
        take(change);
        void runSoon();
      } else if (change.areas.some((area) => NOW_AND_THEN.includes(area))) {
        owed += 1;
        take(change);
        runLater();
      }
    },
    refresh: () => {
      full = true;
      return runSoon();
    },
    settled: () => Promise.resolve(trusted && landed === owed),
    stuckSettled: () => Promise.resolve(trusted && landed === owed && !clock()),
    stop() {
      clearInterval(tick);
      clearTimeout(later);
    },
  };
}
