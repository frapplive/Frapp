import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  blocked: new Set<string>(),
  /** What the server says of each. */
  blockedPeople: [] as unknown[],
  /** People at other chapters, blocked on the suggestions board (#8869). */
  others: [] as { id: string; created_at: string }[],
  unblockOther: vi.fn(),
  status: "ready" as "ready" | "loading" | "unavailable",
  receipts: { enabled: false, ready: true, pending: false, failed: false },
  setReceipts: vi.fn(),
  unblock: vi.fn(),
  confirm: vi.fn(),
  density: "cozy",
  paused: false,
  settingsFailed: false,
  setDensity: vi.fn(),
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
    useAutoplayGifsSetting: () => ({
      enabled: true,
      ready: true,
      pending: false,
      failed: false,
      setEnabled: vi.fn(),
    }),
    useReadReceiptsSetting: () => ({
      ...state.receipts,
      setEnabled: state.setReceipts,
    }),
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

/** Settings › Chat on the phone (3F2, #7444; R12Phones). */
describe("the phone's Chat settings", () => {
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
    state.receipts = {
      enabled: false,
      ready: true,
      pending: false,
      failed: false,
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

  it("draws no switch until settings answer", async () => {
    state.receipts = { ...state.receipts, ready: false };
    await draw(<ChatScreen />);
    expect(screenText(tree!)).not.toContain("Read receipts");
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
