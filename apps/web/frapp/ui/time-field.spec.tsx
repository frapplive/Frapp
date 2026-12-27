import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { nothingMatchesLine } from "@repo/validation";
import {
  formatTimeLabel,
  QUARTER_HOURS,
  TimeField,
  timeOptions,
} from "./time-field";
import { Field } from "@repo/ui/web/field";

function Starts({
  initial = "18:30",
  onChange,
}: {
  initial?: string | null;
  onChange?: (time: string) => void;
}) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <TimeField
      label="Starts"
      placeholder="Add a time"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

/**
 * The TimeField (#6445): a time is picked from the day's quarter hours, and
 * a typed time is taken even off a quarter hour. Never a native time input.
 */
describe("a time's words", () => {
  it.each([
    ["18:30", "6:30 PM"],
    ["21:00", "9:00 PM"],
    ["00:00", "12:00 AM"],
    ["12:05", "12:05 PM"],
    ["06:48", "6:48 AM"],
  ])("%s reads %s", (time, label) => {
    expect(formatTimeLabel(time)).toBe(label);
  });

  it.each(["", null, "6:30", "24:00", "18:60", "noon"])(
    "%s is not a time",
    (time) => {
      expect(formatTimeLabel(time)).toBe("");
    },
  );
});

describe("the times offered for what was typed", () => {
  it("offers every quarter hour when nothing is typed", () => {
    expect(timeOptions("")).toEqual(QUARTER_HOURS);
    expect(QUARTER_HOURS).toHaveLength(96);
    expect(QUARTER_HOURS[0]).toBe("00:00");
    expect(QUARTER_HOURS[95]).toBe("23:45");
  });

  it.each([
    // typed, anchor, the first time offered
    ["648", "19:00", "18:48"],
    ["6:48 pm", "09:00", "18:48"],
    ["6:48pm", "09:00", "18:48"],
    ["18:48", "09:00", "18:48"],
    ["648", "09:00", "06:48"],
    ["7", "19:00", "19:00"],
    ["10", "09:00", "10:00"],
    ["noon", "19:00", "12:00"],
    ["0730", "19:00", "07:30"],
  ])("%s near %s leads with %s", (typed, anchor, first) => {
    expect(timeOptions(typed, anchor)[0]).toBe(first);
  });

  it("puts a typed time first once, then the quarter hours that start the same way", () => {
    expect(timeOptions("6:3", "19:00")).toEqual(["06:30", "18:30"]);
    expect(timeOptions("630", "19:00")).toEqual(["18:30", "06:30"]);
    expect(timeOptions("6", "19:00")).toEqual([
      "18:00",
      "06:00",
      "06:15",
      "06:30",
      "06:45",
      "18:15",
      "18:30",
      "18:45",
    ]);
  });

  it("offers nothing for what is not a time", () => {
    expect(timeOptions("banquet")).toEqual([]);
    expect(timeOptions("25:00")).toEqual([]);
  });
});

describe("TimeField", () => {
  it("reads the time as a clock writes it", () => {
    render(<Starts />);
    expect(
      screen.getByRole("button", { name: "Starts, 6:30 PM" }),
    ).toBeInTheDocument();
  });

  it("is a dashed pill with its placeholder while no time is picked", () => {
    render(<Starts initial={null} />);
    expect(
      screen.getByRole("button", { name: "Starts, Add a time" }),
    ).toHaveAttribute("data-empty");
  });

  it("opens the day's quarter hours on the picked time, ready to type", async () => {
    const user = userEvent.setup();
    render(<Starts />);
    await user.click(screen.getByRole("button", { name: /Starts/ }));
    expect(screen.getAllByRole("option")).toHaveLength(96);
    expect(screen.getByRole("combobox")).toHaveFocus();
    const picked = screen.getByRole("option", { name: "6:30 PM" });
    expect(picked).toHaveAttribute("aria-selected", "true");
    expect(picked.querySelector("svg")).not.toBeNull();
  });

  it("picks on a press, closes, and gives focus back to the pill", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Starts onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Starts/ }));
    await user.click(screen.getByRole("option", { name: "9:00 PM" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("21:00");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Starts, 9:00 PM" }),
    ).toHaveFocus();
  });

  it("takes a typed time that is not on a quarter hour", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Starts onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Starts/ }));
    await user.keyboard("648");
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["6:48 PM"]);
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("18:48");
    expect(
      screen.getByRole("button", { name: "Starts, 6:48 PM" }),
    ).toHaveFocus();
  });

  it("narrows as you type and says so when nothing is a time", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Starts onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Starts/ }));
    await user.keyboard("9:1");
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["9:15 AM", "9:15 PM"]);
    await user.keyboard("{Backspace}{Backspace}{Backspace}banquet");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByText(nothingMatchesLine("banquet"))).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("Escape closes without picking", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Starts onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Starts/ }));
    await user.keyboard("{ArrowDown}{Escape}");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("inside a Field, takes its label and its error, and names its list by the label (#6906)", async () => {
    const user = userEvent.setup();
    render(
      <Field label="Ends" error="Pick a time after the start">
        <TimeField value="18:30" onChange={() => {}} />
      </Field>,
    );
    const pill = screen.getByRole("button", { name: "Ends 6:30 PM" });
    expect(pill).toHaveAttribute("aria-invalid", "true");
    expect(pill).toHaveAccessibleDescription("Pick a time after the start");
    await user.click(pill);
    expect(screen.getByRole("dialog", { name: "Ends" })).toBeInTheDocument();
  });
});
