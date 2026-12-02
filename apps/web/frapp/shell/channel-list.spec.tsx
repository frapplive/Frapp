import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Channel = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
};
const state = vi.hoisted(() => ({
  channels: undefined as Channel[] | undefined,
  channelsFailed: false,
  categories: [] as { id: string; name: string }[],
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  collapsed: [] as string[],
  setCollapsed: vi.fn(),
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChannels: () => ({
      data: state.channels,
      isError: state.channelsFailed,
      error: state.channelsFailed ? new TypeError("Failed to fetch") : null,
      isFetching: false,
      refetch: vi.fn(),
    }),
    useCategories: () => ({ data: state.categories }),
    useChannelUnreadCounts: () => ({ data: state.unread, isError: false }),
    useChannelNotificationPreferences: () => ({ data: [], isError: false }),
    useSidebarPreferences: () => ({
      pinnedIds: new Set<string>(),
      collapsed: new Set(state.collapsed),
      filters: { unreadOnly: false, hideMuted: false },
    }),
    useSetSidebarFilter: () => ({ mutate: vi.fn() }),
    useSetSidebarSectionCollapsed: () => ({ mutate: state.setCollapsed }),
  };
});

import { CHANNEL_LIST_WORDS, ChannelList } from "./channel-list";

const channel = (
  id: string,
  name: string,
  category_id: string | null = null,
): Channel => ({
  id,
  name,
  type: "TEXT",
  category_id,
});

/** The channel list (R6Side), as drawn. */
describe("the channel list", () => {
  beforeEach(() => {
    state.channels = [];
    state.channelsFailed = false;
    state.categories = [];
    state.unread = [];
    state.collapsed = [];
    state.setCollapsed.mockReset();
  });

  it("puts a chapter's first two channels under one heading on day one", () => {
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { expanded: true })).toHaveTextContent(
      CHANNEL_LIST_WORDS.channels,
    );
    expect(
      screen.getByRole("button", { name: "announcements" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "everyone" }),
    ).toBeInTheDocument();
  });

  it("leaves direct messages to the Messages page", () => {
    state.channels = [
      channel("a", "announcements"),
      { id: "d", name: "Jordan Hale", type: "DM" },
    ];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Jordan Hale/ })).toBeNull();
  });

  it("marks the open channel, and opens the one pressed", async () => {
    const onOpen = vi.fn();
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    render(<ChannelList openChannelId="a" onOpen={onOpen} />);
    expect(
      screen.getByRole("button", { name: "announcements" }),
    ).toHaveAttribute("aria-current", "page");
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "everyone" }));
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("counts only what addresses you, and says what is unread", () => {
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    state.unread = [
      { channel_id: "a", unread_count: 4, mention_count: 2 },
      { channel_id: "b", unread_count: 1, mention_count: 0 },
    ];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    const mentioned = screen.getByRole("button", { name: /announcements/ });
    expect(mentioned).toHaveTextContent("2");
    expect(mentioned).toHaveAttribute("data-unread", "true");
    expect(screen.getByRole("button", { name: /everyone/ })).toHaveAttribute(
      "data-unread",
      "true",
    );
  });

  it("folds a category to its heading, saved to the account", async () => {
    state.categories = [{ id: "k1", name: "Committees" }];
    state.channels = [
      channel("a", "announcements"),
      channel("r", "recruitment", "k1"),
    ];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    const heading = screen
      .getAllByRole("button", { expanded: true })
      .find((button) => button.textContent?.includes("Committees"))!;
    await userEvent.setup().click(heading);
    expect(state.setCollapsed).toHaveBeenCalledWith(
      expect.objectContaining({ collapsed: true }),
    );
  });

  it("says plainly when the channels didn't load", () => {
    state.channels = undefined;
    state.channelsFailed = true;
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(screen.getByText(CHANNEL_LIST_WORDS.failed)).toBeInTheDocument();
  });
});
