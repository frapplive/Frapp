import { describe, expect, it } from "vitest";
import { notificationScreensAt as screensAt } from "./seen-screens";

const notificationScreensAt = (pathname: string | null, search = "") =>
  screensAt(pathname, new URLSearchParams(search));

describe("notificationScreensAt", () => {
  it("names the screens a page shows the subject of", () => {
    // Calendar, with its Tasks view: the old Activity's rows went with it.
    const calendar = ["events", "tasks", "activity", "ai_suggestions"];
    expect(notificationScreensAt("/events")).toEqual(calendar);
    expect(notificationScreensAt("/events/abc")).toEqual(calendar);
    expect(notificationScreensAt("/members")).toEqual(["members"]);
    expect(notificationScreensAt("/profile")).toEqual(["points", "service"]);
    // The old Activity is gone: it redirects to Calendar's Tasks.
    expect(notificationScreensAt("/activity")).toEqual([]);
    // Suggested tasks are reviewed under their minutes too.
    expect(notificationScreensAt("/meetings/abc")).toEqual(["ai_suggestions"]);
    expect(notificationScreensAt("/suggestions")).toEqual(["suggestions"]);
    expect(notificationScreensAt("/chapters")).toEqual(["council_chapters"]);
  });

  it("reads a vote on bids on its own page, and nothing else of Recruitment", () => {
    expect(notificationScreensAt("/rush", "vote=v-1")).toEqual(["bid_vote"]);
    expect(notificationScreensAt("/rush")).toEqual(["rush"]);
    expect(notificationScreensAt("/rush", "prospect=c-1")).toEqual(["rush"]);
    expect(notificationScreensAt("/events", "vote=v-1")).not.toContain(
      "bid_vote",
    );
  });

  it("leaves chat to the channel read, and matches whole segments only", () => {
    expect(notificationScreensAt("/chat")).toEqual([]);
    // The tools inside Chapter settings mark their own rows (#3837).
    expect(notificationScreensAt("/settings")).toEqual([]);
    expect(notificationScreensAt("/chat/abc")).toEqual([]);
    expect(notificationScreensAt("/eventsfoo")).toEqual([]);
    expect(notificationScreensAt("/")).toEqual([]);
    expect(notificationScreensAt(null)).toEqual([]);
  });
});
