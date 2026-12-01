import { describe, expect, it } from "vitest";
import { drawnInConversation, withoutDeletedRows } from "./deleted";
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

  it("keeps it for a server that predates the latest-reply field", () => {
    expect(
      drawnInConversation({ is_deleted: true, thread: { reply_count: 1 } }),
    ).toBe(true);
  });

  it("leaves it out once every reply is deleted too", () => {
    // `reply_count` still counts the deleted replies; `last_reply` is null.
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

describe("withoutDeletedRows", () => {
  const row = (
    id: string,
    sender: string,
    at: string,
    extra: Record<string, unknown> = {},
  ) => ({
    visibility: "visible" as const,
    message: {
      id,
      sender_id: sender,
      author_name: null,
      author_external_id: null,
      created_at: at,
      kind: "text",
      is_deleted: false,
      ...extra,
    },
  });

  it("returns the same array when nothing is deleted", () => {
    const rows = [row("a", "u1", "2026-12-01T17:00:00Z")];
    expect(withoutDeletedRows(rows)).toBe(rows);
  });

  it("drops deleted rows in order, keeping a parent with replies", () => {
    const rows = [
      row("a", "u1", "2026-12-01T17:00:00Z"),
      row("b", "u2", "2026-12-01T17:01:00Z", { is_deleted: true }),
      row("c", "u2", "2026-12-01T17:02:00Z", {
        is_deleted: true,
        thread: { reply_count: 1, last_reply: lastReply },
      }),
      row("d", "u1", "2026-12-01T17:03:00Z"),
    ];
    expect(withoutDeletedRows(rows).map((r) => r.message.id)).toEqual([
      "a",
      "c",
      "d",
    ]);
  });

  it("joins one sender's run back up across a deleted message", () => {
    const rows = [
      row("a", "u1", "2026-12-01T17:00:00Z"),
      row("b", "u2", "2026-12-01T17:00:30Z", { is_deleted: true }),
      row("c", "u1", "2026-12-01T17:01:00Z"),
    ];
    const drawn = decorateThread(withoutDeletedRows(rows));
    expect(drawn.map((entry) => entry.startsRun)).toEqual([true, false]);
  });
});
