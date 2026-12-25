import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelLink } from "@repo/hooks";
import { LINKS_PANE_WORDS, EMPTY_PLACES } from "@repo/validation";

const state = vi.hoisted(() => ({
  links: undefined as unknown[] | undefined,
  markDone: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChannelLinks: () => ({
    data: state.links,
    isError: false,
    refetch: vi.fn(),
  }),
  useSetActivityLinkState: () => ({ mutate: state.markDone }),
  useClearActivityLinkState: () => ({ mutate: state.clear }),
}));

import { LinksPane } from "./links-pane";

/** A channel's Links (#7590 part 5), built from the answer its API gives. */

const frame = { onClose: vi.fn() };

beforeEach(() => {
  state.links = undefined;
  state.markDone = vi.fn();
  state.clear = vi.fn();
});
afterEach(cleanup);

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
    expect(screen.getByText(EMPTY_PLACES.links.line)).toBeInTheDocument();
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
      name: LINKS_PANE_WORDS.markDone,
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
