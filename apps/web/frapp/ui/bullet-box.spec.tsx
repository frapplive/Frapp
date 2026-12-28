import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BulletBox } from "@repo/ui/web/bullet-box";

/**
 * The bullet box (#7288): Enter splits a line into a new bullet, Backspace
 * at a line's start joins it up, a pasted block becomes a bullet a line, and
 * the value is the section's text with blank lines dropped. The line rules
 * themselves are `minutes-not-yet.spec.ts` in `@repo/validation`.
 */

afterEach(cleanup);

function Box({
  initial,
  onText,
}: {
  initial: string;
  onText?: (text: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <BulletBox
      label="In short"
      placeholder="A line every member reads first"
      value={value}
      onChange={(next) => {
        setValue(next);
        onText?.(next);
      }}
    />
  );
}

const lines = () =>
  screen
    .getAllByRole("textbox", { name: "In short" })
    .map((field) => (field as HTMLTextAreaElement).value);

describe("BulletBox", () => {
  it("draws a bullet a line, markers taken off, with one line when empty", () => {
    const { unmount } = render(<Box initial={"- Formal moves\n• Crews of three"} />);
    expect(lines()).toEqual(["Formal moves", "Crews of three"]);
    unmount();
    render(<Box initial="" />);
    expect(lines()).toEqual([""]);
    expect(screen.getByPlaceholderText("A line every member reads first")).toBeTruthy();
  });

  it("splits the line at the caret on Enter, into a bullet that takes the focus", async () => {
    const onText = vi.fn();
    render(<Box initial="Formal moves" onText={onText} />);
    const [first] = screen.getAllByRole("textbox");
    await userEvent.click(first!);
    (first as HTMLTextAreaElement).setSelectionRange(6, 6);
    await userEvent.keyboard("{Enter}");
    expect(lines()).toEqual(["Formal", " moves"]);
    const [, second] = screen.getAllByRole("textbox");
    expect(document.activeElement).toBe(second);
    expect((second as HTMLTextAreaElement).selectionStart).toBe(0);
    expect(onText).toHaveBeenLastCalledWith("Formal\nmoves");
  });

  it("keeps a new empty bullet on screen, though the text drops it", async () => {
    const onText = vi.fn();
    render(<Box initial="Formal moves" onText={onText} />);
    const [first] = screen.getAllByRole("textbox");
    await userEvent.click(first!);
    (first as HTMLTextAreaElement).setSelectionRange(12, 12);
    await userEvent.keyboard("{Enter}");
    expect(lines()).toEqual(["Formal moves", ""]);
    await userEvent.keyboard("Crews");
    expect(lines()).toEqual(["Formal moves", "Crews"]);
    expect(onText).toHaveBeenLastCalledWith("Formal moves\nCrews");
  });

  it("joins a line to the one above on Backspace at its start", async () => {
    render(<Box initial={"Formal\nmoves"} />);
    const [, second] = screen.getAllByRole("textbox");
    await userEvent.click(second!);
    (second as HTMLTextAreaElement).setSelectionRange(0, 0);
    await userEvent.keyboard("{Backspace}");
    expect(lines()).toEqual(["Formalmoves"]);
    const [only] = screen.getAllByRole("textbox");
    expect(document.activeElement).toBe(only);
    expect((only as HTMLTextAreaElement).selectionStart).toBe(6);
  });

  it("leaves Backspace on the first line's start alone", async () => {
    render(<Box initial="Formal" />);
    const [first] = screen.getAllByRole("textbox");
    await userEvent.click(first!);
    (first as HTMLTextAreaElement).setSelectionRange(0, 0);
    await userEvent.keyboard("{Backspace}");
    expect(lines()).toEqual(["Formal"]);
  });

  it("makes a pasted block a bullet a line", () => {
    const onText = vi.fn();
    render(<Box initial="" onText={onText} />);
    const [first] = screen.getAllByRole("textbox");
    fireEvent.paste(first!, {
      clipboardData: { getData: () => "- One\n- Two\n- Three" },
    });
    expect(lines()).toEqual(["One", "Two", "Three"]);
    expect(onText).toHaveBeenLastCalledWith("One\nTwo\nThree");
  });

  it("takes a new value from outside", () => {
    const { rerender } = render(
      <BulletBox label="In short" value="Mine" onChange={() => {}} />,
    );
    rerender(<BulletBox label="In short" value={"Theirs\nAnd more"} onChange={() => {}} />);
    expect(lines()).toEqual(["Theirs", "And more"]);
  });
});
