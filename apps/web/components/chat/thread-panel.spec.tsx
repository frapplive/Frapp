import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { cloneElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { normalizeRow, reactionActionType } from "@repo/chat-core/types";
import type { BlockState } from "@repo/chat-core/blocks";
import { lastStubEditorProps, STUB_PICKS } from "@/tests/inline-editor-stub";

const thread = {
  root: null as ChatMessage | null,
  followState: null as "following" | "muted" | null,
  metaError: null,
  isLoading: false,
  repliesError: null,
  retryLoad: vi.fn(),
  messages: [] as ChatMessage[],
  hasOlder: false,
  isLoadingOlder: false,
  loadOlder: vi.fn(),
  typingUsers: [] as readonly string[],
  setFollow: vi.fn(async () => undefined),
  send: vi.fn(async () => ({ error: null as string | null })),
  sendGif: vi.fn(async () => ({ error: null as string | null })),
  retry: vi.fn(async () => ({ error: null as string | null })),
  discard: vi.fn(),
  refreshRoot: vi.fn(),
  emitTyping: vi.fn(),
};
let offline = false;
let gifs = { available: false, provider: "" };

// The picker's own spec covers search; here a button picks one GIF.
const PICKED_GIF = {
  id: "g1",
  title: "wave",
  token: "signed",
  full: { url: "https://static.klipy.com/g1.webp", width: 200, height: 150 },
  preview: {
    url: "https://static.klipy.com/g1-s.webp",
    width: 100,
    height: 75,
  },
};
vi.mock("./gif-picker", () => ({
  GifPickerButton: ({ onPick }: { onPick: (gif: unknown) => void }) => (
    <button type="button" onClick={() => onPick(PICKED_GIF)}>
      Send a GIF
    </button>
  ),
}));

// The reply box is the chat's own editor (#6532), which draws no document in
// jsdom: the shared stub keeps its contract.
vi.mock("./inline-message-editor", async () => ({
  InlineMessageEditor: (await import("@/tests/inline-editor-stub"))
    .StubInlineEditor,
}));

// Chat backgrounds (#3973) read their own query; decoration, not under test here.
vi.mock("./chat-background", () => ({ ChatBackground: () => null }));

// `react-virtuoso` renders nothing in jsdom; stood in by a plain list that
// draws its header and every item, as `message-timeline.spec.tsx` does.
vi.mock("react-virtuoso", async () => {
  const React = await import("react");
  return {
    Virtuoso: React.forwardRef(function Virtuoso({
      data,
      itemContent,
      components,
      context,
    }: {
      data: unknown[];
      itemContent: (index: number, item: unknown) => React.ReactNode;
      components?: {
        Header?: (props: { context?: unknown }) => React.ReactNode;
      };
      context?: unknown;
    }) {
      const Header = components?.Header;
      return (
        <div>
          {Header ? <Header context={context} /> : null}
          {data.map((item, index) => (
            <div key={index}>{itemContent(index, item)}</div>
          ))}
        </div>
      );
    }),
  };
});

// `useAuthorAvatars` needs `FrappClientProvider`, which a bare render lacks.
const rosterCatchUp = vi.hoisted(() =>
  vi.fn<(typists: readonly string[], rows?: readonly unknown[]) => void>(),
);

const scheduled = vi.hoisted(() => ({
  rows: [] as unknown[],
  listFor: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useAuthorAvatars: () => ({ data: {} }),
    // The roster catch-up has its own spec in `@repo/hooks`.
    useRosterCatchUp: rosterCatchUp,
    useGifAvailability: () => gifs,
    useScheduledMessages: (channelId: string, threadRootId?: string) => {
      scheduled.listFor(channelId, threadRootId);
      return { data: scheduled.rows };
    },
  };
});

// Radix mounts an avatar's `<img>` only once the browser loads it, which
// jsdom never does: a marker carrying the `src` stands in.
vi.mock("@/components/ui/avatar", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    AvatarImage: ({ src }: { src?: string }) => (
      <span data-testid="avatar-photo" data-src={src} />
    ),
  };
});

vi.mock("@/lib/chat/use-message-thread", () => ({
  useMessageThread: () => thread,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: offline }),
}));
const toastSpy = vi.hoisted(() => vi.fn());
vi.mock("@/lib/hooks/use-toast", () => ({
  useToast: () => ({ toast: toastSpy }),
}));

import {
  ThreadPanel,
  resetThreadDraftsForTests,
  type ThreadRowWrites,
} from "./thread-panel";

beforeEach(() => resetThreadDraftsForTests());

function row(id: string, senderId: string, content: string): ChatMessage {
  return normalizeRow({
    id,
    channel_id: "c1",
    sender_id: senderId,
    kind: "text",
    content,
    created_at: "2026-11-10T12:00:00.000Z",
  } as never);
}

const names: Record<string, string> = {
  paul: "Paul",
  shawn: "Shawn",
  me: "Winston",
  blocked: "Blocked Person",
};
const readyBlocks: BlockState = {
  status: "ready",
  ids: new Set(["blocked"]),
  unblocked: new Set(),
  cleared: new Set(),
} as unknown as BlockState;

function makeWrites() {
  return {
    react: vi.fn(async () => undefined),
    unreact: vi.fn(async () => undefined),
    edit: vi.fn(async () => undefined),
    delete: vi.fn(async () => undefined),
    removePreview: vi.fn(async () => undefined),
    closePoll: vi.fn(async () => undefined),
    closeCard: vi.fn(async () => undefined),
    act: vi.fn(async () => undefined),
  } satisfies ThreadRowWrites;
}

function renderPanel(
  overrides: Partial<{
    canReply: boolean;
    canPost: boolean;
    heldRoot: ChatMessage | null;
    avatarFor: (id: string) => string | null;
    onClosePanel: () => void;
    beside: boolean;
    askRefusal: (text: string) => string | null;
    onSchedule: (content: string, at: Date) => Promise<void>;
    blockState: BlockState;
    maskedRefresh: Map<string, "refreshing" | "failed">;
    jumpTo: { messageId: string; nonce: number } | null;
  }> = {},
) {
  const onClose = vi.fn();
  const writes = makeWrites();
  const onUnblock = vi.fn();
  const onReloadMasked = vi.fn();
  const element = (
    <ThreadPanel
      channelId="c1"
      channelName="announcements"
      rootId="root"
      viewerId="me"
      nameFor={(id) => names[id] ?? null}
      typistLabelFor={(id) => names[id] ?? null}
      avatarFor={overrides.avatarFor ?? (() => null)}
      blockState={overrides.blockState ?? readyBlocks}
      heldRoot={overrides.heldRoot ?? null}
      writes={writes}
      onUnblock={onUnblock}
      onReloadMasked={onReloadMasked}
      maskedRefresh={overrides.maskedRefresh ?? new Map()}
      canReply={overrides.canReply ?? true}
      canPost={overrides.canPost ?? true}
      onClose={onClose}
      onClosePanel={overrides.onClosePanel}
      beside={overrides.beside}
      askRefusal={overrides.askRefusal}
      onSchedule={overrides.onSchedule}
      jumpTo={overrides.jumpTo}
    />
  );
  const view = render(element);
  // The same props again, as a parent re-rendering would pass them.
  const rerender = () => view.rerender(cloneElement(element));
  return { onClose, writes, onUnblock, onReloadMasked, rerender };
}

describe("ThreadPanel (#3785)", () => {
  beforeEach(() => {
    offline = false;
    thread.root = row("root", "paul", "Who's driving Saturday?");
    thread.messages = [row("r1", "shawn", "I can take four")];
    thread.followState = null;
    thread.typingUsers = [];
    thread.send.mockClear();
    thread.setFollow.mockClear();
    thread.refreshRoot.mockClear();
    thread.retry.mockClear();
  });

  it("shows the parent, the reply count and the replies", () => {
    renderPanel();
    expect(screen.getByText("Who's driving Saturday?")).toBeInTheDocument();
    expect(screen.getByText("1 reply")).toBeInTheDocument();
    expect(screen.getByText("I can take four")).toBeInTheDocument();
    expect(screen.getByText("#announcements")).toBeInTheDocument();
  });

  it("sends a reply on Enter", async () => {
    renderPanel();
    const user = userEvent.setup();
    await user.type(
      screen.getByRole("textbox", { name: "Reply in thread" }),
      "Me too{Enter}",
    );
    expect(thread.send).toHaveBeenCalledWith("Me too", undefined, []);
  });

  it("sends the reply's @ picks as mention_picks (#6532)", async () => {
    renderPanel();
    const user = userEvent.setup();
    const box = screen.getByRole("textbox", { name: "Reply in thread" });
    expect(lastStubEditorProps()).toMatchObject({ autoFocus: false });
    await user.type(box, "@Alice Chen can you drive{Enter}");
    expect(thread.send).toHaveBeenCalledWith(
      "@Alice Chen can you drive",
      undefined,
      [STUB_PICKS[0]],
    );
    expect(box).toHaveValue("");
  });

  it("drops a pick whose name was deleted before sending (#6532)", async () => {
    renderPanel();
    const user = userEvent.setup();
    const box = screen.getByRole("textbox", { name: "Reply in thread" });
    await user.type(box, "@Alice Chen");
    await user.clear(box);
    await user.type(box, "never mind{Enter}");
    expect(thread.send).toHaveBeenCalledWith("never mind", undefined, []);
  });

  it("sends a reply from the Send button", async () => {
    renderPanel();
    const user = userEvent.setup();
    const send = screen.getByRole("button", { name: "Send reply" });
    expect(send).toBeDisabled();
    await user.type(
      screen.getByRole("textbox", { name: "Reply in thread" }),
      "Me too",
    );
    await user.click(send);
    expect(thread.send).toHaveBeenCalledWith("Me too", undefined, []);
  });

  describe("scheduling a reply (#5005)", () => {
    afterEach(() => {
      scheduled.rows = [];
      toastSpy.mockClear();
    });

    it("schedules the reply with the channel's chevron, clearing the box", async () => {
      const onSchedule = vi.fn(async () => undefined);
      renderPanel({ onSchedule });
      const user = userEvent.setup();
      const box = screen.getByRole("textbox", { name: "Reply in thread" });
      await user.type(box, "  Leaving at 6  ");
      await user.click(
        screen.getByRole("button", { name: "Schedule message" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: /Tomorrow at 9/ }),
      );
      expect(onSchedule).toHaveBeenCalledWith(
        "Leaving at 6",
        expect.any(Date),
        [],
      );
      expect(box).toHaveValue("");
      expect(thread.send).not.toHaveBeenCalled();
      expect(toastSpy).toHaveBeenCalledWith({
        title: expect.stringMatching(/^Scheduled for /),
      });
    });

    it("schedules the reply's @ picks with it (#6532)", async () => {
      const onSchedule = vi.fn().mockResolvedValue(undefined);
      renderPanel({ onSchedule });
      const user = userEvent.setup();
      await user.type(
        screen.getByRole("textbox", { name: "Reply in thread" }),
        "@Alice Chen leaving at 6",
      );
      await user.click(
        screen.getByRole("button", { name: "Schedule message" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: /Tomorrow at 9/ }),
      );
      expect(onSchedule).toHaveBeenCalledWith(
        "@Alice Chen leaving at 6",
        expect.any(Date),
        [STUB_PICKS[0]],
      );
    });

    it("puts the reply back when it can't be scheduled", async () => {
      const onSchedule = vi.fn(async () => {
        throw new Error("Too many scheduled");
      });
      renderPanel({ onSchedule });
      const user = userEvent.setup();
      const box = screen.getByRole("textbox", { name: "Reply in thread" });
      await user.type(box, "Leaving at 6");
      await user.click(
        screen.getByRole("button", { name: "Schedule message" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: /Tomorrow at 9/ }),
      );
      // Put back once the refusal settles, a render after the box cleared.
      await waitFor(() => expect(box).toHaveValue("Leaving at 6"));
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Couldn't schedule it",
          variant: "destructive",
        }),
      );
    });

    it("puts the reply's @ picks back with it, for the next send (#6532)", async () => {
      const onSchedule = vi.fn(async () => {
        throw new Error("Too many scheduled");
      });
      renderPanel({ onSchedule });
      const user = userEvent.setup();
      const box = screen.getByRole("textbox", { name: "Reply in thread" });
      await user.type(box, "@Alice Chen leaving at 6");
      await user.click(
        screen.getByRole("button", { name: "Schedule message" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: /Tomorrow at 9/ }),
      );
      await waitFor(() => expect(box).toHaveValue("@Alice Chen leaving at 6"));
      // The words came back as loaded text, whose chip names no member: the
      // draft still holds the pick.
      await user.type(box, "{Enter}");
      expect(thread.send).toHaveBeenCalledWith(
        "@Alice Chen leaving at 6",
        undefined,
        [STUB_PICKS[0]],
      );
    });

    it("won't schedule a question for Frapp", async () => {
      const onSchedule = vi.fn(async () => undefined);
      renderPanel({ onSchedule, askRefusal: () => "Ask in the channel." });
      const user = userEvent.setup();
      const box = screen.getByRole("textbox", { name: "Reply in thread" });
      await user.type(box, "@Frapp when?");
      await user.click(
        screen.getByRole("button", { name: "Schedule message" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: /Tomorrow at 9/ }),
      );
      expect(onSchedule).not.toHaveBeenCalled();
      expect(box).toHaveValue("@Frapp when?");
      expect(toastSpy).toHaveBeenCalledWith({
        title: "Questions for Frapp can't be scheduled. Send them now.",
      });
    });

    it("refuses a second schedule while the first is still out, keeping the text", async () => {
      let finish!: () => void;
      const onSchedule = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );
      renderPanel({ onSchedule });
      const user = userEvent.setup();
      const box = screen.getByRole("textbox", { name: "Reply in thread" });
      const pick = async () => {
        await user.click(
          screen.getByRole("button", { name: "Schedule message" }),
        );
        await user.click(
          await screen.findByRole("menuitem", { name: /Tomorrow at 9/ }),
        );
      };
      await user.type(box, "First");
      await pick();
      await user.type(box, "Second");
      await pick();
      expect(onSchedule).toHaveBeenCalledTimes(1);
      expect(box).toHaveValue("Second");
      expect(toastSpy).toHaveBeenCalledWith({
        title: "Wait for the last message to finish scheduling.",
      });
      finish();
    });

    it("offers no chevron without a way to schedule", () => {
      renderPanel();
      expect(
        screen.queryByRole("button", { name: "Schedule message" }),
      ).not.toBeInTheDocument();
    });

    it("lists this thread's scheduled replies above the reply box", () => {
      scheduled.rows = [{ id: "s1", status: "pending" }];
      renderPanel({ onSchedule: vi.fn(async () => undefined) });
      expect(scheduled.listFor).toHaveBeenLastCalledWith("c1", "root");
      expect(
        screen.getByRole("button", { name: /1 scheduled message/ }),
      ).toBeInTheDocument();
    });
  });

  describe("GIFs (#4657)", () => {
    afterEach(() => {
      gifs = { available: false, provider: "" };
      offline = false;
    });

    it("offers the GIF button and sends a GIF as its own reply, keeping the draft", async () => {
      gifs = { available: true, provider: "KLIPY" };
      thread.sendGif.mockClear();
      renderPanel();
      const user = userEvent.setup();
      const box = screen.getByRole("textbox", { name: "Reply in thread" });
      await user.type(box, "half typed");
      await user.click(screen.getByRole("button", { name: "Send a GIF" }));
      expect(thread.sendGif).toHaveBeenCalledWith({
        provider: "klipy",
        id: "g1",
        title: "wave",
        url: PICKED_GIF.full.url,
        width: 200,
        height: 150,
        token: "signed",
      });
      expect(box).toHaveValue("half typed");
    });

    it("says why a GIF reply didn't send", async () => {
      gifs = { available: true, provider: "KLIPY" };
      toastSpy.mockClear();
      thread.sendGif.mockResolvedValueOnce({ error: "No posting here" });
      renderPanel();
      await userEvent
        .setup()
        .click(screen.getByRole("button", { name: "Send a GIF" }));
      await waitFor(() =>
        expect(toastSpy).toHaveBeenCalledWith(
          expect.objectContaining({ description: "No posting here" }),
        ),
      );
    });

    it("hides it where GIFs aren't set up, and offline", () => {
      renderPanel();
      expect(screen.queryByRole("button", { name: "Send a GIF" })).toBeNull();
      cleanup();
      gifs = { available: true, provider: "KLIPY" };
      offline = true;
      renderPanel();
      expect(screen.queryByRole("button", { name: "Send a GIF" })).toBeNull();
    });
  });

  it("refuses a reply that is a question for Frapp, and keeps its words (#4713)", async () => {
    toastSpy.mockClear();
    renderPanel({
      askRefusal: (text) =>
        text.includes("@Frapp")
          ? "Ask @Frapp from the channel, not from a reply."
          : null,
    });
    const user = userEvent.setup();
    const box = screen.getByRole("textbox", { name: "Reply in thread" });
    await user.type(box, "@Frapp who is driving{Enter}");
    // Nothing is posted to the thread, where everyone would read it.
    expect(thread.send).not.toHaveBeenCalled();
    expect(toastSpy).toHaveBeenCalledWith({
      title: "Ask @Frapp from the channel, not from a reply.",
    });
    expect(box).toHaveValue("@Frapp who is driving");
    // A reply that is not a question is sent as ever.
    await user.clear(box);
    await user.type(box, "see you there{Enter}");
    expect(thread.send).toHaveBeenCalledWith("see you there", undefined, []);
  });

  it("keeps an unsent reply when the panel remounts, and clears it once sent (#4297)", async () => {
    renderPanel();
    const user = userEvent.setup();
    await user.type(
      screen.getByRole("textbox", { name: "Reply in thread" }),
      "on my way",
    );
    // Moving between beside the chat and over it remounts the panel.
    cleanup();
    renderPanel({ beside: true });
    const box = screen.getByRole("textbox", { name: "Reply in thread" });
    expect(box).toHaveValue("on my way");
    await user.type(box, "{Enter}");
    expect(thread.send).toHaveBeenCalledWith("on my way", undefined, []);
    cleanup();
    renderPanel();
    expect(
      screen.getByRole("textbox", { name: "Reply in thread" }),
    ).toHaveValue("");
  });

  it("keeps an unsent reply's @ picks when the panel remounts (#6532)", async () => {
    renderPanel();
    const user = userEvent.setup();
    await user.type(
      screen.getByRole("textbox", { name: "Reply in thread" }),
      "@Alice Chen",
    );
    cleanup();
    renderPanel({ beside: true });
    // The chip loads back without its member; the draft still knows it.
    await user.type(
      screen.getByRole("textbox", { name: "Reply in thread" }),
      " are you in{Enter}",
    );
    expect(thread.send).toHaveBeenCalledWith(
      "@Alice Chen are you in",
      undefined,
      [STUB_PICKS[0]],
    );
  });

  it("refuses a file dropped on it beside the chat, so the browser can't open it (#4297)", () => {
    renderPanel({ beside: true });
    const panel = screen.getByRole("region", { name: "Thread" });
    const files = { types: ["Files"], dropEffect: "copy" };
    const over = createEvent.dragOver(panel, { dataTransfer: files });
    fireEvent(panel, over);
    expect(over.defaultPrevented).toBe(true);
    expect(files.dropEffect).toBe("none");
    // Text dragged into the reply box is the browser's to handle.
    const text = createEvent.dragOver(panel, {
      dataTransfer: { types: ["text/plain"], dropEffect: "copy" },
    });
    fireEvent(panel, text);
    expect(text.defaultPrevented).toBe(false);
  });

  it("follows and unfollows", async () => {
    renderPanel();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Follow" }));
    expect(thread.setFollow).toHaveBeenCalledWith("following");
  });

  it("unfollows a followed thread", async () => {
    thread.followState = "following";
    renderPanel();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Following" }));
    expect(thread.setFollow).toHaveBeenCalledWith("none");
  });

  it("offers no composer where the viewer can't reply", () => {
    renderPanel({ canReply: false });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.getByText("You can't reply in this channel."),
    ).toBeInTheDocument();
  });

  it("tombstones a blocked member's reply", () => {
    thread.messages = [row("r2", "blocked", "secret words")];
    renderPanel();
    expect(screen.queryByText("secret words")).not.toBeInTheDocument();
    expect(
      screen.getByText("Message from a member you blocked"),
    ).toBeInTheDocument();
  });

  describe("a stale masked copy after an unblock (#4451)", () => {
    const unblockedBlocks = {
      status: "ready",
      ids: new Set(),
      unblocked: new Set(["blocked"]),
      cleared: new Set(),
    } as unknown as BlockState;

    function masked(id: string): ChatMessage {
      return normalizeRow({
        id,
        channel_id: "c1",
        sender_id: "blocked",
        kind: "text",
        content: "",
        created_at: "2026-11-10T12:00:00.000Z",
        sender_blocked: true,
      } as never);
    }

    it("offers Reload on a reply's tombstone when the re-read failed, and runs it for that member", async () => {
      thread.messages = [masked("r2")];
      const { onReloadMasked } = renderPanel({
        blockState: unblockedBlocks,
        maskedRefresh: new Map([["blocked", "failed"]]),
      });

      await userEvent.click(
        screen.getByRole("button", { name: /^Reload / }),
      );
      expect(onReloadMasked).toHaveBeenCalledWith("blocked");
    });

    it("offers Reload on the parent's tombstone too", async () => {
      thread.root = masked("root");
      const { onReloadMasked } = renderPanel({
        blockState: unblockedBlocks,
        maskedRefresh: new Map([["blocked", "failed"]]),
      });

      await userEvent.click(
        screen.getByRole("button", { name: /^Reload / }),
      );
      expect(onReloadMasked).toHaveBeenCalledWith("blocked");
    });
  });

  it("keeps a half-typed reply on Escape, and closes on Escape otherwise", async () => {
    const { onClose } = renderPanel();
    const user = userEvent.setup();
    const box = screen.getByRole("textbox", { name: "Reply in thread" });
    await user.type(box, "draft");
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    await user.clear(box);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("names who is typing, never the viewer or a blocked member", () => {
    thread.typingUsers = ["paul", "me", "blocked", "shawn"];
    renderPanel();
    expect(screen.getByText("Paul and Shawn are typing…")).toBeInTheDocument();
  });

  it("asks the roster after its own typists and authors, since replies aren't in the channel's cache (#4493)", () => {
    thread.typingUsers = ["new-joiner"];
    renderPanel();
    const [typists, rows] = rosterCatchUp.mock.lastCall ?? [];
    expect(typists).toEqual(["new-joiner"]);
    expect(rows).toEqual(expect.arrayContaining(thread.messages));
  });

  it("keeps the typing line's place when nobody types, so the reply box never moves", () => {
    thread.typingUsers = [];
    renderPanel();
    const line = screen.getByTestId("typing-line");
    expect(line).toBeEmptyDOMElement();
    expect(line.className).toContain("h-5");
    expect(line).toHaveAttribute("aria-hidden", "true");
  });

  it("announces typing only while the reply box holds text", async () => {
    const user = userEvent.setup();
    thread.emitTyping.mockClear();
    renderPanel();
    const box = screen.getByRole("textbox", { name: "Reply in thread" });
    await user.type(box, "  ");
    expect(thread.emitTyping).not.toHaveBeenCalled();
    await user.type(box, "hi");
    expect(thread.emitTyping).toHaveBeenCalled();
  });

  it("disables the composer offline and says why", () => {
    offline = true;
    renderPanel();
    expect(
      screen.getByRole("textbox", { name: "Reply in thread" }),
    ).toBeDisabled();
    expect(screen.getByText(/You're offline/)).toBeInTheDocument();
  });

  it("goes back to the channel", async () => {
    const { onClose } = renderPanel();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Back to channel" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("carries chat's Close chat X over the channel header it covers, only when handed one (#4223)", async () => {
    const onClosePanel = vi.fn();
    const { onClose } = renderPanel({ onClosePanel });
    const close = screen.getByRole("button", { name: "Close chat" });
    // 16px from the panel's edge against the thread header's 8px gutter.
    expect(close).toHaveClass("h-control-small", "w-control-small", "mr-2");
    await userEvent.setup().click(close);
    expect(onClosePanel).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes with an X, and has no Back, beside the chat (#4297)", async () => {
    const { onClose } = renderPanel({ beside: true });
    expect(
      screen.queryByRole("button", { name: "Back to channel" }),
    ).not.toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Close thread" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("draws no Close chat X with chat alone", () => {
    renderPanel();
    expect(
      screen.queryByRole("button", { name: "Close chat" }),
    ).not.toBeInTheDocument();
  });
});

/**
 * Full rows (#4034): a reply is drawn by the timeline's own row, so it
 * carries reactions, the edited marker, photos, Edit and Delete, and each
 * write names the cache it lands in: the thread's for a reply, the
 * channel's (and a re-read of the parent) for the parent.
 */
describe("ThreadPanel full rows (#4034)", () => {
  const thumbs = reactionActionType("👍");

  function rowOf(text: string): HTMLElement {
    const item = screen
      .getByText(text)
      .closest<HTMLElement>('[role="listitem"]');
    if (!item) throw new Error(`no row for ${text}`);
    return item;
  }

  /**
   * The names in a row's More menu, where Edit and Delete live (#6637), or
   * `[]` where the row draws no More. The menu portals out of the row, so
   * it is read through `screen`, and closed again.
   */
  async function moreItemsOf(rowEl: HTMLElement): Promise<string[]> {
    const more = within(rowEl).queryByRole("button", { name: "More actions" });
    if (!more) return [];
    const user = userEvent.setup();
    await user.click(more);
    await screen.findAllByRole("menuitem");
    const names = screen
      .getAllByRole("menuitem")
      .map((item) => item.textContent ?? "");
    await user.keyboard("{Escape}");
    return names;
  }

  async function chooseFromMore(rowEl: HTMLElement, name: string) {
    const user = userEvent.setup();
    await user.click(
      within(rowEl).getByRole("button", { name: "More actions" }),
    );
    await user.click(await screen.findByRole("menuitem", { name }));
  }

  beforeEach(() => {
    offline = false;
    thread.root = row("root", "paul", "Who's driving Saturday?");
    thread.messages = [row("r1", "shawn", "I can take four")];
    thread.followState = null;
    thread.typingUsers = [];
    thread.refreshRoot.mockClear();
    thread.retry.mockClear();
    thread.hasOlder = false;
  });

  it("routes a reply's reaction to the thread's cache", async () => {
    thread.messages = [
      {
        ...row("r1", "shawn", "I can take four"),
        reactions: { [thumbs]: ["me"] },
      },
    ];
    const { writes } = renderPanel();
    await userEvent.setup().click(
      within(rowOf("I can take four")).getByRole("button", {
        name: /^👍 reaction, 1, including you/,
      }),
    );
    expect(writes.unreact).toHaveBeenCalledWith("r1", "👍", "root");
    expect(thread.refreshRoot).not.toHaveBeenCalled();
  });

  it("routes the parent's reaction to the channel's cache and re-reads it", async () => {
    thread.root = {
      ...row("root", "paul", "Who's driving Saturday?"),
      reactions: { [thumbs]: ["shawn"] },
    };
    const { writes } = renderPanel();
    await userEvent.setup().click(
      within(rowOf("Who's driving Saturday?")).getByRole("button", {
        name: /^👍 reaction, 1/,
      }),
    );
    expect(writes.react).toHaveBeenCalledWith("root", "👍", null);
    // The timeline doesn't hold this parent, so it is read again once the
    // write has settled.
    await waitFor(() => expect(thread.refreshRoot).toHaveBeenCalled());
  });

  it("re-reads an unheld parent only once its write settles", async () => {
    thread.root = {
      ...row("root", "paul", "Who's driving Saturday?"),
      reactions: { [thumbs]: ["shawn"] },
    };
    let settle!: () => void;
    const { writes } = renderPanel();
    writes.react.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          settle = () => resolve(undefined);
        }),
    );
    await userEvent.setup().click(
      within(rowOf("Who's driving Saturday?")).getByRole("button", {
        name: /^👍 reaction, 1/,
      }),
    );
    expect(writes.react).toHaveBeenCalled();
    expect(thread.refreshRoot).not.toHaveBeenCalled();
    settle();
    await waitFor(() => expect(thread.refreshRoot).toHaveBeenCalledTimes(1));
  });

  it("deletes an unheld parent and reads it again", async () => {
    thread.root = row("root", "me", "My question");
    const { writes } = renderPanel();
    await chooseFromMore(rowOf("My question"), "Delete");
    expect(writes.delete).toHaveBeenCalledWith("root", null);
    await waitFor(() => expect(thread.refreshRoot).toHaveBeenCalled());
  });

  it("leaves a parent the timeline holds to the timeline's live copy", async () => {
    const held = {
      ...row("root", "paul", "Who's driving Saturday?"),
      reactions: { [thumbs]: ["shawn"] },
    };
    const { writes } = renderPanel({ heldRoot: held });
    await userEvent.setup().click(
      within(rowOf("Who's driving Saturday?")).getByRole("button", {
        name: /^👍 reaction, 1/,
      }),
    );
    expect(writes.react).toHaveBeenCalledWith("root", "👍", null);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(thread.refreshRoot).not.toHaveBeenCalled();
  });

  describe("a jump to a reply that isn't loaded (#4975)", () => {
    afterEach(() => {
      thread.hasOlder = false;
      thread.isLoadingOlder = false;
      thread.loadOlder.mockReset();
    });

    it("pages back for it while older replies remain", () => {
      thread.hasOlder = true;
      renderPanel({ jumpTo: { messageId: "r-early", nonce: 1 } });
      expect(thread.loadOlder).toHaveBeenCalledTimes(1);
    });

    it("waits for a page in flight rather than asking twice", () => {
      thread.hasOlder = true;
      thread.isLoadingOlder = true;
      renderPanel({ jumpTo: { messageId: "r-early", nonce: 1 } });
      expect(thread.loadOlder).not.toHaveBeenCalled();
    });

    it("reads nothing when the thread has no older replies", () => {
      renderPanel({ jumpTo: { messageId: "r-gone", nonce: 1 } });
      expect(thread.loadOlder).not.toHaveBeenCalled();
    });

    it("stops after its page bound", async () => {
      thread.hasOlder = true;
      let page = 0;
      // Each page brings one more reply, none of them the one asked for.
      thread.loadOlder.mockImplementation(async () => {
        page += 1;
        thread.messages = [
          row(`older-${page}`, "shawn", `older ${page}`),
          ...thread.messages,
        ];
        return { error: null };
      });
      const { rerender } = renderPanel({
        jumpTo: { messageId: "r-far", nonce: 1 },
      });
      for (let i = 0; i < 15; i++) {
        await act(async () => {
          rerender();
        });
      }
      expect(thread.loadOlder).toHaveBeenCalledTimes(10);
    });
  });

  it("shows the parent while older replies are still to load", () => {
    thread.hasOlder = true;
    renderPanel();
    expect(screen.getByText("Who's driving Saturday?")).toBeInTheDocument();
    expect(screen.getByText("1 reply")).toBeInTheDocument();
    expect(screen.getByText("I can take four")).toBeInTheDocument();
  });

  it("draws the edited marker and the author's photo on a reply", () => {
    thread.messages = [
      {
        ...row("r1", "shawn", "I can take four"),
        edited_at: "2026-11-10T12:05:00.000Z",
      },
    ];
    renderPanel({
      avatarFor: (id) => (id === "shawn" ? "https://img.test/shawn.png" : null),
    });
    const reply = rowOf("I can take four");
    expect(within(reply).getByText(/edited/)).toBeInTheDocument();
    expect(within(reply).getByTestId("avatar-photo")).toHaveAttribute(
      "data-src",
      "https://img.test/shawn.png",
    );
  });

  it("deletes the viewer's own reply in the thread", async () => {
    thread.messages = [row("r1", "me", "My reply")];
    const { writes } = renderPanel();
    await chooseFromMore(rowOf("My reply"), "Delete");
    expect(writes.delete).toHaveBeenCalledWith("r1", "root");
  });

  it("edits a reply under the thread rule, the parent only where the viewer can post", async () => {
    thread.root = row("root", "me", "My question");
    thread.messages = [row("r1", "me", "My reply")];
    renderPanel({ canPost: false, canReply: true });
    expect(await moreItemsOf(rowOf("My reply"))).toContain("Edit");
    expect(await moreItemsOf(rowOf("My question"))).not.toContain("Edit");
  });

  it("prefers the channel's live copy of the parent", () => {
    renderPanel({
      heldRoot: {
        ...row("root", "paul", "Who's driving Saturday? (updated)"),
      },
    });
    expect(
      screen.getByText("Who's driving Saturday? (updated)"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Who's driving Saturday?"),
    ).not.toBeInTheDocument();
  });

  it("retries a failed reply by its client id", async () => {
    thread.messages = [
      {
        ...row("r1", "me", "Lost reply"),
        client_message_id: "client-r1",
        _status: "failed",
        _error: "Network",
      },
    ];
    renderPanel();
    await userEvent
      .setup()
      .click(
        within(rowOf("Lost reply")).getByRole("button", { name: /Retry/ }),
      );
    expect(thread.retry).toHaveBeenCalledWith("client-r1");
  });

  it("tombstones a blocked member's parent, with Unblock", async () => {
    thread.root = row("root", "blocked", "secret question");
    const { onUnblock } = renderPanel();
    expect(screen.queryByText("secret question")).not.toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Unblock/ }));
    expect(onUnblock).toHaveBeenCalledWith("blocked");
  });

  it("draws the parent once, without its own thread chip", () => {
    thread.root = {
      ...row("root", "paul", "Who's driving Saturday?"),
      thread: {
        reply_count: 3,
        last_reply_at: "2026-11-10T12:00:00.000Z",
        recent_sender_ids: ["shawn"],
      },
    } as ChatMessage;
    renderPanel();
    expect(screen.getByText("3 replies")).toBeInTheDocument();
    expect(screen.queryByText(/last reply/)).not.toBeInTheDocument();
  });
});
