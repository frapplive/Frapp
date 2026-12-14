import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelLink, MemberThread } from "@repo/hooks";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import { MORE_PANE_WORDS } from "@repo/validation";

const state = vi.hoisted(() => ({
  bookmarks: undefined as unknown[] | undefined,
  threads: undefined as unknown[] | undefined,
  threadsRefetch: vi.fn(),
  links: undefined as unknown[] | undefined,
  unsave: vi.fn(),
  markDone: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useBookmarks: () => ({
    data: state.bookmarks,
    isError: false,
    refetch: vi.fn(),
  }),
  useUnbookmarkMessage: () => ({ mutate: state.unsave }),
  useMemberThreads: () => ({
    data: state.threads,
    isError: false,
    refetch: state.threadsRefetch,
  }),
  // A channel, an unnamed group and a one-to-one, as `GET /v1/channels`
  // lists them (the server names a group it wasn't given a name for).
  useChannels: () => ({
    data: [
      { id: "c1", name: "general", type: "PUBLIC" },
      {
        id: "g1",
        name: "group-dm-1732212000000",
        type: "GROUP_DM",
        member_ids: ["u1", "u2", "u3"],
      },
      {
        id: "d1",
        name: "dm-00000000-0000-0000-0000-000000000001",
        type: "DM",
        member_ids: ["u1", "u2"],
      },
    ],
  }),
  useViewerUserId: () => "u1",
  useChannelLinks: () => ({
    data: state.links,
    isError: false,
    refetch: vi.fn(),
  }),
  useSetActivityLinkState: () => ({ mutate: state.markDone }),
  useClearActivityLinkState: () => ({ mutate: state.clear }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) =>
      ({ u2: "Jordan Hale", u3: "Sam Ortiz" })[id] ?? null,
    byId: { u2: "Jordan Hale", u3: "Sam Ortiz" },
  }),
}));

import { LinksPane, SavedPane, ThreadsPane } from "./more-panes";

/**
 * The member's own lists from More (#7590 part 5): Saved, Threads and a
 * channel's Links, each built from the answer its API gives.
 */

/** A message as `ChatMessageDto` carries it, the shape every list embeds. */
const message = (id: string, content: string) => ({
  id,
  channel_id: "c1",
  sender_id: "u2",
  content,
  is_deleted: false,
  created_at: "2026-11-20T18:00:00Z",
  edited_at: null,
  thread_root_id: null,
  attachment_count: 0,
  gif: null,
  forwarded_from: null,
  sender_blocked: false,
  type: "TEXT" as const,
  reply_to_id: null,
  metadata: {},
  is_pinned: false,
  pinned_at: null,
});

const frame = { onClose: vi.fn() };

beforeEach(() => {
  state.bookmarks = undefined;
  state.threads = undefined;
  state.links = undefined;
  state.unsave = vi.fn();
  state.markDone = vi.fn();
  state.clear = vi.fn();
  state.threadsRefetch = vi.fn();
});
afterEach(cleanup);

describe("SavedPane", () => {
  it("says it is loading, then that nothing is saved", () => {
    const { rerender } = render(<SavedPane {...frame} />);
    expect(
      screen.getByRole("status", { name: MORE_PANE_WORDS.savedLoading }),
    ).toBeInTheDocument();
    state.bookmarks = [];
    rerender(<SavedPane {...frame} />);
    expect(screen.getByText(MORE_PANE_WORDS.noSaved)).toBeInTheDocument();
  });

  it("lists each saved message, opening it in its channel, and takes one off", async () => {
    state.bookmarks = [
      {
        id: "b1",
        message_id: "m1",
        created_at: "2026-11-21T18:00:00Z",
        message_available: true,
        message: message("m1", "Dues are due Friday"),
      },
    ];
    render(<SavedPane {...frame} />);
    const link = screen.getByRole("link", { name: /Jordan Hale/ });
    expect(link).toHaveAttribute("href", "/chat?channel=c1&message=m1");
    expect(screen.getByText(/Dues are due Friday/)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: MORE_PANE_WORDS.removeSaved }),
    );
    expect(state.unsave).toHaveBeenCalledWith("m1");
  });

  it("opens a saved reply in its thread, at the reply", () => {
    state.bookmarks = [
      {
        id: "b1",
        message_id: "m2",
        created_at: "2026-11-21T18:00:00Z",
        message_available: true,
        message: {
          ...message("m2", "I'll drive"),
          thread_root_id: "r1",
          has_gif: false,
        },
      },
    ];
    render(<SavedPane {...frame} />);
    expect(screen.getByRole("link", { name: /Jordan Hale/ })).toHaveAttribute(
      "href",
      "/chat?channel=c1&thread=r1&message=m2",
    );
  });

  it("reads a blocked member's saved message as the tombstone, and still opens it", () => {
    state.bookmarks = [
      {
        id: "b1",
        message_id: "m1",
        created_at: "2026-11-21T18:00:00Z",
        message_available: true,
        // The API masks it, with a sentinel for its words.
        message: {
          ...message("m1", "[blocked]"),
          sender_blocked: true,
          has_gif: false,
        },
      },
    ];
    render(<SavedPane {...frame} />);
    const link = screen.getByRole("link", { name: /Jordan Hale/ });
    expect(link).toHaveAttribute("href", "/chat?channel=c1&message=m1");
    expect(
      screen.getByText((text) => text.includes(TOMBSTONE_TEXT)),
    ).toBeInTheDocument();
    expect(screen.queryByText(/\[blocked\]/)).not.toBeInTheDocument();
  });

  it("opens nothing for a message in a channel the member can't read, and still takes it off", async () => {
    state.bookmarks = [
      {
        id: "b1",
        message_id: "m1",
        created_at: "2026-11-21T18:00:00Z",
        message_available: false,
        message: { ...message("m1", ""), sender_id: null },
      },
    ];
    render(<SavedPane {...frame} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(MORE_PANE_WORDS.unavailable)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: MORE_PANE_WORDS.removeSaved }),
    );
    expect(state.unsave).toHaveBeenCalledWith("m1");
  });
});

describe("ThreadsPane", () => {
  const thread = (over: Partial<MemberThread> = {}): MemberThread => ({
    thread_root_id: "r1",
    state: "following",
    last_read_at: null,
    unread_count: 0,
    channel_id: "c1",
    last_reply_at: "2026-11-21T18:00:00Z",
    reply_count: 3,
    root: message("r1", "Who's driving Saturday?"),
    ...over,
  });

  it("reads the list again each time it opens", () => {
    render(<ThreadsPane {...frame} />);
    expect(state.threadsRefetch).toHaveBeenCalled();
  });

  it("names each thread's channel and parent, opening the thread beside it", () => {
    state.threads = [thread()];
    render(<ThreadsPane {...frame} />);
    const link = screen.getByRole("link", {
      name: "# general · Who's driving Saturday?",
    });
    expect(link).toHaveAttribute("href", "/chat?channel=c1&thread=r1");
    expect(screen.getByText("3 replies")).toBeInTheDocument();
  });

  it("names a group and a one-to-one by their people, with no #, as their own headers do", () => {
    state.threads = [
      thread({ thread_root_id: "r1", channel_id: "g1" }),
      thread({ thread_root_id: "r2", channel_id: "d1" }),
    ];
    render(<ThreadsPane {...frame} />);
    expect(
      screen.getByRole("link", {
        name: "Jordan Hale, Sam Ortiz · Who's driving Saturday?",
      }),
    ).toHaveAttribute("href", "/chat?channel=g1&thread=r1");
    expect(
      screen.getByRole("link", {
        name: "Jordan Hale · Who's driving Saturday?",
      }),
    ).toHaveAttribute("href", "/chat?channel=d1&thread=r2");
    expect(screen.queryByText(/group-dm-/)).not.toBeInTheDocument();
  });

  it("marks a thread with replies new to the member, and counts them", () => {
    state.threads = [thread({ unread_count: 2 })];
    render(<ThreadsPane {...frame} />);
    expect(screen.getByText("3 replies · 2 new")).toBeInTheDocument();
    expect(screen.getByRole("link").className).toContain("fr:font-bold");
  });

  it("says when there are none", () => {
    state.threads = [];
    render(<ThreadsPane {...frame} />);
    expect(screen.getByText(MORE_PANE_WORDS.noThreads)).toBeInTheDocument();
  });
});

describe("LinksPane", () => {
  const link = (over: Partial<ChannelLink> = {}): ChannelLink => ({
    id: "l1",
    url: "https://docs.google.com/forms/d/x",
    host: "docs.google.com",
    title: "5K volunteer shifts",
    message_id: "m1",
    thread_root_id: null,
    channel_id: "c1",
    channel_name: "general",
    channel_type: "PUBLIC",
    posted_by: "u2",
    posted_by_name: "Jordan Hale",
    posted_at: "2026-11-21T18:00:00Z",
    unread: false,
    snoozed_until: null,
    state: null,
    ...over,
  });

  it("says when the channel holds no sign-up link", () => {
    state.links = [];
    render(<LinksPane channelId="c1" {...frame} />);
    expect(screen.getByText(MORE_PANE_WORDS.noLinks)).toBeInTheDocument();
  });

  it("opens a link outside Frapp, titled by its page or else its host", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    state.links = [link(), link({ id: "l2", title: null })];
    render(<LinksPane channelId="c1" {...frame} />);
    expect(
      screen.getByRole("button", { name: "docs.google.com" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "5K volunteer shifts" }),
    );
    expect(open).toHaveBeenCalledWith(
      "https://docs.google.com/forms/d/x",
      "_blank",
      "noopener",
    );
    open.mockRestore();
  });

  it("marks a link done for the member, and takes the mark back", async () => {
    state.links = [link(), link({ id: "l2", state: "done" })];
    render(<LinksPane channelId="c1" {...frame} />);
    const [first, second] = screen.getAllByRole("button", {
      name: MORE_PANE_WORDS.markDone,
    });
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(second).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(first!);
    expect(state.markDone).toHaveBeenCalledWith("l1");
    await userEvent.click(second!);
    expect(state.clear).toHaveBeenCalledWith("l2");
    expect(
      within(screen.getAllByRole("listitem")[1]!).getByText(/Done/),
    ).toBeInTheDocument();
  });
});
