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
import {
  CONVERSATION_MENU_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { MessageRow, type RowKit } from "./message-row";
import { pointAtRows } from "@/tests/message-rows";
import {
  paneName,
  paneParams,
  panesNamed,
  panesOpen,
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

describe("panesOpen", () => {
  const MEMBERS = { kind: "members" as const };
  const THREAD = { kind: "thread" as const, rootId: "m1" };

  it("opens the pane asked for from the header, in place of Members", () => {
    for (const kind of ["search", "pinned", "details"] as const) {
      expect(
        panesOpen({
          ...OPEN,
          threadId: null,
          membersShown: true,
          asked: [{ kind }],
        }),
      ).toEqual([{ kind }]);
    }
  });

  it("stands a thread over the pane it was opened from, and not over Members", () => {
    const shown = { ...OPEN, membersShown: true };
    const search = { kind: "search" as const };
    expect(panesOpen({ ...shown, asked: [search], threadId: "m1" })).toEqual([
      search,
      THREAD,
    ]);
    expect(panesOpen({ ...shown, threadId: "m1" })).toEqual([THREAD]);
  });

  it("stands what a card in a thread opened over the thread", () => {
    const form = { kind: "form" as const, messageId: "m2" };
    expect(
      panesOpen({ ...OPEN, threadId: "m1", membersShown: true, asked: [form] }),
    ).toEqual([THREAD, form]);
  });

  it("opens Members where the member left them shown, and nothing else", () => {
    expect(panesOpen({ ...OPEN, threadId: null, membersShown: true })).toEqual([
      MEMBERS,
    ]);
    expect(panesOpen({ ...OPEN, threadId: null, membersShown: false })).toEqual(
      [],
    );
  });

  it("opens no thread where the conversation has none, whatever the address says", () => {
    // A one-to-one conversation, or the audit log (`allowsThreads`).
    const none = { threads: false, threadId: "m1", membersShown: true };
    expect(panesOpen({ ...none, hasMembers: false })).toEqual([]);
    expect(panesOpen({ ...none, hasMembers: true })).toEqual([MEMBERS]);
  });

  it("has no Members in a one-to-one conversation", () => {
    expect(
      panesOpen({
        threads: false,
        hasMembers: false,
        threadId: null,
        membersShown: true,
      }),
    ).toEqual([]);
  });
});

describe("paneName", () => {
  it("calls a group's members its people, as their own pane does", () => {
    const pane = { kind: "members" as const };
    expect(paneName(pane, { group: true })).toBe(
      CONVERSATION_MENU_WORDS.people,
    );
    expect(paneName(pane, { group: false })).toBe(SIDE_PANE_WORDS.members);
  });
});

const CHANNEL = { channel: true, members: true, between: false };
const ONE_TO_ONE = { channel: false, members: false, between: false };
const BETWEEN = { channel: false, members: true, between: true };
const named = (query: string, has = CHANNEL) =>
  panesNamed(new URLSearchParams(query), has).map(({ kind }) => kind);

describe("panesNamed", () => {
  it("searches a direct conversation and lists its pins, but it has no details", () => {
    expect(named("pane=search", ONE_TO_ONE)).toEqual(["search"]);
    expect(named("pane=pinned", ONE_TO_ONE)).toEqual(["pinned"]);
    expect(named("pane=details", ONE_TO_ONE)).toEqual([]);
    expect(named("pane=details&item=links", ONE_TO_ONE)).toEqual([]);
    expect(named("pane=members", ONE_TO_ONE)).toEqual([]);
  });

  it("opens the details' own lists over them in a channel (#7590)", () => {
    expect(named("pane=details")).toEqual(["details"]);
    expect(named("pane=details&item=links")).toEqual(["details", "links"]);
    expect(named("pane=details&item=members")).toEqual(["details", "members"]);
  });

  it("has a search, a poll, forms and members between chapters, and no pins", () => {
    for (const pane of ["search", "poll", "members"]) {
      expect(named(`pane=${pane}`, BETWEEN)).toEqual([pane]);
    }
    expect(named("pane=form&item=m1", BETWEEN)).toEqual(["form"]);
    expect(named("pane=pinned", BETWEEN)).toEqual([]);
    expect(named("pane=task", BETWEEN)).toEqual([]);
  });

  it("finds what a card filled in again, and nothing for one it never did", () => {
    const form = { suggestionId: "s1", seed: {} } as never;
    const params = paneParams({ kind: "suggested-task", form });
    expect(params).toEqual({ pane: "suggested-task", item: "s1" });
    expect(
      panesNamed(new URLSearchParams("pane=suggested-task&item=s1"), CHANNEL),
    ).toEqual([{ kind: "suggested-task", form }]);
    expect(named("pane=suggested-task&item=s2")).toEqual([]);
    expect(named("pane=schedule&item=s1")).toEqual([]);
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
  replay: null,
  jumpTo: vi.fn(),
  act: null,
  readerIds: null,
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
    pointAtRows();
    await userEvent.click(
      screen.getByRole("button", { name: MESSAGE_MENU_WORDS.replyInThread }),
    );
    expect(openThread).toHaveBeenCalled();
  });

  it("isn't drawn inside the thread, which shows the replies themselves", () => {
    render(
      <MessageRow message={THREADED} startsRun tombstone={false} kit={KIT} />,
    );
    pointAtRows();
    expect(screen.queryByText(MESSAGE_WORDS.replies(4))).toBeNull();
    expect(
      screen.queryByRole("button", { name: MESSAGE_MENU_WORDS.replyInThread }),
    ).toBeNull();
  });
});
