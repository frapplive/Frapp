import { describe, expect, it } from "vitest";
import type { BlockState } from "@repo/chat-core/blocks";
import { HELD_QUOTE_TEXT, TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import type { ChatMessage } from "@repo/chat-core/types";
import { forwardedFacts, replyQuote, threadTitle } from "./chat-row-facts";

const VIEWER = "viewer";
const BLOCKED = "blocked-member";
const names: Record<string, string> = {
  [BLOCKED]: "Sam Whitlock",
  other: "Maya Kim",
};
const nameFor = (id: string) => names[id] ?? null;
const ready = (ids: string[] = []): BlockState => ({
  status: "ready",
  ids: new Set(ids),
  unblocked: new Set(),
  cleared: new Set(),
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

describe("a reply's quote (#7590)", () => {
  it("quotes the words of a message the viewer can read", () => {
    expect(replyQuote(message(), nameFor, ready(), VIEWER)).toEqual({
      name: "Maya Kim",
      text: "meet at 9",
    });
  });

  it("never quotes a blocked member's words", () => {
    const quote = replyQuote(
      message({ sender_id: BLOCKED }),
      nameFor,
      ready([BLOCKED]),
      VIEWER,
    );
    expect(quote.text).toBe(TOMBSTONE_TEXT);
  });

  it("holds the words back while the block list can't be read", () => {
    const quote = replyQuote(
      message(),
      nameFor,
      { ...ready(), status: "unavailable" },
      VIEWER,
    );
    expect(quote.text).toBe(HELD_QUOTE_TEXT);
  });
});

describe("a forwarded copy's facts (#4864)", () => {
  const copy = {
    message_id: "orig",
    channel_id: "c-social",
    sender_id: "other",
    author_name: null,
    content: "Formal tickets are live",
    gif: null,
    attachment_count: 0,
    created_at: "2026-12-09T10:00:00Z",
    deleted: false,
    sender_blocked: false,
  };
  const input = (channels: unknown) => ({
    nameFor,
    blockState: ready(),
    viewerId: VIEWER,
    channels,
  });

  it("names the author, and a channel the viewer's own list holds", () => {
    expect(
      forwardedFacts(
        message({ forwarded_from: copy } as Partial<ChatMessage>),
        input([{ id: "c-social", name: "social", type: "TEXT" }]),
      ),
    ).toEqual({ hidden: null, author: "Maya Kim", channel: "social" });
  });

  it("never names a direct conversation or a channel the viewer can't see", () => {
    const row = message({ forwarded_from: copy } as Partial<ChatMessage>);
    expect(
      forwardedFacts(row, input([{ id: "c-social", name: "dm", type: "DM" }]))
        ?.channel,
    ).toBeNull();
    expect(forwardedFacts(row, input([]))?.channel).toBeNull();
  });

  it("has none for a message that isn't a copy", () => {
    expect(forwardedFacts(message(), input([]))).toBeNull();
  });
});

/** A thread is titled by its first message's first line (#7602). */
describe("threadTitle", () => {
  it("is the first line that says anything, flattened as a quote is", () => {
    expect(
      threadTitle(
        message({ content: "\n**Ices** for Saturday\nlmk how many" }),
        ready(),
        VIEWER,
      ),
    ).toBe("Ices for Saturday");
  });

  it("reads past a code fence or bold that runs over a line break", () => {
    expect(
      threadTitle(
        message({ content: "```\nnpm run dev\n```" }),
        ready(),
        VIEWER,
      ),
    ).toBe("npm run dev");
    expect(
      threadTitle(
        message({ content: "**Rides\nlist** for Friday" }),
        ready(),
        VIEWER,
      ),
    ).not.toContain("*");
  });

  it("cuts a long first line, which also names the header's buttons", () => {
    const title = threadTitle(
      message({ content: "word ".repeat(60) }),
      ready(),
      VIEWER,
    );
    expect(title).toHaveLength(80);
    expect(title?.endsWith("…")).toBe(true);
  });

  it("names what a message without words holds", () => {
    expect(
      threadTitle(
        message({ content: "", attachment_count: 2 } as Partial<ChatMessage>),
        ready(),
        VIEWER,
      ),
    ).toBe("2 attachments");
  });

  it("is none for a message that isn't there, was deleted, or the block list hides", () => {
    expect(threadTitle(null, ready(), VIEWER)).toBeNull();
    expect(
      threadTitle(message({ is_deleted: true }), ready(), VIEWER),
    ).toBeNull();
    expect(
      threadTitle(message({ sender_id: BLOCKED }), ready([BLOCKED]), VIEWER),
    ).toBeNull();
  });
});
