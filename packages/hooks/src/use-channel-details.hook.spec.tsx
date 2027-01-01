/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getLockedChannels, setChannelLocked } from "@repo/chat-core/density";
import {
  CHANNEL_SETTINGS_COPY,
  SIDE_PANE_WORDS,
  channelAlbumLine,
} from "@repo/validation";
import { CHANNEL_EDIT_WORDS } from "./channel-details-edit";
import { CHANNEL_LOOK_WORDS } from "./channel-look";
import {
  useAlwaysFormal,
  useChannelBackgroundChoice,
  useChannelDetails,
  useChannelDetailsSettings,
  type DetailedChannel,
} from "./use-channel-details";

/**
 * A channel's details, shared by web's pane and the phone's screen (#7060).
 * Their own specs draw them and press them; these hold what neither draws:
 * what is said when a save fails, under which name, and the album row.
 */
type Failure = { onError: (error: unknown) => void };
const state = vi.hoisted(() => ({
  update: vi.fn(),
  setLevel: vi.fn(),
  setLock: vi.fn(),
  lockPending: false,
  pin: { onError: undefined as undefined | ((error: unknown) => void) },
  setPinned: vi.fn(),
  categories: {} as Record<string, unknown>,
  reports: {} as Record<string, unknown>,
  reportsAsked: [] as unknown[],
  background: {} as Record<string, unknown>,
  chapterBackground: {} as Record<string, unknown>,
  permissions: [] as string[],
  album: {} as Record<string, unknown>,
  albumAsked: [] as unknown[],
  optionsAsked: [] as boolean[],
  names: {} as Record<string, unknown>,
}));
vi.mock("./use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chat")>()),
  useSetChannelNotificationLevel: () => ({ mutate: state.setLevel }),
  useSetChannelMute: () => ({ mutate: vi.fn() }),
  useChannelAccessOptions: (enabled: boolean) => {
    state.optionsAsked.push(enabled);
    return state.names;
  },
  useChannelAccessNamesQuery: () => state.names,
  useUpdateChannel: () => ({ mutateAsync: state.update }),
  useCategories: () => state.categories,
  useSetChannelDisplayLock: () => ({
    mutate: state.setLock,
    isPending: state.lockPending,
  }),
}));
vi.mock("./shared-conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./shared-conversations")>()),
  useAllLevels: () => ({ data: [] }),
}));
vi.mock("./use-chat-sidebar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chat-sidebar")>()),
  useSidebarPreferences: () => ({ pinnedIds: new Set(["c1"]) }),
  useSidebarPinsKnown: () => true,
  useSetChannelPinned: (options: Failure) => {
    state.pin.onError = options.onError;
    return { mutate: state.setPinned };
  },
}));
vi.mock("./use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-photo-albums")>()),
  useChannelAlbumRow: (...asked: unknown[]) => {
    state.albumAsked.push(asked);
    return state.album;
  },
}));
vi.mock("./use-chat-reports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chat-reports")>()),
  useChatReports: (...asked: unknown[]) => {
    state.reportsAsked = asked;
    return state.reports;
  },
}));
vi.mock("./use-chat-background", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chat-background")>()),
  useChatBackground: () => state.background,
  useChapterChatBackground: () => state.chapterBackground,
}));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  usePermissionList: () => state.permissions,
}));
vi.mock("./use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-members")>()),
  useMemberDisplayNames: () => ({ byId: {} }),
}));

const toasts = {
  toast: vi.fn(() => 1),
  errorToast: vi.fn(() => 1),
  dismissToast: vi.fn(() => true),
};
const say = { toasts, from: "details" };
const FIRST_TRY = {
  data: undefined,
  isPending: true,
  isError: false,
  isLoading: true,
  fetchStatus: "fetching",
  failureCount: 0,
};

const CHANNEL: DetailedChannel = {
  id: "c1",
  name: "Brothers",
  type: "PUBLIC",
  category_id: "k1",
  who_can_see: null,
  who_can_post: null,
};
const details = (over: Partial<DetailedChannel> = {}, canManage = true) =>
  renderHook(() =>
    useChannelDetails({ ...CHANNEL, ...over }, { canManage, ...say }),
  ).result;

const REFUSED = new Error("no");

beforeEach(() => {
  vi.clearAllMocks();
  state.lockPending = false;
  state.categories = {
    data: [
      { id: "k1", name: "General", who_can_see: null, who_can_post: null },
    ],
  };
  state.reports = { data: [] };
  state.background = { data: { source: "chapter", background: "gold-glow" } };
  state.chapterBackground = { data: { background: "gold-glow" } };
  state.permissions = [];
  state.albumAsked = [];
  state.optionsAsked = [];
  state.names = { data: [] };
  state.album = {
    shown: true,
    coming: false,
    following: true,
    open: true,
    album: { title: "Formal" },
    busy: false,
    set: vi.fn(async () => null),
  };
});

describe("what a channel's details say when a change fails", () => {
  it("says a notification level that didn't save, under the screen's name", () => {
    const result = details();
    act(() => result.current.notify.pick("mentions"));
    const [, options] = state.setLevel.mock.calls[0] as [unknown, Failure];
    options.onError(REFUSED);
    expect(toasts.errorToast).toHaveBeenCalledWith({
      line: expect.stringContaining(SIDE_PANE_WORDS.notificationsFailed),
      track: "details: notifications failed",
    });
  });

  it("says a pin that didn't save, and pins this channel", () => {
    const result = details();
    expect(result.current.pin).toMatchObject({ pinned: true, known: true });
    result.current.pin.set(false);
    expect(state.setPinned).toHaveBeenCalledWith({
      channelId: "c1",
      pinned: false,
    });
    state.pin.onError?.(REFUSED);
    expect(toasts.errorToast).toHaveBeenCalledWith({
      line: expect.stringContaining(SIDE_PANE_WORDS.pinToTopFailed),
      track: "details: pin to top failed",
    });
  });

  it("leaves a typed field to say its own failure", async () => {
    const result = details();
    state.update.mockRejectedValue(REFUSED);
    let name: true | string = true;
    let about: true | string = true;
    await act(async () => {
      name = await result.current.saveName("Actives", "Brothers");
      about = await result.current.saveDescription("For actives", "");
    });
    expect([name, about]).toEqual([
      CHANNEL_EDIT_WORDS.failed,
      CHANNEL_EDIT_WORDS.failed,
    ]);
    expect(toasts.errorToast).not.toHaveBeenCalled();
    expect(state.update.mock.calls.map(([sent]) => sent.body)).toEqual([
      { name: "Actives" },
      { description: "For actives" },
    ]);
  });

  it("says a saved change, with its Undo, under the screen's name", async () => {
    const result = details();
    state.update.mockResolvedValue({});
    let saved: true | string = "";
    await act(async () => {
      saved = await result.current.saveName("Actives", "Brothers");
    });
    expect(saved).toBe(true);
    expect(toasts.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        track: "details: edit",
        action: expect.objectContaining({ label: CHANNEL_EDIT_WORDS.undo }),
      }),
    );
  });

  it("sends the old name typed back over a save this render hasn't read, and its Undo puts that save back", async () => {
    const result = details();
    state.update.mockResolvedValue({});
    await act(async () => {
      await result.current.saveName("Brothers", "Actives");
    });
    const sent = () => state.update.mock.calls.map(([call]) => call.body);
    expect(sent()).toEqual([{ name: "Brothers" }]);
    const [{ action }] = toasts.toast.mock.calls.at(-1) as unknown as [
      { action: { onAction: () => void } },
    ];
    await act(async () => action.onAction());
    expect(sent()).toEqual([{ name: "Brothers" }, { name: "Actives" }]);
  });
});

describe("who can see and post", () => {
  it("says a private channel's members in words, with no list to change", () => {
    const { see, post } = details({ type: "PRIVATE" }).current;
    expect(see.privately).toBe(CHANNEL_SETTINGS_COPY.privateSee);
    expect(post.privately).toBe(CHANNEL_SETTINGS_COPY.privatePost);
    expect(see.pills.onChange).toBeUndefined();
  });

  it("opens an old read-only private channel to everyone in it, with no Undo", async () => {
    state.update.mockResolvedValue({});
    const result = details({ type: "PRIVATE", who_can_post: ["role:r1"] });
    expect(result.current.post.privately).toBeNull();
    expect(result.current.see.letEveryonePost).toBeNull();
    await act(async () => result.current.post.letEveryonePost?.());
    expect(state.update).toHaveBeenCalledWith({
      id: "c1",
      body: { who_can_post: null },
    });
    expect(toasts.toast.mock.calls).toEqual([
      [expect.objectContaining({ action: undefined })],
    ]);
  });

  it("offers that to nobody who can't change the channel", () => {
    const list = { type: "PRIVATE", who_can_post: ["role:r1"] };
    expect(details(list, false).current.post.letEveryonePost).toBeNull();
  });

  it("offers it on who can post alone, and only where there is a list", () => {
    const both = { who_can_see: ["role:r1"], who_can_post: ["role:r1"] };
    const kept = details({ type: "PRIVATE", ...both }).current;
    expect(kept.see.letEveryonePost).toBeNull();
    expect(kept.post.letEveryonePost).not.toBeNull();
    expect(
      details({ type: "PRIVATE" }).current.post.letEveryonePost,
    ).toBeNull();
  });

  it("asks for the names only where there is a list, or one to change", () => {
    const asked = (over: Partial<DetailedChannel>) => {
      state.optionsAsked = [];
      details({ is_audit_log: true, ...over });
      return state.optionsAsked.at(-1);
    };
    expect(asked({})).toBe(false);
    expect(asked({ who_can_see: ["role:r1"] })).toBe(true);
    expect(asked({ who_can_post: ["role:r1"] })).toBe(true);
    expect(asked({ is_audit_log: false })).toBe(true);
  });

  it("holds the pills while a change saves", async () => {
    let land: (value: unknown) => void = () => {};
    state.update.mockReturnValue(new Promise((resolve) => (land = resolve)));
    const result = details();
    expect(result.current.see.pills.disabled).toBe(false);
    act(() => result.current.see.pills.onChange?.(["role:r1"]));
    expect(result.current.see.pills.disabled).toBe(true);
    await act(async () => land({}));
    expect(result.current.see.pills.disabled).toBe(false);
  });

  it("never changes Frapp's own audit log", () => {
    const { editing, see } = details({ is_audit_log: true }).current;
    expect(editing).toBe(false);
    expect(see.pills.onChange).toBeUndefined();
  });

  it("says under each list who that is, to whoever may change it", () => {
    const { see, post } = details().current;
    expect(post.pills.summary).toMatch(/can post/);
    expect(see.pills.summary).toBeTruthy();
    expect(see.pills.summary).not.toBe(post.pills.summary);
    expect(details({}, false).current.see.pills.summary).toBeUndefined();
  });

  it("holds the pills' place while their names are read", () => {
    const listed = { who_can_see: ["role:r1"] };
    expect(details(listed).current.see.pills.coming).toBe(false);
    state.names = FIRST_TRY;
    expect(details(listed).current.see.pills.coming).toBe(true);
  });

  it("saves each list to its own field", async () => {
    state.update.mockResolvedValue({});
    const result = details();
    await act(async () => result.current.see.pills.onChange?.(["role:r1"]));
    await act(async () => result.current.post.pills.onChange?.(["role:r2"]));
    expect(state.update.mock.calls.map(([sent]) => sent.body)).toEqual([
      { who_can_see: ["role:r1"] },
      { who_can_post: ["role:r2"] },
    ]);
  });
});

describe("its category", () => {
  it("holds both rows' places while the category is read", () => {
    state.categories = FIRST_TRY;
    const { category, categoryAccess } = details().current;
    expect(category.coming).toBe(true);
    expect(categoryAccess).toEqual({ coming: true });
  });

  it("waits for nothing in no category, and in a private channel for its name alone", () => {
    state.categories = FIRST_TRY;
    const none = details({ category_id: null }).current;
    expect(none.category.coming).toBe(false);
    expect(none.category.name).toBe(SIDE_PANE_WORDS.noCategory);
    expect(none.categoryAccess).toBeNull();
    expect(details({ type: "PRIVATE" }).current.categoryAccess).toBeNull();
  });

  it("has nothing to match in a private channel that is in one", () => {
    const { category, categoryAccess } = details({ type: "PRIVATE" }).current;
    expect(category.name).toBe("General");
    expect(categoryAccess).toBeNull();
  });

  it("offers to match only while the lists differ, to whoever may", async () => {
    expect(details().current.categoryAccess).toMatchObject({
      coming: false,
      match: null,
    });
    const apart = { who_can_see: ["role:r1"] };
    expect(details(apart, false).current.categoryAccess).toMatchObject({
      match: null,
    });
    state.update.mockResolvedValue({});
    const result = details(apart);
    await act(async () => {
      const row = result.current.categoryAccess;
      if (row && !row.coming) row.match?.onMatch();
    });
    expect(state.update).toHaveBeenCalledWith({
      id: "c1",
      body: { match_category_access: true },
    });
  });

  it("is the one picked, by name", () => {
    const { category } = details().current;
    const picked = category.options.find((row) => row.value === category.value);
    expect(picked?.label).toBe("General");
  });

  it("saves None as no category", async () => {
    state.update.mockResolvedValue({});
    const result = details();
    const none = result.current.category.options[0]!.value;
    await act(async () => result.current.category.onChange(none));
    expect(state.update).toHaveBeenCalledWith({
      id: "c1",
      body: { category_id: null },
    });
  });
});

describe("its reports", () => {
  it("are counted for a reviewer once they are read", () => {
    state.reports = FIRST_TRY;
    expect(details().current.reports).toEqual({
      count: undefined,
      coming: true,
    });
    state.reports = { data: [{}, {}] };
    state.permissions = ["members:view", "channels:manage"];
    const { reviews, reports } = details().current;
    expect(reviews).toBe(true);
    expect(reports).toEqual({ count: 2, coming: false });
    expect(state.reportsAsked).toEqual(["open", "c1", true]);
  });
});

describe("the settings an officer changes", () => {
  const settings = () =>
    renderHook(() => {
      const { edit } = useChannelDetails(
        { ...CHANNEL, who_can_see: ["role:r1"] },
        { canManage: true, ...say },
      );
      return useChannelDetailsSettings(CHANNEL, edit, say);
    }).result;

  it("shows the photo album row, asked for with who can see the channel", () => {
    expect(settings().current.album).toMatchObject({
      coming: false,
      following: true,
      busy: false,
      about: channelAlbumLine({
        following: true,
        open: true,
        albumTitle: "Formal",
      }),
    });
    expect(state.albumAsked.at(-1)).toEqual(["c1", ["role:r1"]]);
  });

  it("holds the album switch while it saves", () => {
    state.album = { ...state.album, busy: true };
    expect(settings().current.album?.busy).toBe(true);
  });

  it("shows the default notifications picked", () => {
    const { result } = renderHook(() => {
      const channel: DetailedChannel = {
        ...CHANNEL,
        default_notification_level: "mentions",
      };
      const { edit } = useChannelDetails(channel, { canManage: true, ...say });
      return useChannelDetailsSettings(channel, edit, say);
    });
    expect(result.current.level.value).toBe("mentions");
  });

  it("holds the row's place while it is read, and has none where there can't be one", () => {
    state.album = { ...state.album, shown: false, coming: true };
    expect(settings().current.album?.coming).toBe(true);
    state.album = { ...state.album, shown: false, coming: false };
    expect(settings().current.album).toBeNull();
  });

  it("says an album that didn't save, and nothing about one that did", async () => {
    const result = settings();
    await act(async () => result.current.album?.set(false));
    expect(state.album.set).toHaveBeenCalledWith(false);
    expect(toasts.errorToast).not.toHaveBeenCalled();
    state.album.set = vi.fn(async () => REFUSED);
    const failing = settings();
    await act(async () => failing.current.album?.set(true));
    expect(toasts.errorToast).toHaveBeenCalledWith({
      line: expect.stringContaining(CHANNEL_SETTINGS_COPY.photoAlbumFailed),
      track: "details: photo album failed",
    });
  });

  it("saves a level as picked, and the standard one as none", async () => {
    state.update.mockResolvedValue({});
    const result = settings();
    await act(async () => result.current.level.onChange("mentions"));
    const standard = result.current.level.options[0]!.value;
    await act(async () => result.current.level.onChange(standard));
    expect(state.update.mock.calls.map(([sent]) => sent.body)).toEqual([
      { default_notification_level: "mentions" },
      { default_notification_level: null },
    ]);
  });
});

describe("Always formal", () => {
  it("locks the display once saved, and says a save that failed", () => {
    const { result } = renderHook(() => useAlwaysFormal("c1", say));
    result.current.set(true);
    const [sent, options] = state.setLock.mock.calls[0] as [
      unknown,
      Failure & { onSuccess: () => void },
    ];
    expect(sent).toEqual({ id: "c1", locked: true });
    expect(getLockedChannels().has("c1")).toBe(false);
    options.onSuccess();
    expect(getLockedChannels().has("c1")).toBe(true);
    setChannelLocked("c1", false);
    options.onError(REFUSED);
    expect(toasts.errorToast).toHaveBeenCalledWith({
      line: expect.stringContaining(CHANNEL_LOOK_WORDS.alwaysFormalFailed),
      track: "details: always formal failed",
    });
  });

  it("waits while it saves", () => {
    state.lockPending = true;
    const { result } = renderHook(() => useAlwaysFormal("c1", say));
    expect(result.current.pending).toBe(true);
  });
});

describe("the channel's background", () => {
  it("waits for both the channel's and the chapter's", () => {
    const coming = () =>
      renderHook(() => useChannelBackgroundChoice("c1")).result.current.coming;
    expect(coming()).toBe(false);
    state.background = FIRST_TRY;
    expect(coming()).toBe(true);
    state.background = { data: undefined };
    state.chapterBackground = FIRST_TRY;
    expect(coming()).toBe(true);
  });

  it("follows the chapter until the channel has its own", () => {
    const value = () =>
      renderHook(() => useChannelBackgroundChoice("c1")).result.current.picker
        .value;
    expect(value()).toBe("chapter-default");
    state.background = { data: { source: "channel", background: "photo" } };
    expect(value()).toBe("photo");
  });
});
