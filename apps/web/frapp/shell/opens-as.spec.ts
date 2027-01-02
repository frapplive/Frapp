import { describe, expect, it } from "vitest";
import { EVENT_FORM_LABELS } from "@repo/chat-core/event-form";
import { FORM_PAGE_WORDS } from "@repo/chat-core/forms";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { COUNCIL_CHAPTER_WORDS } from "@repo/hooks/council-chapter-page";
import { COUNCIL_EVENT_WORDS } from "@repo/hooks/council-events";
import { COUNCIL_FORM_WORDS } from "@repo/hooks/council-form";
import { COUNCIL_RECRUITMENT_WORDS } from "@repo/hooks/council-recruitment";
import { COUNCIL_VISIT_WORDS } from "@repo/hooks/council-visits";
import { DRIVE_ACCESS_WORDS } from "@repo/hooks/drive-access";
import { DRIVE_SETTINGS_WORDS } from "@repo/hooks/drive-settings";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { POSTING_PAGE_WORDS } from "@repo/hooks/posting-page";
import { ACCESS_WORDS } from "@repo/hooks/resource-access";
import { UPLOAD_WORDS } from "@repo/hooks/resource-upload";
import { RUSH_BID_VOTE_WORDS } from "@repo/hooks/rush-bid-vote-words";
import { RUSH_SIGNUPS_WORDS } from "@repo/hooks/rush-signups";
import { boxAt, pageNameAt, recordAt, type RecordKind } from "./opens-as";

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
  [
    "/documents?folder=f1&panel=import",
    "import-folder  side",
    "/documents?folder=f1",
  ],
  ["/documents?panel=drive", "drive-settings  side", "/documents"],
  [
    "/documents?panel=drive-access",
    "drive-access  middle",
    "/documents?panel=drive",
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
  ["/recruitment?chapter=c1", "recruiting-chapter c1 side", "/recruitment"],
  ["/suggestions", "suggestions  alone", "/chat"],
  ["/suggestions?suggestion=s1", "suggestion s1 side", "/suggestions"],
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

/**
 * What the tab says, for every kind there is, in its page's own word. A level of a place and a page of
 * Settings are called what their address is, so they have no one name here.
 */
const TITLES: Readonly<
  Record<
    Exclude<RecordKind, "folder" | "album" | "conversation" | "settings">,
    string
  >
> = {
  event: EVENT_PAGE_WORDS.title,
  "edit-event": EVENT_FORM_LABELS.editTitle,
  "new-event": EVENT_FORM_LABELS.newTitle,
  "council-visit": COUNCIL_VISIT_WORDS.eyebrow,
  task: "Task",
  "edit-task": TASK_FORM_LABELS.editTitle,
  "new-task": TASK_FORM_LABELS.newTitle,
  posting: POSTING_PAGE_WORDS.title,
  "edit-posting": POSTING_PAGE_WORDS.editTitle,
  minutes: "Minutes",
  "edit-minutes": "Minutes",
  transcript: "Transcript",
  file: "Document",
  "backwork-file": "Backwork",
  permissions: ACCESS_WORDS.title,
  upload: UPLOAD_WORDS.title,
  "import-folder": UPLOAD_WORDS.importFolder,
  "drive-settings": DRIVE_SETTINGS_WORDS.title,
  "drive-access": DRIVE_ACCESS_WORDS.review,
  "new-minutes": "New minutes",
  "form-responses": FORM_PAGE_WORDS.responses,
  profile: "Profile",
  "member-points": "Points",
  prospect: "Prospect",
  "bid-vote": RUSH_BID_VOTE_WORDS.title,
  "signup-form": RUSH_SIGNUPS_WORDS.form,
  "signup-code": RUSH_SIGNUPS_WORDS.code,
  candidate: COUNCIL_RECRUITMENT_WORDS.candidate,
  "recruiting-chapter": COUNCIL_RECRUITMENT_WORDS.chapter,
  "council-form": COUNCIL_FORM_WORDS.title,
  "council-chapter": COUNCIL_CHAPTER_WORDS.title,
  "council-event": EVENT_PAGE_WORDS.title,
  "edit-council-event": COUNCIL_EVENT_WORDS.editTitle,
  "new-council-event": COUNCIL_EVENT_WORDS.newTitle,
  suggestions: "Suggestions for Frapp",
  suggestion: "Suggestion",
  "edit-suggestion": "Edit suggestion",
  "new-suggestion": "New suggestion",
  "service-review": "Waiting for review",
  "channel-reports": "Reports",
  "whats-new": "What's new",
};

describe("what the tab says", () => {
  const inTable = OPENS.map(([address]) => ({
    address,
    kind: recordAt(address)!.kind,
  }));

  it("is what the page is, at every address in the table", () => {
    const said = inTable.flatMap(({ address, kind }) =>
      // The meeting's own page, where its notes are.
      kind in TITLES && !address.endsWith("/notes")
        ? [[address, pageNameAt(address)]]
        : [],
    );
    expect(said).toEqual(
      said.map(([address]) => [
        address,
        TITLES[recordAt(address!)!.kind as keyof typeof TITLES],
      ]),
    );
    // Every kind in the table has an address here.
    const kinds = new Set<string>(inTable.map(({ kind }) => kind));
    expect(Object.keys(TITLES).filter((kind) => !kinds.has(kind))).toEqual([]);
  });

  it.each([
    ["/meetings/m1/notes", "Your notes"],
    ["/events", "Calendar"],
    ["/events?view=tasks", "Tasks"],
    ["/documents", "Resources"],
    ["/documents?folder=f1", "Resources"],
    ["/documents?type=minutes", "Meetings"],
    ["/documents?view=backwork", "Backwork"],
    ["/photos?album=a1", "Photos"],
    ["/messages?channel=c1", "Messages"],
    ["/chat?channel=c1", "Chat"],
    ["/members", "Directory"],
    ["/rush?view=signups", "Recruitment"],
    ["/recruitment", "Recruitment"],
    ["/settings/roles", "Settings"],
    ["/settings/appearance", "Appearance"],
  ])("%s is %s", (address, title) => expect(pageNameAt(address)).toBe(title));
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
