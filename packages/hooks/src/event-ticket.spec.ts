import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALENDAR_PICKS,
  calendarDay,
  calendarSchedule,
  readCalendarEvents,
  type CalendarScheduleInput,
  type ScheduleDay,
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

const input = (
  events: unknown[],
  now = NOW,
  required = false,
): CalendarScheduleInput => ({
  events: readCalendarEvents(events),
  tasks: [],
  birthdays: [],
  types: [{ id: "study", name: "Study", color: "teal" }],
  invited: () => true,
  required: () => required,
  now,
  picks: { ...DEFAULT_CALENDAR_PICKS },
});
const eventsOf = (days: ScheduleDay[]) =>
  days.flatMap((day) =>
    day.rows.flatMap((row) => (row.kind === "event" ? [row] : [])),
  );

/** The Schedule's events, under Whole chapter, each required if `required`. */
const rows = (...args: Parameters<typeof input>): EventRow[] =>
  eventsOf(calendarSchedule(input(...args)).days);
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

  /** Which one is big, and until when it says it goes. */
  const big = (...args: Parameters<typeof tickets>) =>
    tickets(...args)
      .filter(({ next }) => next)
      .map(({ title, until }) => [title, until]);
  const today = (hour: number, minute = 0) =>
    new Date(2026, 11, 3, hour, minute);

  it("is what is on now, while something is, and only one of two", () => {
    const two = [event("Open house", 0, 14, { calendar_only: true })];
    expect(big([...two, event("On", 0, 14)], today(14, 30))).toEqual([
      ["On", "Now, until 3:00 PM"],
    ]);
    expect(
      big([event("On", 0, 15), event("Too", 0, 15)], today(15, 30)),
    ).toEqual([["On", "Now, until 4:00 PM"]]);
  });

  it("moves on the moment an event ends, though its check-in stays open", () => {
    const evening = [event("Meeting", 0, 15), event("Dinner", 0, 19)];
    expect(big(evening, today(16, 5))).toEqual([["Dinner", "Until 8:00 PM"]]);
    expect(tickets(evening, today(16, 5))[0]!.over).toBe(true);
  });

  it("is never an all-day event, however many days it runs", () => {
    const week = event("Philanthropy week", 0, 0, {
      timing: "all_day",
      start_date: "2026-12-03",
      end_date: "2026-12-07",
      end_time: at(5, 0),
    });
    const days = tickets([week, event("Meeting", 0, 19)]);
    expect(days.filter(({ title }) => title === week.name)).toHaveLength(5);
    expect(big([week, event("Meeting", 0, 19)])).toEqual([
      ["Meeting", "Until 8:00 PM"],
    ]);
  });

  it("is drawn on Schedule alone: a day opened from Month has none", () => {
    const day = calendarDay(
      input([event("On", 0, 15)], today(15, 30)),
      "2026-12-03",
    );
    expect(eventsOf([day]).map(({ next, on }) => [next, on])).toEqual([
      [false, true],
    ]);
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

  it("keeps an event past midnight to one evening", () => {
    const [ticket] = tickets([event("Formal", 1, 22, { end_time: at(2, 1) })]);
    expect(ticket).toMatchObject({
      place: "Library · 5\u00a0points",
      until: "Until 1:00 AM",
    });
  });

  it("says the day one that lasts for days ends, on a small ticket too", () => {
    const retreat = event("Retreat", 1, 18, { end_time: at(3, 14) });
    const place = (now: Date) =>
      tickets([retreat], now).map((ticket) => [ticket.place, ticket.until]);
    expect(place(NOW)).toEqual([
      ["Until Sunday, December 6 · Library · 5\u00a0points", undefined],
    ]);
    // On its last day, the hour says enough.
    expect(place(new Date(2026, 11, 6, 9))[0]![0]).toMatch(/until 2:00 PM/);
  });

  it("says the days an all-day event runs, and not that it is all day", () => {
    const [ticket] = tickets([
      event("Break", 1, 0, {
        timing: "all_day",
        start_date: "2026-12-04",
        end_date: "2026-12-05",
        end_time: at(3, 0),
        location: null,
        point_value: 0,
      }),
    ]);
    expect(ticket).toMatchObject({
      time: "All day",
      place: "December 4 – December 5",
    });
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

  it("is read out with that it is on now", () => {
    const [row] = rows([event("Dinner", 0, 15)], new Date(2026, 11, 3, 15, 30));
    expect(eventTicketLabel(row!)).toMatch(/^Dinner, on now, /);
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
