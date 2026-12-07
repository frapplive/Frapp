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

/** The moment the day `date` falls on began, in the owner's time zone: what "today" counts from. */
export function dayStart(date: Date): Date {
  const midnight = Date.parse(`${dayIn(date)}T00:00:00Z`);
  // How far the zone's clock is from UTC, read at the answer itself: the second pass is for a day the clocks change.
  const ahead = (at: number) => wallIn(new Date(at)) - at;
  return new Date(midnight - ahead(midnight - ahead(midnight)));
}

/** "Tue 1:00 PM": a moment within the week or so ahead, on the owner's clock. */
export const clockIn = (date: Date) =>
  new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: ZONE })
    .format(date)
    // Newer ICU data puts a narrow no-break space before AM and PM, and may put a comma after the day.
    .replace(/\u202f/g, " ")
    .replace(",", "");
