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
  levels: [] as { channel_id: string; level: string }[] | undefined,
  levelsFailed: false,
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
    useChannelNotificationPreferences: () => ({
      data: state.levels,
      isError: state.levelsFailed,
    }),
    useSidebarPreferences: () => ({
      pinnedIds: new Set<string>(),
      collapsed: new Set(state.collapsed),
      filters: { unreadOnly: false, hideMuted: false },
    }),
    useSetSidebarFilter: () => ({ mutate: vi.fn() }),
    useSetSidebarSectionCollapsed: () => ({ mutate: state.setCollapsed }),
  };
});

import {
  CHANNEL_LIST_WORDS,
  ChannelList,
  moreUnreadLabel,
} from "./channel-list";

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
    state.levels = [];
    state.levelsFailed = false;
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

  it("draws emoji in a channel's name as Noto's, keeping the words (#6735)", () => {
    state.channels = [channel("a", "socials 🎉")];
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    const row = screen.getByRole("button", { name: "socials 🎉" });
    expect(row.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f389.png",
    );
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

  it("scrolls only the list to the next unread channel below it", async () => {
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    state.unread = [{ channel_id: "b", unread_count: 1, mention_count: 0 }];
    const scrolled = vi.spyOn(Element.prototype, "scrollTo");
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    // jsdom lays nothing out, so every unread row reads as below the fold.
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: moreUnreadLabel(1) }));
    expect(scrolled).toHaveBeenCalledTimes(1);
    const [list] = scrolled.mock.contexts as HTMLElement[];
    expect(list?.getAttribute("role")).toBe("group");
    expect(
      list?.contains(screen.getByRole("button", { name: /everyone/ })),
    ).toBe(true);
    scrolled.mockRestore();
  });

  // #6471: one rule with the phone. A muted channel's plain unread stays
  // quiet through a failed refetch of the levels, and every channel's does
  // while they have never loaded; a mention lights either way.
  it("keeps plain unread quiet while the levels are unknown or a refetch failed", () => {
    state.channels = [channel("a", "announcements"), channel("b", "everyone")];
    state.unread = [
      { channel_id: "a", unread_count: 4, mention_count: 2 },
      { channel_id: "b", unread_count: 1, mention_count: 0 },
    ];
    state.levels = undefined;
    const { unmount } = render(
      <ChannelList openChannelId={null} onOpen={vi.fn()} />,
    );
    expect(
      screen.getByRole("button", { name: /announcements/ }),
    ).toHaveAttribute("data-unread", "true");
    expect(
      screen.getByRole("button", { name: /everyone/ }),
    ).not.toHaveAttribute("data-unread");
    unmount();

    state.levels = [{ channel_id: "b", level: "off" }];
    state.levelsFailed = true;
    render(<ChannelList openChannelId={null} onOpen={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: /everyone/ }),
    ).not.toHaveAttribute("data-unread");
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
