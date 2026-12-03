import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { EmojiPicker } from "./emoji-picker";

/**
 * The new look's emoji picker (#6450). jsdom lays nothing out, so these
 * checks can't see a height; they pin where the height is set instead.
 */
afterEach(cleanup);

function openPicker() {
  render(
    <EmojiPicker
      trigger={<button type="button">React</button>}
      open
      onOpenChange={vi.fn()}
      onPick={vi.fn()}
    />,
  );
}

describe("EmojiPicker", () => {
  it("sizes the box around the list, since the list's own scroller fills its parent (#6725)", () => {
    openPicker();
    const scroller = screen.getByTestId("virtuoso-scroller");
    // Virtuoso writes this inline, which beats any class on the scroller
    // itself: a height class there collapsed the list to one row.
    expect(scroller.style.height).toBe("100%");
    expect(scroller.className).not.toContain("h-picker-list");
    expect(scroller.parentElement?.className).toContain("fr:h-picker-list");
  });

  it("opens with its search field", () => {
    openPicker();
    expect(
      screen.getByPlaceholderText(CHAT_PICKER_WORDS.searchEmoji),
    ).toBeTruthy();
  });
});
