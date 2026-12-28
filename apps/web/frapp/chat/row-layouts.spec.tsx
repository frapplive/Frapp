import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TOMBSTONE_STALE_TEXT,
  TOMBSTONE_TEXT,
} from "@repo/chat-core/block-copy";
import { CHAT_DENSITIES } from "@repo/chat-core/density";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatTimestampFull } from "@repo/formatting";
import { REPLY_QUOTE_STATES } from "@repo/hooks/reply-quote-states";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { pointAtRows } from "@/tests/message-rows";
import { MessageRow, type RowKit } from "./message-row";
import { chipsRideBubble } from "./row-bubbles";
import { drawsNothing } from "@repo/chat-core/message-marks";

/**
 * What a row hands its layouts and its parts (#8965). The parts are stubbed:
 * their own specs say what each one draws.
 */
const given = vi.hoisted(() => ({
  files: null as { onReply?: () => void } | null,
  hint: null as { stale: boolean } | null,
  anchor: null as { from: number; to: number } | null,
}));
vi.mock("./message-card", () => ({ MessageCard: () => <div>the card</div> }));
vi.mock("./message-files", () => ({
  MessageAttachments: (props: { onReply?: () => void }) => {
    given.files = props;
    return null;
  },
}));
vi.mock("./chat-hint-line", () => ({
  ChatHintLine: (props: { stale: boolean }) => {
    given.hint = props;
    return null;
  },
}));
vi.mock("./forwarded-card", () => ({
  ForwardedCard: () => <div>the forwarded card</div>,
}));
vi.mock("@repo/ui/web/reply-quote", () => ({
  ReplyBubble: () => null,
  ReplyLine: (props: { from: number; to: number }) => {
    given.anchor = props;
    return null;
  },
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMessageAttachments: () => ({ data: undefined }),
  useAutoplayGifs: () => true,
}));
vi.mock("@repo/hooks/mention-chips", () => ({
  useMentionChips: () => () => true,
}));

const THUMBS = String.fromCodePoint(0x1f44d);

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "general",
    sender_id: "member-2",
    content: "practice moved to 7",
    kind: "text",
    payload: null,
    reply_to_id: null,
    is_pinned: false,
    edited_at: null,
    is_deleted: false,
    created_at: "2026-12-03T10:00:00Z",
    attachment_count: 0,
    mentions: [],
    reactions: {},
    actions: [],
    _status: "confirmed",
    ...overrides,
  } as ChatMessage;
}

const noted = (overrides: Partial<ChatMessage> = {}) =>
  message({
    kind: "poll",
    content: "Vote by Friday",
    payload: {
      question: "Formal venue?",
      options: [
        { id: "a", label: "The Hall" },
        { id: "b", label: "The Lodge" },
      ],
      closes_at: null,
      content_is_label: false,
    },
    ...overrides,
  } as Partial<ChatMessage>);

function draw(
  entry: ChatMessage,
  overrides: Partial<RowKit> = {},
  props: Partial<ComponentProps<typeof MessageRow>> = {},
): HTMLElement {
  const kit: RowKit = {
    viewerId: "viewer-1",
    authorOf: () => ({ name: "Jordan Hale", src: null, tint: null }),
    openProfile: null,
    mentionedIn: () => null,
    forwardOf: () => null,
    nameOf: () => "Jordan Hale",
    reactionsOf: (from) => from.reactions,
    menuOf: () => [
      { label: "Copy text", icon: "copy" as const, onSelect: vi.fn() },
    ],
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
    ...overrides,
  };
  render(
    <div role="list">
      <MessageRow
        message={entry}
        startsRun
        tombstone={false}
        kit={kit}
        {...props}
      />
    </div>,
  );
  pointAtRows();
  return document.querySelector<HTMLElement>("[data-message-id]")!;
}

const toolbarOf = (row: HTMLElement) =>
  row.querySelector<HTMLElement>(".fr\\:shadow-bar")!;

beforeEach(() => {
  given.files = null;
  given.hint = null;
  given.anchor = null;
});
afterEach(cleanup);

function reacted(): ChatMessage {
  return message({ reactions: { [`reaction:${THUMBS}`]: ["member-3"] } });
}

const CAT = {
  provider: "klipy",
  id: "g1",
  url: "https://static.klipy.com/cat.gif",
  width: 200,
  height: 200,
  title: "Cat",
} as ChatMessage["gif"];

it.each([
  ["", "Poll"],
  ["This poll has closed.", "This poll has closed."],
])("says a card it can't read in one quiet line: %j", (content, says) => {
  draw(message({ kind: "poll", content, payload: null }));
  const words = document.querySelector(".ui-message-words-words--ink-quiet");
  expect(words?.textContent).toBe(says);
});

it("draws no bubble for marks alone, and dims a GIF still sending", () => {
  draw(message({ content: "---", gif: CAT, _status: "pending" }), {
    density: "bubbles",
  });
  expect(document.querySelector(".ui-bubble-frame")).toBeNull();
  expect(
    document.querySelector(".ui-message-files-photo--state-sending"),
  ).not.toBeNull();
});

describe("chipsRideBubble (#8029)", () => {
  const offers = { albumOffer: false, agendaOffer: false };
  const rides = (
    overrides: Partial<ChatMessage>,
    offered: Partial<typeof offers> = {},
  ) => {
    const sent = message(overrides);
    return chipsRideBubble(
      {
        message: sent,
        card: null,
        drawsWords: sent.is_deleted || !drawsNothing(sent.content),
      },
      { ...offers, ...offered },
    );
  };

  it("rides a bubble of words alone, and of a deleted message", () => {
    expect(rides({})).toBe(true);
    expect(rides({ is_deleted: true, content: "" })).toBe(true);
  });

  it.each([
    ["no words", { content: " " }, {}],
    ["a forwarded copy", { forwarded_from: {} }, {}],
    ["files", { attachment_count: 1 }, {}],
    ["a link's card", { link_preview: {} }, {}],
    ["a GIF", { gif: {} }, {}],
    ["an album offer", {}, { albumOffer: true }],
    ["an agenda offer", {}, { agendaOffer: true }],
  ])("sits below %s", (_, overrides, offered) => {
    expect(rides(overrides as Partial<ChatMessage>, offered)).toBe(false);
  });

  it("sits below a card", () => {
    const card = { kind: "announcement", payload: { body: "x" } } as const;
    const noted = { message: message(), card, drawsWords: true };
    expect(chipsRideBubble(noted, offers)).toBe(false);
  });

  it("rides where the only chips came over with an import", () => {
    draw(
      message({
        kind: "imported",
        payload: {
          source: "discord",
          reactions: [{ emoji: THUMBS, name: null, count: 4 }],
        },
      } as Partial<ChatMessage>),
      { density: "bubbles" },
    );
    expect(document.querySelector(".ui-reaction-chip-row")).toHaveClass(
      "ui-reaction-chip-row--at-bubble",
    );
  });
});

describe("the toolbar", () => {
  it("stays, with its row lit, while its own picker is open", async () => {
    const user = userEvent.setup();
    const row = draw(message());
    expect(toolbarOf(row)).toHaveClass("fr:hidden");
    await user.click(
      within(toolbarOf(row)).getByRole("button", {
        name: MESSAGE_MENU_WORDS.react,
      }),
    );
    expect(toolbarOf(row)).not.toHaveClass("fr:hidden");
    expect(row).toHaveClass("ui-message-frame-row--fill-held");
  });

  it('stays, with its row lit, while its "..." menu is open', async () => {
    const user = userEvent.setup();
    const row = draw(message());
    await user.click(
      within(toolbarOf(row)).getByRole("button", {
        name: MESSAGE_MENU_WORDS.menuLabel,
      }),
    );
    expect(toolbarOf(row)).not.toHaveClass("fr:hidden");
    expect(row).toHaveClass("ui-message-frame-row--fill-held");
  });

  it('has no "..." on a message with no menu', () => {
    const row = draw(message(), { viewerId: null });
    expect(
      within(toolbarOf(row)).queryByRole("button", {
        name: MESSAGE_MENU_WORDS.menuLabel,
      }),
    ).toBeNull();
  });
});

describe("a blocked member's message", () => {
  it("says whether they are still blocked", () => {
    draw(message(), {}, { tombstone: true });
    expect(screen.getByRole("listitem")).toHaveTextContent(TOMBSTONE_TEXT);
    cleanup();
    draw(message(), {}, { tombstone: true, stale: true });
    expect(screen.getByRole("listitem")).toHaveTextContent(
      TOMBSTONE_STALE_TEXT,
    );
  });
});

describe("a message's day", () => {
  afterEach(() => vi.useRealTimers());

  it("moves on when the day turns, with nothing else redrawing the row", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 3, 23, 59, 30) });
    const at = new Date(2026, 11, 3, 14, 0).toISOString();
    const row = draw(message({ created_at: at }));
    expect(row).not.toHaveTextContent("Yesterday");
    act(() => vi.advanceTimersByTime(60_000));
    expect(row).toHaveTextContent("Yesterday at 2:00 PM");
  });
});

describe("a card's note", () => {
  it.each(["cozy", "compact"] as const)(
    "is dimmed while sending, and says Edited, in %s",
    (density) => {
      const noteOf = () =>
        screen.getByText("Vote by Friday").closest(".ui-message-words-words");
      draw(noted({ _status: "pending" }), { density });
      expect(noteOf()).toHaveClass("ui-message-words-words--state-sending");
      cleanup();
      draw(noted({ edited_at: "2026-12-03T11:00:00Z" }), { density });
      expect(noteOf()).not.toHaveClass("ui-message-words-words--state-sending");
      expect(noteOf()).toHaveTextContent("Edited");
      expect(screen.getByText("the card")).toBeInTheDocument();
    },
  );
});

describe.each(CHAT_DENSITIES)("in %s", (density) => {
  it("opens the member an @name names", () => {
    const openProfile = vi.fn();
    draw(message({ content: "ask @sam first", mentions: ["member-7"] }), {
      density,
      openProfile,
      mentionedIn: (_, handle) => (handle === "@sam" ? "member-7" : null),
    });
    fireEvent.click(screen.getByRole("button", { name: "@sam" }));
    expect(openProfile).toHaveBeenCalledWith("member-7", expect.anything());
  });

  it("draws a forwarded copy's card from its facts", () => {
    draw(
      message({
        forwarded_from: { content: "orig" },
      } as Partial<ChatMessage>),
      {
        density,
        forwardOf: () => ({ hidden: null, author: "Maya Kim", channel: "x" }),
      },
    );
    expect(screen.getByText("the forwarded card")).toBeInTheDocument();
  });

  it("offers Reply on a photo only where the member can reply", () => {
    draw(message({ attachment_count: 1 }), { density });
    expect(given.files?.onReply).toBeTypeOf("function");
    cleanup();
    draw(message({ attachment_count: 1 }), { density, canReply: false });
    expect(given.files?.onReply).toBeUndefined();
  });

  it("tells the hint its message has changed since", () => {
    const mine = { sender_id: "viewer-1" };
    draw(message(mine), { density }, { hints: true });
    expect(given.hint?.stale).toBe(false);
    draw(
      message({ ...mine, edited_at: "2026-12-03T11:00:00Z" }),
      { density },
      { hints: true },
    );
    expect(given.hint?.stale).toBe(true);
  });
});

it("draws a reply's line from the face in Cozy, and from the words' edge in Compact", () => {
  const quote = REPLY_QUOTE_STATES[0]!.quote;
  const quotes = { get: () => quote, subscribe: () => () => undefined };
  const anchors = (["cozy", "compact"] as const).map((density) => {
    draw(message({ reply_to_id: "m0" }), { density, quotes });
    cleanup();
    return given.anchor!;
  });
  expect(anchors[0]!.from).toBeLessThan(anchors[0]!.to);
  expect(anchors[1]!.from).toBeGreaterThan(anchors[0]!.to);
  expect(anchors[1]!.to).toBeGreaterThan(anchors[1]!.from);
});

it("tops a Cozy run with its face, and foots a Bubbles stack with it", () => {
  const leadOf = (density: "cozy" | "bubbles") => {
    const lead = draw(message(), { density }).querySelector(".ui-face-frame")!
      .parentElement!.parentElement!;
    cleanup();
    return lead;
  };
  for (const density of ["cozy", "bubbles"] as const)
    expect(leadOf(density)).toHaveClass(
      "ui-message-frame-lead",
      `ui-message-frame-lead--density-${density}`,
    );
});

it("starts a Compact run closer than a Cozy one, with the name a step above the words", () => {
  expect(draw(message())).toHaveClass("ui-message-frame-row--space-roomy");
  cleanup();
  const row = draw(message(), { density: "compact" });
  expect(row).toHaveClass("ui-message-frame-row--space-compact");
  expect(
    screen.getByText("Jordan Hale").closest(".ui-byline-name"),
  ).toHaveClass("ui-byline-name--place-lead");
});

it.each(["cozy", "compact"] as const)(
  "says the full time over the short one in %s",
  async (density) => {
    const user = userEvent.setup();
    const row = draw(message(), { density });
    await user.hover(row.querySelector("time")!);
    expect(
      await screen.findByRole("tooltip", {
        name: formatTimestampFull("2026-12-03T10:00:00Z")!,
      }),
    ).toBeInTheDocument();
  },
);

it("sits a message's reactions where its layout puts them", () => {
  draw(reacted(), { density: "bubbles" });
  expect(document.querySelector(".ui-reaction-chip-row")).toHaveClass(
    "ui-reaction-chip-row--at-bubble",
  );
  cleanup();
  draw(reacted(), { density: "cozy" });
  expect(document.querySelector(".ui-reaction-chip-row")).not.toHaveClass(
    "ui-reaction-chip-row--at-bubble",
  );
});
