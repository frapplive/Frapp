import { describe, expect, it } from "vitest";
import { noticesShownAt } from "./seen-screens";

describe("noticesShownAt", () => {
  it.each([
    // Calendar lists events and, on their days, tasks; the rest is on Tasks.
    ["/events", ["events", "tasks"]],
    ["/events?day=2026-10-02", ["events", "tasks"]],
    ["/events?view=tasks", ["tasks", "activity", "ai_suggestions"]],
    ["/members", ["members"]],
    ["/profile", ["points", "service"]],
    ["/profile?open=points", ["points", "service"]],
    ["/rush", ["rush"]],
    ["/suggestions", ["suggestions"]],
    ["/chapters", ["council_chapters"]],
  ])("reads every row a page lists, at %s", (address, screens) => {
    expect(noticesShownAt(address)).toEqual(screens);
  });

  it.each([
    ["/events?event=e1", { to: "event", id: "e1" }],
    ["/events?view=tasks&event=e1", { to: "event", id: "e1" }],
    ["/events?task=t1", { to: "task", id: "t1" }],
    ["/events?posting=o1", { to: "posting", id: "o1" }],
    ["/events?minutes=m1", { to: "minutes", id: "m1" }],
    ["/meetings/m1", { to: "minutes", id: "m1" }],
    ["/meetings/m1/notes", { to: "minutes", id: "m1" }],
    ["/rush?prospect=c1", { to: "prospect", id: "c1" }],
    // Recruitment's own rows are left to Recruitment (#7674).
    ["/rush?vote=v1", { to: "bid-vote", id: "v1" }],
    ["/suggestions?suggestion=s1", { to: "suggestion", id: "s1" }],
  ])("reads one record's own rows, at %s", (address, subject) => {
    expect(noticesShownAt(address)).toEqual(subject);
  });

  it.each([
    // A form, over whatever page.
    "/events?new=1",
    "/events?new=task",
    "/events?event=e1&edit=1",
    "/rush?form=edit",
    // A record no notice is about.
    "/events?council=c1",
    "/members?member=u1&points=1",
    "/meetings/m1/transcript",
    "/chapters?chapter=c1",
    // A chat row is read by reading its channel.
    "/chat",
    "/chat?channel=c1",
    // Each page of Settings marks its own (#3837).
    "/settings",
    "/settings/members",
    // No page of ours.
    "/activity",
    "/eventsfoo",
    "/",
  ])("reads none at %s", (address) => {
    expect(noticesShownAt(address)).toEqual([]);
  });
});
