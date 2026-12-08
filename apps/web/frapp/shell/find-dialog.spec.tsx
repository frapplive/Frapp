import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const announcements = { id: "ch1", name: "announcements", type: "text" };
const state = vi.hoisted(() => ({
  permissions: ["members:view"] as string[],
  searchedFor: [] as string[],
  lagging: false,
  channelName: "announcements",
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useActiveChapterId: () => "c1",
    useChannelJump: () => ({
      channels: [{ ...announcements, name: state.channelName }],
      findChannels: [
        { ...announcements, name: state.channelName, category: undefined },
      ],
      unread: [],
      recent: [],
      countsKnown: true,
      countsFor: () => undefined,
      looksUnread: () => false,
      isMuted: () => false,
      categoryOf: () => undefined,
    }),
    useCurrentChapter: () => ({
      data: { name: "Northfield", enabled_modules: {}, kind: "chapter" },
    }),
    useCurrentUser: () => ({ data: { id: "u1" } }),
    useDebouncedValue: <T,>(value: T) => (state.lagging ? "" : value) as T,
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useSettingsPages: () => ({
      pages: [],
      ready: true,
      context: {
        platform: "web",
        permissions: state.permissions,
        aiAvailable: true,
        isModuleEnabled: () => true,
      },
    }),
    useSearch: (query: string) => {
      state.searchedFor.push(query);
      return { data: undefined, isFetching: false, isError: false };
    },
  };
});

import { FindDialog } from "./find-dialog";

function draw() {
  const onOpenChannel = vi.fn();
  const onNavigate = vi.fn();
  render(
    <FindDialog
      open
      onOpenChange={vi.fn()}
      onNavigate={onNavigate}
      onOpenChannel={onOpenChannel}
    />,
  );
  return {
    user: userEvent.setup(),
    onOpenChannel,
    onNavigate,
    field: screen.getByPlaceholderText("Search Northfield"),
  };
}

/** Search (R10Find, R10FindTyped, R15Shell's empty search), as drawn. */
describe("the search dialog", () => {
  beforeEach(() => {
    state.permissions = ["members:view"];
    state.searchedFor = [];
    state.lagging = false;
    state.channelName = "announcements";
  });

  it("never calls a miss before the typed words have gone out", async () => {
    state.lagging = true;
    const { user, field } = draw();
    await user.type(field, "banquet");
    expect(screen.queryByText('Nothing for "banquet"')).toBeNull();
    expect(screen.getByText("Searching")).toBeInTheDocument();
  });

  it("says only channels were looked through under three letters", async () => {
    const { user, field } = draw();
    await user.type(field, "zq");
    expect(await screen.findByText("Looked in channels")).toBeInTheDocument();
  });

  it("names what it searches, and has the field ready to type in", () => {
    const { field } = draw();
    expect(field).toHaveFocus();
  });

  it("finds a channel by its name, and opens it", async () => {
    const { user, field, onOpenChannel } = draw();
    await user.type(field, "annou");
    await user.click(
      await screen.findByRole("option", { name: /announcements/ }),
    );
    expect(onOpenChannel).toHaveBeenCalledWith("ch1");
  });

  it("draws emoji in a result as Noto's, keeping the words (#6735)", async () => {
    state.channelName = "announcements 📣";
    const { user, field } = draw();
    await user.type(field, "annou");
    const option = await screen.findByRole("option", { name: /announcements/ });
    expect(option).toHaveTextContent("announcements 📣");
    expect(option.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f4e3.png",
    );
  });

  it("repeats the word on a miss, and says where it looked", async () => {
    const { user, field } = draw();
    await user.type(field, "banquet");
    expect(
      await screen.findByText('Nothing for "banquet"'),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Looked in /)).toBeInTheDocument();
  });

  it("finds a setting, named by where it lives in Settings (#6456)", async () => {
    const { user, field, onNavigate } = draw();
    await user.type(field, "quiet hours");
    const option = await screen.findByRole("option", { name: /Quiet hours/ });
    expect(option).toHaveTextContent("Notifications");
    await user.click(option);
    // Today's page, lit at it, until Notifications is built in the window.
    expect(onNavigate).toHaveBeenCalledWith(
      "/preferences?section=notifications&setting=quiet-hours",
    );
  });

  it("finds no chapter setting a member can't change", async () => {
    const { user, field } = draw();
    await user.type(field, "roles");
    await screen.findByText(/^Looked in /);
    expect(screen.queryByRole("option", { name: /Roles/ })).toBeNull();
  });

  it("hands the words to Frapp Intelligence for someone who may ask", async () => {
    state.permissions = ["members:view", "ai:use"];
    const { user, field } = draw();
    await user.type(field, "banquet");
    expect(
      await screen.findByRole("option", {
        name: 'Ask Frapp Intelligence about "banquet"',
      }),
    ).toBeInTheDocument();
  });

  it("looks only through channels and settings for someone who can't see the roster", async () => {
    state.permissions = [];
    const { user, field } = draw();
    await user.type(field, "banquet");
    expect(state.searchedFor.every((query) => query === "")).toBe(true);
    expect(
      await screen.findByText("Looked in channels and settings"),
    ).toBeInTheDocument();
  });
});
