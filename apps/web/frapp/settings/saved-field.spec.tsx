import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Group } from "@repo/ui/web/group";
import { SavedNumberRow } from "./saved-field";

/** A number on a settings page, in its row (#7573). */
describe("SavedNumberRow", () => {
  function draw(onSave = vi.fn(async () => true as const)) {
    const onKeyDown = vi.fn();
    render(
      // Stands in for the Settings window, which closes on Escape.
      <div onKeyDown={onKeyDown}>
        <Group>
          <SavedNumberRow
            title="Needs follow-up after"
            meta="Days without a logged contact"
            unit="days"
            value="7"
            min={1}
            max={60}
            required
            check={(next) =>
              Number(next) < 1 || Number(next) > 60
                ? "Pick from 1 to 60 days."
                : null
            }
            onSave={onSave}
          />
        </Group>
      </div>,
    );
    return {
      box: screen.getByRole("textbox", {
        name: "Needs follow-up after (days)",
      }),
      onSave,
      onKeyDown,
    };
  }

  it("puts the stored number back on Escape, which goes no further", async () => {
    const { box, onSave, onKeyDown } = draw();
    await userEvent.clear(box);
    await userEvent.type(box, "12");
    await userEvent.keyboard("{Escape}");
    expect(box).toHaveValue("7");
    expect(onKeyDown).not.toHaveBeenCalledWith(
      expect.objectContaining({ key: "Escape" }),
    );
    await userEvent.tab();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("saves on Enter, and says a number out of range in the row", async () => {
    const { box, onSave } = draw();
    await userEvent.clear(box);
    await userEvent.type(box, "0{Enter}");
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Pick from 1 to 60 days.")).toBeInTheDocument();
    expect(box).toHaveAttribute("aria-invalid", "true");
    await userEvent.clear(box);
    await userEvent.type(box, "14{Enter}");
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("14", "7"));
    expect(
      await screen.findByRole("img", { name: "Saved" }),
    ).toBeInTheDocument();
  });
});
