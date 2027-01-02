import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import userEvent from "@testing-library/user-event";
import { VirtuosoMockContext } from "react-virtuoso";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FREQUENT_EMOJI_STORAGE_KEY } from "@repo/chat-core/emoji-frequent";
import { QUICK_REACTIONS } from "@repo/chat-core/emoji-recent";
import {
  HOLLY_SPRIG,
  menorahGlyph,
  type FlairGlyph,
} from "@repo/chat-core/holiday-flair";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  AGENDA_OFFER_MINUTES,
  type ChannelMeetingEvent,
} from "@repo/hooks/channel-meeting";
import { resetChatHintsForTest, seedChatHintForTest } from "@repo/hooks";
import { REPLY_QUOTE_STATES } from "@repo/hooks/reply-quote-states";
import type { ReplyQuote, ReplyQuotes } from "@repo/hooks/reply-quotes";
import {
  CHAT_PICKER_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  NEW_SHARED_GROUP_REFUSED,
} from "@repo/validation";
import * as posthog from "@repo/observability/identified-posthog";
import type { MenuEntry } from "@repo/ui/web/menu";
import { resetEmojiChoicesForTests } from "./emoji-choices";
import { MessageRow, type RowKit } from "./message-row";
import { pointAtRows } from "@/tests/message-rows";
import { emojiSources, notoPath } from "@/tests/emoji";

/**
 * The toolbar's quick reactions (#6735, direction A): the member's own most
 * used emoji, else the four defaults, one press each.
 */
// A message's files, as its row reads them for Download (#7567).
const files = vi.hoisted(() => ({
  read: vi.fn<
    (
      channel: string,
      message: string,
      enabled: boolean,
    ) => { data: unknown[] | undefined }
  >(() => ({ data: undefined })),
  /** The photo tiles the row's files draw, by id. */
  tiles: [] as string[],
  /** Whether the row told its files the message is on the server. */
  confirmed: null as boolean | null,
}));
vi.mock("./message-files", () => ({
  MessageAttachments: ({ confirmed }: { confirmed: boolean }) => {
    files.confirmed = confirmed;
    return files.tiles.map((id) => (
      <button
        key={id}
        type="button"
        {...{ [id.endsWith(".pdf") ? "data-file-row" : "data-photo-tile"]: id }}
      >
        <span>{id}</span>
      </button>
    ));
  },
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMessageAttachments: (channel: string, message: string, enabled: boolean) =>
    files.read(channel, message, enabled),
  useLinkPreviewImage: () => ({
    data: "https://cdn.test/preview.png",
    isPending: false,
  }),
}));
// The hint's own actions are covered in `chat-hint-line.spec.tsx`.
vi.mock("@repo/hooks/chat-hints", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chat-hints")>()),
  useDismissChatHint: () => () => undefined,
  useOpenChatHint: () => () => undefined,
}));

// Who the server resolved a message's `@` words to: here, whoever it names.
vi.mock("@repo/hooks/mention-chips", () => ({
  useMentionChips: (entry: ChatMessage) => () =>
    (entry.mentions ?? []).length > 0,
}));

const VIEWER = "viewer-1";
const PARTY = String.fromCodePoint(0x1f389);
const THUMBS = String.fromCodePoint(0x1f44d);

beforeEach(() => {
  localStorage.clear();
  resetEmojiChoicesForTests();
});
afterEach(cleanup);

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "general",
    sender_id: "member-2",
    author_name: null,
    author_avatar_path: null,
    author_external_id: null,
    content: "practice moved to 7",
    kind: "text",
    payload: null,
    reply_to_id: null,
    is_pinned: false,
    pinned_at: null,
    edited_at: null,
    is_deleted: false,
    created_at: "2026-12-03T10:00:00Z",
    client_message_id: "client-m1",
    attachment_count: 0,
    mentions: [],
    reactions: {},
    actions: [],
    _status: "confirmed",
    ...overrides,
  } as ChatMessage;
}

/** One quote for every reply the rows draw (`useReplyQuotes`' store). */
function quotesOf(quote: ReplyQuote): ReplyQuotes {
  return { get: () => quote, subscribe: () => () => undefined };
}

function draw(
  entry: ChatMessage,
  overrides: Partial<RowKit> = {},
  rowProps: Partial<
    Pick<
      ComponentProps<typeof MessageRow>,
      | "receipt"
      | "albumOffer"
      | "agendaPending"
      | "hints"
      | "startsRun"
      | "endsRun"
    >
  > = {},
  { pointed = true }: { pointed?: boolean } = {},
) {
  const toggleReaction = vi.fn();
  const kit: RowKit = {
    viewerId: VIEWER,
    authorOf: () => ({ name: "Jordan Hale", src: null, tint: null }),
    openProfile: null,
    mentionedIn: () => null,
    forwardOf: () => null,
    nameOf: () => "Jordan Hale",
    reactionsOf: (message) => message.reactions,
    menuOf: () => [],
    canReply: true,
    startReply: vi.fn(),
    toggleReaction,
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
  const tree = (message: ChatMessage) => (
    <VirtuosoMockContext.Provider
      value={{ viewportHeight: 288, itemHeight: 32 }}
    >
      <div role="list">
        <MessageRow
          message={message}
          startsRun
          tombstone={false}
          kit={kit}
          {...rowProps}
        />
      </div>
    </VirtuosoMockContext.Provider>
  );
  const { rerender } = render(tree(entry));
  if (pointed) pointAtRows();
  return {
    toggleReaction,
    /** The same row, as the message now is. */
    become: (next: ChatMessage) => rerender(tree(next)),
  };
}

function quickButtons(): string[] {
  return screen
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? "")
    .filter((label) => label.startsWith("React with "));
}

describe("the hint under the viewer's own message (#7870)", () => {
  const hint = {
    status: "on_calendar" as const,
    event: {
      id: "e1",
      name: "Cabinet Meeting",
      start_time: "2026-12-20T21:00:00Z",
      end_time: "2026-12-20T22:00:00Z",
    },
  };
  afterEach(() => resetChatHintsForTest());

  it("draws on the viewer's own row in the channel's timeline", () => {
    seedChatHintForTest("m1", hint);
    draw(message({ sender_id: VIEWER }), {}, { hints: true });
    expect(document.querySelector(".ui-message-line-row")).toHaveTextContent(
      "Cabinet Meeting is on the calendar",
    );
  });

  it("draws on no one else's row, and not where hints are off", () => {
    seedChatHintForTest("m1", hint);
    draw(message({ sender_id: "member-2" }), {}, { hints: true });
    expect(document.querySelector(".ui-message-line-row")).toBeNull();
    cleanup();
    draw(message({ sender_id: VIEWER }));
    expect(document.querySelector(".ui-message-line-row")).toBeNull();
  });
});

describe("an imported message's reactions (#7870)", () => {
  it("draws the archive's totals as chips nobody can press", () => {
    draw(
      message({
        kind: "imported",
        payload: {
          source: "discord",
          reactions: [
            { emoji: PARTY, name: null, count: 4 },
            { emoji: "pepe_laugh", name: "pepe_laugh", count: 2 },
          ],
        },
      }),
    );
    const chips = document.querySelectorAll("span.ui-reaction-chip-chip");
    expect(chips).toHaveLength(2);
    expect(chips[0]).toHaveAttribute(
      "aria-label",
      MESSAGE_WORDS.importedReaction(4, PARTY),
    );
    expect(chips[1]).toHaveTextContent(":pepe_laugh:2");
    expect(chips[0]!.closest("button")).toBeNull();
  });

  it("draws none for a message that wasn't imported", () => {
    draw(message({ payload: { reactions: [{ emoji: PARTY, count: 3 }] } }));
    expect(
      document.querySelectorAll("span.ui-reaction-chip-chip"),
    ).toHaveLength(0);
  });
});

describe("the toolbar (#7607)", () => {
  const openProfile = vi.fn();

  it("draws no button until the row is pointed at", () => {
    draw(message(), {}, {}, { pointed: false });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    pointAtRows();
    expect(quickButtons()).toHaveLength(QUICK_REACTIONS.length);
  });

  it("draws nothing over a row that can't be answered, reacted to or acted on", () => {
    draw(message(), { canReply: false, canReact: false });
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("draws them for the keyboard too, once the focus is in the row", async () => {
    const authorOf = () => ({
      name: "Jordan Hale",
      src: null,
      tint: null,
      profileId: "member-2",
    });
    draw(message(), { openProfile, authorOf }, {}, { pointed: false });
    expect(screen.queryByRole("button", { name: /^React with/ })).toBeNull();
    await userEvent.tab();
    expect(quickButtons()).toHaveLength(QUICK_REACTIONS.length);
  });
});

describe("the toolbar's quick reactions", () => {
  it("are the four defaults for a new member", () => {
    draw(message());
    expect(quickButtons()).toEqual(
      QUICK_REACTIONS.map((emoji) => CHAT_PICKER_WORDS.reactWith(emoji)),
    );
  });

  it("are the member's own most used, topped up from the defaults", () => {
    localStorage.setItem(
      FREQUENT_EMOJI_STORAGE_KEY,
      JSON.stringify([[PARTY, 4, Date.now()]]),
    );
    draw(message());
    expect(quickButtons()).toEqual(
      [PARTY, ...QUICK_REACTIONS.slice(0, 3)].map((emoji) =>
        CHAT_PICKER_WORDS.reactWith(emoji),
      ),
    );
  });

  it("react in one press, and count toward the member's own", async () => {
    const { toggleReaction } = draw(message());
    await userEvent.click(
      screen.getByRole("button", { name: CHAT_PICKER_WORDS.reactWith(THUMBS) }),
    );
    expect(toggleReaction).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
      THUMBS,
    );
    expect(localStorage.getItem(FREQUENT_EMOJI_STORAGE_KEY)).toContain(THUMBS);
  });

  it("take the member's own back without counting it as a use", async () => {
    const { toggleReaction } = draw(
      message({ reactions: { [`reaction:${THUMBS}`]: [VIEWER] } }),
    );
    const toolbar = screen
      .getAllByRole("button", { name: CHAT_PICKER_WORDS.reactWith(THUMBS) })
      .at(-1)!;
    await userEvent.click(toolbar);
    expect(toggleReaction).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
      THUMBS,
    );
    expect(localStorage.getItem(FREQUENT_EMOJI_STORAGE_KEY)).toBeNull();
  });

  it("draw Noto's image of each emoji", () => {
    draw(message());
    const button = screen.getByRole("button", {
      name: CHAT_PICKER_WORDS.reactWith(THUMBS),
    });
    expect(
      within(button).getByRole("presentation", { hidden: true }),
    ).toBeTruthy();
    expect(button.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f44d.png",
    );
  });

  it("send a picker's pick in the spelling the chip already uses", async () => {
    // The catalogue spells thumbs up with U+FE0F; the chip has it without.
    const { toggleReaction } = draw(
      message({ reactions: { [`reaction:${THUMBS}`]: ["member-3"] } }),
    );
    await userEvent.click(
      screen.getAllByRole("button", { name: "Add a reaction" })[0]!,
    );
    await userEvent.type(
      await screen.findByPlaceholderText(CHAT_PICKER_WORDS.searchEmoji),
      "thumbs up{Enter}",
    );
    expect(toggleReaction).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
      THUMBS,
    );
    expect(localStorage.getItem(FREQUENT_EMOJI_STORAGE_KEY)).toContain(THUMBS);
  });

  it("don't count a picker's pick that takes the member's own back", async () => {
    const { toggleReaction } = draw(
      message({ reactions: { [`reaction:${THUMBS}`]: [VIEWER] } }),
    );
    await userEvent.click(
      screen.getAllByRole("button", { name: "Add a reaction" })[0]!,
    );
    await userEvent.type(
      await screen.findByPlaceholderText(CHAT_PICKER_WORDS.searchEmoji),
      "thumbs up{Enter}",
    );
    expect(toggleReaction).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
      THUMBS,
    );
    expect(localStorage.getItem(FREQUENT_EMOJI_STORAGE_KEY)).toBeNull();
  });

  it("hold still after a press, so a quick second click lands on the same emoji", async () => {
    const { toggleReaction } = draw(message());
    const fire = String.fromCodePoint(0x1f525);
    const name = CHAT_PICKER_WORDS.reactWith(fire);
    const before = quickButtons();
    await userEvent.click(screen.getByRole("button", { name }));
    // Fire now ranks first, but the row hasn't moved under the pointer.
    expect(quickButtons()).toEqual(before);
    await userEvent.click(screen.getByRole("button", { name }));
    expect(toggleReaction).toHaveBeenNthCalledWith(2, expect.anything(), fire);
  });
});

describe("emoji in people's names (#6796)", () => {
  const SAM = `Sam ${String.fromCodePoint(0x1f3c8)}`;

  it("draw the author's name over a run in Noto, keeping the characters", () => {
    draw(message(), {
      authorOf: () => ({ name: SAM, src: null, tint: null }),
    });
    const name = screen.getByText(/^Sam/, {
      selector: '[data-slot="author-name"]',
    });
    expect(name).toHaveTextContent(SAM);
    expect(emojiSources(name)).toEqual([notoPath("🏈")]);
  });

  it("draw the name in a reply's quote line in Noto", () => {
    draw(message({ reply_to_id: "m0" }), {
      quotes: quotesOf({
        author: { name: SAM, src: null, tint: null, roleColor: null },
        text: "see you there",
        quiet: false,
        opens: true,
      }),
    });
    const quote = screen.getByRole("button", { name: /see you there/ });
    expect(quote).toHaveTextContent(SAM);
    expect(emojiSources(quote)).toEqual([notoPath("🏈")]);
  });
});

describe("a reaction chip", () => {
  it("names who reacted, You first, on keyboard focus (#6627)", async () => {
    draw(
      message({
        reactions: { [`reaction:${THUMBS}`]: ["member-3", VIEWER] },
      }),
      { nameOf: (id) => (id === "member-3" ? "Alex Brandt" : id) },
    );
    const chip = screen.getByRole("button", { name: /reacted with/ });
    chip.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      `Reacted with ${THUMBS} by You and Alex Brandt`,
    );
  });

  it("counts and names only what the block list leaves (#2632)", () => {
    draw(
      message({
        reactions: { [`reaction:${THUMBS}`]: ["blocked", "member-3"] },
      }),
      {
        reactionsOf: (entry) => ({
          [`reaction:${THUMBS}`]: (
            entry.reactions[`reaction:${THUMBS}`] ?? []
          ).filter((id) => id !== "blocked"),
        }),
      },
    );
    expect(
      screen.getByRole("button", { name: `1 reacted with ${THUMBS}` }),
    ).toBeInTheDocument();
  });
});

describe("what every layout keeps", () => {
  const card = (overrides: Partial<ChatMessage> = {}) =>
    message({
      kind: "announcement",
      content: "Chapter is moved to Monday.",
      payload: { body: "Chapter is moved to Monday." },
      ...overrides,
    } as Partial<ChatMessage>);
  const byline = () => document.querySelector<HTMLElement>(".ui-byline-row");
  const reactions = () =>
    document.querySelector<HTMLElement>(".ui-reaction-chip-row");
  const ON_BUBBLE = "ui-reaction-chip-row--at-bubble";

  it.each(["cozy", "compact"] as const)(
    "dims the words of a message still sending in %s, and not a sent one's",
    (density) => {
      const wordsOf = () =>
        screen
          .getByText("practice moved to 7")
          .closest(".ui-message-words-words");
      draw(message({ _status: "pending" }), { density });
      expect(wordsOf()).toHaveClass("ui-message-words-words--state-sending");
      cleanup();
      draw(message({ _status: "confirmed" }), { density });
      expect(wordsOf()).not.toHaveClass(
        "ui-message-words-words--state-sending",
      );
    },
  );

  it.each(["cozy", "compact", "bubbles"] as const)(
    "says once that a card is still sending in %s",
    (density) => {
      draw(card({ _status: "pending" }), { density });
      expect(screen.getAllByText(MESSAGE_WORDS.sending)).toHaveLength(1);
    },
  );

  it.each(["cozy", "bubbles"] as const)(
    "draws the name line only where a run starts in %s",
    (density) => {
      draw(message(), { density }, { startsRun: true });
      expect(byline()).not.toBeNull();
      cleanup();
      draw(message(), { density }, { startsRun: false });
      expect(byline()).toBeNull();
    },
  );

  it("sides the time over the viewer's own bubble, and no one else's", () => {
    draw(message({ sender_id: VIEWER }), { density: "bubbles" });
    expect(byline()).toHaveClass("ui-byline-row--side-own");
    cleanup();
    draw(message(), { density: "bubbles" });
    expect(byline()).not.toHaveClass("ui-byline-row--side-own");
  });

  it("tells its files whether the server has the message", () => {
    draw(message({ attachment_count: 1, _status: "pending" }));
    expect(files.confirmed).toBe(false);
    cleanup();
    draw(message({ attachment_count: 1 }));
    expect(files.confirmed).toBe(true);
  });

  it.each([VIEWER, "member-2"])(
    "sits its lines on the speaker's side: %s",
    (by) => {
      const thread = {
        reply_count: 2,
        last_reply_at: null,
        recent_sender_ids: [],
      };
      const openThread = vi.fn();
      const own = by === VIEWER;
      draw(message({ sender_id: by, thread, _status: "failed" }), {
        density: "bubbles",
        openThread,
      });
      const line = document.querySelector(".ui-message-line-row")!;
      const summary = document.querySelector(".ui-thread-summary-frame")!;
      expect(line.classList.contains("ui-message-line-row--side-own")).toBe(
        own,
      );
      expect(
        summary.classList.contains("ui-thread-summary-frame--side-own"),
      ).toBe(own);
    },
  );

  it("draws whether a direct message was read", () => {
    draw(message({ sender_id: VIEWER }), {}, { receipt: "read" });
    expect(screen.getByRole("img", { name: "Read" })).toBeInTheDocument();
    cleanup();
    draw(message({ sender_id: VIEWER }));
    expect(screen.queryByRole("img", { name: "Read" })).toBeNull();
  });

  it("sits reactions below a card in Bubbles, never over its corner", () => {
    draw(card({ reactions: { [`reaction:${THUMBS}`]: ["member-3"] } }), {
      density: "bubbles",
    });
    expect(reactions()).not.toBeNull();
    expect(reactions()).not.toHaveClass(ON_BUBBLE);
  });

  it("rides the bubble's corner with chips that are still coming", () => {
    draw(message(), { density: "bubbles", reactionsComing: () => 2 });
    expect(reactions()).toHaveClass(ON_BUBBLE);
  });

  it("holds the row and its toolbar while the picker after its reactions is open", async () => {
    const user = userEvent.setup();
    draw(message({ reactions: { [`reaction:${THUMBS}`]: ["member-3"] } }));
    const row = document.querySelector<HTMLElement>("[data-message-id]")!;
    const toolbar = () =>
      screen.getByRole("button", { name: MESSAGE_MENU_WORDS.reply })
        .parentElement!;
    expect(row).not.toHaveClass("ui-message-frame-row--fill-held");
    expect(toolbar()).toHaveClass("fr:hidden");
    await user.click(
      within(reactions()!).getByRole("button", {
        name: MESSAGE_MENU_WORDS.react,
      }),
    );
    expect(row).toHaveClass("ui-message-frame-row--fill-held");
    expect(row.querySelector(".fr\\:shadow-bar")).not.toHaveClass("fr:hidden");
  });
});

describe("reactions that wait for the block list (#7607)", () => {
  it("hold their chips' places, naming nothing", () => {
    draw(message({ reactions: { [`reaction:${THUMBS}`]: ["member-3"] } }), {
      reactionsOf: () => ({}),
      reactionsComing: () => 2,
      canReact: false,
    });
    const chips = document.querySelector(".ui-reaction-chip-row")!;
    expect(chips.children).toHaveLength(2);
    expect(chips).toHaveTextContent("");
    expect(screen.queryByRole("button", { name: /reacted with/ })).toBeNull();
  });
});

describe("a message whose files are still going up (#9543)", () => {
  const going = message({
    sender_id: VIEWER,
    content: "rides at six",
    attachment_count: 1,
    _status: "pending",
    _uploading: true,
  });
  const rows = () =>
    screen.getAllByRole("menuitem").map((row) => row.textContent);

  it("offers only the dots, whose menu copies its words or stops it", async () => {
    const discard = vi.fn();
    const user = userEvent.setup();
    draw(going, { discard, openThread: vi.fn() });
    const dots = screen.getByRole("button", {
      name: MESSAGE_MENU_WORDS.menuLabel,
    });
    expect(screen.getAllByRole("button")).toEqual([dots]);
    await user.click(dots);
    expect(rows()).toEqual([
      MESSAGE_MENU_WORDS.copyText,
      MESSAGE_MENU_WORDS.delete,
    ]);
    await user.click(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.copyText }),
    );
    expect(await navigator.clipboard.readText()).toBe("rides at six");

    await user.click(dots);
    await user.click(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.delete }),
    );
    expect(discard).toHaveBeenCalledExactlyOnceWith(going);
  });

  it("opens the same menu on a right click, with no words to copy where it has none", () => {
    draw({ ...going, content: "" });
    fireEvent.contextMenu(document.querySelector("[data-message-id]")!);
    expect(rows()).toEqual([MESSAGE_MENU_WORDS.delete]);
  });

  it("closes what was open once the files are in, and stays closed", async () => {
    const user = userEvent.setup();
    const { become } = draw(going);
    await user.click(
      screen.getByRole("button", { name: MESSAGE_MENU_WORDS.menuLabel }),
    );
    expect(rows()).toHaveLength(2);
    const up = { ...going, _uploading: undefined };
    become(up);
    expect(screen.queryByRole("menu")).toBeNull();
    become({ ...up, _status: "confirmed" });
    expect(screen.queryByRole("menu")).toBeNull();
    // Nothing holds the row as though its menu were open.
    expect(document.querySelector("[data-message-id]")).not.toHaveClass(
      "ui-message-frame-row--fill-held",
    );
  });

  it("has neither on a message that is only on its way", () => {
    draw(message({ sender_id: VIEWER, _status: "pending" }));
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent.contextMenu(document.querySelector("[data-message-id]")!);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("a message that didn't send", () => {
  it("offers Retry and Delete, under Not sent", () => {
    draw(message({ sender_id: VIEWER, _status: "failed", _error: "Offline" }));
    expect(screen.getByText(MESSAGE_WORDS.notSent)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: MESSAGE_WORDS.retry }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: MESSAGE_WORDS.discard }),
    ).toBeInTheDocument();
  });

  it("says why and never offers Retry when its module is off (#5448)", () => {
    const reason =
      "Polls are turned off for your chapter right now. An officer can turn them back on.";
    draw(
      message({
        sender_id: VIEWER,
        _status: "failed",
        _error: reason,
        _final: true,
      }),
    );
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: MESSAGE_WORDS.retry }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: MESSAGE_WORDS.discard }),
    ).toBeInTheDocument();
  });
});

describe("a message that never can be sent", () => {
  it("offers its words to copy in place of Retry", async () => {
    draw(
      message({
        sender_id: VIEWER,
        content: "want to split a venue?",
        _status: "failed",
        _error: NEW_SHARED_GROUP_REFUSED,
        _final: true,
      }),
    );
    expect(screen.getByText(NEW_SHARED_GROUP_REFUSED)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: MESSAGE_WORDS.retry }),
    ).toBeNull();
    const user = userEvent.setup();
    const captured = vi.spyOn(posthog, "captureUiEvent");
    await user.click(
      screen.getByRole("button", { name: MESSAGE_MENU_WORDS.copyText }),
    );
    expect(await navigator.clipboard.readText()).toBe("want to split a venue?");
    expect(captured).toHaveBeenCalledWith("copied", {
      target: "Copy unsent text",
      ok: true,
    });
    captured.mockRestore();
  });
});

describe("a command's row whose card won't come", () => {
  const REPLAY = {
    command: "points",
    clientMessageId: "cmid-1",
    channelId: "general",
  } as ChatMessage["_replay"];
  const LOST = "Couldn't confirm these points were recorded.";

  it("says the answer was lost and sends the same request again on Retry (#8592)", async () => {
    let answered = () => {};
    const replay = vi.fn(() => new Promise<void>((done) => (answered = done)));
    const row = message({
      sender_id: VIEWER,
      kind: "loading",
      _status: "unconfirmed",
      _error: LOST,
      _replay: REPLAY,
    });
    draw(row, { replay });
    expect(screen.getByText(LOST)).toBeInTheDocument();
    // It can be the only trace of points that were given.
    expect(
      screen.queryByRole("button", { name: MESSAGE_WORDS.discard }),
    ).toBeNull();
    const retry = screen.getByRole("button", { name: MESSAGE_WORDS.retry });
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(replay.mock.calls).toEqual([[row]]);
    await act(async () => answered());
    fireEvent.click(retry);
    expect(replay).toHaveBeenCalledTimes(2);
  });

  it("says what was saved when only the card is missing, with nothing to press", () => {
    draw(
      message({
        sender_id: VIEWER,
        kind: "loading",
        _status: "recorded",
        _error: "Task created. Its card didn't post, so don't send it again.",
      }),
      { replay: vi.fn() },
    );
    expect(
      screen.getByText(
        "Task created. Its card didn't post, so don't send it again.",
      ),
    ).toBeInTheDocument();
    for (const name of [MESSAGE_WORDS.retry, MESSAGE_WORDS.discard])
      expect(screen.queryByRole("button", { name })).toBeNull();
  });
});

describe("Download photo's photos (#7567)", () => {
  it("hands the menu the photos its files read holds once opened, and reads none for a message without files", async () => {
    const menuOf = vi.fn(() => []);
    files.read.mockReturnValueOnce({
      data: [
        {
          id: "a1",
          message_id: "m1",
          filename: "IMG_1.jpg",
          content_type: "image/jpeg",
          download_url: "https://storage.example.test/a1",
        },
        {
          id: "a2",
          message_id: "m1",
          filename: "notes.pdf",
          content_type: "application/pdf",
          download_url: "https://storage.example.test/a2",
        },
      ],
    });
    draw(message({ attachment_count: 2 }), { menuOf });
    expect(files.read).toHaveBeenCalledWith("general", "m1", true);
    expect(menuOf).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Message actions" }),
    );
    expect(menuOf).toHaveBeenLastCalledWith(expect.anything(), [
      expect.objectContaining({
        id: "a1",
        url: "https://storage.example.test/a1",
      }),
    ]);
    cleanup();
    files.read.mockClear();
    menuOf.mockClear();
    draw(message(), { menuOf });
    expect(files.read).not.toHaveBeenCalled();
    expect(menuOf).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Message actions" }),
    );
    expect(menuOf).toHaveBeenLastCalledWith(expect.anything(), undefined);
  });
});

describe("Copy Image's photo (#8634)", () => {
  const file = (id: string) => ({
    id,
    message_id: "m1",
    filename: `${id}.jpg`,
    content_type: "image/jpeg",
    download_url: `https://storage.example.test/${id}`,
  });

  it("hands the menu the photo or file that was right-clicked, and none from the words or the dots", async () => {
    const menuOf = vi.fn((): MenuEntry[] => [
      { label: "Reply", icon: "reply" as const, onSelect: vi.fn() },
    ]);
    files.read.mockReturnValue({ data: [file("a1"), file("a2")] });
    files.tiles = ["a1", "a2", "notes.pdf"];
    draw(message({ content: "From Saturday", attachment_count: 2 }), {
      menuOf,
    });
    fireEvent.contextMenu(screen.getByText("a2"));
    expect(menuOf).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      "a2",
    );
    await userEvent.keyboard("{Escape}");
    fireEvent.contextMenu(screen.getByText("notes.pdf"));
    expect(menuOf).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      "notes.pdf",
    );
    await userEvent.keyboard("{Escape}");
    fireEvent.contextMenu(screen.getByText("From Saturday"));
    expect(menuOf).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      null,
    );
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      screen.getByRole("button", { name: "Message actions" }),
    );
    expect(menuOf.mock.lastCall).toHaveLength(2);
    files.tiles = [];
    files.read.mockReset();
    files.read.mockReturnValue({ data: undefined });
  });
});

describe("what today's chat draws on a row (#7590)", () => {
  it("draws a link's card under the words, and none on a deleted row", () => {
    const preview = {
      url: "https://example.com/rush",
      site_name: "Example",
      title: "Rush week schedule",
      description: "Every event, by day.",
      has_image: true,
      embed: null,
    };
    draw(message({ link_preview: preview } as Partial<ChatMessage>));
    const card = document.querySelector(".ui-link-card-frame");
    expect(card).not.toBeNull();
    expect(
      within(card as HTMLElement).getByRole("link", {
        name: "Rush week schedule",
      }),
    ).toHaveAttribute("href", "https://example.com/rush");
    cleanup();
    draw(
      message({
        link_preview: preview,
        is_deleted: true,
      } as Partial<ChatMessage>),
    );
    expect(document.querySelector(".ui-link-card-frame")).toBeNull();
  });

  it("says Pinned after the words of a pinned message", () => {
    draw(message({ is_pinned: true }));
    expect(screen.getByText(MESSAGE_WORDS.pinned)).toBeInTheDocument();
  });

  it("says Pinned and the flag under a card, which has no words to ride", () => {
    draw(
      message({
        kind: "announcement",
        content: "Chapter is moved to Monday.",
        payload: { body: "Chapter is moved to Monday." },
        is_pinned: true,
      } as Partial<ChatMessage>),
      {
        flagOf: () => ({
          flag: "important",
          label: "Important",
          important: true,
          flaggedBy: "Sam",
        }),
      },
    );
    const marks = document.querySelector(".ui-message-words-marks");
    expect(marks).not.toBeNull();
    expect(
      within(marks as HTMLElement).getByText(MESSAGE_WORDS.pinned),
    ).toBeInTheDocument();
    expect(
      within(marks as HTMLElement).getByText("Important · flagged by Sam"),
    ).toHaveClass("ui-message-words-mark--ink-important");
    // Drawn once, under the card, not twice.
    expect(screen.getAllByText(MESSAGE_WORDS.pinned)).toHaveLength(1);
  });

  it("draws an old yes to a bid as its words", () => {
    draw(
      message({
        kind: "bid_accepted",
        content: "Leo Park said yes · Spring 2027 · 3 of 5",
        payload: { candidate_id: "cand-1", display_name: "Leo Park" },
      } as Partial<ChatMessage>),
    );
    expect(
      screen.getByText("Leo Park said yes · Spring 2027 · 3 of 5"),
    ).toBeInTheDocument();
  });

  it("plays a video link in the row only once it is pressed", async () => {
    draw(
      message({
        link_preview: {
          url: "https://youtu.be/abc123",
          site_name: "YouTube",
          title: "Game day",
          description: null,
          has_image: true,
          embed: { provider: "youtube", id: "abc123" },
        },
      } as Partial<ChatMessage>),
    );
    expect(document.querySelector("iframe")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Play Game day" }),
    );
    expect(document.querySelector("iframe")).not.toBeNull();
  });

  it("paints the name in the sender's role colour", () => {
    draw(message(), {
      authorOf: () => ({
        name: "Jordan Hale",
        src: null,
        tint: null,
        roleColor: "rgb(200, 30, 30)",
        profileId: "member-2",
      }),
    });
    expect(document.querySelector('[data-slot="author-name"]')).toHaveStyle({
      color: "rgb(200, 30, 30)",
    });
  });

  it("says whose chapter the sender speaks for, in Cozy and in Compact", () => {
    const authorOf = () => ({
      name: "Jordan Hale",
      src: null,
      tint: null,
      tag: {
        chapter: { name: "Alpha Test", mark_text: "AT", color: "#1F4E79" },
        role: "President",
      },
    });
    for (const density of ["cozy", "compact"] as const) {
      cleanup();
      draw(message(), { density, authorOf });
      expect(screen.getByRole("listitem")).toHaveTextContent(
        /Alpha Test.*President/,
      );
    }
  });

  describe("Compact density", () => {
    const member = () => ({
      name: "Jordan Hale",
      src: null,
      tint: null,
      roleColor: "rgb(200, 30, 30)",
    });

    it("leads with the time in its gutter and the name before the words, with no face", () => {
      draw(message(), { density: "compact", authorOf: member });
      const lead = screen.getByRole("listitem").firstElementChild;
      // The name leads the words' own block, floated so they wrap under it.
      const name = document.querySelector(".fr\\:float-left");
      expect(name).toHaveTextContent("Jordan Hale");
      expect(name?.parentElement?.textContent).toContain("practice moved to 7");
      expect(document.querySelector('[data-slot="author-name"]')).toHaveStyle({
        color: "rgb(200, 30, 30)",
      });
      // The row leads with the time, where Cozy draws the face.
      expect(lead?.querySelector("time")).not.toBeNull();
      expect(lead?.className).not.toContain("opacity");
    });

    it("puts the name on a line of its own above a card", () => {
      draw(
        message({
          kind: "announcement",
          content: "Chapter is moved to Monday.",
          payload: { body: "Chapter is moved to Monday." },
        } as Partial<ChatMessage>),
        { density: "compact", authorOf: member },
      );
      expect(screen.getByText("Jordan Hale")).toBeInTheDocument();
      expect(document.querySelector(".fr\\:float-left")).toBeNull();
    });

    it("draws Cozy's face and name line by default", () => {
      draw(message(), { authorOf: member });
      expect(document.querySelector(".ui-message-frame-lead time")).toBeNull();
      expect(document.querySelector(".ui-byline-row")).toHaveTextContent(
        "Jordan Hale",
      );
      expect(document.querySelectorAll(".ui-face-frame")).toHaveLength(1);
    });
  });

  describe("Bubbles density", () => {
    const member = () => ({
      name: "Jordan Hale",
      src: null,
      tint: null,
      roleColor: "rgb(200, 30, 30)",
    });
    const bubble = (side: "own" | "theirs") =>
      document.querySelector<HTMLElement>(`[data-slot="bubble-${side}"]`);
    const faces = () => document.querySelectorAll(".ui-face-frame");

    it("draws another member's on the left, raised with its edge, the face beside the stack's last", () => {
      draw(message(), { density: "bubbles", authorOf: member });
      const theirs = bubble("theirs");
      expect(theirs).toHaveClass("ui-bubble-frame--side-theirs");
      expect(theirs?.className).not.toMatch(/--(above|below)-/);
      expect(bubble("own")).toBeNull();
      expect(
        document.querySelector('[data-slot="bubble-stack"]')?.className,
      ).toContain("fr:items-start");
      // The face sits in the gutter beside the bubble, the name above it.
      expect(
        document.querySelector(".ui-message-frame-lead")?.contains(faces()[0]!),
      ).toBe(true);
      expect(document.querySelector('[data-slot="author-name"]')).toHaveStyle({
        color: "rgb(200, 30, 30)",
      });
      // A stack starts 16 below the row above, the bubble its own padding.
      expect(screen.getByRole("listitem")).toHaveClass(
        "ui-message-frame-row--space-bubbles",
      );
    });

    it("holds the gutter but draws no face on a stack's first, and tucks its bottom", () => {
      draw(
        message(),
        { density: "bubbles", authorOf: member },
        { endsRun: false },
      );
      expect(faces()).toHaveLength(0);
      expect(document.querySelector(".ui-message-frame-lead")).not.toBeNull();
      expect(screen.getByText("Jordan Hale")).toBeInTheDocument();
      expect(bubble("theirs")).toHaveClass("ui-bubble-frame--below-theirs");
      expect(bubble("theirs")).not.toHaveClass("ui-bubble-frame--above-theirs");
    });

    it("stacks a follow-on 2 under the one above, tucked on the speaker's side, with no name", () => {
      draw(
        message(),
        { density: "bubbles", authorOf: member },
        { startsRun: false, endsRun: false },
      );
      expect(screen.queryByText("Jordan Hale")).toBeNull();
      expect(bubble("theirs")).toHaveClass(
        "ui-bubble-frame--above-theirs",
        "ui-bubble-frame--below-theirs",
      );
      expect(screen.getByRole("listitem")).toHaveClass(
        "ui-message-frame-row--space-stacked",
      );
    });

    it("tucks the viewer's own stack on the right", () => {
      draw(
        message({ sender_id: VIEWER }),
        { density: "bubbles" },
        { startsRun: false, endsRun: false },
      );
      expect(bubble("own")).toHaveClass(
        "ui-bubble-frame--above-own",
        "ui-bubble-frame--below-own",
      );
    });

    it("draws the viewer's own on the right in the chapter's colour, with the time alone above and no face", () => {
      draw(
        message({
          sender_id: VIEWER,
          content: "Driving at [six](https://example.com) `sharp`",
        }),
        { density: "bubbles", authorOf: member },
      );
      expect(bubble("own")).toHaveClass("ui-bubble-frame--side-own");
      expect(
        bubble("own")!.querySelector(".ui-message-words-words"),
      ).toHaveClass("ui-message-words-words--on-own");
      expect(
        document.querySelector('[data-slot="bubble-stack"]')?.className,
      ).toContain("fr:items-end");
      // No name is shown, only heard (a screen reader's own line).
      expect(screen.getByText("Jordan Hale").className).toContain("fr:sr-only");
      expect(document.querySelector("time")).not.toBeNull();
      expect(faces()).toHaveLength(0);
      expect(document.querySelector(".ui-message-frame-lead")).toBeNull();
      // A link keeps the words' colour and its underline; code is opaque.
      const link = screen.getByRole("link", { name: "six" });
      expect(link).toHaveClass("ui-message-words-link--on-own");
      expect(screen.getByText("sharp")).toHaveClass(
        "ui-message-words-code--on-own",
        "ui-message-words-code--fill-solid",
      );
    });

    it("paints a mention on the viewer's own bubble as an opaque pair", () => {
      draw(
        message({
          sender_id: VIEWER,
          content: "@Sam can you drive?",
          mentions: ["member-3"],
        }),
        { density: "bubbles" },
      );
      expect(screen.getByText("@Sam")).toHaveClass(
        "ui-message-words-mention--on-own",
      );
    });

    it("keeps a mention see-through on another member's bubble", () => {
      draw(
        message({ content: "@Sam can you drive?", mentions: ["member-3"] }),
        { density: "bubbles" },
      );
      expect(screen.getByText("@Sam")).not.toHaveClass(
        "ui-message-words-mention--on-own",
      );
    });

    it("dims the viewer's bubble, not its words or row, while it is on its way", () => {
      draw(message({ sender_id: VIEWER, _status: "pending" }), {
        density: "bubbles",
      });
      expect(bubble("own")).toHaveClass("ui-bubble-frame--state-sending");
      expect(screen.getByRole("listitem").className).not.toContain("opacity");
      expect(bubble("own")?.innerHTML).not.toContain("--state-sending");
      expect(screen.getByText(MESSAGE_WORDS.sending)).toBeInTheDocument();
    });

    it("keeps the sender's role colour and the season's flair on a Bubbles name", () => {
      draw(message(), {
        density: "bubbles",
        flair: { on: true, candles: null },
        authorOf: () => ({ ...member(), flair: true }),
      });
      expect(document.querySelector('[data-slot="author-name"]')).toHaveStyle({
        color: "rgb(200, 30, 30)",
      });
      expect(document.querySelector(".ui-flair-mark")).not.toBeNull();
      expect(document.querySelector(".ui-flair-hat")).not.toBeNull();
    });

    it("sits the reactions under the viewer's bubble on its side", () => {
      draw(
        message({
          sender_id: VIEWER,
          reactions: { [`reaction:${THUMBS}`]: ["member-2"] },
        } as Partial<ChatMessage>),
        { density: "bubbles" },
      );
      const reactions = document.querySelector(".ui-reaction-chip-row");
      expect(reactions).toHaveClass("ui-reaction-chip-row--side-own");
      // Under the bubble, not inside it.
      expect(bubble("own")?.contains(reactions!)).toBe(false);
    });

    it("overlaps the bubble's lower corner by 8, on the speaker's side (#8029)", () => {
      for (const sender of [VIEWER, "member-2"]) {
        const own = sender === VIEWER;
        draw(
          message({
            sender_id: sender,
            reactions: { [`reaction:${THUMBS}`]: ["member-3"] },
          } as Partial<ChatMessage>),
          { density: "bubbles" },
        );
        const reactions = document.querySelector(".ui-reaction-chip-row")!;
        expect(reactions.className).toContain("fr:-mt-2");
        expect(
          reactions.classList.contains("ui-reaction-chip-row--side-own"),
        ).toBe(own);
        // The bubble makes room under its words for the chips' 8, and each
        // chip sits on an opaque base so the bubble doesn't show through.
        expect(bubble(own ? "own" : "theirs")).toHaveClass(
          "ui-bubble-frame--under-chips",
        );
        expect(
          reactions.querySelectorAll(".ui-reaction-chip-base").length,
        ).toBeGreaterThan(0);
        cleanup();
      }
    });

    it("adds no room under a bubble with no reactions to draw", () => {
      draw(message({ sender_id: VIEWER } as Partial<ChatMessage>), {
        density: "bubbles",
      });
      expect(bubble("own")).not.toHaveClass("ui-bubble-frame--under-chips");
    });

    it("keeps the reactions under the words in Cozy", () => {
      draw(
        message({
          reactions: { [`reaction:${THUMBS}`]: ["member-3"] },
        } as Partial<ChatMessage>),
      );
      const reactions = document.querySelector(".ui-reaction-chip-row")!;
      expect(reactions).toHaveClass("ui-reaction-chip-row--at-under");
      expect(reactions).not.toHaveClass("fr:-mt-2");
    });

    it("draws a card bare on the speaker's side, with no bubble", () => {
      draw(
        message({
          kind: "announcement",
          content: "Chapter is moved to Monday.",
          payload: { body: "Chapter is moved to Monday." },
        } as Partial<ChatMessage>),
        { density: "bubbles" },
      );
      expect(bubble("theirs")).toBeNull();
      expect(bubble("own")).toBeNull();
    });

    it("trails Pinned and Edited after the words inside the bubble, in the bubble's own text", () => {
      draw(
        message({
          sender_id: VIEWER,
          is_pinned: true,
          edited_at: "2026-12-03T10:05:00Z",
        }),
        { density: "bubbles" },
      );
      const own = bubble("own")!;
      const pinned = within(own).getByText(MESSAGE_WORDS.pinned);
      const edited = within(own).getByText(MESSAGE_WORDS.edited);
      for (const mark of [pinned, edited]) {
        expect(mark).toHaveClass("ui-message-words-mark--on-own");
      }
      expect(document.querySelector(".ui-message-words-marks")).toBeNull();
    });

    it("puts Pinned on a line of its own under a card, which has no bubble", () => {
      draw(
        message({
          kind: "announcement",
          content: "Chapter is moved to Monday.",
          payload: { body: "Chapter is moved to Monday." },
          is_pinned: true,
        } as Partial<ChatMessage>),
        { density: "bubbles" },
      );
      expect(
        document.querySelector(".ui-message-words-marks")?.textContent,
      ).toBe(MESSAGE_WORDS.pinned);
    });

    it("rides a flag on the byline above the bubble, never in its fill, after the time on your own", () => {
      draw(message({ sender_id: VIEWER }), {
        density: "bubbles",
        flagOf: () => ({
          flag: "important",
          label: "Important",
          important: true,
          flaggedBy: "Sam",
        }),
      });
      const flag = screen.getByText("Important · flagged by Sam");
      const byline = document.querySelector(".ui-byline-row")!;
      expect(byline.contains(flag)).toBe(true);
      expect(byline.querySelector("time")?.compareDocumentPosition(flag)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(bubble("own")?.contains(flag)).toBe(false);
    });

    it("draws Deleted on your own bubble in the bubble's own text, not a faint grey", () => {
      draw(message({ sender_id: VIEWER, is_deleted: true, content: "" }), {
        density: "bubbles",
      });
      const deleted = within(bubble("own")!).getByText(MESSAGE_WORDS.deleted);
      expect(deleted.closest(".ui-message-words-words")).toHaveClass(
        "ui-message-words-words--on-own",
      );
    });

    it("names your own run to a screen reader, though it shows only the time", () => {
      draw(message({ sender_id: VIEWER }), {
        density: "bubbles",
        authorOf: () => ({ name: "Avery Lane", src: null, tint: null }),
      });
      const name = document.querySelector('[data-slot="author-name"]');
      expect(name?.textContent).toBe("Avery Lane");
      expect(name?.className).toContain("fr:sr-only");
    });

    it("puts the hover toolbar on the open side: left over your own bubble, right over theirs", () => {
      const toolbar = () =>
        Array.from(document.querySelectorAll<HTMLElement>("div")).find((node) =>
          node.className.includes("fr:-top-4"),
        )!;
      draw(message({ sender_id: VIEWER }), { density: "bubbles" });
      expect(toolbar().className).toContain("fr:left-2");
      expect(toolbar().className).not.toContain("fr:right-2");
      cleanup();
      draw(message(), { density: "bubbles" });
      expect(toolbar().className).toContain("fr:right-2");
    });

    it("holds a bubble to 85% of the row, 75% from 640 wide, and 36rem, with the face at the gutter's foot", () => {
      draw(message(), { density: "bubbles" });
      const measure = bubble("theirs")!.parentElement!.className;
      expect(measure).toContain("fr:max-w-17/20");
      expect(measure).toContain("fr:@bubble-wide:max-w-3/4");
      expect(bubble("theirs")!.className).toContain("fr:max-w-bubble");
      expect(
        document.querySelector('[data-slot="bubble-stack"]')?.className,
      ).toContain("fr:@container");
      expect(
        document.querySelector(".ui-message-frame-lead")?.className,
      ).toContain("ui-message-frame-lead--density-bubbles");
    });

    it("dims nothing once the server has it, and dims a card still sending in the bubble's place", () => {
      draw(message({ sender_id: VIEWER }), { density: "bubbles" });
      expect(bubble("own")?.className).not.toContain("opacity");
      cleanup();
      draw(message({ sender_id: VIEWER, _status: "failed" }), {
        density: "bubbles",
      });
      expect(bubble("own")?.className).not.toContain("opacity");
      cleanup();
      draw(
        message({
          sender_id: VIEWER,
          _status: "pending",
          kind: "announcement",
          content: "Chapter is moved to Monday.",
          payload: { body: "Chapter is moved to Monday." },
        } as Partial<ChatMessage>),
        { density: "bubbles" },
      );
      expect(document.querySelector(".fr\\:opacity-in-flight")).not.toBeNull();
    });

    it("keeps a link card at the column's width in a sided stack", () => {
      draw(
        message({
          link_preview: {
            url: "https://example.com",
            title: "Ex",
            description: null,
            site_name: null,
            has_image: false,
          },
        } as Partial<ChatMessage>),
        { density: "bubbles" },
      );
      expect(
        document.querySelector('[data-slot="link-preview-width"]')?.className,
      ).toContain("fr:w-full");
    });

    it("draws a mention row's bar inside its inset, so its bubble stays in line", () => {
      draw(message({ content: "@Viewer hi", mentions: [VIEWER] }), {
        density: "bubbles",
      });
      const row = screen.getByRole("listitem").className;
      expect(row).toContain("ui-message-frame-row--edge-pointer-bar");
    });
  });

  describe("the Holiday season's flair (#6919)", () => {
    const member = () => ({
      name: "Jordan Hale",
      src: null,
      tint: null,
      flair: true,
    });
    const hat = () => document.querySelector(".ui-flair-hat");
    const mark = () => document.querySelector(".ui-flair-mark");
    const boxOf = ({ viewBox }: FlairGlyph) =>
      `0 0 ${viewBox.width} ${viewBox.height}`;

    it("puts a hat on the face and holly after the name while the season is on", () => {
      draw(message(), { authorOf: member, flair: { on: true, candles: null } });
      expect(hat()).not.toBeNull();
      expect(mark()).toHaveAttribute("viewBox", boxOf(HOLLY_SPRIG));
      // A screen reader skips it.
      expect(mark()).toHaveAttribute("aria-hidden", "true");
    });

    it("draws nothing out of season", () => {
      draw(message(), {
        authorOf: member,
        flair: { on: false, candles: null },
      });
      expect(hat()).toBeNull();
      expect(mark()).toBeNull();
    });

    it("draws that night's menorah in the holly's place during Hanukkah", () => {
      draw(message(), { authorOf: member, flair: { on: true, candles: 3 } });
      expect(mark()).toHaveAttribute("viewBox", boxOf(menorahGlyph(3)));
      expect(hat()).not.toBeNull();
    });

    it("gives no flair to a post the system wrote", () => {
      draw(message(), {
        authorOf: () => ({ ...member(), name: "Frapp", flair: false }),
        flair: { on: true, candles: null },
      });
      expect(hat()).toBeNull();
      expect(mark()).toBeNull();
    });
  });

  it("opens the sender's profile from their name, and a chip's person, beside what was pressed", async () => {
    const openProfile = vi.fn();
    draw(message({ content: "@Sam can you drive?", mentions: ["member-3"] }), {
      authorOf: () => ({
        name: "Jordan Hale",
        src: null,
        tint: null,
        profileId: "member-2",
      }),
      openProfile,
      mentionedIn: (_message, handle) =>
        handle === "@Sam" ? "member-3" : null,
    });
    const name = screen.getByRole("button", { name: "Jordan Hale" });
    await userEvent.click(name);
    expect(openProfile).toHaveBeenLastCalledWith("member-2", name);
    const chip = screen.getByRole("button", { name: "@Sam" });
    await userEvent.click(chip);
    expect(openProfile).toHaveBeenLastCalledWith("member-3", chip);
  });

  it("opens nothing from a post Frapp wrote", () => {
    draw(message(), {
      authorOf: () => ({
        name: "Frapp",
        src: "/brand/system-avatar.png",
        tint: null,
        profileId: null,
      }),
      openProfile: vi.fn(),
    });
    expect(screen.queryByRole("button", { name: "Frapp" })).toBeNull();
  });

  it("draws a forwarded copy as its card: who, where and what", () => {
    draw(
      message({
        content: "",
        forwarded_from: {
          message_id: "orig",
          channel_id: "c-social",
          sender_id: "member-4",
          author_name: null,
          content: "Formal tickets are live",
          gif: null,
          attachment_count: 2,
          created_at: "2026-12-02T18:00:00Z",
          deleted: false,
          sender_blocked: false,
        },
      } as Partial<ChatMessage>),
      {
        forwardOf: () => ({
          hidden: null,
          author: "Maya Kim",
          channel: "social",
        }),
      },
    );
    const card = document.querySelector(
      ".ui-forwarded-card-frame",
    ) as HTMLElement;
    expect(card).toHaveTextContent("Forwarded");
    expect(card).toHaveTextContent("Maya Kim");
    expect(card).toHaveTextContent("in #social");
    expect(card).toHaveTextContent("Formal tickets are live");
    expect(card).toHaveTextContent("2 attachments");
  });

  it("says a forwarded copy's original was deleted, and nothing of it", () => {
    draw(
      message({
        content: "",
        forwarded_from: {
          message_id: "orig",
          channel_id: null,
          sender_id: null,
          author_name: null,
          content: "",
          gif: null,
          attachment_count: 0,
          created_at: "2026-12-02T18:00:00Z",
          deleted: true,
          sender_blocked: false,
        },
      } as Partial<ChatMessage>),
      {
        forwardOf: () => ({ hidden: null, author: "Maya Kim", channel: "x" }),
      },
    );
    const card = document.querySelector(
      ".ui-forwarded-card-frame",
    ) as HTMLElement;
    expect(card).toHaveTextContent("Original message was deleted");
    expect(card).not.toHaveTextContent("Maya Kim");
  });

  it("leaves a role chip plain: it names no one to open", () => {
    draw(message({ content: "@Brothers meeting at 8", mentions: ["u1"] }), {
      openProfile: vi.fn(),
      mentionedIn: () => null,
    });
    expect(screen.queryByRole("button", { name: "@Brothers" })).toBeNull();
  });

  it("says only that a forwarded copy is hidden, when the block list hides it", () => {
    draw(
      message({
        content: "",
        forwarded_from: {
          message_id: "orig",
          channel_id: null,
          sender_id: "member-9",
          author_name: null,
          content: "secret",
          gif: null,
          attachment_count: 0,
          created_at: "2026-12-02T18:00:00Z",
          deleted: false,
          sender_blocked: true,
        },
      } as Partial<ChatMessage>),
      {
        forwardOf: () => ({
          hidden: "Message from a blocked member",
          author: "Someone",
          channel: null,
        }),
      },
    );
    const card = document.querySelector(
      ".ui-forwarded-card-frame",
    ) as HTMLElement;
    expect(card).toHaveTextContent("Message from a blocked member");
    expect(card).not.toHaveTextContent("secret");
    expect(card).not.toHaveTextContent("Someone");
  });
});

describe("the replies a message started (#7602)", () => {
  const asked = message({
    thread: {
      reply_count: 1,
      last_reply_at: "2026-12-10T20:31:00Z",
      recent_sender_ids: ["member-3"],
    },
  } as Partial<ChatMessage>);

  it("draws who answered as their own face: photo, or initials on their tint", () => {
    // The picture itself waits on the browser loading it (Radix Avatar), so
    // the spec reads who the row asked for.
    const faceOf = vi.fn(() => ({
      name: "Maya Kim",
      src: "https://cdn.test/maya.png",
      tint: null,
    }));
    draw(asked, { openThread: vi.fn(), faceOf });
    expect(faceOf).toHaveBeenCalledWith("member-3");
  });

  it("falls back to their name where no face is handed over", () => {
    const nameOf = vi.fn(() => "Jordan Hale");
    draw(asked, { openThread: vi.fn(), nameOf });
    expect(nameOf).toHaveBeenCalledWith("member-3");
  });
});

describe("a message's time (Paul, 2026-12-21)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 21, 15, 0));
  });
  afterEach(() => vi.useRealTimers());
  const sentAt = (day: number) => new Date(2026, 11, day, 14, 0).toISOString();

  it("keeps its minutes on the hour today, and names the day before today", () => {
    draw(message({ created_at: sentAt(21) }));
    const today = screen.getByRole("listitem").querySelector("time");
    expect(today?.textContent).toMatch(/^2:00\sPM$/);
    cleanup();
    draw(message({ created_at: sentAt(20) }));
    const before = screen.getByRole("listitem").querySelector("time");
    expect(before?.textContent).toMatch(/^Yesterday at 2:00\sPM$/);
  });

  it("keeps Compact's gutter to the clock, the day line naming the day", () => {
    draw(message({ created_at: sentAt(20) }), { density: "compact" });
    expect(
      document.querySelector(".ui-message-frame-lead time")?.textContent,
    ).toMatch(/^2:00\sPM$/);
  });

  it("says the last reply's day under an older thread", () => {
    draw(
      message({
        created_at: sentAt(18),
        thread: {
          reply_count: 2,
          last_reply_at: sentAt(19),
          recent_sender_ids: ["member-3"],
        },
      } as Partial<ChatMessage>),
      { openThread: vi.fn() },
    );
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "Last reply Saturday",
    );
    expect(screen.getByRole("listitem")).not.toHaveTextContent(
      /Last reply Saturday at/,
    );
  });
});

describe("old cached rows and lazy menus", () => {
  it("renders a cached row whose mentions list is missing without throwing", () => {
    draw(
      message({
        content: "hello from an older cache",
        mentions: undefined as unknown as string[],
      }),
      { openProfile: vi.fn() },
    );
    expect(screen.getByText("hello from an older cache")).toBeInTheDocument();
  });

  it("builds context menu entries only when right-clicked", () => {
    const menuOf = vi.fn(() => [
      { label: "Copy text", icon: "copy" as const, onSelect: vi.fn() },
    ]);
    draw(message(), { menuOf });
    expect(menuOf).not.toHaveBeenCalled();

    const row = document.querySelector('[data-message-id="m1"]')!;
    fireEvent.contextMenu(row);
    expect(menuOf).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("menuitem", { name: "Copy text" }),
    ).toBeInTheDocument();
  });

  it("expires an eligible agenda offer after its window while keeping an on-agenda line visible", () => {
    vi.useFakeTimers({
      toFake: [
        "Date",
        "setInterval",
        "clearInterval",
        "setTimeout",
        "clearTimeout",
      ],
    });
    try {
      const now = new Date("2026-12-11T23:59:30.000Z");
      vi.setSystemTime(now);
      const meeting = {
        id: "e1",
        name: "Chapter meeting",
        start_time: "2026-12-12T18:00:00.000Z",
        end_time: "2026-12-12T19:00:00.000Z",
        agenda: [
          {
            id: "item-1",
            text: "Budget review",
            from_message: { channel_id: "general", message_id: "m-on-agenda" },
          },
        ],
      } as unknown as ChannelMeetingEvent;
      const agenda = { meeting, onAdd: vi.fn(), onOpen: vi.fn() };

      draw(
        message({
          id: "m-offer",
          sender_id: VIEWER,
          content: "Can we discuss the rush budget at the meeting?",
          created_at: now.toISOString(),
        }),
        { agenda },
      );
      draw(
        message({
          id: "m-on-agenda",
          sender_id: "member-2",
          content: "Budget review for next quarter",
          created_at: "2026-12-11T10:00:00.000Z",
        }),
        { agenda },
      );

      expect(
        screen.getByRole("button", { name: /Add to .*agenda/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /On .*agenda/i }),
      ).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime((AGENDA_OFFER_MINUTES + 1) * 60_000);
      });

      expect(
        screen.queryByRole("button", { name: /Add to .*agenda/i }),
      ).toBeNull();
      expect(
        screen.getByRole("button", { name: /On .*agenda/i }),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a reply's quote, in every state both apps draw (#8205)", () => {
  const quoteOf = () =>
    document.querySelector<HTMLElement>(".ui-reply-quote-frame");

  for (const density of ["cozy", "compact", "bubbles"] as const) {
    for (const state of REPLY_QUOTE_STATES) {
      it(`${density}: ${state.name}`, async () => {
        const jumpTo = vi.fn();
        draw(message({ id: "m1", reply_to_id: "m0" }), {
          density,
          jumpTo,
          quotes: quotesOf(state.quote),
        });
        const quote = quoteOf();
        expect(quote).not.toBeNull();
        expect(quote).toHaveTextContent(state.shows.text);
        const name = quote?.querySelector(".ui-reply-quote-name");
        expect(name?.textContent ?? null).toBe(state.shows.name);
        // Named: their role's colour and their small face; unnamed: neither.
        expect((name as HTMLElement | null)?.style.color ?? null).toBe(
          state.quote.author?.roleColor ? "rgb(240, 115, 154)" : null,
        );
        expect(!!quote?.querySelector(".ui-face-frame--size-tiny")).toBe(
          state.shows.name !== null,
        );
        const words = quote?.querySelector(".ui-reply-quote-line");
        expect(words?.className.includes("fr:italic")).toBe(state.quiet);
        // Cozy and Compact join the quote to the row with a line; Bubbles
        // draws it as a bubble of its own.
        expect(!!quote?.querySelector(".ui-reply-quote-elbow")).toBe(
          density !== "bubbles",
        );
        const button = within(quote!).queryByRole("button");
        if (state.opens) {
          expect(button).toHaveAccessibleName(
            `${MESSAGE_WORDS.replyingTo(state.shows.name, state.shows.text)}. ${MESSAGE_WORDS.goToOriginal}`,
          );
          await userEvent.click(button!);
          expect(jumpTo).toHaveBeenCalledWith("m0");
        } else {
          expect(button).toBeNull();
        }
      });
    }
  }

  it("sits over the face in Cozy, its line rising from the face's centre", () => {
    draw(message({ reply_to_id: "m0" }), {
      quotes: quotesOf(REPLY_QUOTE_STATES[0]!.quote),
    });
    const quote = quoteOf()!;
    const face = document.querySelector(".ui-face-frame")!;
    // The quote comes first, then the row with the face under it.
    expect(
      quote.compareDocumentPosition(face) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const line = quote.querySelector<HTMLElement>(".ui-reply-quote-elbow")!;
    expect(line.style.left).toBe("19px");
    expect(quote.style.paddingLeft).toBe("54px");
  });

  it("draws no quote over a deleted reply", () => {
    draw(message({ reply_to_id: "m0", is_deleted: true }), {
      quotes: quotesOf(REPLY_QUOTE_STATES[0]!.quote),
    });
    expect(quoteOf()).toBeNull();
  });

  it("draws no quote where the list holds none, as a thread's replies", () => {
    draw(message({ reply_to_id: "m0" }));
    expect(quoteOf()).toBeNull();
  });
});
