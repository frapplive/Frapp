import { describe, expect, it } from "vitest";
import { likelyMeeting, looksLikeHearing, meetingIsOn } from "./meeting-start";

const NOW = Date.parse("2026-11-17T19:20:00");

function event(
  id: string,
  name: string,
  start: string,
  end: string | null = null,
) {
  return {
    id,
    name,
    start_time: new Date(start).toISOString(),
    end_time: end ? new Date(end).toISOString() : null,
  };
}

describe("likelyMeeting", () => {
  it("falls back to the newest started meeting without minutes", () => {
    const old = event(
      "a",
      "Chapter",
      "2026-11-09T19:00:00",
      "2026-11-09T21:00:00",
    );
    const newer = event(
      "b",
      "Chapter",
      "2026-11-16T19:00:00",
      "2026-11-16T21:00:00",
    );
    expect(likelyMeeting([old, newer], new Set(), NOW)).toBe(newer);
    expect(likelyMeeting([old, newer], new Set(["b"]), NOW)).toBe(old);
  });
});

describe("looksLikeHearing", () => {
  it("reads the names a hearing goes by", () => {
    expect(looksLikeHearing("Standards Board")).toBe(true);
    expect(looksLikeHearing("J-Board hearing")).toBe(true);
    expect(looksLikeHearing("Chapter Meeting")).toBe(false);
    expect(looksLikeHearing("Standardized testing study")).toBe(false);
  });
});

describe("dated and calendar-only events (#6098)", () => {
  const allDay = {
    ...event(
      "d",
      "Philanthropy drive",
      "2026-11-17T00:00:00",
      "2026-11-18T00:00:00",
    ),
    timing: "all_day",
    start_date: "2026-11-17",
    end_date: "2026-11-17",
  };
  const calendarOnly = {
    ...event(
      "c",
      "Council deadline",
      "2026-11-17T19:00:00",
      "2026-11-17T20:00:00",
    ),
    calendar_only: true,
  };

  it("is never the meeting in the room", () => {
    expect(meetingIsOn(allDay, NOW)).toBe(false);
    expect(meetingIsOn(calendarOnly, NOW)).toBe(false);
  });

  it("is never the meeting New minutes opens on", () => {
    expect(likelyMeeting([allDay, calendarOnly], new Set(), NOW)).toBeNull();
  });
});
