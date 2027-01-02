import { hoverWordStates } from "@repo/ui/states/hover-word";
import { HoverWord, HoverWords } from "@repo/ui/web/hover-word";
import { Popover } from "@repo/ui/web/popover";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);

/** The web drawing of `packages/ui/src/hover-word`, which floats over a page. */
describe.each(Object.entries(hoverWordStates))(
  "a hover word: %s",
  (_, { said, draws }) => {
    it("shows its lines on keyboard focus, as the phone draws them", async () => {
      render(
        <HoverWords>
          <HoverWord {...said}>
            <button type="button">Mark</button>
          </HoverWord>
        </HoverWords>,
      );
      expect(screen.queryByRole("tooltip")).toBeNull();
      await userEvent.tab();
      expect(await screen.findByRole("tooltip")).toHaveTextContent(said.word);
      const bubble = document.querySelector(".ui-hover-word-bubble")!;
      const parts = [bubble, ...bubble.querySelectorAll(":scope > span")]
        .map((part) => /^ui-hover-word-([a-z]+)/.exec(part.className)?.[1])
        .filter(Boolean);
      expect(parts).toEqual(draws);
    });
  },
);

describe("Escape while a word shows", () => {
  const Marked = () => (
    <HoverWord word="Expand">
      <button type="button">Mark</button>
    </HoverWord>
  );

  it("closes the word, and is still there for the page to use", async () => {
    const onKey = vi.fn((event: KeyboardEvent) => event.defaultPrevented);
    window.addEventListener("keydown", onKey);
    render(
      <HoverWords>
        <Marked />
      </HoverWords>,
    );
    await userEvent.tab();
    await screen.findByRole("tooltip");
    onKey.mockClear();
    await userEvent.keyboard("{Escape}");
    window.removeEventListener("keydown", onKey);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(onKey).toHaveReturnedWith(false);
  });

  it("closes the popover it is in on the same press", async () => {
    render(
      <HoverWords>
        <Popover label="Filters" trigger={<button type="button">Open</button>}>
          <Marked />
        </Popover>
      </HoverWords>,
    );
    await userEvent.click(screen.getByText("Open"));
    await userEvent.tab();
    screen.getByText("Mark").focus();
    await screen.findByRole("tooltip");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

it("does nothing on a press: a mark is not a control", async () => {
  const onSubmit = vi.fn((event: { preventDefault: () => void }) =>
    event.preventDefault(),
  );
  render(
    <form onSubmit={onSubmit}>
      <StatusSymbol status="done" />
    </form>,
  );
  await userEvent.click(screen.getByRole("button"));
  expect(onSubmit).not.toHaveBeenCalled();
});
