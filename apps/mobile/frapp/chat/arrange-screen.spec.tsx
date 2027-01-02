import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Arrange channels on the phone (3H step 4, #7696; board P3HPhoneArrange):
 * the chapter's channels under their headings, each with the handle, saved
 * as they move. The shared rule (`@repo/hooks/channel-arrange`) runs for
 * real; the reads and the save (`useArrangeChannels`) are stood in for.
 */
type Saved = { write?: unknown; ids?: string[] };
const state = vi.hoisted(() => ({
  permissions: ["channels:manage"] as string[] | null,
  channels: undefined as unknown,
  categories: undefined as unknown,
  channelsError: null as unknown,
  refetch: vi.fn(),
  // As the hook answers: there was a move to save, or there wasn't.
  moveChannel: vi.fn((_: unknown, moved: Saved | null) => (moved ? "" : false)),
  moveCategory: vi.fn((_: unknown, moved: Saved | null) =>
    moved ? "" : false,
  ),
  offline: false,
  waiting: false,
  permissionsError: null as unknown,
  refetchPermissions: vi.fn(),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const rule = await vi.importActual<
    typeof import("@repo/hooks/channel-arrange")
  >("@repo/hooks/channel-arrange");
  return {
    ...rule,
    useChapterAccent: () => null,
    useMyPermissions: () => ({
      data:
        state.permissions === null
          ? undefined
          : { permissions: state.permissions },
      isError: state.permissionsError !== null,
      error: state.permissionsError,
      isFetching: false,
      refetch: state.refetchPermissions,
    }),
    useChannels: () => ({
      data: state.channels,
      isError: state.channelsError !== null,
      error: state.channelsError,
      isFetching: false,
      refetch: state.refetch,
    }),
    useCategories: () => ({
      data: state.categories,
      isError: false,
      error: null,
      isFetching: false,
      refetch: vi.fn(),
    }),
    useArrangeChannels: () => ({
      waiting: state.waiting,
      moveChannel: state.moveChannel,
      moveCategory: state.moveCategory,
    }),
  };
});
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/ui/phone/toast", () => ({
  toast: vi.fn(),
  errorToast: vi.fn(),
}));

import { ARRANGE_CHANNELS_WORDS as WORDS } from "@repo/hooks/channel-arrange";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { ArrangeChannelsScreen } from "./arrange-screen";

const channel = (
  id: string,
  category_id: string | null,
  display_order: number,
  type = "PUBLIC",
) => ({ id, name: id, type, category_id, display_order, member_ids: [] });

// [Channels] announcements general [Chapter] exec [Committees] philanthropy
const CHANNELS = [
  channel("announcements", null, 0),
  channel("general", null, 1),
  channel("exec", "chapter", 0, "PRIVATE"),
  channel("philanthropy", "committees", 0),
  channel("dm-a-b", null, 0, "DM"),
];
const CATEGORIES = [
  { id: "chapter", name: "Chapter" },
  { id: "committees", name: "Committees" },
];

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  state.permissions = ["channels:manage"];
  state.channels = CHANNELS;
  state.categories = CATEGORIES;
  state.channelsError = null;
  state.offline = false;
  state.waiting = false;
  state.permissionsError = null;
  state.refetchPermissions.mockReset();
  state.refetch.mockReset();
  state.moveChannel.mockClear();
  state.moveCategory.mockClear();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const mount = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <ArrangeChannelsScreen />
      </FrappUi>,
    );
  });
  return tree!;
};
const list = () =>
  tree!.root.findAll(
    (node) =>
      node.props.accessibilityRole === "list" &&
      node.props.accessibilityLabel === WORDS.list,
  )[0]!;
const rowNamed = (label: string) =>
  tree!.root.findAll(
    (node) =>
      Array.isArray(node.props.accessibilityActions) &&
      node.props.accessibilityLabel === label,
  )[0];
/**
 * A drop, as Sortable calls it: a row onto another's place, or with
 * `onMoveGroup` a heading to its place among the categories. Answers what the
 * list hears.
 */
const drop = async (
  from: number,
  to: number,
  by: "onMove" | "onMoveGroup" = "onMove",
) => {
  const sortable = tree!.root.findAll(
    (node) =>
      typeof node.props[by] === "function" && node.props.grip === "handle",
  )[0]!;
  let said: unknown;
  await act(async () => {
    said = sortable.props[by](from, to);
  });
  return said;
};
/** What was saved: a channel's write, or the categories' new order. */
const channelSaved = () => state.moveChannel.mock.lastCall?.[1]?.write;
const categoriesSaved = () => state.moveCategory.mock.lastCall?.[1]?.ids;
const moves = (label: string) =>
  rowNamed(label)!.props.accessibilityActions.map(
    (action: { name: string }) => action.name,
  );
const pressLabel = async (label: string) => {
  const button = tree!.root.findAll(
    (node) =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === "function",
  )[0]!;
  await act(async () => button.props.onPress());
};
const step = async (label: string, actionName: "moveUp" | "moveDown") => {
  await act(async () =>
    rowNamed(label)!.props.onAccessibilityAction({
      nativeEvent: { actionName },
    }),
  );
};

describe("Arrange channels on the phone", () => {
  it("lists the default group, then each category, with no DM and no subtitle", async () => {
    const words = screenText(await mount());
    expect(words).toContain(WORDS.title);
    expect(list()).toBeDefined();
    const order = [
      "Channels",
      "announcements",
      "general",
      "Chapter",
      "exec",
      "Committees",
      "philanthropy",
    ];
    let at = -1;
    for (const word of order) {
      const next = words.indexOf(word, at + 1);
      expect(next, word).toBeGreaterThan(at);
      at = next;
    }
    expect(words).not.toContain("dm-a-b");
    expect(words).not.toContain("Everyone in the chapter sees this order");
  });

  it("says why to anyone who can't arrange, and shows nothing while it can't tell", async () => {
    state.permissions = [];
    expect(screenText(await mount())).toContain(WORDS.cantArrange);
    act(() => tree?.unmount());
    state.permissions = null;
    const words = screenText(await mount());
    expect(words).not.toContain(WORDS.cantArrange);
    expect(words).not.toContain("announcements");
  });

  it("offers Try again when the channels don't load, and reads them again", async () => {
    state.channels = undefined;
    state.channelsError = { status: 503 };
    expect(screenText(await mount())).toContain(WORDS.loadFailed);
    await pressLabel("Try again");
    expect(state.refetch).toHaveBeenCalled();
  });

  it("shows nothing while the channels load", async () => {
    state.channels = undefined;
    const words = screenText(await mount());
    expect(words).not.toContain(WORDS.loadFailed);
    expect(words).not.toContain("Committees");
  });

  it("offers Try again when the permissions can't be read", async () => {
    state.permissions = null;
    state.permissionsError = { status: 503 };
    expect(screenText(await mount())).toContain(WORDS.loadFailed);
    await pressLabel("Try again");
    expect(state.refetchPermissions).toHaveBeenCalled();
  });

  it("draws the three-line handle at each row, and hears a category as a header", async () => {
    await mount();
    const symbols = tree!.root
      .findAll((node) => typeof node.props.name === "string" && node.props.tint)
      .map((node) => node.props.name as string);
    expect(symbols).toContain("handle");
    expect(symbols).not.toContain("grip");
    expect(rowNamed("Committees")!.props.accessibilityRole).toBe("header");
    expect(rowNamed("general")!.props.accessibilityRole).toBeUndefined();
  });

  it("offers only the moves it can make", async () => {
    await mount();
    expect(moves("announcements")).toEqual(["moveDown"]);
    expect(moves("general")).toEqual(["moveUp", "moveDown"]);
    expect(moves("Chapter")).toEqual(["moveDown"]);
    expect(moves("Committees")).toEqual(["moveUp"]);
  });

  it("leaves it to the toast to say where a dropped row landed", async () => {
    await mount();
    expect(await drop(5, 0, "onMoveGroup")).toBe("");
    expect(await drop(2, 0)).toBe("");
  });

  it("saves a channel dropped under another heading as that category's order", async () => {
    await mount();
    // general (2) dropped under Committees, after philanthropy (6).
    await drop(2, 6);
    expect(channelSaved()).toEqual({
      category_id: "committees",
      channel_ids: ["philanthropy", "general"],
    });
    expect(state.moveCategory).not.toHaveBeenCalled();
  });

  it("saves a category dragged by its heading as the categories' new order", async () => {
    await mount();
    await drop(5, 0, "onMoveGroup");
    expect(categoriesSaved()).toEqual(["committees", "chapter"]);
    expect(state.moveChannel).not.toHaveBeenCalled();
  });

  it("keeps the default group in place: it has no moves", async () => {
    await mount();
    expect(rowNamed("Channels")!.props.accessibilityActions).toEqual([]);
    expect(await drop(0, 1, "onMoveGroup")).toBe(false);
    expect(await drop(0, 3)).toBe(false);
    expect(channelSaved()).toBeUndefined();
    expect(categoriesSaved()).toBeUndefined();
  });

  it("has no handle on a category with no other to move among", async () => {
    const handles = () =>
      tree!.root.findAll(
        (node) => node.props.name === "handle" && node.props.tint,
      ).length;
    await mount();
    const both = handles();
    act(() => tree?.unmount());
    state.channels = CHANNELS.filter((each) => each.category_id === null);
    state.categories = CATEGORIES.slice(0, 1);
    await mount();
    expect(rowNamed("Chapter")!.props.accessibilityActions).toEqual([]);
    // Two channels' handles, against four channels' and two categories'.
    expect(handles() * 3).toBe(both);
  });

  it("gives a screen reader Move up and Move down on channels and categories", async () => {
    await mount();
    await step("general", "moveUp");
    expect(channelSaved()).toEqual({
      category_id: null,
      channel_ids: ["general", "announcements"],
    });
    await step("Chapter", "moveDown");
    expect(categoriesSaved()).toEqual(["committees", "chapter"]);
  });

  it("names a private channel as one", async () => {
    await mount();
    expect(rowNamed("Private channel exec")).toBeDefined();
  });

  it("holds the rows still while a save is out", async () => {
    state.waiting = true;
    await mount();
    expect(rowNamed("general")!.props.accessibilityActions).toEqual([]);
  });

  it("holds the handles still while offline", async () => {
    state.offline = true;
    await mount();
    expect(rowNamed("general")).toBeDefined();
    expect(rowNamed("general")!.props.accessibilityActions).toEqual([]);
  });
});
