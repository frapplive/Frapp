import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  NEW_ACTION_LABELS,
  SHELL_WORDS,
  WEB_NEW_ACTIONS,
} from "@repo/validation";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  kind: "chapter",
}));

vi.mock("./use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: {},
      kind: state.kind,
    },
  }),
}));
vi.mock("@repo/validation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/validation")>();
  return {
    ...actual,
    availableNewActions: (who: { council: boolean }) =>
      state.kind === "none" ? [] : actual.availableNewActions(who as never),
  };
});

import { NewPane } from "./new-pane";

const onClose = vi.fn();
const draw = (back: { to: string; onBack: () => void } | null = null) =>
  render(<NewPane back={back} onClose={onClose} />);

/** New, beside the page (#8548). */
describe("NewPane", () => {
  beforeEach(() => {
    state.permissions = ["members:view", "events:create"];
    state.kind = "chapter";
    onClose.mockReset();
  });

  it("is one titled list of what this member can start, and nothing else", () => {
    draw();
    const pane = screen.getByRole("region", { name: "New" });
    expect(pane).toHaveFocus();
    expect(
      within(pane).getByRole("heading", { level: 1, name: "New" }),
    ).toBeInTheDocument();
    expect(
      within(pane)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["New event", "New message"]);
    expect(within(pane).queryByRole("textbox")).toBeNull();
  });

  // Resources reads both: `new=1` opens Upload (3C13, #7305), and
  // `type=minutes&new=minutes` opens New minutes over the Minutes folder
  // (#7713).
  it("starts New minutes and Upload at the addresses Resources reads", () => {
    state.permissions = ["meetings:record", "chapter_docs:upload"];
    draw();
    expect(screen.getByRole("link", { name: "New minutes" })).toHaveAttribute(
      "href",
      "/documents?type=minutes&new=minutes",
    );
    expect(screen.getByRole("link", { name: "Upload" })).toHaveAttribute(
      "href",
      "/documents?new=1",
    );
  });

  it("has an address for every action the web starts, in the shared order", () => {
    state.permissions = ["*"];
    draw();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      WEB_NEW_ACTIONS.map((key) => NEW_ACTION_LABELS[key]),
    );
  });

  it("starts a council's event on the council's own Calendar (#8909)", () => {
    state.kind = "council";
    state.permissions = ["council:calendar_manage"];
    draw();
    expect(screen.getByRole("link", { name: "New event" })).toHaveAttribute(
      "href",
      "/council-events?new=1",
    );
  });

  it("says so when there is nothing this member can start", () => {
    state.kind = "none";
    draw();
    expect(screen.getByText(SHELL_WORDS.nothingToStart)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("closes from its X and on Escape, or goes back in a narrow window", async () => {
    const { unmount } = draw();
    await userEvent.click(screen.getByRole("button", { name: "Close New" }));
    screen.getByRole("region", { name: "New" }).focus();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();
    const onBack = vi.fn();
    draw({ to: "Messages", onBack });
    expect(screen.queryByRole("button", { name: "Close New" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Messages/ }));
    expect(onBack).toHaveBeenCalled();
  });
});
