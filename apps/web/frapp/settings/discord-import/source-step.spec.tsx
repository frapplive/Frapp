import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SourceStep } from "./source-step";

/** The first step of Discord import in the new look (#7697; P3HDiscord). */
describe("SourceStep", () => {
  it("offers both paths, and neither is preselected", () => {
    render(<SourceStep value={null} onChange={() => {}} botAvailable />);
    for (const name of [/Connect Discord/, /Upload an export/]) {
      const row = screen
        .getByRole("button", { name })
        .closest("[role=listitem]");
      expect(row?.getAttribute("aria-current")).toBeNull();
    }
    expect(screen.getByText("Recommended")).toBeInTheDocument();
    expect(screen.getByText("Always works")).toBeInTheDocument();
    expect(
      screen.getByText(/You will need the Manage Server permission in Discord/),
    ).toBeInTheDocument();
  });

  it("marks the selected option for assistive technology", () => {
    render(<SourceStep value="upload" onChange={() => {}} botAvailable />);
    const row = (name: RegExp) =>
      screen.getByRole("button", { name }).closest("[role=listitem]");
    expect(row(/Upload an export/)?.getAttribute("aria-current")).toBe("true");
    expect(row(/Connect Discord/)?.getAttribute("aria-current")).toBeNull();
  });

  it("picks a path on a press", () => {
    const onChange = vi.fn();
    render(<SourceStep value={null} onChange={onChange} botAvailable />);
    fireEvent.click(screen.getByRole("button", { name: /Connect Discord/ }));
    expect(onChange).toHaveBeenCalledWith("bot");
  });

  it("greys the bot, says why, and still offers the upload when the bot is unavailable", () => {
    const onChange = vi.fn();
    render(
      <SourceStep value={null} onChange={onChange} botAvailable={false} />,
    );
    expect(
      screen.getByText(/Use the export upload instead/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Connect Discord/ }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Upload an export/ }));
    expect(onChange).toHaveBeenCalledWith("upload");
  });
});
