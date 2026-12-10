/** The owner's time zone. Every date a page writes, and the day on an "Asked by" line, is a day there. */
export const ZONE = "America/New_York";

/** The day as the tracker writes it, 2026-12-04, in the owner's time zone. */
export const dayIn = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

/** What the owner's clock and calendar read at a moment, written as if it were UTC: the way to do sums on local time. */
export function wallIn(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .formatToParts(date)
    .reduce<Record<string, number>>((all, part) => ({ ...all, [part.type]: Number(part.value) }), {});
  return Date.UTC(parts.year ?? 0, (parts.month ?? 1) - 1, parts.day ?? 1, parts.hour ?? 0, parts.minute ?? 0, parts.second ?? 0);
}

/**
 * The midnights `count` days begin at, oldest first, today last. Each one is
 * worked out from its own day, so a day the clocks change is 23 or 25 hours.
 */
export function dayStartsFor(now: Date, count: number): Date[] {
  const starts = [dayStart(now)];
  // Noon of the day before is inside that day, whatever the clocks did.
  while (starts.length < count) starts.unshift(dayStart(new Date((starts[0] as Date).getTime() - 12 * 3_600_000)));
  return starts;
}

/**
 * The moment the owner's clock reads `wall` (a wall time written as UTC, as `wallIn` gives). The zone's offset is read at
 * the answer itself, twice, for a day the clocks change. A time the clocks skip (02:30 on the spring change) is the
 * moment an hour later (03:30); one they repeat (01:30 on the autumn change) is its first pass.
 */
export function momentAt(wall: number): Date {
  const ahead = (at: number) => wallIn(new Date(at)) - at;
  const at = wall - ahead(wall - ahead(wall));
  // In the skipped hour the clock never reads `wall`: the sum lands an hour early, before the change.
  return new Date(wallIn(new Date(at)) === wall ? at : at + 3_600_000);
}

/** The moment the day `date` falls on began, in the owner's time zone: what "today" counts from. */
export function dayStart(date: Date): Date {
  return momentAt(Date.parse(`${dayIn(date)}T00:00:00Z`));
}

/** A time in the owner's zone, as "Dec 5, 18:00": when a usage limit lifts, wherever that is said. */
export const clock = (date: Date) =>
  new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
