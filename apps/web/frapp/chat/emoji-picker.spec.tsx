import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VirtuosoMockContext } from "react-virtuoso";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FREQUENT_EMOJI_STORAGE_KEY } from "@repo/chat-core/emoji-frequent";
import { SKIN_TONE_STORAGE_KEY } from "@repo/chat-core/emoji-skin";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { resetEmojiChoicesForTests } from "./emoji-choices";
import { belowSectionName } from "./emoji-grid";
import { EmojiPicker } from "./emoji-picker";

/**
 * The new look's emoji picker (#6450, #6735). jsdom lays nothing out: the
 * height check pins where the height is set, and the rest draws the list
 * through Virtuoso's mock context, which stands in for a measured viewport.
 * The panel loads in its own chunk, so each test waits for it.
 */
beforeEach(() => {
  localStorage.clear();
  resetEmojiChoicesForTests();
});
afterEach(cleanup);

const GRINNING = String.fromCodePoint(0x1f600);
const THUMBS = String.fromCodePoint(0x1f44d);
const DARK = String.fromCodePoint(0x1f3ff);

async function openPicker({ mockViewport = true } = {}) {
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
  const search = await screen.findByPlaceholderText(
    CHAT_PICKER_WORDS.searchEmoji,
  );
  return { onPick, onOpenChange, search };
}

describe("EmojiPicker", () => {
  it("sizes the box around the list, since the list's own scroller fills its parent (#6725)", async () => {
    await openPicker({ mockViewport: false });
    const scroller = screen.getByTestId("virtuoso-scroller");
    // Virtuoso writes this inline, which beats any class on the scroller
    // itself: a height class there collapsed the list to one row.
    expect(scroller.style.height).toBe("100%");
    expect(scroller.className).not.toContain("h-picker-list");
    expect(scroller.parentElement?.className).toContain("fr:h-picker-list");
  });

  it("draws the emoji, and a pick hands it back, counts it and closes", async () => {
    const { onPick, onOpenChange } = await openPicker();
    // Each cell draws Noto's image of its emoji (#6735).
    expect(
      screen
        .getByRole("option", { name: "smiling face with halo" })
        .querySelector("img")
        ?.getAttribute("src"),
    ).toBe("/emoji/16.0.0/1f607.png");
    await userEvent.click(
      screen.getByRole("option", { name: "grinning face" }),
    );
    expect(onPick).toHaveBeenCalledWith(GRINNING);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(localStorage.getItem(FREQUENT_EMOJI_STORAGE_KEY)).toContain(
      GRINNING,
    );
  });

  it("opens on the member's frequently used emoji", async () => {
    localStorage.setItem(
      FREQUENT_EMOJI_STORAGE_KEY,
      JSON.stringify([[THUMBS, 3, Date.now()]]),
    );
    await openPicker();
    expect(screen.getByText("Frequently used")).toBeTruthy();
    const first = screen.getAllByRole("option")[0]!;
    expect(first.getAttribute("aria-label")).toBe("thumbs up");
    expect(first.getAttribute("aria-selected")).toBe("true");
  });

  it("offers flags, which Noto draws on every system (#6735)", async () => {
    const { search } = await openPicker();
    await userEvent.type(search, "united states");
    expect(
      screen.getByRole("option", { name: "flag: united states" }),
    ).toBeTruthy();
  });

  it("narrows to what the search matches, and says when nothing does", async () => {
    const { search } = await openPicker();
    await userEvent.type(search, "pizza");
    expect(screen.getByRole("option", { name: "pizza" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "grinning face" })).toBeNull();
    await userEvent.clear(search);
    await userEvent.type(search, "zzqx");
    expect(screen.getByText(CHAT_PICKER_WORDS.noEmoji)).toBeTruthy();
  });

  it("moves with the arrows, and Enter picks the emoji in hand", async () => {
    const { onPick, search } = await openPicker();
    // Down a line and right one: the tenth emoji in Smileys, upside-down face.
    await userEvent.keyboard("{ArrowDown}{ArrowRight}");
    const active = screen
      .getAllByRole("option")
      .find((cell) => cell.getAttribute("aria-selected") === "true")!;
    expect(active.getAttribute("aria-label")).toBe("upside-down face");
    expect(search.getAttribute("aria-activedescendant")).toBe(active.id);
    await userEvent.keyboard("{ArrowUp}{ArrowLeft}{Enter}");
    expect(onPick).toHaveBeenCalledWith(GRINNING);
  });

  it("picks the first match on Enter", async () => {
    const { onPick, search } = await openPicker();
    await userEvent.type(search, "tears of joy{Enter}");
    expect(onPick).toHaveBeenCalledWith(String.fromCodePoint(0x1f602));
  });

  it("lets left and right edit a search until the arrows move into the list", async () => {
    const { onPick, search } = await openPicker();
    await userEvent.type(search, "pizz{ArrowLeft}");
    expect((search as HTMLInputElement).selectionStart).toBe(3);
    await userEvent.keyboard("{Enter}");
    expect(onPick).toHaveBeenCalledWith(String.fromCodePoint(0x1f355));
  });

  it("names the emoji in hand in its footer", async () => {
    const { search } = await openPicker();
    // The first, highlighted from the start.
    expect(screen.getByText("grinning face")).toBeTruthy();
    await userEvent.type(search, "food");
    await userEvent.hover(screen.getByRole("option", { name: "pizza" }));
    expect(screen.getByText("pizza")).toBeTruthy();
  });

  it("draws people and hands in the member's skin tone, kept for next time", async () => {
    const { search } = await openPicker();
    await userEvent.click(
      screen.getByRole("button", { name: "Skin tone: Default" }),
    );
    const tones = screen.getByRole("group", { name: "Skin tone" });
    await userEvent.click(within(tones).getByRole("button", { name: "Dark" }));
    expect(localStorage.getItem(SKIN_TONE_STORAGE_KEY)).toBe("5");
    await userEvent.type(search, "thumbs up");
    const cell = screen.getAllByRole("option")[0]!;
    expect(cell.textContent).toBe(`${THUMBS}${DARK}`);
    expect(cell.getAttribute("aria-label")).toBe("thumbs up");
    expect(
      screen.getByRole("button", { name: "Skin tone: Dark" }),
    ).toBeTruthy();
  });

  it("lists every section along its foot, and a symbol ends a search", async () => {
    const { search } = await openPicker();
    const row = screen.getByRole("toolbar", {
      name: CHAT_PICKER_WORDS.sections,
    });
    const names = within(row)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual([
      "Smileys & emotion",
      "People & body",
      "Animals & nature",
      "Food & drink",
      "Travel & places",
      "Activities",
      "Objects",
      "Symbols",
      "Flags",
    ]);
    // Line glyphs, never emoji.
    expect(row.querySelector("img")).toBeNull();
    await userEvent.type(search, "pizza");
    await userEvent.click(within(row).getByRole("button", { name: "Flags" }));
    expect((search as HTMLInputElement).value).toBe("");
  });

  it("jumps to a section from its symbol, with the highlight on its first emoji", async () => {
    await openPicker();
    const row = screen.getByRole("toolbar", {
      name: CHAT_PICKER_WORDS.sections,
    });
    await userEvent.click(within(row).getByRole("button", { name: "Flags" }));
    // The footer names the emoji in hand: the first flag.
    expect(await screen.findByText("chequered flag")).toBeTruthy();
    const active = screen
      .getAllByRole("option")
      .find((cell) => cell.getAttribute("aria-selected") === "true");
    expect(active?.getAttribute("aria-label")).toBe("chequered flag");
  });

  it("scrolls lines clear of the measured section header height at any root text size", async () => {
    const locate = belowSectionName(40);
    const locationParams = { index: 2 };
    expect(
      locate({
        itemTop: 139,
        itemBottom: 175,
        viewportTop: 100,
        viewportBottom: 388,
        locationParams,
      }),
    ).toEqual({ index: 2, align: "start" });
    expect(
      locate({
        itemTop: 140,
        itemBottom: 176,
        viewportTop: 100,
        viewportBottom: 388,
        locationParams,
      }),
    ).toBeNull();
    expect(
      locate({
        itemTop: 360,
        itemBottom: 396,
        viewportTop: 100,
        viewportBottom: 388,
        locationParams,
      }),
    ).toEqual({ index: 2, align: "end" });

    await openPicker();
    const header = document.querySelector<HTMLElement>("[data-section-name]");
    expect(header).not.toBeNull();
    const spy = vi.spyOn(header!, "getBoundingClientRect");
    await userEvent.keyboard("{ArrowDown}");
    expect(spy).toHaveBeenCalled();
  });
});

/**
 * The catalogue (~110 KB) loads with the panel, never with the chunk that
 * draws a thread (#6735): only the lazily loaded panel may import it.
 */
describe("the picker's chunk", () => {
  it("keeps the catalogue out of everything a message row imports", () => {
    for (const file of [
      "emoji-picker.tsx",
      "emoji-choices.ts",
      "message-row.tsx",
    ]) {
      const source = readFileSync(join(__dirname, file), "utf8");
      expect(source, file).not.toMatch(
        /from "@repo\/chat-core\/emoji(-data)?"/,
      );
      expect(source, file).not.toMatch(/from "\.\/emoji-grid"/);
    }
  });
});
