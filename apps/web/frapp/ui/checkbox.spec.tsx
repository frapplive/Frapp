import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "@repo/ui/web/checkbox";

describe("Checkbox", () => {
  it("is the browser's own checkbox, named by its words, and ticks on a press", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <Checkbox checked={false} onCheckedChange={onCheckedChange}>
        Remind me the day before
      </Checkbox>,
    );
    const box = screen.getByRole("checkbox", {
      name: "Remind me the day before",
    });
    expect(box).not.toBeChecked();
    await user.click(screen.getByText("Remind me the day before"));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("takes no press when it can't be changed", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <Checkbox checked disabled onCheckedChange={onCheckedChange}>
        Required by your chapter
      </Checkbox>,
    );
    const box = screen.getByRole("checkbox", {
      name: "Required by your chapter",
    });
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    await user.click(box);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });
});
