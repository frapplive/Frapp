import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** `useChatBackground`'s answer, as its `select` hands it on. */
type Stored = {
  background: string;
  source: string;
  photo_url: string | null;
  paint: string;
};

const state = vi.hoisted(() => ({
  data: undefined as Stored | undefined,
  chapter: undefined as Record<string, unknown> | undefined,
  asked: [] as (string | null)[],
  /** The chapter default's read, as its `select` hands it on. */
  chapterDefault: null as Record<string, unknown> | null,
}));

// The reads `useConversationBackground` and the Letters paint make
// (`@repo/hooks/conversation-background`).
vi.mock("@repo/hooks/use-chat-background", () => ({
  useChatBackground: (channelId: string | null) => {
    state.asked.push(channelId);
    return { data: state.data };
  },
  // The chapter default as `select` hands it on, read only while needed.
  useChapterChatBackgroundWhile: (needed: boolean) => ({
    data: needed ? (state.chapterDefault ?? undefined) : undefined,
  }),
}));
vi.mock("@repo/hooks/use-chapters", () => ({
  useCurrentChapter: () => ({ data: state.chapter }),
}));

import {
  CHAT_BACKGROUND_PHOTO_BLUR_PX,
  CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
} from "@repo/chat-core/chat-backgrounds";
import {
  useConversationBackground,
  type BackgroundChannel,
} from "@repo/hooks/conversation-background";
import { FrappClientProvider } from "@repo/hooks";
import { useWaitingBackground } from "@repo/hooks/kept-chat-backgrounds";
import {
  clearKeptChatBackgrounds,
  keepChatBackgroundsInThisBrowser,
} from "@/lib/chat/kept-chat-backgrounds";
import { ChatBackground } from "@repo/ui/web/chat-background";

/**
 * A conversation's background on web's new chat (#7590): the channel's own,
 * else the chapter default, drawn behind the messages from the shared paints,
 * as the phone's new chat draws it.
 */
function Behind({ channel }: { channel: BackgroundChannel }) {
  return <ChatBackground background={useConversationBackground(channel)} />;
}

const stored = (paint: string, over: Partial<Stored> = {}): Stored => ({
  background: paint,
  source: "chapter",
  photo_url: null,
  paint,
  ...over,
});

/** The open channel, following the chapter's default. */
const OPEN: BackgroundChannel = { id: "ch-1", type: "PUBLIC" };

function draw(data: Stored | undefined, channel: BackgroundChannel = OPEN) {
  state.data = data;
  return render(<Behind channel={channel} />).container;
}

/** jsdom has no matchMedia; a test says what the device asked for. */
function prefersReducedMotion(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: reduce && query.includes("reduce"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

const animate = vi.fn(() => ({ cancel: vi.fn() }));

beforeEach(() => {
  state.data = undefined;
  state.chapter = undefined;
  state.chapterDefault = null;
  state.asked = [];
  animate.mockClear();
  prefersReducedMotion(false);
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value: animate,
  });
});

afterEach(cleanup);

describe("ChatBackground on web", () => {
  it("reads the open channel's background", () => {
    draw(undefined);
    expect(state.asked).toContain("ch-1");
  });

  it("draws nothing while nothing is known yet, for plain, and for an unknown key", () => {
    expect(draw(undefined).firstChild).toBeNull();
    cleanup();
    expect(draw(stored("plain")).firstChild).toBeNull();
    cleanup();
    expect(draw(stored("aurora")).firstChild).toBeNull();
  });

  /**
   * The channel's read comes with its messages, so the loading conversation
   * used to sit on plain until the chapter's pick arrived with them (#8028).
   */
  it("draws what the channel's read will say before it answers", () => {
    const painted = (container: HTMLElement) =>
      container.querySelector<HTMLElement>("[data-chat-background]")?.dataset
        .chatBackground ?? null;
    state.chapterDefault = { paint: "letters", photo_url: null };
    // The chapter's default, for a channel that follows it.
    expect(painted(draw(undefined))).toBe("letters");
    cleanup();
    // The channel's own pick, from its row in the list.
    expect(
      painted(
        draw(undefined, { id: "ch-1", type: "PUBLIC", background: "midnight" }),
      ),
    ).toBe("midnight");
    cleanup();
    // An own photo waits for its address; a direct conversation is plain.
    expect(
      draw(undefined, { id: "ch-1", type: "PUBLIC", background: "photo" })
        .firstChild,
    ).toBeNull();
    cleanup();
    expect(draw(undefined, { id: "dm-1", type: "DM" }).firstChild).toBeNull();
    cleanup();
    // The channel's read wins once it lands.
    expect(painted(draw(stored("game-day", { source: "channel" })))).toBe(
      "game-day",
    );
  });

  it("keeps the chapter photo's first address when the channel's read signs the same file again (#8028)", () => {
    const photoOf = (container: HTMLElement) =>
      container.querySelector<HTMLElement>(
        '[data-slot="chat-background-image"]',
      )?.style.backgroundImage ?? "";
    state.chapterDefault = {
      paint: "photo",
      photo_url: "https://files.test/bg/chapter.jpg?token=first",
    };
    state.data = undefined;
    const { container, rerender } = render(<Behind channel={OPEN} />);
    expect(photoOf(container)).toContain("token=first");
    state.data = stored("photo", {
      photo_url: "https://files.test/bg/chapter.jpg?token=second",
    });
    rerender(<Behind channel={OPEN} />);
    expect(photoOf(container)).toContain("token=first");
    // A different file is drawn at its own address.
    state.data = stored("photo", {
      photo_url: "https://files.test/bg/other.jpg?token=third",
    });
    rerender(<Behind channel={OPEN} />);
    expect(photoOf(container)).toContain("other.jpg?token=third");
  });

  it("paints a picked built-in behind the messages, taking no pointer", () => {
    const layer = draw(stored("gold-glow")).querySelector<HTMLElement>(
      '[data-chat-background="gold-glow"]',
    );
    expect(layer).not.toBeNull();
    expect(layer?.getAttribute("aria-hidden")).toBe("true");
    expect(layer?.className).toContain("fr:pointer-events-none");
    expect(layer?.style.backgroundImage).toContain("radial-gradient");
  });

  it("writes the chapter's letters on Letters once the chapter loads", () => {
    const empty = draw(stored("letters")).querySelector<HTMLElement>(
      '[data-chat-background="letters"]',
    );
    expect(empty?.style.backgroundImage ?? "").toBe("");
    cleanup();
    state.chapter = {
      name: "Alpha Beta",
      branding: { greek_letters: "ΑΒ" },
    };
    const lettered = draw(stored("letters")).querySelector<HTMLElement>(
      '[data-chat-background="letters"]',
    );
    expect(decodeURIComponent(lettered?.style.backgroundImage ?? "")).toContain(
      ">ΑΒ</text>",
    );
  });

  it("lets Holiday's snow drift a tile at the paint's pace", () => {
    const container = draw(stored("holiday"));
    const snow = container.querySelector(
      '[data-slot="chat-background-snowfall"]',
    );
    expect(snow).not.toBeNull();
    expect(animate).toHaveBeenCalledTimes(1);
    const [frames, timing] = animate.mock.calls[0] as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ];
    expect(frames[1]).toEqual({ transform: "translateY(160px)" });
    expect(timing).toMatchObject({ duration: 24_000, iterations: Infinity });
  });

  it("holds the snow still for someone who asked for less motion", () => {
    prefersReducedMotion(true);
    const container = draw(stored("holiday"));
    expect(
      container.querySelector('[data-slot="chat-background-snowfall"]'),
    ).not.toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it("stops the snow when the background goes", () => {
    const cancel = vi.fn();
    animate.mockReturnValueOnce({ cancel });
    const view = render(<Behind channel={OPEN} />);
    state.data = stored("holiday");
    view.rerender(<Behind channel={OPEN} />);
    state.data = stored("plain");
    act(() => view.rerender(<Behind channel={OPEN} />));
    expect(cancel).toHaveBeenCalled();
  });

  it("sits a photo blurred under a scrim of the ground", () => {
    const container = draw(
      stored("photo", { photo_url: "https://cdn.example/bg.jpg" }),
    );
    const image = container.querySelector<HTMLElement>(
      '[data-slot="chat-background-image"]',
    );
    expect(image?.style.backgroundImage).toContain(
      "https://cdn.example/bg.jpg",
    );
    expect(image?.style.filter).toBe(
      `blur(${CHAT_BACKGROUND_PHOTO_BLUR_PX}px)`,
    );
    const scrim = container.querySelector<HTMLElement>(
      '[data-slot="chat-background-scrim"]',
    );
    expect(scrim?.className).toContain("fr:bg-ground");
    expect(Number(scrim?.style.opacity)).toBe(
      CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
    );
  });

  it("draws plain for a photo with no address", () => {
    expect(draw(stored("photo")).firstChild).toBeNull();
  });
});

describe("the waiting pane's background (#8037)", () => {
  function Waiting({ channelId }: { channelId: string }) {
    return <ChatBackground background={useWaitingBackground(channelId)} />;
  }
  const signedIn = (channelId: string, userId: string | null = "user-1") =>
    render(
      <FrappClientProvider
        client={{} as never}
        chapterId="chapter-1"
        userId={userId}
      >
        <Waiting channelId={channelId} />
      </FrappClientProvider>,
    ).container;

  beforeEach(() => {
    keepChatBackgroundsInThisBrowser();
  });
  afterEach(() => {
    clearKeptChatBackgrounds();
  });

  it("draws what a channel last resolved to in this browser, from the first frame, after a reload", () => {
    window.localStorage.setItem(
      "frapp.chat-backgrounds.user-1.chapter-1",
      JSON.stringify([["ch-letters", "letters"]]),
    );
    const drawn = signedIn("ch-letters").firstElementChild;
    expect(drawn?.getAttribute("data-chat-background")).toBe("letters");
  });

  it("draws it before the sign-in has named the account, which on web is after the first render", () => {
    window.localStorage.setItem(
      "frapp.chat-backgrounds.user-1.chapter-1",
      JSON.stringify([["ch-letters", "letters"]]),
    );
    const drawn = signedIn("ch-letters", null).firstElementChild;
    expect(drawn?.getAttribute("data-chat-background")).toBe("letters");
  });

  it("keeps a direct conversation plain, and guesses nothing for a channel never opened here", () => {
    window.localStorage.setItem(
      "frapp.chat-backgrounds.user-1.chapter-1",
      JSON.stringify([["ch-dm", "plain"]]),
    );
    expect(signedIn("ch-dm").firstChild).toBeNull();
    expect(signedIn("ch-new").firstChild).toBeNull();
  });

  it("keeps an answered read for the next reload, and forgets it at sign-out", () => {
    state.data = stored("letters");
    signedIn("ch-open");
    expect(
      window.localStorage.getItem("frapp.chat-backgrounds.user-1.chapter-1"),
    ).toBe(JSON.stringify([["ch-open", "letters"]]));
    clearKeptChatBackgrounds();
    expect(
      window.localStorage.getItem("frapp.chat-backgrounds.user-1.chapter-1"),
    ).toBeNull();
  });
});
