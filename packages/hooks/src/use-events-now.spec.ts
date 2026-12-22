import { describe, expect, it } from "vitest";
import { eventsOnNow, type EventNow } from "./use-events-now";

// Recruitment Meetings, 9:25 to 10:25 PM local on 2026-11-19 (#5777).
const start = new Date(2026, 10, 19, 21, 25).toISOString();
const end = new Date(2026, 10, 19, 22, 25).toISOString();
const at = (hour: number, minute: number) =>
  new Date(2026, 10, 19, hour, minute);

const row = (overrides: Partial<EventNow> = {}): EventNow =>
  ({
    id: "recruitment",
    name: "Recruitment Meetings",
    location: null,
    start_time: start,
    end_time: end,
    attendance: "optional",
    point_value: 10,
    check_in_opens_minutes: 10,
    check_in_open: true,
    check_in_needs_location: false,
    check_in_needs_code: false,
    checked_in: true,
    checked_in_at: null,
    created_by: null,
    progress: null,
    created_at: start,
    unread: false,
    snoozed_until: null,
    ...overrides,
  }) as EventNow;

describe("eventsOnNow", () => {
  it("keeps a row while it is on and drops it at the end", () => {
    expect(eventsOnNow([row()], at(22, 7).getTime())).toHaveLength(1);
    expect(eventsOnNow([row()], at(22, 25).getTime())).toEqual([]);
    expect(eventsOnNow(undefined, at(22, 7).getTime())).toEqual([]);
  });

  it("leaves an event whose check-in opened early to Up next until it starts", () => {
    const early = [row({ check_in_opens_minutes: 60 })];
    expect(eventsOnNow(early, at(21, 24).getTime())).toEqual([]);
    expect(eventsOnNow(early, at(21, 25).getTime())).toHaveLength(1);
  });
});
