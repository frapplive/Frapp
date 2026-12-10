import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Field } from "./field";
import { NumberField } from "./number-field";

function Held({
  start = "3",
  onCommit,
  onRevert,
}: {
  start?: string;
  onCommit?: () => void;
  onRevert?: () => boolean;
}) {
  const [value, setValue] = useState(start);
  return (
    <NumberField
      label="Bids expire after"
      unit="days"
      min={1}
      max={30}
      value={value}
      onChange={setValue}
      onCommit={onCommit}
      onRevert={onRevert}
    />
  );
}

/** The number typed in a row (#7573). */
describe("NumberField", () => {
  it("names itself with its unit, which a screen reader doesn't hear twice", () => {
    render(<Held />);
    const box = screen.getByRole("textbox", {
      name: "Bids expire after (days)",
    });
    expect(box).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByText("days")).toHaveAttribute("aria-hidden", "true");
  });

  it("takes digits only, up to max's length", async () => {
    render(<Held start="" />);
    const box = screen.getByRole("textbox");
    await userEvent.type(box, "1a-2.75");
    expect(box).toHaveValue("12");
  });

  it("steps with the arrow keys, inside min and max", async () => {
    render(<Held start="29" />);
    const box = screen.getByRole("textbox");
    box.focus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(box).toHaveValue("30");
    await userEvent.clear(box);
    await userEvent.keyboard("{ArrowDown}");
    expect(box).toHaveValue("1");
  });

  it("lands on the least it takes when stepped from empty", async () => {
    render(<Held start="" />);
    const box = screen.getByRole("textbox");
    box.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(box).toHaveValue("1");
  });

  // In a form with no commit of its own, Enter is the form's, as a text
  // field's is (the event type and study zone dialogs).
  it("leaves Enter to its form when it has no commit", async () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <NumberField label="Points" value="5" onChange={vi.fn()} />
        <button type="submit">Save</button>
      </form>,
    );
    await userEvent.type(screen.getByRole("textbox"), "{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("commits on Enter and on leaving, and reverts on Escape", async () => {
    const onCommit = vi.fn();
    const onRevert = vi.fn(() => true);
    render(<Held onCommit={onCommit} onRevert={onRevert} />);
    const box = screen.getByRole("textbox");
    await userEvent.type(box, "{Enter}");
    expect(onCommit).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Escape}");
    expect(onRevert).toHaveBeenCalledTimes(1);
    await userEvent.tab();
    expect(onCommit).toHaveBeenCalledTimes(2);
  });

  it("takes its label and error from a Field", () => {
    render(
      <Field label="Points" error="Points must be a whole number">
        <NumberField value="" onChange={vi.fn()} />
      </Field>,
    );
    const box = screen.getByLabelText("Points");
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription("Points must be a whole number");
  });
});
