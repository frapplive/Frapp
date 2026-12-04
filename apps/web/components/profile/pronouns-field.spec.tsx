import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PronounsField } from "./pronouns-field";

/** #6780: the field and its three chips, as `/profile` draws them. */
function Host({
  initial = "",
  onChange = vi.fn(),
}: {
  initial?: string;
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <PronounsField
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe("PronounsField (#6780)", () => {
  it("fills the field from a chip and lights it", async () => {
    render(<Host />);
    const chip = screen.getByRole("button", { name: "they/them" });
    expect(chip).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(chip);

    expect(screen.getByLabelText("Pronouns")).toHaveValue("they/them");
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "she/her" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("clears the field when the lit chip is pressed again", async () => {
    render(<Host initial="she/her" />);
    await userEvent.click(screen.getByRole("button", { name: "she/her" }));
    expect(screen.getByLabelText("Pronouns")).toHaveValue("");
  });

  it("takes typed pronouns, lighting no chip", async () => {
    render(<Host />);
    await userEvent.type(screen.getByLabelText("Pronouns"), "he/they");
    expect(screen.getByLabelText("Pronouns")).toHaveValue("he/they");
    for (const name of ["she/her", "he/him", "they/them"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    }
  });
});
