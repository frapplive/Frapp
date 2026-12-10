import { describe, expect, it } from "vitest";
import {
  minutesCardFallback,
  minutesCardLine,
  readMinutesCardPayload,
} from "./minutes-card";

const CARD = {
  meeting_id: "m1",
  event_id: "e1",
  title: "Chapter",
  starts_at: "2026-11-29T23:00:00.000Z",
  meeting_type: "chapter" as const,
  other_label: null,
};

describe("the minutes card (#7285)", () => {
  it("reads the server's payload, and nothing that isn't one", () => {
    expect(readMinutesCardPayload({ ...CARD, content_is_label: true })).toEqual(
      { ...CARD, content_is_label: true },
    );
    expect(readMinutesCardPayload({ ...CARD })).toMatchObject({
      content_is_label: false,
    });
    expect(readMinutesCardPayload({ ...CARD, event_id: null })).toMatchObject({
      event_id: null,
    });
    expect(readMinutesCardPayload(null)).toBeNull();
    expect(readMinutesCardPayload({ ...CARD, starts_at: "soon" })).toBeNull();
    expect(
      readMinutesCardPayload({ ...CARD, meeting_type: "standards" }),
    ).toBeNull();
  });

  it("names the day and the kind of meeting, as the board does", () => {
    expect(minutesCardLine(CARD, "America/Chicago")).toBe(
      "Sunday, November 29 · Chapter meeting",
    );
    expect(minutesCardLine({ ...CARD, meeting_type: "exec" }, "UTC")).toBe(
      "Sunday, November 29 · Exec meeting",
    );
    expect(
      minutesCardLine(
        { ...CARD, meeting_type: "other", other_label: "Retreat planning" },
        "UTC",
      ),
    ).toBe("Sunday, November 29 · Retreat planning");
  });

  it("falls back to UTC for a zone the runtime doesn't know", () => {
    expect(minutesCardLine(CARD, "Not/AZone")).toBe(
      "Sunday, November 29 · Chapter meeting",
    );
  });

  it("writes the one line an older build shows instead of the card", () => {
    expect(minutesCardFallback(CARD, "America/Chicago")).toBe(
      "Minutes · Chapter · Sunday, November 29 · Chapter meeting",
    );
    expect(minutesCardFallback({ ...CARD, title: "  " }, "UTC")).toBe(
      "Minutes · Sunday, November 29 · Chapter meeting",
    );
  });
});
