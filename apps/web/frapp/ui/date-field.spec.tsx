import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CONTROL_WORDS } from "@repo/validation";
import { DateField } from "@repo/ui/web/date-field";
import { Field } from "@repo/ui/web/field";

/** Thursday, December 3, 2026, as R2Month's "today". */
const NOW = new Date(2026, 11, 3, 10, 0);

function Due({
  initial = "2026-12-12",
  onChange,
  min,
  max,
}: {
  initial?: string | null;
  onChange?: (day: string) => void;
  min?: string;
  max?: string;
}) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <DateField
      label="Due"
      placeholder="Add a date"
      value={value}
      now={NOW}
      min={min}
      max={max}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

const cell = (name: RegExp | string) => screen.getByRole("gridcell", { name });

/**
 * The DateField (#6445): a date is picked from a month a keyboard can walk,
 * and read written out. Never a native date input.
 */
describe("DateField", () => {
  it("reads the day written out, with the year only when it differs", () => {
    const { unmount } = render(<Due />);
    expect(
      screen.getByRole("button", { name: "Due, Saturday, December 12" }),
    ).toBeInTheDocument();
    unmount();
    render(<Due initial="2027-01-09" />);
    expect(
      screen.getByRole("button", { name: "Due, Saturday, January 9, 2027" }),
    ).toBeInTheDocument();
  });

  it("is a dashed pill with its placeholder while no day is picked", () => {
    render(<Due initial={null} />);
    expect(
      screen.getByRole("button", { name: "Due, Add a date" }),
    ).toHaveAttribute("data-empty");
  });

  it("opens on the picked day's month, with focus on that day", async () => {
    const user = userEvent.setup();
    render(<Due />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    const picked = cell("Saturday, December 12");
    expect(picked).toHaveAttribute("aria-selected", "true");
    expect(picked).toHaveFocus();
    expect(cell("Thursday, December 3")).toHaveAttribute(
      "aria-current",
      "date",
    );
    // Six weeks of seven, so the month never changes height.
    expect(screen.getAllByRole("gridcell")).toHaveLength(42);
    expect(
      screen
        .getAllByRole("columnheader")
        .map((head) => head.getAttribute("aria-label")),
    ).toEqual([
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ]);
  });

  it("opens on today when nothing is picked", async () => {
    const user = userEvent.setup();
    render(<Due initial={null} />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    expect(cell("Thursday, December 3")).toHaveFocus();
  });

  it("walks the grid with the keyboard", async () => {
    const user = userEvent.setup();
    render(<Due />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    await user.keyboard("{ArrowRight}");
    expect(cell("Sunday, December 13")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(cell("Sunday, December 20")).toHaveFocus();
    await user.keyboard("{End}");
    expect(cell("Saturday, December 26")).toHaveFocus();
    await user.keyboard("{Home}");
    expect(cell("Sunday, December 20")).toHaveFocus();
    await user.keyboard("{ArrowUp}{ArrowLeft}");
    expect(cell("Saturday, December 12")).toHaveFocus();
    // Only the day the keyboard is on is in the tab order.
    expect(
      screen
        .getAllByRole("gridcell")
        .filter((day) => day.getAttribute("tabindex") === "0"),
    ).toHaveLength(1);
  });

  it("follows the keyboard into the next month and year", async () => {
    const user = userEvent.setup();
    render(<Due initial="2026-12-31" />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    await user.keyboard("{ArrowRight}");
    expect(screen.getByText("January 2027")).toBeInTheDocument();
    expect(cell("Friday, January 1, 2027")).toHaveFocus();
    await user.keyboard("{PageUp}");
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    expect(cell("Tuesday, December 1")).toHaveFocus();
    await user.keyboard("{Shift>}{PageDown}{/Shift}");
    expect(screen.getByText("December 2027")).toBeInTheDocument();
  });

  it("Enter picks the day, closes, and gives focus back to the pill", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Due onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    await user.keyboard("{ArrowRight}{Enter}");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-12-13");
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Due, Sunday, December 13" }),
    ).toHaveFocus();
  });

  it("a press picks a day, and the arrows page the month without picking", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Due onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    await user.click(
      screen.getByRole("button", { name: CONTROL_WORDS.nextMonth }),
    );
    expect(screen.getByText("January 2027")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: CONTROL_WORDS.previousMonth }),
    );
    await user.click(cell("Friday, December 18"));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-12-18");
  });

  it("Escape closes without picking", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Due onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    await user.keyboard("{ArrowRight}{Escape}");
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("draws a day outside the month readable, and a press picks it (#6676)", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Due onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    const outside = cell("Monday, November 30");
    expect(outside).not.toHaveAttribute("aria-disabled");
    expect(outside).toHaveClass("ui-month-day--is-outside");
    expect(outside).not.toHaveClass("ui-month-day--is-off");
    await user.click(outside);
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-11-30");
  });

  it("draws only a day it won't take in the off colour", async () => {
    const user = userEvent.setup();
    render(<Due min="2026-12-10" max="2026-12-14" />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    expect(cell("Tuesday, December 15")).toHaveClass("ui-month-day--is-off");
    expect(cell("Monday, November 30")).toHaveClass("ui-month-day--is-off");
  });

  it("keeps the keyboard and the press inside min and max", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Due onChange={onChange} min="2026-12-10" max="2026-12-14" />);
    await user.click(screen.getByRole("button", { name: /Due/ }));
    await user.keyboard("{ArrowUp}");
    expect(cell("Thursday, December 10")).toHaveFocus();
    await user.keyboard("{PageDown}");
    expect(cell("Monday, December 14")).toHaveFocus();
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    const outside = cell("Tuesday, December 15");
    expect(outside).toHaveAttribute("aria-disabled", "true");
    await user.click(outside);
    expect(onChange).not.toHaveBeenCalled();
    // Greyed, and still focusable: an arrow that reached the limit while it
    // had the focus must not drop the focus out of the month.
    const previous = screen.getByRole("button", {
      name: CONTROL_WORDS.previousMonth,
    });
    const next = screen.getByRole("button", { name: CONTROL_WORDS.nextMonth });
    expect(previous).toHaveAttribute("aria-disabled", "true");
    expect(next).toHaveAttribute("aria-disabled", "true");
    expect(previous).not.toBeDisabled();
    await user.click(previous);
    expect(previous).toHaveFocus();
    expect(screen.getByText("December 2026")).toBeInTheDocument();
  });

  it("inside a Field, takes its label and its error, and names its month by the label (#6906)", async () => {
    const user = userEvent.setup();
    render(
      <Field label="Ends" error="Pick a date after the start">
        <DateField value="2026-12-12" now={NOW} onChange={() => {}} />
      </Field>,
    );
    const pill = screen.getByRole("button", {
      name: "Ends Saturday, December 12",
    });
    expect(pill).toHaveAttribute("aria-invalid", "true");
    expect(pill).toHaveAccessibleDescription("Pick a date after the start");
    await user.click(pill);
    expect(screen.getByRole("dialog", { name: "Ends" })).toBeInTheDocument();
  });
});
