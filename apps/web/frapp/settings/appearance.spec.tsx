import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { radius, shapeSets } from "@repo/theme/tokens";

type Callbacks = { onError?: (error: unknown) => void };
const state = vi.hoisted(() => ({
  shape: "soft" as "soft" | "balanced" | "crisp" | undefined,
  save: vi.fn<(body: object, callbacks?: Callbacks) => void>(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks", () => ({
  useUpdateUserSettings: () => ({ mutate: state.save }),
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
    state.save.mockReset();
    toast.mockReset();
    window.localStorage.clear();
  });

  it("lists the three sets as one radio group, each with its name and its line", () => {
    render(<AppearanceSettings />);
    const group = screen.getByRole("radiogroup", {
      name: "Density",
    });
    expect(
      within(group)
        .getAllByRole("radio")
        .map((radio) => radio.textContent),
    ).toEqual(["Comfortable", "Standard", "Compact"]);
    expect(
      within(group)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual([
      "ComfortableThe most room",
      "StandardA little tighter",
      "CompactThe most on screen",
    ]);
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
    render(<AppearanceSettings />);
    await user.click(screen.getByRole("radio", { name: "Compact" }));
    expect(state.save).toHaveBeenCalledTimes(1);
    expect(state.save.mock.calls[0]![0]).toEqual({ shape: "crisp" });

    state.save.mock.calls[0]![1]!.onError!(new Error("offline"));
    expect(toast).toHaveBeenCalledWith({
      line: "That didn't save.",
    });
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
    expect(state.save.mock.calls).toEqual([
      [{ shape: "crisp" }, expect.anything()],
    ]);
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

  it("draws one check, on the member's pick", () => {
    state.shape = "balanced";
    const { container } = render(<AppearanceSettings />);
    const checks = container.querySelectorAll("[data-checked]");
    expect(checks).toHaveLength(1);
    expect(checks[0]!.closest('[role="listitem"]')!.textContent).toContain(
      "Standard",
    );
  });

  it("draws each set in its own spacing and everyone's corners, whatever set is in force", () => {
    state.shape = "crisp";
    const { container } = render(<AppearanceSettings />);
    for (const set of ["soft", "balanced", "crisp"] as const) {
      const preview = container.querySelector<HTMLElement>(
        `[data-shape-preview="${set}"]`,
      )!;
      const { size } = shapeSets[set];
      expect(preview.style.borderRadius).toBe(`${radius.pane}px`);
      expect(preview.style.padding).toBe(`${size.windowInset}px`);
      expect(preview.style.gap).toBe(`${size.paneGap}px`);
      expect(
        preview.querySelector<HTMLElement>('[data-part="button"]')!.style
          .borderRadius,
      ).toBe(`${radius.button}px`);
      // The field is drawn as every web field is, filled (2026-12-16).
      expect(
        preview.querySelector<HTMLElement>('[data-part="field"]'),
      ).toHaveClass("fr:rounded-t-chip", "fr:border-b-2");
      // A drawing, not content: the row's words say it.
      expect(preview.closest('[aria-hidden="true"]')).not.toBeNull();
    }
    // One width, so the three names start on one edge.
    const widths = [
      ...container.querySelectorAll<HTMLElement>("[data-shape-preview]"),
    ].map((preview) => preview.style.width);
    expect(new Set(widths).size).toBe(1);
  });
});
