import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/events/create-event", () => ({
  emptyEventDraft: () => ({
    name: "",
    start: null,
    end: null,
    timing: "timed",
    lastDay: null,
    tentative: false,
    location: "",
    pointsInput: "10",
    attendance: { everyone: "optional", roles: {} },
    description: "",
    eventTypeId: null,
    openRow: null,
  }),
}));

import { proposedEventTemplate } from "./proposed-event-template";

type Proposed = Parameters<typeof proposedEventTemplate>[0];

const base = {
  name: "Greek week",
  description: null,
  location: null,
  start_time: "2027-04-05T04:00:00.000Z",
  end_time: "2027-04-10T04:00:00.000Z",
  point_value: 0,
  points_from: null,
  event_type_id: null,
  is_mandatory: false,
  attendance: { calendarOnly: true, everyone: "optional", roles: {} },
  attendance_line: null,
  invitees_line: null,
  attendance_from: null,
  recurrence_rule: null,
  timing: "all_day",
  start_date: "2027-04-05",
  end_date: "2027-04-09",
  is_tentative: true,
  calendar_only: true,
  end_guessed: false,
  time_zone: "America/New_York",
} as unknown as Proposed;

describe("proposedEventTemplate (#6099)", () => {
  it("opens a dated proposal on its days, tentative and on the calendar only", () => {
    const draft = proposedEventTemplate(base);
    expect(draft.timing).toBe("all_day");
    expect(draft.lastDay).toBe("2027-04-09");
    expect(draft.tentative).toBe(true);
    expect(draft.attendance.calendarOnly).toBe(true);
    // The first day as a local day, never the stored midnight.
    expect(draft.start?.getFullYear()).toBe(2027);
    expect(draft.start?.getMonth()).toBe(3);
    expect(draft.start?.getDate()).toBe(5);
    expect(draft.end).toBeNull();
  });

  it("keeps the people the card named one by one, so Edit invites nobody it left out", () => {
    const draft = proposedEventTemplate({
      ...base,
      attendance: {
        calendarOnly: true,
        everyone: "optional",
        roles: {},
        people: { "user-jordan": "not_invited" },
      },
    } as unknown as Proposed);
    expect(draft.attendance.people).toEqual({ "user-jordan": "not_invited" });
  });

  it("keeps a timed proposal timed", () => {
    const draft = proposedEventTemplate({
      ...base,
      timing: "timed",
      start_date: null,
      end_date: null,
      is_tentative: false,
      attendance: { everyone: "optional", roles: {} },
    } as unknown as Proposed);
    expect(draft.timing).toBe("timed");
    expect(draft.lastDay).toBeNull();
    expect(draft.start?.toISOString()).toBe("2027-04-05T04:00:00.000Z");
    expect(draft.attendance.calendarOnly).toBeUndefined();
  });
});
