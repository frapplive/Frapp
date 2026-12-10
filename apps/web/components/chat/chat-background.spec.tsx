import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA } from "@repo/theme/chat-backgrounds";
import { paintStyle } from "@/lib/chat/chat-background-paint";
import { ChatBackground } from "./chat-background";

const state = vi.hoisted(() => ({
  data: undefined as
    | {
        background: string;
        source: string;
        photo_url: string | null;
        paint?: string;
      }
    | undefined,
}));

vi.mock("@repo/hooks", () => ({
  // The hook's `paint` is `background` unless Hanukkah applies (#6521).
  useChatBackground: () => ({
    data: state.data && {
      ...state.data,
      paint: state.data.paint ?? state.data.background,
    },
  }),
  useCurrentChapter: () => ({ data: { name: "Beta Theta Pi", branding: {} } }),
}));
vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (pick: (s: { activeChapterId: string }) => unknown) =>
    pick({ activeChapterId: "chapter-1" }),
}));

function layer(container: HTMLElement) {
  return container.querySelector(
    "[data-chat-background]",
  ) as HTMLElement | null;
}

describe("ChatBackground (#3973)", () => {
  it("draws a photo under the AA scrim, blurred", () => {
    state.data = {
      background: "photo",
      source: "channel",
      photo_url: "https://x/p.jpg",
    };
    const { container } = render(<ChatBackground channelId="ch-1" />);
    expect(layer(container)?.dataset.chatBackground).toBe("photo");
    const scrim = Array.from(layer(container)!.querySelectorAll("div")).find(
      (el) => el.style.opacity !== "",
    );
    // The opacity the contrast guard measured, on the rendered layer.
    expect(Number(scrim?.style.opacity)).toBe(
      CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
    );
    expect(container.innerHTML).toContain("blur(");
  });

  it("draws plain for a photo it couldn't sign", () => {
    state.data = { background: "photo", source: "channel", photo_url: null };
    const { container } = render(<ChatBackground channelId="ch-1" />);
    expect(layer(container)?.dataset.chatBackground).toBe("plain");
  });

  it("draws plain, rather than throwing, for a key this bundle doesn't know", () => {
    state.data = { background: "sunset", source: "channel", photo_url: null };
    const { container } = render(<ChatBackground channelId="ch-1" />);
    expect(layer(container)?.dataset.chatBackground).toBe("plain");
  });

  it("draws a built-in", () => {
    state.data = { background: "midnight", source: "chapter", photo_url: null };
    const { container } = render(<ChatBackground channelId="ch-1" />);
    expect(layer(container)?.dataset.chatBackground).toBe("midnight");
    expect(layer(container)?.style.backgroundImage).toContain(
      "linear-gradient",
    );
  });

  it("draws Holiday's snow as its own moving layer, not baked into the paint (#6149)", () => {
    state.data = { background: "holiday", source: "chapter", photo_url: null };
    const { container } = render(<ChatBackground channelId="ch-1" />);
    expect(layer(container)?.dataset.chatBackground).toBe("holiday");
    expect(layer(container)?.style.backgroundImage).not.toContain("circle");
    const snow = container.querySelector(
      "[data-chat-snowfall]",
    ) as HTMLElement | null;
    // `.chat-snowfall` is what globals.css animates and stills under reduced motion.
    expect(snow?.classList.contains("chat-snowfall")).toBe(true);
    expect(decodeURIComponent(snow!.style.backgroundImage)).toContain(
      "<circle",
    );
  });

  it("draws chapter Holiday in Hanukkah's blue and silver, with the same falling snow (#6521)", () => {
    state.data = {
      background: "holiday",
      source: "chapter",
      photo_url: null,
      paint: "hanukkah",
    };
    const { container } = render(<ChatBackground channelId="ch-1" />);
    expect(layer(container)?.dataset.chatBackground).toBe("hanukkah");
    expect(
      container.querySelector("[data-chat-snowfall]")?.classList,
    ).toContain("chat-snowfall");
  });

  it("keeps the snow, still, in a swatch's paint", () => {
    // The tile is URI-encoded inside a value with gradient `%` stops.
    expect(String(paintStyle("holiday", "").backgroundImage)).toContain(
      encodeURIComponent("<circle"),
    );
  });
});
