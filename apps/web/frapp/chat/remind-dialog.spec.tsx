import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTROL_WORDS, REMINDER_WORDS } from "@repo/validation";
import { RemindDialog, reminderInstant } from "./remind-dialog";

/**
 * Remind me at a day and time of your own (#6450's third slice, R6Menu's
 * "Pick a day and time").
 */
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("reminderInstant", () => {
  it("reads a picked day and time in the member's own time zone", () => {
    expect(reminderInstant("2026-11-20", "17:30")).toEqual(
      new Date(2026, 10, 20, 17, 30),
    );
    expect(reminderInstant("2026-11-20", "")).toBeNull();
  });
});

describe("the reminder dialog", () => {
  it("opens on tomorrow at 9:00 AM, and sets that when Set is pressed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onPick = vi.fn();
    render(<RemindDialog open onClose={vi.fn()} onPick={onPick} />);
    expect(
      screen.getByRole("dialog", { name: REMINDER_WORDS.title }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: REMINDER_WORDS.set }),
    );
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 10, 15, 9, 0));
  });

  it("says a time that has passed has passed, and sets nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Opened just before nine tomorrow comes round.
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onPick = vi.fn();
    render(<RemindDialog open onClose={vi.fn()} onPick={onPick} />);
    vi.setSystemTime(new Date(2026, 10, 15, 9, 30));
    await userEvent.click(
      screen.getByRole("button", { name: REMINDER_WORDS.set }),
    );
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByText(/already passed/)).toBeInTheDocument();
  });

  it("closes with Cancel", async () => {
    const onClose = vi.fn();
    render(<RemindDialog open onClose={onClose} onPick={vi.fn()} />);
    await userEvent.click(
      screen.getByRole("button", { name: CONTROL_WORDS.cancel }),
    );
    expect(onClose).toHaveBeenCalled();
  });
});
