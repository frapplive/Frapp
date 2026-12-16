import {
  type PostgrestErrorRecord,
  SupabaseQueryError,
} from './supabase-query-error';

export function escapeFilterValue(value: string): string {
  // PostgREST string quoting: surround with double quotes and escape internal
  // backslashes and double quotes.
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

/**
 * The value of an `in` filter over free text, for
 * `query.filter(column, 'in', inTextList(values))` (#7133).
 *
 * postgrest-js `.in()` quotes a value only when it holds `,`, `(` or `)`, and
 * never escapes `"` or `\` inside it, while PostgREST reads both as quoting
 * and escapes in an `in.(...)` list. So a folder named `Rush, "Fall" 2024`
 * went through `.in()` misread and matched nothing on the local stack, and
 * `A\B` came through only while it held no `,()` to get it quoted. Here
 * every value is quoted and escaped by {@link escapeFilterValue}, whatever it
 * holds. Ids, enums and constants keep `.in()`; any column of member- or
 * import-written text uses this. Repeats are dropped, as `.in()` does, so a
 * caller's batch costs what its distinct values cost.
 */
export function inTextList(values: readonly string[]): string {
  return `(${[...new Set(values)].map(escapeFilterValue).join(',')})`;
}

/**
 * Escapes a user-supplied string for use inside a `like`/`ilike` pattern.
 *
 * `%` and `_` are wildcards to Postgres, so an unescaped search for `50%`
 * matches every row and `a_c` matches `abc`. Backslash is Postgres's default
 * LIKE escape character, so it has to be escaped first or it would escape the
 * wrong thing.
 *
 * This is orthogonal to {@link escapeFilterValue}, which handles PostgREST's
 * own quoting for `.or()` filter strings — a value can need both.
 *
 * Not `*`: PostgREST reads `*` in a `like`/`ilike` value as `%` before
 * Postgres sees it, and no escape here turns it back into a literal. A value
 * that may hold one still over-matches, so a caller that needs an exact
 * answer re-checks the rows (`SupabaseInviteRepository.findPendingByEmail`).
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

/**
 * Copies a row without the named columns: the one way a repository drops a
 * column from a row before it leaves the data layer (a disclosure boundary,
 * see `stripBookmarkRow`). The row is copied, never mutated in place, and a
 * listed key the row does not carry is a no-op. `T` is the caller's claim about
 * what remains, so name it at the call site when the input is untyped.
 */
export function omitColumns<T>(row: object, columns: readonly string[]): T {
  const rest: Record<string, unknown> = { ...row };
  for (const column of columns) delete rest[column];
  return rest as T;
}

/** The shape every PostgREST query resolves to, narrowed to what paging needs. */
export interface PagedQueryResult<T> {
  data: T[] | null;
  error: PostgrestErrorRecord | null;
}

/**
 * One page of a paged read: rows `from` to `to`, and, when `withCount`, the
 * exact count of every matching row, which the query asks for by passing
 * `withCount ? { count: 'exact' } : undefined` to `select`. A reader that
 * ignores `withCount` still reads every row, one empty request later.
 */
export type PageReader<T> = (
  from: number,
  to: number,
  withCount: boolean,
) => PromiseLike<PagedQueryResult<T> & { count?: number | null }>;

/**
 * Runaway guard for {@link fetchAllPages}. Far above any legitimate read here —
 * the largest is a Discord import manifest — so crossing it means the backend
 * is not honouring the window, not that a chapter got big.
 */
const MAX_PAGED_ROWS = 1_000_000;

/**
 * Read a query's full result set, one `pageSize` page at a time.
 *
 * `page` must apply a **total** order. Offset paging over a non-unique sort key
 * has no guaranteed order between statements, so rows sharing a sort value
 * across a page boundary can come back twice or vanish entirely — a `.range()`
 * loop over an unstable order defeats the point of paging at all.
 *
 * Two rules make this correct against a server cap the caller cannot read, and
 * both are load-bearing:
 *
 * 1. **A short page proves nothing on its own.** Treating a *short* page as
 *    the end silently truncates the moment the server's `max_rows` sits below
 *    `pageSize` — the caller asks for `pageSize`, is handed the cap, and reads
 *    that as "no more rows". So the read ends on an empty page, or on a first
 *    page that holds every row: an uncapped read asks for the exact count with
 *    its first page (`withCount`, which `page` passes to `select`), and when
 *    that one statement returned all of them, there is nothing left to read
 *    (#5756). A list that fits one page is then one request, not two. Past the
 *    first page the count is not trusted to stop the read (the trade-off
 *    {@link fetchCountedPages} makes): an insert between pages shifts the
 *    window, so the read still runs to an empty page and repeats a row rather
 *    than drop one. A read under `limit` asks for no count, which would cover
 *    every matching row to return a few. Nor does one that passes
 *    `count: false`: a read that routinely spans several pages pays the count
 *    and still reads to an empty page, so it is cheaper without.
 * 2. **Advance by what arrived, never by what was asked for.** If the server
 *    capped the page, the un-returned tail of the requested window has not been
 *    read yet, and stepping over it drops those rows outright with no error.
 *
 * `pageSize` is therefore a request size, not an assumption about the server's
 * cap: a project whose "Max rows" is lower still reads correctly, it just takes
 * more trips. That matters because `supabase/config.toml` governs the *local*
 * stack only — the hosted project's cap is a dashboard setting no code here can
 * see.
 *
 * Errors are **thrown**, never swallowed, so partial reads cannot be mistaken
 * for complete ones. A failed page throws a `SupabaseQueryError`. A caller that
 * wants a different policy expresses it at its own call site
 * (`supabase-scheduled-jobs.repository.ts` catches and returns `[]`;
 * `supabase-chat-notification-preference.repository.ts` degrades one chunk).
 *
 * @param limit Optional ceiling on rows read. Callers that need to distinguish
 * "complete" from "stopped early" pass `limit + 1` and compare the row count
 * themselves; this helper does not infer truncation.
 */
export async function fetchAllPages<T>(
  page: PageReader<T>,
  {
    pageSize,
    limit,
    count = true,
  }: { pageSize: number; limit?: number; count?: boolean },
): Promise<T[]> {
  const { rows } = await readPages(page, {
    pageSize,
    limit,
    count: count && limit === undefined ? 'first-page' : 'none',
  });
  return rows;
}

/**
 * {@link fetchAllPages}, and with `count` a read that also learns its total
 * (#5746). Both rules of `fetchAllPages` hold: it advances by what arrived,
 * and without a count only an empty page (or `limit`) ends the read.
 *
 * With `count`, the first page asks PostgREST for the exact count of the
 * matching rows (`withCount`), so the loop stops once it holds them all, or
 * `limit` of them, however short the server's cap makes each page, with no
 * empty page after. A page that comes back empty still ends the read. When
 * to count:
 *
 * - **The caller wants the total**, which then costs no request of its own.
 * - **An uncapped read of several pages that tolerates the trade-off below**,
 *   to save its terminating empty page. A read that fits one page is one
 *   request through `fetchAllPages` too (#5756), without the trade-off.
 * - **Not** a capped read whose total is thrown away: it already stops once
 *   `limit` rows arrived, and the count is a second pass over every matching
 *   row on the database.
 *
 * The trade-off: the read stops at a count taken with the first page, so on a
 * read of several pages, a row inserted before the window between two pages
 * shifts it and the last row is dropped, where `fetchAllPages` would read
 * one row twice. Count only a read that tolerates that, as a list a member
 * reloads does.
 *
 * `total` is how many rows matched when the first page was read, before
 * `limit`; null when the read was not counted (or the backend sent no count,
 * which none here does).
 */
export async function fetchCountedPages<T>(
  page: PageReader<T>,
  {
    pageSize,
    limit,
    count = true,
  }: { pageSize: number; limit?: number; count?: boolean },
): Promise<{ rows: T[]; total: number | null }> {
  return readPages(page, { pageSize, limit, count: count ? 'all' : 'none' });
}

/**
 * The one paging loop behind {@link fetchAllPages} and
 * {@link fetchCountedPages}. `count` says what the exact count, asked for with
 * the first page, may end: `'all'` stops once every counted row arrived;
 * `'first-page'` stops only when the first page already held them all, and
 * otherwise reads to an empty page; `'none'` asks for no count.
 */
async function readPages<T>(
  page: PageReader<T>,
  {
    pageSize,
    limit,
    count,
  }: { pageSize: number; limit?: number; count: 'all' | 'first-page' | 'none' },
): Promise<{ rows: T[]; total: number | null }> {
  const rows: T[] = [];
  let total: number | null = null;
  const ceiling = () =>
    Math.min(
      limit ?? Number.POSITIVE_INFINITY,
      count === 'all'
        ? (total ?? Number.POSITIVE_INFINITY)
        : Number.POSITIVE_INFINITY,
    );

  for (let from = 0; from < ceiling();) {
    // Terminating on an empty page means a backend that ignored the
    // window would hand back a full page forever, so the loop is bounded too —
    // the same guard, for the same reason, as `listEntries` in
    // `infrastructure/storage/supabase-storage.service.ts`. Most callers pass
    // no `limit`, and the scheduled sweeps among them run inside a cron;
    // failing loudly at an absurd row count beats hanging a tick.
    if (rows.length > MAX_PAGED_ROWS) {
      throw new Error(
        `Paged read exceeded ${MAX_PAGED_ROWS} rows; refusing to page further`,
      );
    }
    const withCount = count !== 'none' && from === 0;
    const to = Math.min(from + pageSize, limit ?? Number.POSITIVE_INFINITY) - 1;
    const result = await page(from, to, withCount);
    // Wrapped like every other query failure (#1264). The wrapper keeps `code`
    // and `hint`, which is what a caller branching on the failure reads, and
    // drops `details`, the row values.
    if (result.error) throw new SupabaseQueryError(result.error);
    if (withCount && typeof result.count === 'number') total = result.count;

    const batch = result.data ?? [];
    rows.push(...batch);
    if (batch.length === 0) break;
    // The first page's own statement counted every matching row, so a first
    // page that holds them all is the whole read (#5756).
    if (withCount && total !== null && batch.length >= total) break;
    from += batch.length;
  }

  return { rows, total };
}

/**
 * Read a query's full result set by its `id`, one page at a time: each page is
 * the rows after the last id read (`id > last`, ordered by id, see `page`'s
 * `after`), until a page comes back empty. Prefer it to `fetchAllPages` for a
 * table that can change while it is read: an offset shifts when a row is added
 * or deleted before it, so the next page repeats a row or skips one, where a
 * row after the last id is read once or not at all. A row added during the
 * read may or may not be in the result; no row that was there throughout is
 * missed or read twice. The caller sorts the result if it wants another order.
 *
 * `page` must filter `id > after` when `after` is set, order by `id`
 * ascending, and limit the page. The same two rules as `fetchAllPages` hold:
 * only an empty page ends the read, since a server cap below the asked-for
 * size makes every page short.
 *
 * The one other ending, as in `fetchAllPages`: `withCount` is true for the
 * first page only, and a `page` that then asks PostgREST for the exact count
 * (`{ count: 'exact' }`) lets a first page that already holds every row end
 * the read with no empty request after. The count and the rows come from one
 * statement, so this stop can't drop a row; past the first page the count is
 * ignored. A hot read that usually fits one page counts (the chapter roster,
 * #4410); a `page` that ignores `withCount` reads exactly as before.
 */
export async function fetchAllById<T extends { id: string }>(
  page: (
    after: string | null,
    withCount: boolean,
  ) => PromiseLike<PagedQueryResult<T> & { count?: number | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    if (rows.length > MAX_PAGED_ROWS) {
      throw new Error(
        `Paged read exceeded ${MAX_PAGED_ROWS} rows; refusing to page further`,
      );
    }
    const first = after === null;
    const { data, error, count } = await page(after, first);
    if (error) throw new SupabaseQueryError(error);
    const batch = data ?? [];
    if (batch.length === 0) return rows;
    rows.push(...batch);
    if (first && typeof count === 'number' && rows.length >= count) {
      return rows;
    }
    after = batch[batch.length - 1].id;
  }
}

/**
 * A to-one embed's row. PostgREST returns a many-to-one embed as an object,
 * but an array when it resolves the relationship the other way (and the
 * mocked client in tests may hand back either), so readers accept both
 * rather than depending on which side it picked.
 */
export function toOneEmbed<T>(value: T | T[] | null | undefined): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}
