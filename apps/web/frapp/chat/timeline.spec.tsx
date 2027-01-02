import { useMemo, type ComponentType, type ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dayDividerLabel,
  decorateThread,
  type DecoratedRow,
} from "@repo/chat-core/grouping";
import type { BlockState, ThreadRow } from "@repo/chat-core/blocks";
import { DELETED_MESSAGE_PLACEHOLDER } from "@repo/chat-core/reply-preview";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  LIST_RESTS_AFTER_MS,
  NEW_MESSAGES_DIVIDER_LABEL,
  newMessagesPillLabel,
  type NewMessagesMark,
} from "@repo/hooks";
import { useReplyQuotes } from "@repo/hooks/reply-quotes";
import {
  CHANNEL_VIEW_WORDS,
  JOIN_WORDS,
  MESSAGE_WORDS,
} from "@repo/validation";
import type { ConversationChecks } from "./conversation-checks";
import type { RowKit } from "./message-row";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { Timeline } from "./timeline";
import { Pane } from "../ui/pane";
import { PaneFrameContext, type PaneFrame } from "../ui/pane-frame";

/**
 * The conversation's list and today's "New" line (`useNewMessages`, #6052):
 * what the list hands the rule, so the line sits where today's chat puts it,
 * and pages back for it where it is in history not loaded yet. The rule
 * itself is specified in `@repo/hooks`.
 */

// Photos and files fetch their own links; not what this list is about.
vi.mock("./message-files", () => ({ MessageAttachments: () => null }));
// What this member asked Frapp here (#7370), as the host would hold it.
const askTurns = vi.hoisted(() => ({ places: [] as object[], drawn: 0 }));
vi.mock("../ask/ask-in-channel", () => ({
  useChannelAskTurns: () => askTurns.places,
  ChannelAskTurn: ({ id }: { id: string }) => {
    askTurns.drawn += 1;
    return <p data-ask-turn={id}>asked {id}</p>;
  },
}));
// jsdom has no layout: the open's landing scrolls the list with this.
vi.mock("@repo/ui/web/scroll-within", () => ({ scrollWithin: vi.fn() }));

const VIEWER = "viewer-1";

beforeEach(() => {
  vi.mocked(scrollWithin).mockClear();
});

/** The rows a scroll went to, in order. */
const scrolledRows = () =>
  vi.mocked(scrollWithin).mock.calls.map(([node]) => node as HTMLElement);

afterEach(cleanup);

function message(
  id: string,
  at: string,
  overrides: Partial<ChatMessage> = {},
): ChatMessage {
  return {
    id,
    channel_id: "general",
    sender_id: "member-2",
    author_name: null,
    author_avatar_path: null,
    author_external_id: null,
    content: `words of ${id}`,
    kind: "text",
    payload: null,
    reply_to_id: null,
    is_pinned: false,
    pinned_at: null,
    edited_at: null,
    is_deleted: false,
    created_at: `2026-12-03T${at}:00Z`,
    client_message_id: `client-${id}`,
    attachment_count: 0,
    mentions: [],
    reactions: {},
    actions: [],
    _status: "confirmed",
    ...overrides,
  } as ChatMessage;
}

function rows(messages: ChatMessage[]): DecoratedRow<ThreadRow>[] {
  return messages.map((entry, index) => ({
    row: { message: entry, visibility: "visible" },
    startsDay: index === 0,
    startsRun: true,
    endsRun: true,
  }));
}

const KIT: RowKit = {
  viewerId: VIEWER,
  authorOf: () => ({ name: "Jordan Hale", src: null, tint: null }),
  openProfile: null,
  mentionedIn: () => null,
  forwardOf: () => null,
  nameOf: () => "Jordan Hale",
  reactionsOf: (message) => message.reactions,
  menuOf: () => [],
  canReply: false,
  startReply: vi.fn(),
  toggleReaction: vi.fn(),
  canReact: false,
  openThread: null,
  retry: vi.fn(),
  discard: vi.fn(),
  replay: null,
  jumpTo: vi.fn(),
  act: null,
  readerIds: null,
};

/** What the conversation checks of its list (`conversation-checks.spec.tsx`). */
const CHECKS: ConversationChecks = {
  send: (going) => going(""),
  letGo: vi.fn(),
  changed: vi.fn(),
  setList: vi.fn(),
  moved: vi.fn(),
  setTypists: vi.fn(),
};

/** Read up to 10:30; two messages from others since. */
const MARK: NewMessagesMark = {
  lastReadAt: "2026-12-03T10:30:00Z",
  count: 2,
};

function draw(
  messages: ChatMessage[],
  overrides: Partial<Parameters<typeof Timeline>[0]> = {},
  wrapper?: ComponentType<{ children: ReactNode }>,
) {
  const loadOlder = vi.fn();
  const timeline = (extra: Partial<Parameters<typeof Timeline>[0]> = {}) => (
    <Timeline
      channelId="general"
      name="general"
      rows={rows(messages)}
      heldCount={0}
      kit={KIT}
      mark={MARK}
      onMarkRead={vi.fn()}
      inFront
      hasOlder={false}
      olderFillsIn={false}
      olderMayHoldCursor={false}
      isLoadingOlder={false}
      olderError={false}
      loadOlder={loadOlder}
      follow={0}
      endJump={vi.fn()}
      checks={CHECKS}
      {...overrides}
      {...extra}
    />
  );
  const view = render(timeline(), { wrapper });
  return {
    loadOlder,
    /** Draws it again with other props, as the conversation would. */
    redraw: (extra: Partial<Parameters<typeof Timeline>[0]>) =>
      view.rerender(timeline(extra)),
  };
}

/** The row the "New" line sits over, by its words. */
function rowUnderNewLine(): string | null {
  const line = screen.queryByRole("separator", {
    name: NEW_MESSAGES_DIVIDER_LABEL,
  });
  return line?.nextElementSibling?.textContent ?? null;
}

describe("Timeline's New line", () => {
  it("sits over the first message someone else sent after the read cursor, not your own", () => {
    draw([
      message("a", "10:00"),
      message("mine", "11:00", { sender_id: VIEWER }),
      message("b", "11:30"),
      message("c", "12:00"),
    ]);
    expect(rowUnderNewLine()).toContain("words of b");
    expect(screen.getByText(MESSAGE_WORDS.newDivider)).toBeTruthy();
  });

  it("passes over a deleted message and an imported one, which the count leaves out", () => {
    draw([
      message("a", "10:00"),
      message("gone", "11:00", { is_deleted: true }),
      message("old", "11:15", { kind: "imported" }),
      message("b", "11:30"),
    ]);
    expect(rowUnderNewLine()).toContain("words of b");
  });

  it("draws no line when the conversation opened with nothing unread", () => {
    draw([message("a", "10:00"), message("b", "11:30")], { mark: null });
    expect(rowUnderNewLine()).toBeNull();
  });

  it("opens on the line", () => {
    draw([message("a", "10:00"), message("b", "11:30"), message("c", "12:00")]);
    expect(
      scrolledRows().map((node) => node.getAttribute("data-row-index")),
    ).toContain("1");
  });

  it("pages back for the line when every loaded message is newer and there are older ones", () => {
    const { loadOlder } = draw([message("b", "11:30"), message("c", "12:00")], {
      hasOlder: true,
      olderMayHoldCursor: true,
    });
    expect(rowUnderNewLine()).toBeNull();
    expect(loadOlder).toHaveBeenCalled();
  });

  it("ends the run above the line, so its bubble rounds and wears the face (Bubbles)", () => {
    // One sender's run across the line: only its last row ends the run.
    const run = [
      message("a", "10:00"),
      message("b", "10:31"),
      message("c", "10:32"),
    ];
    draw(run, {
      kit: { ...KIT, density: "bubbles" },
      rows: run.map((entry, index) => ({
        row: { message: entry, visibility: "visible" as const },
        startsDay: index === 0,
        startsRun: index === 0,
        endsRun: index === run.length - 1,
      })),
    });
    expect(rowUnderNewLine()).toContain("words of b");
    const faceIn = (id: string) =>
      document
        .querySelector(`[data-message-id="${id}"]`)
        ?.querySelector(".ui-face-frame") ?? null;
    // Above the line: the run's end, face and round bottom corner.
    expect(faceIn("a")).not.toBeNull();
    expect(
      document.querySelector(
        '[data-message-id="a"] [data-slot="bubble-theirs"]',
      )?.className,
    ).not.toContain("ui-bubble-frame--below-theirs");
    // Under it a new run starts; its last row wears the face.
    expect(faceIn("b")).toBeNull();
    expect(faceIn("c")).not.toBeNull();
  });

  it("puts the line over the first message when nothing older is left to load", () => {
    const { loadOlder } = draw([message("b", "11:30"), message("c", "12:00")]);
    expect(rowUnderNewLine()).toContain("words of b");
    expect(loadOlder).not.toHaveBeenCalled();
  });
});

describe("the edge Timeline's messages keep", () => {
  it.each([
    ["fill", "fr:px-pane-pad"],
    ["side", "fr:px-side-pane-pad"],
  ] as const)("is the title's, in a %s pane", (paneWidth, edge) => {
    draw([message("a", "10:00")], { mark: null }, ({ children }) => (
      <Pane width={paneWidth}>{children}</Pane>
    ));
    expect(screen.getByRole("list").parentElement).toHaveClass(edge);
  });
});

describe("where Timeline's messages rest (#9180)", () => {
  // jsdom lays nothing out: the list here is as tall as each test says.
  const size = { list: 600, rows: 0 };
  let resized: () => void = () => {};
  const spies: Array<{ mockRestore: () => void }> = [];
  beforeEach(() => {
    spies.push(
      vi
        .spyOn(HTMLElement.prototype, "clientHeight", "get")
        .mockImplementation(() => size.list),
      vi
        .spyOn(HTMLElement.prototype, "scrollHeight", "get")
        .mockImplementation(() => Math.max(size.list, size.rows)),
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(changed: () => void) {
          resized = changed;
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    for (const spy of spies.splice(0)) spy.mockRestore();
    vi.unstubAllGlobals();
  });
  const list = () =>
    screen.getByRole("list", {
      name: CHANNEL_VIEW_WORDS.conversation("general"),
    });
  /** jsdom keeps any number it is given; a browser stops at the end. */
  const scrolled = () =>
    Math.min(
      list().parentElement!.scrollTop,
      Math.max(0, size.rows - size.list),
    );
  const said = (count: number) =>
    Array.from({ length: count }, (_, at) =>
      message(`m${at}`, `10:${String(at).padStart(2, "0")}`),
    );

  it("starts a short conversation at the top, with nothing pushing it to the foot", () => {
    size.rows = 180;
    draw(said(3), { mark: null });
    expect(list().className).not.toMatch(/justify-end|min-h-full/);
    expect(scrolled()).toBe(0);
  });

  it("rests on the newest from the message that takes it past the pane", () => {
    size.rows = 580;
    const { redraw } = draw(said(9), { mark: null });
    expect(scrolled()).toBe(0);
    size.rows = 640;
    redraw({ rows: rows(said(10)) });
    expect(scrolled()).toBe(40);
  });

  it("rests on the newest when a photo or a taller composer takes it past the pane", () => {
    size.rows = 580;
    draw(said(9), { mark: null });
    size.rows = 900;
    act(() => resized());
    expect(scrolled()).toBe(300);
    size.list = 500;
    act(() => resized());
    expect(scrolled()).toBe(400);
    size.list = 600;
  });

  it("rests a long one on the composer while its older messages are still to fill in", () => {
    size.rows = 180;
    draw(said(3), { mark: null, hasOlder: true, olderFillsIn: true });
    expect(list().className).toMatch(/justify-end/);
    expect(list().className).toMatch(/min-h-full/);
  });

  it("opens a long conversation at its newest", () => {
    size.rows = 2400;
    draw(said(40), { mark: null });
    expect(scrolled()).toBe(1800);
  });
});

describe("a pane that changes width under the messages", () => {
  // jsdom lays nothing out: forty rows here, each as tall as its words wrap
  // at the pane's width, and a scroll position that stops where a browser's
  // does.
  const COUNT = 40;
  const VIEW = 600;
  const pane = { width: 720, top: 0 };
  const rowHeight = () => (pane.width > 400 ? 60 : pane.width > 0 ? 100 : 0);
  const end = () => COUNT * rowHeight() - VIEW;
  let resized: () => void = () => {};
  const scroller = () => screen.getByRole("list").parentElement as HTMLElement;
  const jumpPill = () =>
    screen.queryByRole("button", { name: /jump to latest/i });
  /** The row at the top of the pane, and how far down it the pane begins. */
  const atTop = () => pane.top / rowHeight();
  const MESSAGES = Array.from({ length: COUNT }, (_, at) =>
    message(`m${at}`, `10:${String(at).padStart(2, "0")}`),
  );

  beforeEach(() => {
    pane.width = 720;
    pane.top = 0;
    const proto = HTMLElement.prototype;
    vi.spyOn(proto, "clientWidth", "get").mockImplementation(() => pane.width);
    vi.spyOn(proto, "clientHeight", "get").mockImplementation(() =>
      pane.width > 0 ? VIEW : 0,
    );
    vi.spyOn(proto, "scrollHeight", "get").mockImplementation(
      () => COUNT * rowHeight(),
    );
    Object.defineProperty(proto, "scrollTop", {
      configurable: true,
      get: () => pane.top,
      set: (value: number) => {
        pane.top = Math.max(0, Math.min(value, end()));
      },
    });
    vi.spyOn(proto, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const index = this.dataset.rowIndex;
      const height = index ? rowHeight() : VIEW;
      const top = index ? Number(index) * height - pane.top : 0;
      return { top, height, bottom: top + height } as DOMRect;
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(changed: () => void) {
          resized = changed;
        }
        observe() {}
        disconnect() {}
      },
    );
    draw(MESSAGES, { mark: null });
    // The first message's day is a row of its own, and none of this is
    // about it.
    document.querySelector("[data-day-line]")!.remove();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    // The element's own again, from the prototype above this one.
    Reflect.deleteProperty(HTMLElement.prototype, "scrollTop");
  });

  /**
   * The rows wrap again, the browser moves the list with them, and the list
   * hears that as a scroll before it hears its new size.
   */
  const wrapAt = (width: number, movedTo: number) => {
    pane.width = width;
    pane.top = movedTo;
    fireEvent.scroll(scroller());
    act(() => resized());
    fireEvent.scroll(scroller());
  };

  it("stays at the newest, to the side and back", () => {
    expect(pane.top).toBe(end());
    wrapAt(364, 2900);
    expect(pane.top).toBe(end());
    expect(jumpPill()).toBeNull();
    wrapAt(720, 1700);
    expect(pane.top).toBe(end());
    expect(jumpPill()).toBeNull();
  });

  it("keeps the message at the top of one scrolled up", () => {
    pane.top = 630;
    fireEvent.scroll(scroller());
    expect(atTop()).toBe(10.5);
    wrapAt(364, 630);
    expect(atTop()).toBe(10.5);
    expect(jumpPill()).not.toBeNull();
    wrapAt(720, 1050);
    expect(atTop()).toBe(10.5);
  });

  it("keeps it while the conversation is out of sight", () => {
    pane.top = 630;
    fireEvent.scroll(scroller());
    // At no size the browser takes it to its top, and it hears that too.
    wrapAt(0, 0);
    wrapAt(364, 0);
    expect(atTop()).toBe(10.5);
    expect(jumpPill()).not.toBeNull();
  });

  it("keeps it as it is shown again at the width it had, where the browser moved it", () => {
    pane.top = 630;
    fireEvent.scroll(scroller());
    wrapAt(0, 0);
    wrapAt(720, 1400);
    expect(atTop()).toBe(10.5);
  });

  /** The conversation gone from the page, and then drawn afresh. */
  const drawnAgain = (cameBack: boolean) => {
    cleanup();
    vi.mocked(scrollWithin).mockClear();
    pane.top = 0;
    draw(MESSAGES, { mark: MARK }, ({ children }) => (
      <PaneFrameContext value={{ cameBack: () => cameBack } as PaneFrame}>
        {children}
      </PaneFrameContext>
    ));
  };

  it("is at the message it was left at when it is come back to, whatever is new and however wide", () => {
    pane.top = 630;
    fireEvent.scroll(scroller());
    pane.width = 364;
    drawnAgain(true);
    expect(atTop()).toBe(10.5);
    expect(rowUnderNewLine()).not.toBeNull();
    expect(scrolledRows()).toEqual([]);
    // And is left from there as it was the first time.
    drawnAgain(true);
    expect(atTop()).toBe(10.5);
  });

  it("is still at the newest when it was left there", () => {
    pane.top = 630;
    fireEvent.scroll(scroller());
    pane.top = end();
    fireEvent.scroll(scroller());
    drawnAgain(true);
    expect(pane.top).toBe(end());
    expect(scrolledRows()).toEqual([]);
  });

  it("opens at its newest, or what is new, when it is opened and not come back to", () => {
    pane.top = 630;
    fireEvent.scroll(scroller());
    drawnAgain(false);
    expect(pane.top).toBe(end());
    expect(scrolledRows()).not.toEqual([]);
  });
});

describe("Timeline's older history (#7421)", () => {
  // jsdom lays nothing out, so each test here gives every element the
  // heights a list of its size would have on screen.
  const spies: Array<{ mockRestore: () => void }> = [];
  function layOut(clientHeight: number, scrollHeight: number) {
    spies.push(
      vi
        .spyOn(HTMLElement.prototype, "clientHeight", "get")
        .mockReturnValue(clientHeight),
      vi
        .spyOn(HTMLElement.prototype, "scrollHeight", "get")
        .mockReturnValue(scrollHeight),
    );
  }
  afterEach(() => {
    for (const spy of spies.splice(0)) spy.mockRestore();
  });

  it("reads older history while the rows don't fill the list", () => {
    layOut(600, 200);
    const { loadOlder } = draw([message("c", "12:00")], {
      hasOlder: true,
      mark: null,
    });
    expect(loadOlder).toHaveBeenCalled();
  });

  it("reads nothing more once the rows fill the list", () => {
    layOut(600, 2400);
    const { loadOlder } = draw([message("c", "12:00")], {
      hasOlder: true,
      mark: null,
    });
    expect(loadOlder).not.toHaveBeenCalled();
  });

  it("reads nothing in a hidden pane, which lays out no height at all", () => {
    layOut(0, 0);
    const { loadOlder } = draw([message("c", "12:00")], {
      hasOlder: true,
      mark: null,
    });
    expect(loadOlder).not.toHaveBeenCalled();
  });

  it("keeps reading older history once the read cursor is loaded, with the line in place", () => {
    layOut(600, 200);
    const { loadOlder } = draw([message("b", "11:30"), message("c", "12:00")], {
      hasOlder: true,
      olderMayHoldCursor: false,
    });
    expect(rowUnderNewLine()).toContain("words of b");
    expect(loadOlder).toHaveBeenCalled();
  });

  it("pages back on a scroll to the top once the read cursor is loaded", () => {
    layOut(600, 2400);
    const { loadOlder } = draw([message("b", "11:30"), message("c", "12:00")], {
      hasOlder: true,
      olderMayHoldCursor: false,
    });
    expect(loadOlder).not.toHaveBeenCalled();
    const list = screen.getByRole("list").parentElement as HTMLElement;
    list.scrollTop = 0;
    fireEvent.scroll(list);
    expect(loadOlder).toHaveBeenCalled();
  });

  it("reads nothing while a read is out, after one failed, or with no history left", () => {
    layOut(600, 200);
    for (const props of [
      { hasOlder: true, isLoadingOlder: true },
      { hasOlder: true, olderError: true },
      { hasOlder: false },
    ]) {
      const { loadOlder } = draw([message("c", "12:00")], {
        mark: null,
        ...props,
      });
      expect(loadOlder).not.toHaveBeenCalled();
      cleanup();
    }
  });
});

describe("the floating day (#9021)", () => {
  const box = (top: number, height: number) =>
    ({ top, height, bottom: top + height }) as DOMRect;
  /** The list, with its first message's day line scrolled off the top. */
  function scrolledPastItsDay() {
    draw([message("a", "10:00"), message("b", "11:00")], { mark: null });
    const list = screen.getByRole("list").parentElement as HTMLElement;
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue(box(0, 400));
    vi.spyOn(list, "clientHeight", "get").mockReturnValue(400);
    vi.spyOn(list, "scrollHeight", "get").mockReturnValue(2000);
    list.querySelectorAll<HTMLElement>("[data-row-index]").forEach((row, n) => {
      row.getBoundingClientRect = () => box(n * 60 - 10, 60);
    });
    const line = list.querySelector<HTMLElement>("[data-day-line]")!;
    line.getBoundingClientRect = () => box(-40, 30);
    return (top: number, how?: "wheel") => {
      if (how) fireEvent.wheel(list);
      list.scrollTop = top;
      fireEvent.scroll(list);
      act(() => vi.advanceTimersByTime(20));
    };
  }
  const day = () => document.querySelector('[data-slot="floating-day"]');
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows while the list moves, and goes once it is at rest", () => {
    const scrollTo = scrolledPastItsDay();
    scrollTo(700, "wheel");
    expect(day()?.textContent).toBe(
      dayDividerLabel(message("a", "10:00").created_at),
    );
    expect(day()?.getAttribute("data-shown")).toBe("true");
    act(() => vi.advanceTimersByTime(LIST_RESTS_AFTER_MS));
    expect(day()?.getAttribute("data-shown")).toBe("false");
  });

  it("stays away while the list moves by itself, as it does on opening", () => {
    const scrollTo = scrolledPastItsDay();
    scrollTo(700);
    expect(day()?.getAttribute("data-shown")).toBe("false");
  });
});

describe("a scroll (#9145)", () => {
  it("draws no message again as other messages come on screen", () => {
    askTurns.places = [
      { id: "t1", origin: { channelId: "general", at: "", after: "client-a" } },
    ];
    const onVisibleMessages = vi.fn();
    draw([message("a", "10:00"), message("b", "11:00")], {
      mark: null,
      onVisibleMessages,
    });
    const list = screen.getByRole("list").parentElement as HTMLElement;
    const box = (top: number) =>
      ({ top, height: 100, bottom: top + 100 }) as DOMRect;
    list.getBoundingClientRect = () => box(0);
    Object.defineProperty(list, "clientHeight", { value: 100 });
    list.querySelectorAll<HTMLElement>("[data-row-index]").forEach((row, n) => {
      row.getBoundingClientRect = () => box(n * 100 - list.scrollTop);
    });
    fireEvent.scroll(list);
    expect(onVisibleMessages).toHaveBeenLastCalledWith(["a"]);
    const drawn = askTurns.drawn;
    list.scrollTop = 100;
    fireEvent.scroll(list);
    expect(onVisibleMessages).toHaveBeenLastCalledWith(["b"]);
    expect(askTurns.drawn).toBe(drawn);
    askTurns.places = [];
  });
});

describe("a day's line over midnight", () => {
  afterEach(() => vi.useRealTimers());

  it("says Yesterday once the day has turned, with nothing new in the list", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 3, 23, 59) });
    const sent = new Date(2026, 11, 3, 12).toISOString();
    draw([message("a", "10:00", { created_at: sent })], { mark: null });
    expect(screen.getByText("Today")).toBeTruthy();
    act(() => vi.advanceTimersByTime(5 * 60 * 1000));
    expect(screen.getByText("Yesterday")).toBeTruthy();
  });
});

describe("Timeline's other lines", () => {
  it("counts the messages held back from blocked members", () => {
    draw([message("a", "10:00")], { heldCount: 2 });
    expect(screen.getByText(MESSAGE_WORDS.hiddenCount(2))).toBeTruthy();
  });

  it("offers Try again when older messages failed to load", () => {
    const { loadOlder } = draw([message("a", "10:00")], {
      olderError: true,
      mark: null,
    });
    expect(screen.getByText(CHANNEL_VIEW_WORDS.olderFailed)).toBeTruthy();
    screen.getByRole("button", { name: CHANNEL_VIEW_WORDS.tryAgain }).click();
    expect(loadOlder).toHaveBeenCalledTimes(1);
  });
});

describe("who moved in (#6560)", () => {
  const JORDAN = {
    id: "m1",
    name: "Jordan Reyes",
    at: "2026-12-03T10:15:00Z",
    photo: null,
  };

  it("breaks a sender's run around the tile (Bubbles, #6960)", () => {
    const run = [message("a", "10:00"), message("b", "10:30")];
    draw(run, {
      mark: null,
      movedIn: [JORDAN],
      kit: { ...KIT, density: "bubbles" },
      rows: run.map((entry, index) => ({
        row: { message: entry, visibility: "visible" as const },
        startsDay: index === 0,
        startsRun: index === 0,
        endsRun: index === run.length - 1,
      })),
    });
    const row = (id: string) =>
      document.querySelector<HTMLElement>(`[data-message-id="${id}"]`)!;
    expect(row("a").querySelector(".ui-face-frame")).not.toBeNull();
    expect(row("b").textContent).toContain("Jordan Hale");
  });

  it("draws a room tile where the member moved in, between the messages either side", () => {
    draw([message("a", "10:00"), message("b", "10:30")], {
      mark: null,
      movedIn: [JORDAN],
    });
    const tile = screen.getByText(JOIN_WORDS.movedIn("Jordan Reyes"));
    const before = screen.getByText("words of a");
    const after = screen.getByText("words of b");
    expect(
      before.compareDocumentPosition(tile) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      tile.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("draws it after the last message when nothing came since", () => {
    draw([message("a", "10:00")], {
      mark: null,
      movedIn: [{ ...JORDAN, at: "2026-12-03T11:00:00Z" }],
    });
    expect(screen.getByText(JOIN_WORDS.movedIn("Jordan Reyes"))).toBeTruthy();
  });

  // Noon, so the viewer's local day is the date written, in any zone.
  const on = (id: string, day: string) =>
    message(id, "10:00", { created_at: `2026-12-${day}T12:00:00Z` });

  it("shows a tile under its own day, before the next day's line", () => {
    const messages = [on("a", "01"), on("b", "02")];
    draw(messages, {
      mark: null,
      rows: decorateThread(
        messages.map((entry) => ({
          message: entry,
          visibility: "visible" as const,
        })),
      ),
      movedIn: [{ ...JORDAN, at: "2026-12-01T18:00:00Z" }],
    });
    const tile = screen.getByText(JOIN_WORDS.movedIn("Jordan Reyes"));
    const nextDay = screen.getByText(dayDividerLabel(messages[1]!.created_at));
    expect(
      tile.compareDocumentPosition(nextDay) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("gives a tile its own day line when nobody wrote that day", () => {
    const messages = [on("a", "01"), on("b", "03")];
    draw(messages, {
      mark: null,
      rows: decorateThread(
        messages.map((entry) => ({
          message: entry,
          visibility: "visible" as const,
        })),
      ),
      movedIn: [{ ...JORDAN, at: "2026-12-02T12:00:00Z" }],
    });
    const ownDay = screen.getByText(dayDividerLabel("2026-12-02T12:00:00Z"));
    const tile = screen.getByText(JOIN_WORDS.movedIn("Jordan Reyes"));
    const nextDay = screen.getByText(dayDividerLabel(messages[1]!.created_at));
    expect(
      ownDay.compareDocumentPosition(tile) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      tile.compareDocumentPosition(nextDay) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("a tile on the next message's day draws that day's line once, above itself", () => {
    const messages = [on("a", "01"), on("b", "02")];
    draw(messages, {
      mark: null,
      rows: decorateThread(
        messages.map((entry) => ({
          message: entry,
          visibility: "visible" as const,
        })),
      ),
      movedIn: [{ ...JORDAN, at: "2026-12-02T09:00:00Z" }],
    });
    const lines = screen.getAllByText(dayDividerLabel(messages[1]!.created_at));
    expect(lines).toHaveLength(1);
    const tile = screen.getByText(JOIN_WORDS.movedIn("Jordan Reyes"));
    expect(
      lines[0]!.compareDocumentPosition(tile) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("leaves it out while older history may still hold its place", () => {
    draw([message("a", "10:30")], {
      mark: null,
      hasOlder: true,
      movedIn: [JORDAN],
    });
    expect(screen.queryByText(JOIN_WORDS.movedIn("Jordan Reyes"))).toBeNull();
  });
});

describe("a jump's landing (#6450)", () => {
  const MESSAGES = [
    message("a", "10:00"),
    message("b", "10:10"),
    message("c", "10:20"),
  ];
  /** The rows a scroll went to, by the message each holds. */
  const scrolledTo = () =>
    scrolledRows().map(
      (node) =>
        node
          .querySelector("[data-message-id]")
          ?.getAttribute("data-message-id") ?? null,
    );

  it("scrolls to the message a jump reached, in the middle, and lights its row", () => {
    draw(MESSAGES, { mark: null, landing: { id: "b", key: 1 } });
    expect(scrolledTo()).toEqual(["b"]);
    const [row, options] = vi.mocked(scrollWithin).mock.calls[0] ?? [];
    expect(options).toMatchObject({ block: "center" });
    // Its own list scrolls, the one holding the row, and nothing around it.
    expect(options?.container?.className).toContain("fr:overflow-y-auto");
    expect(options?.container?.contains(row as Node)).toBe(true);
    const lit = [...document.querySelectorAll("[data-message-id]")].filter(
      (row) => row.className.includes("ui-message-frame-row--fill-jump"),
    );
    expect(lit.map((row) => row.getAttribute("data-message-id"))).toEqual([
      "b",
    ]);
  });

  it("doesn't scroll back to it when a new message lands, and does for a new jump to it", () => {
    const { redraw } = draw(MESSAGES, {
      mark: null,
      landing: { id: "b", key: 1 },
    });
    redraw({ rows: rows([...MESSAGES, message("d", "10:30")]) });
    expect(scrolledTo()).toEqual(["b"]);
    redraw({ landing: { id: "b", key: 2 } });
    expect(scrolledTo()).toEqual(["b", "b"]);
  });

  it("isn't pulled to the New line over the message a jump reached", () => {
    // Unread from 10:30: without the jump, the open lands on the New line.
    const unread = [
      message("a", "10:00"),
      message("b", "10:40"),
      message("c", "10:50"),
    ];
    draw(unread, { landing: { id: "a", key: 1 }, jumping: true });
    expect(scrolledTo()).toEqual(["a"]);
    cleanup();
    vi.mocked(scrollWithin).mockClear();
    draw(unread);
    expect(scrolledTo()).toEqual(["b"]);
  });

  it("lights nothing once the jump is over", () => {
    const { redraw } = draw(MESSAGES, {
      mark: null,
      landing: { id: "b", key: 1 },
    });
    redraw({ landing: null });
    expect(
      [...document.querySelectorAll("[data-message-id]")].some((row) =>
        row.className.includes("ui-message-frame-row--fill-jump"),
      ),
    ).toBe(false);
  });
});

describe("reply quotes", () => {
  const READY: BlockState = {
    status: "ready",
    ids: new Set(),
    unblocked: new Set(),
    cleared: new Set(),
  };

  /** A conversation's timeline with its replies' quotes, as the pane reads them. */
  function Quoted({
    messages,
    names,
  }: {
    messages: ChatMessage[];
    names: Record<string, string>;
  }) {
    const authorOf = useMemo(
      () => (entry: ChatMessage) => ({
        name: (entry.sender_id && names[entry.sender_id]) || "Unknown",
        src: null,
        tint: null,
      }),
      [names],
    );
    const quotes = useReplyQuotes<string>({
      messages,
      blockState: READY,
      viewerId: VIEWER,
      authorOf,
    });
    return (
      <Timeline
        channelId="general"
        name="general"
        rows={rows(messages)}
        heldCount={0}
        kit={{ ...KIT, authorOf, quotes }}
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
        endJump={vi.fn()}
        checks={CHECKS}
      />
    );
  }

  it("shows the quote once the parent loads, updates on edit or delete, and shows a renamed parent author's new name", () => {
    const reply = {
      ...message("m-reply", "10:15"),
      sender_id: "member-3",
      reply_to_id: "m-parent",
      content: "sounds good",
    };
    const parent = {
      ...message("m-parent", "10:10"),
      sender_id: "member-2",
      content: "bring chairs to the hall",
    };

    const view = render(
      <Quoted messages={[reply]} names={{ "member-2": "Maya Kim" }} />,
    );
    // Further back than what is loaded: a press reads back for it.
    expect(
      screen.getByRole("button", {
        name: new RegExp(MESSAGE_WORDS.earlierMessage),
      }),
    ).toBeInTheDocument();

    // Parent arrives via loadOlder
    view.rerender(
      <Quoted messages={[parent, reply]} names={{ "member-2": "Maya Kim" }} />,
    );
    expect(screen.queryByText(MESSAGE_WORDS.earlierMessage)).toBeNull();
    expect(
      screen.getByRole("button", {
        name: /Maya Kim.*bring chairs to the hall/,
      }),
    ).toBeInTheDocument();

    // Parent author is renamed while message objects stay identical
    view.rerender(
      <Quoted messages={[parent, reply]} names={{ "member-2": "Maya Park" }} />,
    );
    expect(
      screen.getByRole("button", {
        name: /Maya Park.*bring chairs to the hall/,
      }),
    ).toBeInTheDocument();

    // Parent is edited
    const edited = { ...parent, content: "bring tables instead" };
    view.rerender(
      <Quoted messages={[edited, reply]} names={{ "member-2": "Maya Park" }} />,
    );
    expect(
      screen.getByRole("button", { name: /Maya Park.*bring tables instead/ }),
    ).toBeInTheDocument();

    // Parent is deleted: named, said so, and nothing to go to.
    const deleted = { ...edited, is_deleted: true, content: "" };
    view.rerender(
      <Quoted
        messages={[deleted, reply]}
        names={{ "member-2": "Maya Park" }}
      />,
    );
    const quote = document.querySelector(".ui-reply-quote-frame");
    expect(quote).toHaveTextContent(`Maya Park${DELETED_MESSAGE_PLACEHOLDER}`);
    expect(within(quote as HTMLElement).queryByRole("button")).toBeNull();
  });
});

describe("what this member asked Frapp here (#7370)", () => {
  afterEach(() => {
    askTurns.places = [];
  });

  it("breaks a sender's run around a turn drawn inside it (Bubbles, #6960)", () => {
    askTurns.places = [
      {
        id: "t1",
        origin: {
          channelId: "general",
          at: "2026-12-03T10:01:00Z",
          after: "client-a",
        },
      },
    ];
    const run = [message("a", "10:00"), message("b", "10:02")];
    draw(run, {
      mark: null,
      kit: { ...KIT, density: "bubbles" },
      rows: run.map((entry, index) => ({
        row: { message: entry, visibility: "visible" as const },
        startsDay: index === 0,
        startsRun: index === 0,
        endsRun: index === run.length - 1,
      })),
    });
    const row = (id: string) =>
      document.querySelector<HTMLElement>(`[data-message-id="${id}"]`)!;
    // Above the turn the run ends: a face, a round bottom corner.
    expect(row("a").querySelector(".ui-face-frame")).not.toBeNull();
    expect(
      row("a").querySelector('[data-slot="bubble-theirs"]')!.className,
    ).not.toContain("ui-bubble-frame--below-theirs");
    // Under it one starts again: the sender's name, a round top corner.
    expect(row("b").textContent).toContain("Jordan Hale");
    expect(
      row("b").querySelector('[data-slot="bubble-theirs"]')!.className,
    ).not.toContain("ui-bubble-frame--above-theirs");
  });

  it("draws each turn under the message newest when it was asked, and above them all when older", () => {
    askTurns.places = [
      {
        id: "t1",
        origin: {
          channelId: "general",
          at: "2026-12-03T10:05:00Z",
          after: "client-a",
        },
      },
      {
        id: "t2",
        origin: {
          channelId: "general",
          at: "2026-12-03T09:00:00Z",
          after: null,
        },
      },
    ];
    const { redraw } = draw([message("a", "10:00"), message("b", "10:10")]);
    const order = () =>
      Array.from(
        document.querySelectorAll("[data-ask-turn], [data-row-index]"),
      ).map((node) => node.getAttribute("data-ask-turn") ?? node.textContent);
    expect(order()[0]).toBe("t2");
    expect(order()[2]).toBe("t1");
    // A new message lands under the turn, never above it.
    redraw({
      rows: rows([
        message("a", "10:00"),
        message("b", "10:10"),
        message("c", "10:20"),
      ]),
    });
    expect(order()[2]).toBe("t1");
    expect(order()).toHaveLength(5);
  });
});

describe("what this member just sent or asked stays in view (#8076)", () => {
  // jsdom lays nothing out: the list is 400 tall and holds `height`, and
  // its scroll position clamps the way a browser's does.
  const spies: Array<{ mockRestore: () => void }> = [];
  const box = { height: 2000, top: 0 };
  beforeEach(() => {
    box.height = 2000;
    box.top = 0;
    spies.push(
      vi
        .spyOn(HTMLElement.prototype, "clientHeight", "get")
        .mockReturnValue(400),
      vi
        .spyOn(HTMLElement.prototype, "scrollHeight", "get")
        .mockImplementation(() => box.height),
      vi
        .spyOn(HTMLElement.prototype, "scrollTop", "get")
        .mockImplementation(() => box.top),
      vi
        .spyOn(HTMLElement.prototype, "scrollTop", "set")
        .mockImplementation((value: number) => {
          box.top = Math.max(0, Math.min(value, box.height - 400));
        }),
    );
  });
  afterEach(() => {
    for (const spy of spies.splice(0)) spy.mockRestore();
    askTurns.places = [];
  });

  const turn = (id: string) => ({
    id,
    origin: {
      channelId: "general",
      at: "2026-12-03T10:05:00Z",
      after: "client-a",
    },
  });
  const scroller = () => screen.getByRole("list").parentElement as HTMLElement;
  const jumpPill = () =>
    screen.queryByRole("button", { name: /jump to latest/i });
  let messages: ChatMessage[];
  beforeEach(() => {
    messages = [message("a", "10:00"), message("b", "10:10")];
  });

  it("a turn just asked takes the timeline to the bottom and draws no Jump pill", () => {
    const { redraw } = draw(messages, { mark: null });
    expect(box.top).toBe(1600);
    // The reader scrolls up: the pill offers the way back.
    box.top = 500;
    fireEvent.scroll(scroller());
    expect(jumpPill()).not.toBeNull();
    // They ask Frapp something: asking is sending.
    askTurns.places = [turn("t1")];
    redraw({ rows: rows(messages) });
    expect(box.top).toBe(1600);
    expect(jumpPill()).toBeNull();
  });

  it("what this member sends takes them to it from wherever they had scrolled, and nothing else does", () => {
    const { redraw } = draw(messages, { mark: null });
    const scrollUp = () => {
      box.top = 500;
      fireEvent.scroll(scroller());
    };
    const own = { sender_id: VIEWER } as const;
    scrollUp();
    // From someone else, or from this member's phone.
    messages.push(message("c", "10:20"), message("d", "10:21", own));
    redraw({ rows: rows(messages) });
    expect(box.top).toBe(500);
    // One of theirs from before, still unsent, that the outbox put back.
    messages.push(message("e", "10:22", { ...own, _status: "pending" }));
    redraw({ rows: rows(messages) });
    expect(box.top).toBe(500);
    redraw({ rows: rows(messages), follow: 1 });
    expect(box.top).toBe(1600);
    // It lands, and grows the list under them.
    box.height = 2100;
    messages.push(message("f", "10:23", { ...own, _status: "pending" }));
    redraw({ rows: rows(messages), follow: 1 });
    expect(box.top).toBe(1700);
    // The server has it: it isn't sent a second time.
    scrollUp();
    messages[5] = message("f", "10:23", own);
    redraw({ rows: rows(messages), follow: 1 });
    expect(box.top).toBe(500);
  });

  const unsent = () =>
    message("mine", "11:40", { sender_id: VIEWER, _status: "pending" });
  describe.each<[string, number, () => void]>([
    ["sent a message", 1, () => void messages.push(unsent())],
    ["asked Frapp", 0, () => void (askTurns.places = [turn("t1")])],
  ])("once they %s", (_what, follow, sendOrAsk) => {
    // All of these are unread, and so are older ones that aren't loaded yet.
    const older = [message("a", "10:00"), message("b", "10:40")];
    beforeEach(() => {
      messages = [message("c", "11:00"), message("d", "11:30")];
      vi.mocked(scrollWithin).mockClear();
    });
    const endJump = vi.fn();
    const go = (redraw: ReturnType<typeof draw>["redraw"]) => {
      endJump.mockClear();
      sendOrAsk();
      redraw({ rows: rows(messages), endJump, follow });
      expect(endJump).toHaveBeenCalled();
    };
    const stayed = () => {
      expect(rowUnderNewLine()).not.toBeNull();
      expect(scrollWithin).not.toHaveBeenCalled();
      expect(box.top).toBe(1600);
    };

    it("stay there when the count of what they hadn't read comes in after", () => {
      const { redraw } = draw(messages, { mark: null, endJump });
      go(redraw);
      redraw({ rows: rows(messages), mark: MARK, follow });
      stayed();
    });

    it.each([
      ["the conversation opened on", false],
      ["they pressed the pill for", true],
    ])(
      "stay there when the older messages land that the line %s is among",
      (_why, pressed) => {
        const reading = { hasOlder: true, olderMayHoldCursor: true, endJump };
        const { redraw, loadOlder } = draw(messages, reading);
        expect(loadOlder).toHaveBeenCalled();
        if (pressed) {
          fireEvent.click(
            screen.getByRole("button", {
              name: newMessagesPillLabel(MARK.count, "up"),
            }),
          );
        }
        go(redraw);
        redraw({
          rows: rows([...older, ...messages]),
          hasOlder: false,
          olderMayHoldCursor: false,
          follow,
        });
        stayed();
      },
    );
  });

  it("stays at one sent before the first rows were here, and gives up a jump", () => {
    const endJump = vi.fn();
    draw([message("c", "11:00"), unsent()], { endJump, follow: 1 });
    expect(rowUnderNewLine()).not.toBeNull();
    expect(box.top).toBe(1600);
    expect(endJump).toHaveBeenCalledOnce();
  });

  it("still opens on the New line, and keeps a jump, over one from before that is still unsent", () => {
    const endJump = vi.fn();
    const inHistory = { hasOlder: true, olderMayHoldCursor: true };
    const newer = [message("c", "11:00"), message("d", "11:30")];
    const opens: Array<(redraw: ReturnType<typeof draw>["redraw"]) => void> = [
      // The count of what they hadn't read comes in after it.
      (redraw) => redraw({ rows: rows([...newer, unsent()]), mark: MARK }),
      // It was put back before the page the line is on.
      (redraw) => {
        redraw({ rows: rows([...newer, unsent()]), mark: MARK, ...inHistory });
        redraw({
          rows: rows([message("b", "10:20"), ...newer, unsent()]),
          mark: MARK,
        });
      },
    ];
    for (const open of opens) {
      const { redraw } = draw(newer, { mark: null, endJump });
      redraw({ rows: rows([...newer, unsent()]) });
      expect(scrollWithin).not.toHaveBeenCalled();
      open(redraw);
      expect(scrolledRows().map((row) => row.textContent)).toEqual([
        expect.stringContaining("words of c"),
      ]);
      expect(endJump).not.toHaveBeenCalled();
      vi.mocked(scrollWithin).mockClear();
      cleanup();
    }
  });

  it("keeps following the answer as it grows below, past the at-bottom margin at once", () => {
    askTurns.places = [];
    const { redraw } = draw(messages, { mark: null });
    askTurns.places = [turn("t1")];
    redraw({ rows: rows(messages) });
    expect(box.top).toBe(1600);
    // The answer lands 300 taller before the timeline's own scroll is heard.
    box.height = 2300;
    fireEvent.scroll(scroller());
    expect(box.top).toBe(1900);
    expect(jumpPill()).toBeNull();
  });

  it("leaves the reader where they are for turns already there when the channel opened", () => {
    askTurns.places = [turn("t1")];
    const { redraw } = draw(messages, { mark: null });
    box.top = 500;
    fireEvent.scroll(scroller());
    redraw({ rows: rows(messages) });
    expect(box.top).toBe(500);
    expect(jumpPill()).not.toBeNull();
  });
});
