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
 *     to it), so nothing that asks "what changed since" can see them. The
 *     same read is the only one that can notice an issue deleted, or moved
 *     to another repository, while its delivery was missed: a row the whole
 *     list no longer names is dropped.
 *
 * An epic's progress is counted from its sub-issues' rows here, not taken
 * from the epic's own row, for the same reason.
 *
 * `GET /issues` lists issues and pull requests together, which is what the
 * copy wants: one list, one clock.
 */

import type { Db } from "./db.js";
import { GithubRefused, isGone, type GithubApp } from "./github-app.js";
import { issueNumberAtEnd } from "./github-http.js";
import { textBlockers } from "./facts.js";
import { createPullDetails } from "./github-pulls.js";

export const PAGE = 100;
/** A whole copy is made again once this old. */
export const FULL_COPY_HOURS = 24;
/** A whole copy that failed is tried again after this long; the catch-up read carries on meanwhile. */
const FULL_COPY_RETRY_MINUTES = 60;
/** Deliveries are remembered this long, to tell a repeat from a new one. */
const DELIVERY_DAYS = 7;
/**
 * A pull request's checks, reviews and place in the queue are read at most once in this window (#7776): the first
 * delivery of a burst at once, the rest together when it ends. CI sends ~30 check deliveries for one push, and each
 * read was a write and an announce that made every open page and the saved state read the database again.
 */
export const DETAILS_EVERY_MS = 15_000;
/** `github_sync.last_delivery_at` is written at most this often (#7776): every delivery queued on that one row in a CI burst. */
const DELIVERY_NOTED_EVERY = "30 seconds";
/**
 * The most rows one whole copy may drop for being missing from GitHub's
 * list. Deleting an issue is rare, so a list missing more than this is taken
 * as a list cut short, and nothing is dropped.
 */
export const DROP_AT_MOST = 25;
/** The most items owed a second read at one time. Past this the daily whole copy is what finds them. */
const OWED_AT_MOST = 200;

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
  /** Which repository it is in: a "blocked by" link can name another repository's issue. */
  repository_url?: string | null;
  /** How many sub-issues it has. The list does not say which, or in what order: `readOrder` asks (#7181). */
  sub_issues_summary?: { total?: number | null } | null;
  /** How many issues its "blocked by" links name. The list does not say which: `readOrder` asks (#7181). */
  issue_dependencies_summary?: { total_blocked_by?: number | null } | null;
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
  /** facts.ts `textBlockers` of its title and body, so what blocks it is read without its body (#7776). */
  text_blockers: number[];
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

/**
 * Who wanted it, where its body says: the name on an issue's "Asked by: Paul,
 * 2026-12-04" line, or on a pull request's "Requested by **Paul**" line.
 */
export function askedByLine(body: string | null | undefined): string | null {
  const match = /^[\s_]*(?:\*\*)?(?:Asked|Requested) by:?(?:\*\*)?:?\s*([^,\n(·]+)/im.exec(body ?? "");
  const name = match?.[1]?.trim().replace(/[*_`]/g, "").trim() ?? "";
  // "Asked by: none" is how some issues say nobody did.
  return name && name.length <= 40 && !/^(none|nobody|n\/a|-+)$/i.test(name) ? name : null;
}

/** The issues a pull request says it closes: "Fixes #12", "closes #3", "Resolves #9". */
export function closedBy(body: string | null | undefined): number[] {
  const found: number[] = [];
  for (const match of (body ?? "").matchAll(/\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?)\s+#(\d+)/gi)) found.push(Number(match[1]));
  return found;
}

/** The issues a pull request says it does a part of: "Part of #12", the line a build that finishes only one step writes. */
export function partOf(body: string | null | undefined): number[] {
  return [...new Set([...(body ?? "").matchAll(/\bpart of\s+#(\d+)/gi)].map((match) => Number(match[1])))];
}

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
    parent_number: issueNumberAtEnd(issue.parent_issue_url),
    comments: issue.comments ?? 0,
    body: issue.body ?? null,
    asked_by: askedByLine(issue.body),
    closes: issue.pull_request != null ? [...new Set(closedBy(issue.body))] : [],
    text_blockers: textBlockers(issue.title, issue.body ?? null),
    created_at: issue.created_at,
    updated_at: issue.updated_at,
    closed_at: issue.closed_at ?? null,
  };
}

const COLUMNS =
  "number, is_pull, title, state, state_reason, draft, merged_at, author_login, assignees, labels, parent_number, comments, body, asked_by, closes, text_blockers, created_at, updated_at, closed_at";
const RECORD =
  "number integer, is_pull boolean, title text, state text, state_reason text, draft boolean, merged_at timestamptz, author_login text, " +
  "assignees jsonb, labels jsonb, parent_number integer, comments integer, body text, asked_by text, closes jsonb, text_blockers jsonb, created_at timestamptz, updated_at timestamptz, closed_at timestamptz";
const UPDATES = COLUMNS.split(", ")
  .filter((column) => column !== "number")
  .map((column) => `${column} = excluded.${column}`)
  .join(", ");

/** Postgres text cannot hold a NUL character, and its jsonb refuses the escape for one. */
const withoutNul = (_key: string, value: unknown) => (typeof value === "string" ? value.replaceAll("\u0000", "") : value);

const storeRows = async (db: Db, rows: readonly ItemRow[], now: Date): Promise<number> => {
  const { rows: written } = await db.query<{ number: number }>(
    `insert into console.github_items (${COLUMNS}, copied_at) ` +
      `select ${COLUMNS}, $2 from jsonb_to_recordset($1::jsonb) as x(${RECORD}) ` +
      `on conflict (number) do update set ${UPDATES}, copied_at = excluded.copied_at ` +
      `where console.github_items.updated_at <= excluded.updated_at returning number`,
    [JSON.stringify(rows, withoutNul), now],
  );
  return written.length;
};

/**
 * Stores what GitHub answered. A row GitHub's own clock says is newer than
 * the answer is left alone; an answer of the same moment replaces it, because
 * some changes do not move that clock. Returns how many rows were written.
 *
 * One item that cannot be stored does not cost the others theirs: it is left
 * out and `skipped` is told, so a walk gets past it. When nothing in the
 * answer can be stored the fault is not one item's, and the error is thrown.
 */
export async function storeItems(
  db: Db,
  issues: readonly GithubIssue[],
  now: Date,
  skipped: (number: unknown, reason: string) => void = () => {},
): Promise<number> {
  const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
  // One statement cannot write a row twice, so of two answers for a number the later one stays.
  const rows = new Map<number, ItemRow>();
  const unreadable: { number: unknown; error: unknown }[] = [];
  for (const issue of issues) {
    try {
      rows.set(issue.number, toRow(issue));
    } catch (error) {
      unreadable.push({ number: (issue as { number?: unknown } | null)?.number, error });
    }
  }
  if (rows.size === 0) {
    if (unreadable[0]) throw unreadable[0].error;
    return 0;
  }
  for (const { number, error } of unreadable) skipped(number, reasonOf(error));
  try {
    return await storeRows(db, [...rows.values()], now);
  } catch (error) {
    if (rows.size === 1) throw error;
    // Whichever row Postgres refused, the rest are stored one at a time.
    let written = 0;
    const refused: { number: number; error: unknown }[] = [];
    for (const row of rows.values()) {
      try {
        written += await storeRows(db, [row], now);
      } catch (one) {
        refused.push({ number: row.number, error: one });
      }
    }
    if (refused.length === rows.size) throw error;
    for (const { number, error: one } of refused) skipped(number, reasonOf(one));
    return written;
  }
}

/**
 * Works `text_blockers` out again for every open issue (#7776), a few hundred at a time, and writes the ones that differ;
 * the console runs it once at boot. Every row, not only the empty ones: a build from before the column stores bodies
 * without it, so a row it changed would otherwise keep numbers its body no longer says. Until a row is filled, its readers
 * read its body instead (work.ts `BLOCK_COLUMNS`). Returns how many were written.
 */
export async function fillTextBlockers(db: Db): Promise<number> {
  let written = 0;
  let after = 0;
  for (;;) {
    const { rows } = await db.query<{ number: number; title: string; body: string | null; text_blockers: number[] | null }>(
      "select number, title, body, text_blockers from console.github_items where number > $1 and (state = 'open' or text_blockers is null) order by number limit 200",
      [after],
    );
    if (rows.length === 0) return written;
    after = rows[rows.length - 1]!.number;
    const differ = rows.flatMap((row) => {
      const named = textBlockers(row.title, row.body);
      return row.text_blockers !== null && JSON.stringify(row.text_blockers) === JSON.stringify(named) ? [] : [{ number: row.number, named }];
    });
    if (differ.length === 0) continue;
    await db.query(
      "update console.github_items i set text_blockers = x.named from jsonb_to_recordset($1::jsonb) as x(number integer, named jsonb) where i.number = x.number",
      [JSON.stringify(differ)],
    );
    written += differ.length;
  }
}

/**
 * What the list of issues leaves out (#7181): the order of an epic's
 * sub-issues, and what an issue's "blocked by" links name. Read only for an
 * open issue whose summary says it has some, so an issue with none costs no
 * request; one whose summary says none has its links cleared. An issue the
 * answer has no summary for is left as it was. A read that fails is one
 * issue's: the rest are still read, and `failed` is told. A spent allowance
 * stops them all.
 */
export async function readOrder(
  db: Db,
  app: Pick<GithubApp, "get">,
  issues: readonly GithubIssue[],
  failed: (number: number, error: unknown) => void = () => {},
): Promise<void> {
  const links: { number: number; blocked_by: number[] }[] = [];
  for (const issue of issues) {
    if (issue.pull_request != null || !Number.isInteger(issue.number) || issue.state !== "open") continue;
    // Another repository's issue has a number of its own there, which here would name something else.
    const here = (one: { repository_url?: string | null }) => !issue.repository_url || !one.repository_url || one.repository_url === issue.repository_url;
    try {
      const blockers = issue.issue_dependencies_summary?.total_blocked_by;
      if (typeof blockers === "number") {
        const named = blockers > 0 ? await allPages(app, `/issues/${issue.number}/dependencies/blocked_by`) : [];
        links.push({ number: issue.number, blocked_by: [...new Set(named.filter(here).map((one) => one.number))] });
      }
      if ((issue.sub_issues_summary?.total ?? 0) > 0) {
        const children = (await allPages(app, `/issues/${issue.number}/sub_issues`)).filter(here);
        // Only rows that are this epic's children: a stale parent in the copy is put right by the child's own next read.
        await db.query(
          "update console.github_items i set sub_position = x.place from jsonb_to_recordset($1::jsonb) as x(number integer, place integer) where i.number = x.number and i.parent_number = $2",
          [JSON.stringify(children.map((child, index) => ({ number: child.number, place: index + 1 }))), issue.number],
        );
      }
    } catch (error) {
      if (error instanceof GithubRefused && error.retryAt) throw error;
      failed(issue.number, error);
    }
  }
  if (links.length) {
    // One write for the whole page, and none for a row whose links are already those.
    await db.query(
      "update console.github_items i set blocked_by = x.blocked_by from jsonb_to_recordset($1::jsonb) as x(number integer, blocked_by jsonb) where i.number = x.number and i.blocked_by <> x.blocked_by",
      [JSON.stringify(links)],
    );
  }
}

/** Every page of a list GitHub answers 100 at a time. */
async function allPages(app: Pick<GithubApp, "get">, path: string): Promise<{ number: number; repository_url?: string | null }[]> {
  const found: { number: number; repository_url?: string | null }[] = [];
  for (let page = 1; ; page += 1) {
    const { body } = await app.get<{ number?: unknown; repository_url?: string | null }[]>(`${path}?per_page=${PAGE}&page=${page}`);
    if (!Array.isArray(body)) throw new Error(`GitHub's answer to ${path} was not a list.`);
    for (const one of body) if (typeof one?.number === "number" && Number.isInteger(one.number)) found.push({ number: one.number, repository_url: one.repository_url ?? null });
    if (body.length < PAGE) return found;
  }
}

export interface CopyState {
  items: number;
  caughtUpTo: Date | null;
  fullCopyAt: Date | null;
  lastReadAt: Date | null;
  lastDeliveryAt: Date | null;
  lastError: string | null;
  lastErrorAt: Date | null;
  /** Pull request details (src/github-pulls.ts): when they were last read, and what last went wrong reading them. */
  pullsReadAt: Date | null;
  pullsError: string | null;
  pullsErrorAt: Date | null;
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
    pulls_read_at: Date | string | null;
    pulls_error: string | null;
    pulls_error_at: Date | string | null;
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
    pullsReadAt: date(row.pulls_read_at),
    pullsError: row.pulls_error,
    pullsErrorAt: date(row.pulls_error_at),
  };
}

/** What a delivery says changed. */
export interface Named {
  /** Issues and pull requests to read again. */
  read: number[];
  /** Those GitHub says are gone. */
  gone: number[];
  /** Pull requests whose details (checks, review, conflicts) to read again. */
  pulls: number[];
  /** Commits whose pull requests' details to read again: a check names its commit more reliably than its pull request. */
  shas: string[];
  /** The merge queue changed. */
  queue: boolean;
}

/** What a delivery says changed: what to read again, and what GitHub says is gone. */
export function namedIn(event: string, payload: unknown): Named {
  const body = (payload ?? {}) as Record<string, unknown>;
  const numberOf = (key: string) => {
    const value = (body[key] as { number?: unknown } | undefined)?.number;
    return typeof value === "number" && Number.isInteger(value) ? [value] : [];
  };
  const named = [...new Set([...numberOf("issue"), ...numberOf("pull_request"), ...numberOf("sub_issue"), ...numberOf("parent_issue"), ...numberOf("blocked_issue"), ...numberOf("blocking_issue")])];
  const nothing = { pulls: [], shas: [], queue: false };
  // A deleted or transferred issue no longer answers under this repository.
  if (event === "issues" && (body.action === "deleted" || body.action === "transferred")) return { read: [], gone: named, ...nothing };
  // A review is a verdict on the pull request; a push, a reopening or a place in the queue changes what can merge.
  if (event === "pull_request_review") return { read: named, gone: [], pulls: numberOf("pull_request"), shas: [], queue: false };
  if (event === "pull_request") {
    const details = typeof body.action === "string" && DETAIL_ACTIONS.has(body.action);
    // A closed one's details are not read, but the queue it may have left by merging is.
    return { read: named, gone: [], pulls: details ? numberOf("pull_request") : [], shas: [], queue: details || body.action === "closed" };
  }
  // Checks: the suite or the run names its commit, and the pull requests GitHub knows end there. A suite only
  // just asked for has nothing to say yet, and the push that asked for it is a pull request delivery of its own.
  if ((event === "check_suite" || event === "check_run") && body.action !== "requested" && body.action !== "created") {
    const checked = (body[event] ?? {}) as { head_sha?: unknown; pull_requests?: unknown };
    const pulls = Array.isArray(checked.pull_requests)
      ? checked.pull_requests.flatMap((pull: unknown) => {
          const number = (pull as { number?: unknown } | null)?.number;
          return typeof number === "number" && Number.isInteger(number) ? [number] : [];
        })
      : [];
    return { read: [], gone: [], pulls: [...new Set(pulls)], shas: shaOf(checked.head_sha), queue: false };
  }
  if (event === "status") return { read: [], gone: [], pulls: [], shas: shaOf(body.sha), queue: false };
  if (event === "merge_group") return { read: [], gone: [], pulls: [], shas: [], queue: true };
  return { read: named, gone: [], ...nothing };
}

/**
 * The pull request actions that can change its checks, mergeability, review or place in the queue. A label, an
 * edit of its text or an assignee cannot, and agents move labels often: those re-read the item alone, which
 * keeps the three requests a detail read costs for what can change one.
 */
const DETAIL_ACTIONS = new Set([
  "opened",
  "reopened",
  "synchronize",
  "edited",
  "ready_for_review",
  "converted_to_draft",
  "enqueued",
  "dequeued",
  "auto_merge_enabled",
  "auto_merge_disabled",
]);

const shaOf = (value: unknown) => (typeof value === "string" && /^[0-9a-f]{7,64}$/.test(value) ? [value] : []);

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
  changed = () => {},
  detailsEveryMs = DETAILS_EVERY_MS,
}: {
  db: Db;
  app: GithubApp;
  now?: () => Date;
  log?: (line: string) => void;
  /** How long a burst of check deliveries is gathered before the pull requests it named are read together (`DETAILS_EVERY_MS`). */
  detailsEveryMs?: number;
  /**
   * Called once what a delivery or a refresh read has been stored, so the
   * pages that show it fetch themselves again and find it (changes.ts).
   * `items` is true when issues or pull requests themselves were read, and
   * false when only pull requests' checks, reviews or the queue were.
   */
  /** `numbers`: the issues and pull requests a delivery read again or found gone, when it names them (changes.ts item facts). */
  changed?: (what: { items: boolean; numbers?: readonly number[] }) => void;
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
  /** A whole copy failed, and is not tried again before this moment. */
  let fullCopyNotBefore: Date | null = null;
  /** Why the last whole copy failed. Health keeps saying so while the catch-up read carries on. */
  let wholeCopyError: string | null = null;
  /** Items a delivery named that could not be read then; the next refresh reads them first. */
  const owed = new Set<number>();
  const skipped = (number: unknown, reason: string) => log(JSON.stringify({ event: "github_copy_item_skipped", number, reason }));
  const details = createPullDetails({ db, app, now, log });
  /** Word to the pages; whatever becomes of it, the copy carries on. */
  const tell = (what: { items: boolean; numbers?: readonly number[] }) => {
    try {
      changed(what);
    } catch (error) {
      log(JSON.stringify({ event: "github_copy_not_told", reason: error instanceof Error ? error.message : String(error) }));
    }
  };
  /** What reading pull request details is told to wait for is what every read waits for: one hourly allowance. */
  const allowanceBack = (at: Date | null) => {
    if (at && (!waitUntil || at > waitUntil)) waitUntil = at;
  };

  /**
   * The sub-issue order and "blocked by" links of what was just stored (`readOrder`). A spent allowance stops the read
   * that called it, as any read; one issue's failure is logged, and its next read, or the daily whole copy, tries again.
   */
  const order = (issues: readonly GithubIssue[]) =>
    readOrder(db, app, issues, (number, error) => log(JSON.stringify({ event: "github_copy_order_failed", number, reason: error instanceof Error ? error.message : String(error) })));

  /** Puts a failure in the journal and on Health. Returns Health's wording of it. */
  const failed = async (what: string, error: unknown) => {
    if (error instanceof GithubRefused && error.retryAt) waitUntil = error.retryAt;
    const reason = error instanceof Error ? error.message : String(error);
    log(JSON.stringify({ event: "github_copy_failed", what, reason }));
    const words = `${what}: ${reason}`.slice(0, 500);
    await db.query("update console.github_sync set last_error = $1, last_error_at = $2", [words, now()]).catch(() => {});
    return words;
  };

  /**
   * Walks everything changed since `from`, oldest change first, a page at a
   * time. An item changed during the walk moves to the end of the order and
   * is met again, so the walk ends caught up. Returns the newest change met.
   * `seen` collects every number the list named.
   */
  const walk = async (from: Date | null, afterPage: (cursor: Date) => Promise<void>, seen?: Set<number>): Promise<Date | null> => {
    let cursor = from;
    let page = 1;
    for (;;) {
      // A second earlier than the cursor: whether `since` includes its own
      // moment is not something to depend on, and a repeat costs nothing.
      const since = cursor ? `&since=${encodeURIComponent(new Date(cursor.getTime() - 1000).toISOString())}` : "";
      const { body } = await app.get<GithubIssue[]>(`/issues?state=all&sort=updated&direction=asc&per_page=${PAGE}&page=${page}${since}`);
      if (!Array.isArray(body)) throw new Error("GitHub's list of issues was not a list.");
      await storeItems(db, body, now(), skipped);
      await order(body);
      let newest: Date | null = null;
      for (const issue of body) {
        if (typeof issue?.number === "number") seen?.add(issue.number);
        const changed = new Date(issue?.updated_at ?? Number.NaN);
        if (!Number.isNaN(changed.getTime()) && (!newest || changed > newest)) newest = changed;
      }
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

  /** Reads one item again, or drops its row when GitHub says it is gone (404 and 410: deleted, or moved to another repository). */
  const readAgain = async (number: number) => {
    try {
      const { body } = await app.get<GithubIssue>(`/issues/${number}`);
      await storeItems(db, [body], now());
      await order([body]);
    } catch (error) {
      if (!isGone(error)) throw error;
      await db.query("delete from console.github_items where number = $1", [number]);
    }
  };

  /**
   * Drops the rows a whole list did not name. A row stored since the list
   * began is kept: it was made, or read again, while the list was being read.
   */
  const dropMissing = async (seen: ReadonlySet<number>, began: Date) => {
    const { rows } = await db.query<{ number: number }>("select number from console.github_items where copied_at < $1", [began]);
    const missing = rows.map((row) => row.number).filter((number) => !seen.has(number));
    if (missing.length === 0) return;
    if (missing.length > DROP_AT_MOST) {
      log(JSON.stringify({ event: "github_copy_kept_missing", missing: missing.length }));
      return;
    }
    await db.query("delete from console.github_items where number = any($1::int[]) and copied_at < $2", [missing, began]);
    log(JSON.stringify({ event: "github_copy_dropped", numbers: missing }));
  };

  /** The issues and pull requests themselves: the first copy, or the catch-up read and then the whole copy when it is due. */
  const readItems = async (): Promise<"full" | "caught_up"> => {
    const state = await copyState(db);
    let what = "the first copy";
    try {
      if (!state.fullCopyAt) {
        // Cut short, it carries on from where it had reached.
        const end = await walk(state.caughtUpTo, (cursor) =>
          db.query("update console.github_sync set caught_up_to = $1, last_read_at = $2", [cursor, now()]).then(() => {}),
        );
        await db.query(
          "update console.github_sync set full_copy_at = $1, last_read_at = $1, caught_up_to = greatest(caught_up_to, $2), last_error = null, last_error_at = null",
          [now(), end],
        );
        owed.clear();
        log(JSON.stringify({ event: "github_copied", items: (await copyState(db)).items }));
        return "full";
      }

      // The short reads first, so a whole copy that keeps failing never holds them up.
      what = "the catch-up read";
      for (const number of [...owed]) {
        try {
          await readAgain(number);
          owed.delete(number);
        } catch (error) {
          // A spent allowance stops everything. Anything else is one item's trouble, and it stays owed.
          if (error instanceof GithubRefused && error.retryAt) throw error;
          log(JSON.stringify({ event: "github_copy_still_owed", number, reason: error instanceof Error ? error.message : String(error) }));
        }
      }
      const end = await walk(state.caughtUpTo, () => Promise.resolve());
      // A whole copy that failed stays on Health until one succeeds: this read is not what it was waiting for.
      await db.query(
        "update console.github_sync set caught_up_to = greatest(caught_up_to, $1), last_read_at = $2::timestamptz, last_error = $3::text, last_error_at = case when $3::text is null then null else $2::timestamptz end",
        [end, now(), wholeCopyError],
      );
      const due = now().getTime() - state.fullCopyAt.getTime() > FULL_COPY_HOURS * 3_600_000;
      if (!due || (fullCopyNotBefore && fullCopyNotBefore > now())) return "caught_up";

      what = "the whole copy";
      fullCopyNotBefore = new Date(now().getTime() + FULL_COPY_RETRY_MINUTES * 60_000);
      const began = now();
      const seen = new Set<number>();
      const last = await walk(null, () => Promise.resolve(), seen);
      await dropMissing(seen, began);
      await db.query(
        "update console.github_sync set full_copy_at = $1, last_read_at = $1, caught_up_to = greatest(caught_up_to, $2), last_error = null, last_error_at = null",
        [now(), last],
      );
      fullCopyNotBefore = null;
      wholeCopyError = null;
      owed.clear();
      log(JSON.stringify({ event: "github_copied", items: (await copyState(db)).items }));
      return "full";
    } catch (error) {
      const words = await failed(what, error);
      if (what === "the whole copy") wholeCopyError = words;
      throw error;
    }
  };

  const refresh = () =>
    inTurn(async (): Promise<"full" | "caught_up" | "waiting"> => {
      if (waitUntil && waitUntil > now()) return "waiting";
      waitUntil = null;
      // After the items, because which pull requests are due is decided from them. Its failures are its own,
      // on their own line of Health, and the items' are theirs: a catch-up read that keeps failing does not
      // stop checks and reviews from being read. A spent allowance stops both.
      let read: "full" | "caught_up" | null = null;
      let failure: unknown = null;
      try {
        read = await readItems();
      } catch (error) {
        failure = error;
      }
      if (!(failure instanceof GithubRefused && failure.retryAt)) allowanceBack(await details.pass());
      // A catch-up read stores what changed since the last, and pull requests' details besides; whether anything
      // differs is not worked out, since a page that reads itself again and finds the same shows the same.
      tell({ items: read !== null });
      if (read === null) throw failure;
      return read;
    });

  /**
   * Reads the named items again, one request each, and drops the ones GitHub
   * says are gone. What could not be read is owed to the next refresh, and
   * the delivery is forgotten, so sending it again from the App's page is
   * taken as new.
   */
  const apply = (id: string, event: string, { read, gone }: Pick<Named, "read" | "gone">) =>
    inTurn(async () => {
      const left = new Set(read);
      try {
        for (const number of gone) await db.query("delete from console.github_items where number = $1", [number]);
        for (const number of read) {
          await readAgain(number);
          left.delete(number);
        }
      } catch (error) {
        for (const number of left) if (owed.size < OWED_AT_MOST) owed.add(number);
        await failed(`reading again after a ${event} delivery`, error);
        await db.query("delete from console.github_deliveries where id = $1", [id]).catch(() => {});
        // What was stored before the failure, and the failure itself on Health, are news too.
        tell({ items: true });
        return;
      }
      // Told as soon as the item is stored, so a page does not wait on its details to show it.
      if (read.length + gone.length > 0) tell({ items: true, numbers: [...read, ...gone] });
    });

  // Pull request details a delivery named, gathered for the next read (#7776). The first of a burst is read at once; the
  // rest wait for the window to end and are read together, each pull request once.
  const pending = { pulls: new Set<number>(), shas: new Set<string>(), queue: false };
  let detailsReadAt = -Infinity;
  let detailsLater: { timer: NodeJS.Timeout; done: Promise<void> } | null = null;
  const readPending = () =>
    inTurn(async () => {
      const pulls = [...pending.pulls];
      const shas = [...pending.shas];
      const queue = pending.queue;
      pending.pulls.clear();
      pending.shas.clear();
      pending.queue = false;
      if (pulls.length + shas.length === 0 && !queue) return;
      detailsReadAt = performance.now();
      const { retryAt, changed: moved, health } = await details.readNamed(pulls, shas, queue);
      allowanceBack(retryAt);
      // Only what a page would draw differently is news: a check delivery that confirms what is stored tells nobody. A read
      // that failed, or that cleared a failure, moves Health's line, which the same announce reaches.
      if (moved.length || health) tell({ items: false, numbers: moved });
    });
  /** Gathers what a delivery named, and settles when it has been read. */
  const readDetails = ({ pulls, shas, queue }: Pick<Named, "pulls" | "shas" | "queue">): Promise<void> => {
    for (const number of pulls) pending.pulls.add(number);
    for (const sha of shas) pending.shas.add(sha);
    pending.queue ||= queue;
    if (detailsLater) return detailsLater.done;
    const wait = detailsReadAt + detailsEveryMs - performance.now();
    if (wait <= 0) {
      // Marked read now, so a delivery arriving while this one waits its turn is gathered for the window's end.
      detailsReadAt = performance.now();
      return readPending();
    }
    let finish = () => {};
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const timer = setTimeout(() => {
      detailsLater = null;
      void readPending().finally(finish);
    }, wait);
    timer.unref();
    detailsLater = { timer, done };
    return done;
  };

  return {
    refresh,
    async deliver({ id, event, payload }) {
      // One statement, so a delivery is never remembered without being counted.
      const { rows } = await db.query<{ id: string }>(
        "with taken as (insert into console.github_deliveries (id, event, received_at) values ($1, $2, $3) on conflict (id) do nothing returning id), " +
          // Throttled (#7776, the 12-12 outage): a row that fails the test takes no lock, so in a CI burst at most one
          // delivery every few seconds waits on this one row instead of all of them holding a connection in line for it.
          `noted as (update console.github_sync set last_delivery_at = $3 where exists (select 1 from taken) and (last_delivery_at is null or last_delivery_at < $3::timestamptz - interval '${DELIVERY_NOTED_EVERY}')) ` +
          "select id from taken",
        [id, event, now()],
      );
      if (rows.length === 0) return { taken: false, settled: Promise.resolve() };
      if (event === "ping") log(JSON.stringify({ event: "github_ping", delivery: id }));
      const named = namedIn(event, payload);
      // The items first: details are stored only for a pull request the copy holds as open, and the read of them waits its turn behind this one.
      const items = named.read.length + named.gone.length > 0 ? apply(id, event, named) : Promise.resolve();
      const pulls = named.pulls.length + named.shas.length > 0 || named.queue ? readDetails(named) : Promise.resolve();
      return { taken: true, settled: Promise.all([items, pulls]).then(() => {}) };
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
