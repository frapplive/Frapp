import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHANNEL_EDIT_WORDS } from "@repo/hooks";
import {
  CHANNEL_DEFAULT_LEVEL_LABELS,
  FOLLOW_MY_SETTING_LABEL,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { DetailsPane } from "./details-pane";

/**
 * A channel's details (#6450's third slice, R15Messages): yours first (how
 * it notifies you, pinned to the top of your list), then the channel's own
 * facts, then who is in it.
 */
const state = vi.hoisted(() => ({
  preferences: undefined as unknown[] | undefined,
  pinned: new Set<string>(),
  pinsKnown: true,
  setLevel: vi.fn(),
  setPinned: vi.fn(),
  options: undefined as unknown[] | undefined,
  optionsAsked: [] as boolean[],
  members: [] as { user_id: string }[] | undefined,
  accessNames: [] as unknown[],
  namesAsked: [] as boolean[],
  update: vi.fn(),
}));
// `useNotificationLevel` reads these inside `@repo/hooks`, so they are
// mocked where it imports them from.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannelNotificationPreferences: () => ({ data: state.preferences }),
  useSetChannelNotificationLevel: () => ({ mutate: state.setLevel }),
  useSetChannelMute: () => ({ mutate: vi.fn() }),
  useChannelAccessOptions: (enabled: boolean) => {
    state.optionsAsked.push(enabled);
    return { data: enabled ? state.options : undefined };
  },
  useUpdateChannel: () => ({ mutateAsync: state.update }),
  useChannelAccessNamesQuery: (_channelId: string, enabled: boolean) => {
    state.namesAsked.push(enabled);
    return { data: enabled ? state.accessNames : undefined };
  },
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useSidebarPreferences: () => ({ pinnedIds: state.pinned }),
  useSidebarPinsKnown: () => state.pinsKnown,
  useSetChannelPinned: () => ({ mutate: state.setPinned }),
  useChannelAlbumRow: () => ({
    shown: false,
    following: false,
    open: true,
    album: null,
    busy: false,
    set: vi.fn(),
  }),
  useCategories: () => ({ data: [{ id: "cat1", name: "General" }] }),
  useChannelMembers: () => ({ data: state.members }),
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt" },
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

const CHANNEL: ChatChannel = {
  id: "c1",
  name: "Brothers",
  type: "PUBLIC",
  description: "Everything the whole chapter needs to see.",
  category_id: "cat1",
  created_by: "u1",
  created_at: "2026-09-02T15:00:00Z",
  who_can_see: null,
  who_can_post: null,
};

function pane(
  channel: ChatChannel = CHANNEL,
  props: Partial<Parameters<typeof DetailsPane>[0]> = {},
) {
  const handlers = {
    onSeeMembers: vi.fn(),
    onSeePinned: vi.fn(),
    onClose: vi.fn(),
  };
  render(
    <DetailsPane
      channel={channel}
      canManage={false}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

/** The answer beside a fact's label. */
const fact = (label: string) =>
  screen.getByText(label).parentElement?.querySelector("dd")?.textContent;

beforeEach(() => {
  state.preferences = [
    { channel_id: "c1", level: "all", set_on_channel: false },
  ];
  state.pinned = new Set();
  state.pinsKnown = true;
  state.setLevel = vi.fn();
  state.setPinned = vi.fn();
  state.options = undefined;
  state.optionsAsked = [];
  state.members = Array.from({ length: 8 }, (_, index) => ({
    user_id: `m${index}`,
  }));
  state.accessNames = [];
  state.namesAsked = [];
  state.update = vi.fn().mockResolvedValue({});
});
afterEach(cleanup);

describe("a channel's details", () => {
  it("says what the channel is for, who sees and posts, and its category, with no Made row", () => {
    pane();
    expect(
      screen.getByRole("heading", { level: 1, name: "# Brothers" }),
    ).toBeInTheDocument();
    expect(screen.getByText(CHANNEL.description!)).toBeInTheDocument();
    expect(fact(SIDE_PANE_WORDS.whoCanSee)).toBe("Open to everyone");
    expect(fact(SIDE_PANE_WORDS.whoCanPost)).toBe("Everyone who can see it");
    expect(fact(SIDE_PANE_WORDS.category)).toBe("General");
    expect(screen.queryByText("Made")).not.toBeInTheDocument();
  });

  const gated: ChatChannel = {
    ...CHANNEL,
    type: "ROLE_GATED",
    who_can_see: ["role:r1"],
    who_can_post: ["role:r1"],
  };

  it("shows a member the roles as read-only pills, from the roles every member can read (#7833)", () => {
    state.accessNames = [
      { entry: "role:r1", kind: "role", name: "Cabinet", color: "#5B8DEF" },
    ];
    pane(gated);
    expect(fact(SIDE_PANE_WORDS.whoCanSee)).toBe("Cabinet");
    expect(fact(SIDE_PANE_WORDS.whoCanPost)).toBe("Cabinet");
    expect(
      screen.queryByRole("button", { name: CHANNEL_EDIT_WORDS.addTo("see") }),
    ).not.toBeInTheDocument();
    // The officer's access list is never asked for on a member's behalf,
    // and the names for the list are.
    expect(state.optionsAsked.every((asked) => !asked)).toBe(true);
    expect(state.namesAsked).toContain(true);
  });

  it("lets an officer add a role with the +, saving at once with Undo", async () => {
    state.options = [
      { entry: "role:r1", kind: "role", id: "r1", name: "Cabinet" },
      { entry: "role:r2", kind: "role", id: "r2", name: "Rush chairs" },
    ];
    pane(gated, { canManage: true });
    expect(fact(SIDE_PANE_WORDS.whoCanSee)).toBe("Cabinet");
    // The only pill can't be taken off: the list would be empty.
    expect(
      screen.queryByRole("button", {
        name: CHANNEL_EDIT_WORDS.remove("Cabinet"),
      }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: CHANNEL_EDIT_WORDS.addTo("see") }),
    );
    await userEvent.click(screen.getByRole("option", { name: "Rush chairs" }));
    expect(state.update).toHaveBeenCalledWith({
      id: "c1",
      body: { who_can_see: ["role:r1", "role:r2"] },
    });
  });

  it("lets an officer rename the channel on Enter, and keeps the name on Escape", async () => {
    pane(CHANNEL, { canManage: true });
    const name = screen.getByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Brothers only{Escape}");
    expect(name).toHaveValue("Brothers");
    expect(state.update).not.toHaveBeenCalled();
    await userEvent.clear(name);
    await userEvent.type(name, "Brothers only{Enter}");
    expect(state.update).toHaveBeenCalledWith({
      id: "c1",
      body: { name: "Brothers only" },
    });
  });

  it("changes how the channel notifies you the moment a level is picked", async () => {
    pane();
    await userEvent.click(
      screen.getByRole("button", {
        name: `${SIDE_PANE_WORDS.notifications}, ${FOLLOW_MY_SETTING_LABEL}`,
      }),
    );
    await userEvent.click(
      screen.getByRole("option", { name: CHANNEL_DEFAULT_LEVEL_LABELS.off }),
    );
    expect(state.setLevel).toHaveBeenCalledWith(
      { channelId: "c1", level: "off" },
      expect.anything(),
    );
  });

  it("holds the level while it isn't known, so nothing is overwritten unseen", () => {
    state.preferences = undefined;
    pane();
    expect(
      screen.getByRole("button", { name: /Notifications/ }),
    ).toBeDisabled();
  });

  it("pins the channel to the top of your list with the switch, and unpins it", async () => {
    pane();
    const toggle = screen.getByRole("switch", {
      name: SIDE_PANE_WORDS.pinToTop,
    });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    await userEvent.click(toggle);
    expect(state.setPinned).toHaveBeenCalledWith({
      channelId: "c1",
      pinned: true,
    });
    cleanup();
    state.pinned = new Set(["c1"]);
    pane();
    await userEvent.click(screen.getByRole("switch"));
    expect(state.setPinned).toHaveBeenLastCalledWith({
      channelId: "c1",
      pinned: false,
    });
  });

  it("holds the switch until your pins are known", () => {
    state.pinsKnown = false;
    pane();
    expect(screen.getByRole("switch")).toBeDisabled();
  });

  it("counts the members, says how many more there are, and opens them all", async () => {
    const { onSeeMembers } = pane();
    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText(SIDE_PANE_WORDS.andMore(2))).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: SIDE_PANE_WORDS.seeAll }),
    );
    expect(onSeeMembers).toHaveBeenCalled();
  });
});
