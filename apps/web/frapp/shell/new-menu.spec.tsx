import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_ACTION_LABELS, WEB_NEW_ACTIONS } from "@repo/validation";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  kind: "chapter",
  chatOnly: false,
}));
const prefetch = vi.hoisted(() => vi.fn());

vi.mock("@repo/hooks/shell-look", () => ({
  useShellLook: () => ({
    access: {
      permissions: state.permissions,
      enabledModules: {},
      kind: state.kind,
      chatOnly: state.chatOnly,
    },
  }),
}));
vi.mock("@repo/ui/web/page-move", async (actual) => ({
  ...(await actual<typeof import("@repo/ui/web/page-move")>()),
  usePrefetchPages: () => prefetch,
}));

import { NewMenu } from "./new-menu";

const onNavigate = vi.fn();
const button = () => screen.getByRole("button", { name: "New" });
const open = async () => {
  render(<NewMenu form="full" onNavigate={onNavigate} />);
  await userEvent.click(button());
  const menu = await screen.findByRole("menu", { name: "New" });
  return within(menu).getAllByRole("menuitem");
};
const words = (rows: HTMLElement[]) => rows.map((row) => row.textContent);

/** New's menu, under its button (#9510). */
describe("NewMenu", () => {
  beforeEach(() => {
    state.permissions = ["members:view", "events:create"];
    state.kind = "chapter";
    state.chatOnly = false;
    onNavigate.mockReset();
    prefetch.mockReset();
  });

  it("lists what this member can start, and a pick opens its form", async () => {
    const rows = await open();
    expect(words(rows)).toEqual(["New event", "New message"]);
    await userEvent.click(rows[0]!);
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith("/events?new=1");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes on Escape, the focus back on New and nothing opened", async () => {
    await open();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button()).toHaveFocus();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  // The form takes the focus: the menu must not take it back to New after.
  it("leaves the focus where the form it opened put it", async () => {
    render(<input aria-label="Title" />);
    onNavigate.mockImplementation(() => screen.getByLabelText("Title").focus());
    await userEvent.click((await open())[0]!);
    expect(screen.getByLabelText("Title")).toHaveFocus();
  });

  it("has an address for every action the web starts, in the shared order, and fetches their pages as it opens", async () => {
    state.permissions = ["*"];
    expect(words(await open())).toEqual(
      WEB_NEW_ACTIONS.map((key) => NEW_ACTION_LABELS[key]),
    );
    // Resources reads both of its own: `new=1` opens Upload (3C13, #7305),
    // and `type=minutes&new=minutes` New minutes over the Minutes folder
    // (#7713).
    expect(prefetch).toHaveBeenCalledExactlyOnceWith([
      "/documents?type=minutes&new=minutes",
      "/events?new=1",
      "/events?new=task",
      "/messages?new=1",
      "/profile?open=service&new=1",
      "/documents?new=1",
    ]);
  });

  it("starts a council's event on the council's own Calendar (#8909)", async () => {
    state.kind = "council";
    state.permissions = ["council:calendar_manage"];
    await userEvent.click((await open())[0]!);
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith("/council-events?new=1");
  });

  it("holds chat alone where the rest is read only (#8877)", async () => {
    state.permissions = ["*"];
    state.chatOnly = true;
    expect(words(await open())).toEqual(["New message"]);
  });

  it("isn't drawn for a member who can start nothing", () => {
    state.permissions = [];
    render(<NewMenu form="full" onNavigate={onNavigate} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
