import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BETWEEN_WORDS, EMPTY_PLACES } from "@repo/validation";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  blocked: new Set<string>(),
  /** What the server says of each. */
  blockedPeople: [] as unknown[],
  /** People at other chapters, blocked on the suggestions board (#8869). */
  others: [] as { id: string; created_at: string }[],
  unblockOther: vi.fn(),
  status: "ready" as "ready" | "loading" | "unavailable",
  receipts: { enabled: false, ready: true, loading: false, pending: false },
  setReceipts: vi.fn(),
  unblock: vi.fn(),
  confirm: vi.fn(),
  density: "cozy",
  paused: false,
  settingsFailed: false,
  setDensity: vi.fn(),
}));

/** The switch to be found, `null` while it isn't offered. */
const found = vi.hoisted(() => ({
  findable: null as import("@repo/hooks/findable").Findable | null,
  offline: false,
  toast: vi.fn(),
  /** What says a save of each switch that failed. */
  tells: [] as import("@repo/hooks/use-failure-line").Tell[],
}));
vi.mock("@repo/hooks/findable", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useFindable: (tell: (typeof found.tells)[number]) => {
    found.tells.push(tell);
    return found.findable;
  },
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: found.offline }),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(found.toast),
}));

const names = vi.hoisted(() => () => ({
  nameFor: (id: string) =>
    ({ u1: "Devin Okafor", u2: "Sam Whitlock" })[id] ?? null,
  avatarFor: (id: string) => (id === "u1" ? "https://x.test/u1.png" : null),
  avatarTintFor: () => null,
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/settings-notifications")
  >("@repo/hooks/settings-notifications");
  const gifs = await vi.importActual<
    typeof import("@repo/hooks/autoplay-gifs")
  >("@repo/hooks/autoplay-gifs");
  const receipts = await vi.importActual<
    typeof import("@repo/hooks/read-receipts")
  >("@repo/hooks/read-receipts");
  return {
    ...actual,
    AUTOPLAY_GIFS_COPY: gifs.AUTOPLAY_GIFS_COPY,
    READ_RECEIPTS_COPY: receipts.READ_RECEIPTS_COPY,
    useChapterAccent: () => null,
    useAutoplayGifsSetting: (tell: (typeof found.tells)[number]) => {
      found.tells.push(tell);
      return {
        enabled: true,
        ready: true,
        loading: false,
        pending: false,
        setEnabled: vi.fn(),
      };
    },
    useReadReceiptsSetting: (tell: (typeof found.tells)[number]) => {
      found.tells.push(tell);
      return { ...state.receipts, setEnabled: state.setReceipts };
    },
    useUserSettings: () => ({
      data: state.settingsFailed ? undefined : {},
      isError: state.settingsFailed,
      refetch: vi.fn(),
    }),
    useMemberDisplayNames: names,
  };
});
// Unblock asks in the dialog a member's page uses (`UnblockDialog`).
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({}),
}));
// `use-frapp-client` is a .tsx module the package's `./*` export doesn't map.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useFrappClient: () => ({}),
  }),
);
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-safety")>()),
  useUnblockMember: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUnblockEverywhere: () => ({
    mutateAsync: state.unblock,
    isPending: false,
  }),
  useBlockedUserIds: () => ({
    ids: state.blocked,
    people: state.blockedPeople,
    isPaused: state.paused,
    status: state.status,
    retry: vi.fn(),
    isRetrying: false,
  }),
}));
vi.mock("@repo/hooks/use-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-suggestions")>()),
  useSuggestionBlocks: () => ({ data: state.others }),
  useUnblockSuggestionPerson: () => ({ mutateAsync: state.unblockOther }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => ({ data: { kind: "chapter" } }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: names,
}));
vi.mock("@repo/chat-core/blocks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/chat-core/blocks")>()),
  refreshMaskedCopies: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/lib/chat/chat-density", () => ({
  useChatDensity: () => state.density,
  setChatDensity: state.setDensity,
}));

import { BlockedMembersScreen, ChatScreen } from "@/frapp/settings/chat-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { READ_RECEIPTS_COPY } from "@repo/hooks/read-receipts";
import type { FindableSwitch } from "@repo/hooks/findable";
import { findableStates, findableSwitches } from "@repo/hooks/findable-states";
import { CHAT_PAGE_WORDS } from "@repo/hooks/settings-notifications";
import { SkeletonRow } from "@repo/ui/phone/skeleton";

/** Settings › Chat on the phone (3F2, #7444; R12Phones). */
describe("the phone's Chat settings", () => {
  // A date is said without its year only in that year.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.blocked = new Set(["u2", "u1"]);
    state.blockedPeople = [];
    state.others = [];
    state.status = "ready";
    state.paused = false;
    state.settingsFailed = false;
    found.findable = null;
    found.offline = false;
    found.tells = [];
    state.receipts = {
      enabled: false,
      ready: true,
      loading: false,
      pending: false,
    };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const press = async (label: string) => {
    const node = pressables().find((each) => {
      const name = each.props.accessibilityLabel as string | undefined;
      return name === label || name?.startsWith(`${label}, `);
    });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };

  /** Each switch, in the order drawn. */
  const switches = () =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props.onValueChange === "function",
    );

  it("draws web's rows in web's order, each with what it is set to", async () => {
    await draw(<ChatScreen />);
    const said = screenText(tree!);
    const order = [
      "Chat density",
      "Cozy",
      "Applies on this phone.",
      "Play GIFs automatically",
      "Read receipts",
      "Blocked members",
      "2 members",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("saves read receipts at once", async () => {
    await draw(<ChatScreen />);
    const toggle = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "Read receipts" &&
        typeof node.props.onValueChange === "function",
    );
    await act(async () => toggle.props.onValueChange(true));
    expect(state.setReceipts).toHaveBeenCalledWith(true);
  });

  it("holds a switch's place until settings answer", async () => {
    state.receipts = { ...state.receipts, ready: false, loading: true };
    await draw(<ChatScreen />);
    expect(screenText(tree!)).not.toContain("Read receipts");
    expect(tree!.root.findAllByType(SkeletonRow)).toHaveLength(1);
  });

  it("draws the card alone in its place when settings didn't load", async () => {
    state.settingsFailed = true;
    state.receipts = { ...state.receipts, ready: false };
    await draw(<ChatScreen />);
    expect(screenText(tree!)).not.toContain("Read receipts");
    expect(tree!.root.findAllByType(SkeletonRow)).toHaveLength(0);
    expect(screenText(tree!)).toContain(CHAT_PAGE_WORDS.settingsLoadFailed);
  });

  it("says a failed save of any of the three in a toast", async () => {
    await draw(<ChatScreen />);
    expect(new Set(found.tells).size).toBe(1);
    expect(found.tells.length).toBeGreaterThanOrEqual(3);
    found.tells[0]!("Couldn't change read receipts.", "failed");
    expect(found.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        line: "Couldn't change read receipts.",
        tone: "error",
      }),
    );
  });

  it("holds every switch offline, and cuts no line that says what one does", async () => {
    found.offline = true;
    found.findable = findableStates["On, for an officer"]!;
    await draw(<ChatScreen />);
    expect(switches().map(({ props }) => props.disabled)).toEqual([
      true,
      true,
      true,
    ]);
    const line = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.props.children === READ_RECEIPTS_COPY.description,
    );
    expect(line.props.numberOfLines).toBeUndefined();
  });

  describe("the switch to be found", () => {
    const LABEL = "Let people at Westfield find me";
    const offer = (
      state: keyof typeof findableSwitches,
      setting: Partial<FindableSwitch["setting"]> = {},
    ) => {
      const findable = findableSwitches[state]!;
      found.findable = {
        ...findable,
        setting: { ...findable.setting, ...setting },
      };
    };
    const toggle = () => switches().at(-1)!.props;
    /** What is drawn from its heading on, up to the page's small name. */
    const said = () => {
      const lines = screenText(tree!).split("\n");
      return lines.slice(lines.indexOf(BETWEEN_WORDS.otherChapters), -1);
    };

    it("is nothing for someone not offered it, its heading neither", async () => {
      await draw(<ChatScreen />);
      expect(screenText(tree!)).not.toContain(BETWEEN_WORDS.otherChapters);
      expect(switches()).toHaveLength(2);
    });

    it("is last, says what a member with no job shows, and saves at once", async () => {
      const setEnabled = vi.fn();
      offer("Off, for a member with no job", { setEnabled });
      await draw(<ChatScreen />);
      expect(said()).toEqual([
        BETWEEN_WORDS.otherChapters,
        LABEL,
        "They see your name, photo, class and bio.",
      ]);
      expect(toggle()).toMatchObject({
        accessibilityLabel: LABEL,
        value: false,
      });
      await act(async () => toggle().onValueChange(true));
      expect(setEnabled).toHaveBeenCalledExactlyOnceWith(true);
    });

    it("says an officer's role crosses, and that officers find them already", async () => {
      offer("On, for an officer");
      await draw(<ChatScreen />);
      expect(said()).toEqual([
        BETWEEN_WORDS.otherChapters,
        LABEL,
        "They see your name, photo, class, role and bio.",
        "Officers can already find you.",
      ]);
      expect(toggle().value).toBe(true);
    });

    it("says when nobody can find them, and can still be turned off", async () => {
      offer("On, while nobody can find them");
      await draw(<ChatScreen />);
      expect(screenText(tree!)).toContain("Nobody can find you right now.");
      expect(toggle()).toMatchObject({ value: true, disabled: false });
    });

    it("is held where it was moved while it saves", async () => {
      offer("While it saves");
      await draw(<ChatScreen />);
      expect(toggle()).toMatchObject({ value: true, disabled: true });
    });

    it("says that it couldn't be read, under its heading, with Try again", async () => {
      const retry = vi.fn();
      const unread = findableStates["When it couldn't be read"]!;
      found.findable =
        "failed" in unread ? { failed: { ...unread.failed, retry } } : null;
      await draw(<ChatScreen />);
      expect(said().slice(0, 2)).toEqual([
        BETWEEN_WORDS.otherChapters,
        "Couldn't load who can find you",
      ]);
      expect(switches()).toHaveLength(2);
      await press("Try again");
      expect(retry).toHaveBeenCalledOnce();
    });
  });

  it("opens Blocked members as its own screen", async () => {
    await draw(<ChatScreen />);
    await press("Blocked members");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=chat&view=blocked",
    );
  });

  it("lists blocked members by name and asks before unblocking", async () => {
    await draw(<BlockedMembersScreen />);
    const said = screenText(tree!);
    expect(said.indexOf("Devin Okafor")).toBeLessThan(
      said.indexOf("Sam Whitlock"),
    );
    state.unblock.mockResolvedValue({});
    await press("Unblock Sam Whitlock");
    expect(screenText(tree!)).toContain("Unblock Sam Whitlock?");
    expect(state.unblock).not.toHaveBeenCalled();
    await press("Unblock");
    expect(state.unblock).toHaveBeenCalledWith("u2");
  });

  it("lists someone blocked on the suggestions board without a name, and unblocks them", async () => {
    state.blocked = new Set();
    state.others = [{ id: "b1", created_at: "2026-12-19T12:00:00.000Z" }];
    state.unblockOther.mockResolvedValue(undefined);
    await draw(<BlockedMembersScreen />);
    expect(screenText(tree!)).toContain("Someone at another chapter");
    expect(screenText(tree!)).toContain("December 19");
    await press("Unblock Someone at another chapter");
    expect(screenText(tree!)).toContain("Unblock this person?");
    await press("Unblock");
    expect(state.unblockOther).toHaveBeenCalledWith("b1");
  });

  it("leads each blocked member's row with their face", async () => {
    await draw(<BlockedMembersScreen />);
    const faces = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "View" &&
        node.props.accessibilityRole === "image",
    );
    expect(faces.map((face) => face.props.accessibilityLabel)).toEqual([
      "Devin Okafor",
      "Sam Whitlock",
    ]);
  });

  it("draws someone blocked between chapters by name, photo and chapter, and unblocks them", async () => {
    state.blocked = new Set(["u9"]);
    state.blockedPeople = [
      {
        user_id: "u9",
        name: "Kai Brooks",
        avatar_url: "https://x.test/u9.png",
        chapter_name: "Beta Test",
      },
    ];
    await draw(<BlockedMembersScreen />);
    const lines = screenText(tree!).split("\n");
    expect(lines).toContain("Kai Brooks");
    expect(lines).toContain("Beta Test");
    expect(
      tree!.root
        .findAllByType("ExpoImage" as never)
        .map((image) => image.props.source),
    ).toContainEqual({ uri: "https://x.test/u9.png" });
    await press("Unblock Kai Brooks");
    await press("Unblock");
    expect(state.unblock.mock.calls[0]?.[0]).toBe("u9");
  });

  it("says so with nobody blocked", async () => {
    state.blocked = new Set();
    await draw(<BlockedMembersScreen />);
    expect(screenText(tree!)).toContain(EMPTY_PLACES.blocked.line);
  });

  it("offers Try again when the list didn't load", async () => {
    state.blocked = new Set();
    state.status = "unavailable";
    await draw(<BlockedMembersScreen />);
    expect(screenText(tree!)).toContain("Couldn't load your blocked members");
  });

  it("names a member the roster can't name as today's list does", async () => {
    state.blocked = new Set(["1a2b3c4d-0000"]);
    await draw(<BlockedMembersScreen />);
    expect(screenText(tree!)).toContain("Member 1a2b3c");
  });

  it("offers no retry while the first read waits for the network", async () => {
    state.blocked = new Set();
    state.status = "unavailable";
    state.paused = true;
    await draw(<BlockedMembersScreen />);
    expect(screenText(tree!)).toContain("You're offline");
    expect(screenText(tree!)).not.toContain("Couldn't load");
  });

  it("says the account's settings didn't load", async () => {
    state.settingsFailed = true;
    state.receipts = { ...state.receipts, ready: false };
    await draw(<ChatScreen />);
    expect(screenText(tree!)).toContain("Your chat settings didn't load");
  });
});
