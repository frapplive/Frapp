import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MessageGif } from "@repo/chat-core/types";
import { MessageGifImage } from "./message-gif";

const autoplay = vi.hoisted(() => ({ on: true }));
vi.mock("@repo/hooks", () => ({ useAutoplayGifs: () => autoplay.on }));

const GIF: MessageGif = {
  provider: "klipy",
  id: "g1",
  title: "wave",
  url: "https://static.klipy.com/g1.webp",
  width: 200,
  height: 150,
};

/** Stubs `matchMedia`, so a test can prove the system setting is not read. */
function stubReducedMotion(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  autoplay.on = true;
});

describe("MessageGifImage (Play GIFs automatically)", () => {
  it("plays on sight with the switch on, even when the system asks for reduced motion", () => {
    stubReducedMotion(true);
    render(<MessageGifImage gif={GIF} />);
    expect(screen.getByRole("img", { name: "GIF: wave" })).toHaveAttribute(
      "src",
      GIF.url,
    );
    expect(screen.queryByTestId("message-gif-still")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("holds a still with the switch off, and plays while hovered or focused (#4657)", () => {
    autoplay.on = false;
    render(<MessageGifImage gif={GIF} />);
    const gif = screen.getByRole("button", { name: "GIF: wave" });
    expect(screen.getByTestId("message-gif-still")).toBeInTheDocument();
    expect(gif.querySelector("img")).toBeNull();

    fireEvent.pointerEnter(gif);
    expect(gif.querySelector("img")).toHaveAttribute("src", GIF.url);
    fireEvent.pointerLeave(gif);
    expect(gif.querySelector("img")).toBeNull();

    fireEvent.focus(gif);
    expect(gif.querySelector("img")).toHaveAttribute("src", GIF.url);
    fireEvent.blur(gif);
    expect(gif.querySelector("img")).toBeNull();
    // The still stays mounted throughout, so it never repaints blank.
    expect(screen.getByTestId("message-gif-still")).toBeInTheDocument();
  });

  it("stills a playing GIF when the member turns the switch off", () => {
    const { rerender } = render(<MessageGifImage gif={GIF} />);
    expect(screen.queryByTestId("message-gif-still")).toBeNull();
    autoplay.on = false;
    rerender(<MessageGifImage gif={GIF} />);
    expect(screen.getByTestId("message-gif-still")).toBeInTheDocument();
  });
});
