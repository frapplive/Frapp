import { inA, inB, type Row } from './tenant-scope.harness';

/**
 * Seed rows for a repository spec that pins a paged read (PostgREST caps a
 * response at `max_rows` with no error, so an unpaged chapter-wide read loses
 * rows past it). Read them through `createTenantHarness({ maxRows: 2 })`, so
 * five rows take three pages: a read that stops at the server cap returns two.
 *
 * Rows `2k` and `2k + 1` share `pagedAt(n)` (and whatever else the caller ties
 * on `Math.floor(n / 2)`), so only the read's tie-break orders a pair. Each
 * pair is seeded **opposite** the order the test expects: the harness sorts
 * stably, so a read that drops its tie-break hands the pair back in seed
 * order, and the test fails.
 */
export const PAGED_ROWS = 5;

export type PagedOrder = 'ascending' | 'descending';

/** A uuid whose order follows `n`, under a two-hex-digit `prefix`. */
export const pagedId = (prefix: string, n: number) =>
  `${prefix}000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A timestamp shared by rows `2k` and `2k + 1`. */
export const pagedAt = (n: number) =>
  new Date(Date.UTC(2026, 0, 1, 0, 0, Math.floor(n / 2))).toISOString();

/** `0 … PAGED_ROWS - 1` in the order a test expects them back. */
export const pagedNs = (expected: PagedOrder) => {
  const ns = Array.from({ length: PAGED_ROWS }, (_, n) => n);
  return expected === 'ascending' ? ns : ns.reverse();
};

/** Chapter A's ids, in the order a test expects them back. */
export const pagedIds = (expected: PagedOrder) =>
  pagedNs(expected).map((n) => pagedId('0a', n));

/**
 * `PAGED_ROWS` rows in chapter A (ids `pagedId('0a', n)`) and the same in
 * chapter B, with each tied pair seeded against `expected`.
 */
export function pagedRows(
  row: (n: number) => Row,
  expected: PagedOrder,
): Row[] {
  const against = pagedNs(
    expected === 'ascending' ? 'descending' : 'ascending',
  );
  return against.flatMap((n) => [
    inA({ id: pagedId('0a', n), ...row(n) }),
    inB({ id: pagedId('0b', n), ...row(n) }),
  ]);
}
