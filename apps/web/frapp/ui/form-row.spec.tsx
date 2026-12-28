import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TypeRow } from "@repo/ui/web/form-row";

describe("TypeRow", () => {
  it("is typed from a press on its name", async () => {
    const onChange = vi.fn();
    render(<TypeRow title="Hometown" value="" onChange={onChange} />);
    await userEvent.click(screen.getByText("Hometown"));
    expect(screen.getByRole("textbox", { name: "Hometown" })).toHaveFocus();
    await userEvent.keyboard("O");
    expect(onChange).toHaveBeenCalledWith("O");
  });

  it("says what is wrong under it, and the field is read with it", () => {
    const { rerender } = render(
      <TypeRow title="Phone" value="55" onChange={vi.fn()} />,
    );
    const field = screen.getByRole("textbox", { name: "Phone" });
    expect(field).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(
      <TypeRow
        title="Phone"
        value="55"
        onChange={vi.fn()}
        error="That's too short."
      />,
    );
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("That's too short.");
  });
});
