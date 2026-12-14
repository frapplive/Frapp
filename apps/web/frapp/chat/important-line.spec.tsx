import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IMPORTANT_STRIP_DISMISS_LABEL } from "@repo/hooks";
import { ImportantLine } from "./important-line";

/** `GET /v1/channels/{id}/important`'s oldest unseen one. */
const NEXT = {
  id: "m1",
  created_at: "2026-11-20T18:00:00Z",
  flagged_at: "2026-11-20T18:05:00Z",
  sender_id: "u2",
  author_name: null,
  excerpt: "Dues are due Friday",
};
const nameFor = (id: string) => ({ u2: "Jordan Hale" })[id] ?? null;

afterEach(cleanup);

describe("ImportantLine", () => {
  it("says how many, who sent the oldest and its first words", () => {
    render(
      <ImportantLine
        strip={{ total: 1, next: NEXT, dismiss: vi.fn() }}
        hidden={false}
        nameFor={nameFor}
        onJump={vi.fn()}
      />,
    );
    const jump = screen.getByRole("button", {
      name: "1 important message. Jump to it",
    });
    expect(jump).toHaveTextContent(
      "1 important message· Jordan Hale: Dues are due Friday",
    );
  });

  it("jumps to the oldest, and its X marks every one seen", async () => {
    const onJump = vi.fn();
    const dismiss = vi.fn();
    render(
      <ImportantLine
        strip={{ total: 3, next: NEXT, dismiss }}
        hidden={false}
        nameFor={nameFor}
        onJump={onJump}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "3 important messages. Jump to the oldest",
      }),
    );
    expect(onJump).toHaveBeenCalledWith("m1");
    await userEvent.click(
      screen.getByRole("button", { name: IMPORTANT_STRIP_DISMISS_LABEL }),
    );
    expect(dismiss).toHaveBeenCalled();
  });

  it("draws nothing with none unseen, or while a jump holds the top", () => {
    const { container, rerender } = render(
      <ImportantLine
        strip={{ total: 0, next: null, dismiss: vi.fn() }}
        hidden={false}
        nameFor={nameFor}
        onJump={vi.fn()}
      />,
    );
    expect(container.querySelector('[data-slot="important-line"]')).toBeNull();
    rerender(
      <ImportantLine
        strip={{ total: 1, next: NEXT, dismiss: vi.fn() }}
        hidden
        nameFor={nameFor}
        onJump={vi.fn()}
      />,
    );
    expect(container.querySelector('[data-slot="important-line"]')).toBeNull();
    // The live region stays, so a line that appears later is announced.
    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
  });
});
