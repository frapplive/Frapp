import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { normalizeRow } from "@repo/chat-core/types";
import { MESSAGE_MENU_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { MessageRow, opensThread, type RowKit } from "./message-row";
import { sidePaneFor, threadAddress, useMembersShown } from "./side-pane";

/**
 * The one pane beside a conversation (#6450's second slice, R6Chat,
 * R6Thread): which pane is open, the address that keeps a thread, the
 * members' remembered choice, and which messages open a thread.
 */
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("sidePaneFor", () => {
  it("opens the thread the address names, over Members", () => {
    expect(sidePaneFor({ threadId: "m1", membersShown: true })).toEqual({
      kind: "thread",
      rootId: "m1",
    });
  });

  it("opens Members where the member left them shown, and nothing else", () => {
    expect(sidePaneFor({ threadId: null, membersShown: true })).toEqual({
      kind: "members",
    });
    expect(sidePaneFor({ threadId: null, membersShown: false })).toBeNull();
  });
});

describe("threadAddress", () => {
  it("adds the thread and keeps the page and its conversation", () => {
    expect(threadAddress("https://x.test/chat?channel=c1", "m1")).toBe(
      "/chat?channel=c1&thread=m1",
    );
    expect(
      threadAddress("https://x.test/messages?channel=g1&thread=old", "m2"),
    ).toBe("/messages?channel=g1&thread=m2");
  });

  it("takes the thread off and leaves the rest", () => {
    expect(
      threadAddress("https://x.test/chat?channel=c1&thread=m1", null),
    ).toBe("/chat?channel=c1");
  });
});

describe("useMembersShown", () => {
  it("shows Members by default and remembers closing them", () => {
    const first = renderHook(() => useMembersShown());
    expect(first.result.current[0]).toBe(true);
    act(() => first.result.current[1](false));
    expect(first.result.current[0]).toBe(false);
    first.unmount();
    expect(renderHook(() => useMembersShown()).result.current[0]).toBe(false);
  });

  it("stays shown when storage can't be read", () => {
    const get = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    expect(renderHook(() => useMembersShown()).result.current[0]).toBe(true);
    get.mockRestore();
  });
});

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    ...normalizeRow({
      id: "m1",
      channel_id: "c1",
      sender_id: "u2",
      content: "chapter is 6:48 sunday. mandatory",
      created_at: "2026-11-28T19:02:00Z",
    } as Parameters<typeof normalizeRow>[0]),
    ...overrides,
  };
}

describe("opensThread", () => {
  it("opens a sent message's thread, or starts one", () => {
    expect(opensThread(message())).toBe(true);
    expect(
      opensThread(
        message({
          thread: {
            reply_count: 4,
            last_reply_at: "2026-11-28T19:31:00Z",
            recent_sender_ids: [],
          } as unknown as ChatMessage["thread"],
        }),
      ),
    ).toBe(true);
  });

  it("not from a reply inside a thread, a deleted message, or one still sending", () => {
    expect(opensThread(message({ thread_root_id: "m0" }))).toBe(false);
    expect(opensThread(message({ is_deleted: true }))).toBe(false);
    expect(opensThread(message({ _status: "pending" }))).toBe(false);
  });
});

const KIT: RowKit = {
  viewerId: "u1",
  authorOf: () => ({ name: "Elias Brandt", src: null, tint: null }),
  nameOf: () => "Tess Vaughn",
  quoteOf: () => null,
  menuOf: () => [],
  canReply: true,
  startReply: vi.fn(),
  toggleReaction: vi.fn(),
  canReact: true,
  openThread: null,
  retry: vi.fn(),
  discard: vi.fn(),
  jumpTo: vi.fn(),
  receiptOf: () => null,
};

const THREADED = message({
  thread: {
    reply_count: 4,
    last_reply_at: "2026-11-28T19:31:00Z",
    recent_sender_ids: ["u3", "u4"],
  } as unknown as ChatMessage["thread"],
});

describe("a message's reply count", () => {
  it("opens the thread when pressed, by its count", async () => {
    const openThread = vi.fn();
    render(
      <MessageRow
        message={THREADED}
        startsRun
        tombstone={false}
        kit={{ ...KIT, openThread }}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: new RegExp(MESSAGE_WORDS.replies(4)),
      }),
    );
    expect(openThread).toHaveBeenCalledWith(THREADED);
  });

  it("offers the thread on the hover toolbar too", async () => {
    const openThread = vi.fn();
    render(
      <MessageRow
        message={message()}
        startsRun
        tombstone={false}
        kit={{ ...KIT, openThread }}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: MESSAGE_MENU_WORDS.replyInThread }),
    );
    expect(openThread).toHaveBeenCalled();
  });

  it("isn't drawn inside the thread, which shows the replies themselves", () => {
    render(
      <MessageRow message={THREADED} startsRun tombstone={false} kit={KIT} />,
    );
    expect(screen.queryByText(MESSAGE_WORDS.replies(4))).toBeNull();
    expect(
      screen.queryByRole("button", { name: MESSAGE_MENU_WORDS.replyInThread }),
    ).toBeNull();
  });
});
