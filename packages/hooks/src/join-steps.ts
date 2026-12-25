/**
 * What joining leaves behind it, the same on web and the phone: the visit that
 * asks a member for their name alone (#8209), and the "moved in" tiles in the
 * chapter's channel. Joining's own steps are `./use-invite-flow` and
 * `./use-welcome-flow`.
 */

import { calendarDayKey, dayDividerLabel } from "@repo/chat-core/grouping";

/**
 * The address param the gate's `real-name` answer adds to `/welcome`
 * (`/welcome?only=name`) on both apps, which asks for the name and no more.
 */
export const NAME_ONLY_PARAM = "only";
export const NAME_ONLY_VALUE = "name";

/** Whether `/welcome`'s `only` param asks for the name alone. */
export function isNameOnlyVisit(
  only: string | readonly string[] | null | undefined,
): boolean {
  return (Array.isArray(only) ? only[0] : only) === NAME_ONLY_VALUE;
}

/** How long a "moved in" tile stays in the chapter's channel. */
export const MOVED_IN_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A member who moved in, as the chapter's channel draws them. */
export type MovedIn = {
  id: string;
  name: string;
  at: string;
  photo: string | null;
};

/**
 * The members who moved in over the last `MOVED_IN_DAYS`, oldest first, from
 * the house's read (`GET /v1/house`'s `joined_at`). The tile is drawn in the
 * channel, never stored: no message row is written for it.
 */
export function movedInArrivals(
  members: readonly {
    id: string;
    display_name?: string | null;
    avatar_url?: string | null;
    joined_at?: string | null;
  }[],
  options: { now?: Date; days?: number } = {},
): MovedIn[] {
  const now = (options.now ?? new Date()).getTime();
  const days = options.days ?? MOVED_IN_DAYS;
  return members
    .flatMap((member) => {
      const name = member.display_name?.trim();
      const at = member.joined_at ? Date.parse(member.joined_at) : NaN;
      if (!name || !Number.isFinite(at)) return [];
      if (at > now || now - at > days * DAY_MS) return [];
      return [
        {
          id: member.id,
          name,
          at: member.joined_at as string,
          photo: member.avatar_url ?? null,
        },
      ];
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * Where each tile sits among a conversation's rows (oldest first): before
 * the first row sent after the member moved in, or after the last row
 * (`rows.length`). A tile older than the loaded window is left out while
 * older history may still hold its place, so it never lands at the top of
 * a page it doesn't belong on.
 */
export function placeMovedIn(
  rowTimes: readonly string[],
  arrivals: readonly MovedIn[],
  options: { hasOlder?: boolean } = {},
): Map<number, MovedIn[]> {
  const placed = new Map<number, MovedIn[]>();
  const times = rowTimes.map((time) => Date.parse(time));
  for (const arrival of arrivals) {
    const at = Date.parse(arrival.at);
    if (options.hasOlder && times.length > 0 && at < times[0]!) continue;
    let index = times.findIndex((time) => time > at);
    if (index < 0) index = times.length;
    placed.set(index, [...(placed.get(index) ?? []), arrival]);
  }
  return placed;
}

/**
 * Where the tiles placed before one row (or after the last) sit among the
 * day lines: each tile goes under its own day, with a day line over the
 * first tile of a day the row above didn't carry, and the row below skips
 * its own day line when a tile already drew it. `prevAt` is the row above
 * (none at the top of the history), `rowAt` the row below (none after the
 * last). Placement is by the oldest-first index (`placeMovedIn`).
 */
export function arrivalDays(
  arrivals: readonly MovedIn[],
  prevAt: string | undefined,
  rowAt: string | undefined,
): {
  tiles: { arrival: MovedIn; dayLine: string | null }[];
  rowDayDrawn: boolean;
} {
  const above = prevAt === undefined ? null : calendarDayKey(prevAt);
  let day = above;
  const tiles = [...arrivals]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map((arrival) => {
      const own = calendarDayKey(arrival.at);
      const dayLine =
        own !== null && own !== day ? dayDividerLabel(arrival.at) : null;
      if (own !== null) day = own;
      return { arrival, dayLine };
    });
  const rowDayDrawn =
    rowAt !== undefined && day !== above && calendarDayKey(rowAt) === day;
  return { tiles, rowDayDrawn };
}
