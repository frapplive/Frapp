// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HoverWord, HoverWords } from "@repo/ui/web/hover-word";
import { LastInput, lastInputWasPointer } from "@repo/ui/web/last-input";

const press = (key: string, held = {}) =>
  fireEvent.keyDown(document.body, { key, ...held });

afterEach(() => {
  delete document.documentElement.dataset.lastInput;
});

describe("LastInput", () => {
  it("marks the page while a mouse was the last thing used", () => {
    const { unmount } = render(<LastInput />);
    expect(lastInputWasPointer()).toBe(false);
    fireEvent.pointerDown(document.body);
    expect(lastInputWasPointer()).toBe(true);
    press("Tab");
    expect(lastInputWasPointer()).toBe(false);
    fireEvent.pointerDown(document.body);
    unmount();
    expect(lastInputWasPointer()).toBe(false);
  });

  it("counts neither a shortcut nor a held modifier as the keyboard", () => {
    render(<LastInput />);
    fireEvent.pointerDown(document.body);
    press("Shift");
    press("c", { metaKey: true });
    press("c", { ctrlKey: true });
    expect(lastInputWasPointer()).toBe(true);
    press("Escape");
    expect(lastInputWasPointer()).toBe(false);
  });

  it("marks it even where the control keeps the press to itself", () => {
    render(
      <>
        <LastInput />
        <button type="button" onPointerDown={(e) => e.stopPropagation()}>
          More
        </button>
      </>,
    );
    fireEvent.pointerDown(screen.getByRole("button"));
    expect(lastInputWasPointer()).toBe(true);
  });
});

describe("a hover word", () => {
  const draw = () => {
    render(
      <HoverWords>
        <LastInput />
        <HoverWord word="More">
          <button type="button">...</button>
        </HoverWord>
      </HoverWords>,
    );
    return screen.getByRole("button");
  };

  it("shows for a key that reaches the control", () => {
    const button = draw();
    press("Tab");
    act(() => button.focus());
    expect(screen.queryByRole("tooltip")?.textContent).toBe("More");
  });

  it("stays away when a menu closed by a mouse hands the focus back", () => {
    const button = draw();
    fireEvent.pointerDown(document.body);
    act(() => button.focus());
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
