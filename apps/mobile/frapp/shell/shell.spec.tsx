import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo } from "react-native";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  /** The density the account holds (#6720). */
  shape: "soft",
  chapterId: "c1" as string | null,
  signOut: vi.fn(async () => undefined),
  chapter: {
    id: "c1",
    name: "Northfield",
    enabled_modules: {} as Record<string, boolean>,
    kind: "chapter",
  } as Record<string, unknown>,
  permissions: [] as string[],
  memberships: [] as unknown[],
  notifications: [] as { read_at?: string | null }[],
  selectChapter: vi.fn<(id: string) => Promise<boolean>>(async () => true),
  startThread: vi.fn(() => "t-new"),
  /** The areas the viewer's roles leave them out of (#8816). */
  leftOutOf: [] as string[],
  /** The server has AI and the chapter has it on (`useMayAsk`'s other half). */
  aiOn: true,
  leave: vi.fn(),
  toast: vi.fn(),
  /** The tabs' counts (#8300), each read in its own spec. */
  counts: { pings: 0, conversations: 0, due: 0 },
  dueEnabled: [] as boolean[],
}));

// Who has Frapp Intelligence is the Ask page's own answer (its spec): here
// the role's grant and whether the chapter has AI at all.
vi.mock("@repo/hooks/place-reads", () => ({
  useWarmPlace: () => () => {},
  useWarmRecord: () => () => {},
}));
vi.mock("@/frapp/ask/ask-access", () => ({
  useMayAsk: () =>
    state.aiOn && state.permissions.includes("ai:use") ? "yes" : "no",
}));

// The channel-Ask bridge the shell holds has its own spec (#7370).
vi.mock("@/frapp/ask/ask-in-channel", () => ({
  ChannelAskBridge: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
// Chat home's sections have their own specs (`chat/home-cards`,
// `away-card`, `needs-you`, `setup/setup`, `ask-rows`).
// A council's notice has its own reads (`../council/chapters-screen.spec.tsx`).
vi.mock("../council/council-notice", () => ({ CouncilNotice: () => null }));
vi.mock("../setup/setup-row", () => ({ SetupRow: () => null }));
vi.mock("../chat/home-cards", () => ({ NowOrNext: () => null }));
vi.mock("./ask-rows", () => ({ AskRows: () => null }));
vi.mock("../chat/away-card", () => ({ AwayCard: () => null }));
vi.mock("../chat/needs-you", () => ({ NeedsYou: () => null }));
// What the bar opens into has its own spec (`shell-panel.spec.tsx`).
vi.mock("./shell-panel", () => ({ ShellPanel: "ShellPanel" }));
// So has the time away the shell holds (`away-host`).
vi.mock("./away-host", () => ({
  AwayHostProvider: ({ children }: { children: unknown }) => children,
}));
// The unread pills' measuring has its own spec (`lib/chat/use-unread-jump`).
vi.mock("@/lib/chat/use-unread-jump", () => ({
  useUnreadJump: () => ({
    state: { above: null, below: null },
    jump: () => undefined,
    refFor: () => () => undefined,
    onScroll: () => undefined,
    litKey: null,
  }),
}));

vi.mock("@/lib/launch/kept-shell-provider", () => ({
  useKeepHomeHeights: () => () => {},
}));

vi.mock("@repo/hooks", async () => {
  const { settingsPagesHooks } = await import("@/test/settings-pages-fake");
  return {
    // The Settings lists' rule, read from this spec's permissions (#6456).
    ...(await settingsPagesHooks(() => state.permissions)),
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: state.chapter }),
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    usePermissionList: () => state.permissions,
    useListChapters: () => ({ data: state.memberships }),
    useNotifications: () => ({ data: state.notifications }),
    useCurrentUser: () => ({
      data: { id: "u1", display_name: "Jordan Ellis", avatar_url: null },
    }),
    useOwnAvatarTint: () => null,
    useMyChatTimeout: () => ({ data: { until: null, mutes: [] } }),
    useAskThreads: () => ({ startThread: state.startThread }),
    useWarmAskSuggestions: () => () => {},
    updateUserSettingsMutationKey: ["settings", "update-user-settings"],
    useUserSettings: () => ({ data: { shape: state.shape } }),
    useUpdateUserSettings: () => ({ mutateAsync: vi.fn() }),
  };
});
vi.mock("@repo/hooks/use-my-roles", () => ({
  useIncludesMe: (area: string) => !state.leftOutOf.includes(area),
}));
vi.mock("@repo/hooks/shell-look", async (original) => {
  const { shellLook } =
    await original<typeof import("@repo/hooks/shell-look")>();
  return {
    shellLook,
    useShellLook: () => shellLook(state.chapter as never, state.permissions),
  };
});
vi.mock("@repo/hooks/tab-counts", () => ({
  useChatTabCounts: () => state.counts,
  useDueTaskCount: ({ enabled = true }: { enabled?: boolean } = {}) => {
    state.dueEnabled.push(enabled);
    return state.counts.due;
  },
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useIsMutating: () => 0,
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    chapterId: state.chapterId,
    signOut: state.signOut,
  }),
}));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.selectChapter,
}));
vi.mock("@/frapp/shell/use-leave-preview", () => ({
  useLeavePreview: () => ({ leave: state.leave, leaving: false }),
}));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
  Toaster: () => null,
}));
// The channel list has its own spec (`frapp/chat/channel-list.spec.tsx`).
const launchJump = vi.hoisted(() => ({
  open: null as ((channelId: string) => void) | null,
  holding: false,
}));
vi.mock("@/frapp/chat/channel-list", () => ({ ChannelList: "ChannelList" }));
// When the launch jump fires has its own spec
// (`frapp/chat/launch-channel.spec.tsx`); here, where it goes.
vi.mock("@/frapp/chat/launch-channel", () => ({
  useLaunchChannel: (open: (channelId: string) => void) => {
    launchJump.open = open;
    return launchJump.holding;
  },
}));

// What the swipe back to the last conversation does has its own spec
// (`frapp/chat/swipe-to-last.spec.tsx`); here, where it goes.
const swipeBack = vi.hoisted(() => ({
  open: null as ((channelId: string) => void) | null,
  returnTo: null as { label: string; onSelect: () => void } | null,
}));
// Reduced motion, as the system says it is now (`lib/use-reduce-motion.ts`).
const reduceMotion = vi.hoisted(() => ({ value: false }));
vi.mock("@/lib/use-reduce-motion", () => ({
  useReduceMotion: () => reduceMotion.value,
}));
vi.mock("@/frapp/chat/swipe-to-last", () => ({
  useSwipeToLast: (open: (channelId: string) => void) => {
    swipeBack.open = open;
    return {
      returnTo: swipeBack.returnTo,
      area: (children: React.ReactNode) => children,
    };
  },
}));

import {
  BAR_WORDS,
  COMPOSER_WORDS,
  NEW_ACTION_LABELS,
  NEW_ACTION_ORDER,
  SHELL_PLACES,
  SWITCH_CHAPTER_FAILED,
} from "@repo/validation";
import {
  dropAllStagedPhotos,
  stagedPhotosEra,
  stagePhotos,
} from "@/lib/chat/staged-photos";
import { ChapterPage } from "@/frapp/shell/chapter-page";
import { ChatTab } from "@/frapp/shell/chat-tab";
import {
  CHAPTER_ONLY_PATHS,
  HOME_PATH,
  NEW_ACTION_SYMBOLS,
  PLACE_PATHS,
  SHELL_PATHS,
  TAB_KEYS,
  TABS,
  isTabPath,
  phoneNewActions,
} from "@/frapp/shell/places";
import { notificationPath } from "@/frapp/shell/notification-path";
import { NOTIFICATION_PLACE } from "@repo/hooks/notification-rows";
import { ShellBar } from "@/frapp/shell/shell-bar";
import { Bar } from "@/frapp/ui/bar";
import { FrappShell } from "@/frapp/shell/frapp-shell";
import { FrappUi } from "@/frapp/ui/provider";

const ALL_ON = {
  events: true,
  documents: true,
  rush: true,
  tasks: true,
  hours: true,
  meetings: true,
};
const ALL_OFF = {
  events: false,
  documents: false,
  rush: false,
  tasks: false,
  hours: false,
  meetings: false,
  backwork: false,
};
const OFFICER = [
  "members:view",
  "rush:view",
  "chapter-config:view",
  "ai:use",
  "events:create",
  "events:update",
  "tasks:manage",
  "service:log",
  "chapter_docs:upload",
  "meetings:record",
  "members:invite",
];
const membership = (id: string, name: string) => ({
  chapter_id: id,
  has_completed_onboarding: true,
  chapter: { id, name, university: "State University", kind: "chapter" },
});

describe("the phone shell's table of where things open", () => {
  it("puts every route under the new tree's prefix, each once", () => {
    const paths = [
      ...TAB_KEYS.map((key) => TABS[key].path),
      ...Object.values(PLACE_PATHS),
      ...Object.values(SHELL_PATHS),
    ];
    for (const path of paths) expect(path.startsWith("/")).toBe(true);
    // Calendar and Messages are a tab and a place: one route each.
    expect(new Set(paths).size).toBe(paths.length - 2);
  });

  it("opens on Chat, and knows a tab from a pushed screen", () => {
    expect(HOME_PATH).toBe("/chat");
    expect(TAB_KEYS.every((key) => isTabPath(TABS[key].path))).toBe(true);
    expect(isTabPath(SHELL_PATHS.notifications)).toBe(false);
    expect(isTabPath(PLACE_PATHS.directory)).toBe(false);
  });

  it("has a path for every place the shared rule names", () => {
    expect(Object.keys(PLACE_PATHS).sort()).toEqual([...SHELL_PLACES].sort());
  });

  it("keeps a council out of the places its space doesn't serve", () => {
    expect([...CHAPTER_ONLY_PATHS].sort()).toEqual(
      [
        PLACE_PATHS.calendar,
        PLACE_PATHS.resources,
        PLACE_PATHS.recruitment,
        SHELL_PATHS.bidVote,
        SHELL_PATHS.resourceUpload,
        SHELL_PATHS.resourceAccess,
        SHELL_PATHS.resourceFile,
        // A council has no albums (#7694).
        PLACE_PATHS.photos,
        SHELL_PATHS.photoAlbum,
        // The suggestions board reads names by chapter (#8869).
        SHELL_PATHS.suggestions,
        SHELL_PATHS.suggestion,
      ].sort(),
    );
  });

  it("leads every notification to a tab or a place", () => {
    const known = [
      ...TAB_KEYS.map((key) => TABS[key].path),
      ...Object.values(PLACE_PATHS),
    ];
    for (const place of Object.values(NOTIFICATION_PLACE)) {
      if (place)
        expect(known).toContain(notificationPath({ to: "place", place }));
    }
  });

  it("leads a vote on bids to the vote, and a prospect's news to them (#7674)", () => {
    expect(notificationPath({ to: "bid-vote", voteId: "v-1" })).toBe(
      "/bid-vote?vote=v-1",
    );
    expect(notificationPath({ to: "prospect", candidateId: "c-1" })).toBe(
      "/prospect?prospect=c-1",
    );
  });

  it("draws a symbol for every action the bar can start", () => {
    expect(Object.keys(NEW_ACTION_SYMBOLS).sort()).toEqual(
      phoneNewActions([...NEW_ACTION_ORDER]).sort(),
    );
  });
});

// A pick made on another device reaches this phone because the shell
// itself follows the account (#6720): no screen has to be open for it.
describe("the phone's shell and the member's density", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    state.shape = "soft";
  });

  it("keeps a set picked on another device, without restarting", async () => {
    const SecureStore = await import("expo-secure-store");
    vi.mocked(SecureStore.setItemAsync).mockClear();
    state.shape = "crisp";
    await act(async () => {
      tree = create(
        <FrappUi>
          <FrappShell>{null}</FrappShell>
        </FrappUi>,
      );
    });
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      "frapp_shape",
      "crisp",
    );
  });
});

describe("the phone's shell and a chat photo that fails (#8182)", () => {
  it("says so with no conversation open", async () => {
    state.toast.mockClear();
    let tree: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <FrappUi>
          <FrappShell>{null}</FrappShell>
        </FrappUi>,
      );
    });
    await act(async () => {
      stagePhotos(
        "member-a|general",
        [
          {
            previewUri: "p",
            width: 1,
            height: 1,
            upload: async () => ({
              status: "refused",
              reason: "No.",
              retryable: true,
            }),
          },
        ],
        stagedPhotosEra(),
      );
    });
    expect(JSON.stringify(state.toast.mock.calls)).toContain(
      COMPOSER_WORDS.photosFailed(1),
    );
    act(() => tree!.unmount());
    dropAllStagedPhotos();
  });
});

describe("the phone's shell", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.chapterId = "c1";
    state.chapter = {
      id: "c1",
      name: "Northfield",
      enabled_modules: ALL_ON,
      kind: "chapter",
    };
    state.permissions = [...OFFICER];
    state.memberships = [membership("c1", "Northfield")];
    state.notifications = [];
    state.leftOutOf = [];
    state.aiOn = true;
    state.selectChapter = vi.fn(async () => true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (element: React.ReactElement) => {
    await act(async () => {
      tree = create(<FrappUi>{element}</FrappUi>);
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const labels = (role: string) =>
    pressables()
      .filter((node) => node.props.accessibilityRole === role)
      .map((node) => node.props.accessibilityLabel as string);
  const press = async (label: string) => {
    // A row with a second line is named for both: "Eastbrook, State University".
    const node = pressables().find((each) => {
      const name = each.props.accessibilityLabel as string | undefined;
      return name === label || name?.startsWith(`${label}, `);
    });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    // A menu opens where the press landed.
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  describe("the bar", () => {
    const theBar = (
      place = "chat",
      toPlace = vi.fn(),
      {
        away = false,
        folded = false,
        screen = "s1",
        guard = (leave: () => void) => leave(),
      } = {},
    ) => (
      <ShellBar
        place={place}
        toPlace={toPlace}
        screen={screen}
        guard={guard}
        leave={null}
        main={null}
        search={null}
        fact={null}
        options={[]}
        holds={null}
        away={away}
        folded={folded}
        onUnfold={vi.fn()}
      />
    );
    const bar = (...args: Parameters<typeof theBar>) => draw(theBar(...args));
    /** The one bar, as the screens under it change. */
    const then = (...args: Parameters<typeof theBar>) =>
      act(async () => tree!.update(<FrappUi>{theBar(...args)}</FrappUi>));

    it("draws the four places in the boards' order", async () => {
      await bar();
      expect(labels("tab")).toEqual([
        "Chat",
        "Calendar",
        "Messages",
        "Profile",
      ]);
    });

    it("wears Chat's pings, Calendar's due tasks and Messages' new conversations, and says them", async () => {
      state.counts = { pings: 3, conversations: 1, due: 2 };
      await bar();
      expect(labels("tab")).toEqual([
        "Chat, 3 pings",
        "Calendar, 2 due",
        "Messages, 1 new",
        "Profile",
      ]);
      state.counts = { pings: 0, conversations: 0, due: 0 };
    });

    it("reads no tasks for a member with no Calendar", async () => {
      state.chapter = { ...state.chapter, enabled_modules: ALL_OFF };
      state.dueEnabled = [];
      await bar();
      expect(state.dueEnabled.at(-1)).toBe(false);
    });

    it("draws no Calendar for a chapter with events off, or for a council", async () => {
      state.chapter = { ...state.chapter, enabled_modules: ALL_OFF };
      await bar();
      expect(labels("tab")).toEqual(["Chat", "Messages", "Profile"]);
      act(() => tree?.unmount());
      state.chapter = {
        ...state.chapter,
        enabled_modules: ALL_ON,
        kind: "council",
      };
      await bar();
      expect(labels("tab")).toEqual(["Chat", "Messages", "Profile"]);
    });

    it("marks the place in front, and hands a press to the navigator", async () => {
      const toPlace = vi.fn();
      await bar("messages", toPlace);
      const selected = pressables()
        .filter((node) => node.props.accessibilityRole === "tab")
        .map((node) => [
          node.props.accessibilityLabel,
          node.props.accessibilityState.selected,
        ]);
      expect(selected).toEqual([
        ["Chat", false],
        ["Calendar", false],
        ["Messages", true],
        ["Profile", false],
      ]);
      await press("Profile");
      expect(toPlace.mock.calls).toEqual([["profile"]]);
      // A tab is the navigator's to show: nothing is pushed over the tabs.
      expect(router.push).not.toHaveBeenCalled();
    });

    const panels = () => tree!.root.findAllByType("ShellPanel" as never);

    it("keeps its panel as it was under a page that covers it (#9064)", async () => {
      await bar();
      await press(BAR_WORDS.askOrSearch);
      const was = panels()[0]!;
      act(() => was.props.typed[1]("When is dues"));
      // A notification opened its page over it, then Back.
      await then("chat", vi.fn(), { away: true });
      expect(panels()).toHaveLength(1);
      await then("chat");
      expect(panels()[0]!.props.typed[0]).toBe("When is dues");
    });

    it("opens another over a page its panel opened, and keeps the first for the way back", async () => {
      await bar();
      await press(BAR_WORDS.askOrSearch);
      act(() => panels()[0]!.props.onOpen("/tasks/t1"));
      await then("chat", vi.fn(), { screen: "s2" });
      await press(BAR_WORDS.askOrSearch);
      expect(panels()).toHaveLength(2);
      act(() => panels()[1]!.props.onClose());
      expect(panels()).toHaveLength(1);
      await then("chat");
      act(() => panels()[0]!.props.onClose());
      expect(panels()).toHaveLength(0);
    });

    it("asks a page with work on it before going down to a tab, and not before opening another over it", async () => {
      const guard = vi.fn<(leave: () => void) => void>();
      await bar("chat", vi.fn(), { guard });
      await press(BAR_WORDS.askOrSearch);
      act(() => panels()[0]!.props.onOpen("/tasks/t1"));
      expect(guard).not.toHaveBeenCalled();
      expect(router.push).toHaveBeenCalledTimes(1);
      act(() => panels()[0]!.props.onOpen("/profile"));
      expect(router.dismissTo).not.toHaveBeenCalled();
      guard.mock.calls[0]![0]();
      expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/profile"]]);
    });

    it("closes its panel on the way to another tab, and opens it there", async () => {
      await bar("chat");
      await press(BAR_WORDS.askOrSearch);
      // A notification went to a tab, so nothing covered the bar.
      await then("profile");
      expect(panels()).toHaveLength(0);
      await press(BAR_WORDS.askOrSearch);
      expect(panels()).toHaveLength(1);
      await then("chat");
      expect(panels()).toHaveLength(0);
    });

    it("holds what was typed and left on its line, for that chapter only", async () => {
      await bar();
      await press(BAR_WORDS.askOrSearch);
      act(() => panels()[0]!.props.typed[1]("When is dues"));
      act(() => panels()[0]!.props.onClose());
      const line = () =>
        pressables().find(
          (node) => node.props.accessibilityLabel === BAR_WORDS.askOrSearch,
        )!.props.accessibilityValue;
      expect(line()).toEqual({ text: "When is dues" });
      state.chapterId = "c2";
      await then();
      expect(line()).toBeUndefined();
    });

    it("never folds away its places from a screen reader", async () => {
      const reads = vi.mocked(AccessibilityInfo.isScreenReaderEnabled);
      const folds = () => tree!.root.findByType(Bar).props.folded as boolean;
      await bar("chat", vi.fn(), { folded: true });
      expect(folds()).toBe(true);
      act(() => tree?.unmount());
      reads.mockResolvedValue(true);
      await bar("chat", vi.fn(), { folded: true });
      expect(folds()).toBe(false);
      reads.mockResolvedValue(false);
    });

    it("opens its panel from the line, one push a visit", async () => {
      await bar();
      expect(panels()).toHaveLength(0);
      await press(BAR_WORDS.askOrSearch);
      expect(panels()[0]!.props).toMatchObject({ mayAsk: true, main: null });
      // One push a visit, until the bar is back.
      act(() => panels()[0]!.props.onOpen("/directory"));
      act(() => panels()[0]!.props.onOpen("/directory"));
      expect(vi.mocked(router.push).mock.calls).toEqual([["/directory"]]);
      act(() => panels()[0]!.props.onClose());
      expect(panels()).toHaveLength(0);
    });

    it("offers to ask only someone who may, and to search to everyone else", async () => {
      await bar();
      expect(labels("button")).toContain(BAR_WORDS.askOrSearch);
      const searches = async () => {
        act(() => tree?.unmount());
        await bar();
        expect(labels("button")).toContain(BAR_WORDS.search);
        expect(labels("button")).not.toContain(BAR_WORDS.askOrSearch);
      };
      state.permissions = OFFICER.filter((grant) => grant !== "ai:use");
      await searches();
      // A president's role holds ai:use, but the server or the chapter has
      // AI off: the line would open a page with no field (#8191).
      state.permissions = [...OFFICER];
      state.aiOn = false;
      await searches();
      // Frapp Intelligence is a chapter's, whatever a council grants.
      state.aiOn = true;
      state.chapter = { ...state.chapter, kind: "council" };
      await searches();
    });
  });

  describe("the Chat tab", () => {
    it("gives the list Arrange channels only for who manages channels (#7696)", async () => {
      state.permissions = [];
      await draw(<ChatTab />);
      expect(
        tree!.root.findByType("ChannelList" as never).props.onArrange,
      ).toBeUndefined();
      act(() => tree?.unmount());
      state.permissions = ["channels:manage"];
      await draw(<ChatTab />);
      const list = tree!.root.findByType("ChannelList" as never);
      act(() => list.props.onArrange());
      expect(vi.mocked(router.push).mock.calls).toContainEqual([
        "/arrange-channels",
      ]);
    });

    it("opens the last channel at launch with no slide, and holds the list until then (#7153)", async () => {
      launchJump.holding = true;
      await draw(<ChatTab />);
      expect(tree!.root.findByType("ChannelList" as never).props.holding).toBe(
        true,
      );
      act(() => launchJump.open?.("ch1"));
      expect(vi.mocked(router.push).mock.calls).toEqual([
        ["/channel?channel=ch1&landing=1"],
      ]);
      launchJump.holding = false;
    });

    it("brings back the last conversation at the member's place on the swipe, and offers its action on the rows (#7155)", async () => {
      const returnTo = { label: "Return to #Brothers", onSelect: vi.fn() };
      swipeBack.returnTo = returnTo;
      await draw(<ChatTab />);
      expect(tree!.root.findByType("ChannelList" as never).props.returnTo).toBe(
        returnTo,
      );
      act(() => swipeBack.open?.("ch1"));
      expect(vi.mocked(router.push).mock.calls).toEqual([
        ["/channel?channel=ch1&resume=1"],
      ]);
      swipeBack.returnTo = null;
    });

    it("brings it back without the slide when reduced motion is on (#7155)", async () => {
      reduceMotion.value = true;
      try {
        await draw(<ChatTab />);
        act(() => swipeBack.open?.("ch1"));
        expect(vi.mocked(router.push).mock.calls).toEqual([
          ["/channel?channel=ch1&landing=1&resume=1"],
        ]);
      } finally {
        reduceMotion.value = false;
      }
    });

    it("opens the chapter's page from the chapter's name", async () => {
      await draw(<ChatTab />);
      await press("Northfield, the chapter's page");
      expect(vi.mocked(router.push).mock.calls).toEqual([["/chapter"]]);
    });

    it("opens notifications from its header, and says how many are unread", async () => {
      state.notifications = [{ read_at: null }, { read_at: "2026-12-01" }];
      await draw(<ChatTab />);
      await press("Notifications, 1 unread");
      await press("Northfield, the chapter's page");
      // One push a visit: a second press before the first screen covers
      // this one would stack a second copy.
      expect(vi.mocked(router.push).mock.calls).toEqual([["/notifications"]]);
    });

    it("starts a new message from the bar's button", async () => {
      await draw(<ChatTab />);
      await press(NEW_ACTION_LABELS.message);
      expect(vi.mocked(router.push).mock.calls).toEqual([
        [SHELL_PATHS.newMessage],
      ]);
    });

    it("wears the bell's dot only while something is unread", async () => {
      const dots = () => tree!.root.findAllByProps({ testID: "bell-dot" });
      state.notifications = [{ read_at: null }];
      await draw(<ChatTab />);
      expect(dots().length).toBeGreaterThan(0);
      act(() => tree?.unmount());
      state.notifications = [{ read_at: "2026-12-01" }];
      await draw(<ChatTab />);
      expect(dots()).toEqual([]);
    });
  });

  describe("the chapter's page", () => {
    it("leads a council's page with its Chapters (#8307)", async () => {
      state.chapter = { ...state.chapter, kind: "council" };
      await draw(<ChapterPage />);
      expect(labels("button").slice(0, 3)).toEqual([
        "Calendar",
        "Chapters",
        "Directory",
      ]);
      await press("Chapters");
      expect(vi.mocked(router.push).mock.calls).toEqual([
        ["/council-chapters"],
      ]);
    });

    it("lists the chapter's places this member has, in the boards' order", async () => {
      await draw(<ChapterPage />);
      expect(labels("button")).toEqual([
        "Directory",
        "Resources",
        "Recruitment",
        "Photos",
        "Chapter settings",
        "Start a council",
        // The bar's, at the foot.
        "Back to Chat",
      ]);
      await press("Recruitment");
      expect(vi.mocked(router.push).mock.calls).toEqual([["/recruitment"]]);
    });

    it("opens Photos from its row (#7694)", async () => {
      await draw(<ChapterPage />);
      await press("Photos");
      expect(vi.mocked(router.push).mock.calls).toEqual([["/photos"]]);
    });

    it("draws only what a plain member has", async () => {
      state.permissions = ["members:view"];
      state.chapter = { ...state.chapter, enabled_modules: ALL_OFF };
      await draw(<ChapterPage />);
      // Photos has no module: every member has the chapter's albums.
      expect(labels("button")).toEqual([
        "Directory",
        "Photos",
        "Start a council",
        // The bar's, at the foot.
        "Back to Chat",
      ]);
      await press("Start a council");
      expect(vi.mocked(router.push).mock.calls).toEqual([["/start-council"]]);
    });

    it("switches chapter from a sheet, and lands on the first tab", async () => {
      state.memberships = [
        membership("c1", "Northfield"),
        membership("c2", "Eastbrook"),
      ];
      await draw(<ChapterPage />);
      await press("Switch chapter");
      await press("Eastbrook");
      expect(state.selectChapter.mock.calls).toEqual([["c2"]]);
      expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/chat"]]);
      expect(state.toast).not.toHaveBeenCalled();
    });

    it("says so when the chapter picked didn't open, and stays", async () => {
      state.memberships = [
        membership("c1", "Northfield"),
        membership("c2", "Eastbrook"),
      ];
      state.selectChapter = vi.fn(async () => false);
      await draw(<ChapterPage />);
      await press("Switch chapter");
      await press("Eastbrook");
      expect(state.toast.mock.calls).toEqual([
        [
          expect.objectContaining({
            tone: "error",
            line: SWITCH_CHAPTER_FAILED,
          }),
        ],
      ]);
      expect(router.dismissTo).not.toHaveBeenCalled();
    });

    it("picking the open chapter only closes the sheet", async () => {
      state.memberships = [
        membership("c1", "Northfield"),
        membership("c2", "Eastbrook"),
      ];
      await draw(<ChapterPage />);
      await press("Switch chapter");
      await press("Northfield");
      expect(state.selectChapter).not.toHaveBeenCalled();
      expect(labels("button")).not.toContain("Eastbrook");
    });
  });
});
