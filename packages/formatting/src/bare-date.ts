/**
 * Protected cluster 2 — bare-date timezone parsing.
 *
 * A `YYYY-MM-DD` string has no time or offset. `new Date(value)` reads it as
 * **UTC midnight**, which renders as the previous calendar day west of
 * Greenwich. `formatClock` and `parseInstant` in `instant.ts` both parse
 * through `new Date(value)`, so both carry that defect. A bare `date` column
 * takes {@link formatBareDateMedium}, {@link formatBareDateShort}, or a house
 * display helper, never `formatClock` or `parseInstant`.
 *
 * Two *parsers* stay distinct on purpose — and {@link formatBareDateMedium}
 * and {@link formatBareDateShort} at the foot of this file are the cluster's
 * formatters over them:
 * - {@link parseBareDateLocalNoon} — `T12:00:00` (no Z). Local noon, which is
 *   the submitted calendar day in every zone, UTC−12 to UTC+14. Mobile
 *   service hours, invoices, task due dates, and {@link formatBareDateMedium} /
 *   {@link formatBareDateShort}.
 * - {@link parseBareDateLocalMidnight} — `T00:00:00` (no Z). Local midnight,
 *   for when the *instant* matters, not only the day: the Discord import sends
 *   it as "from this date" (`import-wizard.tsx`), where noon would drop the
 *   morning's messages. Web only (that, and the chat task card).
 *
 * Both now read the same local day, so neither can stand in for the other by
 * that test alone: noon is the one for display, midnight the one for a cutoff.
 *
 * Do not fold either into `parseInstant` / `new Date(value)`.
 *
 * Local, not UTC, because every caller reads the result in the device's zone:
 * `toLocaleDateString`, `dayDelta`'s local Y/M/D, the Dues chip's end of the
 * local day. Until #3026 this parsed at UTC noon (`T12:00:00Z`), which is
 * already the next local day at UTC+12 and east: an invoice due Sep 30 read
 * "Due Oct 1" in Auckland, and "Past due" on Oct 1 itself.
 */

import { parseInstant } from "./instant";

const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` at local noon, or `null` when the value is not a bare date. */
export function parseBareDateLocalNoon(value: string): Date | null {
  if (!BARE_DATE.test(value)) return null;
  return parseInstant(`${value}T12:00:00`);
}

/** `YYYY-MM-DD` at local midnight, or `null` when the value is not a bare date. */
export function parseBareDateLocalMidnight(value: string): Date | null {
  if (!BARE_DATE.test(value)) return null;
  return parseInstant(`${value}T00:00:00`);
}

/**
 * Bare `YYYY-MM-DD` at local noon; any other parseable instant via `new Date`.
 *
 * A full timestamp already carries its offset — appending `T12:00:00` to one
 * yields `NaN`. Callers that accept either shape (task due dates, chat cards)
 * use this rather than forcing the noon parse.
 */
export function parseInstantOrBareLocalNoon(value: string): Date | null {
  return parseBareDateLocalNoon(value) ?? parseInstant(value);
}

/**
 * A bare `YYYY-MM-DD` `date` column rendered with the month written out
 * (`"November 4, 2026"` in an English locale), or `"—"` when the value is
 * missing or unparseable. Parses bare dates at local noon via
 * {@link parseInstantOrBareLocalNoon} so the stored calendar day holds in
 * every zone, while still formatting a full timestamp if a column changes
 * shape. For a date that stands in a sentence rather than a column, such as a
 * chat hours card's "logged 2h on November 4, 2026", where web's and mobile's
 * cards must read the same.
 */
export function formatBareDateMedium(
  value: string | null | undefined,
): string {
  return formatParsed(value, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * A bare `YYYY-MM-DD` `date` column rendered short enough for a chip
 * (`"Sep 1, 2026"` in an English locale), or `"—"` when the value is missing
 * or unparseable. Parses bare dates at local noon via
 * {@link parseInstantOrBareLocalNoon} so the stored calendar day holds in
 * every zone. For a date a member picked as a filter's bound, such as
 * Documents' and chat search's custom range (`dateFilterLabel`), where the
 * stored `YYYY-MM-DD` would read as a database value.
 */
export function formatBareDateShort(
  value: string | null | undefined,
): string {
  return formatParsed(value, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatParsed(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions,
): string {
  if (!value) return "—";
  const parsed = parseInstantOrBareLocalNoon(value);
  return parsed ? parsed.toLocaleDateString(undefined, options) : "—";
}
