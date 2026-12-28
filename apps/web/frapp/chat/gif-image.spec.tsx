import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_WORDS } from "@repo/validation";

// The member's Play GIFs automatically switch, as the settings read answers
// it (`user_settings.autoplay_gifs`).
const settings = vi.hoisted(() => ({ autoplay: true }));
vi.mock("@repo/hooks", () => ({ useAutoplayGifs: () => settings.autoplay }));

import { GifStill } from "@repo/ui/web/gif-still";
import { MessageGifImage } from "./gif-image";

// A GIF as the API serves it on a message (`message.gif`).
const GIF: NonNullable<ChatMessage["gif"]> = {
  provider: "klipy",
  id: "g1",
  title: "wave",
  url: "https://static.klipy.com/g1.webp",
  width: 200,
  height: 150,
};

afterEach(() => {
  cleanup();
  settings.autoplay = true;
  vi.unstubAllGlobals();
});

/** A GIF in a message on web's new chat (#6817). */
describe("MessageGifImage", () => {
  it("plays on sight with Play GIFs automatically on", () => {
    render(<MessageGifImage gif={GIF} />);
    expect(screen.getByRole("img", { name: "wave" })).toHaveAttribute(
      "src",
      GIF.url,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.querySelector('[data-slot="gif-still"]')).toBeNull();
  });

  it("holds its first frame under a GIF mark with the switch off, playing while hovered", () => {
    settings.autoplay = false;
    render(<MessageGifImage gif={GIF} />);
    const gif = screen.getByRole("button", { name: MESSAGE_WORDS.gif("wave") });
    expect(gif).toHaveAttribute("aria-description", MESSAGE_WORDS.gifStillHint);
    expect(gif.querySelector('[data-slot="gif-still"]')).not.toBeNull();
    expect(gif.querySelector("img")).toBeNull();
    expect(gif).toHaveTextContent(MESSAGE_WORDS.gifBadge);

    fireEvent.pointerEnter(gif);
    expect(gif.querySelector("img")).toHaveAttribute("src", GIF.url);
    expect(gif.querySelector(".ui-picture-mark-frame")).toBeNull();
    // The still stays mounted under the playing GIF.
    expect(gif.querySelector('[data-slot="gif-still"]')).not.toBeNull();

    fireEvent.pointerLeave(gif);
    expect(gif.querySelector("img")).toBeNull();
    expect(gif).toHaveTextContent(MESSAGE_WORDS.gifBadge);
  });

  it("plays while focused, so a keyboard reaches it too", () => {
    settings.autoplay = false;
    render(<MessageGifImage gif={GIF} />);
    const gif = screen.getByRole("button", { name: MESSAGE_WORDS.gif("wave") });
    fireEvent.focus(gif);
    expect(gif.querySelector("img")).toHaveAttribute("src", GIF.url);
    fireEvent.blur(gif);
    expect(gif.querySelector("img")).toBeNull();
  });

  it("keeps the lone photo's box at the GIF's own shape", () => {
    settings.autoplay = false;
    render(<MessageGifImage gif={{ ...GIF, width: 2000, height: 1000 }} />);
    const still = document.querySelector('[data-slot="gif-still"]');
    const width = Number(still?.getAttribute("width"));
    const height = Number(still?.getAttribute("height"));
    expect(width).toBeLessThan(2000);
    expect(width).toBe(height * 2);
  });

  it("plays from a tap on a touch screen, which has no hover, until the next tap", () => {
    settings.autoplay = false;
    render(<MessageGifImage gif={GIF} />);
    const gif = screen.getByRole("button", { name: MESSAGE_WORDS.gif("wave") });
    // A finger's tap: it "enters" and focuses as it lands, then clicks.
    fireEvent.pointerEnter(gif, { pointerType: "touch" });
    fireEvent.pointerDown(gif, { pointerType: "touch" });
    fireEvent.focus(gif);
    fireEvent.pointerUp(gif, { pointerType: "touch" });
    expect(gif.querySelector("img")).toBeNull();
    fireEvent.click(gif);
    expect(gif.querySelector("img")).toHaveAttribute("src", GIF.url);
    // The finger lifting off doesn't stop it; the next tap does.
    fireEvent.pointerLeave(gif, { pointerType: "touch" });
    expect(gif.querySelector("img")).not.toBeNull();
    fireEvent.click(gif);
    expect(gif.querySelector("img")).toBeNull();
    // And it stops once the member taps elsewhere.
    fireEvent.click(gif);
    fireEvent.blur(gif);
    expect(gif.querySelector("img")).toBeNull();
  });

  it("stops a hovered GIF on a click, and plays it again on the next", () => {
    settings.autoplay = false;
    render(<MessageGifImage gif={GIF} />);
    const gif = screen.getByRole("button", { name: MESSAGE_WORDS.gif("wave") });
    fireEvent.pointerEnter(gif, { pointerType: "mouse" });
    fireEvent.click(gif);
    expect(gif.querySelector("img")).toBeNull();
    fireEvent.click(gif);
    expect(gif.querySelector("img")).toHaveAttribute("src", GIF.url);
  });
});

/** A still in the GIF picker's grid fetches its GIF only near the view. */
describe("GifStill", () => {
  it("fetches its image only once it comes near the view", () => {
    const fetched: string[] = [];
    vi.stubGlobal(
      "Image",
      class {
        onload: (() => void) | null = null;
        set src(url: string) {
          fetched.push(url);
        }
      },
    );
    let seen: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof seen) {
          seen = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<GifStill url={GIF.url} width={120} height={90} playing={false} />);
    expect(fetched).toEqual([]);
    act(() => seen?.([{ isIntersecting: false }]));
    expect(fetched).toEqual([]);
    act(() => seen?.([{ isIntersecting: true }]));
    expect(fetched).toEqual([GIF.url]);
  });
});
