import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { customReminderProblem } from "@repo/hooks/use-message-reminders";
import {
  CustomReminderDialog,
  MessageReminderSubmenu,
} from "./message-reminder-menu";

/** The submenu as the message's More menu holds it (`message-item.tsx`). */
function MessageReminderMenu({
  onRemind,
}: {
  onRemind: (remindAt: Date) => void;
}) {
  const [customOpen, setCustomOpen] = useState(false);
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger>More actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <MessageReminderSubmenu
            onRemind={onRemind}
            onCustom={() => setCustomOpen(true)}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {customOpen ? (
        <CustomReminderDialog
          onClose={() => setCustomOpen(false)}
          onPick={(at) => {
            setCustomOpen(false);
            onRemind(at);
          }}
        />
      ) : null}
    </>
  );
}

afterEach(() => {
  vi.useRealTimers();
});

const open = async () => {
  await userEvent.click(screen.getByRole("button", { name: "More actions" }));
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Remind me about this" }),
  );
};

describe("MessageReminderSubmenu (#4957, #6637)", () => {
  it("lists Slack's five presets, then Custom…", async () => {
    render(<MessageReminderMenu onRemind={vi.fn()} />);
    await open();

    await screen.findByRole("menuitem", { name: "Custom…" });
    const items = screen
      .getAllByRole("menuitem")
      .map((item) => item.textContent)
      .filter((text) => text !== "Remind me about this");
    expect(items).toEqual([
      "In 20 minutes",
      "In 1 hour",
      "In 3 hours",
      "Tomorrow",
      "Next week",
      "Custom…",
    ]);
  });

  it("hands on a preset's time", async () => {
    const onRemind = vi.fn();
    render(<MessageReminderMenu onRemind={onRemind} />);
    await open();
    const before = Date.now();

    await userEvent.click(
      await screen.findByRole("menuitem", { name: "In 20 minutes" }),
    );

    const at = onRemind.mock.calls[0]![0] as Date;
    expect(at.getTime() - before).toBeGreaterThanOrEqual(20 * 60_000 - 1000);
    expect(at.getTime() - before).toBeLessThanOrEqual(20 * 60_000 + 5000);
  });

  it("Custom… picks a day and a time, tomorrow at 9:00 AM to start", async () => {
    const onRemind = vi.fn();
    render(<MessageReminderMenu onRemind={onRemind} />);
    await open();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Custom…" }),
    );

    const time = await screen.findByLabelText("Time");
    expect(time).toHaveValue("9 AM");
    await userEvent.clear(time);
    await userEvent.type(time, "5:30pm");
    await userEvent.click(screen.getByRole("button", { name: "Set reminder" }));

    const at = onRemind.mock.calls[0]![0] as Date;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    expect(at.getDate()).toBe(tomorrow.getDate());
    expect(at.getHours()).toBe(17);
    expect(at.getMinutes()).toBe(30);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks for a time when the typed one can't be read", async () => {
    const onRemind = vi.fn();
    render(<MessageReminderMenu onRemind={onRemind} />);
    await open();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Custom…" }),
    );
    const time = await screen.findByLabelText("Time");
    await userEvent.clear(time);
    await userEvent.type(time, "soon");
    await userEvent.click(screen.getByRole("button", { name: "Set reminder" }));
    expect(onRemind).not.toHaveBeenCalled();
    expect(await screen.findByText("Pick a day and a time.")).toBeVisible();
  });

  it("keeps the typed day while the time is unreadable", async () => {
    render(<MessageReminderMenu onRemind={vi.fn()} />);
    await open();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Custom…" }),
    );
    const time = await screen.findByLabelText("Time");
    await userEvent.clear(time);
    await userEvent.type(time, "soon");
    const day = screen.getByLabelText("Day");
    await userEvent.clear(day);
    await userEvent.type(day, "11/30");
    expect(day).toHaveValue("11/30");
  });

  it("refuses a time that has passed", async () => {
    const onRemind = vi.fn();
    render(<MessageReminderMenu onRemind={onRemind} />);
    await open();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Custom…" }),
    );

    const day = await screen.findByLabelText("Day");
    await userEvent.clear(day);
    await userEvent.type(day, "yesterday");
    await userEvent.click(screen.getByRole("button", { name: "Set reminder" }));

    expect(onRemind).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/That time has already passed/),
    ).toBeInTheDocument();
  });
});

describe("customReminderProblem", () => {
  const now = new Date(2026, 10, 14, 12);
  it("takes from now to a year ahead, as the API does", () => {
    expect(customReminderProblem(new Date(2026, 10, 14, 13), now)).toBeNull();
    expect(customReminderProblem(new Date(2027, 10, 13, 12), now)).toBeNull();
    expect(customReminderProblem(new Date(2026, 10, 14, 11), now)).toMatch(
      /already passed/,
    );
    expect(customReminderProblem(new Date(2027, 11, 1, 12), now)).toBe(
      "Pick a time within the next year.",
    );
  });
});
