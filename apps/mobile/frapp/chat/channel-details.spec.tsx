import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A channel's details on the phone (#7038), at the top of its Members
 * screen: web's `DetailsPane` (`apps/web/frapp/chat/details-pane.spec.tsx`)
 * case for case, in web's words. Web's last case, the strip of faces with
 * "See all", has no twin: on the phone the members follow on the same
 * screen (`members-screen.spec.tsx`).
 */
const state = vi.hoisted(() => ({
  preferences: undefined as unknown[] | undefined,
  pinned: new Set<string>(),
  pinsKnown: true,
  setLevel: vi.fn(),
  setPinned: vi.fn(),
  options: undefined as unknown[] | undefined,
  optionsAsked: [] as boolean[],
}));

// The picker's list draws its rows here, as a phone does.
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
// `useNotificationLevel` reads these inside `@repo/hooks`, so they are
// mocked where it imports them from.
vi.mock("@repo/hooks/use-chat", () => ({
  useChannelNotificationPreferences: () => ({ data: state.preferences }),
  useSetChannelMute: () => ({ mutate: vi.fn() }),
  useSetChannelNotificationLevel: () => ({ mutate: state.setLevel }),
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const level = await vi.importActual<
    typeof import("@repo/hooks/channel-notification-level")
  >("@repo/hooks/channel-notification-level");
  return {
    ...names,
    ...level,
    useChapterAccent: () => null,
    useSidebarPreferences: () => ({ pinnedIds: state.pinned }),
    useSidebarPinsKnown: () => state.pinsKnown,
    useSetChannelPinned: () => ({ mutate: state.setPinned }),
    useChannelAccessOptions: (enabled: boolean) => {
      state.optionsAsked.push(enabled);
      return { data: enabled ? state.options : undefined };
    },
    useCategories: () => ({ data: [{ id: "cat1", name: "General" }] }),
    useMemberDisplayNames: () => ({
      byId: { u1: "Elias Brandt" },
      avatarFor: () => null,
      avatarTintFor: () => null,
    }),
  };
});

import { Switch } from "react-native";
import {
  CHANNEL_DEFAULT_LEVEL_LABELS,
  FOLLOW_MY_SETTING_LABEL,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { ChannelDetails } from "@/frapp/chat/channel-details";
import type { ScreenChannel } from "@/frapp/chat/screen-channel";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const CHANNEL: ScreenChannel = {
  id: "c1",
  name: "Brothers",
  type: "PUBLIC",
  description: "Everything the whole chapter needs to see.",
  category_id: "cat1",
  created_by: "u1",
  created_at: "2026-09-02T12:00:00Z",
  who_can_see: null,
  who_can_post: null,
};

describe("a channel's details on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // The year the channel was made in, so its day reads without one.
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    state.preferences = [
      { channel_id: "c1", level: "all", set_on_channel: false },
    ];
    state.pinned = new Set();
    state.pinsKnown = true;
    state.setLevel = vi.fn();
    state.setPinned = vi.fn();
    state.options = undefined;
    state.optionsAsked = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  const draw = async (channel: ScreenChannel = CHANNEL, canManage = false) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChannelDetails channel={channel} canManage={canManage} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );
  /** A fact reads as one thing: what it is, then its answer. */
  const fact = (label: string, value: string) =>
    labelled(`${label}, ${value}`).length > 0;
  const pressable = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === label,
    );
  const toggle = () => tree!.root.findByType(Switch);

  it("says what the channel is for, who sees and posts, its category, and when it was made and by whom", async () => {
    await draw();
    const lines = screenText(tree!).split("\n");
    expect(lines).toContain(CHANNEL.description);
    // Web's order: what it is for, yours, then the channel's.
    expect(lines.indexOf(CHANNEL.description!)).toBeLessThan(
      lines.indexOf(SIDE_PANE_WORDS.notifications),
    );
    expect(lines.indexOf(SIDE_PANE_WORDS.pinToTop)).toBeLessThan(
      lines.indexOf(SIDE_PANE_WORDS.theChannel),
    );
    expect(fact(SIDE_PANE_WORDS.whoCanSee, "Open to everyone")).toBe(true);
    expect(fact(SIDE_PANE_WORDS.whoCanPost, "Everyone who can see it")).toBe(
      true,
    );
    expect(fact(SIDE_PANE_WORDS.category, "General")).toBe(true);
    expect(
      fact(
        SIDE_PANE_WORDS.made,
        SIDE_PANE_WORDS.madeBy("September 2", "Elias Brandt"),
      ),
    ).toBe(true);
  });

  it("names a protected channel's roles to an officer, and only that it is protected to anyone else", async () => {
    const gated: ScreenChannel = {
      ...CHANNEL,
      type: "ROLE_GATED",
      who_can_see: ["role:r1"],
      who_can_post: ["role:r1"],
    };
    state.options = [
      { entry: "role:r1", kind: "role", id: "r1", name: "Cabinet" },
    ];
    await draw(gated, true);
    expect(fact(SIDE_PANE_WORDS.whoCanSee, "Cabinet")).toBe(true);
    expect(fact(SIDE_PANE_WORDS.whoCanPost, "Cabinet")).toBe(true);
    act(() => tree?.unmount());
    state.optionsAsked = [];
    await draw(gated);
    expect(fact(SIDE_PANE_WORDS.whoCanSee, "Only chosen roles")).toBe(true);
    // The roles' names are never asked for on a member's behalf.
    expect(state.optionsAsked.every((asked) => !asked)).toBe(true);
  });

  it("changes how the channel notifies you the moment a level is picked", async () => {
    await draw();
    act(() =>
      pressable(
        `${SIDE_PANE_WORDS.notifications}, ${FOLLOW_MY_SETTING_LABEL}`,
      ).props.onPress(),
    );
    act(() => pressable(CHANNEL_DEFAULT_LEVEL_LABELS.off).props.onPress());
    expect(state.setLevel).toHaveBeenCalledWith(
      { channelId: "c1", level: "off" },
      expect.anything(),
    );
  });

  it("holds the level while it isn't known, so nothing is overwritten unseen", async () => {
    state.preferences = undefined;
    await draw();
    // With no level read, the pill shows its placeholder, as web's does.
    const pill = pressable(
      `${SIDE_PANE_WORDS.notifications}, ${SIDE_PANE_WORDS.notifications}`,
    );
    expect(pill.props.disabled).toBe(true);
    expect(pill.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("pins the channel to the top of your list with the switch, and unpins it", async () => {
    await draw();
    expect(toggle().props.accessibilityLabel).toBe(SIDE_PANE_WORDS.pinToTop);
    expect(toggle().props.value).toBe(false);
    act(() => toggle().props.onValueChange(true));
    expect(state.setPinned).toHaveBeenCalledWith({
      channelId: "c1",
      pinned: true,
    });
    act(() => tree?.unmount());
    state.pinned = new Set(["c1"]);
    await draw();
    expect(toggle().props.value).toBe(true);
    act(() => toggle().props.onValueChange(false));
    expect(state.setPinned).toHaveBeenLastCalledWith({
      channelId: "c1",
      pinned: false,
    });
  });

  it("holds the switch until your pins are known", async () => {
    state.pinsKnown = false;
    await draw();
    expect(toggle().props.disabled).toBe(true);
  });

  it("draws no description line for a channel without one", async () => {
    await draw({ ...CHANNEL, description: null });
    expect(screenText(tree!).split("\n")[0]).toBe(
      SIDE_PANE_WORDS.notifications,
    );
  });
});
