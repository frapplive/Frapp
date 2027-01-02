import { describe, expect, it } from "vitest";
import {
  attendanceFromEvent,
  attendanceToWire,
  withRole,
} from "./event-attendance";
import {
  deleteOffersSeriesChoice,
  eventEditKeepsAttendance,
  eventEditPatch,
  isEmptyEventPatch,
  isInSeries,
  leavesAfterSave,
  repeatEditSeriesOf,
  saveRequestFor,
  SERIES_SCOPE_COPY,
  saveConflictFor,
  saveScopeFor,
  seriesRuleOf,
  seriesStartsIn,
  type EventEditStored,
  type EventEditTarget,
  type SeriesEventFields,
} from "./event-edit";

const NOW = new Date("2026-11-08T22:00:00Z");

const EVENT: SeriesEventFields = {
  id: "evt-1",
  start_time: "2026-11-09T23:45:00.000Z",
  end_time: "2026-11-10T01:15:00.000Z",
  recurrence_rule: null,
  parent_event_id: null,
};

const single: EventEditTarget = {
  event: EVENT,
  seriesRule: null,
  parent: null,
};

const PARENT = {
  id: "evt-parent",
  start_time: "2026-09-07T22:45:00.000Z",
  end_time: "2026-09-08T00:15:00.000Z",
};
const occurrence: EventEditTarget = {
  event: { ...EVENT, parent_event_id: PARENT.id },
  seriesRule: "WEEKLY",
  parent: PARENT,
};

const STORED: EventEditStored = {
  name: "Chapter",
  start_time: EVENT.start_time,
  end_time: EVENT.end_time,
  location: "Sanctuary ",
  description: null,
  notes: "Bring dues",
  point_value: 10,
  check_in_opens_minutes: 10,
  attendance: {
    is_mandatory: true,
    others_invited: true,
    required_role_ids: [],
    optional_role_ids: [],
    excluded_role_ids: [],
  },
  event_type_id: null,
  check_in_zone: [
    { lat: 1, lng: 2 },
    { lat: 3, lng: 4 },
    { lat: 5, lng: 6 },
  ],
  check_in_zone_name: "Hall",
};

/** Everything a full form would hold, unchanged. */
const UNCHANGED = {
  name: "Chapter",
  start: new Date(EVENT.start_time),
  end: new Date(EVENT.end_time),
  location: "Sanctuary",
  description: "",
  notes: "Bring dues",
  point_value: 10,
  check_in_opens_minutes: 10,
  attendance: {
    is_mandatory: true,
    others_invited: true,
    required_role_ids: [],
    optional_role_ids: [],
    excluded_role_ids: [],
    required_user_ids: [],
    optional_user_ids: [],
    excluded_user_ids: [],
  },
  event_type_id: null,
  recurrence_rule: "WEEKLY",
  check_in_zone: [
    { lat: 1, lng: 2 },
    { lat: 3, lng: 4 },
    { lat: 5, lng: 6 },
  ],
  check_in_zone_name: "Hall",
};

describe("eventEditPatch", () => {
  it("sends nothing for an untouched form", () => {
    expect(isEmptyEventPatch(eventEditPatch(STORED, "WEEKLY", UNCHANGED))).toBe(
      true,
    );
  });

  it("sends the channel an officer picked, null to hand it back, and nothing when unchanged (#7689)", () => {
    const untouched = { ...UNCHANGED, shows_in_channel_id: null };
    expect(isEmptyEventPatch(eventEditPatch(STORED, "WEEKLY", untouched))).toBe(
      true,
    );
    expect(
      eventEditPatch(STORED, "WEEKLY", {
        ...UNCHANGED,
        shows_in_channel_id: "c-studio",
      }),
    ).toEqual({ shows_in_channel_id: "c-studio" });
    expect(
      eventEditPatch({ ...STORED, shows_in_channel_id: "c-studio" }, "WEEKLY", {
        ...UNCHANGED,
        shows_in_channel_id: null,
      }),
    ).toEqual({ shows_in_channel_id: null });
  });

  it("sends a rename alone, with no time or location to page the chapter", () => {
    expect(
      eventEditPatch(STORED, "WEEKLY", { ...UNCHANGED, name: " Renamed " }),
    ).toEqual({ name: "Renamed" });
  });

  it("sends a cleared field as empty, so it clears", () => {
    expect(
      eventEditPatch(STORED, "WEEKLY", { ...UNCHANGED, notes: "  " }),
    ).toEqual({ notes: "" });
  });

  it("sends the rule only when it changed", () => {
    expect(
      eventEditPatch(STORED, "WEEKLY", { ...UNCHANGED, recurrence_rule: null }),
    ).toEqual({ recurrence_rule: null });
  });

  it("sends all five attendance fields together when one changed", () => {
    const attendance = { ...UNCHANGED.attendance, is_mandatory: false };
    // Nobody named before or after: the people lists stay off the patch, so a
    // role edit saves against an API that predates them (#6304).
    const roleRule = {
      is_mandatory: attendance.is_mandatory,
      others_invited: attendance.others_invited,
      required_role_ids: attendance.required_role_ids,
      optional_role_ids: attendance.optional_role_ids,
      excluded_role_ids: attendance.excluded_role_ids,
    };
    expect(
      eventEditPatch(STORED, "WEEKLY", { ...UNCHANGED, attendance }),
    ).toEqual(roleRule);
  });

  it("sends the people lists whenever the form or the event names someone (#6304)", () => {
    const named = { ...UNCHANGED.attendance, required_user_ids: ["u-alex"] };
    expect(
      eventEditPatch(STORED, "WEEKLY", { ...UNCHANGED, attendance: named }),
    ).toEqual(named);
    // Taking the last person off clears the stored list.
    const stored = {
      ...STORED,
      attendance: { ...STORED.attendance, required_user_ids: ["u-alex"] },
    };
    expect(eventEditPatch(stored, "WEEKLY", UNCHANGED)).toMatchObject({
      required_user_ids: [],
    });
  });

  it("reads a reordered zone as a change and an emptied one as a clear", () => {
    const [a, b, c] = UNCHANGED.check_in_zone;
    expect(
      eventEditPatch(STORED, "WEEKLY", {
        ...UNCHANGED,
        check_in_zone: [b!, a!, c!],
      }),
    ).toEqual({ check_in_zone: [b, a, c] });
    expect(
      eventEditPatch(STORED, "WEEKLY", {
        ...UNCHANGED,
        check_in_zone: [],
        check_in_zone_name: "",
      }),
    ).toEqual({ check_in_zone: [], check_in_zone_name: "" });
  });

  it("never sends a field the form leaves out", () => {
    expect(eventEditPatch(STORED, "WEEKLY", { name: "Chapter" })).toEqual({});
  });
});

describe("saveScopeFor", () => {
  it("asks for an event in a series", () => {
    expect(saveScopeFor(occurrence, { name: "x" }, NOW)).toBe("ask");
    const head = {
      ...single,
      event: { ...EVENT, recurrence_rule: "WEEKLY" },
      seriesRule: "WEEKLY" as const,
    };
    expect(saveScopeFor(head, { name: "x" }, NOW)).toBe("ask");
  });

  it("doesn't ask for a one-time event", () => {
    expect(saveScopeFor(single, { name: "x" }, NOW)).toBe("instance");
  });

  it("doesn't offer All upcoming for an event already under way", () => {
    // The server never edits a started event with the series, so the choice
    // would skip the event on screen.
    const during = new Date("2026-11-10T00:00:00Z");
    expect(saveScopeFor(occurrence, { name: "x" }, during)).toBe("instance");
  });

  it("doesn't offer All upcoming when the series parent couldn't be read", () => {
    const orphan = { ...occurrence, parent: null };
    expect(saveScopeFor(orphan, { name: "x" }, NOW)).toBe("instance");
  });

  it("treats a Repeat change as a series change", () => {
    expect(saveScopeFor(single, { recurrence_rule: "WEEKLY" }, NOW)).toBe(
      "series",
    );
    expect(saveScopeFor(occurrence, { recurrence_rule: null }, NOW)).toBe(
      "series",
    );
  });
});

describe("saveRequestFor", () => {
  it("sends this-event edits to the event", () => {
    expect(saveRequestFor(occurrence, { name: "x" }, "instance")).toEqual({
      id: "evt-1",
      scope: "instance",
      body: { name: "x" },
    });
  });

  it("moves the whole series by the same shift, through the parent", () => {
    // 6:45 PM → 7:00 PM on this occurrence, and 15 minutes longer.
    const request = saveRequestFor(
      occurrence,
      {
        name: "Chapter",
        start_time: "2026-11-10T00:00:00.000Z",
        end_time: "2026-11-10T01:45:00.000Z",
      },
      "series",
    );
    expect(request).toEqual({
      id: "evt-parent",
      scope: "series",
      body: {
        name: "Chapter",
        start_time: "2026-09-07T23:00:00.000Z",
        end_time: "2026-09-08T00:45:00.000Z",
      },
    });
  });

  it("sends a series rename to the parent without times", () => {
    expect(saveRequestFor(occurrence, { name: "x" }, "series")).toEqual({
      id: "evt-parent",
      scope: "series",
      body: { name: "x" },
    });
  });

  it("falls back to the occurrence when its parent can't be read", () => {
    const orphan = { ...occurrence, parent: null };
    expect(saveRequestFor(orphan, { name: "x" }, "series").id).toBe("evt-1");
  });
});

describe("leavesAfterSave", () => {
  it("stays for a this-event edit", () => {
    const request = saveRequestFor(occurrence, { name: "x" }, "instance");
    expect(leavesAfterSave(request, occurrence, "evt-1")).toBe(false);
  });

  it("stays for a series rename, patched in place", () => {
    const request = saveRequestFor(occurrence, { name: "x" }, "series");
    expect(leavesAfterSave(request, occurrence, "evt-parent")).toBe(false);
  });

  it("leaves when a series move rebuilds the occurrence on screen", () => {
    const request = saveRequestFor(
      occurrence,
      { start_time: "2026-11-10T00:00:00.000Z" },
      "series",
    );
    expect(leavesAfterSave(request, occurrence, "evt-parent")).toBe(true);
  });

  it("leaves when a started series moves onto its next event", () => {
    const head = { ...single, seriesRule: "WEEKLY" as const };
    const request = saveRequestFor(head, { name: "x" }, "series");
    expect(leavesAfterSave(request, head, "evt-next")).toBe(true);
    expect(leavesAfterSave(request, head, "evt-1")).toBe(false);
  });
});

describe("seriesRuleOf", () => {
  it("reads a parent's own rule and an occurrence's parent's", () => {
    expect(seriesRuleOf({ ...EVENT, recurrence_rule: "MONTHLY" }, null)).toBe(
      "MONTHLY",
    );
    expect(
      seriesRuleOf(occurrence.event, { recurrence_rule: "BIWEEKLY" }),
    ).toBe("BIWEEKLY");
    expect(seriesRuleOf(occurrence.event, null)).toBeNull();
  });
});

describe("isInSeries", () => {
  it("counts a head carrying a structured rule as a series", () => {
    const structured = {
      ...EVENT,
      recurrence_rule:
        "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;COUNT=8;TZID=America/New_York",
    };
    expect(isInSeries(structured)).toBe(true);
    // The Repeat control reads it (#4488).
    expect(seriesRuleOf(structured, null)).toBe(structured.recurrence_rule);
    expect(isInSeries({ ...EVENT, recurrence_rule: null })).toBe(false);
  });
});

describe("deleteOffersSeriesChoice", () => {
  it("asks for an upcoming event in a series, even without its parent", () => {
    expect(deleteOffersSeriesChoice(occurrence.event, NOW)).toBe(true);
  });

  it("doesn't ask for a one-time event or one under way", () => {
    expect(deleteOffersSeriesChoice(EVENT, NOW)).toBe(false);
    const during = new Date("2026-11-10T00:00:00Z");
    expect(deleteOffersSeriesChoice(occurrence.event, during)).toBe(false);
  });
});

// #4746: a Repeat change on a started series anchors on its real next meeting.
describe("the series' real next meeting", () => {
  const head: SeriesEventFields = {
    id: "head-1",
    start_time: "2027-02-26T04:30:00.000Z",
    end_time: "2027-02-26T05:30:00.000Z",
    parent_event_id: null,
    recurrence_rule: "WEEKLY",
  };
  const child = (id: string, start: string, parent = "head-1") => ({
    id,
    start_time: start,
    end_time: start,
    parent_event_id: parent,
    recurrence_rule: null,
  });
  const list = [
    head,
    child("c-1", "2027-03-12T04:30:00.000Z"),
    child("c-3", "2027-03-26T04:30:00.000Z"),
    child("c-2", "2027-03-19T04:30:00.000Z"),
    child("other", "2027-03-16T04:30:00.000Z", "head-2"),
    { id: "broken", parent_event_id: "head-1" },
    null,
  ];
  const now = new Date("2027-03-15T12:00:00Z");

  it("collects the starts of the series' own rows, from the head or a child", () => {
    const starts = [
      "2027-03-12T04:30:00.000Z",
      "2027-03-26T04:30:00.000Z",
      "2027-03-19T04:30:00.000Z",
    ];
    const target = { event: head, parent: null, seriesRule: "WEEKLY" };
    expect(seriesStartsIn(target, list)).toEqual(starts);
    const fromChild = {
      event: child("c-2", "2027-03-19T04:30:00.000Z"),
      parent: head,
      seriesRule: "WEEKLY",
    };
    expect(seriesStartsIn(fromChild, list)).toEqual(starts);
  });

  it("holds nothing without a list or a series", () => {
    const target = { event: head, parent: null, seriesRule: "WEEKLY" };
    expect(seriesStartsIn(target, undefined)).toBeUndefined();
    expect(
      seriesStartsIn({ ...target, seriesRule: null }, list),
    ).toBeUndefined();
  });

  it("hands the earliest row after now to the anchor", () => {
    const target: EventEditTarget = {
      event: head,
      parent: null,
      seriesRule: "WEEKLY",
    };
    const withRows = {
      ...target,
      seriesStarts: seriesStartsIn(target, list),
    };
    const start = new Date(head.start_time);
    expect(repeatEditSeriesOf(withRows, start, now).nextStart).toEqual(
      new Date("2027-03-19T04:30:00.000Z"),
    );
    expect(repeatEditSeriesOf(target, start, now).nextStart).toBeNull();
  });
});

describe("eventEditPatch, dates (#6098)", () => {
  const ALL_DAY: EventEditStored = {
    ...STORED,
    timing: "all_day",
    start_date: "2026-11-09",
    end_date: "2026-11-11",
  };

  it("sends the shape and its days, never times, when made all-day", () => {
    expect(
      eventEditPatch(STORED, null, {
        timing: "all_day",
        start_date: "2026-11-09",
        start: new Date(EVENT.start_time),
        end: new Date(EVENT.end_time),
      }),
    ).toEqual({ timing: "all_day", start_date: "2026-11-09", end_date: null });
  });

  it("sends nothing when the days are the same", () => {
    expect(
      eventEditPatch(ALL_DAY, null, {
        timing: "all_day",
        start_date: "2026-11-09",
        end_date: "2026-11-11",
      }),
    ).toEqual({});
  });

  it("sends both days together when the last one moves", () => {
    expect(
      eventEditPatch(ALL_DAY, null, {
        timing: "all_day",
        start_date: "2026-11-09",
        end_date: "2026-11-12",
      }),
    ).toEqual({
      timing: "all_day",
      start_date: "2026-11-09",
      end_date: "2026-11-12",
    });
  });

  it("sends Time TBD as one day", () => {
    expect(
      eventEditPatch(ALL_DAY, null, {
        timing: "time_tbd",
        start_date: "2026-11-09",
        end_date: "2026-11-11",
      }),
    ).toEqual({ timing: "time_tbd", start_date: "2026-11-09", end_date: null });
  });

  it("sends the times whole when a dated event gets a time", () => {
    const start = new Date("2026-11-09T23:00:00.000Z");
    const end = new Date("2026-11-10T00:00:00.000Z");
    expect(
      eventEditPatch(ALL_DAY, null, { timing: "timed", start, end }),
    ).toEqual({
      timing: "timed",
      start_time: start.toISOString(),
      end_time: end.toISOString(),
    });
  });

  it("sends tentative and calendar only when they change", () => {
    expect(
      eventEditPatch(STORED, null, {
        is_tentative: false,
        calendar_only: false,
      }),
    ).toEqual({});
    expect(
      eventEditPatch(STORED, null, { is_tentative: true, calendar_only: true }),
    ).toEqual({ is_tentative: true, calendar_only: true });
  });
});

describe("saveScopeFor, dates (#6098)", () => {
  it("saves calendar only for the series and a dated meeting on its own", () => {
    expect(saveScopeFor(occurrence, { calendar_only: true }, NOW)).toBe(
      "series",
    );
    expect(
      saveScopeFor(
        occurrence,
        { timing: "all_day", start_date: "2026-11-09" },
        NOW,
      ),
    ).toBe("instance");
  });
});

describe("saveConflictFor (#6145)", () => {
  it("stops calendar only and a dated timing in one save on a repeating event", () => {
    for (const timing of ["all_day", "time_tbd"] as const) {
      expect(
        saveConflictFor(occurrence, {
          calendar_only: true,
          timing,
          start_date: "2026-11-09",
        }),
      ).toBe(SERIES_SCOPE_COPY.calendarOnlyWithDatedTiming);
    }
  });

  it("holds back a time change with it too, which would move the series unasked", () => {
    expect(
      saveConflictFor(occurrence, {
        calendar_only: true,
        timing: "timed",
        start_time: "2026-11-10T23:45:00.000Z",
        end_time: "2026-11-11T01:15:00.000Z",
      }),
    ).toBe(SERIES_SCOPE_COPY.calendarOnlyWithDatedTiming);
    expect(
      saveConflictFor(occurrence, {
        calendar_only: true,
        start_time: "2026-11-10T23:45:00.000Z",
      }),
    ).toBe(SERIES_SCOPE_COPY.calendarOnlyWithDatedTiming);
  });

  it("keeps one meeting's notes off the whole series", () => {
    for (const change of [
      { calendar_only: true },
      { recurrence_rule: "BIWEEKLY" },
    ]) {
      const patch = { ...change, notes: "Park on Elm." };
      expect(saveConflictFor(occurrence, patch)).toBe(
        SERIES_SCOPE_COPY.notesWithSeries,
      );
      // An event that is only now made a series has one meeting's notes.
      expect(saveConflictFor(single, patch)).toBeNull();
    }
    expect(saveConflictFor(occurrence, { notes: "Park on Elm." })).toBeNull();
  });

  it("lets each through on its own, and both on a one-time event", () => {
    expect(saveConflictFor(occurrence, { calendar_only: true })).toBeNull();
    expect(
      saveConflictFor(occurrence, {
        timing: "all_day",
        start_date: "2026-11-09",
      }),
    ).toBeNull();

    expect(
      saveConflictFor(single, {
        calendar_only: true,
        timing: "all_day",
        start_date: "2026-11-09",
      }),
    ).toBeNull();
  });
});

describe("an edit and whom Everyone leaves out (#8816)", () => {
  const stored = {
    others_invited: true,
    is_mandatory: false,
    optional_role_ids: ["grads"],
    excluded_role_ids: ["abroad"],
    no_base_role: "not_invited",
    base_role_ids: ["actives", "grads"],
    unheld_role_ids: [],
  };
  const off = ["grads", "abroad", "no-base-role"];

  it("reads as unchanged whether or not the form knew the switches", () => {
    for (const known of [off, []]) {
      expect(
        eventEditKeepsAttendance(
          attendanceToWire(attendanceFromEvent(stored, known)),
          false,
          stored,
        ),
      ).toBe(true);
    }
  });

  it("reads taking an invitation back as a change", () => {
    const draft = withRole(attendanceFromEvent(stored, off), "grads", null);
    expect(
      eventEditKeepsAttendance(attendanceToWire(draft), false, stored),
    ).toBe(false);
  });
});
