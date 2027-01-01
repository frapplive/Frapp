import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { minutesTicketOf } from "./minutes-ticket";
import type { MeetingMinutes } from "./use-meetings";

const now = new Date(2026, 11, 26, 12);
const meeting = (over: Partial<MeetingMinutes> = {}) =>
  ({
    id: "m1",
    event_id: "e1",
    event_name: "Chapter Meeting",
    event_start_time: new Date(2026, 11, 19, 19).toISOString(),
    event_end_time: null,
    meeting_type: "chapter",
    other_label: null,
    status: "draft",
    ...over,
  }) as MeetingMinutes;

const timed = {
  event_timing: "timed" as const,
  event_start_date: null,
  event_end_date: null,
};

// The clock is held: a day in the year being read is said without its year.
beforeEach(() => {
  vi.setSystemTime(new Date(2026, 11, 29, 12));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("minutesTicketOf", () => {
  it("is its event's ticket: the color, the day and when it was", () => {
    expect(minutesTicketOf(meeting(), timed, "lime", now)).toEqual({
      color: "lime",
      name: "Chapter Meeting",
      day: { month: "Dec", date: "19" },
      when: "Saturday at 7:00 PM",
    });
  });

  it("says no hour for an event of whole days, whose start is midnight", () => {
    // Midnight UTC on the 19th, which is still the 18th in the Americas.
    const day = meeting({ event_start_time: "2026-12-19T00:00:00.000Z" });
    expect(
      minutesTicketOf(
        day,
        {
          event_timing: "all_day",
          event_start_date: "2026-12-19",
          event_end_date: "2026-12-19",
        },
        "lime",
        now,
      ),
    ).toMatchObject({
      day: { month: "Dec", date: "19" },
      when: "Saturday",
    });
  });

  it("says only the day until its event's own times are read", () => {
    expect(minutesTicketOf(meeting(), undefined, "plain", now).when).toBe(
      "Saturday",
    );
  });

  it("has no day on its stub with no event, and says one only once posted", () => {
    const alone = { event_id: null };
    expect(
      minutesTicketOf(meeting(alone), undefined, "plain", now),
    ).toMatchObject({
      day: null,
      when: null,
    });
    expect(
      minutesTicketOf(
        meeting({ ...alone, status: "posted" }),
        undefined,
        "plain",
        now,
      ),
    ).toMatchObject({ day: null, when: "Saturday, December 19" });
  });
});
