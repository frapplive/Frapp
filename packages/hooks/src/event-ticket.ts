import {
  CALENDAR_WORDS,
  type RequiredMark,
  type ScheduleRow,
} from "./calendar-view";

export type EventRow = Extract<ScheduleRow, { kind: "event" }>;

/** What stamps an event's ticket: how it went, or that it is required. */
function stampOf(row: { mark: RequiredMark | null; required: boolean }) {
  if (row.mark) {
    const { status, word } = row.mark;
    const ink =
      status === "done" ? "good" : status === "absent" ? "bad" : "plain";
    return { word, ink } as const;
  }
  return row.required
    ? ({ word: CALENDAR_WORDS.required, ink: "bad" } as const)
    : undefined;
}

/** An event's row as the ticket either app draws (`@repo/ui`'s `Ticket`). */
export function eventTicket(row: EventRow) {
  return {
    time: row.time,
    title: row.event.name,
    place: row.place,
    until: row.until,
    color: row.color ?? "plain",
    picture: row.picture,
    next: row.next,
    over: row.over,
    stamp: stampOf(row),
  } as const;
}

/** The same said aloud, whole: its hours, and that it is on now. */
export function eventTicketLabel(row: EventRow): string {
  return [
    row.event.name,
    row.now ? CALENDAR_WORDS.rowNow[row.now] : undefined,
    row.meta,
    stampOf(row)?.word,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * A day's rows as they are laid out, in their own order: tickets each on
 * their own, and what sits between them in one list.
 */
export function dayRuns<Row extends { kind: string }>(
  rows: readonly Row[],
): (
  | { tickets: true; rows: Extract<Row, { kind: "event" }>[] }
  | { tickets: false; rows: Exclude<Row, { kind: "event" }>[] }
)[] {
  const runs: { tickets: boolean; rows: Row[] }[] = [];
  for (const row of rows) {
    const tickets = row.kind === "event";
    const last = runs.at(-1);
    if (last?.tickets === tickets) last.rows.push(row);
    else runs.push({ tickets, rows: [row] });
  }
  return runs as ReturnType<typeof dayRuns<Row>>;
}
