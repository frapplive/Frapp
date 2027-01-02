import { describe, expect, it } from "vitest";
import {
  isNoticeAbout,
  notificationDestination,
} from "@repo/hooks/notification-rows";
import { arrivalOf } from "@/frapp/flip-map";
import { notificationPath } from "@/frapp/shell/notification-path";
import { noticesShownOn } from "./seen-screens";
import { resolveNotificationTarget } from "./targets";

/** What the screen at a path shows, its params read as the app reads them. */
function shownAt(path: string) {
  const [pathname = "", query] = path.split("?");
  return noticesShownOn(
    pathname,
    Object.fromEntries(new URLSearchParams(query)),
  );
}

describe("noticesShownOn", () => {
  it.each([
    ["/profile", ["points", "service"]],
    ["/directory", ["members"]],
    ["/calendar", ["events", "tasks"]],
    ["/tasks", ["tasks", "activity", "ai_suggestions"]],
    ["/recruitment", ["rush"]],
    ["/suggestions", ["suggestions"]],
  ])("reads every row a place lists, on %s", (path, screens) => {
    expect(shownAt(path)).toEqual(screens);
  });

  it.each([
    ["/event?id=e1", { to: "event", id: "e1" }],
    ["/task?id=t1", { to: "task", id: "t1" }],
    ["/posting?posting=o1", { to: "posting", id: "o1" }],
    ["/meeting?id=m1", { to: "minutes", id: "m1" }],
    ["/minutes?id=m1", { to: "minutes", id: "m1" }],
    ["/prospect?prospect=c1", { to: "prospect", id: "c1" }],
    // Never on Recruitment (#7674).
    ["/bid-vote?vote=v1", { to: "bid-vote", id: "v1" }],
    ["/suggestion?id=s1", { to: "suggestion", id: "s1" }],
  ])("reads one thing's own rows, on %s", (path, subject) => {
    expect(shownAt(path)).toEqual(subject);
  });

  it("leaves chat to the channel read, and unknown routes alone", () => {
    for (const path of ["/thread", "/channel", "/notifications", "/event"]) {
      expect(shownAt(path)).toEqual([]);
    }
    expect(noticesShownOn(null)).toEqual([]);
  });

  it.each([
    ["events", { eventId: "e-1" }],
    ["tasks", { taskId: "t-1" }],
    ["tasks", { openTaskId: "o-1" }],
    ["points", {}],
    // Not "billing": it opens Settings, whose pages mark nothing seen. It's
    // read when opened.
    ["service", {}],
    ["members", {}],
    ["rush", { candidateId: "c-1" }],
    ["bid_vote", { voteId: "v-1" }],
    ["ai_suggestions", { sourceType: "meeting", sourceId: "m-1" }],
    ["ai_suggestions", {}],
    ["suggestions", { suggestionId: "s-1" }],
  ])("reads a %s notice on what its row opens: %o", (screen, names) => {
    const row = { title: "", data: { target: { screen, ...names } } };
    const opens = notificationDestination(row)!;
    const path = notificationPath(opens)!;
    const shown = shownAt(path);
    expect(
      "to" in shown ? isNoticeAbout(row, shown) : shown.includes(screen),
      path,
    ).toBe(true);
  });

  /** Where a tapped push lands: its target, then the flip map. */
  const landsOn = (screen: string, names: Record<string, string>) => {
    const route = resolveNotificationTarget({ target: { screen, ...names } });
    return (
      arrivalOf(route)?.path ??
      `${route.pathname}?${new URLSearchParams(route.params)}`
    );
  };

  it.each([
    ["events", { eventId: "e-1" }],
    ["tasks", { taskId: "t-1" }],
    ["points", {}],
    ["service", {}],
    ["members", {}],
    ["rush", { candidateId: "c-1" }],
    ["bid_vote", { voteId: "v-1" }],
    ["ai_suggestions", {}],
    ["suggestions", { suggestionId: "s-1" }],
    // The weekly recap push (#4985).
    ["activity", {}],
  ])("reads a %s notice where its push lands: %o", (screen, names) => {
    const shown = shownAt(landsOn(screen, names));
    const row = { data: { target: { screen, ...names } } };
    expect(
      "to" in shown ? isNoticeAbout(row, shown) : shown.includes(screen),
    ).toBe(true);
  });
});
