import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_FRAPP_NOTICE_WORDS } from "@repo/validation";

const state = vi.hoisted(() => ({ due: false, close: vi.fn() }));
vi.mock("@repo/hooks", () => ({
  useNewFrappNotice: () => ({ due: state.due, close: state.close }),
}));

import { NewFrappNotice } from "./new-frapp-notice";

/**
 * The one-time "new look" notice on web (#8023, in place of #6484's): drawn while it is due,
 * and every way of closing it records it.
 */
describe("NewFrappNotice", () => {
  beforeEach(() => {
    state.due = false;
    state.close.mockReset();
  });

  it("draws nothing once seen, or while the switch is off", () => {
    render(<NewFrappNotice />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says Frapp has a new look, asks for feedback and names the way back (#8023)", () => {
    state.due = true;
    render(<NewFrappNotice />);
    const dialog = screen.getByRole("dialog", {
      name: NEW_FRAPP_NOTICE_WORDS.title,
    });
    expect(dialog).toHaveTextContent("Frapp has a new look");
    expect(dialog).toHaveTextContent("we'd love your feedback");
    expect(dialog).toHaveTextContent("Settings → Use the previous look");
  });

  it("Got it closes it and records it", () => {
    state.due = true;
    render(<NewFrappNotice />);
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(state.close).toHaveBeenCalled();
  });

  it("Escape closes it and records it too", () => {
    state.due = true;
    render(<NewFrappNotice />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(state.close).toHaveBeenCalledTimes(1);
  });
});
