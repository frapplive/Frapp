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
import { opensThread } from "@repo/chat-core/message-actions";
import { normalizeRow } from "@repo/chat-core/types";
import { MESSAGE_MENU_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { MessageRow, type RowKit } from "./message-row";
import {
  sidePaneFor,
  useMembersShown,
  withMessage,
  withThread,
} from "./side-pane";

/**
 * The one pane beside a conversation (#6450's second slice, R6Chat,
 * R6Thread): which pane is open, the address that keeps a thread, the
 * members' remembered choice, and which messages open a thread.
 */
afterEach(() => {
  cleanup();
});

const OPEN = { threads: true, hasMembers: true };

describe("withMessage", () => {
  it("keeps the message a link named on the address a page moves to, beside its thread", () => {
    expect(withMessage("/messages?channel=dm-1", "m9")).toBe(
      "/messages?channel=dm-1&message=m9",
    );
    expect(withMessage(withThread("/chat?channel=c1", "root"), "m9")).toBe(
      "/chat?channel=c1&thread=root&message=m9",
    );
  });

  it("adds nothing where the link named no message", () => {
    expect(withMessage("/chat?channel=c1", null)).toBe("/chat?channel=c1");
  });
});

describe("sidePaneFor", () => {
  it("opens the pane asked for from the header, over Members", () => {
    for (const asked of ["search", "pinned", "details"] as const) {
      expect(
        sidePaneFor({
          ...OPEN,
          threadId: null,
          membersShown: true,
          asked,
          channel: true,
        }),
      ).toEqual({ kind: asked });
    }
  });

  it("opens a member's profile over Members, and lets a thread take it (#7590)", () => {
    const base = { ...OPEN, membersShown: true, channel: true };
    expect(sidePaneFor({ ...base, threadId: null, person: "u9" })).toEqual({
      kind: "person",
      userId: "u9",
    });
    expect(sidePaneFor({ ...base, threadId: "m1", person: "u9" })).toEqual({
      kind: "thread",
      rootId: "m1",
    });
  });

  it("lets a thread take the pane from a search, and gives it back when the thread closes", () => {
    const search = { ...OPEN, membersShown: true, asked: "search" as const };
    expect(sidePaneFor({ ...search, threadId: "m1", channel: true })).toEqual({
      kind: "thread",
      rootId: "m1",
    });
    expect(sidePaneFor({ ...search, threadId: null, channel: true })).toEqual({
      kind: "search",
    });
  });

  it("searches a direct conversation and lists its pins, but it has no details", () => {
    const direct = {
      threads: false,
      hasMembers: false,
      threadId: null,
      membersShown: false,
      channel: false,
    };
    expect(sidePaneFor({ ...direct, asked: "search" })).toEqual({
      kind: "search",
    });
    // Opened from its three dots (Paul, 2026-12-03, #6450).
    expect(sidePaneFor({ ...direct, asked: "pinned" })).toEqual({
      kind: "pinned",
    });
    expect(sidePaneFor({ ...direct, asked: "details" })).toBeNull();
  });

  it("opens the member's Saved and Threads anywhere, and Links only in a channel (#7590)", () => {
    const direct = {
      threads: false,
      hasMembers: false,
      threadId: null,
      membersShown: false,
      channel: false,
    };
    expect(sidePaneFor({ ...direct, asked: "saved" })).toEqual({
      kind: "saved",
    });
    expect(sidePaneFor({ ...direct, asked: "threads" })).toEqual({
      kind: "threads",
    });
    expect(sidePaneFor({ ...direct, asked: "links" })).toBeNull();
    expect(sidePaneFor({ ...direct, channel: true, asked: "links" })).toEqual({
      kind: "links",
    });
  });

  it("opens the thread the address names, over Members", () => {
    expect(
      sidePaneFor({ ...OPEN, threadId: "m1", membersShown: true }),
    ).toEqual({ kind: "thread", rootId: "m1" });
  });

  it("opens Members where the member left them shown, and nothing else", () => {
    expect(
      sidePaneFor({ ...OPEN, threadId: null, membersShown: true }),
    ).toEqual({ kind: "members" });
    expect(
      sidePaneFor({ ...OPEN, threadId: null, membersShown: false }),
    ).toBeNull();
  });

  it("opens no thread where the conversation has none, whatever the address says", () => {
    // A one-to-one conversation, or the audit log (`channelAllowsThreads`).
    expect(
      sidePaneFor({
        threads: false,
        hasMembers: false,
        threadId: "m1",
        membersShown: true,
      }),
    ).toBeNull();
    expect(
      sidePaneFor({
        threads: false,
        hasMembers: true,
        threadId: "m1",
        membersShown: true,
      }),
    ).toEqual({ kind: "members" });
  });

  it("has no Members in a one-to-one conversation", () => {
    expect(
      sidePaneFor({
        threads: false,
        hasMembers: false,
        threadId: null,
        membersShown: true,
      }),
    ).toBeNull();
  });
});

describe("withThread", () => {
  it("keeps the thread a moved conversation's link named", () => {
    expect(withThread("/messages?channel=g1", "m1")).toBe(
      "/messages?channel=g1&thread=m1",
    );
    expect(withThread("/messages?channel=g1", null)).toBe(
      "/messages?channel=g1",
    );
  });
});

describe("useMembersShown", () => {
  afterEach(() => {
    document.cookie = "frapp_chat_members_hidden=; Path=/; Max-Age=0";
  });

  it("shows Members by default and remembers closing them, in today's cookie", () => {
    const first = renderHook(() => useMembersShown());
    expect(first.result.current[0]).toBe(true);
    act(() => first.result.current[1](false));
    expect(first.result.current[0]).toBe(false);
    expect(document.cookie).toContain("frapp_chat_members_hidden=1");
    first.unmount();
    expect(renderHook(() => useMembersShown()).result.current[0]).toBe(false);
  });

  it("reads a choice today's chat made", () => {
    document.cookie = "frapp_chat_members_hidden=1; Path=/";
    expect(renderHook(() => useMembersShown()).result.current[0]).toBe(false);
    document.cookie = "frapp_chat_members_hidden=0; Path=/";
    expect(renderHook(() => useMembersShown()).result.current[0]).toBe(true);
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
  openProfile: null,
  mentionedIn: () => null,
  forwardOf: () => null,
  nameOf: () => "Tess Vaughn",
  reactionsOf: (message) => message.reactions,
  menuOf: () => [],
  canReply: true,
  startReply: vi.fn(),
  toggleReaction: vi.fn(),
  canReact: true,
  openThread: null,
  retry: vi.fn(),
  discard: vi.fn(),
  jumpTo: vi.fn(),
  act: null,
  memberCount: null,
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
