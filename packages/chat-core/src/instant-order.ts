/**
 * Ordering a conversation's rows by when they were written (#7581).
 *
 * A row's `created_at` is a Postgres `timestamptz` with microseconds. The REST
 * reads serialize it as ISO (`2026-12-10T00:13:58.123456+00:00`), but
 * Postgres's own text form (`2026-12-10 00:13:58.123456+00`) is also a valid
 * spelling of it, and comparing the two as text puts every space-form row
 * before every ISO row on the same UTC date, because `' '` sorts before `'T'`.
 * A cache that placed rows by text compare drew yesterday evening's message
 * (an early-UTC-morning row) under today's on that exact edge. Hermes also
 * refuses to parse the space form, so a day line keyed on it went missing.
 *
 * So every row is rewritten to ISO as it enters the cache
 * (`normalizeInstant`), and rows are placed by the instant they name
 * (`compareInstants`), never by their text.
 */

const POSTGRES_TEXT_FORM =
  /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)(Z|[+-]\d{2}(?::?\d{2})?)$/;

/**
 * The ISO spelling of a timestamp in Postgres's text form, keeping its
 * microseconds: the space becomes `T` and a bare-hour offset gains its
 * minutes. Anything else (ISO already, or unreadable) is returned as it is.
 */
export function normalizeInstant(value: string): string {
  const match = POSTGRES_TEXT_FORM.exec(value);
  if (!match) return value;
  const [, date, time, zone] = match as unknown as [
    string,
    string,
    string,
    string,
  ];
  let offset = zone;
  if (zone !== "Z") {
    const sign = zone.slice(0, 3);
    const minutes = zone.slice(3).replace(":", "");
    offset = `${sign}:${minutes || "00"}`;
  }
  return `${date}T${time}${offset}`;
}

/** A timestamp's whole microseconds past its millisecond (0–999). */
function subMillisecond(value: string): number {
  const fraction = /\.(\d+)/.exec(value)?.[1];
  if (!fraction || fraction.length <= 3) return 0;
  return Number(fraction.slice(3, 6).padEnd(3, "0"));
}

/**
 * Epoch milliseconds of a timestamp in either spelling. An unreadable one
 * sorts last, where a row the client can't date does least harm: it can't
 * push a dated row out of its place.
 */
export function instantMs(value: string): number {
  const ms = Date.parse(normalizeInstant(value));
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
}

/**
 * Orders two timestamps by the instant they name, down to the microsecond,
 * whatever their spelling or offset. Negative when `a` is earlier, positive
 * when later, `0` when they name the same instant.
 */
export function compareInstants(a: string, b: string): number {
  const ma = instantMs(a);
  const mb = instantMs(b);
  if (ma !== mb) return ma < mb ? -1 : 1;
  return subMillisecond(a) - subMillisecond(b);
}
