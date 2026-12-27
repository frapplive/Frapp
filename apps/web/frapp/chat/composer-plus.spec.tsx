import { render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { isValidElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { COMPOSER_WORDS, CREATE_CARD_WORDS } from "@repo/validation";
import type { MenuEntry } from "@repo/ui/web/menu";
import { useComposerPlusButton } from "./composer-plus";

/** What the plus offers beside each thing waiting in the box. */
type Input = Parameters<typeof useComposerPlusButton>[0];
type Row = Exclude<MenuEntry, string> & {
  label: string;
  disabled?: boolean;
  detail?: string;
  onSelect: () => void;
};
const calls = { onPickingGif: vi.fn(), onPhoto: vi.fn(), onOpen: vi.fn() };
const plus = (over: Partial<Input> = {}) =>
  renderHook(() =>
    useComposerPlusButton({
      model: { plus: "menu", adds: true, addsCards: true, addsPhotos: true },
      cardWaiting: null,
      takesPhotos: true,
      takesGif: true,
      forms: [
        { kind: "poll", label: "Poll", why: null },
        { kind: "task", label: "Task", why: "Send the photo first" },
      ] as unknown as Input["forms"],
      create: {
        context: {} as never,
        drafts: new Set(["poll", "task"]),
        onOpen: calls.onOpen,
      },
      button: { current: null },
      pickingGif: false,
      onPickingGif: calls.onPickingGif,
      onPhoto: calls.onPhoto,
      ...over,
    }),
  ).result.current;
const rows = (over?: Partial<Input>) => {
  const node = plus(over);
  if (!isValidElement<{ entries: Row[] }>(node)) return {};
  return Object.fromEntries(node.props.entries.map((row) => [row.label, row]));
};
const card = (kind: string) =>
  ({ kind, face: { title: "Formal" } }) as unknown as ComposerCard;
/** The box with a card waiting takes no other, and no photos (#8187). */
const HOLDS = {
  plus: "menu",
  adds: true,
  addsCards: false,
  addsPhotos: false,
} as const;

describe("the plus's menu", () => {
  it("opens each thing it adds", () => {
    const menu = rows();
    menu[COMPOSER_WORDS.photo]!.onSelect();
    menu[COMPOSER_WORDS.gif]!.onSelect();
    menu.Poll!.onSelect();
    expect(calls.onPhoto).toHaveBeenCalledTimes(1);
    expect(calls.onPickingGif).toHaveBeenCalledWith(true);
    expect(calls.onOpen).toHaveBeenCalledWith("poll");
  });

  it("greys a form with why, over the draft it keeps", () => {
    const { Poll, Task } = rows();
    expect(Poll).toMatchObject({
      disabled: false,
      detail: CREATE_CARD_WORDS.draft,
    });
    expect(Task).toMatchObject({
      disabled: true,
      detail: "Send the photo first",
    });
  });

  it("holds Photo and GIF while a card waits, and says to send it first", () => {
    const menu = rows({ model: HOLDS, cardWaiting: card("event") });
    for (const label of [COMPOSER_WORDS.photo, COMPOSER_WORDS.gif]) {
      expect(menu[label]).toMatchObject({
        disabled: true,
        detail: expect.stringMatching(/first/i),
      });
    }
  });

  it("lets another GIF replace the one waiting", () => {
    const gif = rows({ model: HOLDS, cardWaiting: card("gif") })[
      COMPOSER_WORDS.gif
    ]!;
    expect(gif.disabled).toBe(false);
    expect(gif.detail).toBeUndefined();
  });

  it("leaves out what this box doesn't take", () => {
    const menu = rows({ takesPhotos: false, takesGif: false, forms: [] });
    expect(menu).toEqual({});
    expect(plus({ model: { ...HOLDS, plus: null } as never })).toBeNull();
  });
});

describe("the plus where a GIF is all it holds", () => {
  const only = { ...HOLDS, plus: "gif" } as Input["model"];

  it("opens the picker, and closes it again", async () => {
    const button = { current: null as HTMLButtonElement | null };
    const { rerender } = render(<>{plus({ model: only, button })}</>);
    const shown = () =>
      screen.getByRole("button", { name: COMPOSER_WORDS.sendGif });
    expect(shown()).toHaveAttribute("aria-expanded", "false");
    // The picker reads it, so a press here isn't a press outside.
    expect(button.current).toBe(shown());
    await userEvent.click(shown());
    expect(calls.onPickingGif).toHaveBeenLastCalledWith(true);
    rerender(<>{plus({ model: only, button, pickingGif: true })}</>);
    expect(shown()).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(shown());
    expect(calls.onPickingGif).toHaveBeenLastCalledWith(false);
  });
});
