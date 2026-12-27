import { hoverWordStates } from "@repo/ui/states/hover-word";
import { HoverWord, HoverWords } from "@repo/ui/web/hover-word";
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
