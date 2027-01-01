import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A channel's details on the phone (#7038), on their own screen (#7899):
 * web's `DetailsPane` (`apps/web/frapp/chat/details-pane.spec.tsx`) case
 * for case, in web's words. Web's strip of faces with "See all" is the
 * screen's Members row on the phone (`channel-details-screen.spec.tsx`),
 * and web's Links row has no phone screen to open.
 */
const state = vi.hoisted(() => ({
  preferences: undefined as unknown[] | undefined,
  pinned: new Set<string>(),
  pinsKnown: true,
  setLevel: vi.fn(),
  setPinned: vi.fn(),
  options: undefined as unknown[] | undefined,
  optionsAsked: [] as boolean[],
  accessNames: [] as unknown[],
  namesAsked: [] as boolean[],
  update: vi.fn(),
  /** The channel's background, as `useChatBackground` selects it. */
  background: undefined as
    | undefined
    | { background: string; source: string; photo_url: null; paint: string },
  saveBackground: vi.fn(),
  setBackground: vi.fn(),
  requestPhotoUrl: vi.fn(),
  setLock: vi.fn(),
  setMute: vi.fn(),
  permissions: [] as string[],
  reports: undefined as unknown[] | undefined,
  reportsAsked: [] as [string | undefined, boolean][],
  categories: [{ id: "cat1", name: "General" }] as {
    id: string;
    name: string;
    who_can_see?: string[] | null;
    who_can_post?: string[] | null;
  }[],
  nav: vi.fn(),
}));

// The picker's list draws its rows here, as a phone does.
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
// `useNotificationLevel` and `useChannelDetailsEdit` read these inside
// `@repo/hooks`, so they are mocked where it imports them from.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannelNotificationPreferences: () => ({ data: state.preferences }),
  useSetChannelMute: () => ({ mutate: state.setMute }),
  useSetChannelNotificationLevel: () => ({ mutate: state.setLevel }),
  useChannelAccessOptions: (enabled: boolean) => {
    state.optionsAsked.push(enabled);
    return { data: enabled ? state.options : undefined };
  },
  useUpdateChannel: () => ({ mutateAsync: state.update }),
  useChannelAccessNamesQuery: (_channelId: string, enabled: boolean) => {
    state.namesAsked.push(enabled);
    return { data: enabled ? state.accessNames : undefined };
  },
  useCategories: () => ({ data: state.categories }),
  useSetChannelDisplayLock: () => ({ mutate: state.setLock, isPending: false }),
}));
vi.mock("@repo/hooks/shared-conversations", async (importOriginal) => {
  const { nothingShared } =
    await import("@repo/hooks/shared-conversation-fixtures");
  return {
    ...(await importOriginal<
      typeof import("@repo/hooks/shared-conversations")
    >()),
    ...nothingShared(await import("@repo/hooks/use-chat")),
  };
});
vi.mock("@repo/hooks/use-class-words", () => ({
  useClassWords: () => ({
    classTerm: "Pledge class",
    orderTerm: "Fraternal order",
  }),
}));
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [],
    memberCount: 0,
    nameOf: () => "",
    loading: false,
    failed: false,
  }),
  useWhoLooks: () => () => undefined,
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMembers: () => ({ data: [], isLoading: false }),
  useMemberDisplayNames: () => ({
    byId: new Map(),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock(
  "../../../../packages/hooks/src/use-chat-sidebar",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../../packages/hooks/src/use-chat-sidebar")
    >()),
    useSidebarPreferences: () => ({ pinnedIds: state.pinned }),
    useSidebarPinsKnown: () => state.pinsKnown,
    useSetChannelPinned: () => ({ mutate: state.setPinned }),
  }),
);
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  useChannelAlbumRow: () => ({
    shown: false,
    following: false,
    open: true,
    album: null,
    busy: false,
    set: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => state.permissions,
}));
vi.mock("@repo/hooks/use-chat-reports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-reports")>()),
  useChatReports: (_status: string, channelId?: string, enabled = true) => {
    state.reportsAsked.push([channelId, enabled]);
    return { data: enabled ? state.reports : undefined };
  },
}));
vi.mock("@repo/hooks/use-chat-background", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-background")>()),
  useChatBackground: () => ({ data: state.background }),
  useChapterChatBackground: () => ({
    data: { background: "gold-glow", holiday_season: false },
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useDeleteChannel: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSetChannelBackground: () => ({ mutateAsync: state.setBackground }),
  useRequestChatBackgroundPhotoUrl: () => ({
    mutateAsync: state.requestPhotoUrl,
  }),
}));
vi.mock("@/lib/chat/chat-background-photo", () => ({
  saveChatBackgroundPick: (...args: unknown[]) => state.saveBackground(...args),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), dismissTo: vi.fn() },
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => state.nav,
}));

import { Switch } from "react-native";
import {
  CHANNEL_EDIT_WORDS,
  CHAPTER_PROFILE_WORDS,
  DELETE_CHANNEL_LABEL,
} from "@repo/hooks";
import { channelLinksPath, settingsPageRoute } from "@/frapp/shell/places";
import {
  CHANNEL_DEFAULT_LEVEL_LABELS,
  LINKS_PANE_WORDS,
  CHANNEL_SETTINGS_COPY,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { getLockedChannels, setChannelLocked } from "@repo/chat-core/density";
import { resetChatDensityForTests } from "@/lib/chat/chat-density";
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
    state.accessNames = [];
    state.namesAsked = [];
    state.update = vi.fn().mockResolvedValue({});
    state.background = {
      background: "gold-glow",
      source: "chapter",
      photo_url: null,
      paint: "gold-glow",
    };
    state.saveBackground = vi.fn().mockResolvedValue({ status: "saved" });
    state.setBackground = vi.fn().mockResolvedValue({});
    state.requestPhotoUrl = vi.fn().mockResolvedValue({});
    state.setLock = vi.fn();
    state.setMute = vi.fn();
    state.permissions = [];
    state.reports = undefined;
    state.reportsAsked = [];
    state.categories = [{ id: "cat1", name: "General" }];
    state.nav = vi.fn();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  const draw = async (
    channel: ScreenChannel = CHANNEL,
    canManage = false,
    look: { canLockDisplay?: boolean; canSetBackground?: boolean } = {},
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChannelDetails channel={channel} canManage={canManage} {...look} />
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

  it("says what the channel is for, who sees and posts, and its category, with no Made row (#7833)", async () => {
    await draw();
    const lines = screenText(tree!).split("\n");
    expect(lines).toContain(CHANNEL.description);
    // Web's order: what it is for, yours, then the channel's.
    expect(lines.indexOf(CHANNEL.description!)).toBeLessThan(
      lines.indexOf(SIDE_PANE_WORDS.notifications),
    );
    expect(lines.indexOf(SIDE_PANE_WORDS.pinToTop)).toBeLessThan(
      lines.indexOf(CHANNEL_SETTINGS_COPY.permissions),
    );
    expect(fact(CHANNEL_SETTINGS_COPY.canSee, "Open to everyone")).toBe(true);
    expect(fact(CHANNEL_SETTINGS_COPY.canPost, "Everyone who can see it")).toBe(
      true,
    );
    expect(fact(SIDE_PANE_WORDS.category, "General")).toBe(true);
    expect(lines).not.toContain("Made");
  });

  const gated: ScreenChannel = {
    ...CHANNEL,
    type: "ROLE_GATED",
    who_can_see: ["role:r1"],
    who_can_post: ["role:r1"],
  };

  it("shows a member the roles as read-only pills, from the roles every member can read (#7833)", async () => {
    state.accessNames = [
      { entry: "role:r1", kind: "role", name: "Cabinet", color: "#5B8DEF" },
    ];
    await draw(gated);
    expect(fact(CHANNEL_SETTINGS_COPY.canSee, "Cabinet")).toBe(true);
    expect(fact(CHANNEL_SETTINGS_COPY.canPost, "Cabinet")).toBe(true);
    expect(labelled(CHANNEL_EDIT_WORDS.addTo("see"))).toHaveLength(0);
    // The officer's access list is never asked for on a member's behalf,
    // and the names for the list are.
    expect(state.optionsAsked.every((asked) => !asked)).toBe(true);
    expect(state.namesAsked).toContain(true);
  });

  it("lets an officer add a role from the + sheet, saving at once (#7833)", async () => {
    state.options = [
      { entry: "role:r1", kind: "role", id: "r1", name: "Cabinet" },
      { entry: "role:r2", kind: "role", id: "r2", name: "Rush chairs" },
    ];
    await draw(gated, true);
    // The only pill can't be taken off: the list would be empty.
    expect(labelled(CHANNEL_EDIT_WORDS.remove("Cabinet"))).toHaveLength(0);
    await act(async () =>
      pressable(CHANNEL_EDIT_WORDS.addTo("see")).props.onPress(),
    );
    await act(async () => pressable("Rush chairs").props.onPress());
    expect(state.update).toHaveBeenCalledWith({
      id: "c1",
      body: { who_can_see: ["role:r1", "role:r2"] },
    });
  });

  it("lets an officer rename the channel, saved when the field is done (#7833)", async () => {
    await draw(CHANNEL, true);
    const name = tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.value === "Brothers",
    );
    act(() => name.props.onChangeText("Brothers only"));
    await act(async () => name.props.onSubmitEditing());
    expect(state.update).toHaveBeenCalledWith({
      id: "c1",
      body: { name: "Brothers only" },
    });
  });

  it("offers a member nothing that changes the channel", async () => {
    await draw();
    expect(labelled(DELETE_CHANNEL_LABEL)).toHaveLength(0);
    expect(screenText(tree!)).not.toContain(CHANNEL_EDIT_WORDS.settings);
  });

  it("has no Delete channel button or Pinned row for an officer: both are the ⋯ menu's (#7899 rows 6, 19)", async () => {
    await draw(CHANNEL, true);
    expect(screenText(tree!)).toContain(CHANNEL_EDIT_WORDS.settings);
    expect(labelled(DELETE_CHANNEL_LABEL)).toHaveLength(0);
    expect(screenText(tree!)).not.toContain(DELETE_CHANNEL_LABEL);
    expect(screenText(tree!)).not.toContain("Pinned messages");
  });

  it("offers this channel's reports only to whoever reviews them, as the API does (#7899 row 14)", async () => {
    await draw(CHANNEL, true);
    expect(screenText(tree!)).not.toContain("Reports");
    expect(state.reportsAsked.every(([, enabled]) => !enabled)).toBe(true);
    act(() => tree?.unmount());
    state.permissions = ["members:view", "channels:manage"];
    state.reports = [{ id: "r1" }];
    await draw(CHANNEL, true);
    expect(screenText(tree!)).toContain("1 open");
    const reports = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Reports"),
    );
    act(() => reports.props.onPress());
    expect(state.nav).toHaveBeenCalledWith(
      settingsPageRoute(
        { id: "chapter-chat" },
        { view: "reports", item: "c1" },
      ),
    );
    expect(state.reportsAsked).toContainEqual(["c1", true]);
  });

  it("mutes for a length, and ends a running mute (#7899 row 5)", async () => {
    state.preferences = [
      {
        channel_id: "c1",
        level: "all",
        set_on_channel: false,
        muted_until: null,
      },
    ];
    await draw();
    // One control: the Notifications row opens the sheet a row's long press
    // opens, its levels and then the mute lengths (sweep 12-14, finding 8).
    act(() =>
      pressable(
        `${SIDE_PANE_WORDS.notifications}, ${CHANNEL_DEFAULT_LEVEL_LABELS.all}`,
      ).props.onPress(),
    );
    act(() => pressable("For 1 hour").props.onPress());
    expect(state.setMute).toHaveBeenCalledWith(
      { channelId: "c1", minutes: 60 },
      expect.anything(),
    );
    act(() => tree?.unmount());
    const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    state.preferences = [
      {
        channel_id: "c1",
        level: "all",
        set_on_channel: false,
        muted_until: until,
      },
    ];
    await draw();
    const row = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith(
          `${SIDE_PANE_WORDS.notifications}, Muted until`,
        ),
    );
    act(() => row.props.onPress());
    // The sheet's Unmute now says when the mute would have ended.
    const unmute = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Unmute now"),
    );
    act(() => unmute.props.onPress());
    expect(state.setMute).toHaveBeenLastCalledWith(
      { channelId: "c1", minutes: null },
      expect.anything(),
    );
  });

  describe("matching the category's access (#7899 row 9)", () => {
    const gatedSee: ScreenChannel = {
      ...CHANNEL,
      type: "ROLE_GATED",
      who_can_see: ["role:r1"],
      who_can_post: null,
    };

    it("shows a channel that follows its category as a check, with nothing to do", async () => {
      state.categories = [
        {
          id: "cat1",
          name: "General",
          who_can_see: ["role:r1"],
          who_can_post: null,
        },
      ];
      await draw(gatedSee, true);
      expect(
        labelled("Matches General. Changes to it reach this channel too."),
      ).not.toHaveLength(0);
      expect(labelled("Match General")).toHaveLength(0);
    });

    it("lets an officer put a channel set apart back on its category", async () => {
      state.categories = [
        { id: "cat1", name: "General", who_can_see: null, who_can_post: null },
      ];
      await draw(gatedSee, true);
      expect(labelled("Set differently from General")).not.toHaveLength(0);
      await act(async () => pressable("Match General").props.onPress());
      expect(state.update).toHaveBeenCalledWith({
        id: "c1",
        body: { match_category_access: true },
      });
    });

    it("shows a member the status, never the way to change it", async () => {
      state.categories = [
        { id: "cat1", name: "General", who_can_see: null, who_can_post: null },
      ];
      await draw(gatedSee);
      expect(labelled("Set differently from General")).not.toHaveLength(0);
      expect(labelled("Match General")).toHaveLength(0);
    });
  });

  describe("an old private channel's posters (#7899 row 10)", () => {
    const oldPrivate: ScreenChannel = {
      ...CHANNEL,
      type: "PRIVATE",
      who_can_see: null,
      who_can_post: ["role:r1"],
    };

    it("lets an officer open it to everyone in it", async () => {
      await draw(oldPrivate, true);
      await act(async () =>
        pressable("Let everyone in it post").props.onPress(),
      );
      expect(state.update).toHaveBeenCalledWith({
        id: "c1",
        body: { who_can_post: null },
      });
    });

    it("isn't offered to a member, nor once everyone in it posts", async () => {
      await draw(oldPrivate);
      expect(labelled("Let everyone in it post")).toHaveLength(0);
      act(() => tree?.unmount());
      await draw({ ...oldPrivate, who_can_post: null }, true);
      expect(labelled("Let everyone in it post")).toHaveLength(0);
    });
  });

  it("changes how the channel notifies you the moment a level is picked", async () => {
    await draw();
    act(() =>
      pressable(
        `${SIDE_PANE_WORDS.notifications}, ${CHANNEL_DEFAULT_LEVEL_LABELS.all}`,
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
    // With no level read, the row opens nothing, so nothing is picked over
    // a level it hasn't seen.
    expect(
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          typeof node.props.accessibilityLabel === "string" &&
          node.props.accessibilityLabel.startsWith(
            SIDE_PANE_WORDS.notifications,
          ),
      ),
    ).toHaveLength(0);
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
    // Links leads the details, as on web's (#7871).
    expect(screenText(tree!).split("\n")[0]).toBe(LINKS_PANE_WORDS.links);
  });

  it("opens the channel's Links from its row (#7871)", async () => {
    await draw();
    const links = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === LINKS_PANE_WORDS.links,
    );
    act(() => links.props.onPress());
    expect(state.nav).toHaveBeenCalledWith(channelLinksPath("c1"));
  });

  describe("how the channel looks (#7590)", () => {
    afterEach(() => {
      resetChatDensityForTests();
      setChannelLocked("c1", false);
    });

    it("sets this channel's display on this phone, as web's details", async () => {
      await draw();
      // What it means is a symbol whose word shows on a tap (#7899 row 18),
      // not a caption under the row.
      expect(screenText(tree!)).not.toContain(
        "Applies to this channel on this phone.",
      );
      expect(
        labelled("Applies to this channel on this phone."),
      ).not.toHaveLength(0);
      act(() => pressable("Display, Your default (Cozy)").props.onPress());
      act(() => pressable("Compact here").props.onPress());
      expect(pressable("Display, Compact here")).toBeTruthy();
    });

    it("can't be picked in an Always-formal channel, and says why", async () => {
      setChannelLocked("c1", true);
      await draw();
      expect(pressable("Display, Always formal").props.disabled).toBe(true);
      expect(labelled("Always formal")).not.toHaveLength(0);
    });

    it("offers Always formal only to whoever may set it, and saves it", async () => {
      await draw();
      expect(tree!.root.findAllByType(Switch)).toHaveLength(1);
      act(() => tree?.unmount());
      await draw(CHANNEL, false, { canLockDisplay: true });
      const always = tree!.root
        .findAllByType(Switch)
        .find((node) => node.props.accessibilityLabel === "Always formal");
      act(() => always!.props.onValueChange(true));
      expect(state.setLock).toHaveBeenCalledWith(
        { id: "c1", locked: true },
        expect.anything(),
      );
      const [, handlers] = state.setLock.mock.calls[0] as [
        unknown,
        { onSuccess: () => void },
      ];
      handlers.onSuccess();
      expect(getLockedChannels().has("c1")).toBe(true);
    });

    it("sets the channel's own background through the phone's save", async () => {
      await draw();
      expect(labelled("Background, Chapter default (Gold glow)")).toHaveLength(
        0,
      );
      act(() => tree?.unmount());
      await draw(CHANNEL, false, { canSetBackground: true });
      act(() =>
        pressable("Background, Chapter default (Gold glow)").props.onPress(),
      );
      await act(async () => pressable("Photo").props.onPress());
      expect(state.saveBackground).toHaveBeenCalledWith(
        "photo",
        expect.objectContaining({
          requestPhotoUrl: expect.any(Function),
          save: expect.any(Function),
        }),
      );
      const [, deps] = state.saveBackground.mock.calls[0] as [
        unknown,
        {
          requestPhotoUrl: (args: object) => Promise<unknown>;
          save: (args: object) => Promise<unknown>;
        },
      ];
      await deps.requestPhotoUrl({
        filename: "a.jpg",
        contentType: "image/jpeg",
      });
      expect(state.requestPhotoUrl).toHaveBeenCalledWith({
        scope: "channel",
        filename: "a.jpg",
        contentType: "image/jpeg",
      });
      await deps.save({ background: "photo", storagePath: "p/a.jpg" });
      expect(state.setBackground).toHaveBeenCalledWith({
        channelId: "c1",
        background: "photo",
        storagePath: "p/a.jpg",
      });
    });

    it("replaces a channel's photo, which picking Photo again can't", async () => {
      state.background = {
        background: "photo",
        source: "channel",
        photo_url: null,
        paint: "plain",
      };
      await draw(CHANNEL, false, { canSetBackground: true });
      await act(async () =>
        pressable(CHAPTER_PROFILE_WORDS.replacePhoto).props.onPress(),
      );
      expect(state.saveBackground).toHaveBeenCalledWith(
        "photo",
        expect.objectContaining({ save: expect.any(Function) }),
      );
    });

    it("offers Replace photo only over a photo", async () => {
      await draw(CHANNEL, false, { canSetBackground: true });
      expect(labelled(CHAPTER_PROFILE_WORDS.replacePhoto)).toHaveLength(0);
    });

    it("follows the chapter default again with null", async () => {
      state.background = {
        background: "midnight",
        source: "channel",
        photo_url: null,
        paint: "midnight",
      };
      await draw(CHANNEL, false, { canSetBackground: true });
      act(() => pressable("Background, Midnight").props.onPress());
      await act(async () =>
        pressable("Chapter default (Gold glow)").props.onPress(),
      );
      expect(state.saveBackground).toHaveBeenCalledWith(
        null,
        expect.anything(),
      );
    });
  });
});
