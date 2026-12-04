import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { EmojiPicker } from "./emoji-picker";

/**
 * The picker's panel is its own chunk (#6735). One that doesn't arrive says
 * so inside the popover instead of reaching the chat screen's error page.
 */
vi.mock("./emoji-grid", () => {
  throw new Error("ChunkLoadError: Loading chunk failed");
});

afterEach(cleanup);

describe("EmojiPicker without its panel", () => {
  it("says the emoji didn't load, inside the popover, with Try again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <EmojiPicker
        trigger={<button type="button">React</button>}
        open
        onOpenChange={vi.fn()}
        onPick={vi.fn()}
      />,
    );
    expect(await screen.findByText(CHAT_PICKER_WORDS.didntLoad)).toBeTruthy();
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
    // The trigger is still there: the chat screen didn't fall over.
    expect(screen.getByRole("button", { name: "React" })).toBeTruthy();
  });
});
