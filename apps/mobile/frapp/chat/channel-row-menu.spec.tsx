import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  pinnedIds: new Set<string>(),
  levels: [] as Record<string, unknown>[],
  nav: vi.fn(),
  toast: vi.fn(),
  copied: [] as string[],
  setLevel: vi.fn(),
  setMute: vi.fn(),
  markRead: vi.fn(),
  rename: vi.fn(async () => true),
  remove: vi.fn(async () => undefined),
  /** The channel's album being made: what was asked, and how it answers. */
  makeAlbum: vi.fn<
    (
      input: { channelId: string; following: boolean },
      handlers: {
        onSuccess: (kept: { album: { id: string } | null }) => void;
        onError: (error: unknown) => void;
      },
    ) => void
  >(),
  makingAlbum: false,
  /** What the category's questions and its access sheet were opened on. */
  dialogs: null as Record<string, unknown> | null,
  access: null as { id: string } | null,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannelNotificationPreferences: () => ({ data: state.levels }),
  useSetChannelNotificationLevel: () => ({ mutate: state.setLevel }),
  useSetChannelMute: () => ({ mutate: state.setMute }),
  useMarkChannelRead: () => ({ mutate: state.markRead }),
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
// Not a public path of `@repo/hooks`, so mocked by its file.
vi.mock(
  "../../../../packages/hooks/src/use-chat-sidebar",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../../packages/hooks/src/use-chat-sidebar")
    >()),
    useSidebarPreferences: () => ({ pinnedIds: state.pinnedIds }),
    useSidebarPinsKnown: () => true,
    useSetChannelPinned: () => ({ mutate: vi.fn() }),
  }),
);
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  useSetChannelAlbum: () => ({
    mutate: state.makeAlbum,
    isPending: state.makingAlbum,
  }),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => state.permissions,
}));
vi.mock("@repo/hooks/chapter-channels", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-channels")>()),
  useCategoryActions: () => ({ rename: state.rename, remove: state.remove }),
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => state.nav,
}));
vi.mock("@repo/ui/phone/copy", () => ({
  copyText: (text: string) => state.copied.push(text),
}));
vi.mock("@/lib/onboarding/chapter-wizard/invite-link", () => ({
  webAppOrigin: () => "https://app.example",
}));
vi.mock("@/frapp/chat/new-channel-sheet", () => ({
  NewChannelSheet: () => null,
}));
vi.mock("@/frapp/chat/delete-channel-dialog", () => ({
  DeleteChannelDialog: () => null,
}));
vi.mock("@/frapp/chat/category-access-sheet", () => ({
  CategoryAccessSheet: (props: { category: { id: string } | null }) => {
    state.access = props.category;
    return null;
  },
}));
vi.mock("@/frapp/chat/category-dialogs", () => ({
  CategoryDialogs: (props: Record<string, unknown>) => {
    state.dialogs = props;
    return null;
  },
}));

import {
  ARRANGE_CHANNELS_LABEL,
  CATEGORY_MENU_WORDS,
  CHANNEL_DETAILS_LABEL,
  CHANNEL_NOTIFICATIONS_LABEL,
  COPY_CHANNEL_LINK_LABEL,
  DELETE_CHANNEL_LABEL,
  EDIT_CHANNEL_LABEL,
  HIDE_CONVERSATION_LABEL,
  newChannelHereLabel,
  type ChapterCategoryRow,
} from "@repo/hooks";
import {
  directFixture,
  sharedGroupFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  BETWEEN_WORDS,
  CHANNEL_ALBUM_WORDS,
  CONVERSATION_MENU_WORDS,
  categorySectionKey,
} from "@repo/validation";
import { useChannelRowMenus } from "@/frapp/chat/channel-row-menu";
import { albumPath } from "@/frapp/shell/places";
import type { MenuEntry } from "@repo/ui/phone/menu";

const CATEGORY_ID = "0a000000-0000-4000-8000-000000000001";
const categories = [
  { id: CATEGORY_ID, name: "Social", display_order: 0 },
] as unknown as ChapterCategoryRow[];
const general = {
  id: "c1",
  name: "general",
  type: "TEXT",
  category_id: CATEGORY_ID,
};

type Menus = ReturnType<typeof useChannelRowMenus>;
/** What the harness's hook last returned, handed out through its prop. */
let menus: Menus;
const keep = (value: Menus) => {
  menus = value;
};
let tree: ReactTestRenderer | undefined;

function Harness(props: Partial<Parameters<typeof useChannelRowMenus>[0]>) {
  const made = useChannelRowMenus({
    onOpen: () => {},
    categories,
    isUnread: () => false,
    ...props,
  });
  keep(made);
  return <>{made.node}</>;
}

const draw = async (
  props: Partial<Parameters<typeof useChannelRowMenus>[0]> = {},
) => {
  await act(async () => {
    tree = create(<Harness {...props} />);
  });
};
/** Each row as "label · symbol", and "—" for a line. */
const read = (entries: MenuEntry[]) =>
  entries.map((entry) =>
    entry === "separator" ? "—" : `${entry.label} · ${entry.icon}`,
  );
const select = async (entries: MenuEntry[], label: string) => {
  const entry = entries.find(
    (each) => each !== "separator" && each.label === label,
  );
  if (!entry || entry === "separator") throw new Error(`No row "${label}"`);
  await act(async () => entry.onSelect());
};

describe("a channel's and a category's menu on the phone (#7899)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = [];
    state.pinnedIds = new Set();
    state.levels = [];
    state.copied = [];
    state.dialogs = null;
    state.access = null;
    state.makingAlbum = false;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("gives a member the shared order, a symbol on every row", async () => {
    await draw();
    expect(read(menus.entriesFor(general))).toEqual([
      `${CHANNEL_DETAILS_LABEL} · details`,
      `${CHANNEL_NOTIFICATIONS_LABEL} · notifications`,
      `${CONVERSATION_MENU_WORDS.pinToTop} · pinToTop`,
      `${COPY_CHANNEL_LINK_LABEL} · link`,
    ]);
  });

  it("gives an officer Edit channel first and Delete last, behind a line", async () => {
    state.permissions = ["channels:manage", "channels:create"];
    await draw({ pinnedMessages: () => {} });
    expect(read(menus.entriesFor(general))).toEqual([
      `${EDIT_CHANNEL_LABEL} · edit`,
      `${CHANNEL_NOTIFICATIONS_LABEL} · notifications`,
      `${CONVERSATION_MENU_WORDS.pinnedMessages} · pin`,
      `${CONVERSATION_MENU_WORDS.pinToTop} · pinToTop`,
      `${COPY_CHANNEL_LINK_LABEL} · link`,
      "—",
      `${newChannelHereLabel("Social")} · plus`,
      "—",
      `${DELETE_CHANNEL_LABEL} · delete`,
    ]);
    expect(
      read(menus.entriesFor(general, { omit: ["new-channel"] })),
    ).not.toContain(`${newChannelHereLabel("Social")} · plus`);
  });

  it("names, leaves and hides a direct conversation through the surface's own handlers", async () => {
    const name = vi.fn();
    const leave = vi.fn();
    await draw({ name, leave });
    const group = { id: "g1", name: "group-dm-1", type: "GROUP_DM" };
    const entries = menus.entriesFor(group);
    expect(read(entries)).toEqual([
      `${CONVERSATION_MENU_WORDS.name} · edit`,
      `${CHANNEL_NOTIFICATIONS_LABEL} · notifications`,
      `${CONVERSATION_MENU_WORDS.pinToTop} · pinToTop`,
      `${COPY_CHANNEL_LINK_LABEL} · link`,
      "—",
      `${CONVERSATION_MENU_WORDS.leave} · leave`,
    ]);
    await select(entries, CONVERSATION_MENU_WORDS.name);
    expect(name).toHaveBeenCalledWith(group);
    await select(entries, CONVERSATION_MENU_WORDS.leave);
    expect(leave).toHaveBeenCalledWith(group);
    const oneToOne = { id: "d1", name: "", type: "DM" };
    expect(read(menus.entriesFor(oneToOne)).slice(-2)).toEqual([
      "—",
      `${HIDE_CONVERSATION_LABEL} · hide`,
    ]);
  });

  it("names a group between chapters only once another chapter has written, and leaves it last", async () => {
    await draw({ name: vi.fn(), leave: vi.fn(), pinnedMessages: vi.fn() });
    const entriesOf = (over: Parameters<typeof sharedGroupFixture>[1] = {}) =>
      read(
        menus.entriesFor({
          ...sharedGroupFixture("g1", over),
          name: "Mixer plan",
        }),
      );
    const others = [
      `${CHANNEL_NOTIFICATIONS_LABEL} · notifications`,
      `${COPY_CHANNEL_LINK_LABEL} · link`,
      "—",
      `${CONVERSATION_MENU_WORDS.leave} · leave`,
    ];
    expect(entriesOf()).toEqual([
      `${CONVERSATION_MENU_WORDS.name} · edit`,
      ...others,
    ]);
    expect(entriesOf({ texts_left: 3 })).toEqual(others);
    expect(entriesOf({ closed: "gone", people: [] })).toEqual(others);
  });

  it("reports a conversation with someone at another chapter, last", async () => {
    const report = vi.fn();
    await draw({ leave: vi.fn(), pinnedMessages: vi.fn(), report });
    const outside = { ...directFixture("sdm"), name: "Kai Reyes" };
    const entries = menus.entriesFor(outside);
    expect(read(entries)).toEqual([
      `${CHANNEL_NOTIFICATIONS_LABEL} · notifications`,
      `${COPY_CHANNEL_LINK_LABEL} · link`,
      "—",
      `${HIDE_CONVERSATION_LABEL} · hide`,
      `${BETWEEN_WORDS.report} · report`,
    ]);
    await select(entries, BETWEEN_WORDS.report);
    expect(report).toHaveBeenCalledWith(outside);
    const member = { id: "d1", name: "", type: "DM" };
    expect(read(menus.entriesFor(member)).join()).not.toContain(
      BETWEEN_WORDS.report,
    );
  });

  it("opens the levels with Mute for a while from Notifications, and writes the pick", async () => {
    state.levels = [{ channel_id: "c1", level: "all", muted_until: null }];
    await draw();
    const entries = menus.entriesFor(general);
    await select(entries, CHANNEL_NOTIFICATIONS_LABEL);
    const sheet = tree!.root.findByProps({
      title: CHANNEL_NOTIFICATIONS_LABEL,
    });
    expect(sheet.props.open).toBe(true);
    const lengths = tree!.root.findAll(
      (node) =>
        typeof node.props.title === "string" &&
        typeof node.props.onOpen === "function",
    );
    expect(lengths.length).toBeGreaterThan(0);
    await act(async () => lengths[0]!.props.onOpen());
    expect(state.setMute).toHaveBeenCalledWith(
      expect.objectContaining({ channelId: "c1" }),
      expect.anything(),
    );
  });

  it("copies the channel's web link", async () => {
    await draw();
    await select(menus.entriesFor(general), COPY_CHANNEL_LINK_LABEL);
    expect(state.copied).toHaveLength(1);
    expect(state.copied[0]).toContain("c1");
  });

  describe("a channel's photo album (#6438)", () => {
    const withAlbum = { ...general, photo_album_id: "al-1" };
    const without = { ...general, photo_album_id: null };

    it("opens the one it keeps, for anyone who reads the channel", async () => {
      await draw();
      const entries = menus.entriesFor(withAlbum);
      expect(read(entries)).toEqual([
        `${CHANNEL_DETAILS_LABEL} · details`,
        `${CHANNEL_NOTIFICATIONS_LABEL} · notifications`,
        `${CHANNEL_ALBUM_WORDS.open} · photos`,
        `${CONVERSATION_MENU_WORDS.pinToTop} · pinToTop`,
        `${COPY_CHANNEL_LINK_LABEL} · link`,
      ]);
      await select(entries, CHANNEL_ALBUM_WORDS.open);
      expect(state.nav).toHaveBeenCalledWith(albumPath("al-1"));
      expect(state.makeAlbum).not.toHaveBeenCalled();
    });

    it("makes one only for who may manage channels, then opens it", async () => {
      await draw();
      const make = `${CHANNEL_ALBUM_WORDS.make} · photos`;
      expect(read(menus.entriesFor(without))).not.toContain(make);
      act(() => tree!.unmount());
      state.permissions = ["channels:manage"];
      await draw();
      const entries = menus.entriesFor(without);
      expect(read(entries)).toContain(make);
      await select(entries, CHANNEL_ALBUM_WORDS.make);
      const [asked, handlers] = state.makeAlbum.mock.lastCall!;
      expect(asked).toEqual({ channelId: "c1", following: true });
      expect(state.nav).not.toHaveBeenCalled();
      act(() => handlers.onSuccess({ album: { id: "al-new" } }));
      expect(state.nav).toHaveBeenCalledWith(albumPath("al-new"));
    });

    it("greys Make a photo album while one is being made", async () => {
      state.permissions = ["channels:manage"];
      state.makingAlbum = true;
      await draw();
      expect(menus.entriesFor(without)).toContainEqual(
        expect.objectContaining({
          label: CHANNEL_ALBUM_WORDS.make,
          disabled: true,
        }),
      );
    });

    it("says one that couldn't be made, and opens nothing", async () => {
      state.permissions = ["channels:manage"];
      await draw();
      await select(menus.entriesFor(without), CHANNEL_ALBUM_WORDS.make);
      const [, handlers] = state.makeAlbum.mock.lastCall!;
      act(() => handlers.onError({ statusCode: 500 }));
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining(CHANNEL_ALBUM_WORDS.makeFailed),
        }),
      );
      expect(state.nav).not.toHaveBeenCalled();
    });

    it("offers neither where the album isn't known, nor in a group", async () => {
      state.permissions = ["channels:manage"];
      await draw({ leave: vi.fn() });
      const group = { id: "g1", name: "group-dm-1", type: "GROUP_DM" };
      for (const channel of [general, { ...group, photo_album_id: null }]) {
        const rows = read(menus.entriesFor(channel)).join("\n");
        expect(rows).not.toContain(CHANNEL_ALBUM_WORDS.open);
        expect(rows).not.toContain(CHANNEL_ALBUM_WORDS.make);
      }
    });
  });

  it("offers a member nothing on a category's heading, and Arrange only where it's given", async () => {
    await draw();
    const key = categorySectionKey(CATEGORY_ID);
    expect(menus.sectionEntriesFor(key)).toEqual([]);
    act(() => tree?.unmount());
    state.permissions = ["channels:manage", "channels:create"];
    await draw();
    expect(read(menus.sectionEntriesFor(key))).not.toContain(
      `${ARRANGE_CHANNELS_LABEL} · handle`,
    );
  });

  it("gives an officer the category's own rows: Arrange, Rename, Who can see and post, then Delete behind a line", async () => {
    state.permissions = ["channels:manage", "channels:create"];
    const onArrange = vi.fn();
    await draw({ onArrange });
    const key = categorySectionKey(CATEGORY_ID);
    const entries = menus.sectionEntriesFor(key);
    expect(read(entries)).toEqual([
      `${newChannelHereLabel("Social")} · plus`,
      `${ARRANGE_CHANNELS_LABEL} · handle`,
      `${CATEGORY_MENU_WORDS.rename} · edit`,
      `${CATEGORY_MENU_WORDS.access} · lock`,
      "—",
      `${CATEGORY_MENU_WORDS.delete} · delete`,
    ]);
    await select(entries, ARRANGE_CHANNELS_LABEL);
    expect(onArrange).toHaveBeenCalledTimes(1);
    await select(entries, CATEGORY_MENU_WORDS.rename);
    expect(state.dialogs?.renaming).toMatchObject({ id: CATEGORY_ID });
    await select(entries, CATEGORY_MENU_WORDS.delete);
    expect(state.dialogs?.deleting).toMatchObject({ id: CATEGORY_ID });
    await select(entries, CATEGORY_MENU_WORDS.access);
    expect(state.access).toMatchObject({ id: CATEGORY_ID });
  });

  it("offers Arrange on the plain Channels heading too, and nothing on Pinned's", async () => {
    state.permissions = ["channels:manage", "channels:create"];
    await draw({ onArrange: vi.fn() });
    expect(read(menus.sectionEntriesFor("channels"))).toEqual([
      `${newChannelHereLabel(null)} · plus`,
      `${ARRANGE_CHANNELS_LABEL} · handle`,
    ]);
    expect(menus.sectionEntriesFor("pinned")).toEqual([]);
  });
});
