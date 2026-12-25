/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockedThread } from "@repo/chat-core/blocks";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useConversationRows,
  type ConversationWindow,
} from "./use-conversation-rows";

const viewer = vi.hoisted(() => ({ id: "me" as string | null }));
vi.mock("./use-user", () => ({ useViewerUserId: () => viewer.id }));

const message = (id: string) =>
  ({
    id,
    client_message_id: `key-${id}`,
    sender_id: "u1",
    created_at: "2027-01-05T17:00:00.000Z",
    content: id,
  }) as ChatMessage;

const A = message("a");
const B = message("b");

const thread = (rows: ChatMessage[], heldCount = 0) =>
  ({
    rows: rows.map((each) => ({ message: each, visibility: "visible" })),
    heldCount,
  }) as unknown as BlockedThread;

const loadOlder = vi.fn(async () => undefined);
const open = (over: Partial<ConversationWindow>, drawn: BlockedThread) =>
  renderHook(() =>
    useConversationRows(
      {
        messages: [A, B],
        isLoading: false,
        isReadingNewest: false,
        isCatchingUp: false,
        loadError: null,
        hasOlder: true,
        isLoadingOlder: false,
        olderError: false,
        loadOlder,
        loadNewer: async () => 0,
        ...over,
      },
      drawn,
    ),
  ).result.current;

describe("useConversationRows", () => {
  beforeEach(() => {
    viewer.id = "me";
    loadOlder.mockClear();
  });

  it("draws what the block list lets through, newest last", () => {
    const { rows, newestKey, jump, onlyDeletedLoaded } = open(
      {},
      thread([A, B]),
    );
    expect(rows.map((each) => each.row.message.id)).toEqual(["a", "b"]);
    expect(rows[0]?.startsDay).toBe(true);
    expect(newestKey).toBe("key-b");
    expect([...jump.drawnIds]).toEqual(["a", "b"]);
    expect(onlyDeletedLoaded).toBe(false);
    expect(loadOlder).not.toHaveBeenCalled();
  });

  it("reads older messages when every loaded one was deleted", () => {
    const { onlyDeletedLoaded, pagingForRow, newestKey } = open({}, thread([]));
    expect({ onlyDeletedLoaded, pagingForRow, newestKey }).toEqual({
      onlyDeletedLoaded: true,
      pagingForRow: true,
      newestKey: null,
    });
    expect(loadOlder).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the history has run out", { hasOlder: false }, 0],
    ["a page is on its way", { isLoadingOlder: true }, 0],
    ["the last read failed", { olderError: true }, 0],
    ["nothing is loaded yet", { messages: [] }, 0],
    ["the rest are held by the block list", {}, 2],
  ])("reads none when %s", (_when, over, held) => {
    expect(open(over, thread([], held)).pagingForRow).toBe(false);
    expect(loadOlder).not.toHaveBeenCalled();
  });

  it("lets a jump start only on rows that are this viewer's own and current", () => {
    expect(open({}, thread([A, B])).jump.ready).toBe(true);
    expect(open({ isCatchingUp: true }, thread([A, B])).jump.ready).toBe(false);
    viewer.id = null;
    expect(open({}, thread([A, B])).jump.ready).toBe(false);
  });

  it("tells a jump when the newest page is on its way, and lets it land meanwhile", () => {
    const { jump } = open({ isReadingNewest: true }, thread([A, B]));
    expect(jump.isReadingNewest).toBe(true);
    expect(jump.ready).toBe(true);
  });

  it("calls a failed read a dead end only with nothing to show", () => {
    const loadError = new Error("offline");
    expect(open({ loadError }, thread([A, B])).jump.loadError).toBe(false);
    expect(open({ loadError, messages: [] }, thread([])).jump.loadError).toBe(
      true,
    );
  });
});
