import { describe, expect, it } from "vitest";
import { boxAt, recordAt } from "./opens-as";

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
  // What Frapp Intelligence drafted, in the form it is changed in.
  ["/events?new=1&ask=s1", "new-event s1 middle", "/events"],
  // One made from a line of minutes stands beside them.
  [
    "/events?new=1&minutes=m1&suggestion=s1",
    "new-event s1 side",
    "/meetings/m1",
  ],
  ["/events?new=task&minutes=m1&item=0", "new-task 0 side", "/meetings/m1"],
  [
    "/events?event=e1&edit=1&ask=s1",
    "edit-event e1 middle",
    "/events?event=e1",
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
  [
    "/documents?folder=f1&document=d1",
    "file d1 middle",
    "/documents?folder=f1",
  ],
  [
    "/documents?document=d1&access=d1",
    "permissions d1 side",
    "/documents?document=d1",
  ],
  ["/documents?folder=f1&panel=upload", "upload  side", "/documents?folder=f1"],
  [
    "/documents?type=minutes&new=minutes",
    "new-minutes  side",
    "/documents?type=minutes",
  ],
  ["/documents?folder=f1&new=1", "upload  side", "/documents?folder=f1"],
  ["/documents?view=backwork&class=MATH 2010", "folder  middle", "/documents"],
  [
    "/documents?view=backwork&document=b1",
    "backwork-file b1 middle",
    "/documents?view=backwork",
  ],
  ["/photos?album=a1", "album  middle", "/photos"],
  ["/messages?channel=c1", "conversation c1 null", "/messages"],
  ["/messages?new=1", "conversation  null", "/messages"],
  ["/messages?request=r1", "conversation r1 null", "/messages"],
  [
    "/chat?channel=c1&thread=m1&responses=m2",
    "form-responses m2 middle",
    "/chat?channel=c1&thread=m1",
  ],
  ["/profile?open=points", "profile  side", "/members"],
  ["/profile?open=service&entry=e1", "profile  side", "/members"],
  [
    "/members?tab=alumni&member=u1&points=1",
    "member-points u1 side",
    "/members?tab=alumni",
  ],
  ["/rush?view=signups&prospect=p1", "prospect p1 side", "/rush?view=signups"],
  ["/rush?vote=v1", "bid-vote v1 alone", "/rush"],
  ["/rush?view=signups&code=l1", "signup-code l1 side", "/rush?view=signups"],
  ["/rush?view=signups&form=1", "signup-form 1 middle", "/rush?view=signups"],
  [
    "/rush?view=signups&form=1&question=q1",
    "signup-form 1 middle",
    "/rush?view=signups",
  ],
  [
    "/recruitment?season=s1&candidate=c1",
    "candidate c1 side",
    "/recruitment?season=s1",
  ],
  ["/recruitment?form=1", "council-form 1 alone", "/recruitment"],
  ["/chapters?chapter=c1", "council-chapter c1 side", "/chapters"],
  [
    "/council-events?council-event=v1",
    "council-event v1 side",
    "/council-events",
  ],
  [
    "/council-events?council-event=v1&edit=1",
    "edit-council-event v1 middle",
    "/council-events?council-event=v1",
  ],
  [
    "/council-events?new=1&day=2026-08-04",
    "new-council-event  middle",
    "/council-events",
  ],
  [
    "/suggestions?suggestion=s1&edit=1",
    "edit-suggestion s1 side",
    "/suggestions?suggestion=s1",
  ],
  ["/suggestions?panel=new", "new-suggestion  side", "/suggestions"],
  ["/service-review", "service-review  side", "/chat"],
  [
    "/channel-reports?channel=c1",
    "channel-reports c1 side",
    "/chat?channel=c1",
  ],
  ["/channel-reports", "channel-reports  side", "/chat"],
  ["/whats-new", "whats-new  alone", "/chat"],
  ["/settings/roles", "settings  window", "/chat"],
];

/** What opens over any page and leaves its address alone. */
const BOXES: readonly [address: string, box: object, home: string][] = [
  [
    "/members?tab=alumni&member=u1",
    { kind: "person", userId: "u1" },
    "/members?tab=alumni",
  ],
  ["/members?new=1", { kind: "invite" }, "/members"],
  [
    "/profile?open=service&new=1",
    { kind: "log-hours" },
    "/profile?open=service",
  ],
];

describe("what opens over a page", () => {
  it.each(BOXES)("%s", (address, box, home) => {
    expect(boxAt(address)).toEqual({ box, home });
    expect(boxAt(home)).toBeNull();
  });

  it.each([
    "/members",
    "/members?member=",
    "/members?member=u1&points=1",
    "/profile?open=service",
    "/events?new=event",
  ])("%s opens a page", (address) => expect(boxAt(address)).toBeNull());
});

describe("what each address opens", () => {
  it.each(OPENS)("%s", (address, opens, home) => {
    const record = recordAt(address);
    expect(record && `${record.kind} ${record.id} ${record.at}`).toBe(opens);
    expect(record?.home).toBe(home);
  });

  it.each([
    "/chat",
    "/messages?request=all",
    "/events?day=2026-08-04",
    "/documents",
    "/photos",
  ])("%s is a place", (address) => expect(recordAt(address)).toBeNull());

  it("gives a form that makes something a pane for each thing that fills it in", () => {
    const forms = [
      "/events?new=event",
      "/events?new=event&day=2026-08-04",
      "/events?new=event&day=2026-08-05",
      "/events?new=event&duplicate=e1",
      "/events?new=1&minutes=m1&suggestion=s1",
      "/events?new=1&suggestion=s1",
      "/events?new=task",
      "/events?new=task&day=2026-08-04",
      "/events?new=task&minutes=m1&item=0",
      "/events?new=task&minutes=m1&item=1",
      "/events?new=task&minutes=m2&item=0",
      "/council-events?new=1",
      "/council-events?new=1&day=2026-08-04",
    ];
    const keys = forms.map((address) => recordAt(address)?.key);
    expect(new Set(keys).size).toBe(forms.length);
    // Where Calendar was is no part of it.
    expect(recordAt("/events?view=month&new=event")?.key).toBe(keys[0]);
  });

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
