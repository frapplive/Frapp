import { describe, expect, it } from "vitest";
import { arrivalOf } from "@/frapp/flip-map";
import { notificationScreensForPathname } from "./seen-screens";
import { resolveNotificationTarget } from "./targets";

/** The route a tapped notification lands on: its target, then the flip map. */
function landsOn(screen: string, params: Record<string, string>): string {
  const route = resolveNotificationTarget({ target: { screen, ...params } });
  const path = arrivalOf(route)?.path ?? route.pathname;
  return path.split("?")[0] ?? path;
}

describe("notificationScreensForPathname", () => {
  it("names the screens whose notifications a route shows the subject of", () => {
    expect(notificationScreensForPathname("/event")).toEqual(["events"]);
    expect(notificationScreensForPathname("/task")).toEqual(["tasks"]);
    expect(notificationScreensForPathname("/profile")).toEqual([
      "points",
      "service",
    ]);
    expect(notificationScreensForPathname("/directory")).toEqual(["members"]);
    expect(notificationScreensForPathname("/calendar")).toEqual([
      "events",
      "tasks",
    ]);
    expect(notificationScreensForPathname("/tasks")).toEqual([
      "tasks",
      "activity",
      "ai_suggestions",
    ]);
  });

  it("leaves chat to the channel read, and unknown routes alone", () => {
    expect(notificationScreensForPathname("/thread")).toEqual([]);
    expect(notificationScreensForPathname("/channel")).toEqual([]);
    expect(notificationScreensForPathname("/notifications")).toEqual([]);
    expect(notificationScreensForPathname(null)).toEqual([]);
  });

  it("reads a vote's notice on the vote's own page, never on Recruitment (#7674)", () => {
    expect(notificationScreensForPathname("/bid-vote")).toEqual(["bid_vote"]);
    expect(notificationScreensForPathname("/recruitment")).toEqual(["rush"]);
  });

  it("covers every non-chat screen a notification tap lands on", () => {
    const params = {
      eventId: "e-1",
      taskId: "t-1",
      candidateId: "c-1",
      voteId: "v-1",
      suggestionId: "s-1",
    };
    for (const screen of [
      "events",
      "tasks",
      "points",
      // Not "billing": it opens Settings, whose pages mark nothing seen. It's
      // read when opened.
      "service",
      "members",
      "rush",
      "bid_vote",
      "ai_suggestions",
      "suggestions",
      // The weekly recap push (#4985).
      "activity",
    ]) {
      expect(
        notificationScreensForPathname(landsOn(screen, params)),
        screen,
      ).toContain(screen);
    }
  });
});
