/**
 * The console's own copy of this repository's issues and pull requests.
 *
 * Three things keep it current, each covering what the one before can miss:
 *
 *  1. A delivery from GitHub (a webhook) names an issue or pull request that
 *     changed, and the console reads that one again. The delivery is treated
 *     as a hint, never as the data: what is stored is always GitHub's answer
 *     at the moment of reading, so two deliveries arriving out of order, or
 *     one arriving twice, cannot leave an older state behind.
 *  2. Every few minutes a catch-up read asks for everything changed since
 *     the newest change held. GitHub does not send a failed delivery again
 *     by itself, and the console can be down when one is sent.
 *  3. Once a day everything is read again. Some changes do not move an
 *     item's `updated_at` (an epic is not touched when a sub-issue is added
 *     to it), so nothing that asks "what changed since" can see them.
 *
 * An epic's progress is counted from its sub-issues' rows here, not taken
 * from the epic's own row, for the same reason.
 *
 * `GET /issues` lists issues and pull requests together, which is what the
 * copy wants: one list, one clock.
 */

import type { Db } from "./db.js";
import { GithubRefused, type GithubApp } from "./github-app.js";
import { askedByLine, closedBy } from "./github.js";

export const PAGE = 100;
/** A whole copy is made again once this old. */
export const FULL_COPY_HOURS = 24;
/** Deliveries are remembered this long, to tell a repeat from a new one. */
const DELIVERY_DAYS = 7;

/** What `GET /issues` and `GET /issues/{n}` return, as far as the copy reads it. */
export interface GithubIssue {
  number: number;
  title: string;
  state: string;
  state_reason?: string | null;
  draft?: boolean | null;
  pull_request?: { merged_at?: string | null } | null;
  user?: { login?: string } | null;
  assignees?: readonly ({ login?: string } | null)[] | null;
  labels?: readonly (string | { name?: string; color?: string | null })[] | null;
  parent_issue_url?: string | null;
  comments?: number | null;
  body?: string | null;
  created_at: string;
  updated_at: string;
  closed_at?: string | null;
}

interface ItemRow {
  number: number;
  is_pull: boolean;
  title: string;
  state: "open" | "closed";
  state_reason: string | null;
  draft: boolean;
  merged_at: string | null;
  author_login: string | null;
  assignees: string[];
  labels: { name: string; color: string }[];
  parent_number: number | null;
  comments: number;
  body: string | null;
  asked_by: string | null;
  closes: number[];
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

/** The number at the end of an issue's API address, or null. */
const numberAtEnd = (url: string | null | undefined) => {
  const found = /\/issues\/(\d+)$/.exec(url ?? "");
  return found ? Number(found[1]) : null;
};

/** One of GitHub's issues as a row. Throws on a payload without the fields a row cannot do without. */
export function toRow(issue: GithubIssue): ItemRow {
  if (!Number.isInteger(issue.number) || typeof issue.title !== "string" || !issue.created_at || !issue.updated_at) {
    throw new Error("GitHub sent an issue without a number, a title or its dates.");
  }
  return {
    number: issue.number,
    is_pull: issue.pull_request != null,
    title: issue.title,
    state: issue.state === "open" ? "open" : "closed",
    state_reason: issue.state_reason ?? null,
    draft: issue.draft === true,
    merged_at: issue.pull_request?.merged_at ?? null,
    author_login: issue.user?.login ?? null,
    assignees: (issue.assignees ?? []).flatMap((person) => (person?.login ? [person.login] : [])),
    labels: (issue.labels ?? []).flatMap((label) => {
      const name = typeof label === "string" ? label : label.name;
      return name ? [{ name, color: (typeof label === "string" ? null : label.color) ?? "" }] : [];
    }),
    parent_number: numberAtEnd(issue.parent_issue_url),
    comments: issue.comments ?? 0,
    body: issue.body ?? null,
    asked_by: askedByLine(issue.body),
    closes: issue.pull_request != null ? [...new Set(closedBy(issue.body))] : [],
    created_at: issue.created_at,
    updated_at: issue.updated_at,
    closed_at: issue.closed_at ?? null,
  };
}

const COLUMNS =
  "number, is_pull, title, state, state_reason, draft, merged_at, author_login, assignees, labels, parent_number, comments, body, asked_by, closes, created_at, updated_at, closed_at";
const RECORD =
  "number integer, is_pull boolean, title text, state text, state_reason text, draft boolean, merged_at timestamptz, author_login text, " +
  "assignees jsonb, labels jsonb, parent_number integer, comments integer, body text, asked_by text, closes jsonb, created_at timestamptz, updated_at timestamptz, closed_at timestamptz";
const UPDATES = COLUMNS.split(", ")
  .filter((column) => column !== "number")
  .map((column) => `${column} = excluded.${column}`)
  .join(", ");

/**
 * Stores what GitHub answered. A row GitHub's own clock says is newer than
 * the answer is left alone; an answer of the same moment replaces it, because
 * some changes do not move that clock. Returns how many rows were written.
 */
export async function storeItems(db: Db, issues: readonly GithubIssue[], now: Date): Promise<number> {
  // One statement cannot write a row twice, so of two answers for a number the later one stays.
  const rows = new Map<number, ItemRow>();
  for (const issue of issues) rows.set(issue.number, toRow(issue));
  if (rows.size === 0) return 0;
  const { rows: written } = await db.query<{ number: number }>(
    `insert into console.github_items (${COLUMNS}, copied_at) ` +
      `select ${COLUMNS}, $2 from jsonb_to_recordset($1::jsonb) as x(${RECORD}) ` +
      `on conflict (number) do update set ${UPDATES}, copied_at = excluded.copied_at ` +
      `where console.github_items.updated_at <= excluded.updated_at returning number`,
    [JSON.stringify([...rows.values()]), now],
  );
  return written.length;
}

export interface CopyState {
  items: number;
  caughtUpTo: Date | null;
  fullCopyAt: Date | null;
  lastReadAt: Date | null;
  lastDeliveryAt: Date | null;
  lastError: string | null;
  lastErrorAt: Date | null;
}

const date = (value: Date | string | null) => (value === null ? null : new Date(value));

/** Where the copy stands, for the Health page. */
export async function copyState(db: Db): Promise<CopyState> {
  const { rows } = await db.query<{
    items: string | number;
    caught_up_to: Date | string | null;
    full_copy_at: Date | string | null;
    last_read_at: Date | string | null;
    last_delivery_at: Date | string | null;
    last_error: string | null;
    last_error_at: Date | string | null;
  }>("select (select count(*) from console.github_items) as items, s.* from console.github_sync s");
  const row = rows[0];
  if (!row) throw new Error("console.github_sync has no row; migration 0002 makes it.");
  return {
    items: Number(row.items),
    caughtUpTo: date(row.caught_up_to),
    fullCopyAt: date(row.full_copy_at),
    lastReadAt: date(row.last_read_at),
    lastDeliveryAt: date(row.last_delivery_at),
    lastError: row.last_error,
    lastErrorAt: date(row.last_error_at),
  };
}

/** What a delivery says changed: the issues and pull requests to read again, and those GitHub says are gone. */
export function namedIn(event: string, payload: unknown): { read: number[]; gone: number[] } {
  const body = (payload ?? {}) as Record<string, unknown>;
  const numberOf = (key: string) => {
    const value = (body[key] as { number?: unknown } | undefined)?.number;
    return typeof value === "number" && Number.isInteger(value) ? [value] : [];
  };
  const named = [...new Set([...numberOf("issue"), ...numberOf("pull_request"), ...numberOf("sub_issue"), ...numberOf("parent_issue")])];
  // A deleted or transferred issue no longer answers under this repository.
  if (event === "issues" && (body.action === "deleted" || body.action === "transferred")) return { read: [], gone: named };
  return { read: named, gone: [] };
}

export interface GithubCopy {
  /**
   * Takes one delivery whose signature has been checked. Answers at once:
   * `taken` is false for a delivery already seen. The reading it leads to
   * happens after, and `settled` resolves when it is done.
   */
  deliver(delivery: { id: string; event: string; payload: unknown }): Promise<{ taken: boolean; settled: Promise<void> }>;
  /** Brings the copy up to date: a whole copy when there is none or it is a day old, else what changed since. */
  refresh(): Promise<"full" | "caught_up" | "waiting">;
}

export function createGithubCopy({
  db,
  app,
  now = () => new Date(),
  log = (line: string) => console.log(line),
}: {
  db: Db;
  app: GithubApp;
  now?: () => Date;
  log?: (line: string) => void;
}): GithubCopy {
  /** Reads never overlap: each waits for the one before, whatever its end. */
  let line: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = line.then(work, work);
    line = next.catch(() => {});
    return next;
  };
  /** GitHub's hourly allowance is spent until this moment. */
  let waitUntil: Date | null = null;

  const failed = async (what: string, error: unknown) => {
    if (error instanceof GithubRefused && error.retryAt) waitUntil = error.retryAt;
    const reason = error instanceof Error ? error.message : String(error);
    log(JSON.stringify({ event: "github_copy_failed", what, reason }));
    await db
      .query("update console.github_sync set last_error = $1, last_error_at = $2", [`${what}: ${reason}`.slice(0, 500), now()])
      .catch(() => {});
  };

  /**
   * Walks everything changed since `from`, oldest change first, a page at a
   * time. An item changed during the walk moves to the end of the order and
   * is met again, so the walk ends caught up. Returns the newest change met.
   */
  const walk = async (from: Date | null, afterPage: (cursor: Date) => Promise<void>): Promise<Date | null> => {
    let cursor = from;
    let page = 1;
    for (;;) {
      // A second earlier than the cursor: whether `since` includes its own
      // moment is not something to depend on, and a repeat costs nothing.
      const since = cursor ? `&since=${encodeURIComponent(new Date(cursor.getTime() - 1000).toISOString())}` : "";
      const { body } = await app.get<GithubIssue[]>(`/issues?state=all&sort=updated&direction=asc&per_page=${PAGE}&page=${page}${since}`);
      if (!Array.isArray(body)) throw new Error("GitHub's list of issues was not a list.");
      await storeItems(db, body, now());
      const newest = body.reduce<Date | null>((latest, issue) => {
        const changed = new Date(issue.updated_at);
        return !latest || changed > latest ? changed : latest;
      }, null);
      if (body.length < PAGE) {
        const end = newest && (!cursor || newest > cursor) ? newest : cursor;
        if (end) await afterPage(end);
        return end;
      }
      // A full page: carry on from its newest change. When a whole page
      // shares one moment the cursor cannot move, so the next page of the
      // same question is asked instead.
      if (newest && (!cursor || newest > cursor)) {
        cursor = newest;
        page = 1;
        await afterPage(cursor);
      } else {
        page += 1;
      }
    }
  };

  const refresh = () =>
    inTurn(async (): Promise<"full" | "caught_up" | "waiting"> => {
      if (waitUntil && waitUntil > now()) return "waiting";
      waitUntil = null;
      const state = await copyState(db);
      const stale = !state.fullCopyAt || now().getTime() - state.fullCopyAt.getTime() > FULL_COPY_HOURS * 3_600_000;
      try {
        if (stale) {
          // A first copy that was cut short carries on from where it had
          // reached; a daily one starts from the beginning.
          const from = state.fullCopyAt ? null : state.caughtUpTo;
          const end = await walk(from, (cursor) =>
            state.fullCopyAt
              ? Promise.resolve()
              : db.query("update console.github_sync set caught_up_to = $1, last_read_at = $2", [cursor, now()]).then(() => {}),
          );
          await db.query(
            "update console.github_sync set full_copy_at = $1, last_read_at = $1, caught_up_to = greatest(caught_up_to, $2), last_error = null, last_error_at = null",
            [now(), end],
          );
          log(JSON.stringify({ event: "github_copied", items: (await copyState(db)).items }));
          return "full";
        }
        const end = await walk(state.caughtUpTo, () => Promise.resolve());
        await db.query(
          "update console.github_sync set caught_up_to = greatest(caught_up_to, $1), last_read_at = $2, last_error = null, last_error_at = null",
          [end, now()],
        );
        return "caught_up";
      } catch (error) {
        await failed(stale ? "the whole copy" : "the catch-up read", error);
        throw error;
      }
    });

  /** Reads the named items again, one request each, and drops the ones GitHub says are gone. */
  const apply = (event: string, read: readonly number[], gone: readonly number[]) =>
    inTurn(async () => {
      try {
        for (const number of gone) await db.query("delete from console.github_items where number = $1", [number]);
        for (const number of read) {
          try {
            const { body } = await app.get<GithubIssue>(`/issues/${number}`);
            await storeItems(db, [body], now());
          } catch (error) {
            // 404 and 410: deleted, or moved to another repository.
            if (error instanceof GithubRefused && (error.status === 404 || error.status === 410)) {
              await db.query("delete from console.github_items where number = $1", [number]);
            } else {
              throw error;
            }
          }
        }
      } catch (error) {
        // The catch-up read will find what this one could not.
        await failed(`reading again after a ${event} delivery`, error);
      }
    });

  return {
    refresh,
    async deliver({ id, event, payload }) {
      const moment = now();
      const { rows } = await db.query<{ id: string }>(
        "insert into console.github_deliveries (id, event, received_at) values ($1, $2, $3) on conflict (id) do nothing returning id",
        [id, event, moment],
      );
      if (rows.length === 0) return { taken: false, settled: Promise.resolve() };
      await db.query("update console.github_sync set last_delivery_at = $1", [moment]);
      if (event === "ping") log(JSON.stringify({ event: "github_ping", delivery: id }));
      const { read, gone } = namedIn(event, payload);
      const settled = read.length + gone.length > 0 ? apply(event, read, gone) : Promise.resolve();
      return { taken: true, settled };
    },
  };
}

/** Forgets deliveries older than a week. Returns how many went. */
export async function sweepDeliveries(db: Db, now = new Date()): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>(
    "with gone as (delete from console.github_deliveries where received_at < $1 returning 1) select count(*) as n from gone",
    [new Date(now.getTime() - DELIVERY_DAYS * 86_400_000)],
  );
  return Number(rows[0]?.n ?? 0);
}
