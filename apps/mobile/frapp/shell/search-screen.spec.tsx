import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

type Channel = { id: string; name: string; category?: string };

const state = vi.hoisted(() => ({
  /** The chapter has Frapp Intelligence off, whatever the role holds. */
  askOff: false,
  chapter: {
    id: "c1",
    name: "Northfield",
    enabled_modules: { events: true } as Record<string, boolean>,
    kind: "chapter",
  } as Record<string, unknown>,
  permissions: [] as string[],
  channels: [] as { id: string; name: string; category?: string }[],
  recentIds: [] as string[],
  unreadIds: [] as string[],
  search: {
    data: undefined as unknown,
    isError: false,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(async () => undefined),
  },
  /** What the search was last asked for. */
  asked: [] as string[],
  /** Resources' library, once Find reads it. */
  resources: { index: null, loading: false } as unknown,
  startThread: vi.fn(() => "t-new"),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks/ask-threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/ask-threads")>()),
  useAskThreads: () => ({ startThread: state.startThread }),
}));
vi.mock("@repo/hooks/resources-view", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@repo/hooks/resources-view")>();
  const { prepareResourceSearch, searchResources } = await vi.importActual<
    typeof import("@repo/hooks/resources-browse")
  >("@repo/hooks/resources-browse");
  return {
    ...actual,
    useFindDocuments: (query: string, enabled: boolean) => {
      const index = (state.resources as { index: never }).index;
      return {
        documents:
          enabled && index
            ? searchResources(index, prepareResourceSearch(index), query)
            : undefined,
        loading: false,
        failed: false,
        error: undefined,
        retrying: false,
        retry: () => undefined,
      };
    },
  };
});
// The Settings lists' rule, read from this spec's permissions (#6456).
vi.mock("@repo/hooks/use-settings-pages", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-settings-pages")>()),
  useSettingsPages: () => ({
    pages: [],
    ready: true,
    context: {
      platform: "phone",
      permissions: state.permissions,
      aiAvailable: true,
      isModuleEnabled: () => true,
    },
  }),
}));
vi.mock("@repo/hooks/use-chapter-accent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapter-accent")>()),
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => ({ data: state.chapter }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useCurrentUser: () => ({ data: { id: "u1" } }),
}));
// The debounce has let the words go.
vi.mock("@repo/hooks/use-debounced-value", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-debounced-value")>()),
  useDebouncedValue: <T,>(value: T) => value,
}));
vi.mock("@repo/hooks/use-search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-search")>()),
  useSearch: (query: string) => {
    state.asked.push(query);
    return state.search;
  },
}));
vi.mock("@repo/hooks/use-channel-jump", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-channel-jump")>()),
  useChannelJump: () => ({
    channels: state.channels,
    findChannels: state.channels,
    recent: state.channels.filter((c) => state.recentIds.includes(c.id)),
    unread: state.channels.filter((c) => state.unreadIds.includes(c.id)),
    countsFor: (id: string) =>
      state.unreadIds.includes(id)
        ? { unreadCount: 3, mentionCount: 0 }
        : undefined,
    categoryOf: (channel: { category?: string }) => channel.category,
  }),
}));
// Who has Frapp Intelligence, as the Ask page reads it (#7427): the member
// holds `ai:use` and the space is a chapter's.
vi.mock("@/frapp/ask/ask-access", () => ({
  useMayAsk: () =>
    !state.askOff &&
    state.permissions.includes("ai:use") &&
    state.chapter.kind !== "council"
      ? "yes"
      : "no",
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ chapterId: "c1" }),
}));
vi.mock("@/lib/chat/last-channel", () => ({
  readRecentChannels: async () => state.recentIds,
}));

import { SEARCH_WORDS } from "@repo/validation";
import { SearchScreen } from "@/frapp/shell/search-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { pressNames } from "@/test/press-names";
import { screenText } from "@/test/screen-text";
import { askThreadPath } from "./places";

const CHANNELS: Channel[] = [
  { id: "ch1", name: "general", category: "Chapter" },
  { id: "ch2", name: "banquet-planning", category: "Events" },
  { id: "ch3", name: "rides", category: "Chapter" },
];

/**
 * Search on the phone (#6447; R10Phones, R15Shell): the same rules as web's
 * search (`useChannelJump`, `buildFindResults`), on its own screen.
 */
describe("the phone's search", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.askOff = false;
    state.chapter = {
      id: "c1",
      name: "Northfield",
      enabled_modules: { events: true },
      kind: "chapter",
    };
    state.permissions = ["members:view", "ai:use"];
    state.resources = { index: null, loading: false };
    state.channels = CHANNELS;
    state.recentIds = ["ch3"];
    state.unreadIds = ["ch1"];
    state.search = {
      data: undefined,
      isError: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(async () => undefined),
    };
    state.asked = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <SearchScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const type = async (words: string) => {
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    await act(async () => field.props.onChangeText(words));
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const names = () =>
    pressables().map((node) => node.props.accessibilityLabel as string);
  const press = async (label: string) => {
    const node = pressables().find((each) => {
      const name = each.props.accessibilityLabel as string | undefined;
      return name === label || name?.startsWith(`${label}, `);
    });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };

  it("names what it searches, with a way back beside the field", async () => {
    await draw();
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    expect(field.props.placeholder).toBe("Search Northfield");
    expect(field.props.autoFocus).toBe(true);
    expect(names()).toContain("Back to Chat");
  });

  it("is never empty: the channels opened last and the ones with something new", async () => {
    await draw();
    const said = screenText(tree!);
    expect(said).toContain(SEARCH_WORDS.recent);
    expect(said).toContain("rides");
    expect(said).toContain(SEARCH_WORDS.unread);
    expect(said).toContain("3 new");
    // Nothing is searched, and nothing is offered to ask about, until typed.
    expect(state.asked.every((query) => query === "")).toBe(true);
    expect(said).not.toContain("Ask Frapp Intelligence");
  });

  it("narrows the channels on a letter or two, without searching", async () => {
    await draw();
    await type("ba");
    const said = screenText(tree!);
    expect(said).toContain("banquet-planning");
    expect(said).not.toContain("general");
    expect(state.asked.every((query) => query === "")).toBe(true);
  });

  it("searches the chapter from three letters, grouped by kind", async () => {
    state.search.data = {
      payload: {
        members: [{ user_id: "u2", display_name: "Jordan Banquet" }],
        events: [{ id: "e1", name: "Spring banquet" }],
      },
    };
    await draw();
    await type("banquet");
    expect(state.asked.at(-1)).toBe("banquet");
    const said = screenText(tree!);
    expect(said).toContain(SEARCH_WORDS.channels);
    expect(said).toContain("banquet-planning");
    expect(said).toContain("Jordan Banquet");
    expect(said).toContain("Spring banquet");
  });

  it("opens your own result on your Profile tab (#7546)", async () => {
    state.search.data = {
      payload: { members: [{ user_id: "u1", display_name: "Maya Banquet" }] },
    };
    await draw();
    await type("banquet");
    await press("Maya Banquet");
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/profile"]]);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("opens recent, unread and 1-2 letter channel jump rows directly with replace", async () => {
    await draw();
    await press("rides");
    expect(vi.mocked(router.replace).mock.calls).toEqual([
      ["/channel?channel=ch3"],
    ]);
    await press("general");
    expect(vi.mocked(router.replace).mock.calls.at(-1)).toEqual([
      "/channel?channel=ch1",
    ]);
    await type("ba");
    await press("banquet-planning");
    expect(vi.mocked(router.replace).mock.calls.at(-1)).toEqual([
      "/channel?channel=ch2",
    ]);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it("opens an event, member, channel or message directly with replace", async () => {
    state.search.data = {
      payload: {
        members: [{ user_id: "u2", display_name: "Jordan Banquet" }],
        events: [{ id: "e1", name: "Spring banquet" }],
        messages: [
          {
            id: "m1",
            channel_id: "ch2",
            content: "Banquet RSVP deadline",
            created_at: "2026-10-25T12:00:00Z",
          },
        ],
      },
    };
    await draw();
    await type("banquet");
    await press("Spring banquet");
    expect(vi.mocked(router.replace).mock.calls).toEqual([["/event?id=e1"]]);
    await press("Jordan Banquet");
    // A member's page takes search's place, so back lands on Chat.
    expect(vi.mocked(router.replace).mock.calls.at(-1)).toEqual([
      "/directory?member=u2",
    ]);
    await press("banquet-planning");
    expect(vi.mocked(router.replace).mock.calls.at(-1)).toEqual([
      "/channel?channel=ch2",
    ]);
    await press("Banquet RSVP deadline");
    expect(vi.mocked(router.replace).mock.calls.at(-1)).toEqual([
      "/channel?channel=ch2&message=m1",
    ]);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it("falls back to tabs when a message or event result is missing its id", async () => {
    state.search.data = {
      payload: {
        events: [{ name: "Mystery banquet" }],
        messages: [
          {
            channel_id: "ch2",
            content: "Banquet update without id",
            created_at: "2026-10-25T12:00:00Z",
          },
          {
            id: "m2",
            channel_id: null,
            content: "Banquet orphan message",
            created_at: "2026-10-25T12:00:00Z",
          },
        ],
      },
    };
    await draw();
    await type("banquet");
    await press("Mystery banquet");
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/calendar"]]);
    await press("Banquet orphan message");
    expect(vi.mocked(router.dismissTo).mock.calls.at(-1)).toEqual(["/chat"]);
    await press("Banquet update without id");
    expect(vi.mocked(router.replace).mock.calls).toEqual([
      ["/channel?channel=ch2"],
    ]);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("finds a file in Resources' library, and opens it in the viewer (3C4, 3C8)", async () => {
    const { buildResourceIndex } = await vi.importActual<
      typeof import("@repo/hooks/resources-browse")
    >("@repo/hooks/resources-browse");
    state.search.data = { payload: {} };
    state.resources = {
      index: buildResourceIndex(
        [{ id: "f1", name: "Rush", who_can_see: null, drive_folder_id: null }],
        [
          {
            id: "d1",
            title: "Banquet seating chart",
            folder: "Rush",
            uploaded_by: "u2",
            created_at: "2026-10-25T12:00:00Z",
            content_type: "application/pdf",
            storage_path: "c1/d1.pdf",
          },
        ],
      ),
      loading: false,
    };
    await draw();
    await type("banquet");
    expect(screenText(tree!)).toContain("Banquet seating chart");
    await press("Banquet seating chart");
    expect(vi.mocked(router.replace).mock.calls).toEqual([
      ["/resource-file?id=d1"],
    ]);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("narrows to one kind by its chip", async () => {
    state.search.data = {
      payload: { events: [{ id: "e1", name: "Spring banquet" }] },
    };
    await draw();
    await type("banquet");
    await press(SEARCH_WORDS.events);
    const said = screenText(tree!);
    expect(said).toContain("Spring banquet");
    expect(said).not.toContain("banquet-planning");
  });

  it("says it is searching while the answer is out, never a miss", async () => {
    state.search.isFetching = true;
    await draw();
    await type("zzzz");
    const said = screenText(tree!);
    expect(said).toContain(SEARCH_WORDS.searching);
    expect(said).not.toContain("Nothing for");
  });

  it("repeats the word on a miss, says what was looked through, and offers the question", async () => {
    state.search.data = { payload: {} };
    await draw();
    await type("zzzz");
    const said = screenText(tree!);
    expect(said).toContain('Nothing for "zzzz"');
    expect(said).toContain(
      "Looked in channels, settings, messages, people, events and documents",
    );
    await press('Ask Frapp Intelligence about "zzzz"');
    expect(vi.mocked(router.replace).mock.calls).toEqual([
      [askThreadPath("t-new")],
    ]);
    // The words go with it, into the new thread's field (#7427).
    expect(state.startThread).toHaveBeenCalledWith({ words: "zzzz" });
    // PostHog never gets the words.
    expect(pressNames(tree!.root).join()).not.toContain("zzzz");
  });

  it("offers no question when Frapp Intelligence is off for the member, whatever their role holds (#7427)", async () => {
    // The role may use it; the chapter has it off.
    state.permissions = ["members:view", "ai:use"];
    state.askOff = true;
    state.search.data = { payload: {} };
    await draw();
    await type("zzzz");
    expect(names()).not.toContain('Ask Frapp Intelligence about "zzzz"');
  });

  it("says the search didn't finish, and tries again", async () => {
    state.search.isError = true;
    state.search.error = { statusCode: 503 };
    await draw();
    await type("zzzz");
    const said = screenText(tree!);
    expect(said).toContain(SEARCH_WORDS.failed);
    expect(said).not.toContain("Nothing for");
    await press("Try again");
    expect(state.search.refetch).toHaveBeenCalledTimes(1);
  });

  it("says when part of the search ran out of time, never that there is nothing (#8591)", async () => {
    state.search.data = { payload: {}, timedOutSources: ["members"] };
    await draw();
    await type("zzzz");
    const said = screenText(tree!);
    expect(said).toContain(SEARCH_WORDS.failed);
    expect(said).not.toContain("Nothing for");
    await press("Try again");
    expect(state.search.refetch).toHaveBeenCalledTimes(1);
  });

  it("finds only channels and settings for someone who can't read the roster, and offers no question to someone who can't ask", async () => {
    state.permissions = [];
    await draw();
    await type("zzzz");
    expect(state.asked.every((query) => query === "")).toBe(true);
    const said = screenText(tree!);
    // Files are matched on the phone, over what the member may open.
    expect(said).toContain("Looked in channels, settings and documents");
    expect(said).not.toContain("People");
    expect(said).not.toContain("Ask Frapp Intelligence");
  });

  it("finds a setting, named by where it lives in Settings (#6456)", async () => {
    await draw();
    await type("quiet hours");
    const said = screenText(tree!);
    expect(said).toContain("Quiet hours");
    expect(said).toContain("Notifications");
  });

  it("opens a setting on a built page there (3F2, #7444)", async () => {
    await draw();
    await type("quiet hours");
    await press("Quiet hours");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=notifications",
    );
  });

  it("finds no setting for a council, whose few are on the web", async () => {
    state.chapter = { ...state.chapter, kind: "council" };
    await draw();
    await type("quiet hours");
    expect(names()).not.toContain(SEARCH_WORDS.settings);
  });

  it("never sends a council's words to the chapter's search, and offers it no question", async () => {
    // The search endpoint and Frapp Intelligence are a chapter's: a council
    // is refused by both, whatever its grants say.
    state.chapter = { ...state.chapter, kind: "council" };
    await draw();
    await type("banquet");
    expect(state.asked.every((query) => query === "")).toBe(true);
    expect(screenText(tree!)).not.toContain("Ask Frapp Intelligence");
    await type("zzzz");
    expect(screenText(tree!)).not.toContain("Ask Frapp Intelligence");
  });
});
