import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Linking from "expo-linking";
import { AccessibilityInfo, TextInput, type ViewStyle } from "react-native";

type Channel = { id: string; name: string; category?: string };

const state = vi.hoisted(() => ({
  chapter: {
    id: "c1",
    name: "Northfield",
    enabled_modules: { events: true } as Record<string, boolean>,
    kind: "chapter",
  } as Record<string, unknown> | undefined,
  /** The chapter as this phone last saw it. */
  kept: undefined as Record<string, unknown> | undefined,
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
  startThread: vi.fn<(start?: object) => string>(() => "t-new"),
  suggestions: [] as { text: string; request: boolean }[],
  /** How many of them are still being read. */
  coming: 0,
  /** The search waits out the rate limit. */
  held: false,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks/use-ask", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-ask")>()),
  useAskSuggestions: ({ enabled }: { enabled: boolean }) => ({
    suggestions: enabled ? state.suggestions : [],
    coming: enabled ? state.coming : 0,
  }),
}));
vi.mock("@repo/hooks/place-reads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/place-reads")>()),
  useWarmPlace: () => () => {},
}));
vi.mock("@repo/hooks/use-my-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-my-roles")>()),
  useIncludesMe: () => true,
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
      const index = (
        state.resources as {
          index: ReturnType<
            typeof import("@repo/hooks/resources-browse").buildResourceIndex
          > | null;
        }
      ).index;
      return {
        documents:
          enabled && index
            ? searchResources(
                index,
                prepareResourceSearch(index.documents),
                query,
              )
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
    list: { pages: [] },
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
vi.mock("@repo/hooks/shell-look", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@repo/hooks/shell-look")>();
  return {
    ...actual,
    useShellLook: () =>
      actual.shellLook(
        (state.kept ?? state.chapter) as never,
        state.permissions,
      ),
  };
});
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
vi.mock("@repo/hooks/search-pace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/search-pace")>()),
  useSearchHeld: () => state.held,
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
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ chapterId: "c1" }),
}));
vi.mock("@/lib/chat/last-channel", () => ({
  readRecentChannels: async () => state.recentIds,
}));

import { BAR_WORDS, SEARCH_WORDS } from "@repo/validation";

import { ASK_SUGGESTION_HEIGHT } from "@repo/ui/phone/ask-suggestion";
import { ShellPanel } from "@/frapp/shell/shell-panel";
import { FrappUi } from "@/frapp/ui/provider";
import { pressNames } from "@/test/press-names";
import { screenText } from "@/test/screen-text";
import { askThreadPath, askThreadsPath } from "./places";
import { flatStyle } from "@/test/flat-style";

const CHANNELS: Channel[] = [
  { id: "ch1", name: "general", category: "Chapter" },
  { id: "ch2", name: "banquet-planning", category: "Events" },
  { id: "ch3", name: "rides", category: "Chapter" },
];

/**
 * The bar, open (#9140): the questions, the chapter's places and what can be
 * started, then what a search finds, by the same rules as web's search
 * (`useChannelJump`, `buildFindResults`).
 */
describe("the bar's open panel", () => {
  const onOpen = vi.fn();
  const onClose = vi.fn();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.suggestions = [];
    state.coming = 0;
    state.chapter = {
      id: "c1",
      name: "Northfield",
      enabled_modules: { events: true },
      kind: "chapter",
    };
    state.kept = undefined;
    state.permissions = ["members:view"];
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
    state.held = false;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  /** What the bar that opened it holds. */
  let left = "";
  function Held(props: Omit<React.ComponentProps<typeof ShellPanel>, "typed">) {
    const [typed, setTyped] = useState(left);
    left = typed;
    return <ShellPanel {...props} typed={[typed, setTyped]} />;
  }
  beforeEach(() => {
    left = "";
  });
  const draw = async ({
    mayAsk = false,
    main = null as string | null,
  } = {}) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Held
            from={118}
            mayAsk={mayAsk}
            main={main}
            onClose={onClose}
            onOpen={onOpen}
          />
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

  const tiles = (title: string) =>
    pressables()
      .filter((node) =>
        String(node.props["ph-label"] ?? "").startsWith(`${title}: `),
      )
      .map((node) => node.props.accessibilityLabel as string);

  it("asks a question the member could ask now, in a thread of its own", async () => {
    state.suggestions = [
      { text: "What's happening this week?", request: false },
      { text: "Plan the banquet", request: true },
    ];
    await draw({ mayAsk: true });
    await press("What's happening this week?");
    expect(state.startThread).toHaveBeenLastCalledWith({
      question: { words: "What's happening this week?", suggested: true },
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls).toEqual([[askThreadPath("t-new")]]);
    // The one that asks for something to be done holds nobody's words.
    await press("Plan the banquet");
    expect(state.startThread).toHaveBeenLastCalledWith({
      question: { words: "Plan the banquet", suggested: false },
    });
  });

  it("holds the questions' room while they are read, so nothing under them moves", async () => {
    state.coming = 3;
    await draw({ mayAsk: true });
    const room = () =>
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          (flatStyle(node.props.style) as ViewStyle)?.minHeight ===
            3 * ASK_SUGGESTION_HEIGHT,
      );
    expect(room()).toHaveLength(1);
    // One arrived where three might have: the room stays.
    state.coming = 0;
    state.suggestions = [{ text: "Is the house open?", request: false }];
    await type("a");
    await type("");
    expect(names()).toContain("Is the house open?");
    expect(room()).toHaveLength(1);
  });

  it("keeps what is typed when left, and lets it go at its X or once it is used", async () => {
    await draw({ mayAsk: false });
    await type("banquet");
    // The dim behind it, then its X.
    const close = (at: number) =>
      act(async () =>
        pressables()
          .filter((node) => node.props.accessibilityLabel === "Close")
          .at(at)!
          .props.onPress(),
      );
    await close(0);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(left).toBe("banquet");
    await close(-1);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(left).toBe("");
    act(() => tree?.unmount());
    left = "When is dues day?";
    await draw({ mayAsk: true });
    await press(BAR_WORDS.ask);
    expect(state.startThread).toHaveBeenLastCalledWith({
      question: { words: "When is dues day?", suggested: false },
    });
    expect(left).toBe("");
  });

  it("starts a council's event on the council's form, from what this phone kept", async () => {
    // The live chapter is still out; the kept one says it is a council.
    state.kept = {
      ...state.chapter,
      kind: "council",
      enabled_modules: null,
    };
    state.permissions = ["council:calendar_manage"];
    state.chapter = undefined;
    await draw();
    await press("New event");
    expect(onOpen.mock.calls).toEqual([["/council-event-new"]]);
  });

  it("opens the list of threads", async () => {
    await draw({ mayAsk: true });
    await press(BAR_WORDS.threads);
    expect(onOpen.mock.calls).toEqual([[askThreadsPath("t-new")]]);
  });

  it("goes to the chapter's places this member has, and Settings", async () => {
    await draw();
    expect(tiles(BAR_WORDS.goTo)).toEqual([
      "Directory",
      "Resources",
      "Photos",
      "Settings",
    ]);
    await press("Directory");
    expect(onOpen.mock.calls).toEqual([["/directory"]]);
    act(() => tree?.unmount());
    state.permissions = ["members:view", "rush:view"];
    state.chapter = { ...state.chapter, enabled_modules: { rush: true } };
    await draw();
    expect(tiles(BAR_WORDS.goTo)).toContain("Recruitment");
  });

  it("starts what this member may, less what the bar's own button starts", async () => {
    state.permissions = [
      "members:view",
      "events:create",
      "tasks:manage",
      "members:invite",
    ];
    state.chapter = {
      ...state.chapter,
      enabled_modules: { events: true, tasks: true },
    };
    await draw({ main: "New event" });
    expect(tiles(BAR_WORDS.start)).toContain("New task");
    expect(tiles(BAR_WORDS.start)).toContain("New message");
    expect(tiles(BAR_WORDS.start)).not.toContain("New event");
    // Search is the panel itself.
    expect(tiles(BAR_WORDS.start)).not.toContain("Search");
    for (const label of ["New task", "Invite", "New message"])
      await press(label);
    expect(onOpen.mock.calls).toEqual([
      ["/task-new"],
      ["/directory?new=1"],
      ["/new-message"],
    ]);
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
    expect(onOpen.mock.calls).toEqual([["/profile"]]);
  });

  it("opens recent, unread and 1-2 letter channel jump rows", async () => {
    await draw();
    await press("rides");
    expect(onOpen.mock.calls).toEqual([["/channel?channel=ch3"]]);
    await press("general");
    expect(onOpen.mock.calls.at(-1)).toEqual(["/channel?channel=ch1"]);
    await type("ba");
    await press("banquet-planning");
    expect(onOpen.mock.calls.at(-1)).toEqual(["/channel?channel=ch2"]);
  });

  it("opens an event, member, channel or message", async () => {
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
    expect(onOpen.mock.calls).toEqual([["/event?id=e1"]]);
    await press("Jordan Banquet");
    expect(onOpen.mock.calls.at(-1)).toEqual(["/member?member=u2"]);
    await press("banquet-planning");
    expect(onOpen.mock.calls.at(-1)).toEqual(["/channel?channel=ch2"]);
    await press("Banquet RSVP deadline");
    expect(onOpen.mock.calls.at(-1)).toEqual([
      "/channel?channel=ch2&message=m1",
    ]);
    // Back from any of them is among the rest of what it found.
    expect(onClose).not.toHaveBeenCalled();
    expect(left).toBe("banquet");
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
    expect(onOpen.mock.calls).toEqual([["/calendar"]]);
    // A tab is under the panel, so it closes on the way.
    expect(onClose).toHaveBeenCalledTimes(1);
    await type("banquet");
    await press("Banquet orphan message");
    expect(onOpen.mock.calls.at(-1)).toEqual(["/chat"]);
    await type("banquet");
    await press("Banquet update without id");
    expect(onOpen.mock.calls.at(-1)).toEqual(["/channel?channel=ch2"]);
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
    expect(onOpen.mock.calls).toEqual([["/resource-file?id=d1&opened=find"]]);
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

  it("says that it asks again after too many searches, above what it found here", async () => {
    state.held = true;
    state.search.isFetching = true;
    await draw();
    await type("banquet");
    const said = screenText(tree!);
    expect(said).toContain("banquet-planning");
    expect(said.indexOf(SEARCH_WORDS.tooMany)).toBeGreaterThan(-1);
    expect(said.indexOf(SEARCH_WORDS.tooMany)).toBeLessThan(
      said.indexOf("banquet-planning"),
    );
    // By hand: iOS has no live region.
    expect(
      AccessibilityInfo.announceForAccessibilityWithOptions,
    ).toHaveBeenCalledWith(SEARCH_WORDS.tooMany, { queue: true });
  });

  it("repeats the word on a miss, and says what was looked through", async () => {
    state.search.data = { payload: {} };
    await draw();
    await type("zzzz");
    const said = screenText(tree!);
    expect(said).toContain('Nothing for "zzzz"');
    expect(said).toContain(
      "Looked in channels, settings, messages, people, events and documents",
    );
  });

  it("asks what is typed as well as searching for it, from its row and from the arrow (#7427)", async () => {
    state.search.data = { payload: {} };
    await draw({ mayAsk: true });
    await type("  who owes dues ");
    // Its row over the results, and the arrow the X became.
    const ways = pressables().filter(
      (node) => node.props.accessibilityLabel === BAR_WORDS.ask,
    );
    expect(ways).toHaveLength(2);
    for (const at of [0, 1]) {
      await type("  who owes dues ");
      await act(async () =>
        pressables()
          .filter((node) => node.props.accessibilityLabel === BAR_WORDS.ask)
          [at]!.props.onPress(),
      );
    }
    expect(state.startThread.mock.calls).toEqual([
      [{ question: { words: "who owes dues", suggested: false } }],
      [{ question: { words: "who owes dues", suggested: false } }],
    ]);
    // PostHog never gets the words.
    expect(pressNames(tree!.root).join()).not.toContain("dues");
  });

  it("offers no question to someone who can't ask", async () => {
    state.suggestions = [{ text: "What's next?", request: false }];
    await draw();
    expect(names()).not.toContain("What's next?");
    expect(names()).not.toContain(BAR_WORDS.threads);
    await type("zzzz");
    expect(names()).not.toContain(BAR_WORDS.ask);
    expect(tree!.root.findByType(TextInput).props.placeholder).toBe(
      BAR_WORDS.search,
    );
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

  it("finds only channels and settings for someone who can't read the roster", async () => {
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
    expect(onOpen).toHaveBeenCalledWith("/settings-page?page=notifications");
  });

  it("finds the phone's own rows, and opens the App Store's review page (#9409)", async () => {
    await draw();
    await type("release notes");
    expect(screenText(tree!)).toContain("What's new");
    await type("app store");
    await press("Rate Frapp");
    expect(Linking.openURL).toHaveBeenCalledWith(
      "https://apps.apple.com/app/id6812025642?action=write-review",
    );
  });

  it("finds your own settings in a council's space, and none of a chapter's", async () => {
    state.chapter = { ...state.chapter, kind: "council" };
    await draw();
    await type("quiet hours");
    expect(screenText(tree!)).toContain("Quiet hours");
    await type("document types");
    expect(screenText(tree!)).not.toContain("Document types");
  });

  it("never sends a council's words to the chapter's search", async () => {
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
