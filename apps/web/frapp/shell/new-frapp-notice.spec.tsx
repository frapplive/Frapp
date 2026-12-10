import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_FRAPP_NOTICE_WORDS } from "@repo/validation";

const state = vi.hoisted(() => ({ due: false, close: vi.fn() }));
vi.mock("@repo/hooks", () => ({
  useNewFrappNotice: () => ({ due: state.due, close: state.close }),
}));

import { NewFrappNotice } from "./new-frapp-notice";

/**
 * The new Frapp's first-time notice on web (#6484): drawn while it is due,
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

  it("says the app is still being built and names the way back", () => {
    state.due = true;
    render(<NewFrappNotice />);
    const dialog = screen.getByRole("dialog", {
      name: NEW_FRAPP_NOTICE_WORDS.title,
    });
    expect(dialog).toHaveTextContent("Back to the current Frapp");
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
