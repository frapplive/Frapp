import { describe, expect, it } from "vitest";
import {
  collapseSeries,
  eventSeriesKey,
  eventStartMs,
  isSeriesEvent,
  seriesCadenceLabel,
  seriesCadenceOf,
  ruleTokenLabel,
  seriesHeadOf,
  seriesMembersOf,
} from "./event-series";

type Row = {
  id: string;
  name: string;
  start_time: string;
  recurrence_rule: string | null;
  parent_event_id: string | null;
};

const NOW = Date.parse("2026-11-09T12:00:00Z");

function weekly(count: number, firstStart: string): Row[] {
  const first = Date.parse(firstStart);
  return Array.from({ length: count }, (_, i) => ({
    id: i === 0 ? "head" : `child-${i}`,
    name: "Chapter",
    start_time: new Date(first + i * 7 * 24 * 3600_000).toISOString(),
    recurrence_rule: i === 0 ? "WEEKLY" : null,
    parent_event_id: i === 0 ? null : "head",
  }));
}

describe("eventSeriesKey", () => {
  it("keys a head by its id and a generated occurrence by its parent", () => {
    const [head, child] = weekly(2, "2026-11-15T23:48:00Z");
    expect(eventSeriesKey(head!)).toBe("head");
    expect(eventSeriesKey(child!)).toBe("head");
    expect(isSeriesEvent(child!)).toBe(true);
  });

  it("has no key for a one-time or detached event", () => {
    expect(
      eventSeriesKey({ id: "x", recurrence_rule: null, parent_event_id: null }),
    ).toBeNull();
    expect(eventSeriesKey({ id: "x", recurrence_rule: "" })).toBeNull();
  });

  it("finds the head and its rule", () => {
    const rows = weekly(3, "2026-11-15T23:48:00Z");
    expect(seriesHeadOf("head", rows)?.recurrence_rule).toBe("WEEKLY");
    expect(seriesHeadOf("missing", rows)).toBeNull();
  });
});

describe("collapseSeries", () => {
  it("shows a 13-meeting series once, as its next meeting", () => {
    const rows = weekly(13, "2026-11-15T23:48:00Z");
    const entries = collapseSeries(rows, NOW);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.event.id).toBe("head");
    expect(entries[0]!.series).toHaveLength(13);
  });

  it("keeps meetings that already happened as their own rows", () => {
    // Head two weeks ago, so head and child-1 are past.
    const rows = weekly(5, "2026-10-26T23:48:00Z");
    const entries = collapseSeries(rows, NOW);
    expect(entries.map((e) => e.event.id)).toEqual([
      "head",
      "child-1",
      "child-2",
    ]);
    expect(entries[0]!.series).toBeNull();
    expect(entries[1]!.series).toBeNull();
    expect(entries[2]!.series?.map((e) => e.id)).toEqual([
      "child-2",
      "child-3",
      "child-4",
    ]);
  });

  it("leaves one-time events alone and keeps order", () => {
    const solo: Row = {
      id: "solo",
      name: "Formal",
      start_time: "2026-11-10T02:00:00Z",
      recurrence_rule: null,
      parent_event_id: null,
    };
    const rows = [solo, ...weekly(3, "2026-11-15T23:48:00Z")];
    const entries = collapseSeries(rows, NOW);
    expect(entries.map((e) => e.event.id)).toEqual(["solo", "head"]);
    expect(entries[0]!.series).toBeNull();
  });

  it("picks the soonest occurrence even when the input is unsorted", () => {
    const rows = weekly(3, "2026-11-15T23:48:00Z").reverse();
    const entries = collapseSeries(rows, NOW);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.event.id).toBe("head");
  });
});

describe("all-day and time-TBD series (#6098)", () => {
  // An all-day meeting's stored time is the saver's midnight, which can be
  // another day in another zone: here the head's stored time reads as two
  // days before its own first day, and before now.
  const allDay = [
    {
      id: "head",
      timing: "all_day",
      start_date: "2026-11-12",
      start_time: "2026-11-08T00:00:00Z",
      recurrence_rule: "WEEKLY",
      parent_event_id: null,
    },
    {
      id: "child-2",
      timing: "time_tbd",
      start_date: "2026-11-26",
      start_time: "2026-11-18T00:00:00Z",
      recurrence_rule: null,
      parent_event_id: "head",
    },
    {
      id: "child-1",
      timing: "all_day",
      start_date: "2026-11-19",
      start_time: "2026-11-19T00:00:00Z",
      recurrence_rule: null,
      parent_event_id: "head",
    },
  ];

  it("reads a meeting's start at the viewer's midnight of its first day", () => {
    expect(eventStartMs(allDay[0]!)).toBe(new Date(2026, 10, 12).getTime());
    expect(eventStartMs({ start_time: "2026-11-08T00:00:00Z" })).toBe(
      Date.parse("2026-11-08T00:00:00Z"),
    );
    expect(eventStartMs({ timing: "all_day", start_date: "soon" })).toBeNull();
  });

  it("folds the series by its days, not the stored times", () => {
    const entries = collapseSeries(allDay, NOW);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.event.id).toBe("head");
    expect(entries[0]!.series?.map((e) => e.id)).toEqual([
      "head",
      "child-1",
      "child-2",
    ]);
  });

  it("lists the same upcoming meetings an open series shows", () => {
    expect(seriesMembersOf("head", allDay, NOW).map((e) => e.id)).toEqual([
      "head",
      "child-1",
      "child-2",
    ]);
    // A week on, the head has happened.
    const weekOn = new Date(2026, 10, 15).getTime();
    expect(seriesMembersOf("head", allDay, weekOn).map((e) => e.id)).toEqual([
      "child-1",
      "child-2",
    ]);
    expect(seriesMembersOf(null, allDay, NOW)).toEqual([]);
    expect(seriesMembersOf("missing", allDay, NOW)).toEqual([]);
  });
});

describe("seriesCadenceLabel", () => {
  it("reads a structured rule from its own days (#4488)", () => {
    expect(
      seriesCadenceLabel(
        "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TH;COUNT=10;TZID=America/New_York",
        // Noon in New York: the same day on the test device's calendar.
        "2027-01-04T17:00:00Z",
      ),
    ).toBe("Every Monday and Thursday");
    expect(
      seriesCadenceLabel(
        "FREQ=MONTHLY;INTERVAL=1;BYDAY=-1FR;COUNT=4;TZID=America/New_York",
        "2027-01-29T17:00:00Z",
      ),
    ).toBe("Every month on the last Friday");
  });

  it("names a by-date structured rule's usual day, not a clamped row's", () => {
    // Built from local parts so the day holds in any test zone.
    const on31 = [
      new Date(2027, 0, 31, 12).toISOString(),
      new Date(2027, 2, 31, 12).toISOString(),
    ];
    const feb28 = new Date(2027, 1, 28, 12).toISOString();
    expect(
      seriesCadenceLabel("FREQ=MONTHLY;INTERVAL=1;COUNT=6;TZID=UTC", feb28, [
        ...on31,
        feb28,
      ]),
    ).toBe("Every month on the 31st");
  });

  // Built from local parts so the weekday holds in any test zone.
  const sunday = new Date(2026, 10, 15, 18, 48).toISOString();
  it("names the weekday most meetings fall on, not one moved meeting's", () => {
    // The next meeting was moved to Saturday on its own; the series meets Sundays.
    const movedSaturday = new Date(2026, 10, 14, 18, 48).toISOString();
    const starts = [
      movedSaturday,
      new Date(2026, 10, 22, 18, 48).toISOString(),
      new Date(2026, 10, 29, 18, 48).toISOString(),
    ];
    expect(seriesCadenceLabel("WEEKLY", movedSaturday, starts)).toBe(
      "Every Sunday",
    );
    expect(seriesCadenceLabel("BIWEEKLY", movedSaturday, starts)).toBe(
      "Every other Sunday",
    );
    expect(seriesCadenceLabel("WEEKLY", movedSaturday)).toBe("Every Saturday");
  });

  it("says how the series repeats", () => {
    expect(seriesCadenceLabel("WEEKLY", sunday)).toBe("Every Sunday");
    expect(seriesCadenceLabel("BIWEEKLY", sunday)).toBe("Every other Sunday");
    expect(seriesCadenceLabel("MONTHLY", sunday)).toBe(
      "Every month on the 15th",
    );
    expect(
      seriesCadenceLabel("MONTHLY", new Date(2026, 10, 2, 18).toISOString()),
    ).toBe("Every month on the 2nd");
    expect(
      seriesCadenceLabel("MONTHLY", new Date(2026, 10, 11, 18).toISOString()),
    ).toBe("Every month on the 11th");
  });

  it("names the day a monthly series meets on, not a clamped or moved meeting's", () => {
    const on = (month: number, day: number) =>
      new Date(2027, month, day, 18).toISOString();
    // On the 31st; the API puts February's meeting on the 28th, and April's
    // on the 30th. A promoted head on Feb 28 doesn't move the rule either.
    const clamped = [on(1, 28), on(2, 31), on(3, 30), on(4, 31)];
    expect(seriesCadenceLabel("MONTHLY", on(1, 28), clamped)).toBe(
      "Every month on the 31st",
    );
    // On the 15th, with the head alone moved to the 16th.
    const moved = [on(0, 16), on(1, 15), on(2, 15)];
    expect(seriesCadenceLabel("MONTHLY", on(0, 16), moved)).toBe(
      "Every month on the 15th",
    );
    // Without the series, the meeting's own day.
    expect(seriesCadenceLabel("MONTHLY", on(0, 9))).toBe(
      "Every month on the 9th",
    );
  });

  describe("breaks a tie between two days (#3903)", () => {
    const on = (year: number, month: number, day: number) =>
      new Date(year, month, day, 18).toISOString();
    // Upcoming lists are read before them, the minutes of past meetings after.
    const before = new Date(2026, 11, 1).getTime();
    const after = new Date(2027, 11, 1).getTime();

    it("keeps a monthly series' day when the next meeting alone is moved", () => {
      // Meets on the 10th; the head was moved to the 12th on its own.
      const later = [on(2027, 0, 12), on(2027, 1, 10)];
      expect(seriesCadenceLabel("MONTHLY", later[0], later, before)).toBe(
        "Every month on the 10th",
      );
      // Meets on the 12th; the head was moved to the 10th on its own.
      const earlier = [on(2027, 0, 10), on(2027, 1, 12)];
      expect(seriesCadenceLabel("MONTHLY", earlier[0], earlier, before)).toBe(
        "Every month on the 12th",
      );
    });

    it("keeps a monthly series' day when its latest past meeting was moved", () => {
      // The minutes of a series on the 12th; February's meeting moved to the 10th.
      const minutes = [on(2027, 0, 12), on(2027, 1, 10)];
      expect(seriesCadenceLabel("MONTHLY", minutes[1], minutes, after)).toBe(
        "Every month on the 12th",
      );
    });

    it("reads a clamped month-end meeting as the later day, in any order", () => {
      // On the 31st: March 31 and April's meeting clamped to the 30th.
      const clamp = [on(2027, 2, 31), on(2027, 3, 30)];
      expect(seriesCadenceLabel("MONTHLY", clamp[1], clamp, before)).toBe(
        "Every month on the 31st",
      );
      expect(
        seriesCadenceLabel("MONTHLY", clamp[1], [...clamp].reverse(), after),
      ).toBe("Every month on the 31st");
      // February's clamp to the 28th, and the 31st.
      const feb = [on(2027, 2, 31), on(2027, 1, 28)];
      expect(seriesCadenceLabel("MONTHLY", feb[1], feb, before)).toBe(
        "Every month on the 31st",
      );
    });

    it("reads clamped meetings as the later day even when they outnumber it", () => {
      // On the 31st: April and June clamp to the 30th, May meets on the 31st.
      const starts = [on(2027, 3, 30), on(2027, 4, 31), on(2027, 5, 30)];
      expect(seriesCadenceLabel("MONTHLY", starts[0], starts, before)).toBe(
        "Every month on the 31st",
      );
    });

    it("takes only a month-end meeting for a clamp", () => {
      // Meets on the 28th; March's meeting alone was moved to the 30th, which
      // is no month end, so it is a move and votes for no later day. April 28
      // is no month end either, so it votes for no 30th.
      const starts = [on(2027, 2, 30), on(2027, 3, 28)];
      expect(seriesCadenceLabel("MONTHLY", starts[0], starts, before)).toBe(
        "Every month on the 28th",
      );
    });

    it("judges a tied day by its meeting nearest to now", () => {
      // Two Sundays and two Mondays: the Sunday on Nov 1 is the meeting
      // nearest to now, so Sunday is the day a meeting was likeliest moved off.
      const starts = [
        on(2026, 10, 1),
        on(2026, 10, 9),
        on(2026, 10, 16),
        on(2026, 10, 22),
      ];
      const oct = new Date(2026, 9, 25).getTime();
      expect(seriesCadenceLabel("WEEKLY", starts[0], starts, oct)).toBe(
        "Every Monday",
      );
    });

    it("keeps a weekly series' weekday when the next or latest meeting is moved", () => {
      // Meets on Sundays; the head was moved from Sunday Nov 15 to Monday.
      const upcoming = [on(2026, 10, 16), on(2026, 10, 22)];
      const nov = new Date(2026, 10, 1).getTime();
      expect(seriesCadenceLabel("WEEKLY", upcoming[0], upcoming, nov)).toBe(
        "Every Sunday",
      );
      expect(
        seriesCadenceLabel("WEEKLY", upcoming[0], [...upcoming].reverse(), nov),
      ).toBe("Every Sunday");
      // Minutes of Sunday Nov 8 and of Monday Nov 16, moved off Sunday.
      const minutes = [on(2026, 10, 8), on(2026, 10, 16)];
      expect(seriesCadenceLabel("WEEKLY", minutes[1], minutes, after)).toBe(
        "Every Sunday",
      );
    });
  });

  it("reads a rule outside the catalog in sentence case", () => {
    expect(seriesCadenceLabel("DAILY", sunday)).toBe("Daily");
    expect(ruleTokenLabel("TWICE_WEEKLY")).toBe("Twice weekly");
    expect(ruleTokenLabel(null)).toBeNull();
  });

  it("says nothing for a missing rule or an unreadable start", () => {
    expect(seriesCadenceLabel(null, sunday)).toBeNull();
    expect(seriesCadenceLabel("", sunday)).toBeNull();
    expect(seriesCadenceLabel("WEEKLY", "nope")).toBeNull();
  });
});

describe("seriesCadenceOf", () => {
  // Built from local parts so the day holds in any test zone.
  const row = (id: string, start: Date, extra: Partial<Row> = {}): Row => ({
    id,
    name: "Chapter",
    start_time: start.toISOString(),
    recurrence_rule: id === "head" ? "WEEKLY" : null,
    parent_event_id: id === "head" ? null : "head",
    ...extra,
  });

  it("keeps the series' weekday when the head alone is moved", () => {
    // The head moved to Monday Nov 9 on its own; the rest meet Sundays.
    const rows = [
      row("head", new Date(2026, 10, 9, 18)),
      row("c1", new Date(2026, 10, 15, 18)),
      row("c2", new Date(2026, 10, 22, 18)),
    ];
    expect(rows.map((event) => seriesCadenceOf(rows, event))).toEqual([
      "Every Sunday",
      "Every Sunday",
      "Every Sunday",
    ]);
  });

  it("counts only the series' own meetings toward its weekday", () => {
    // Three Sunday meetings, among more Monday rows from a one-time event and
    // another series: the Mondays must not outvote the series' own Sundays.
    const rows = [
      row("head", new Date(2026, 10, 8, 18)),
      row("c1", new Date(2026, 10, 15, 18)),
      row("c2", new Date(2026, 10, 22, 18)),
      row("solo", new Date(2026, 10, 9, 18), { parent_event_id: null }),
      row("other", new Date(2026, 10, 16, 18), {
        parent_event_id: null,
        recurrence_rule: "WEEKLY",
      }),
      row("o1", new Date(2026, 10, 23, 18), { parent_event_id: "other" }),
      row("o2", new Date(2026, 10, 30, 18), { parent_event_id: "other" }),
    ];
    expect(seriesCadenceOf(rows, rows[1]!)).toBe("Every Sunday");
    expect(seriesCadenceOf(rows, rows[5]!)).toBe("Every Monday");
  });

  it("reads a monthly occurrence clamped to the 30th as the 31st", () => {
    const rows = [
      row("head", new Date(2027, 2, 31, 18), { recurrence_rule: "MONTHLY" }),
      row("c1", new Date(2027, 3, 30, 18)),
      row("c2", new Date(2027, 4, 31, 18)),
    ];
    expect(seriesCadenceOf(rows, rows[1]!)).toBe("Every month on the 31st");
  });

  it("reads the rule off the head itself, even when the head isn't listed", () => {
    const head = row("head", new Date(2026, 10, 15, 18), {
      recurrence_rule: "BIWEEKLY",
    });
    expect(seriesCadenceOf([], head)).toBe("Every other Sunday");
  });

  it("says nothing for a one-time event or a series without its head", () => {
    const solo = row("solo", new Date(2026, 10, 12, 18), {
      parent_event_id: null,
    });
    const orphan = row("orphan", new Date(2026, 10, 15, 18), {
      parent_event_id: "gone",
    });
    const rows = [solo, orphan];
    expect(seriesCadenceOf(rows, solo)).toBeNull();
    expect(seriesCadenceOf(rows, orphan)).toBeNull();
  });

  it("says nothing when the head has lost its rule", () => {
    const rows = [
      row("head", new Date(2026, 10, 15, 18), { recurrence_rule: null }),
      row("c1", new Date(2026, 10, 22, 18)),
    ];
    expect(seriesCadenceOf(rows, rows[1]!)).toBeNull();
  });
});
