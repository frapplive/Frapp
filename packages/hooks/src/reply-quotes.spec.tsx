import { act, render, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BlockState } from "@repo/chat-core/blocks";
import { HELD_QUOTE_TEXT, TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import { DELETED_MESSAGE_PLACEHOLDER } from "@repo/chat-core/reply-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_WORDS } from "@repo/validation";
import { REPLY_QUOTE_STATES } from "./reply-quote-states";
import {
  replyQuote,
  useReplyQuote,
  useReplyQuotes,
  type ReplyQuotes,
} from "./reply-quotes";

const VIEWER = "viewer";
const BLOCKED = "blocked-member";
const tint = { fill: "#123", text: "#456" };
const names: Record<string, string> = {
  [BLOCKED]: "Sam Whitlock",
  other: "Maya Kim",
};
const authorOf = (message: ChatMessage) => ({
  name: names[message.sender_id ?? ""] ?? "Member",
  src: null,
  tint,
  roleColor: "#f0739a",
  // What a row kit's own author carries beyond a quote's.
  profileId: message.sender_id,
  flair: true,
});
const ready = (ids: string[] = []): BlockState => ({
  status: "ready",
  ids: new Set(ids),
  unblocked: new Set(),
  cleared: new Set(),
});
const input = (blockState: BlockState = ready()) => ({
  authorOf,
  blockState,
  viewerId: VIEWER,
});

function message(over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "c1",
    sender_id: "other",
    content: "meet at 9",
    kind: "text",
    is_deleted: false,
    mentions: [],
    reactions: {},
    created_at: "2026-12-10T10:00:00Z",
    _status: "confirmed",
    ...over,
  } as ChatMessage;
}

describe("a reply's quote (#8205)", () => {
  it("names the author, in their colour, and quotes their words", () => {
    expect(replyQuote(message(), input())).toEqual({
      author: { name: "Maya Kim", src: null, tint, roleColor: "#f0739a" },
      text: "meet at 9",
      quiet: false,
      opens: true,
    });
  });

  it("names a deleted message's author and says it's gone, with nowhere to go", () => {
    const quote = replyQuote(message({ is_deleted: true }), input());
    expect(quote.author?.name).toBe("Maya Kim");
    expect(quote.text).toBe(DELETED_MESSAGE_PLACEHOLDER);
    expect(quote).toMatchObject({ quiet: true, opens: false });
  });

  it("never names or quotes a blocked member", () => {
    const quote = replyQuote(
      message({ sender_id: BLOCKED }),
      input(ready([BLOCKED])),
    );
    expect(quote).toEqual({
      author: null,
      text: TOMBSTONE_TEXT,
      quiet: true,
      opens: false,
    });
  });

  it("holds the words and the name back while the block list can't be read", () => {
    const quote = replyQuote(
      message(),
      input({ ...ready(), status: "unavailable" }),
    );
    expect(quote.author).toBeNull();
    expect(quote.text).toBe(HELD_QUOTE_TEXT);
  });

  it("calls a message further back the earlier message, which a press reads back for", () => {
    expect(replyQuote(null, input())).toEqual({
      author: null,
      text: MESSAGE_WORDS.earlierMessage,
      quiet: true,
      opens: true,
    });
  });

  it("matches the states both apps' row specs draw", () => {
    const byName = Object.fromEntries(
      REPLY_QUOTE_STATES.map((state) => [state.name, state]),
    );
    expect(replyQuote(null, input())).toEqual(byName.earlier?.quote);
    for (const state of REPLY_QUOTE_STATES) {
      expect(state.quote.quiet).toBe(state.quiet);
      expect(state.quote.opens).toBe(state.opens);
      expect(state.quote.author?.name ?? null).toBe(state.shows.name);
    }
  });
});

describe("useReplyQuotes", () => {
  it("hands each row the same quote until its facts change", () => {
    const parent = message({ id: "p1" });
    const { result, rerender } = renderHook(
      ({ messages }) => {
        const quotes = useReplyQuotes({
          messages,
          blockState: ready(),
          viewerId: VIEWER,
          authorOf,
        });
        return useReplyQuote(quotes, "p1");
      },
      { initialProps: { messages: [parent] as readonly ChatMessage[] } },
    );
    const first = result.current;
    expect(first?.text).toBe("meet at 9");
    act(() => rerender({ messages: [parent, message({ id: "m2" })] }));
    expect(result.current).toBe(first);
    act(() =>
      rerender({ messages: [message({ id: "p1", content: "meet at 10" })] }),
    );
    expect(result.current?.text).toBe("meet at 10");
  });

  it('draws a row that mounts with its parent from that list, never "Earlier message" first', () => {
    // What each row drew on each of its renders.
    const drawn: string[] = [];
    function Row({ quotes }: { quotes: ReplyQuotes }) {
      drawn.push(useReplyQuote(quotes, "p1")?.text ?? "none");
      return null;
    }
    function List({ messages }: { messages: readonly ChatMessage[] }) {
      const quotes = useReplyQuotes<string>({
        messages,
        blockState: ready(),
        viewerId: VIEWER,
        authorOf,
      });
      // The reply's row arrives in the same page as the message it answers.
      return messages.length > 0 ? <Row quotes={quotes} /> : null;
    }
    const { rerender } = render(<List messages={[]} />);
    act(() =>
      rerender(
        <List messages={[message({ id: "p1" }), message({ id: "r1" })]} />,
      ),
    );
    expect(drawn).toEqual(["meet at 9"]);
  });

  it("gives a row that answers nothing no quote", () => {
    const { result } = renderHook(() => {
      const quotes = useReplyQuotes({
        messages: [],
        blockState: ready(),
        viewerId: VIEWER,
        authorOf,
      });
      return useReplyQuote(quotes, null);
    });
    expect(result.current).toBeNull();
  });
});
