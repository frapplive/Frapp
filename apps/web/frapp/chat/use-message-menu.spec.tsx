import { act, render, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import type { MessageMenuInput } from "./message-menu";
import { useMessageMenu } from "./use-message-menu";

/**
 * What the one message menu offers in a thread, beside what it offers in a
 * conversation, which `use-conversation-menu.spec.tsx` holds. Which rows a
 * rule shows is `@repo/chat-core/message-menu`'s.
 */
const seen = vi.hoisted(() => ({
  menu: null as MessageMenuInput | null,
  dialogs: {} as Record<string, Record<string, unknown>>,
  copied: vi.fn(),
}));
const standIn = vi.hoisted(
  () => (name: string) => (props: Record<string, unknown>) => {
    seen.dialogs[name] = props;
    return null;
  },
);
vi.mock("./message-menu", () => ({
  messageMenu: (input: MessageMenuInput) => {
    seen.menu = input;
    return ["entries"];
  },
}));
vi.mock("./delete-dialog", () => ({ DeleteMessageDialog: standIn("delete") }));
vi.mock("./close-poll-dialog", () => ({
  ClosePollDialog: standIn("poll"),
  CloseCardDialog: standIn("card"),
  closablePoll: () => true,
}));
vi.mock("./chapter-modules", () => ({
  useChapterModules: () => ({ pollsGate: "on" }),
}));
vi.mock("@repo/ui/web/copy", () => ({ copyText: seen.copied }));
vi.mock("@repo/chat-core/message-menu", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/chat-core/message-menu")>()),
  closableCardKind: () => "signup",
}));

const message = (over: Partial<ChatMessage>) =>
  ({
    id: "root",
    channel_id: "c1",
    sender_id: "u2",
    content: "Bring the tent",
    kind: "text",
    _status: "confirmed",
    created_at: "2027-01-05T17:00:00.000Z",
    client_message_id: "k1",
    thread_root_id: null,
    is_pinned: false,
    is_deleted: false,
    mentions: [],
    reactions: {},
    ...over,
  }) as unknown as ChatMessage;
const FIRST = message({});
const REPLY = message({ id: "r1", thread_root_id: "root" });

const PHOTOS = [{ id: "p1" }] as never;

const calls = {
  startEdit: vi.fn(),
  setPinned: vi.fn(async () => undefined),
  remind: vi.fn(),
  remindPick: vi.fn(),
  report: vi.fn(),
  forward: vi.fn(),
  remove: vi.fn(),
  closePoll: vi.fn(),
  closeCard: vi.fn(),
};
type Input = Parameters<typeof useMessageMenu>[0];
function open(on: ChatMessage, over: Partial<Input> = {}) {
  // Held across renders, as the app holds them, so a changed one shows.
  const input: Input = {
    channelId: "c1",
    threadRootId: "root",
    viewerId: "u1",
    blockState: {
      status: "ready",
      ids: new Set(),
      unblocked: new Set(),
      cleared: new Set(),
    },
    isMember: () => true,
    canPost: true,
    canReply: true,
    canManage: true,
    isAuditLog: false,
    between: false,
    takesAnswers: true,
    list: null,
    extrasFor: () => ({ canMention: true, on: { mention: vi.fn() } }),
    ...calls,
    ...over,
  };
  const { result, rerender } = renderHook(
    (later: Partial<Input>) => useMessageMenu({ ...input, ...later }),
    { initialProps: {} },
  );
  const entries = result.current.menuOf(on, PHOTOS, "p1");
  return {
    menu: seen.menu as MessageMenuInput,
    entries,
    result,
    again: rerender,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  seen.menu = null;
  seen.dialogs = {};
});

describe("a message's menu in a thread", () => {
  it("says it is between chapters, which drops a chapter's own rows", () => {
    expect(open(FIRST).menu.between).toBe(false);
    expect(open(FIRST, { between: true }).menu.between).toBe(true);
  });

  it("offers no Reply, Thread, Mention, Mark unread or agenda", () => {
    for (const on of [FIRST, REPLY]) {
      const { menu } = open(on);
      expect(menu).toMatchObject({
        canMention: false,
        canMarkUnread: false,
        canThread: false,
        canAddToAgenda: false,
      });
      expect(menu.actions.canReply).toBe(false);
      // Nothing to do if one were ever pressed.
      menu.on.reply();
      menu.on.thread();
      menu.on.markUnread();
      menu.on.addToAgenda?.();
    }
  });

  it("pins, and copies the link of, the first message alone", () => {
    expect(open(FIRST).menu).toMatchObject({
      canPin: true,
      canCopyLink: true,
    });
    expect(open(REPLY).menu).toMatchObject({
      canPin: false,
      canCopyLink: false,
    });
    expect(open(FIRST, { canManage: false }).menu.canPin).toBe(false);
  });

  it("edits a reply where the member may reply, and the first message where they may post", () => {
    const own = { sender_id: "u1" };
    const edits = (on: ChatMessage, over: Partial<Input>) =>
      open(on, over).menu.actions.canEdit;
    const first = { ...FIRST, ...own, created_at: new Date().toISOString() };
    const reply = { ...REPLY, ...own, created_at: new Date().toISOString() };
    expect(edits(first, { canReply: false })).toBe(true);
    expect(edits(first, { canPost: false })).toBe(false);
    expect(edits(reply, { canPost: false })).toBe(true);
    expect(edits(reply, { canReply: false })).toBe(false);
  });

  it("does the rest to that reply, and asks first where the menu must", () => {
    const { menu, result } = open(REPLY);
    menu.on.edit();
    expect(calls.startEdit).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "edit", messageId: "r1" }),
    );
    const at = new Date("2027-01-06T17:00:00.000Z");
    menu.on.remind(at);
    menu.on.remindPick();
    menu.on.report();
    menu.on.forward();
    expect(calls.remind).toHaveBeenCalledWith("r1", at);
    expect(calls.remindPick).toHaveBeenCalledWith("r1");
    expect(calls.report).toHaveBeenCalledWith("r1");
    expect(calls.forward).toHaveBeenCalledWith(REPLY);
    menu.on.copyText();
    expect(seen.copied).toHaveBeenLastCalledWith(
      "Bring the tent",
      "Copied",
      "Copy message",
    );
    menu.on.copyLink();
    expect(seen.copied).toHaveBeenLastCalledWith(
      expect.stringMatching(/^http.*c1.*r1/),
      "Link copied",
      "Copy message link",
    );

    act(() => {
      menu.on.delete();
      menu.on.closePoll();
      menu.on.closeCard?.();
    });
    expect(calls.remove).not.toHaveBeenCalled();
    render(<>{result.current.node}</>);
    const { delete: del, poll, card } = seen.dialogs;
    expect(del).toMatchObject({ message: REPLY });
    expect(poll).toMatchObject({ message: REPLY });
    expect(card).toMatchObject({ closing: { message: REPLY, kind: "signup" } });
    (del?.onDelete as (on: ChatMessage) => void)(REPLY);
    (poll?.onConfirm as (on: ChatMessage) => void)(REPLY);
    (card?.onConfirm as (closing: object) => void)({
      message: REPLY,
      kind: "signup",
    });
    expect(calls.remove).toHaveBeenCalledWith(REPLY);
    expect(calls.closePoll).toHaveBeenCalledWith(REPLY);
    expect(calls.closeCard).toHaveBeenCalledWith(REPLY, "signup");
  });

  it("offers Reply in thread only where the conversation has threads", () => {
    const list = {
      threads: true,
      startReply: vi.fn(),
      openThread: vi.fn(),
      markUnread: vi.fn(),
      meeting: null,
      addToAgenda: vi.fn(),
    };
    const offered = (threads: boolean) =>
      open(FIRST, { threadRootId: null, list: { ...list, threads } }).menu
        .canThread;
    expect(offered(true)).toBe(true);
    expect(offered(false)).toBe(false);
  });

  it("pins and closes nothing in the audit log", () => {
    const { menu } = open(FIRST, { isAuditLog: true });
    expect(menu.canPin).toBe(false);
    expect(menu.canClosePoll).toBe(false);
    expect(menu.closeCard).toBeNull();
  });

  it("follows the conversation's list as it changes", () => {
    const listWith = (openThread: () => void) => ({
      threads: true,
      startReply: vi.fn(),
      openThread,
      markUnread: vi.fn(),
      meeting: null,
      addToAgenda: vi.fn(),
    });
    const [before, after] = [vi.fn(), vi.fn()];
    const { result, again } = open(FIRST, {
      threadRootId: null,
      list: listWith(before),
    });
    again({ list: listWith(after) });
    result.current.menuOf(FIRST);
    seen.menu?.on.thread();
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledWith(FIRST);
  });

  it("closes nothing where answers aren't taken", () => {
    const { menu } = open(REPLY, { takesAnswers: false });
    expect(menu.canClosePoll).toBe(false);
    expect(menu.closeCard).toBeNull();
    expect(menu.on.closeCard).toBeUndefined();
  });

  it("carries the conversation's extra rows, and what Download and Copy Image read", () => {
    const flag = vi.fn();
    const { menu } = open(REPLY, {
      extrasFor: () => ({ canMute: true, blockName: "Sam", on: { flag } }),
    });
    expect(menu).toMatchObject({
      canMute: true,
      blockName: "Sam",
      photos: PHOTOS,
      pressedFileId: "p1",
      sentAt: REPLY.created_at,
    });
    expect(menu.on.flag).toBe(flag);
  });

  it("does without the conversation's extra rows", () => {
    expect(open(REPLY, { extrasFor: undefined }).entries).toEqual(["entries"]);
  });
});
