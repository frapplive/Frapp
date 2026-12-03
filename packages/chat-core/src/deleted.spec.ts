import { describe, expect, it } from "vitest";
import { drawnInConversation, loadedReachesCursor } from "./deleted";
import { decorateThread } from "./grouping";

const lastReply = { id: "r2", sender_id: "u2", content: "on my way" };

describe("drawnInConversation", () => {
  it("draws every message that isn't deleted", () => {
    expect(drawnInConversation({ is_deleted: false })).toBe(true);
    expect(drawnInConversation({})).toBe(true);
  });

  it("leaves a deleted message out", () => {
    expect(drawnInConversation({ is_deleted: true })).toBe(false);
    expect(drawnInConversation({ is_deleted: true, thread: null })).toBe(false);
  });

  it("keeps a deleted thread parent while a reply is left to read", () => {
    expect(
      drawnInConversation({
        is_deleted: true,
        thread: { reply_count: 2, last_reply: lastReply },
      }),
    ).toBe(true);
  });

  it("leaves it out once every reply is deleted too", () => {
    // A count with no `last_reply` (a masked read withheld it) is no reply
    // left to read; an absent one reads the same.
    expect(
      drawnInConversation({ is_deleted: true, thread: { reply_count: 1 } }),
    ).toBe(false);
    expect(
      drawnInConversation({
        is_deleted: true,
        thread: { reply_count: 3, last_reply: null },
      }),
    ).toBe(false);
    expect(
      drawnInConversation({
        is_deleted: true,
        thread: { reply_count: 0, last_reply: lastReply },
      }),
    ).toBe(false);
  });
});

describe("a conversation without its deleted messages", () => {
  const row = (
    id: string,
    sender: string,
    at: string,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    sender_id: sender,
    author_name: null,
    author_external_id: null,
    created_at: at,
    kind: "text",
    is_deleted: false,
    ...extra,
  });

  it("drops deleted messages in order, keeping a parent with replies", () => {
    const messages = [
      row("a", "u1", "2026-12-01T17:00:00Z"),
      row("b", "u2", "2026-12-01T17:01:00Z", { is_deleted: true }),
      row("c", "u2", "2026-12-01T17:02:00Z", {
        is_deleted: true,
        thread: { reply_count: 1, last_reply: lastReply },
      }),
      row("d", "u1", "2026-12-01T17:03:00Z"),
    ];
    expect(messages.filter(drawnInConversation).map((m) => m.id)).toEqual([
      "a",
      "c",
      "d",
    ]);
  });

  it("joins one sender's run back up across a deleted message", () => {
    const messages = [
      row("a", "u1", "2026-12-01T17:00:00Z"),
      row("b", "u2", "2026-12-01T17:00:30Z", { is_deleted: true }),
      row("c", "u1", "2026-12-01T17:01:00Z"),
    ];
    const drawn = decorateThread(
      messages
        .filter(drawnInConversation)
        .map((message) => ({ message, visibility: "visible" as const })),
    );
    expect(drawn.map((entry) => entry.startsRun)).toEqual([true, false]);
  });
});

describe("loadedReachesCursor", () => {
  const mark = { lastReadAt: "2026-12-01T17:00:00Z" };

  it("reads the oldest loaded message, drawn or not", () => {
    expect(
      loadedReachesCursor([{ created_at: "2026-12-01T16:59:00Z" }], mark),
    ).toBe(true);
    expect(
      loadedReachesCursor([{ created_at: "2026-12-01T17:00:00Z" }], mark),
    ).toBe(true);
    expect(
      loadedReachesCursor([{ created_at: "2026-12-01T17:01:00Z" }], mark),
    ).toBe(false);
  });

  it("says no without a mark or a message", () => {
    expect(loadedReachesCursor([], mark)).toBe(false);
    expect(
      loadedReachesCursor([{ created_at: "2026-12-01T16:00:00Z" }], null),
    ).toBe(false);
  });
});
