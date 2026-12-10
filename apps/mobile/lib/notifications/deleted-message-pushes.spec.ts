import { describe, expect, test } from "vitest";
import {
  chatPushesIn,
  chatPushMessageId,
  pushesQuotingMessages,
} from "./deleted-message-pushes";
import type { PresentedNotification } from "./push-types";

const NOW = Date.parse("2026-11-16T12:00:00.000Z");

function push(
  identifier: string,
  data: Record<string, unknown>,
  date = NOW - 10 * 60_000,
): PresentedNotification {
  return {
    date,
    request: { identifier, content: { title: null, body: null, data } },
  };
}

const single = (
  identifier: string,
  messageId: string,
  notificationId: string,
  channelId = "c1",
  date?: number,
) =>
  push(
    identifier,
    {
      target: { screen: "chat", channelId },
      messageId,
      notificationId,
    },
    date,
  );

describe("chatPushMessageId (#4470)", () => {
  test("a single-message chat push names its message", () => {
    expect(
      chatPushMessageId({
        target: { screen: "chat", channelId: "c1" },
        messageId: "m1",
      }),
    ).toBe("m1");
  });

  test("a reminder names none: its row isn't always tied to the message", () => {
    expect(
      chatPushMessageId({
        target: { screen: "chat", channelId: "c1" },
        reminder: true,
        messageId: "m1",
      }),
    ).toBeNull();
  });

  test("a bundle, a non-chat push and a push without one name none", () => {
    expect(
      chatPushMessageId({
        target: { screen: "chat", channelId: "c1" },
        bundled: true,
        messageId: "m1",
      }),
    ).toBeNull();
    expect(
      chatPushMessageId({ target: { screen: "events" }, messageId: "m1" }),
    ).toBeNull();
    expect(
      chatPushMessageId({ target: { screen: "chat", channelId: "c1" } }),
    ).toBeNull();
  });
});

describe("pushesQuotingMessages (#4470)", () => {
  test("matches by message only, leaving the channel's other pushes", () => {
    const presented = [single("a", "m1", "n1"), single("b", "m2", "n2")];
    expect(pushesQuotingMessages(presented, new Set(["m1"]))).toEqual(["a"]);
  });

  test("an Android stack goes when any message it quotes is deleted (#7079)", () => {
    // Entry "a" stacks m1..m3; its data is its newest push's (m3).
    const presented = [single("a", "m3", "n3"), single("b", "m9", "n9", "c2")];
    const stacks = new Map([["a", ["m1", "m2", "m3"]]]);
    expect(pushesQuotingMessages(presented, new Set(["m1"]), stacks)).toEqual([
      "a",
    ]);
    expect(pushesQuotingMessages(presented, new Set(["m9"]), stacks)).toEqual([
      "b",
    ]);
    expect(pushesQuotingMessages(presented, new Set(["m7"]), stacks)).toEqual(
      [],
    );
  });

  test("without stacks, only the push's own messageId matches", () => {
    const presented = [single("a", "m3", "n3")];
    expect(pushesQuotingMessages(presented, new Set(["m1"]))).toEqual([]);
    expect(pushesQuotingMessages(presented, new Set(["m3"]))).toEqual(["a"]);
  });
});

describe("chatPushesIn (#5154, #7079)", () => {
  test("a single push names its own message and chapter", () => {
    const presented = [
      push("a", {
        target: { screen: "chat", channelId: "c1" },
        messageId: "m1",
        chapterId: "ch1",
      }),
    ];
    expect(chatPushesIn(presented)).toEqual([
      { messageId: "m1", chapterId: "ch1" },
    ]);
  });

  test("a stacked entry names every message it shows, once", () => {
    const presented = [
      push("a", {
        target: { screen: "chat", channelId: "c1" },
        messageId: "m3",
        chapterId: "ch1",
      }),
    ];
    const stacks = new Map([["a", ["m1", "m2", "m3"]]]);
    expect(chatPushesIn(presented, stacks)).toEqual([
      { messageId: "m1", chapterId: "ch1" },
      { messageId: "m2", chapterId: "ch1" },
      { messageId: "m3", chapterId: "ch1" },
    ]);
  });

  test("a reminder or non-chat entry names none, stacked or not", () => {
    const presented = [
      push("r", {
        target: { screen: "chat", channelId: "c1" },
        reminder: true,
        messageId: "m1",
      }),
      push("e", { target: { screen: "events" }, messageId: "m2" }),
    ];
    const stacks = new Map([["r", ["m0"]]]);
    expect(chatPushesIn(presented, stacks)).toEqual([]);
  });
});
