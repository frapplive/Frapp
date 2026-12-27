import { useState } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeBoxes } from "./code-boxes";
import { webMoveTimer } from "./content-ready";
import { OnHouseProvider } from "@repo/ui/web/stands-on";

/**
 * The emailed code: one field a phone can fill from Mail, drawn as boxes
 * across the whole width.
 */
afterEach(cleanup);

function Held({
  onComplete,
  ...rest
}: { onComplete?: (code: string) => void } & Partial<
  Parameters<typeof CodeBoxes>[0]
>) {
  const [value, setValue] = useState("");
  return (
    <CodeBoxes
      label="6-digit code"
      length={6}
      value={value}
      onChange={setValue}
      onComplete={onComplete}
      {...rest}
    />
  );
}

const field = () => screen.getByRole("textbox", { name: "6-digit code" });
const drawn = () => [
  ...field().parentElement!.querySelectorAll<HTMLElement>("span"),
];

describe("CodeBoxes", () => {
  it("is one field that a phone can fill from Mail", () => {
    render(<Held />);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(field()).toHaveAttribute("autocomplete", "one-time-code");
    expect(field()).toHaveAttribute("inputmode", "numeric");
    // Never see-through altogether: iOS takes no paste into a hidden field.
    expect(field()).toHaveClass("fr:opacity-unseen", "fr:text-transparent");
    expect(field()).not.toHaveClass("fr:opacity-hidden");
  });

  it("draws a box a digit, sharing the whole width", async () => {
    render(<Held autoFocus />);
    expect(field()).toHaveFocus();
    await userEvent.keyboard("123");
    expect(drawn().map((box) => box.textContent)).toEqual([
      "1",
      "2",
      "3",
      "",
      "",
      "",
    ]);
    for (const box of drawn()) expect(box).toHaveClass("fr:flex-1");
  });

  it("checks itself once, when the last box fills", async () => {
    const done = vi.fn();
    render(<Held autoFocus onComplete={done} />);
    await userEvent.keyboard("12345");
    expect(done).not.toHaveBeenCalled();
    await userEvent.keyboard("6");
    expect(done.mock.calls).toEqual([["123456"]]);
  });

  it("starts the wait for what it opens at its last digit, which is no press", () => {
    webMoveTimer.cancel();
    render(<Held />);
    const typed = (value: string) => {
      fireEvent.change(field(), { target: { value } });
      return webMoveTimer.open();
    };
    expect(typed("12345")).toBeNull();
    expect(typed("123456")).not.toBeNull();
  });

  it("takes a pasted code with words and spaces around it", () => {
    const done = vi.fn();
    render(<Held onComplete={done} />);
    fireEvent.change(field(), { target: { value: "Your code: 123 456" } });
    expect(done).toHaveBeenCalledWith("123456");
  });

  it("types after the last digit, whichever box was pressed, and still lets all of it be selected", async () => {
    render(<Held autoFocus />);
    const input = field() as HTMLInputElement;
    // React says what is selected as a press ends, so the whole press is made.
    const press = (from: number, to: number) => {
      fireEvent.mouseDown(input);
      act(() => input.setSelectionRange(from, to));
      fireEvent.mouseUp(input);
      return [input.selectionStart, input.selectionEnd];
    };
    await userEvent.keyboard("482");
    expect(press(0, 0)).toEqual([3, 3]);
    await userEvent.keyboard("9");
    expect(input).toHaveValue("4829");
    expect(press(0, 4)).toEqual([0, 4]);
  });

  it("keeps the focus while a code is checked, and leaves out what's typed then", async () => {
    const changed = vi.fn();
    const { rerender } = render(
      <CodeBoxes
        label="6-digit code"
        length={6}
        value="123456"
        onChange={changed}
        autoFocus
      />,
    );
    rerender(
      <CodeBoxes
        label="6-digit code"
        length={6}
        value="123456"
        onChange={changed}
        autoFocus
        checking
      />,
    );
    expect(field()).toHaveFocus();
    expect(field()).toBeEnabled();
    await userEvent.keyboard("{Backspace}");
    expect(changed).not.toHaveBeenCalled();
  });

  it("edges the digits in gold over the house, and in red when the code is wrong", () => {
    const code = (over: Partial<Parameters<typeof CodeBoxes>[0]>) => (
      <OnHouseProvider value>
        <CodeBoxes
          label="6-digit code"
          length={6}
          value="12"
          onChange={vi.fn()}
          {...over}
        />
      </OnHouseProvider>
    );
    const { rerender } = render(code({}));
    const gold = () =>
      drawn().filter((box) => box.classList.contains("fr:border-house-gold"));
    expect(gold()).toHaveLength(2);
    rerender(code({ value: "123456", checking: true }));
    expect(gold()).toHaveLength(6);
    rerender(code({ value: "", invalid: true }));
    expect(gold()).toHaveLength(0);
    for (const box of drawn()) expect(box).toHaveClass("fr:border-bad");
    expect(field()).toBeInvalid();
    // The first is where the next one is typed.
    act(() => field().focus());
    const [again, ...wrong] = drawn();
    expect(again).not.toHaveClass("fr:border-bad");
    for (const box of wrong) expect(box).toHaveClass("fr:border-bad");
  });
});
