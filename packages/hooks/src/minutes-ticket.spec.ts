import { describe, expect, it } from "vitest";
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

describe("minutesTicketOf", () => {
  it("is its event's ticket: the color, the day and when it was", () => {
    expect(minutesTicketOf(meeting(), "lime", now)).toEqual({
      color: "lime",
      name: "Chapter Meeting",
      day: { month: "Dec", date: "19" },
      when: "Saturday at 7:00 PM",
    });
  });

  it("has no day on its stub with no event, and says one only once posted", () => {
    const alone = { event_id: null };
    expect(minutesTicketOf(meeting(alone), "plain", now)).toMatchObject({
      day: null,
      when: null,
    });
    expect(
      minutesTicketOf(meeting({ ...alone, status: "posted" }), "plain", now),
    ).toMatchObject({ day: null, when: "Saturday, December 19" });
  });
});
