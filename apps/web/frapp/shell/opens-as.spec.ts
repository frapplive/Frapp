import { describe, expect, it } from "vitest";
import { recordAt } from "./opens-as";

/** What each address opens, where, and the place a link to it opens it over. */
const OPENS: readonly [address: string, opens: string, home: string][] = [
  ["/events?event=e1", "event e1 side", "/events"],
  [
    "/events?view=month&day=2026-08-04&event=e1&tab=who",
    "event e1 side",
    "/events?view=month&day=2026-08-04",
  ],
  ["/events?event=e1&edit=1", "edit-event e1 middle", "/events?event=e1"],
  [
    "/events?new=event&day=2026-08-04",
    "new-event  middle",
    "/events?day=2026-08-04",
  ],
  ["/events?council=v1", "council-visit v1 side", "/events"],
  ["/events?task=t1", "task t1 side", "/events"],
  ["/events?task=t1&edit=1", "edit-task t1 side", "/events?task=t1"],
  ["/events?new=task", "new-task  side", "/events?view=tasks"],
  ["/events?posting=p1", "posting p1 side", "/events?view=tasks"],
  ["/events?posting=p1&edit=1", "edit-posting p1 side", "/events?posting=p1"],
  ["/meetings/m1", "minutes m1 middle", "/documents?type=minutes"],
  ["/meetings/m1/notes", "minutes m1 middle", "/documents?type=minutes"],
  [
    "/meetings/m1/transcript",
    "transcript m1 middle",
    "/documents?type=minutes",
  ],
  [
    "/events?event=e1&minutes=m1",
    "edit-minutes m1 middle",
    "/documents?type=minutes",
  ],
  ["/whats-new", "whats-new  alone", "/chat"],
  ["/settings/roles", "settings  window", "/chat"],
];

describe("what each address opens", () => {
  it.each(OPENS)("%s", (address, opens, home) => {
    const record = recordAt(address);
    expect(record && `${record.kind} ${record.id} ${record.at}`).toBe(opens);
    expect(record?.home).toBe(home);
  });

  it.each([
    "/chat?channel=c1",
    "/events?day=2026-08-04",
    "/documents",
    "/photos",
  ])("%s is a place", (address) => expect(recordAt(address)).toBeNull());

  it("keeps an event in its pane through its parts, and a file in its own", () => {
    expect(recordAt("/events?event=e1&part=tasks")?.key).toBe(
      recordAt("/events?event=e1")?.key,
    );
    expect(recordAt("/meetings/m1/notes")?.key).toBe(
      recordAt("/meetings/m1")?.key,
    );
    expect(recordAt("/settings/roles")?.key).toBe(
      recordAt("/settings/billing")?.key,
    );
  });
});
