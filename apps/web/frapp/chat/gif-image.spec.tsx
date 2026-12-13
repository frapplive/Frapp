import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_WORDS } from "@repo/validation";

// The member's Play GIFs automatically switch, as the settings read answers
// it (`user_settings.autoplay_gifs`).
const settings = vi.hoisted(() => ({ autoplay: true }));
vi.mock("@repo/hooks", () => ({ useAutoplayGifs: () => settings.autoplay }));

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
    expect(gif.querySelector('[data-slot="gif-badge"]')).toBeNull();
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
});
