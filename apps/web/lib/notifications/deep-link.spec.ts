import { describe, expect, it } from "vitest";
import { deepLinkFor } from "./deep-link";

/**
 * Where a notification row opens, for today's bell and the desktop app's
 * system notifications (#6723).
 */
function notification(id: string, screenName: string, createdAt: string) {
  return {
    id,
    chapter_id: "chap-1",
    user_id: "u-officer",
    title: "Notice",
    body: "",
    data: { target: { screen: screenName } },
    read_at: null,
    created_at: createdAt,
  };
}

describe("deepLinkFor: task notifications", () => {
  const task = (target: Record<string, string>) => ({
    ...notification("n-task", "tasks", "2026-11-13T01:00:00Z"),
    data: { target: { screen: "tasks", ...target } },
  });

  it("opens a submitted task's review in Activity", () => {
    expect(deepLinkFor(task({ taskId: "t 1", view: "review" }))).toBe(
      "/activity?review=t%201",
    );
  });

  it("opens a request for more time's decision in Activity (#6096)", () => {
    expect(deepLinkFor(task({ taskId: "t1", view: "extension" }))).toBe(
      "/activity?extension=t1",
    );
  });

  it("opens every other task notification's task on Activity (#5948)", () => {
    expect(deepLinkFor(task({ taskId: "t1" }))).toBe("/activity?task=t1");
    expect(deepLinkFor(task({ view: "review" }))).toBe("/activity");
  });
});

describe("deepLinkFor: members", () => {
  const members = (target: Record<string, string>) => ({
    ...notification("n-members", "members", "2026-12-22T15:00:00Z"),
    data: { target: { screen: "members", ...target } },
  });

  it("opens Invited for an ask to join a council, else the Directory (#8757)", () => {
    expect(deepLinkFor(members({ view: "invited" }))).toBe(
      "/members?tab=invited",
    );
    expect(deepLinkFor(members({}))).toBe("/members");
  });
});

describe("deepLinkFor: recruitment (#5934)", () => {
  const rush = (target: Record<string, string>) => ({
    ...notification("n-rush", "rush", "2026-11-24T15:00:00Z"),
    data: { target: { screen: "rush", ...target } },
  });

  it("opens the prospect's panel over the pipeline", () => {
    expect(deepLinkFor(rush({ candidateId: "c 1" }))).toBe(
      "/rush?prospect=c%201",
    );
    expect(deepLinkFor(rush({}))).toBe("/rush");
  });
});

describe("deepLinkFor: opening at a message (#4957, #4977)", () => {
  const chat = (
    target: Record<string, string>,
    extra: { reminder?: boolean; chat_message_id?: string | null } = {},
  ) => ({
    ...notification("n-chat", "chat", "2026-11-13T01:00:00Z"),
    data: {
      target: { screen: "chat", channelId: "c1", ...target },
      ...(extra.reminder ? { reminder: true } : {}),
    },
    chat_message_id: extra.chat_message_id ?? null,
  });

  it("opens a reminder on the message it was set on", () => {
    expect(
      deepLinkFor(chat({}, { reminder: true, chat_message_id: "m1" })),
    ).toBe("/chat?channel=c1&message=m1");
  });

  it("opens a reminder on a thread reply in its thread, at the reply (#4975)", () => {
    expect(
      deepLinkFor(
        chat(
          { threadRootId: "root-1" },
          { reminder: true, chat_message_id: "reply-1" },
        ),
      ),
    ).toBe("/chat?channel=c1&thread=root-1&message=reply-1");
  });

  it("opens any chat row tied to a message on that message (#4977)", () => {
    expect(deepLinkFor(chat({}, { chat_message_id: "m1" }))).toBe(
      "/chat?channel=c1&message=m1",
    );
  });

  it("opens a thread reply's row in its thread, at the reply (#4977, #4975)", () => {
    expect(
      deepLinkFor(chat({ threadRootId: "root-1" }, { chat_message_id: "r1" })),
    ).toBe("/chat?channel=c1&thread=root-1&message=r1");
  });

  it("opens a bundle, which quotes no one message, on its channel, a thread's included", () => {
    expect(deepLinkFor(chat({}))).toBe("/chat?channel=c1");
    expect(deepLinkFor(chat({ threadRootId: "root-1" }))).toBe(
      "/chat?channel=c1",
    );
  });
});
