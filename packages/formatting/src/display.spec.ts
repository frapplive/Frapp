// Runs under TZ=America/Los_Angeles (package.json), in the en-US locale.
import { describe, expect, it } from "vitest";
import {
  formatStubYear,
  formatDay,
  formatDaySpan,
  formatDayHeading,
  formatPastDayHeading,
  formatDayTime,
  formatDayTimeRange,
  formatTimeRange,
  formatDueLabel,
  formatEndsLabel,
  formatDueOn,
  formatEventWindow,
  formatPoints,
  formatChangedDay,
  formatLastReplyWhen,
  formatListTime,
  formatMessageTime,
  formatRelativeDayTime,
  formatSentLabel,
  formatActedLabel,
  formatTimestampFull,
  formatWeekdayDay,
  isDueOverdue,
} from "./display";

// Wed November 4, 2026, 9:00 AM Pacific.
const NOW = new Date("2026-11-04T09:00:00-08:00");
// Fri November 6, 2026, 5:00 PM Pacific.
const FRI_5PM = "2026-11-07T01:00:00.000Z";

describe("house date shapes", () => {
  it("leaves a missing or unreadable value out", () => {
    for (const fn of [
      formatDay,
      formatWeekdayDay,
      formatDayTime,
      formatRelativeDayTime,
      formatDueLabel,
    ]) {
      expect(fn(undefined, NOW)).toBeNull();
      expect(fn("", NOW)).toBeNull();
      expect(fn("not a date", NOW)).toBeNull();
    }
    expect(formatTimestampFull(null)).toBeNull();
    expect(formatDayTimeRange(undefined, FRI_5PM, NOW)).toBeNull();
  });

  it("prints a day as a short month and day, adding the year only outside this one", () => {
    expect(formatDay(FRI_5PM, NOW)).toBe("November 6");
    expect(formatDay("2025-11-06T20:00:00Z", NOW)).toBe("November 6, 2025");
    expect(formatWeekdayDay(FRI_5PM, NOW)).toBe("Friday, November 6");
  });

  it("keeps a bare date on its calendar day, west of Greenwich", () => {
    // `new Date("2026-11-04")` is UTC midnight: November 3 in Los Angeles.
    expect(formatDay("2026-11-04", NOW)).toBe("November 4");
    expect(formatDueLabel("2026-11-04", NOW)).toBe("Due today");
  });

  it("prints a time after a middle dot, never with seconds", () => {
    expect(formatDayTime(FRI_5PM, NOW)).toBe("Friday, November 6 · 5:00 PM");
    expect(formatDayTime("2026-11-07T01:00:42.000Z", NOW)).not.toMatch(/:42/);
    expect(formatTimestampFull(FRI_5PM)).toBe("November 6, 2026 at 5:00 PM");
  });

  it("says a shared day period once in a range", () => {
    expect(formatDayTimeRange(FRI_5PM, "2026-11-07T03:00:00.000Z", NOW)).toBe(
      "Friday, November 6 · 5:00 – 7:00 PM",
    );
    expect(formatDayTimeRange("2026-11-06T19:00:00.000Z", FRI_5PM, NOW)).toBe(
      "Friday, November 6 · 11:00 AM – 5:00 PM",
    );
    expect(formatDayTimeRange(FRI_5PM, "2026-11-07T09:00:00.000Z", NOW)).toBe(
      "Friday, November 6 · 5:00 PM – Saturday, November 7 · 1:00 AM",
    );
    expect(formatDayTimeRange(FRI_5PM, null, NOW)).toBe(
      "Friday, November 6 · 5:00 PM",
    );
  });

  it("says a range without its day for a row under a day heading", () => {
    expect(formatTimeRange(FRI_5PM, "2026-11-07T03:00:00.000Z", NOW)).toBe(
      "5:00 – 7:00 PM",
    );
    expect(formatTimeRange(FRI_5PM, "2026-11-07T09:00:00.000Z", NOW)).toBe(
      "5:00 PM – Saturday, November 7 · 1:00 AM",
    );
    expect(formatTimeRange(FRI_5PM, null, NOW)).toBe("5:00 PM");
    expect(formatTimeRange(undefined, FRI_5PM, NOW)).toBeNull();
  });

  it("reads a row's when relative to today, as mobile's event row does", () => {
    expect(formatRelativeDayTime("2026-11-04T17:00:00-08:00", NOW)).toBe(
      "Today · 5:00 PM",
    );
    expect(formatRelativeDayTime("2026-11-05T17:00:00-08:00", NOW)).toBe(
      "Tomorrow · 5:00 PM",
    );
    expect(formatRelativeDayTime("2026-11-03T17:00:00-08:00", NOW)).toBe(
      "Yesterday · 5:00 PM",
    );
    expect(formatRelativeDayTime(FRI_5PM, NOW)).toBe("Friday · 5:00 PM");
    expect(formatRelativeDayTime("2026-11-20T17:00:00-08:00", NOW)).toBe(
      "November 20 · 5:00 PM",
    );
  });

  it("writes a past day's heading as History groups by (#7369)", () => {
    // Wednesday, November 4, 9 AM.
    expect(formatPastDayHeading("2026-11-04T00:01:00-08:00", NOW)).toBe(
      "Today",
    );
    expect(formatPastDayHeading("2026-11-03T23:59:00-08:00", NOW)).toBe(
      "Yesterday",
    );
    expect(formatPastDayHeading("2026-10-29T12:00:00-07:00", NOW)).toBe(
      "Thursday",
    );
    expect(formatPastDayHeading("2026-10-28T12:00:00-07:00", NOW)).toBe(
      "Wednesday, October 28",
    );
    expect(formatPastDayHeading("2025-12-20T12:00:00-08:00", NOW)).toBe(
      "Saturday, December 20, 2025",
    );
    // A clock running behind the server's still reads as today.
    expect(formatPastDayHeading("2026-11-04T09:05:00-08:00", NOW)).toBe(
      "Today",
    );
  });

  it("writes a day heading out, as the Events lists group by", () => {
    expect(formatDayHeading("2026-11-04T17:00:00-08:00", NOW)).toBe("Today");
    expect(formatDayHeading("2026-11-05T08:00:00-08:00", NOW)).toBe("Tomorrow");
    expect(formatDayHeading("2026-11-03T17:00:00-08:00", NOW)).toBe(
      "Yesterday",
    );
    expect(formatDayHeading(FRI_5PM, NOW)).toBe("Friday");
    expect(formatDayHeading("2026-11-10T17:00:00-08:00", NOW)).toBe("Tuesday");
    expect(formatDayHeading("2026-11-11T17:00:00-08:00", NOW)).toBe(
      "November 11",
    );
    expect(formatDayHeading("2026-10-30T17:00:00-07:00", NOW)).toBe(
      "October 30",
    );
    expect(formatDayHeading("2027-01-03T17:00:00-08:00", NOW)).toBe(
      "January 3, 2027",
    );
    expect(formatDayHeading(null, NOW)).toBeNull();
  });

  it("counts a due date down, as mobile's task subtitle does", () => {
    expect(formatDueLabel("2026-11-05", NOW)).toBe("Due tomorrow");
    expect(formatDueLabel("2026-11-06", NOW)).toBe("Due Friday");
    expect(formatDueLabel("2026-11-20", NOW)).toBe("Due November 20");
    expect(formatDueLabel("2026-11-03", NOW)).toBe("Overdue by 1 day");
    expect(formatDueLabel("2026-11-01", NOW)).toBe("Overdue by 3 days");
  });

  it("writes a day heading out: Today, Tomorrow, Yesterday, the weekday, then the date", () => {
    expect(formatDayHeading("2026-11-04T23:00:00-08:00", NOW)).toBe("Today");
    expect(formatDayHeading("2026-11-05T00:30:00-08:00", NOW)).toBe("Tomorrow");
    expect(formatDayHeading("2026-11-03T20:00:00-08:00", NOW)).toBe(
      "Yesterday",
    );
    expect(formatDayHeading(FRI_5PM, NOW)).toBe("Friday");
    // Six days ahead is still the weekday; seven is the date.
    expect(formatDayHeading("2026-11-10T18:00:00-08:00", NOW)).toBe("Tuesday");
    expect(formatDayHeading("2026-11-11T18:00:00-08:00", NOW)).toBe(
      "November 11",
    );
    expect(formatDayHeading("2027-01-03T18:00:00-08:00", NOW)).toBe(
      "January 3, 2027",
    );
    expect(formatDayHeading("not a date", NOW)).toBeNull();
  });
});

describe("formatDaySpan", () => {
  /** Noon Pacific on a day, as a photo's time comes from the API. */
  const on = (year: number, month: number, day: number) =>
    new Date(year, month - 1, day, 12).toISOString();

  it("is one day alone when it starts and ends on it", () => {
    expect(formatDaySpan(on(2026, 10, 10), on(2026, 10, 10), NOW)).toBe(
      "October 10",
    );
    expect(formatDaySpan(on(2025, 10, 10), on(2025, 10, 10), NOW)).toBe(
      "October 10, 2025",
    );
    // The member's own days: 6 PM and 11 PM on the 10th are the 11th in UTC.
    expect(
      formatDaySpan(
        "2026-10-11T01:00:00.000Z",
        "2026-10-11T06:00:00.000Z",
        NOW,
      ),
    ).toBe("October 10");
  });

  it("says a month it stays in once", () => {
    expect(formatDaySpan(on(2026, 10, 10), on(2026, 10, 12), NOW)).toBe(
      "October 10 to 12",
    );
    expect(formatDaySpan(on(2025, 10, 10), on(2025, 10, 12), NOW)).toBe(
      "October 10 to 12, 2025",
    );
  });

  it("says both months when it runs into another", () => {
    expect(formatDaySpan(on(2026, 1, 31), on(2026, 2, 6), NOW)).toBe(
      "January 31 to February 6",
    );
    expect(formatDaySpan(on(2025, 1, 31), on(2025, 2, 6), NOW)).toBe(
      "January 31 to February 6, 2025",
    );
  });

  it("says only the last day's year over a new year, and none in this one", () => {
    expect(formatDaySpan(on(2025, 12, 30), on(2026, 1, 3), NOW)).toBe(
      "December 30 to January 3",
    );
    expect(formatDaySpan(on(2024, 12, 30), on(2025, 1, 3), NOW)).toBe(
      "December 30 to January 3, 2025",
    );
  });

  it("says the first day's year too once it is a year or more before the last", () => {
    expect(formatDaySpan(on(2025, 3, 2), on(2026, 3, 1), NOW)).toBe(
      "March 2 to March 1",
    );
    expect(formatDaySpan(on(2025, 3, 1), on(2026, 3, 1), NOW)).toBe(
      "March 1, 2025 to March 1",
    );
    // The same month of two years is two months.
    expect(formatDaySpan(on(2023, 3, 1), on(2025, 3, 9), NOW)).toBe(
      "March 1, 2023 to March 9, 2025",
    );
  });

  it("ends in today", () => {
    expect(formatDaySpan(on(2026, 8, 23), NOW, NOW)).toBe("August 23 to today");
    expect(formatDaySpan(on(2026, 11, 2), NOW, NOW)).toBe(
      "November 2 to today",
    );
    expect(formatDaySpan(on(2025, 8, 23), NOW, NOW)).toBe(
      "August 23, 2025 to today",
    );
    expect(formatDaySpan(on(2026, 11, 4), NOW, NOW)).toBe("Today");
  });

  it("keeps bare dates on their own days", () => {
    expect(formatDaySpan("2026-10-10", "2026-10-12", NOW)).toBe(
      "October 10 to 12",
    );
  });

  it("leaves a span with a day missing or unreadable out", () => {
    expect(formatDaySpan(null, null, NOW)).toBeNull();
    expect(formatDaySpan(undefined, on(2026, 10, 12), NOW)).toBeNull();
    expect(formatDaySpan(on(2026, 10, 10), "", NOW)).toBeNull();
    expect(formatDaySpan("not a date", on(2026, 10, 12), NOW)).toBeNull();
  });
});

describe("formatActedLabel", () => {
  it("leads with the verb it is given", () => {
    expect(
      formatActedLabel("Submitted", "2026-11-04T08:46:00-08:00", NOW),
    ).toBe("Submitted today at 8:46 AM");
    expect(formatActedLabel("Resubmitted", "nope", NOW)).toBeNull();
  });
});

describe("formatSentLabel", () => {
  it("says when, in words", () => {
    expect(formatSentLabel("2026-11-04T08:46:00-08:00", NOW)).toBe(
      "Sent today at 8:46 AM",
    );
    expect(formatSentLabel("2026-11-03T09:00:00-08:00", NOW)).toBe(
      "Sent yesterday at 9:00 AM",
    );
    expect(formatSentLabel("2026-10-20T09:00:00-07:00", NOW)).toMatch(
      /^Sent October 20 at 9:00/,
    );
  });

  it("leaves an unreadable time out", () => {
    expect(formatSentLabel("not a date", NOW)).toBeNull();
  });
});

describe("a due time (#4003)", () => {
  const at = (iso: string) => new Date(iso);

  it("counts down to the time, naming it", () => {
    expect(formatDueLabel("2026-11-04T17:00:00-08:00", NOW)).toBe(
      "Due today at 5 PM",
    );
    expect(formatDueLabel("2026-11-05T09:30:00-08:00", NOW)).toBe(
      "Due tomorrow at 9:30 AM",
    );
    expect(formatDueLabel(FRI_5PM, NOW)).toBe("Due Friday at 5 PM");
    expect(formatDueLabel("2026-11-20T23:59:00-08:00", NOW)).toBe(
      "Due November 20 at 11:59 PM",
    );
  });

  it("is overdue from the minute, by the minute, hour, then day", () => {
    const due = "2026-11-04T08:00:00-08:00";
    expect(formatDueLabel(due, at("2026-11-04T08:00:30-08:00"))).toBe(
      "Overdue by 1 minute",
    );
    expect(formatDueLabel(due, at("2026-11-04T08:40:00-08:00"))).toBe(
      "Overdue by 40 minutes",
    );
    expect(formatDueLabel(due, at("2026-11-04T11:10:00-08:00"))).toBe(
      "Overdue by 3 hours",
    );
    expect(formatDueLabel(due, at("2026-11-06T09:00:00-08:00"))).toBe(
      "Overdue by 2 days",
    );
  });

  it("states a due without a countdown", () => {
    expect(formatDueOn(FRI_5PM, NOW)).toBe("Due November 6 at 5 PM");
    expect(formatDueOn("2026-11-06", NOW)).toBe("Due November 6");
    expect(formatDueOn(undefined, NOW)).toBeNull();
  });
});

describe("formatEventWindow (#4135)", () => {
  const pt = (iso: string) => new Date(iso).toISOString();

  it("says Tonight for an evening event today and the day period once", () => {
    expect(
      formatEventWindow(
        pt("2026-11-04T18:00:00-08:00"),
        pt("2026-11-04T19:00:00-08:00"),
        NOW,
      ),
    ).toBe("Tonight · 6:00 – 7:00 PM");
  });

  it("says Today, not Tonight, once the evening event has ended (#5777)", () => {
    expect(
      formatEventWindow(
        pt("2026-11-04T18:00:00-08:00"),
        pt("2026-11-04T19:00:00-08:00"),
        new Date("2026-11-04T19:30:00-08:00"),
      ),
    ).toBe("Today · 6:00 – 7:00 PM");
  });

  it("says Today, not Tonight, for a morning event", () => {
    expect(
      formatEventWindow(
        pt("2026-11-04T10:00:00-08:00"),
        pt("2026-11-04T11:00:00-08:00"),
        NOW,
      ),
    ).toBe("Today · 10:00 – 11:00 AM");
  });

  it("names tomorrow, the weekday within the week, and the date beyond", () => {
    expect(
      formatEventWindow(
        pt("2026-11-05T18:00:00-08:00"),
        pt("2026-11-05T19:00:00-08:00"),
        NOW,
      ),
    ).toBe("Tomorrow · 6:00 – 7:00 PM");
    expect(formatEventWindow(FRI_5PM, "", NOW)).toBe("Friday · 5:00 PM");
    expect(
      formatEventWindow(
        pt("2026-11-20T18:00:00-08:00"),
        pt("2026-11-20T19:00:00-08:00"),
        NOW,
      ),
    ).toBe("Friday, November 20 · 6:00 – 7:00 PM");
    expect(formatEventWindow(pt("2027-01-08T18:00:00-08:00"), "", NOW)).toBe(
      "Friday, January 8, 2027 · 6:00 PM",
    );
  });

  it("keeps both day periods when the event crosses noon", () => {
    expect(
      formatEventWindow(
        pt("2026-11-05T11:00:00-08:00"),
        pt("2026-11-05T13:00:00-08:00"),
        NOW,
      ),
    ).toBe("Tomorrow · 11:00 AM – 1:00 PM");
  });

  it("names the end's day when it ends on another one", () => {
    expect(
      formatEventWindow(
        pt("2026-11-05T22:00:00-08:00"),
        pt("2026-11-06T01:00:00-08:00"),
        NOW,
      ),
    ).toBe("Tomorrow · 10:00 PM – Friday, November 6 · 1:00 AM");
  });

  it("leaves an unreadable start out", () => {
    expect(formatEventWindow("not-a-date", "", NOW)).toBeNull();
    expect(formatEventWindow(undefined, undefined, NOW)).toBeNull();
  });
});

describe("points wording (#4135)", () => {
  it("writes a count in words and a chip short", () => {
    expect(formatPoints(1)).toBe("1 point");
    expect(formatPoints(10)).toBe("10 points");
    expect(formatPoints(0)).toBe("0 points");
  });

  it("writes the chapter's own word, singular for 1 (#7551)", () => {
    const merits = { point: "merit", points: "merits" };
    expect(formatPoints(1, merits)).toBe("1 merit");
    expect(formatPoints(4, merits)).toBe("4 merits");
  });
});

describe("isDueOverdue (#4133)", () => {
  it("is true once a bare day is over, or a due time has passed", () => {
    expect(isDueOverdue("2026-11-03", NOW)).toBe(true);
    expect(isDueOverdue("2026-11-04T16:00:00.000Z", NOW)).toBe(true);
  });

  it("stays false today, tomorrow and later, and on a bad date", () => {
    expect(isDueOverdue("2026-11-04", NOW)).toBe(false);
    expect(isDueOverdue("2026-11-05", NOW)).toBe(false);
    expect(isDueOverdue(FRI_5PM, NOW)).toBe(false);
    expect(isDueOverdue("banana", NOW)).toBe(false);
    expect(isDueOverdue(null, NOW)).toBe(false);
  });
});

describe("formatEndsLabel", () => {
  it("leads the countdown with the card's verb", () => {
    expect(formatEndsLabel("Closes", "2026-11-05T18:00:00-08:00", NOW)).toBe(
      "Closes tomorrow at 6 PM",
    );
    expect(formatEndsLabel("Ends", "2026-11-06T18:00:00-08:00", NOW)).toBe(
      "Ends Friday at 6 PM",
    );
  });

  it("reads a Date as the instant it is (#4976)", () => {
    expect(
      formatEndsLabel("Ends", new Date("2026-11-05T18:00:00-08:00"), NOW),
    ).toBe("Ends tomorrow at 6 PM");
  });

  it("is null for no end time, an Invalid Date, or one already past", () => {
    expect(formatEndsLabel("Ends", undefined, NOW)).toBeNull();
    expect(formatEndsLabel("Ends", new Date(Number.NaN), NOW)).toBeNull();
    expect(
      formatEndsLabel("Ends", "2026-11-03T18:00:00-08:00", NOW),
    ).toBeNull();
  });
});

describe("a Date reads as the instant it is (#4976)", () => {
  const at = new Date(FRI_5PM);
  const formatters: Array<[string, (value: unknown) => unknown]> = [
    ["formatDay", (v) => formatDay(v, NOW)],
    ["formatWeekdayDay", (v) => formatWeekdayDay(v, NOW)],
    ["formatDayTime", (v) => formatDayTime(v, NOW)],
    ["formatRelativeDayTime", (v) => formatRelativeDayTime(v, NOW)],
    ["formatDayHeading", (v) => formatDayHeading(v, NOW)],
    ["formatActedLabel", (v) => formatActedLabel("Submitted", v, NOW)],
    ["formatSentLabel", (v) => formatSentLabel(v, NOW)],
    ["formatDueLabel", (v) => formatDueLabel(v, NOW)],
    ["formatDueOn", (v) => formatDueOn(v, NOW)],
    ["formatTimestampFull", (v) => formatTimestampFull(v)],
  ];

  it.each(formatters)("%s prints a Date as its ISO string", (_, format) => {
    expect(format(at)).not.toBeNull();
    expect(format(at)).toBe(format(FRI_5PM));
  });

  it.each(formatters)("%s leaves an Invalid Date out", (_, format) => {
    expect(format(new Date(Number.NaN))).toBeNull();
  });

  it("formats the ranges from Dates", () => {
    const end = new Date("2026-11-07T03:00:00.000Z");
    expect(formatDayTimeRange(at, end, NOW)).toBe(
      formatDayTimeRange(FRI_5PM, end.toISOString(), NOW),
    );
    expect(formatEventWindow(at, end, NOW)).toBe(
      formatEventWindow(FRI_5PM, end.toISOString(), NOW),
    );
    expect(formatRelativeDayTime(at, NOW)).toBe("Friday · 5:00 PM");
    expect(formatActedLabel("I'll remind you", at, NOW)).toBe(
      "I'll remind you Friday at 5:00 PM",
    );
  });

  it("counts a Date down to its time, not its day", () => {
    expect(formatDueLabel(at, NOW)).toBe("Due Friday at 5 PM");
  });
});

// 3C2 (#7294): when a file in Resources last changed (R4Docs, R4Search).
describe("formatChangedDay", () => {
  it("says Today, Yesterday, the day this year, then the month and year", () => {
    // NOW is Wed November 4, 2026, 9:00 AM Pacific.
    expect(formatChangedDay("2026-11-04T08:15:00-08:00", NOW)).toBe("Today");
    expect(formatChangedDay("2026-11-03T10:00:00-08:00", NOW)).toBe(
      "Yesterday",
    );
    expect(formatChangedDay("2026-02-01T10:00:00-08:00", NOW)).toBe(
      "February 1",
    );
    expect(formatChangedDay("2025-10-25T10:00:00-07:00", NOW)).toBe(
      "October 2025",
    );
    expect(formatChangedDay("2013-05-20T10:00:00-07:00", NOW)).toBe("May 2013");
  });

  it("reads a time ahead of the clock as today, and nothing as nothing", () => {
    expect(formatChangedDay("2026-11-05T10:00:00-08:00", NOW)).toBe("Today");
    expect(formatChangedDay(null, NOW)).toBeNull();
    expect(formatChangedDay("not a date", NOW)).toBeNull();
  });
});

describe("formatMessageTime (#8536)", () => {
  // Monday, September 28, 2026, at noon, local.
  const now = new Date(2026, 8, 28, 12, 0);
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2026, 8, day, hour, minute).toISOString();

  it("keeps the minutes on the hour: 2:00, never a bare 2", () => {
    expect(formatMessageTime(at(28, 14), now)).toMatch(/^2:00\sPM$/);
    expect(formatMessageTime(at(28, 0, 0), now)).toMatch(/^12:00\sAM$/);
  });

  it("names a day before today in the past-day words", () => {
    expect(formatMessageTime(at(27, 23, 59), now)).toMatch(
      /^Yesterday at 11:59\sPM$/,
    );
    expect(formatMessageTime(at(25, 14), now)).toMatch(/^Friday at 2:00\sPM$/);
    // A week back is the date, written out.
    expect(formatMessageTime(at(21, 14), now)).toMatch(
      /^September 21 at 2:00\sPM$/,
    );
    expect(
      formatMessageTime(new Date(2025, 2, 3, 9, 30).toISOString(), now),
    ).toMatch(/^March 3, 2025 at 9:30\sAM$/);
  });

  it("reads a time ahead of the device clock as a clock, and nothing as nothing", () => {
    expect(formatMessageTime(at(29, 9), now)).toMatch(/^9:00\sAM$/);
    expect(formatMessageTime("nope", now)).toBe("");
  });

  it("says a last reply's day alone before today, mid-sentence", () => {
    expect(formatLastReplyWhen(at(28, 14), now)).toMatch(/^at 2:00\sPM$/);
    expect(formatLastReplyWhen(at(27, 14), now)).toBe("yesterday");
    expect(formatLastReplyWhen(at(25, 14), now)).toBe("Friday");
    expect(formatLastReplyWhen(at(21, 14), now)).toBe("September 21");
    expect(formatLastReplyWhen("nope", now)).toBe("");
  });

  it("says a list's row by the clock today, and by the day before that", () => {
    expect(formatListTime(at(28, 14), now)).toMatch(/^2:00\sPM$/);
    expect(formatListTime(at(27, 14), now)).toBe("Yesterday");
    expect(formatListTime(at(25, 14), now)).toBe("Friday");
    expect(formatListTime(at(21, 14), now)).toBe("September 21");
    expect(formatListTime("nope", now)).toBe("");
  });
});

describe("formatStubYear", () => {
  const now = new Date(2026, 11, 27);

  it("says the year only where the month on the stub doesn't", () => {
    expect(formatStubYear(new Date(2026, 0, 3), now)).toBeNull();
    // Another year, but close enough that its month can only be the next one.
    expect(formatStubYear(new Date(2027, 1, 3), now)).toBeNull();
    expect(formatStubYear(new Date(2025, 11, 3), now)).toBe("2025");
  });

  it("says nothing for a day that isn't one", () => {
    expect(formatStubYear("soon", now)).toBeNull();
  });
});
