import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALENDAR_PICKS,
  calendarSchedule,
  readCalendarEvents,
  type CalendarScheduleInput,
  type ScheduleDay,
} from "./calendar-view";
import {
  eventOwnTicket,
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

/** The Calendar's events, everyone's, each required if `required`. */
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

  it("passes over a calendar-only event under way, for the next to start", () => {
    const fair = event("Open house", 0, 14, { calendar_only: true });
    expect(big([fair, event("Chapter", 0, 16)], today(14, 30))).toEqual([
      ["Chapter", "Until 5:00 PM"],
    ]);
    expect(big([fair], today(14, 30))).toEqual([]);
  });

  it("is a council's event only once it starts, as Now has it", () => {
    const until = (now: Date) => {
      const mixer = input([event("Mixer", 0, 19)], now);
      const council = { name: "Council", mine: true, needed: 0 };
      const events = mixer.events.map((one) => ({ ...one, council }));
      return eventsOf(calendarSchedule({ ...mixer, events }).days)[0]!.until;
    };
    expect(until(today(18, 52))).toBe("Until 8:00 PM");
    expect(until(today(19))).toBe("Now, until 8:00 PM");
  });

  it("says once when an event carried past midnight ends", () => {
    const [ticket] = tickets(
      [event("Formal", 0, 22, { end_time: at(1, 1) })],
      new Date(2026, 11, 4, 0, 30),
    );
    expect(ticket).toMatchObject({ next: true, until: undefined });
    expect(ticket!.place).toMatch(/until 1:00 AM/);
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

  it("is on the day it falls, and none is on a day gone by", () => {
    const { days } = calendarSchedule({
      ...input([event("Then", -2, 15), event("On", 0, 15)], today(15, 30)),
      from: "2026-12-01",
    });
    expect(eventsOf(days).map(({ next, on }) => [next, on])).toEqual([
      [false, false],
      [true, true],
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
    const [big, small] = tickets(
      [20, 21].map((hour) =>
        event(`At ${hour}`, 1, hour, { location: null, point_value: 0 }),
      ),
    );
    // The big one has a line of its own for when it ends.
    expect(big).toMatchObject({ place: undefined, until: "Until 9:00 PM" });
    expect(small!.place).toMatch(/9:00.*10:00/);
  });

  it("says a small ticket is on now, beside the big one", () => {
    const now = new Date(2026, 11, 3, 15, 30);
    const place = "Now, until 4:00 PM · Library · 5\u00a0points";
    const [, too] = tickets([event("On", 0, 15), event("Too", 0, 15)], now);
    expect(too).toMatchObject({ next: false, place });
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
    // Long over, it still ends on a day.
    const [past] = eventsOf(
      calendarSchedule({
        ...input([retreat], new Date(2026, 11, 20)),
        from: "2026-12-04",
      }).days,
    );
    expect(eventTicket(past!).place).toMatch(/^Until Sunday, December 6/);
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

  it("is plain with no type, and labeled when it is required", () => {
    const [ticket] = tickets(
      [event("Formal", 1, 20, { event_type_id: null })],
      NOW,
      true,
    );
    expect(ticket).toMatchObject({
      color: "plain",
      label: { word: "Required", ink: "bad" },
    });
  });

  it("says how a required event went, in the ink that means it", () => {
    const required = [
      ["PRESENT", "Attended", "good"],
      ["LATE", "Late", "plain"],
      ["EXCUSED", "Excused", "plain"],
      ["ABSENT", "Missed", "bad"],
    ] as const;
    for (const [status, word, ink] of required) {
      const { earlier } = calendarSchedule({
        ...input([event("Meeting", -1, 19)], NOW, true),
        picks: { ...DEFAULT_CALENDAR_PICKS, required: true },
        requiredEvents: [
          { event: event("Meeting", -1, 19), status, excuse_pending: false },
        ] as never,
      });
      expect(eventsOf(earlier).map((row) => eventTicket(row).label)).toEqual([
        { word, ink },
      ]);
    }
  });

  it("is read out with that it is on now", () => {
    const [row] = rows([event("Dinner", 0, 15)], new Date(2026, 11, 3, 15, 30));
    expect(eventTicketLabel(row!)).toMatch(/^Dinner, on now, /);
  });

  it("is read out whole: its name, its hours and its label", () => {
    const [row] = rows([event("Study hall", 1, 20)], NOW, true);
    const label = eventTicketLabel(row!);
    expect(label).toMatch(/^Study hall, .*8:00.*9:00.*Library.*, Required$/);
  });
});

describe("one event's own ticket", () => {
  const own = (over: object = {}, said: object = {}) =>
    eventOwnTicket(
      { name: "Formal", location: "Hall", start_time: at(1, 19), ...over },
      { color: "teal", ...said },
      NOW,
    );

  it("says its whole day, and its place with what else is said of it", () => {
    expect(own({}, { before: "Until 9:00 PM", after: "5 points" })).toEqual({
      time: "7:00 PM",
      title: "Formal",
      day: "Friday, December 4",
      place: "Until 9:00 PM · Hall · 5 points",
      color: "teal",
      label: undefined,
    });
    expect(own({ location: null }).place).toBeUndefined();
  });

  it("is marked required or tentative, and says both of one that is both", () => {
    const hedged = { is_tentative: true };
    expect(own(hedged).label).toEqual({ word: "Tentative", ink: "plain" });
    expect(own(hedged, { required: true })).toMatchObject({
      label: { word: "Required", ink: "bad" },
      place: "Tentative · Hall",
    });
  });
});
