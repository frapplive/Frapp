import { parseBareDateLocalMidnight } from "@repo/formatting";

/**
 * The pure half of the chat search filters (#3958): how a Date choice becomes
 * the two instants `GET /v1/search` takes, and how `from:` / `in:` typed in
 * the box is read. Today's web search draws all of it
 * (`chat-search-popover.tsx`); the new Frapp's search pane reads the Date
 * half (#6450), which is why it lives here and not beside either.
 */

export type SearchDatePreset = "any" | "today" | "7d" | "30d" | "custom";

export interface SearchDateFilter {
  preset: SearchDatePreset;
  /** `YYYY-MM-DD` from the custom range's first field; inclusive. */
  from?: string;
  /** `YYYY-MM-DD` from the custom range's second field; inclusive. */
  to?: string;
}

export const SEARCH_DATE_PRESETS: readonly {
  preset: SearchDatePreset;
  label: string;
}[] = [
  { preset: "any", label: "Any time" },
  { preset: "today", label: "Today" },
  { preset: "7d", label: "Last 7 days" },
  { preset: "30d", label: "Last 30 days" },
  { preset: "custom", label: "Custom" },
];

/**
 * A custom field's day, or `null` while it is unfinished. A date field reports
 * a complete value on every digit of the year (`0002`, `0020`, `0202`, `2026`),
 * and each would be a request of its own, the first three of them scans of
 * everything since the year 2. No message predates the product, so a year
 * before 2000 is a year still being typed.
 */
function customDay(value: string | undefined): Date | null {
  const day = value ? parseBareDateLocalMidnight(value) : null;
  return day && day.getFullYear() >= 2000 ? day : null;
}

/** Local midnight `days` calendar days from `day` (DST-safe: by date, not by 24h). */
function localMidnight(day: Date, days = 0): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
}

/**
 * The `after` / `before` instants for a Date choice.
 *
 * The API refuses a bare date because it cannot know whose midnight is meant
 * (`iso-instant.ts`), so the member's own local midnight is resolved here and
 * sent as an instant. "Last 7 days" starts at local midnight seven days ago,
 * so it holds today and the seven days before it. A custom range is inclusive
 * at both ends: `before` is the midnight that ends the last day. Ends given
 * backwards are read in order, and an unfinished field is no bound.
 */
export function searchDateBounds(
  filter: SearchDateFilter,
  now: Date,
): { after?: string; before?: string } {
  switch (filter.preset) {
    case "any":
      return {};
    case "today":
      return { after: localMidnight(now).toISOString() };
    case "7d":
      return { after: localMidnight(now, -7).toISOString() };
    case "30d":
      return { after: localMidnight(now, -30).toISOString() };
    case "custom": {
      let from = customDay(filter.from);
      let to = customDay(filter.to);
      if (from && to && from.getTime() > to.getTime()) [from, to] = [to, from];
      return {
        ...(from ? { after: from.toISOString() } : {}),
        ...(to ? { before: localMidnight(to, 1).toISOString() } : {}),
      };
    }
  }
}
