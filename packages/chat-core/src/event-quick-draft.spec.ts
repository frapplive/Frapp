import { describe, expect, it } from "vitest";
import {
  checkEventQuickDraft,
  eventEndFollowing,
  eventQuickDraftFrom,
  EVENT_QUICK_PROBLEMS,
} from "./event-quick-draft";

describe("eventQuickDraftFrom", () => {
  it("starts at the next whole hour for an hour", () => {
    const draft = eventQuickDraftFrom({}, new Date(2026, 11, 4, 14, 20));
    expect(draft).toMatchObject({
      name: "",
      date: "2026-12-04",
      startTime: "15:00",
      endTime: "16:00",
    });
  });

  it("starts tomorrow at 9 late in the evening", () => {
    const draft = eventQuickDraftFrom({}, new Date(2026, 11, 4, 22, 30));
    expect(draft).toMatchObject({
      date: "2026-12-05",
      startTime: "09:00",
      endTime: "10:00",
    });
  });
});

describe("eventEndFollowing", () => {
  it("keeps the event's length when the start moves", () => {
    expect(
      eventEndFollowing({ startTime: "18:00", endTime: "19:30" }, "20:00"),
    ).toBe("21:30");
  });

  it("leaves the end alone when keeping the length would cross midnight", () => {
    expect(
      eventEndFollowing({ startTime: "18:00", endTime: "21:00" }, "22:00"),
    ).toBe("21:00");
  });
});

describe("checkEventQuickDraft", () => {
  const draft = {
    name: "  Chapter dinner ",
    date: "2026-12-12",
    startTime: "18:00",
    endTime: "20:00",
  };

  it("asks for a name first", () => {
    expect(checkEventQuickDraft({ ...draft, name: " " })).toEqual({
      ok: false,
      problem: EVENT_QUICK_PROBLEMS.name,
    });
  });

  it("refuses an end before the start", () => {
    expect(checkEventQuickDraft({ ...draft, endTime: "17:00" })).toEqual({
      ok: false,
      problem: EVENT_QUICK_PROBLEMS.endsFirst,
    });
  });

  it("makes the post, trimmed, in this device's time", () => {
    const checked = checkEventQuickDraft({ ...draft, location: "The house" });
    expect(checked).toEqual({
      ok: true,
      input: {
        name: "Chapter dinner",
        start_time: new Date(2026, 11, 12, 18, 0).toISOString(),
        end_time: new Date(2026, 11, 12, 20, 0).toISOString(),
        location: "The house",
      },
    });
  });
});
