import { formatDayHeading } from "@repo/formatting";
import { describe, expect, it } from "vitest";
import {
  formatDayWord,
  formatDueDate,
  formatEventTime,
  isDueUrgent,
  selectNextEvent,
  selectNextTask,
} from "./up-next";

/**
 * Up next's whole job (today's strip, and the new chat home's card) is picking the *one* right event and the *one* right
 * task out of two unfiltered lists, so the selectors carry all of the risk.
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

describe("selectNextTask", () => {
  // Every fixture carries `assignee_id: VIEWER`, because the selector is
  // assignee-scoped: `GET /v1/tasks` widens for an admin, and this strip is
  // drawn as the viewer's own next task.
  const VIEWER = "viewer-1";

  it("returns the nearest due task", () => {
    const task = selectNextTask(
      [
        {
          id: "b",
          title: "Later",
          due_date: at(2026, 7, 25),
          status: "TODO",
          assignee_id: VIEWER,
        },
        {
          id: "a",
          title: "Sooner",
          due_date: at(2026, 7, 17),
          status: "TODO",
          assignee_id: VIEWER,
        },
      ],
      VIEWER,
    );

    expect(task?.title).toBe("Sooner");
  });

  it("excludes completed tasks", () => {
    const task = selectNextTask(
      [
        {
          id: "done",
          title: "Done",
          due_date: at(2026, 7, 16),
          status: "COMPLETED",
          assignee_id: VIEWER,
        },
        {
          id: "open",
          title: "Open",
          due_date: at(2026, 7, 20),
          status: "TODO",
          assignee_id: VIEWER,
        },
      ],
      VIEWER,
    );

    expect(task?.title).toBe("Open");
  });

  it("keeps overdue tasks — they are the most urgent thing the strip can say", () => {
    const task = selectNextTask(
      [
        {
          id: "late",
          title: "Overdue",
          due_date: at(2026, 6, 1),
          status: "OVERDUE",
          assignee_id: VIEWER,
        },
        {
          id: "soon",
          title: "Soon",
          due_date: at(2026, 7, 17),
          status: "TODO",
          assignee_id: VIEWER,
        },
      ],
      VIEWER,
    );

    expect(task?.title).toBe("Overdue");
  });

  it("ignores another member's task, even when it is due sooner", () => {
    // The officer case. An admin's `GET /v1/tasks` carries the whole chapter,
    // so without the assignee filter the strip headlines someone else's work in
    // the one slot — and tapping it lands on a board that is assignee-filtered,
    // where the task is not there.
    const task = selectNextTask(
      [
        {
          id: "theirs",
          title: "Book the DJ",
          due_date: at(2026, 6, 1),
          status: "OVERDUE",
          assignee_id: "someone-else",
        },
        {
          id: "mine",
          title: "Mine",
          due_date: at(2026, 7, 20),
          status: "TODO",
          assignee_id: VIEWER,
        },
      ],
      VIEWER,
    );

    expect(task?.title).toBe("Mine");
  });

  it("returns null when every open task belongs to someone else", () => {
    expect(
      selectNextTask(
        [
          {
            id: "theirs",
            title: "Theirs",
            due_date: at(2026, 7, 17),
            status: "TODO",
            assignee_id: "someone-else",
          },
        ],
        VIEWER,
      ),
    ).toBeNull();
  });

  it("returns null rather than an unfiltered task when the viewer is unknown", () => {
    expect(
      selectNextTask(
        [
          {
            id: "a",
            title: "Sooner",
            due_date: at(2026, 7, 17),
            status: "TODO",
            assignee_id: VIEWER,
          },
        ],
        null,
      ),
    ).toBeNull();
  });

  it("survives malformed input", () => {
    expect(selectNextTask(undefined, VIEWER)).toBeNull();
    expect(
      selectNextTask([{ id: "a", title: "No due date" }], VIEWER),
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

describe("isDueUrgent", () => {
  it("is true only once the due time has passed (#4133)", () => {
    expect(isDueUrgent(at(2026, 6, 1), NOW)).toBe(true);
    expect(isDueUrgent(at(2026, 7, 16, 11), NOW)).toBe(true);
  });

  it("is false later today, tomorrow and further out", () => {
    expect(isDueUrgent(at(2026, 7, 16, 23), NOW)).toBe(false);
    expect(isDueUrgent(at(2026, 7, 17, 1), NOW)).toBe(false);
    expect(isDueUrgent(at(2026, 7, 18), NOW)).toBe(false);
  });

  it("is false on an unparseable date rather than defaulting to alarm", () => {
    expect(isDueUrgent("banana", NOW)).toBe(false);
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
