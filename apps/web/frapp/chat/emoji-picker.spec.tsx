import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VirtuosoMockContext } from "react-virtuoso";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { EmojiPicker } from "./emoji-picker";

/**
 * The new look's emoji picker (#6450). jsdom lays nothing out: the height
 * check pins where the height is set, and the rest draws the list through
 * Virtuoso's mock context, which stands in for a measured viewport.
 */
beforeEach(() => localStorage.clear());
afterEach(cleanup);

function openPicker({ mockViewport = true } = {}) {
  const onPick = vi.fn();
  const onOpenChange = vi.fn();
  const picker = (
    <EmojiPicker
      trigger={<button type="button">React</button>}
      open
      onOpenChange={onOpenChange}
      onPick={onPick}
    />
  );
  render(
    mockViewport ? (
      <VirtuosoMockContext.Provider
        value={{ viewportHeight: 288, itemHeight: 32 }}
      >
        {picker}
      </VirtuosoMockContext.Provider>
    ) : (
      picker
    ),
  );
  return { onPick, onOpenChange };
}

describe("EmojiPicker", () => {
  it("sizes the box around the list, since the list's own scroller fills its parent (#6725)", () => {
    openPicker({ mockViewport: false });
    const scroller = screen.getByTestId("virtuoso-scroller");
    // Virtuoso writes this inline, which beats any class on the scroller
    // itself: a height class there collapsed the list to one row.
    expect(scroller.style.height).toBe("100%");
    expect(scroller.className).not.toContain("h-picker-list");
    expect(scroller.parentElement?.className).toContain("fr:h-picker-list");
  });

  it("draws the emoji, and a pick hands it back and closes", async () => {
    const { onPick, onOpenChange } = openPicker();
    await userEvent.click(
      screen.getByRole("button", { name: "grinning face" }),
    );
    expect(onPick).toHaveBeenCalledWith("😀");
    // Each cell draws Noto's image of its emoji (#6735).
    expect(
      screen
        .getByRole("button", { name: "smiling face with halo" })
        .querySelector("img")
        ?.getAttribute("src"),
    ).toBe("/emoji/16.0.0/1f607.png");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("offers flags, which Noto draws on every system (#6735)", async () => {
    openPicker();
    await userEvent.type(
      screen.getByPlaceholderText(CHAT_PICKER_WORDS.searchEmoji),
      "united states",
    );
    expect(
      screen.getByRole("button", { name: "flag: united states" }),
    ).toBeTruthy();
  });

  it("narrows to what the search matches, and says when nothing does", async () => {
    openPicker();
    const search = screen.getByPlaceholderText(CHAT_PICKER_WORDS.searchEmoji);
    await userEvent.type(search, "pizza");
    expect(screen.getByRole("button", { name: "pizza" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "grinning face" })).toBeNull();
    await userEvent.clear(search);
    await userEvent.type(search, "zzqx");
    expect(screen.getByText(CHAT_PICKER_WORDS.noEmoji)).toBeTruthy();
  });
});
