import { describe, expect, it, vi } from "vitest";
import { phoneAddressFor } from "@repo/validation";
import { CHAT_REPORTS_NOTIFICATION_SCREEN } from "@repo/hooks/use-chat-reports";
import {
  CHAT_REPORTS_SCREEN,
  chatChannelIdFrom,
  notificationHref,
  notificationIdFrom,
  openNotificationTarget,
  pushChapterIdFrom,
  replaceablePathname,
  resolveNotificationTarget,
  tappedChat,
} from "./targets";

function payload(target: unknown, extra: Record<string, unknown> = {}) {
  return { target, ...extra };
}

describe("resolveNotificationTarget", () => {
  it("routes every screen the API actually emits", () => {
    // The authoritative set, from grepping `target: {` across `apps/api/src`.
    // A row added here without a matching emitter is a guess; a row missing is
    // a member sent to the notification list instead of the thing they tapped.
    expect(
      resolveNotificationTarget(payload({ screen: "chat", channelId: "c1" })),
    ).toEqual({ pathname: "/chat-thread", params: { channelId: "c1" } });
    expect(
      resolveNotificationTarget(payload({ screen: "events", eventId: "e1" })),
    ).toEqual({ pathname: "/event-details", params: { id: "e1" } });
    expect(resolveNotificationTarget(payload({ screen: "tasks" }))).toEqual({
      pathname: "/activity",
    });
    expect(resolveNotificationTarget(payload({ screen: "billing" }))).toEqual({
      pathname: "/settings-page",
      params: { page: "billing" },
    });
    // A role that keeps an email (#6598).
    expect(
      resolveNotificationTarget(payload({ screen: "roles", roleId: "r1" })),
    ).toEqual({ pathname: "/role", params: { roleId: "r1" } });
    expect(resolveNotificationTarget(payload({ screen: "service" }))).toEqual({
      pathname: "/service-hours",
    });
    // What study hours you owe (#8758).
    expect(
      resolveNotificationTarget(payload({ screen: "service", view: "study" })),
    ).toEqual({ pathname: "/study" });
    expect(resolveNotificationTarget(payload({ screen: "members" }))).toEqual({
      pathname: "/directory",
    });
    // "Sam asked to join" a council (#8757): over its members.
    expect(
      resolveNotificationTarget(
        payload({ screen: "members", view: "invited" }),
      ),
    ).toEqual({ pathname: "/directory", params: { list: "actives" } });
    // The weekly recap push (#4985).
    expect(resolveNotificationTarget(payload({ screen: "activity" }))).toEqual({
      pathname: "/activity",
    });
    // Hours a member logged, for whoever approves them.
    expect(
      resolveNotificationTarget(
        payload({ screen: "activity", view: "hours", entryId: "h1" }),
      ),
    ).toEqual({ pathname: "/activity", params: { view: "hours" } });
    // A recruitment follow-up or interest-form submission (#5934, #5977).
    expect(
      resolveNotificationTarget(payload({ screen: "rush", candidateId: "p1" })),
    ).toEqual({ pathname: "/rush-prospect", params: { candidateId: "p1" } });
  });

  it("opens the suggested tasks list for a new batch (#4313)", () => {
    expect(
      resolveNotificationTarget(
        payload({
          screen: "ai_suggestions",
          batchId: "b1",
          sourceType: "meeting",
          sourceId: "m1",
        }),
      ),
    ).toEqual({ pathname: "/suggested-tasks", params: { meetingId: "m1" } });
    // From last year's record: the whole list (#7811).
    expect(
      resolveNotificationTarget(
        payload({
          screen: "ai_suggestions",
          sourceType: "event",
          sourceId: "ev-2025",
        }),
      ),
    ).toEqual({ pathname: "/suggested-tasks" });
  });

  it("opens the minutes, not the event, for a minutes-posted push (#4312)", () => {
    expect(
      resolveNotificationTarget(
        payload({ screen: "events", eventId: "e1", meetingId: "m1" }),
      ),
    ).toEqual({ pathname: "/minutes-details", params: { id: "m1" } });
    // Only an events target names minutes this way.
    expect(
      resolveNotificationTarget(payload({ screen: "tasks", meetingId: "m1" })),
    ).toEqual({ pathname: "/activity" });
  });

  it("opens a submitted task's review on Activity, and the reader's own task on its screen (#5948)", () => {
    // "Shawn submitted: Clean his room" goes to the officer who assigned it;
    // their board lists only their own tasks, so the review opens on Activity.
    expect(
      resolveNotificationTarget(
        payload({ screen: "tasks", taskId: "t1", view: "review" }),
      ),
    ).toEqual({ pathname: "/activity", params: { review: "t1" } });
    // Assigned, confirmed, sent back: the reader's own task, opened.
    expect(
      resolveNotificationTarget(payload({ screen: "tasks", taskId: "t1" })),
    ).toEqual({ pathname: "/task-details", params: { id: "t1" } });
    expect(
      notificationHref({ pathname: "/activity", params: { review: "t1" } }),
    ).toBe("/activity?review=t1");
  });

  it("opens a request for more time in Activity, where it is decided (#6096)", () => {
    expect(
      resolveNotificationTarget(
        payload({ screen: "tasks", taskId: "t1", view: "extension" }),
      ),
    ).toEqual({ pathname: "/activity", params: { extension: "t1" } });
    expect(
      notificationHref({ pathname: "/activity", params: { extension: "t1" } }),
    ).toBe("/activity?extension=t1");
  });

  it("opens Activity for a task up for grabs, where Up for grabs is a card", () => {
    // "New task up for grabs" (tasks.md § Up for grabs) carries the posting's
    // id; Mine lists it after Now (#5948), so Activity is the place.
    expect(
      resolveNotificationTarget(payload({ screen: "tasks", openTaskId: "o1" })),
    ).toEqual({ pathname: "/activity" });
  });

  it("sends points to the member's own points (#5950)", () => {
    expect(resolveNotificationTarget(payload({ screen: "points" }))).toEqual({
      pathname: "/points",
    });
  });

  it("sends the officer report queue to the list, carrying its screen for the new Frapp", () => {
    // `chat_reports` is emitted (the API's new-report notification) but
    // today's app has no queue on the phone (`/chat-admin` on web): the list
    // is the honest landing. The screen rides along, which today's list
    // ignores and the new Frapp's hand-off opens as its report queue (3F10).
    expect(
      resolveNotificationTarget(payload({ screen: "chat_reports" })),
    ).toEqual({
      pathname: "/notifications",
      params: { screen: "chat_reports" },
    });
    expect(CHAT_REPORTS_SCREEN).toBe(CHAT_REPORTS_NOTIFICATION_SCREEN);
  });

  it.each(["council_link", "council_chapters", "rush_settings"])(
    "carries the screen for the new Frapp: %s (#8916, #8526)",
    (screen) => {
      expect(resolveNotificationTarget(payload({ screen }))).toEqual({
        pathname: "/notifications",
        params: { screen },
      });
    },
  );

  it("sends an old Discord import notice to the list (#8715)", () => {
    expect(
      resolveNotificationTarget(payload({ screen: "discord_import" })),
    ).toEqual({ pathname: "/notifications" });
  });

  it("renames the event param to what s07 reads", () => {
    // The payload spells it `eventId`; the route reads `id`. Getting this wrong
    // opens a detail screen that can never load.
    const target = resolveNotificationTarget(
      payload({ screen: "events", eventId: "e9" }),
    );
    expect(target.params).toEqual({ id: "e9" });
  });

  it("opens the screen a web link to the same record opens (#6191)", () => {
    // Both doors read one table (`WEB_ADDRESSES`), so they can't drift
    // apart. A rename there fails the literal destinations in this file.
    const pairs: [unknown, string, string][] = [
      [payload({ screen: "chat", channelId: "r1" }), "/chat", "channel=r1"],
      [
        payload({ screen: "chat", channelId: "r1" }, { messageId: "m1" }),
        "/chat",
        "channel=r1&message=m1",
      ],
      [payload({ screen: "events", eventId: "r1" }), "/events", "event=r1"],
      [payload({ screen: "rush", candidateId: "r1" }), "/rush", "prospect=r1"],
      [payload({ screen: "bid_vote", voteId: "r1" }), "/rush", "vote=r1"],
      [
        payload({ screen: "suggestions", suggestionId: "r1" }),
        "/suggestions",
        "suggestion=r1",
      ],
      [
        payload({ screen: "tasks", taskId: "r1", view: "review" }),
        "/activity",
        "review=r1",
      ],
      [
        payload({ screen: "tasks", taskId: "r1", view: "extension" }),
        "/activity",
        "extension=r1",
      ],
    ];
    for (const [data, webPath, query] of pairs) {
      expect(resolveNotificationTarget(data), `${webPath}?${query}`).toEqual(
        phoneAddressFor(webPath, query),
      );
    }
  });

  it("falls back to the notification list rather than guessing", () => {
    const list = { pathname: "/notifications" };
    expect(resolveNotificationTarget(undefined)).toEqual(list);
    expect(resolveNotificationTarget({})).toEqual(list);
    expect(resolveNotificationTarget(payload(null))).toEqual(list);
    expect(
      resolveNotificationTarget(payload({ screen: "kitchen-sink" })),
    ).toEqual(list);
    // A screen this build does not know is the case that matters: the server
    // can add one at any time and old installs must not crash or wander.
    expect(resolveNotificationTarget(payload({ screen: 7 }))).toEqual(list);
  });

  it("falls back when a required param is missing", () => {
    // `/chat-thread` with no channelId renders an error state, so it is not
    // offered at all.
    expect(resolveNotificationTarget(payload({ screen: "chat" }))).toEqual({
      pathname: "/notifications",
    });
    expect(
      resolveNotificationTarget(payload({ screen: "chat", channelId: "" })),
    ).toEqual({ pathname: "/notifications" });
  });

  it("ignores the burst-bundling extras on an older chat row", () => {
    // A bundled push (sent until 2026-12-06) carries `bundled` and `count`
    // alongside the target; both are for copy, not routing.
    expect(
      resolveNotificationTarget(
        payload(
          { screen: "chat", channelId: "c2" },
          { bundled: true, count: 4 },
        ),
      ),
    ).toEqual({ pathname: "/chat-thread", params: { channelId: "c2" } });
  });
});

describe("resolveNotificationTarget, thread replies (#4054)", () => {
  it("opens a thread reply's thread, with its channel under it", () => {
    expect(
      resolveNotificationTarget(
        payload({ screen: "chat", channelId: "c1", threadRootId: "m1" }),
      ),
    ).toEqual({
      pathname: "/chat-thread",
      params: { channelId: "c1", threadRootId: "m1" },
      under: { pathname: "/chat-thread", params: { channelId: "c1" } },
    });
  });

  it("still opens the channel for a timeline push", () => {
    // No root, or an empty one: the channel, with nothing stacked under it.
    for (const extra of [{}, { threadRootId: "" }, { threadRootId: 7 }]) {
      expect(
        resolveNotificationTarget(
          payload({ screen: "chat", channelId: "c1", ...extra }),
        ),
      ).toEqual({ pathname: "/chat-thread", params: { channelId: "c1" } });
    }
  });

  it("falls back for a thread reply with no channel", () => {
    // The thread screen needs its channel, and so does the screen under it.
    expect(
      resolveNotificationTarget(
        payload({ screen: "chat", threadRootId: "m1" }),
      ),
    ).toEqual({ pathname: "/notifications" });
  });

  it("reads a root only on a chat push", () => {
    expect(
      resolveNotificationTarget(
        payload({ screen: "events", eventId: "e1", threadRootId: "m1" }),
      ),
    ).toEqual({ pathname: "/event-details", params: { id: "e1" } });
  });
});

describe("tappedChat (#8982)", () => {
  const chatOf = (target: Record<string, string>, extra = {}) =>
    tappedChat(resolveNotificationTarget(payload(target, extra)));

  it("is the channel and the message a chat push is about", () => {
    expect(
      chatOf({ screen: "chat", channelId: "c1" }, { messageId: "m9" }),
    ).toEqual({ channelId: "c1", threadRootId: null, messageId: "m9" });
    // Several messages in one push name none.
    expect(chatOf({ screen: "chat", channelId: "c1" })).toEqual({
      channelId: "c1",
      threadRootId: null,
      messageId: null,
    });
  });

  it("names the thread a reply is in", () => {
    expect(
      chatOf(
        { screen: "chat", channelId: "c1", threadRootId: "r1" },
        { messageId: "m9" },
      ),
    ).toEqual({ channelId: "c1", threadRootId: "r1", messageId: "m9" });
  });

  it("is nothing for any other screen", () => {
    expect(chatOf({ screen: "events", eventId: "e1" })).toBeNull();
    expect(chatOf({ screen: "a-later-screen" })).toBeNull();
  });
});

describe("resolveNotificationTarget, opening at a message (#4957, #4977)", () => {
  it("opens chat at the message a reminder push is about", () => {
    expect(
      resolveNotificationTarget(
        payload(
          { screen: "chat", channelId: "c1" },
          { reminder: true, messageId: "m9" },
        ),
      ),
    ).toEqual({
      pathname: "/chat-thread",
      params: { channelId: "c1", focusMessageId: "m9" },
    });
  });

  it("opens a thread reply's reminder in its thread, at the reply", () => {
    expect(
      resolveNotificationTarget(
        payload(
          { screen: "chat", channelId: "c1", threadRootId: "r1" },
          { reminder: true, messageId: "m9" },
        ),
      ),
    ).toEqual({
      pathname: "/chat-thread",
      params: { channelId: "c1", threadRootId: "r1", focusMessageId: "m9" },
      under: { pathname: "/chat-thread", params: { channelId: "c1" } },
    });
  });

  it("takes the inbox row's message when the data has none", () => {
    expect(
      resolveNotificationTarget(
        payload({ screen: "chat", channelId: "c1" }, { reminder: true }),
        "m9",
      ),
    ).toEqual({
      pathname: "/chat-thread",
      params: { channelId: "c1", focusMessageId: "m9" },
    });
  });

  it("opens any single-message chat push at its message, as Slack and Discord do (#4977)", () => {
    expect(
      resolveNotificationTarget(
        payload(
          { screen: "chat", channelId: "c1" },
          { messageId: "m9", mentioned: true },
        ),
      ),
    ).toEqual({
      pathname: "/chat-thread",
      params: { channelId: "c1", focusMessageId: "m9" },
    });
  });

  it("opens an in-app chat row at its message from the row's column (#4977)", () => {
    expect(
      resolveNotificationTarget(
        payload({ screen: "chat", channelId: "c1" }),
        "m9",
      ),
    ).toEqual({
      pathname: "/chat-thread",
      params: { channelId: "c1", focusMessageId: "m9" },
    });
  });

  it("leaves a bundle, which quotes no one message, on the conversation", () => {
    expect(
      resolveNotificationTarget(
        payload(
          { screen: "chat", channelId: "c1" },
          { bundled: true, count: 3 },
        ),
      ),
    ).toEqual({ pathname: "/chat-thread", params: { channelId: "c1" } });
  });
});

describe("openNotificationTarget", () => {
  function fakeRouter() {
    const calls: string[] = [];
    const record = (kind: string) =>
      vi.fn((href: unknown) => {
        calls.push(`${kind} ${String(href)}`);
      });
    return {
      calls,
      router: {
        push: record("push"),
        replace: record("replace"),
        navigate: record("navigate"),
        dismissTo: record("dismissTo"),
      },
    };
  }
  const thread = resolveNotificationTarget(
    payload({ screen: "chat", channelId: "c1", threadRootId: "m1" }),
  );

  it("opens a target with nothing under it as openHref does", () => {
    const { calls, router } = fakeRouter();
    openNotificationTarget(router, { pathname: "/tasks" }, "/profile");
    openNotificationTarget(
      router,
      { pathname: "/chat-thread", params: { channelId: "c2" } },
      "/chat-thread",
    );
    expect(calls).toEqual([
      // The task board is a pushed screen since it left the tab bar (#4610).
      "push /tasks",
      "replace /chat-thread?channelId=c2",
    ]);
  });

  it("pushes the channel, then the thread over it", () => {
    const { calls, router } = fakeRouter();
    openNotificationTarget(router, thread, "/profile");
    expect(calls).toEqual([
      "push /chat-thread?channelId=c1",
      "push /chat-thread?channelId=c1&threadRootId=m1",
    ]);
  });

  it("replaces an open channel with the thread's, then pushes the thread", () => {
    // The thread is never what replaces: its path is a channel's, and
    // replacing would take the channel just opened under it back off.
    const { calls, router } = fakeRouter();
    openNotificationTarget(router, thread, "/chat-thread");
    expect(calls).toEqual([
      "replace /chat-thread?channelId=c1",
      "push /chat-thread?channelId=c1&threadRootId=m1",
    ]);
  });

  it("stacks both over an open thread, which is never replaced", () => {
    const { calls, router } = fakeRouter();
    openNotificationTarget(
      router,
      thread,
      replaceablePathname("/chat-thread", "m0"),
    );
    expect(calls).toEqual([
      "push /chat-thread?channelId=c1",
      "push /chat-thread?channelId=c1&threadRootId=m1",
    ]);
  });
});

describe("notificationIdFrom", () => {
  it("reads the in-app row id the service stamps into every payload", () => {
    expect(notificationIdFrom({ notificationId: "n1" })).toBe("n1");
  });

  it("is null when absent, so a tap still navigates", () => {
    expect(notificationIdFrom({})).toBeNull();
    expect(notificationIdFrom(null)).toBeNull();
  });
});

describe("pushChapterIdFrom (#3805)", () => {
  it("reads the chapter of the row the push was sent for", () => {
    expect(pushChapterIdFrom({ chapterId: "chap-x" })).toBe("chap-x");
  });

  it("is null for a push from a server that doesn't send it", () => {
    expect(pushChapterIdFrom({ notificationId: "n1" })).toBeNull();
    expect(pushChapterIdFrom(null)).toBeNull();
  });
});

describe("notificationHref", () => {
  it("returns a bare path when there are no params", () => {
    expect(notificationHref({ pathname: "/tasks" })).toBe("/tasks");
  });

  it("encodes params into a query string", () => {
    expect(
      notificationHref({
        pathname: "/chat-thread",
        params: { channelId: "c1" },
      }),
    ).toBe("/chat-thread?channelId=c1");
  });

  it("percent-encodes values so an id with a reserved character survives", () => {
    expect(
      notificationHref({
        pathname: "/chat-thread",
        params: { channelId: "a&b=c" },
      }),
    ).toBe("/chat-thread?channelId=a%26b%3Dc");
  });
});

describe("chatChannelIdFrom", () => {
  it("reads the channel of a chat push and nothing else", () => {
    expect(
      chatChannelIdFrom({ target: { screen: "chat", channelId: "c-1" } }),
    ).toBe("c-1");
    expect(
      chatChannelIdFrom({ target: { screen: "events", eventId: "e-1" } }),
    ).toBeNull();
    expect(chatChannelIdFrom({ target: { screen: "chat" } })).toBeNull();
    expect(chatChannelIdFrom(null)).toBeNull();
  });
});

describe("replaceablePathname (#3785)", () => {
  it("lets a channel on top be replaced by a push for another channel", () => {
    expect(replaceablePathname("/chat-thread", undefined)).toBe("/chat-thread");
  });

  it("never replaces a message thread, which shares the channel's path", () => {
    expect(replaceablePathname("/chat-thread", "root-1")).toBeUndefined();
    expect(replaceablePathname("/chat-thread", ["root-1"])).toBeUndefined();
  });
});
