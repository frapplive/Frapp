import { act, render, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import type { MessageMenuInput } from "./message-menu";
import { useConversationMenu } from "./use-conversation-menu";

/**
 * What each row of a conversation's message menu does, and what is asked
 * first. Which rows show, and their words, are `message-menu.spec.tsx`'s and
 * `@repo/chat-core/message-menu`'s; the questions have their own specs, so
 * here they are stand-ins that keep what they were handed.
 */
const seen = vi.hoisted(() => ({
  menu: null as MessageMenuInput | null,
  dialogs: {} as Record<string, Record<string, unknown>>,
  remind: vi.fn(),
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
vi.mock("./report-dialog", () => ({ ReportDialog: standIn("report") }));
vi.mock("./forward-picker", () => ({ ForwardPicker: standIn("forward") }));
vi.mock("./when-dialog", () => ({ WhenDialog: standIn("remind") }));
vi.mock("./chapter-modules", () => ({
  useChapterModules: () => ({ pollsGate: "on" }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useRemindMe: () => seen.remind,
}));
vi.mock("@repo/chat-core/message-menu", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/chat-core/message-menu")>()),
  closableCardKind: () => "signup",
}));

const MESSAGE = {
  id: "m1",
  channel_id: "c1",
  sender_id: "u2",
  content: "Bring the tent",
  kind: "text",
  _status: "confirmed",
  created_at: "2027-01-05T17:00:00.000Z",
  client_message_id: "k1",
  thread_root_id: "root",
  is_pinned: false,
  is_deleted: false,
  mentions: [],
  reactions: {},
} as unknown as ChatMessage;
const PHOTOS = [{ id: "p1" }] as never;

const calls = {
  delete: vi.fn(async () => undefined),
  closePoll: vi.fn(async () => undefined),
  closeCard: vi.fn(async () => undefined),
  setPinned: vi.fn(async () => undefined),
  startReply: vi.fn(),
  startEdit: vi.fn(),
  openThread: vi.fn(),
  markUnread: vi.fn(),
  addToAgenda: vi.fn(),
  forwardTo: vi.fn(),
};

function open(
  over: Partial<Parameters<typeof useConversationMenu>[0]> = {},
  message = MESSAGE,
) {
  const { result } = renderHook(() =>
    useConversationMenu({
      channelId: "c1",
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
      threads: true,
      chat: calls as never,
      extrasFor: () => ({ on: {} }) as never,
      meeting: null,
      addToAgenda: calls.addToAgenda,
      markUnread: calls.markUnread,
      openThread: calls.openThread,
      startReply: calls.startReply,
      startEdit: calls.startEdit,
      forwardTo: calls.forwardTo,
      ...over,
    }),
  );
  const entries = result.current.menuOf(message, PHOTOS);
  const menu = seen.menu as MessageMenuInput;
  /** Presses a row, then draws the questions. */
  const press = (row: (on: MessageMenuInput["on"]) => void) => {
    act(() => row(menu.on));
    render(<>{result.current.node}</>);
    return seen.dialogs;
  };
  return { entries, menu, press, result };
}

beforeEach(() => {
  vi.clearAllMocks();
  seen.menu = null;
  seen.dialogs = {};
});

describe("a message's rows", () => {
  it("act on that message", () => {
    const { menu } = open();
    menu.on.reply?.();
    menu.on.thread?.();
    menu.on.edit?.();
    menu.on.markUnread?.();
    menu.on.addToAgenda?.();
    menu.on.togglePinned?.();
    expect(calls.startReply).toHaveBeenCalledWith(MESSAGE);
    expect(calls.openThread).toHaveBeenCalledWith(MESSAGE);
    expect(calls.startEdit).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "edit", messageId: "m1" }),
    );
    expect(calls.markUnread).toHaveBeenCalledWith("m1");
    expect(calls.addToAgenda).toHaveBeenCalledWith(MESSAGE);
    expect(calls.setPinned).toHaveBeenCalledWith("m1", true);
    open({}, { ...MESSAGE, is_pinned: true }).menu.on.togglePinned?.();
    expect(calls.setPinned).toHaveBeenLastCalledWith("m1", false);
  });

  it("are none on a deleted message, and carry the row's photos on any other", () => {
    expect(open().menu.photos).toBe(PHOTOS);
    expect(open({}, { ...MESSAGE, is_deleted: true }).entries).toEqual([]);
  });

  it("close nothing in the audit log, or where answers aren't taken", () => {
    expect(open().menu).toMatchObject({
      canClosePoll: true,
      closeCard: "signup",
    });
    for (const over of [{ isAuditLog: true }, { takesAnswers: false }]) {
      const { menu } = open(over);
      expect(menu.canClosePoll).toBe(false);
      expect(menu.closeCard).toBeNull();
      expect(menu.on.closeCard).toBeUndefined();
    }
  });
});

it("leaves a refused pin or delete to the notice its write shows", async () => {
  // A plain function, since a mock would take the refusal in hand itself:
  // one nothing catches fails this run.
  const refused: string[] = [];
  const refuse = (write: string) => () => {
    refused.push(write);
    return Promise.reject(new Error("refused"));
  };
  const { menu, press } = open({
    chat: {
      ...calls,
      setPinned: refuse("pin"),
      delete: refuse("delete"),
    } as never,
  });
  menu.on.togglePinned?.();
  const { delete: dialog } = press((on) => on.delete?.());
  (dialog?.onDelete as (message: ChatMessage) => void)(MESSAGE);
  await new Promise((done) => setTimeout(done));
  expect(refused).toEqual(["pin", "delete"]);
});

describe("a row that asks first", () => {
  it("deletes the message once that is confirmed", () => {
    const { delete: dialog } = open().press((on) => on.delete?.());
    expect(dialog?.message).toBe(MESSAGE);
    expect(calls.delete).not.toHaveBeenCalled();
    (dialog?.onDelete as (message: ChatMessage) => void)(MESSAGE);
    expect(calls.delete).toHaveBeenCalledWith("m1");
  });

  it("closes a poll or a card in the thread it is in", () => {
    const view = open();
    const poll = view.press((on) => on.closePoll?.()).poll;
    expect(poll?.message).toBe(MESSAGE);
    (poll?.onConfirm as (message: ChatMessage) => void)(MESSAGE);
    expect(calls.closePoll).toHaveBeenCalledWith("m1", "root");
    const card = view.press((on) => on.closeCard?.()).card;
    expect(card?.closing).toEqual({ message: MESSAGE, kind: "signup" });
    (card?.onConfirm as (closing: unknown) => void)(card?.closing);
    expect(calls.closeCard).toHaveBeenCalledWith("m1", "root", "signup");
  });

  it("asks what is wrong with the message reported", () => {
    const { report } = open().press((on) => on.report?.());
    expect(report?.messageId).toBe("m1");
  });

  it("reminds at a time from the menu, or one picked in the dialog", () => {
    const at = new Date("2027-01-06T14:00:00Z");
    const view = open();
    view.menu.on.remind?.(at);
    expect(seen.remind).toHaveBeenCalledWith("m1", at);
    seen.remind.mockClear();
    const { remind } = view.press((on) => on.remindPick?.());
    expect(remind?.open).toBe(true);
    act(() => (remind?.onPick as (at: Date) => void)(at));
    expect(seen.remind).toHaveBeenCalledWith("m1", at);
    act(() => (remind?.onClose as () => void)());
    expect(view.press(() => undefined).remind?.open).toBe(false);
  });

  it("asks where to forward, then hands over the message and the place", () => {
    const view = open();
    const { forward } = view.press((on) => on.forward?.());
    // Offered among the rare rows, as in a thread on web (#7028).
    expect(view.menu).toMatchObject({ forwardIn: "rare" });
    expect(forward?.open).toBe(true);
    const place = { id: "c2", label: "#rides", direct: false };
    act(() => (forward?.onPick as (to: typeof place) => void)(place));
    expect(calls.forwardTo).toHaveBeenCalledWith(
      expect.objectContaining({ messageId: "m1" }),
      place,
    );
    expect(view.press(() => undefined).forward?.open).toBe(false);
  });
});
