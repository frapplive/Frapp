import { describe, expect, it } from "vitest";
import {
  SYSTEM_SENDER_ID,
  type SentNotificationCategory,
} from "@repo/validation";
import {
  groupNotificationsBySource,
  notificationBadge,
  notificationChatTarget,
  notificationDestination,
  notificationItemTarget,
  notificationSourceKey,
  notificationSymbol,
  isNoticeAbout,
  isTileKind,
  NOTIFICATION_BADGE,
  NOTIFICATION_KIND_LABEL,
  NOTIFICATION_PLACE,
  NOTIFICATION_PROMISES,
  notificationPromise,
  notificationTarget,
  notificationLook,
  notificationTitle,
  notificationWhen,
  splitNotificationsByDay,
  type NotificationDestination,
  type NotificationEntry,
  titleAroundName,
  unreadNonChatNotificationCount,
} from "./notification-rows";

const chat = (data: Record<string, unknown>, body = "hello") => ({
  title: "Ryan Castellano in #general",
  body,
  data: {
    target: { screen: "chat", channelId: "c1" },
    senderId: "ryan",
    ...data,
  },
});

describe("notificationLook", () => {
  it("reads a chat row's kind and sender from its data", () => {
    expect(notificationLook(chat({ chatKind: "dm" }))).toEqual({
      kind: "dm",
      personId: "ryan",
      mentioned: false,
    });
    expect(notificationLook(chat({ chatKind: "announcement" })).kind).toBe(
      "announcement",
    );
  });

  it("draws a row that mentions the viewer as a mention, whatever its conversation", () => {
    expect(
      notificationLook(chat({ chatKind: "channel", mentioned: true })),
    ).toEqual({ kind: "mention", personId: "ryan", mentioned: true });
  });

  it("takes the mention from the server alone, never the body re-read", () => {
    // The list of who a message mentions is the server's. A row written before
    // #4346 doesn't say, so it is a plain message even when its body names the
    // viewer.
    const old = chat({}, "@Marcus Ellison @Devin Okafor can you cover?");
    expect(notificationLook(old)).toEqual({
      kind: "chat",
      personId: "ryan",
      mentioned: false,
    });
    const said = chat(
      { chatKind: "channel" },
      "@Marcus Ellison can you cover?",
    );
    expect(notificationLook(said).mentioned).toBe(false);
  });

  it("draws the system sender as a notice, not an unknown person", () => {
    const row = chat({ senderId: "00000000-0000-0000-0000-000000000000" });
    expect(notificationLook(row)).toEqual({
      kind: "other",
      personId: null,
      mentioned: false,
    });
  });

  it("draws a join as the member who joined", () => {
    const look = notificationLook({
      title: "Owen Delacroix joined",
      body: "Now in the chapter on Frapp",
      data: { target: { screen: "members" }, memberUserId: "owen" },
    });
    expect(look).toEqual({ kind: "join", personId: "owen", mentioned: false });
  });

  it("draws logged service hours as service hours, though they open Activity", () => {
    expect(
      notificationLook({
        title: "Luke Anders logged 2 service hours",
        body: "Campus cleanup · Saturday, November 28",
        data: {
          target: { screen: "activity", view: "hours", entryId: "entry-1" },
        },
      }),
    ).toEqual({ kind: "service", personId: null, mentioned: false });
  });

  it("draws a notice no person is behind as its screen's tile", () => {
    const tile = (screen: string) =>
      notificationLook({
        title: "t",
        body: null,
        data: { target: { screen } },
      });
    expect(tile("tasks")).toEqual({
      kind: "tasks",
      personId: null,
      mentioned: false,
    });
    expect(tile("events").kind).toBe("events");
    expect(tile("billing").kind).toBe("billing");
    expect(tile("chat_reports").kind).toBe("reports");
    // The weekly recap push (#4985).
    expect(tile("activity").kind).toBe("recap");
    expect(tile("bid_vote").kind).toBe("bid-vote");
    expect(tile("rush").kind).toBe("recruitment");
    expect(tile("roles").kind).toBe("role");
    expect(tile("something-new").kind).toBe("other");
    expect(notificationLook({ title: "t", body: null, data: null }).kind).toBe(
      "other",
    );
    expect(isTileKind("tasks")).toBe(true);
    expect(isTileKind("join")).toBe(false);
  });
});

describe("titleAroundName", () => {
  it("never cuts an emoji: a name that is the start of a longer one isn't found (#6796)", () => {
    // A renamed member ("Sam 👍") against an older title ("Sam 👍🏽 …").
    expect(titleAroundName("Sam 👍🏽 in #general", "Sam 👍")).toBeNull();
    expect(titleAroundName("Family from 👨‍👩‍👧", "👩‍👧")).toBeNull();
    expect(titleAroundName("Sam 🏈 in #general", "Sam 🏈")).toEqual({
      before: "",
      name: "Sam 🏈",
      after: " in #general",
    });
  });

  it("splits the title around the person's name", () => {
    expect(
      titleAroundName("Ryan Castellano in #general", "Ryan Castellano"),
    ).toEqual({
      before: "",
      name: "Ryan Castellano",
      after: " in #general",
    });
    expect(
      titleAroundName("Announcement from Aaron Whitfield", "Aaron Whitfield"),
    ).toEqual({
      before: "Announcement from ",
      name: "Aaron Whitfield",
      after: "",
    });
  });

  it("looks only where the server puts the name, so 'Ann' never lights 'Announcement'", () => {
    expect(titleAroundName("Announcement from Ann", "Ann")).toEqual({
      before: "Announcement from ",
      name: "Ann",
      after: "",
    });
    expect(titleAroundName("Big news from Ann's team", "Ann")).toBeNull();
  });

  it("gives up when the name isn't in the title", () => {
    expect(titleAroundName("New Message", "Ryan Castellano")).toBeNull();
    expect(titleAroundName("Ryan in #general", null)).toBeNull();
  });
});

describe("notificationTitle", () => {
  it("drops U+FFFC from a title, which carries typed text too (a task's, an event's)", () => {
    expect(notificationTitle("Book the venue \uFFFC")).toBe("Book the venue");
  });
});

describe("notificationWhen", () => {
  const NOW = new Date(2026, 7, 17, 20);
  it("shows a clock time today, a weekday this week, and a date before that", () => {
    const today = notificationWhen(new Date(2026, 7, 17, 9).toISOString(), NOW);
    expect(today?.isToday).toBe(true);
    expect(today?.time).toMatch(/9:00/);
    const week = notificationWhen(new Date(2026, 7, 15, 9).toISOString(), NOW);
    expect(week).toEqual({
      isToday: false,
      time: new Date(2026, 7, 15).toLocaleDateString(undefined, {
        weekday: "long",
      }),
    });
    const older = notificationWhen(new Date(2026, 6, 1, 9).toISOString(), NOW);
    expect(older?.time).toBe(
      new Date(2026, 6, 1).toLocaleDateString(undefined, {
        month: "long",
        day: "numeric",
      }),
    );
  });

  it("drops a timestamp that doesn't parse", () => {
    expect(notificationWhen("not a date", NOW)).toBeNull();
  });
});

describe("groupNotificationsBySource (#3948)", () => {
  type Row = { id: string; data: unknown; unread: boolean };
  const row = (id: string, data: unknown, unread = true): Row => ({
    id,
    data,
    unread,
  });
  const inChannel = (
    channelId: string,
    extra: Record<string, unknown> = {},
  ) => ({
    target: { screen: "chat", channelId },
    senderId: "ryan",
    ...extra,
  });
  const isUnread = (r: Row) => r.unread;

  it("collapses one channel's rows into its newest", () => {
    const entries = groupNotificationsBySource(
      [
        row("a", inChannel("c1")),
        row("b", { target: { screen: "events" } }),
        row("c", inChannel("c1"), false),
        row("d", inChannel("c2")),
        row("e", inChannel("c1")),
      ],
      { isUnread },
    );
    expect(entries.map((e) => e.key)).toEqual(["chat:c1", "b", "chat:c2"]);
    expect(entries[0]).toMatchObject({
      lead: { id: "a" },
      unreadIds: ["a", "e"],
    });
    expect(entries[0]!.rows.map((r) => r.id)).toEqual(["a", "c", "e"]);
  });

  it("keeps a mention on its own and a thread apart from its channel", () => {
    const entries = groupNotificationsBySource(
      [
        row("a", inChannel("c1", { mentioned: true })),
        row("b", inChannel("c1")),
        row("c", {
          target: { screen: "chat", channelId: "c1", threadRootId: "m1" },
        }),
        row("d", inChannel("c1", { mentioned: true })),
      ],
      { isUnread },
    );
    expect(entries.map((e) => e.key)).toEqual([
      "a",
      "chat:c1",
      "chat:c1:thread:m1",
      "d",
    ]);
  });

  it("never groups rows that aren't chat", () => {
    const entries = groupNotificationsBySource(
      [
        row("a", { target: { screen: "events" } }),
        row("b", { target: { screen: "events" } }),
        row("c", null),
      ],
      { isUnread },
    );
    expect(entries).toHaveLength(3);
  });

  it("under unread, drops read rows before grouping", () => {
    const entries = groupNotificationsBySource(
      [
        row("a", inChannel("c1"), false),
        row("b", inChannel("c1")),
        row("c", { target: { screen: "events" } }, false),
      ],
      { isUnread, filter: "unread" },
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ lead: { id: "b" } });
  });
});

describe("unreadNonChatNotificationCount", () => {
  it("counts unread rows that point anywhere but chat, which the channel counts already hold", () => {
    expect(
      unreadNonChatNotificationCount([
        { id: "a", read_at: null, data: { target: { screen: "events" } } },
        { id: "b", read_at: null, data: { target: { screen: "chat" } } },
        {
          id: "c",
          read_at: "2026-11-24T10:00:00Z",
          data: { target: { screen: "tasks" } },
        },
        { id: "d", read_at: null, data: null },
        "not a row",
      ]),
    ).toBe(2);
  });

  it("leaves out a request from another chapter, which rings no badge until it is accepted", () => {
    expect(
      unreadNonChatNotificationCount([
        {
          id: "q",
          read_at: null,
          data: { target: { screen: "chat", requestId: "q1" } },
        },
      ]),
    ).toBe(0);
  });

  it("is 0 for anything that isn't a list", () => {
    expect(unreadNonChatNotificationCount(undefined)).toBe(0);
  });

  // #7559: a reaction to the member's message marks no unread message, so no
  // channel count holds it.
  it("counts an unread reaction row, though it points at chat", () => {
    expect(
      unreadNonChatNotificationCount([
        {
          id: "r",
          read_at: null,
          data: { target: { screen: "chat", channelId: "c" }, reaction: true },
        },
      ]),
    ).toBe(1);
  });
});

describe("groupNotificationsBySource and reactions (#7559)", () => {
  it("keeps a reaction row out of its conversation's entry", () => {
    const rows = [
      {
        id: "m",
        data: { target: { screen: "chat", channelId: "c" }, senderId: "s" },
      },
      {
        id: "r",
        data: {
          target: { screen: "chat", channelId: "c" },
          senderId: "t",
          reaction: true,
        },
      },
    ];
    const entries = groupNotificationsBySource(rows, { isUnread: () => true });
    expect(entries.map((entry) => entry.rows.map((row) => row.id))).toEqual([
      ["m"],
      ["r"],
    ]);
  });
});

describe("NOTIFICATION_BADGE (#4476)", () => {
  it("gives each person kind one badge, read by web and the phone", () => {
    expect(NOTIFICATION_BADGE.mention).toEqual({ mark: "@" });
    expect(NOTIFICATION_BADGE.channel).toEqual({ mark: "#" });
    expect(NOTIFICATION_BADGE.join).toEqual({ mark: "+" });
    expect(NOTIFICATION_BADGE.announcement).toEqual({ announcement: true });
    // A DM wears Direct messages' glyph on both clients; until #4476 the
    // phone drew the chat bubble for it.
    expect(NOTIFICATION_BADGE.dm).toEqual({ glyph: "direct" });
    expect(NOTIFICATION_BADGE.chat).toEqual({ glyph: "chat" });
    // Every person kind has one, and no tile kind does.
    for (const kind of Object.keys(NOTIFICATION_BADGE)) {
      expect(isTileKind(kind as never)).toBe(false);
    }
  });
});

describe("notificationTarget (3D7, #7439)", () => {
  const member = (id: string) => id === "u-1";
  const row = (target: Record<string, unknown>, extra = {}) => ({
    title: "Notice",
    data: { target, ...extra },
  });

  it("opens a new member's page only when the roster holds them", () => {
    const join = (id: string | null) =>
      row({ screen: "members" }, id ? { memberUserId: id } : {});
    expect(notificationTarget(join("u-1"), member)).toEqual({
      place: "directory",
      memberUserId: "u-1",
      profileDoor: null,
      reviewQueue: false,
    });
    expect(notificationTarget(join("u-2"), member)?.memberUserId).toBeNull();
    expect(notificationTarget(join("u-1"))?.memberUserId).toBeNull();
    expect(notificationTarget(join(null), member)?.memberUserId).toBeNull();
  });

  it("opens your Points, or your own hours' notice on Hours", () => {
    expect(notificationTarget(row({ screen: "points" }))).toEqual({
      place: "profile",
      memberUserId: null,
      profileDoor: "points",
      reviewQueue: false,
    });
    expect(notificationTarget(row({ screen: "service" }))?.profileDoor).toBe(
      "service",
    );
  });

  it("opens Hours on Study for a notice that says what study hours you owe (#8758)", () => {
    expect(
      notificationTarget(row({ screen: "service", view: "study" })),
    ).toEqual({
      place: "profile",
      memberUserId: null,
      profileDoor: "study",
      reviewQueue: false,
    });
  });

  it("opens Waiting for review, not your own Hours, for an approver's notice about someone else's entry (#7897)", () => {
    const logged = row({ screen: "activity", view: "hours", entryId: "e1" });
    expect(notificationTarget(logged)).toEqual({
      place: "profile",
      memberUserId: null,
      profileDoor: null,
      reviewQueue: true,
    });
    expect(notificationTarget(row({ screen: "service" }))?.reviewQueue).toBe(
      false,
    );
  });

  it("names no member for anything but a join, and nothing for a kind with nowhere to go", () => {
    expect(
      notificationTarget(
        row(
          { screen: "chat", channelId: "c1" },
          { senderId: "u-1", chatKind: "dm" },
        ),
        member,
      ),
    ).toEqual({
      place: "messages",
      memberUserId: null,
      profileDoor: null,
      reviewQueue: false,
    });
    expect(notificationTarget(row({ screen: "billing" }))).toBeNull();
  });
});

describe("notificationItemTarget (#8376)", () => {
  it("reads an event, task, or open-task posting from data.target", () => {
    expect(
      notificationItemTarget({
        data: { target: { screen: "events", eventId: "e1" } },
      }),
    ).toEqual({ kind: "event", eventId: "e1" });

    expect(
      notificationItemTarget({
        data: { target: { screen: "tasks", taskId: "t1" } },
      }),
    ).toEqual({ kind: "task", taskId: "t1" });

    expect(
      notificationItemTarget({
        data: { target: { screen: "tasks", openTaskId: "p1" } },
      }),
    ).toEqual({ kind: "posting", postingId: "p1" });
  });

  it("returns null for chat rows, rows without item ids, or rows with no target", () => {
    expect(
      notificationItemTarget({
        data: { target: { screen: "chat", channelId: "c1" } },
      }),
    ).toBeNull();
    expect(
      notificationItemTarget({
        data: { target: { screen: "events", meetingId: "m1" } },
      }),
    ).toBeNull();
    expect(
      notificationItemTarget({
        data: { target: { screen: "tasks" } },
      }),
    ).toBeNull();
    expect(notificationItemTarget({ data: {} })).toBeNull();
    expect(notificationItemTarget({})).toBeNull();
  });
});

describe("isNoticeAbout", () => {
  const notice = (screen: string, names: Record<string, string>) => ({
    data: { target: { screen, ...names } },
  });
  const suggested = notice("ai_suggestions", {
    sourceType: "meeting",
    sourceId: "m1",
  });

  it.each([
    ["event", notice("events", { eventId: "x" })],
    ["event", notice("events", { eventId: "x", meetingId: "m1" })],
    ["task", notice("tasks", { taskId: "x", view: "review" })],
    ["posting", notice("tasks", { openTaskId: "x" })],
    ["minutes", notice("events", { eventId: "e1", meetingId: "x" })],
    ["minutes", notice("events", { meetingId: "x" })],
    [
      "minutes",
      notice("ai_suggestions", { sourceType: "meeting", sourceId: "x" }),
    ],
    ["suggestion", notice("suggestions", { suggestionId: "x" })],
    ["bid-vote", notice("bid_vote", { voteId: "x" })],
    ["prospect", notice("rush", { candidateId: "x" })],
  ] as const)("matches one %s by its id alone", (to, row) => {
    expect(isNoticeAbout(row, { to, id: "x" })).toBe(true);
    expect(isNoticeAbout(row, { to, id: "y" })).toBe(false);
    const other = to === "task" ? "posting" : "task";
    expect(isNoticeAbout(row, { to: other, id: "x" })).toBe(false);
  });

  it("takes the tasks suggested from an event's minutes for the event's own", () => {
    const event = { to: "event", id: "e1" } as const;
    expect(isNoticeAbout(suggested, event)).toBe(false);
    expect(isNoticeAbout(suggested, { ...event, meetingIds: ["m1"] })).toBe(
      true,
    );
  });

  it("matches none that names nothing", () => {
    for (const row of [notice("events", {}), { data: null }, {}]) {
      expect(isNoticeAbout(row, { to: "event", id: "x" })).toBe(false);
    }
  });
});

describe("notificationDestination", () => {
  const everywhere = { isMember: (id: string) => id === "u-1" };
  const nowhere = { ...everywhere, hasPlace: () => false };
  const opens = (
    data: Record<string, unknown>,
    options: Parameters<typeof notificationDestination>[1] = everywhere,
    chat_message_id: string | null = null,
  ) =>
    notificationDestination(
      { title: "Notice", data, chat_message_id },
      options,
    );
  const at = (screen: string, rest: Record<string, unknown> = {}) => ({
    target: { screen, ...rest },
  });

  it("opens the suggestion Frapp answered or built, whatever places a chapter has (#8869)", () => {
    const notice = at("suggestions", { suggestionId: "s1" });
    const there = { to: "suggestion", suggestionId: "s1" };
    expect(opens(notice)).toEqual(there);
    expect(opens(notice, nowhere)).toEqual(there);
    expect(opens(at("suggestions"))).toBeNull();
  });

  it("names the thing a Calendar notice is about, before its page", () => {
    expect(opens(at("events", { eventId: "e1", meetingId: "m1" }))).toEqual({
      to: "event",
      eventId: "e1",
      meetingId: "m1",
    });
    expect(opens(at("events", { eventId: "e1" }))).toEqual({
      to: "event",
      eventId: "e1",
    });
    expect(opens(at("tasks", { taskId: "t1" }))).toEqual({
      to: "task",
      taskId: "t1",
    });
    expect(opens(at("tasks", { openTaskId: "p1" }))).toEqual({
      to: "posting",
      postingId: "p1",
    });
    expect(opens(at("events", { meetingId: "m1" }))).toEqual({
      to: "minutes",
      meetingId: "m1",
      suggested: false,
    });
    expect(opens(at("events"))).toEqual({ to: "place", place: "calendar" });
    // Only an event notice's minutes are its own.
    expect(opens(at("tasks", { meetingId: "m1" }))).toEqual({
      to: "place",
      place: "calendar",
    });
  });

  it("opens suggested tasks on their minutes, or Calendar's Tasks", () => {
    expect(
      opens(at("ai_suggestions", { sourceType: "meeting", sourceId: "m1" })),
    ).toEqual({ to: "minutes", meetingId: "m1", suggested: true });
    expect(
      opens(at("ai_suggestions", { sourceType: "event", sourceId: "e1" })),
    ).toEqual({ to: "tasks" });
  });

  it("opens a member, your Points or Hours, or Waiting for review", () => {
    expect(opens({ ...at("members"), memberUserId: "u-1" })).toEqual({
      to: "member",
      userId: "u-1",
    });
    expect(opens({ ...at("members"), memberUserId: "u-2" })).toEqual({
      to: "place",
      place: "directory",
    });
    // An ask to join a council (#8757).
    expect(opens(at("members", { view: "invited" }))).toEqual({
      to: "join-requests",
    });
    expect(opens(at("points"))).toEqual({ to: "profile", door: "points" });
    expect(opens(at("service"))).toEqual({ to: "profile", door: "service" });
    // What study hours you owe (#8758).
    expect(opens(at("service", { view: "study" }))).toEqual({
      to: "profile",
      door: "study",
    });
    expect(opens(at("activity", { view: "hours" }))).toEqual({
      to: "service-review",
    });
  });

  it("goes nowhere a member's shell doesn't have, but always to Chat and Profile", () => {
    expect(opens(at("events", { eventId: "e1" }), nowhere)).toBeNull();
    expect(opens(at("events", { meetingId: "m1" }), nowhere)).toBeNull();
    expect(opens(at("ai_suggestions"), nowhere)).toBeNull();
    expect(
      opens({ ...at("members"), memberUserId: "u-1" }, nowhere),
    ).toBeNull();
    expect(opens({ ...at("chat"), chatKind: "dm" }, nowhere)).toBeNull();
    expect(opens(at("chat"), nowhere)).toEqual({ to: "place", place: "chat" });
    expect(opens(at("points"), nowhere)).toEqual({
      to: "profile",
      door: "points",
    });
    // The report queue is in Settings, not one of the shell's places.
    expect(opens(at("chat_reports"), nowhere)).toEqual({ to: "reports" });
    // Each place is asked for by name.
    const calendarOnly = { hasPlace: (place: string) => place === "calendar" };
    expect(opens(at("events"), calendarOnly)).not.toBeNull();
    expect(opens(at("members"), calendarOnly)).toBeNull();
    // Plan and billing sits in Settings, so no place gates it (#8877).
    expect(opens(at("billing"), nowhere)).toEqual({ to: "billing" });
    // "Recruitment cards stopped": Settings, not the pipeline (#8526).
    expect(opens(at("rush_settings"), nowhere)).toEqual({ to: "card-channel" });
    // The role's page is in Settings too (#6598). Sent without it, to someone
    // who can't open that page, it is their own Profile.
    expect(opens(at("roles", { roleId: "r1" }), nowhere)).toEqual({
      to: "role",
      roleId: "r1",
    });
    expect(opens(at("roles"), nowhere)).toEqual({
      to: "place",
      place: "profile",
    });
    expect(opens({})).toBeNull();
  });

  it("opens a bid vote for a voter whose shell has no Recruitment", () => {
    const vote = at("bid_vote", { voteId: "v1" });
    expect(opens(vote)).toEqual({ to: "bid-vote", voteId: "v1" });
    expect(opens(vote, nowhere)).toEqual({ to: "bid-vote", voteId: "v1" });
    // One that names no vote is Recruitment's, for those who have it.
    expect(opens(at("bid_vote"))).toEqual({
      to: "place",
      place: "recruitment",
    });
    expect(opens(at("bid_vote"), nowhere)).toBeNull();
  });

  it("opens the prospect a Recruitment notice names, for those who see Recruitment", () => {
    const about = at("rush", { candidateId: "c-1" });
    expect(opens(about)).toEqual({ to: "prospect", candidateId: "c-1" });
    expect(opens(about, nowhere)).toBeNull();
    expect(opens(at("rush"))).toEqual({ to: "place", place: "recruitment" });
  });

  it("names a conversation, its message and thread, and whether the shell has its place", () => {
    const chat = at("chat", { channelId: "c1", threadRootId: "root" });
    expect(opens(chat, everywhere, "m1")).toEqual({
      to: "chat",
      channelId: "c1",
      messageId: "m1",
      threadRootId: "root",
      inShell: true,
    });
    const inShell = (
      data: Record<string, unknown>,
      options?: Parameters<typeof notificationDestination>[1],
    ) => {
      const found = opens(data, options);
      return found?.to === "chat" ? found.inShell : undefined;
    };
    expect(inShell({ ...chat, chatKind: "dm" }, nowhere)).toBe(false);
    expect(inShell({ ...chat, chatKind: "channel" }, nowhere)).toBe(true);
    // A message Frapp itself sent has no place.
    expect(inShell({ ...chat, senderId: SYSTEM_SENDER_ID })).toBe(false);
  });
});

describe("a request from another chapter", () => {
  it("opens the request, whatever channel it names beside it", () => {
    const target = { screen: "chat", requestId: "q1" };
    const request = { to: "message-request", requestId: "q1" };
    for (const more of [{}, { channelId: "q1" }]) {
      const data = { target: { ...target, ...more }, chatKind: "dm" };
      expect(notificationDestination({ title: "Kai Reyes", data })).toEqual(
        request,
      );
      // No conversation: nothing is read, muted or grouped by it.
      expect(notificationSourceKey(data)).toBeNull();
      expect(notificationChatTarget({ data })).toBeNull();
    }
  });
});

describe("what a notification promises", () => {
  /** Each kind the API sends today: its category, its data and what it opens. */
  const SENT: readonly [
    SentNotificationCategory,
    Record<string, unknown>,
    NotificationDestination["to"] | null,
  ][] = [
    ["admin", { screen: "chat_reports" }, "reports"],
    ["admin", { screen: "events", eventId: "e1" }, "event"],
    ["admin", { screen: "events", meetingId: "m1" }, "minutes"],
    ["admin", { screen: "roles", roleId: "r1" }, "role"],
    ["admin", { screen: "roles" }, "place"],
    ["announcements", { screen: "chat", channelId: "c1" }, "chat"],
    ["billing", { screen: "billing" }, "billing"],
    ["chat", { screen: "chat", channelId: "c1", threadRootId: "m1" }, "chat"],
    ["chat", { screen: "chat", requestId: "q1" }, "message-request"],
    ["council", { screen: "council_link" }, "school-and-council"],
    ["council", { screen: "council_chapters" }, "council-chapters"],
    ["council", { screen: "members" }, "place"],
    ["events", { screen: "events", eventId: "e1", meetingId: "m1" }, "event"],
    ["events", { screen: "ai_suggestions", sourceType: "last_year" }, "tasks"],
    [
      "events",
      { screen: "ai_suggestions", sourceType: "meeting", sourceId: "m1" },
      "minutes",
    ],
    ["members", { screen: "members" }, "place"],
    ["members", { screen: "members", view: "invited" }, "join-requests"],
    ["members", { screen: "rush", candidateId: "p1" }, "prospect"],
    ["moderation", {}, null],
    ["points", { screen: "points" }, "profile"],
    ["points", { screen: "ai_suggestions" }, "tasks"],
    ["reactions", { screen: "chat", channelId: "c1" }, "chat"],
    ["recap", { screen: "activity" }, "place"],
    ["reminder", { screen: "chat", channelId: "c1" }, "chat"],
    ["reminder", { screen: "events", eventId: "e1" }, "event"],
    ["reminder", { screen: "events", meetingId: "m1" }, "minutes"],
    ["rush", { screen: "rush", candidateId: "p1" }, "prospect"],
    ["rush", { screen: "bid_vote", voteId: "v1" }, "bid-vote"],
    ["rush", { screen: "rush_settings" }, "card-channel"],
    ["service", { screen: "service", view: "study" }, "profile"],
    ["service", { screen: "activity", view: "hours" }, "service-review"],
    [
      "suggestions",
      { screen: "suggestions", suggestionId: "s1" },
      "suggestion",
    ],
    ["tasks", { screen: "tasks", taskId: "t1" }, "task"],
    ["tasks", { screen: "tasks", openTaskId: "o1" }, "posting"],
    ["tasks", { screen: "tasks" }, "place"],
    ["tasks", { screen: "chat", channelId: "c1" }, "chat"],
  ];
  const promise = (
    data: Record<string, unknown>,
    screensOf = ({ to }: NotificationDestination) => [`the ${to}`],
  ) => {
    const row = { title: "Notice", data };
    return notificationPromise(row, notificationDestination(row), screensOf);
  };

  it.each(SENT)("is kept by what %s, %j opens", (category, target, to) => {
    const row = { title: "Notice", data: { category, target } };
    expect(notificationDestination(row)?.to ?? null).toBe(to);
    const right = NOTIFICATION_PROMISES[category];
    if (to && right) expect(right).toContain(to);
    expect(promise(row.data)).toMatchObject({
      category,
      promises: right && [`the ${to}`],
    });
  });

  it("covers every category", () => {
    expect([...new Set(SENT.map(([category]) => category))].sort()).toEqual(
      Object.keys(NOTIFICATION_PROMISES).sort(),
    );
  });

  it("is broken by one that names something else, or nothing", () => {
    for (const target of [{ screen: "billing" }, { screen: "tasks" }, {}]) {
      expect(promise({ category: "chat", target }).promises).toEqual([]);
    }
  });

  it("is no screen for one about a place this member's app doesn't have", () => {
    const row = {
      data: { category: "events", target: { screen: "events", eventId: "e1" } },
      placeOff: true,
    };
    expect(notificationPromise(row, null, () => []).promises).toBeNull();
  });

  it("is what an older one names, when that didn't say its category", () => {
    expect(promise({ target: { screen: "billing" } })).toEqual({
      category: "unknown",
      promises: ["the billing"],
      quiet: false,
    });
    expect(promise({ target: { screen: "gone" } }).promises).toBeNull();
    // Nor does this build know what a later one is about.
    expect(
      promise({ category: "new", target: { screen: "billing" } }),
    ).toMatchObject({ category: "new", promises: ["the billing"] });
  });

  it("says when it is a quiet feature's, whatever its category", () => {
    const quiet = SENT.filter(
      ([category, target]) => promise({ category, target }).quiet,
    ).map(([category, , to]) => [category, to]);
    expect(quiet).toEqual([
      ["admin", "reports"],
      ["members", "prospect"],
      ["rush", "prospect"],
      ["rush", "bid-vote"],
      ["rush", "card-channel"],
    ]);
  });
});

describe("NOTIFICATION_PLACE (#6447)", () => {
  it("leads every kind to one of the shell's places, or says it has none", () => {
    expect(Object.keys(NOTIFICATION_PLACE).sort()).toEqual(
      Object.keys(NOTIFICATION_KIND_LABEL).sort(),
    );
    const places = [
      "chat",
      "messages",
      "directory",
      "calendar",
      "profile",
      "recruitment",
    ];
    for (const place of Object.values(NOTIFICATION_PLACE)) {
      if (place !== null) expect(places).toContain(place);
    }
  });

  it("opens a message where it is read, and a notice about money nowhere", () => {
    expect(NOTIFICATION_PLACE.mention).toBe("chat");
    expect(NOTIFICATION_PLACE.dm).toBe("messages");
    expect(NOTIFICATION_PLACE.join).toBe("directory");
    expect(NOTIFICATION_PLACE.tasks).toBe("calendar");
    expect(NOTIFICATION_PLACE.points).toBe("profile");
    expect(NOTIFICATION_PLACE.billing).toBeNull();
  });
});

describe("splitNotificationsByDay (#6447)", () => {
  const entry = (
    key: string,
    created_at: string,
  ): NotificationEntry<{ created_at: string }> => ({
    key,
    lead: { created_at },
    rows: [{ created_at }],
    unreadIds: [],
  });

  it("puts today's first, then everything earlier, each in the order given", () => {
    const now = new Date(2026, 11, 3, 15, 0, 0);
    const at = (day: number, hour: number) =>
      new Date(2026, 11, day, hour, 0, 0).toISOString();
    const { today, earlier } = splitNotificationsByDay(
      [
        entry("a", at(3, 14)),
        entry("b", at(3, 0)),
        entry("c", at(2, 23)),
        entry("d", "not a date"),
      ],
      now,
    );
    expect(today.map((each) => each.key)).toEqual(["a", "b"]);
    // A time that can't be read is never claimed for today.
    expect(earlier.map((each) => each.key)).toEqual(["c", "d"]);
  });
});

/** What a row's badge and notice tile draw, for both apps (#6672). */
describe("notificationBadge and notificationSymbol", () => {
  it("gives a person kind its mark or symbol, and a tile kind no badge", () => {
    expect(notificationBadge("mention")).toEqual({ mark: "@" });
    expect(notificationBadge("join")).toEqual({ mark: "+" });
    expect(notificationBadge("dm")).toEqual({ symbol: "messages" });
    expect(notificationBadge("group")).toEqual({ symbol: "chat" });
    expect(notificationBadge("announcement")).toEqual({
      symbol: "announcement",
    });
    expect(notificationBadge("billing")).toBeNull();
  });

  it("gives a notice its tile's symbol, else the megaphone or the bell", () => {
    expect(notificationSymbol("billing")).toBe("billing");
    expect(notificationSymbol("import")).toBe("folder");
    expect(notificationSymbol("bid-vote")).toBe("vote");
    expect(notificationSymbol("role")).toBe("roles");
    expect(notificationSymbol("suggestions")).toBeNull();
    expect(notificationSymbol("announcement")).toBe("announcement");
    expect(notificationSymbol("chat")).toBe("notifications");
  });
});

describe("notificationChatTarget (#7194)", () => {
  it("opens a thread reply in its thread, at the reply", () => {
    expect(
      notificationChatTarget({
        data: {
          target: { screen: "chat", channelId: "c1", threadRootId: "root" },
        },
        chat_message_id: "reply-3",
      }),
    ).toEqual({ channelId: "c1", messageId: "reply-3", threadRootId: "root" });
  });

  it("opens a channel message on the timeline, and a bundle at the newest", () => {
    expect(
      notificationChatTarget({
        data: { target: { screen: "chat", channelId: "c1" } },
        chat_message_id: "m7",
      }),
    ).toEqual({ channelId: "c1", messageId: "m7", threadRootId: null });
    expect(
      notificationChatTarget({
        data: {
          target: { screen: "chat", channelId: "c1", threadRootId: "root" },
          bundled: true,
        },
      }),
    ).toEqual({ channelId: "c1", messageId: null, threadRootId: null });
  });

  it("is null for a row that isn't about a conversation", () => {
    expect(
      notificationChatTarget({ data: { target: { screen: "tasks" } } }),
    ).toBeNull();
  });
});
