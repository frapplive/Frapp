import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useCallback, useLayoutEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockState, ThreadRow } from "@repo/chat-core/blocks";
import { decorateThread } from "@repo/chat-core/grouping";
import type { ChatMessage } from "@repo/chat-core/types";
import { FrappClientProvider } from "@repo/hooks";
import { useReplyQuotes } from "@repo/hooks/reply-quotes";
import { rosterQueryKey } from "@repo/hooks/use-members";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import {
  memberFallbackLabel,
  memberLabel,
  UNKNOWN_MEMBER_LABEL,
} from "@repo/validation";
import {
  useConversationChecks,
  type ConversationChecks,
} from "./conversation-checks";
import type { RowKit } from "./message-row";
import { Timeline } from "./timeline";
import { TypingRow } from "./typing-row";

/**
 * The conversation's own list and typing row, read off the page. What counts
 * as wrong is `@repo/hooks/chat-checks`' to say and to test; here each is made
 * wrong on the page once, and the ways a right one could look it.
 */
vi.mock("./message-files", () => ({ MessageAttachments: () => null }));
vi.mock("../ask/ask-in-channel", () => ({
  useChannelAskTurns: () => [],
  ChannelAskTurn: () => null,
}));

const ME = "0c000000-0000-4000-8000-0000000000a1";
const ANA = "2f4a1c00-0000-4000-8000-000000000001";
const CHAPTER = "0c000000-0000-4000-8000-0000000000c1";

function message(minute: number, over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: `m${minute}`,
    client_message_id: `c${minute}`,
    channel_id: "general",
    sender_id: ANA,
    author_name: null,
    content: `words ${minute}`,
    kind: "text",
    payload: null,
    is_deleted: false,
    created_at: `2026-12-03T10:${String(minute).padStart(2, "0")}:00Z`,
    attachment_count: 0,
    mentions: [],
    reactions: {},
    actions: [],
    _status: "confirmed",
    ...over,
  } as ChatMessage;
}

/** Where the page is, since jsdom lays nothing out: rows of 50 in a list of 500. */
const page = {
  bottom: 0,
  /** What is drawn over the middle of the list. */
  over: null as Element | null,
  broken: null as string | null,
};
const listOf = () =>
  document.querySelector('[role="list"]')?.parentElement ?? null;
const frame = (top: number, height: number) =>
  ({ top, height, bottom: top + height, left: 0, width: 400 }) as DOMRect;

const NOBODY_BLOCKED: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};
const ana = () => "Ana Lima";
// One function for good, as the jump's own is.
const endJump = () => {};

const held = { checks: null as unknown as ConversationChecks };
function Chat({
  messages,
  typing = [],
  nameOf = ana,
  quotedAs = nameOf,
  viewerId = ME,
}: {
  messages: ChatMessage[];
  typing?: string[];
  nameOf?: (message: ChatMessage) => string;
  /** Who a reply's quote says wrote what it answers. */
  quotedAs?: (message: ChatMessage) => string;
  viewerId?: string | null;
}) {
  const rows = decorateThread<ThreadRow>(
    messages
      .filter((each) => !each.is_deleted)
      .map((each) => ({ message: each, visibility: "visible" })),
  );
  const mine = useConversationChecks({
    channelId: "general",
    viewerId,
    rows,
    messages,
    names: nameOf,
  });
  useLayoutEffect(() => {
    held.checks = mine;
  });
  const authorOf = useCallback(
    (each: ChatMessage) => ({ name: quotedAs(each), src: null, tint: null }),
    [quotedAs],
  );
  const quotes = useReplyQuotes<string>({
    messages,
    blockState: NOBODY_BLOCKED,
    viewerId: ME,
    authorOf,
  });
  const kit = {
    viewerId: ME,
    quotes,
    authorOf: (each: ChatMessage) => ({ name: nameOf(each), src: null }),
    mentionedIn: () => null,
    forwardOf: () => null,
    nameOf: () => "Ana Lima",
    reactionsOf: () => ({}),
    menuOf: () => [],
  } as unknown as RowKit;
  if (rows.length === 0) return null;
  return (
    <Timeline
      channelId="general"
      name="general"
      rows={rows}
      heldCount={0}
      kit={kit}
      mark={null}
      onMarkRead={vi.fn()}
      inFront
      hasOlder={false}
      olderFillsIn={false}
      olderMayHoldCursor={false}
      isLoadingOlder={false}
      olderError={false}
      loadOlder={vi.fn()}
      follow={0}
      endJump={endJump}
      checks={mine}
      footer={
        <TypingRow
          typingUsers={typing}
          blockState={NOBODY_BLOCKED}
          viewerId={ME}
          onTypists={mine.setTypists}
        />
      }
    />
  );
}

let queries: QueryClient;
function open(first: Parameters<typeof Chat>[0]) {
  const tree = (props: Parameters<typeof Chat>[0]) => (
    <QueryClientProvider client={queries}>
      <FrappClientProvider client={{} as never} userId={ME} chapterId={CHAPTER}>
        <Chat {...props} />
      </FrappClientProvider>
    </QueryClientProvider>
  );
  const view = render(tree(first));
  return (props: Parameters<typeof Chat>[0]) => view.rerender(tree(props));
}

let recorded: ReturnType<typeof recordRows>;
beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(page, { bottom: 0, over: null, broken: null });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      if (this === listOf()) return frame(100, 500);
      const index = this.getAttribute("data-row-index");
      const count = document.querySelectorAll("[data-row-index]").length;
      // The newest row ends where the list does, less what it is scrolled.
      return index === null
        ? frame(0, 0)
        : frame(600 - page.bottom - (count - Number(index)) * 50, 50);
    },
  );
  document.elementFromPoint = () => page.over ?? listOf();
  queries = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queries.setQueryData(rosterQueryKey(CHAPTER), [
    { user_id: ANA, display_name: "Ana Lima", nickname: null },
  ]);
  recorded = recordRows();
});
afterEach(() => {
  cleanup();
  setRecorder(null);
  Reflect.deleteProperty(document, "elementFromPoint");
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const after = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const rows = async () => {
  let all: Awaited<ReturnType<typeof recorded.soFar>> = [];
  await act(async () => {
    all = await recorded.soFar();
  });
  return all;
};
/** Every check that failed so far. */
const said = async () =>
  (await rows())
    .filter(({ kind }) => kind === "check")
    .map(({ name, code }) => `${name}: ${code}`);

const HERE = [message(1), message(2, { sender_id: ME }), message(3)];
const sent = (over: Partial<ChatMessage> = {}) =>
  message(4, { sender_id: ME, _status: "pending", ...over });
/** Sends as the composer does, and draws the list with it. */
function send(redraw: ReturnType<typeof open>, more: ChatMessage[] = []) {
  let id = "";
  void held.checks.send(async (clientMessageId) => {
    id = clientMessageId;
  });
  redraw({ messages: [...HERE, sent({ client_message_id: id }), ...more] });
  return id;
}

describe("my message where I can see it", () => {
  it("says nothing of one at the end of the list, or pushed up by newer ones", async () => {
    const redraw = open({ messages: HERE });
    send(redraw);
    await after(5_000);
    send(redraw, [message(5), message(6)]);
    page.bottom = 600;
    await after(5_000);
    expect(await said()).toEqual([]);
    expect(recorded.broke).not.toHaveBeenCalled();
  });

  it.each([
    ["below", -200, true],
    ["above", 600, true],
    ["not-drawn", 0, false],
  ])("says it is %s", async (code, bottom, drawn) => {
    const redraw = open({ messages: HERE });
    const id = send(redraw);
    page.bottom = bottom;
    if (!drawn) redraw({ messages: HERE });
    await after(1_500);
    expect(await said()).toEqual([]);
    await after(1_000);
    expect(await said()).toEqual([`mine-on-screen: ${code}`]);
    expect(JSON.stringify(await rows())).not.toContain(id);
  });

  it("says an empty conversation's first message never came up", async () => {
    open({ messages: [] });
    void held.checks.send(async () => undefined);
    await after(3_000);
    expect(await said()).toEqual(["mine-on-screen: not-drawn"]);
  });

  it("says nothing where a member can't tell, or knows why", async () => {
    const redraw = open({ messages: HERE });
    page.bottom = -200;

    // Something is over the list.
    page.over = document.body;
    send(redraw);
    await after(3_000);
    page.over = null;

    // They scrolled away from it.
    send(redraw);
    fireEvent.wheel(listOf()!);
    await after(3_000);

    // They deleted it.
    const id = send(redraw);
    redraw({
      messages: [...HERE, sent({ client_message_id: id, is_deleted: true })],
    });
    await after(3_000);

    // It was refused, and they were told.
    const refused = held.checks.send(() => Promise.reject(new Error("no")));
    await expect(refused).rejects.toThrow("no");
    await after(3_000);

    expect(await said()).toEqual([]);
  });

  it("waits for none that was never sent: signed out", async () => {
    open({ messages: HERE, viewerId: null });
    void held.checks.send(async () => undefined);
    await after(3_000);
    expect(await said()).toEqual([]);
  });
});

describe("the messages in order, and everyone by name", () => {
  it("says nothing of a right one", async () => {
    const redraw = open({ messages: HERE, typing: [ANA] });
    await after(3_000);
    redraw({ messages: [...HERE, message(5)] });
    await after(3_000);
    expect(await said()).toEqual([]);
    expect(recorded.broke).not.toHaveBeenCalled();
  });

  it("says they are out of order, once the list is at rest", async () => {
    const redraw = open({ messages: HERE });
    await after(3_000);
    redraw({ messages: [...HERE, message(0)] });
    const list = listOf()!;
    Object.defineProperty(list, "clientHeight", { value: 600 });
    for (let moved = 0; moved < 30; moved += 1) {
      fireEvent.scroll(list);
      await after(100);
    }
    expect(await said()).toEqual([]);
    await after(3_000);
    expect(await said()).toEqual(["messages-in-order: out-of-order"]);
  });

  it("says a stand-in is drawn over a message, whoever else is named", async () => {
    const nameOf = ({ sender_id }: ChatMessage) =>
      sender_id === ANA ? memberFallbackLabel(ANA) : "Me";
    const redraw = open({ messages: [message(1, { sender_id: ME })], nameOf });
    await after(3_000);
    expect(await said()).toEqual([]);
    redraw({ messages: HERE, nameOf });
    await after(3_000);
    expect(await said()).toEqual(["real-names: message"]);
  });

  describe("in a reply's quote", () => {
    const standIn = ({ sender_id }: ChatMessage) =>
      memberLabel(null, sender_id);
    /** Under it, somebody else's answer. */
    const answered = (first: Partial<ChatMessage> = {}) => [
      message(1, first),
      message(2, { sender_id: ME, reply_to_id: "m1" }),
    ];
    const quoted = () =>
      document.querySelector(".ui-reply-quote-name")?.textContent;
    const LEFT = "3b5d2e00-0000-4000-8000-000000000003";

    it("says a stand-in is drawn there, though the message's own row is right", async () => {
      open({ messages: answered(), quotedAs: standIn });
      expect(quoted()).toBe(memberFallbackLabel(ANA));
      await after(3_000);
      expect(await said()).toEqual(["real-names: quote"]);
    });

    it.each<[string, Partial<ChatMessage>, string]>([
      ["somebody who has left", { sender_id: LEFT }, memberFallbackLabel(LEFT)],
      [
        "somebody whose account is gone",
        { sender_id: null, author_name: null },
        UNKNOWN_MEMBER_LABEL,
      ],
    ])("says nothing of %s", async (_who, first, drawn) => {
      const nameOf = (each: ChatMessage) =>
        each.sender_id === ME ? "Me" : standIn(each);
      open({ messages: answered(first), nameOf });
      expect(quoted()).toBe(drawn);
      await after(3_000);
      expect(await said()).toEqual([]);
    });

    it("says nothing of a deleted message's author, nor of one further back than what is loaded", async () => {
      const redraw = open({
        messages: answered({ is_deleted: true, content: "" }),
      });
      expect(quoted()).toBe("Ana Lima");
      await after(3_000);
      redraw({ messages: answered().slice(1), quotedAs: standIn });
      expect(quoted()).toBeUndefined();
      await after(3_000);
      expect(await said()).toEqual([]);
    });

    it("says nothing of a name learned a moment later, once the quote has it", async () => {
      queries.setQueryData(rosterQueryKey(CHAPTER), []);
      const redraw = open({ messages: answered(), quotedAs: standIn });
      await after(900);
      queries.setQueryData(rosterQueryKey(CHAPTER), [
        { user_id: ANA, display_name: "Ana Lima", nickname: null },
      ]);
      await after(600);
      redraw({ messages: answered() });
      expect(quoted()).toBe("Ana Lima");
      await after(3_000);
      expect(await said()).toEqual([]);
    });
  });

  it("says a stand-in is typing, and looks again only as who types changes", async () => {
    const looks = vi.spyOn(recorded.recorder, "check");
    const redraw = open({ messages: HERE });
    await after(3_000);
    looks.mockClear();
    // Every key the member types draws the row again.
    for (let key = 0; key < 5; key += 1) redraw({ messages: HERE });
    await after(3_000);
    expect(looks).not.toHaveBeenCalled();

    act(() =>
      held.checks.setTypists([{ id: ANA, name: memberFallbackLabel(ANA) }]),
    );
    await after(3_000);
    expect(await said()).toEqual(["real-names: typing"]);
  });
});

describe("an error in what it reads", () => {
  const fail = () => {
    throw new Error("broken");
  };
  /** Fails for the check alone: the page and the recorder read these too. */
  const failFor = (file: string, right: () => unknown) => () =>
    new Error().stack?.includes(`/${file}`) ? fail() : right();
  /** Each breaks one read, and starts a look at it. */
  const breaks: Record<string, (redraw: ReturnType<typeof open>) => void> = {
    "the rows": (redraw) => {
      const bad = message(9);
      const at = bad.created_at;
      Object.defineProperty(bad, "created_at", {
        get: failFor("chat-checks.ts", () => at),
      });
      redraw({ messages: [...HERE, bad] });
    },
    "the names": () => {
      vi.spyOn(listOf()!, "querySelectorAll").mockImplementation(fail);
      held.checks.changed();
    },
    "where my row is": (redraw) => {
      send(redraw);
      document.elementFromPoint = fail;
    },
    "whether it moves": () => {
      const now = performance.now.bind(performance);
      vi.spyOn(performance, "now").mockImplementation(
        failFor("conversation-checks.ts", now) as () => number,
      );
      held.checks.changed();
    },
  };
  it.each(Object.entries(breaks))(
    "in %s is told once, and to nobody else",
    async (_read, breakIt) => {
      const redraw = open({ messages: HERE });
      await after(3_000);
      breakIt(redraw);
      await after(1_000);
      vi.restoreAllMocks();
      expect(recorded.broke).toHaveBeenCalledOnce();
      expect(recorded.broke).toHaveBeenCalledWith(
        expect.objectContaining({ message: "broken" }),
      );
      expect(await said()).toEqual([]);
    },
  );
});
