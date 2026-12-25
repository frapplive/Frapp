import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALENDAR_PICKS,
  calendarSchedule,
  readCalendarEvents,
} from "./calendar-view";
import {
  dayRuns,
  eventTicket,
  eventTicketLabel,
  type EventRow,
} from "./event-ticket";

const NOW = new Date(2026, 11, 3, 12, 0); // Thursday, December 3, noon
const at = (offset: number, hour: number, minute = 0) =>
  new Date(2026, 11, 3 + offset, hour, minute).toISOString();

const event = (
  name: string,
  offset: number,
  hour: number,
  extra: Record<string, unknown> = {},
) => ({
  id: name,
  name,
  location: "Library",
  start_time: at(offset, hour),
  end_time: at(offset, hour + 1),
  point_value: 5,
  event_type_id: "study",
  ...extra,
});

/** The Schedule's events, under Whole chapter, each required if `required`. */
function rows(events: unknown[], now = NOW, required = false): EventRow[] {
  return calendarSchedule({
    events: readCalendarEvents(events),
    tasks: [],
    birthdays: [],
    types: [{ id: "study", name: "Study", color: "teal" }],
    invited: () => true,
    required: () => required,
    now,
    picks: { ...DEFAULT_CALENDAR_PICKS },
  }).days.flatMap((day) =>
    day.rows.flatMap((row) => (row.kind === "event" ? [row] : [])),
  );
}
const tickets = (...args: Parameters<typeof rows>) =>
  rows(...args).map(eventTicket);

describe("the ticket coming up", () => {
  it("is the first still to start, and only that one", () => {
    const drawn = tickets([
      event("Over", 0, 9),
      event("Next", 0, 15),
      event("Later", 1, 9),
    ]);
    expect(drawn.map(({ title, next, over }) => [title, next, over])).toEqual([
      ["Over", false, true],
      ["Next", true, false],
      ["Later", false, false],
    ]);
    expect(drawn[1]!.until).toBe("Until 4:00 PM");
  });

  it("is what is on now, while something is", () => {
    const on = { calendar_only: true };
    const drawn = tickets(
      [event("On", 0, 15, on), event("After", 0, 17, on)],
      new Date(2026, 11, 3, 15, 30),
    );
    expect(drawn.map(({ title, next }) => [title, next])).toEqual([
      ["On", true],
      ["After", false],
    ]);
    expect(drawn[0]!.until).toBe("Now, until 4:00 PM");
  });
});

describe("what a ticket says", () => {
  it("leaves out the hour its stub says, and keeps the points on one line", () => {
    const [ticket] = tickets([event("Study hall", 1, 20)]);
    expect(ticket).toMatchObject({
      time: "8:00 PM",
      place: "Library · 5\u00a0points",
      color: "teal",
    });
  });

  it("says the hours where there is no place and no points", () => {
    const [ticket] = tickets([
      event("Study hall", 1, 20, { location: null, point_value: 0 }),
    ]);
    expect(ticket!.place).toMatch(/8:00.*9:00/);
  });

  it("is plain with no type, and stamped when it is required", () => {
    const [ticket] = tickets(
      [event("Formal", 1, 20, { event_type_id: null })],
      NOW,
      true,
    );
    expect(ticket).toMatchObject({
      color: "plain",
      stamp: { word: "Required", ink: "bad" },
    });
  });

  it("is read out whole: its name, its hours and its stamp", () => {
    const [row] = rows([event("Study hall", 1, 20)], NOW, true);
    const label = eventTicketLabel(row!);
    expect(label).toMatch(/^Study hall, .*8:00.*9:00.*Library.*, Required$/);
  });
});

describe("dayRuns", () => {
  it("keeps the day's order, tickets apart from what sits in a list", () => {
    const row = (kind: string, key: string) => ({ kind, key });
    const runs = dayRuns([
      row("event", "a"),
      row("task", "b"),
      row("task", "c"),
      row("event", "d"),
      row("event", "e"),
    ]);
    expect(
      runs.map((run) => [run.tickets, run.rows.map((r) => r.key)]),
    ).toEqual([
      [true, ["a"]],
      [false, ["b", "c"]],
      [true, ["d", "e"]],
    ]);
  });
});
