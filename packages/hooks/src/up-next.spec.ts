import { formatDayHeading } from "@repo/formatting";
import { describe, expect, it } from "vitest";
import {
  formatDayWord,
  formatDueDate,
  formatEventTime,
  selectNextEvent,
} from "./up-next";

/**
 * `selectNextEvent` picks the one right event out of an unfiltered list.
 *
 * Times are built from explicit local-time constructor args rather than ISO
 * strings, because the relative labels are calendar-day comparisons and an ISO
 * string with a `Z` would shift across the day boundary depending on the host's
 * zone.
 */

const NOW = new Date(2026, 7, 16, 12, 0, 0); // 2026-08-16, midday, local

function at(year: number, month: number, day: number, hour = 12, minute = 0) {
  return new Date(year, month, day, hour, minute).toISOString();
}

describe("selectNextEvent", () => {
  it("returns the soonest event still ahead of now", () => {
    const event = selectNextEvent(
      [
        { id: "c", name: "Later", start_time: at(2026, 7, 20), location: null },
        {
          id: "a",
          name: "Soonest",
          start_time: at(2026, 7, 16, 18),
          location: "Great Hall",
        },
        {
          id: "b",
          name: "Middle",
          start_time: at(2026, 7, 18),
          location: null,
        },
      ],
      NOW,
    );

    expect(event?.name).toBe("Soonest");
    expect(event?.location).toBe("Great Hall");
  });

  it("ignores events that have already started", () => {
    const event = selectNextEvent(
      [
        {
          id: "past",
          name: "This morning",
          start_time: at(2026, 7, 16, 8),
          location: null,
        },
        {
          id: "next",
          name: "Tonight",
          start_time: at(2026, 7, 16, 18),
          location: null,
        },
      ],
      NOW,
    );

    expect(event?.name).toBe("Tonight");
  });

  it("returns null when everything is in the past", () => {
    expect(
      selectNextEvent(
        [{ id: "a", name: "Old", start_time: at(2026, 6, 1), location: null }],
        NOW,
      ),
    ).toBeNull();
  });

  it("survives a non-array, a null, and rows missing required fields", () => {
    // The selector narrows at the boundary (it predates the events route's
    // schema, #4867), so it is fed whatever a runtime could return — it must
    // not throw on any of it.
    expect(selectNextEvent(undefined, NOW)).toBeNull();
    expect(selectNextEvent(null, NOW)).toBeNull();
    expect(selectNextEvent("not a list", NOW)).toBeNull();
    expect(selectNextEvent([null, 42, { id: "a" }], NOW)).toBeNull();
    expect(
      selectNextEvent(
        [{ id: "a", name: "No date", start_time: "banana" }],
        NOW,
      ),
    ).toBeNull();
  });
});

describe("formatEventTime", () => {
  // These assert which *branch* was taken, never the exact clock rendering.
  // `toLocaleTimeString` is locale-dependent — the same instant is "6:00 PM"
  // under en-US and "18:00" under en-GB or de-DE — so pinning the digits would
  // make the suite fail on a runner whose locale changed, for no real defect.
  // The minutes are the one stable part across both 12h and 24h forms.
  it("shows a clock time for today", () => {
    const label = formatEventTime(at(2026, 7, 16, 18, 0), NOW);

    expect(label).toMatch(/^Today /);
    expect(label).toMatch(/:00/);
  });

  it("spells out tomorrow and keeps the clock time", () => {
    const label = formatEventTime(at(2026, 7, 17, 18, 0), NOW);

    expect(label).toMatch(/^Tomorrow /);
    expect(label).toMatch(/:00/);
  });

  it("uses a weekday inside the week and drops the clock beyond it", () => {
    // Never abbreviated (owner, 2026-11-07): the whole weekday, the whole month.
    expect(formatEventTime(at(2026, 7, 19, 18, 0), NOW)).toMatch(
      new RegExp(
        `^${new Date(at(2026, 7, 19, 18, 0)).toLocaleDateString(undefined, { weekday: "long" })} `,
      ),
    );
    // Past a week the label is a bare date, so it carries no time separator.
    const far = formatEventTime(at(2026, 8, 30, 18, 0), NOW);
    expect(far).not.toMatch(/:/);
    expect(far).toBe(
      new Date(at(2026, 8, 30, 18, 0)).toLocaleDateString(undefined, {
        month: "long",
        day: "numeric",
      }),
    );
  });

  it("returns an empty string rather than 'Invalid Date'", () => {
    expect(formatEventTime("banana", NOW)).toBe("");
  });
});

describe("formatDueDate", () => {
  it("names the near states explicitly", () => {
    expect(formatDueDate(at(2026, 6, 1), NOW)).toBe("Overdue");
    // A timestamp is a task due at a time (#4003): today, it says when.
    expect(formatDueDate(at(2026, 7, 16, 23), NOW)).toBe("Due at 11 PM");
    expect(formatDueDate(at(2026, 7, 17, 9), NOW)).toBe("Due tomorrow");
  });

  it("compares calendar days, not elapsed hours", () => {
    // Due at 09:00 tomorrow is 21 hours away — under one 24h period, but a
    // different day, and "due today" would be wrong.
    expect(formatDueDate(at(2026, 7, 17, 9), NOW)).toBe("Due tomorrow");
  });

  it("returns an empty string on an unparseable date", () => {
    expect(formatDueDate("", NOW)).toBe("");
  });
});

describe("formatDayWord", () => {
  // The strip and the Calendar's day headings say a day the same way.
  it("is the Calendar's day heading, the year included outside this one", () => {
    for (const day of [
      at(2026, 7, 16),
      at(2026, 7, 17),
      at(2026, 7, 20),
      at(2026, 8, 3),
    ]) {
      expect(formatDayWord(new Date(day), NOW)).toBe(
        formatDayHeading(day, NOW),
      );
    }
    expect(formatDayWord(new Date(at(2027, 0, 5)), NOW)).toBe(
      "January 5, 2027",
    );
  });
});
