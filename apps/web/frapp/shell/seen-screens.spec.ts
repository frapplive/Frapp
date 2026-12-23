import { describe, expect, it } from "vitest";
import { notificationScreensForPath } from "./seen-screens";

describe("notificationScreensForPath", () => {
  it("names the screens a page shows the subject of", () => {
    // Calendar, with its Tasks view: the old Activity's rows went with it.
    const calendar = ["events", "tasks", "activity", "ai_suggestions"];
    expect(notificationScreensForPath("/events")).toEqual(calendar);
    expect(notificationScreensForPath("/events/abc")).toEqual(calendar);
    expect(notificationScreensForPath("/members")).toEqual(["members"]);
    expect(notificationScreensForPath("/profile")).toEqual([
      "points",
      "service",
    ]);
    // The old Activity is gone: it redirects to Calendar's Tasks.
    expect(notificationScreensForPath("/activity")).toEqual([]);
    // Suggested tasks are reviewed under their minutes too.
    expect(notificationScreensForPath("/meetings/abc")).toEqual([
      "ai_suggestions",
    ]);
    expect(notificationScreensForPath("/suggestions")).toEqual(["suggestions"]);
  });

  it("leaves chat to the channel read, and matches whole segments only", () => {
    expect(notificationScreensForPath("/chat")).toEqual([]);
    // The tools inside Chapter settings mark their own rows (#3837).
    expect(notificationScreensForPath("/settings")).toEqual([]);
    expect(notificationScreensForPath("/chat/abc")).toEqual([]);
    expect(notificationScreensForPath("/eventsfoo")).toEqual([]);
    expect(notificationScreensForPath("/")).toEqual([]);
    expect(notificationScreensForPath(null)).toEqual([]);
  });
});
