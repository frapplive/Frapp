import { localIsoDate, parseBareDateLocalNoon } from "@repo/formatting";
import {
  councilEventWebHref,
  councilVisitWebHref,
  eventWebHref,
} from "@repo/validation";
import type { RecordKind } from "../shell/opens-as";

/** What a row of Calendar's opens, for Up and Down: a posting is passed by. */
export const CALENDAR_STEPS: readonly RecordKind[] = [
  "event",
  "council-visit",
  "task",
];

/** A day named in the address: `?day=2026-12-14`, or nothing. */
export function validDayParam(value: string | null): string | undefined {
  // Round-tripped, so a day the calendar has no such date for (February 31)
  // is no day at all, not March 3 drawn twice.
  const at = value ? parseBareDateLocalNoon(value) : null;
  return at && localIsoDate(at) === value ? value : undefined;
}

/**
 * Where a row in the list opens its event: the chapter's own, its council's
 * as the chapter sees it, or, on a council's own Calendar, as it runs it.
 */
export function eventRowHref({
  id,
  council,
  own,
}: {
  id: string;
  council?: unknown;
  own?: unknown;
}): string {
  if (own) return councilEventWebHref(id);
  return council ? councilVisitWebHref(id) : eventWebHref(id);
}
