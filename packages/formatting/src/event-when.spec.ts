import { describe, expect, it } from "vitest";
import {
  eventRunsIntoToday,
  formatContinuingRowTime,
  formatEventDay,
  formatEventDayTime,
  formatEventDayOwner,
  formatEventRelativeWhen,
  formatEventStartsAt,
  formatEventRowTime,
  formatEventStart,
  formatEventStubWhen,
  formatEventWhen,
} from "./event-when";

// Package tests run in America/Los_Angeles. Wednesday, November 25, 2026.
const now = new Date("2026-11-25T10:00:00-08:00");

const allDay = (start: string, end?: string) => ({
  timing: "all_day",
  start_date: start,
  end_date: end ?? start,
  // The saver's midnights, in another zone: never what's shown.
  start_time: `${start}T05:00:00Z`,
  end_time: `${end ?? start}T05:00:00Z`,
});

describe("formatEventWhen", () => {
  it("reads a timed event as formatEventWindow does", () => {
    expect(
      formatEventWhen(
        {
          start_time: "2026-11-25T19:00:00-08:00",
          end_time: "2026-11-25T20:00:00-08:00",
        },
        now,
      ),
    ).toBe("Tonight · 7:00 – 8:00 PM");
  });

  it("reads a one-day event by its day, never its midnight", () => {
    expect(formatEventWhen(allDay("2026-11-25"), now)).toBe("Today · All day");
    expect(formatEventWhen(allDay("2026-11-26"), now)).toBe(
      "Tomorrow · All day",
    );
    expect(formatEventWhen(allDay("2026-11-28"), now)).toBe(
      "Saturday · All day",
    );
    expect(formatEventWhen(allDay("2026-12-14"), now)).toBe(
      "Monday, December 14 · All day",
    );
  });

  it("reads a span as its first and last day", () => {
    expect(formatEventWhen(allDay("2027-01-22", "2027-02-12"), now)).toBe(
      "January 22, 2027 – February 12, 2027",
    );
    expect(formatEventWhen(allDay("2026-12-01", "2026-12-04"), now)).toBe(
      "December 1 – December 4",
    );
  });

  it("says Time TBD for a day whose time isn't set", () => {
    expect(
      formatEventWhen(
        { timing: "time_tbd", start_date: "2026-11-27", end_date: null },
        now,
      ),
    ).toBe("Friday · Time TBD");
  });
});

describe("formatEventDayTime", () => {
  it("writes the full date", () => {
    expect(formatEventDayTime(allDay("2026-12-14"), now)).toBe(
      "Monday, December 14 · All day",
    );
    expect(formatEventDayTime(allDay("2026-12-01", "2026-12-04"), now)).toBe(
      "Tuesday, December 1 – Friday, December 4",
    );
  });
});

describe("formatEventDay", () => {
  it("is the whole day, a span's first and last, and never its hours", () => {
    expect(
      formatEventDay({ start_time: "2027-01-02T19:00:00-08:00" }, now),
    ).toBe("Saturday, January 2, 2027");
    expect(formatEventDay(allDay("2026-12-05"), now)).toBe(
      "Saturday, December 5",
    );
    expect(formatEventDay(allDay("2026-12-01", "2026-12-03"), now)).toBe(
      "Tuesday, December 1 – Thursday, December 3",
    );
    expect(formatEventDay({ timing: "all_day" }, now)).toBeNull();
  });
});

describe("formatEventStubWhen", () => {
  it("is the weekday and hour, for a stub that has the date", () => {
    expect(
      formatEventStubWhen({ start_time: "2026-11-21T19:00:00-08:00" }, now),
    ).toBe("Saturday at 7:00 PM");
    expect(
      formatEventStubWhen({ start_time: "2026-11-25T19:00:00-08:00" }, now),
    ).toBe("Today at 7:00 PM");
    // January is the next one, but the stub has no year to say of a later day.
    expect(
      formatEventStubWhen({ start_time: "2027-01-02T19:00:00-08:00" }, now),
    ).toBe("Saturday at 7:00 PM");
    expect(
      formatEventStubWhen({ start_time: "2027-11-20T19:00:00-08:00" }, now),
    ).toBe("Saturday, November 20, 2027 at 7:00 PM");
  });

  it("is the weekday alone for a dated event, and a span's first and last day", () => {
    expect(formatEventStubWhen(allDay("2026-12-05"), now)).toBe("Saturday");
    expect(formatEventStubWhen(allDay("2026-12-01", "2026-12-03"), now)).toBe(
      "December 1 – December 3",
    );
    expect(formatEventStubWhen({ timing: "all_day" }, now)).toBeNull();
  });
});

describe("formatEventStart", () => {
  it("is the hour of a timed event, and the word of one with none", () => {
    expect(
      formatEventStart({ start_time: new Date(2026, 10, 6, 19).toISOString() }),
    ).toBe("7:00 PM");
    expect(formatEventStart({ timing: "all_day" })).toBe("All day");
    expect(formatEventStart({ timing: "time_tbd" })).toBe("Time TBD");
  });
});

describe("formatEventRowTime", () => {
  it("is the time range, or the word, under a day heading", () => {
    expect(
      formatEventRowTime(
        {
          start_time: "2026-11-25T19:00:00-08:00",
          end_time: "2026-11-25T21:00:00-08:00",
        },
        now,
      ),
    ).toBe("7:00 – 9:00 PM");
    expect(formatEventRowTime(allDay("2026-11-25"), now)).toBe("All day");
    expect(
      formatEventRowTime({ timing: "time_tbd", start_date: "2026-11-27" }, now),
    ).toBe("Time TBD");
    expect(formatEventRowTime(allDay("2026-12-01", "2026-12-04"), now)).toBe(
      "All day · December 1 – December 4",
    );
  });
});

describe("an event running past midnight (#5879)", () => {
  // 12:02 AM on Wednesday, November 25, 2026.
  const justAfterMidnight = new Date(2026, 10, 25, 0, 2);
  const overnight = {
    start_time: new Date(2026, 10, 24, 22, 0).toISOString(),
    end_time: new Date(2026, 10, 25, 1, 0).toISOString(),
  };

  it("runs into today while it lasts, and says since when and until when", () => {
    expect(eventRunsIntoToday(overnight, justAfterMidnight)).toBe(true);
    expect(formatContinuingRowTime(overnight, justAfterMidnight)).toBe(
      "Started yesterday · until 1:00 AM",
    );
  });

  it("names the end's day when it lets out after today", () => {
    const retreat = {
      start_time: new Date(2026, 10, 23, 18, 0).toISOString(),
      end_time: new Date(2026, 10, 26, 12, 0).toISOString(),
    };
    expect(formatContinuingRowTime(retreat, justAfterMidnight)).toBe(
      "Started Monday, November 23 · until tomorrow at 12:00 PM",
    );
  });

  it("stays carried through check-in's grace after it ends, saying it ended", () => {
    // Ended at 1:00 AM; check-in takes 15 minutes' grace.
    const grace = new Date(2026, 10, 25, 1, 10);
    expect(formatContinuingRowTime(overnight, grace)).toBe(
      "Started yesterday · ended 1:00 AM",
    );
    // An event that takes no attendance has no grace.
    expect(
      eventRunsIntoToday({ ...overnight, calendar_only: true }, grace),
    ).toBe(false);
  });

  it("is not carried once check-in closes, when it started today, or when dated", () => {
    const over = new Date(2026, 10, 25, 1, 16);
    expect(eventRunsIntoToday(overnight, over)).toBe(false);
    expect(formatContinuingRowTime(overnight, over)).toBeNull();
    const today = {
      start_time: new Date(2026, 10, 25, 0, 0).toISOString(),
      end_time: new Date(2026, 10, 25, 2, 0).toISOString(),
    };
    expect(eventRunsIntoToday(today, justAfterMidnight)).toBe(false);
    expect(
      eventRunsIntoToday(allDay("2026-11-24", "2026-11-26"), justAfterMidnight),
    ).toBe(false);
    expect(
      eventRunsIntoToday(
        { start_time: overnight.start_time, end_time: null },
        justAfterMidnight,
      ),
    ).toBe(false);
  });
});

describe("formatEventRelativeWhen", () => {
  it("says the day relative to now", () => {
    expect(formatEventRelativeWhen(allDay("2026-11-24"), now)).toBe(
      "Yesterday · All day",
    );
    expect(formatEventRelativeWhen(allDay("2026-12-14"), now)).toBe(
      "December 14 · All day",
    );
  });
});

describe("formatEventStartsAt and formatEventDayOwner (#7689)", () => {
  const now = new Date(2026, 11, 10, 12, 0);
  const timed = (day: number, hour: number, minute = 0) => ({
    start_time: new Date(2026, 11, day, hour, minute).toISOString(),
  });

  it("says the day and the clock of a timed event", () => {
    expect(formatEventStartsAt(timed(10, 18, 30), now)).toBe(
      "Today at 6:30 PM",
    );
    expect(formatEventStartsAt(timed(11, 18, 30), now)).toBe(
      "Tomorrow at 6:30 PM",
    );
  });

  it("names the day as a line's owner within the week, and nothing past it", () => {
    expect(formatEventDayOwner(timed(10, 18), now)).toBe("today's");
    expect(formatEventDayOwner(timed(11, 18), now)).toBe("tomorrow's");
    expect(formatEventDayOwner(timed(13, 18), now)).toBe("Sunday's");
    expect(formatEventDayOwner(timed(20, 18), now)).toBe(null);
  });
});
