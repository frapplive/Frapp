import { QueryClient } from "@tanstack/react-query";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  askChatHint,
  chatHintLine,
  chatHintStateForTest,
  resetChatHintsForTest,
  type ChatHint,
} from "./chat-hints";
import {
  sharedConversationFixture,
  sharedListFixture,
} from "./shared-conversation-fixtures";

afterEach(() => resetChatHintsForTest());

function clientAnswering(data: unknown) {
  const POST = vi.fn(async () => ({ data }));
  return { ctx: sentWith(POST), POST };
}

/** What a send holds, in a chapter with one conversation between chapters. */
function sentWith(POST: unknown) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(
    SHARED_CONVERSATIONS_KEY,
    sharedListFixture([sharedConversationFixture("s-presidents")]),
  );
  return { apiClient: { POST } as never, queryClient };
}

// Monday, November 30, 2026, 3 PM local.
const NOW = new Date(2026, 10, 30, 15, 0);
const TOMORROW_9PM = new Date(2026, 11, 1, 21, 0).toISOString();

describe("askChatHint", () => {
  it("asks nothing for a message the gate rejects", async () => {
    const { ctx, POST } = clientAnswering({ status: "none" });

    await askChatHint(ctx, "c1", { id: "m1", content: "lol" });

    expect(POST).not.toHaveBeenCalled();
  });

  it("asks nothing about a message between chapters", async () => {
    const { ctx, POST } = clientAnswering({ status: "none" });

    await askChatHint(ctx, "s-presidents", {
      id: "m4",
      content: "meet tomorrow at 9pm",
    });

    expect(POST).not.toHaveBeenCalled();
  });

  it("asks once per message", async () => {
    const { ctx, POST } = clientAnswering({ status: "none" });

    await askChatHint(ctx, "c1", { id: "m1", content: "meet tomorrow at 9pm" });
    await askChatHint(ctx, "c1", { id: "m1", content: "meet tomorrow at 9pm" });

    expect(POST).toHaveBeenCalledTimes(1);
    expect(POST).toHaveBeenCalledWith("/v1/ai/chat-hints", {
      body: { message_id: "m1" },
    });
  });

  it("keeps a weekly card the answer offers (#6300)", async () => {
    const suggestion = { id: "s1" };
    const weekly = { id: "s2" };
    const { ctx } = clientAnswering({
      status: "proposed",
      suggestion,
      weekly_suggestion: weekly,
    });

    await askChatHint(ctx, "c1", { id: "m3", content: "meet tomorrow at 9pm" });

    expect(chatHintStateForTest("m3")?.hint).toEqual({
      status: "proposed",
      suggestion,
      weekly,
    });
  });

  it("swallows a refusal", async () => {
    const POST = vi.fn(async () => {
      throw new Error("offline");
    });

    await expect(
      askChatHint(sentWith(POST), "c1", { id: "m2", content: "tonight at 8" }),
    ).resolves.toBeUndefined();
  });
});

describe("chatHintLine", () => {
  it("says a proposed event is not on the calendar", () => {
    const hint = {
      status: "proposed",
      suggestion: {
        id: "s1",
        new_event: { name: "Cabinet Meeting", start_time: TOMORROW_9PM },
      },
    } as unknown as ChatHint;

    expect(chatHintLine(hint, NOW)).toBe(
      "No Cabinet Meeting on the calendar tomorrow at 9 PM",
    );
  });

  it("says a to-do and when it is due (#6301)", () => {
    const task = (due: { due_date: string | null; due_at: string | null }) =>
      ({
        status: "proposed",
        suggestion: {
          id: "t1",
          kind: "task",
          task: { title: "Book the bus", ...due },
        },
      }) as unknown as ChatHint;

    expect(chatHintLine(task({ due_date: null, due_at: null }), NOW)).toBe(
      "To-do: Book the bus",
    );
    expect(
      chatHintLine(task({ due_date: "2026-12-04", due_at: null }), NOW),
    ).toBe("To-do: Book the bus, due Friday");
    expect(
      chatHintLine(task({ due_date: "2026-12-01", due_at: TOMORROW_9PM }), NOW),
    ).toBe("To-do: Book the bus, due tomorrow at 9 PM");
  });

  it("says an event already there is", () => {
    const hint = {
      status: "on_calendar",
      event: {
        id: "e1",
        name: "Cabinet Meeting",
        start_time: TOMORROW_9PM,
        end_time: TOMORROW_9PM,
      },
    } as ChatHint;

    expect(chatHintLine(hint, NOW)).toBe(
      "Cabinet Meeting is on the calendar tomorrow at 9 PM",
    );
  });
});
