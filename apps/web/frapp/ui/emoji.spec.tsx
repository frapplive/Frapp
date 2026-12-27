import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Emoji, EmojiText } from "@repo/ui/web/emoji";

/** One emoji drawn as its Noto image, over its own characters (#6735). */
afterEach(cleanup);

describe("Emoji", () => {
  it("draws the image the app serves, over the emoji's own characters", () => {
    const { container } = render(<Emoji emoji="❤️" />);
    const image = container.querySelector("img")!;
    expect(image.getAttribute("src")).toBe("/emoji/16.0.0/2764.png");
    expect(image.getAttribute("alt")).toBe("");
    // What a selection copies and a screen reader reads.
    expect(container.textContent).toBe("❤️");
  });

  it("leaves the system's glyph when the image can't load", () => {
    const { container } = render(<Emoji emoji="🫠" />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("🫠");
  });
});

describe("EmojiText", () => {
  it("draws each emoji in the words, and keeps the words", () => {
    const { container } = render(<EmojiText text="go team 🎉 ©" />);
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.textContent).toBe("go team 🎉 ©");
  });
});
