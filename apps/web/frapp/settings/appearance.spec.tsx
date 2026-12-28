import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  shape: "soft" as "soft" | "balanced" | "crisp" | undefined,
  save: vi.fn<(body: object) => Promise<void>>(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks", () => ({
  useUpdateUserSettings: () => ({ mutateAsync: state.save }),
  useUserSettings: () => ({
    data: state.shape ? { shape: state.shape } : undefined,
  }),
}));

import { AppearanceSettings } from "./appearance";

const radios = () => screen.getAllByRole("radio");
const checked = () =>
  radios().map((radio) => radio.getAttribute("aria-checked"));

/** Appearance: a member's own density, a page of Settings (#7947; #6720, 3F10). */
describe("Appearance", () => {
  beforeEach(() => {
    state.shape = "soft";
    state.save.mockReset().mockResolvedValue(undefined);
    toast.mockReset();
    window.localStorage.clear();
  });

  it("lists the three sets as one radio group, each a picture with its name", () => {
    render(<AppearanceSettings />);
    const group = screen.getByRole("radiogroup", {
      name: "Density",
    });
    expect(
      within(group)
        .getAllByRole("radio")
        .map((radio) => radio.textContent),
    ).toEqual(["Comfortable", "Standard", "Compact"]);
    // The section is named once, by its heading.
    expect(
      screen.getByRole("heading", { name: "Density" }),
    ).toBeInTheDocument();
  });

  it("checks the set the account holds, and follows it when it changes", () => {
    state.shape = "balanced";
    const view = render(<AppearanceSettings />);
    expect(checked()).toEqual(["false", "true", "false"]);
    // Only the picked one is a Tab stop, as in any radio group.
    expect(radios().map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);

    state.shape = "crisp";
    view.rerender(<AppearanceSettings />);
    expect(checked()).toEqual(["false", "false", "true"]);
  });

  it("is Soft until the account has answered and this browser kept nothing", () => {
    state.shape = undefined;
    render(<AppearanceSettings />);
    expect(checked()).toEqual(["true", "false", "false"]);
  });

  it("saves a pick to the account, and says so when the save fails", async () => {
    const user = userEvent.setup();
    state.save.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<AppearanceSettings />);
    await user.click(screen.getByRole("radio", { name: "Compact" }));
    expect(state.save.mock.calls).toEqual([[{ shape: "crisp" }]]);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "That didn't save. No connection.",
      }),
    );
  });

  it("saves nothing for a press on the set already in force", async () => {
    const user = userEvent.setup();
    render(<AppearanceSettings />);
    await user.click(screen.getByRole("radio", { name: "Comfortable" }));
    expect(state.save).not.toHaveBeenCalled();
  });

  it("moves between the sets with the keys without saving, and picks with Space or Enter", async () => {
    const user = userEvent.setup();
    render(<AppearanceSettings />);
    await user.tab();
    expect(screen.getByRole("radio", { name: "Comfortable" })).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("radio", { name: "Standard" })).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    // Round the end.
    expect(screen.getByRole("radio", { name: "Comfortable" })).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("radio", { name: "Compact" })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(screen.getByRole("radio", { name: "Comfortable" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("radio", { name: "Compact" })).toHaveFocus();
    // Stepping past a set never saved it.
    expect(state.save).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");
    expect(state.save.mock.calls).toEqual([[{ shape: "crisp" }]]);
    await user.keyboard("{ArrowUp} ");
    expect(state.save.mock.calls.at(-1)![0]).toEqual({ shape: "balanced" });
  });

  it("leaves a key held with a modifier to the browser", async () => {
    const user = userEvent.setup();
    render(<AppearanceSettings />);
    await user.tab();
    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}{Meta>}{ArrowDown}{/Meta}");
    expect(screen.getByRole("radio", { name: "Comfortable" })).toHaveFocus();
    expect(state.save).not.toHaveBeenCalled();
  });
});
