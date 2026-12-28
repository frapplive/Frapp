import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTROL_WORDS, REMINDER_WORDS } from "@repo/validation";
import { REMIND_TIMES } from "@repo/hooks/when-times";
import { WhenDialog } from "./when-dialog";

/**
 * Remind me at a day and time of your own (#6450's third slice, R6Menu's
 * "Pick a day and time").
 */
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("the reminder dialog", () => {
  it("opens on tomorrow at 9:00 AM, and sets that when Set is pressed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onPick = vi.fn();
    render(
      <WhenDialog
        open
        times={REMIND_TIMES}
        onClose={vi.fn()}
        onPick={onPick}
      />,
    );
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
    render(
      <WhenDialog
        open
        times={REMIND_TIMES}
        onClose={vi.fn()}
        onPick={onPick}
      />,
    );
    vi.setSystemTime(new Date(2026, 10, 15, 9, 30));
    await userEvent.click(
      screen.getByRole("button", { name: REMINDER_WORDS.set }),
    );
    expect(onPick).not.toHaveBeenCalled();
    expect(
      screen.getByText("That time has already passed. Pick a later time."),
    ).toBeInTheDocument();
  });

  it("asks before a changed time is thrown away", async () => {
    const onClose = vi.fn();
    render(
      <WhenDialog
        open
        times={REMIND_TIMES}
        onClose={onClose}
        onPick={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: new RegExp(`^${REMINDER_WORDS.time}`),
      }),
    );
    await userEvent.click(screen.getByRole("option", { name: "7:30 PM" }));
    await userEvent.click(
      screen.getByRole("button", { name: CONTROL_WORDS.cancel }),
    );
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes with Cancel", async () => {
    const onClose = vi.fn();
    render(
      <WhenDialog
        open
        times={REMIND_TIMES}
        onClose={onClose}
        onPick={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: CONTROL_WORDS.cancel }),
    );
    expect(onClose).toHaveBeenCalled();
  });
});
