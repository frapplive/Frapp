import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Conversation = {
  id: string;
  name: string;
  type: string;
  member_ids: string[];
  hidden?: boolean;
};

const NAMES: Record<string, string> = {
  me: "Sam Rivera",
  u1: "Jordan Ellis",
  u2: "Ava Stone",
  u3: "Noah Park",
  u4: "Maya Chen",
};

const state = vi.hoisted(() => ({
  viewerId: "me" as string | null,
  channels: [] as unknown[],
  roster: {
    data: undefined as unknown,
    isError: false,
    isFetching: false,
    fetchStatus: "idle",
  },
  refetchRoster: vi.fn(),
  blockStatus: "ready" as "ready" | "pending" | "unavailable",
  blocked: new Set<string>(),
  offline: false,
  startDm: vi.fn(),
  startGroup: vi.fn(),
  toasts: [] as string[],
}));

const memberDisplayNames = vi.hoisted(() => () => ({
  byId: NAMES,
  nameFor: (id: string) => NAMES[id] ?? null,
  avatarFor: () => null,
  avatarTintFor: () => null,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
// Whether `@Frapp` is held here (#7370).
vi.mock("@/lib/ai/availability", () => ({
  useAiSurfaces: () => ({ askAccess: "no" }),
}));
vi.mock("@repo/hooks", async () => {
  const sidebar = await vi.importActual<
    typeof import("@repo/hooks/channel-sidebar")
  >("@repo/hooks/channel-sidebar");
  const badge = await vi.importActual<
    typeof import("@repo/hooks/channel-badge")
  >("@repo/hooks/channel-badge");
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const hide = await vi.importActual<
    typeof import("@repo/hooks/hide-conversation")
  >("@repo/hooks/hide-conversation");
  const search = await vi.importActual<typeof import("@repo/hooks/dm-search")>(
    "@repo/hooks/dm-search",
  );
  return {
    ...sidebar,
    ...badge,
    ...names,
    ...hide,
    ...search,
    useChapterAccent: () => null,
    useViewerUserId: () => state.viewerId,
    useActiveChapterId: () => "chapter",
    useChannels: () => ({ data: state.channels, isError: false }),
    useChannelLatestMessages: () => ({
      data: [
        {
          channel_id: "dm-u1",
          created_at: "2026-12-01T10:00:00Z",
          sender_id: "u1",
          content: "Rides at six",
        },
      ],
    }),
    useChannelUnreadCounts: () => ({ data: [], isError: false }),
    useSidebarPreferences: () => ({ pinnedIds: new Set<string>() }),
    useReopenConversation: () => vi.fn(),
    useMemberDisplayNames: memberDisplayNames,
    // The composer's `@` and `+` list, closed here.
    useNowDate: () => new Date("2026-12-05T12:00:00Z"),
    useGifAvailability: () => ({ available: false, provider: "" }),
  };
});
// What the shared `useNewMessage` reads, mocked where each one lives.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useViewerUserId: () => state.viewerId,
}));
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useActiveChapterId: () => "chapter",
  }),
);
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterRoster: () => ({ ...state.roster, refetch: state.refetchRoster }),
  useMemberDisplayNames: memberDisplayNames,
}));
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useBlockedUserIds: () => ({
    ids: state.blocked,
    status: state.blockStatus,
    isRetrying: false,
    isPaused: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGetOrCreateDm: () => ({ mutateAsync: state.startDm }),
  useCreateGroupDm: () => ({ mutateAsync: state.startGroup }),
}));
// Nobody at another chapter to message (`noOtherChapters`).
vi.mock("@repo/hooks/other-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(
    await import("@repo/hooks/shared-conversation-fixtures")
  ).noOtherChapters(),
}));
vi.mock("@repo/hooks/other-chapters-view", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(
    await import("@repo/hooks/shared-conversation-fixtures")
  ).noOtherChapters(),
}));
// An edit's `+` links read as the label a pick writes (#6990).
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // The `+` list's reads, which need a query client.
  useRecordMentionsOn: () => ({
    tasks: false,
    events: false,
    documents: false,
    any: false,
  }),
  useRecordMentionOptions: () => ({ options: [], isLoading: false }),
  useRecordMentionLabelFor: () => (target: { id: string }) => target.id,
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => () => undefined,
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  )),
  errorToast: (message: { line: string }) => state.toasts.push(message.line),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));

import { AccessibilityInfo } from "react-native";
import { useRouter } from "expo-router";
import {
  hasNewMessageDraft,
  keepNewMessageDraft,
  readNewMessageDraft,
  takeFirstMessage,
} from "@repo/chat-core/first-message";
import {
  DM_SEARCH_CHECKING_BLOCK_LIST,
  dmSearchNoMatches,
  NEW_MESSAGE_MAX_PEOPLE,
  NEW_MESSAGE_MEMBERS_FAILED,
  NEW_MESSAGE_TITLE,
} from "@repo/hooks/dm-search";
import {
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  NEW_MESSAGE_WORDS,
} from "@repo/validation";
import { channelPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { NewMessageScreen } from "./new-message-screen";

const DM_U1: Conversation = {
  id: "dm-u1",
  name: "",
  type: "DM",
  member_ids: ["me", "u1"],
};
const GROUP: Conversation = {
  id: "group",
  name: "",
  type: "GROUP_DM",
  member_ids: ["me", "u1", "u2", "u3"],
};

/**
 * New message on the phone (#6989, step 4e2): who it is to, what a name
 * finds, and what Send does, driven as a member drives it. The rules for
 * who is offered and what matches are `@repo/hooks/dm-search`'s own spec;
 * this mirrors web's `new-message-pane.spec.tsx`, words from the shared
 * constants.
 */
describe("a new message on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  const router = vi.mocked(useRouter)();

  beforeEach(() => {
    vi.clearAllMocks();
    state.viewerId = "me";
    state.channels = [
      DM_U1,
      GROUP,
      { id: "general", name: "general", type: "TEXT", member_ids: [] },
    ];
    state.roster = {
      data: Object.entries(NAMES).map(([user_id, display_name]) => ({
        user_id,
        display_name,
      })),
      isError: false,
      isFetching: false,
      fetchStatus: "idle",
    };
    state.refetchRoster = vi.fn();
    state.blockStatus = "ready";
    state.blocked = new Set();
    state.offline = false;
    state.startDm = vi.fn(async () => ({ id: "made-dm" }));
    state.startGroup = vi.fn(async () => ({ id: "made-group" }));
    state.toasts = [];
    keepNewMessageDraft("me", "chapter", { to: [], text: "" });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <NewMessageScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const hosts = (type: string) =>
    tree!.root.findAll((node) => (node.type as unknown) === type);
  const to = () =>
    hosts("TextInput").find(
      (node) => node.props.accessibilityLabel === NEW_MESSAGE_WORDS.to,
    )!;
  const box = () =>
    hosts("TextInput").find(
      (node) => node.props.accessibilityLabel !== NEW_MESSAGE_WORDS.to,
    )!;
  const sendButton = () =>
    hosts("Pressable").find(
      (node) => node.props.accessibilityLabel === COMPOSER_WORDS.send,
    )!;
  /** The rows under the field, by what a screen reader hears. */
  const rows = () =>
    hosts("Pressable")
      .filter(
        (node) =>
          node.props.accessibilityRole === "button" &&
          node.props.accessibilityLabel !== COMPOSER_WORDS.send &&
          typeof node.props.accessibilityLabel === "string" &&
          !node.props.accessibilityLabel.startsWith("Remove ") &&
          !node.props.accessibilityLabel.startsWith("Back"),
      )
      .map((node) => node.props.accessibilityLabel as string);
  const press = async (label: string) => {
    const node = hosts("Pressable").find(
      (each) =>
        typeof each.props.accessibilityLabel === "string" &&
        each.props.accessibilityLabel.startsWith(label),
    );
    if (!node) throw new Error(`No button "${label}"`);
    await act(async () => node.props.onPress());
  };
  const type = async (name: string) => {
    await act(async () => to().props.onChangeText(name));
  };
  const write = async (words: string) => {
    await act(async () => box().props.onChangeText(words));
  };
  const chips = () =>
    hosts("Pressable")
      .map((node) => node.props.accessibilityLabel as unknown)
      .filter(
        (label): label is string =>
          typeof label === "string" && label.startsWith("Remove "),
      );

  describe("who it is to", () => {
    it("opens on the field, with everyone who may be messaged by name", async () => {
      await draw();
      expect(screenText(tree!)).toContain(NEW_MESSAGE_TITLE);
      expect(to().props.autoFocus).toBe(true);
      expect(to().props.placeholder).toBe(NEW_MESSAGE_WORDS.toPlaceholder);
      // Never yourself; the others by name.
      expect(rows()).toEqual([
        "Ava Stone",
        "Jordan Ellis",
        "Maya Chen",
        "Noah Park",
      ]);
      expect(screenText(tree!)).toContain(NEW_MESSAGE_WORDS.people);
    });

    it("draws a person's title under their name, and the name alone without one (#7220)", async () => {
      state.roster.data = Object.entries(NAMES).map(
        ([user_id, display_name]) => ({
          user_id,
          display_name,
          // Ava has a title, Maya's is null, and the rest come from a roster
          // kept from before the field existed.
          ...(display_name === "Ava Stone" ? { title: "Events Chair" } : {}),
          ...(display_name === "Maya Chen" ? { title: null } : {}),
        }),
      );
      await draw();
      expect(rows()).toEqual([
        "Ava Stone, Events Chair",
        "Jordan Ellis",
        "Maya Chen",
        "Noah Park",
      ]);
    });

    it("finds the conversation you already have first, then the people", async () => {
      await draw();
      await type("jordan");
      // The one-to-one, then the group that holds them, then the person.
      expect(rows()).toEqual([
        "Jordan Ellis, Rides at six",
        expect.stringContaining("Jordan Ellis, Ava Stone, Noah Park"),
        "Jordan Ellis",
      ]);
      const text = screenText(tree!);
      expect(text.indexOf(NEW_MESSAGE_WORDS.haveAlready)).toBeLessThan(
        text.indexOf(NEW_MESSAGE_WORDS.people),
      );
    });

    it("opens a conversation that is picked in this screen's place, and writes nothing", async () => {
      await draw();
      await type("jordan");
      await press("Jordan Ellis, Rides at six");
      expect(router.replace).toHaveBeenCalledWith(channelPath("dm-u1"));
      expect(takeFirstMessage("dm-u1")).toBeNull();
      expect(state.startDm).not.toHaveBeenCalled();
    });

    it("picks people into the field, and takes one back by its X or Backspace", async () => {
      await draw();
      await type("ava");
      await press("Ava Stone");
      expect(chips()).toEqual([NEW_MESSAGE_WORDS.remove("Ava Stone")]);
      // The name typed is spent, and she is no longer offered.
      expect(to().props.value).toBe("");
      expect(to().props.placeholder).toBeUndefined();
      expect(rows()).not.toContain("Ava Stone");

      await press("Noah Park");
      expect(chips()).toHaveLength(2);
      await act(async () =>
        to().props.onKeyPress({ nativeEvent: { key: "Backspace" } }),
      );
      expect(chips()).toEqual([NEW_MESSAGE_WORDS.remove("Ava Stone")]);
      await press(NEW_MESSAGE_WORDS.remove("Ava Stone"));
      expect(chips()).toEqual([]);
    });

    it("takes the first thing a name found on the keyboard's return", async () => {
      await draw();
      // A conversation you have comes before the person.
      await type("jordan");
      await act(async () => to().props.onSubmitEditing());
      expect(router.replace).toHaveBeenCalledWith(channelPath("dm-u1"));
      expect(chips()).toEqual([]);

      await type("maya");
      await act(async () => to().props.onSubmitEditing());
      expect(chips()).toEqual([NEW_MESSAGE_WORDS.remove("Maya Chen")]);
    });

    it("takes nobody on return while no name is typed", async () => {
      await draw();
      await act(async () => to().props.onSubmitEditing());
      expect(chips()).toEqual([]);
      expect(router.replace).not.toHaveBeenCalled();
    });

    it("says how many a name found to a screen reader", async () => {
      await draw();
      await type("maya");
      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
        NEW_MESSAGE_WORDS.resultCount(1),
      );
    });

    it("shows it is loading while the members are on their way", async () => {
      state.roster = {
        data: undefined,
        isError: false,
        isFetching: true,
        fetchStatus: "fetching",
      };
      await draw();
      expect(
        tree!.root.findAll(
          (node) => node.props.accessibilityLabel === NEW_MESSAGE_WORDS.loading,
        ).length,
      ).toBeGreaterThan(0);
    });

    it("says To is full at the most a group may hold", async () => {
      const many = Array.from(
        { length: NEW_MESSAGE_MAX_PEOPLE },
        (_, i) => `p${i}`,
      );
      state.roster.data = many.map((user_id) => ({
        user_id,
        display_name: `Person ${user_id}`,
      }));
      keepNewMessageDraft("me", "chapter", { to: many, text: "" });
      await draw();
      expect(screenText(tree!)).toContain(NEW_MESSAGE_WORDS.full);
    });

    it("says nobody matches in one line", async () => {
      await draw();
      await type("zzz");
      expect(rows()).toEqual([]);
      expect(screenText(tree!)).toContain(dmSearchNoMatches("zzz"));
    });

    it("offers nobody until the block list is read, and says so", async () => {
      state.blockStatus = "pending";
      await draw();
      expect(rows()).toEqual([]);
      expect(screenText(tree!)).toContain(DM_SEARCH_CHECKING_BLOCK_LIST);
      // Nobody is listed yet, which isn't nobody matching.
      const announce = vi.mocked(AccessibilityInfo.announceForAccessibility);
      announce.mockClear();
      await type("zzz");
      expect(screenText(tree!)).not.toContain(dmSearchNoMatches("zzz"));
      expect(announce).not.toHaveBeenCalledWith(dmSearchNoMatches("zzz"));
    });

    it("never offers a member you blocked", async () => {
      state.blocked = new Set(["u2"]);
      await draw();
      expect(rows()).not.toContain("Ava Stone");
      expect(rows()).toContain("Jordan Ellis");
    });

    it("says the members didn't load, with a way to try again", async () => {
      state.roster = {
        data: undefined,
        isError: true,
        isFetching: false,
        fetchStatus: "idle",
      };
      await draw();
      expect(screenText(tree!)).toContain(NEW_MESSAGE_MEMBERS_FAILED);
      await press(CHANNEL_VIEW_WORDS.tryAgain);
      expect(state.refetchRoster).toHaveBeenCalledTimes(1);
    });
  });

  describe("sending it", () => {
    it("holds Send until someone is picked, and says so on a press", async () => {
      await draw();
      expect(box().props.accessibilityLabel).toBe(
        NEW_MESSAGE_WORDS.placeholder,
      );
      await write("Rides at six?");
      expect(sendButton().props.accessibilityState.disabled).toBe(true);
      // Grey, but it still takes the press that says why.
      expect(sendButton().props.disabled).toBeFalsy();
      expect(screenText(tree!)).not.toContain(NEW_MESSAGE_WORDS.needsSomeone);
      await press(COMPOSER_WORDS.send);
      expect(screenText(tree!)).toContain(NEW_MESSAGE_WORDS.needsSomeone);
      expect(state.startDm).not.toHaveBeenCalled();
      // Met: the line goes, and the box names who it is to.
      await press("Ava Stone");
      expect(screenText(tree!)).not.toContain(NEW_MESSAGE_WORDS.needsSomeone);
      expect(box().props.accessibilityLabel).toBe(
        COMPOSER_WORDS.personPlaceholder("Ava Stone"),
      );
    });

    it("starts a direct conversation with one person and hands its words over", async () => {
      await draw();
      await press("Ava Stone");
      await write("Rides at six?");
      await press(COMPOSER_WORDS.send);
      expect(state.startDm).toHaveBeenCalledWith({ member_id: "u2" });
      expect(state.startGroup).not.toHaveBeenCalled();
      expect(router.replace).toHaveBeenCalledWith(channelPath("made-dm"));
      // Still the kept draft until the conversation has queued the words.
      expect(hasNewMessageDraft("me", "chapter")).toBe(true);
      const first = takeFirstMessage("made-dm");
      expect(first?.text).toBe("Rides at six?");
      expect(hasNewMessageDraft("me", "chapter")).toBe(true);
      first?.sent();
      expect(hasNewMessageDraft("me", "chapter")).toBe(false);
    });

    it("starts a group with several", async () => {
      await draw();
      await press("Ava Stone");
      await press("Maya Chen");
      await write("Dinner?");
      await press(COMPOSER_WORDS.send);
      expect(state.startGroup).toHaveBeenCalledWith({
        member_ids: ["u2", "u4"],
      });
      expect(state.startDm).not.toHaveBeenCalled();
      expect(router.replace).toHaveBeenCalledWith(channelPath("made-group"));
      expect(takeFirstMessage("made-group")?.text).toBe("Dinner?");
    });

    it("writes into the conversation these people already have, never a second one", async () => {
      await draw();
      await press("Jordan Ellis");
      await press("Ava Stone");
      await press("Noah Park");
      await write("Same group");
      await press(COMPOSER_WORDS.send);
      expect(state.startGroup).not.toHaveBeenCalled();
      expect(state.startDm).not.toHaveBeenCalled();
      expect(router.replace).toHaveBeenCalledWith(channelPath("group"));
      expect(takeFirstMessage("group")?.text).toBe("Same group");
    });

    it("holds the box, words and all, while the conversation starts", async () => {
      let answer: (value: { id: string }) => void = () => undefined;
      state.startDm = vi.fn(
        () => new Promise<{ id: string }>((resolve) => (answer = resolve)),
      );
      await draw();
      await press("Ava Stone");
      await write("Rides at six?");
      await press(COMPOSER_WORDS.send);
      expect(box().props.value).toBe("Rides at six?");
      expect(box().props.editable).toBe(false);
      expect(sendButton().props.disabled).toBe(true);
      expect(state.startDm).toHaveBeenCalledTimes(1);
      expect(router.replace).not.toHaveBeenCalled();
      await act(async () => answer({ id: "made-dm" }));
      expect(router.replace).toHaveBeenCalledWith(channelPath("made-dm"));
      takeFirstMessage("made-dm");
    });

    it("starts one conversation for two presses landing in the same moment", async () => {
      await draw();
      await press("Ava Stone");
      await press("Maya Chen");
      await write("Dinner?");
      // Both land before the screen draws again, so neither sees it busy.
      const onPress = sendButton().props.onPress as () => void;
      await act(async () => {
        onPress();
        onPress();
      });
      expect(state.startGroup).toHaveBeenCalledTimes(1);
      takeFirstMessage("made-group");
    });

    it("hands its words only to the member who wrote them", async () => {
      await draw();
      await press("Ava Stone");
      await write("Rides at six?");
      await press(COMPOSER_WORDS.send);
      expect(takeFirstMessage("made-dm", "someone-else")).toBeNull();
    });

    it("sends nothing and moves nobody when it was closed while starting", async () => {
      let answer: (value: { id: string }) => void = () => undefined;
      state.startDm = vi.fn(
        () => new Promise<{ id: string }>((resolve) => (answer = resolve)),
      );
      await draw();
      await press("Ava Stone");
      await write("Rides at six?");
      await press(COMPOSER_WORDS.send);
      act(() => tree?.unmount());
      tree = undefined;
      await act(async () => answer({ id: "made-dm" }));
      expect(router.replace).not.toHaveBeenCalled();
      expect(takeFirstMessage("made-dm")).toBeNull();
      // The draft is still under the pencil.
      expect(readNewMessageDraft("me", "chapter")).toEqual({
        to: ["u2"],
        text: "Rides at six?",
      });
    });

    it("keeps the words in the box when the conversation couldn't be started", async () => {
      state.startDm = vi.fn(async () => {
        throw new Error("boom");
      });
      await draw();
      await press("Ava Stone");
      await write("Rides at six?");
      await press(COMPOSER_WORDS.send);
      expect(state.toasts).toEqual([
        expect.stringContaining(NEW_MESSAGE_WORDS.startFailed),
      ]);
      expect(router.replace).not.toHaveBeenCalled();
      expect(box().props.value).toBe("Rides at six?");
      expect(box().props.editable).toBe(true);
      expect(chips()).toEqual([NEW_MESSAGE_WORDS.remove("Ava Stone")]);
    });

    it("can't start one offline, and says why", async () => {
      state.offline = true;
      await draw();
      await press("Ava Stone");
      await write("Rides at six?");
      expect(screenText(tree!)).toContain(NEW_MESSAGE_WORDS.offline);
      expect(sendButton().props.disabled).toBe(true);
    });
  });

  describe("left unsent", () => {
    it("comes back as it was left", async () => {
      await draw();
      await press("Ava Stone");
      await write("Rides at six?");
      act(() => tree?.unmount());
      tree = undefined;
      expect(hasNewMessageDraft("me", "chapter")).toBe(true);

      await draw();
      expect(chips()).toEqual([NEW_MESSAGE_WORDS.remove("Ava Stone")]);
      expect(box().props.value).toBe("Rides at six?");
    });

    it("comes back once who is signed in is known, and keeps nothing under nobody", async () => {
      keepNewMessageDraft("me", "chapter", { to: ["u2"], text: "Hi" });
      state.viewerId = null;
      await draw();
      expect(chips()).toEqual([]);
      expect(hasNewMessageDraft(null, "chapter")).toBe(false);
      await write("Typed early");
      expect(hasNewMessageDraft(null, "chapter")).toBe(false);
      act(() => tree?.unmount());

      await draw();
      state.viewerId = "me";
      await act(async () => {
        tree!.update(
          <FrappUi>
            <NewMessageScreen />
          </FrappUi>,
        );
      });
      expect(chips()).toEqual([NEW_MESSAGE_WORDS.remove("Ava Stone")]);
      expect(box().props.value).toBe("Hi");
    });

    it("drops someone kept who can't be messaged anymore", async () => {
      keepNewMessageDraft("me", "chapter", { to: ["u2", "u4"], text: "Hi" });
      state.blocked = new Set(["u2"]);
      await draw();
      expect(chips()).toEqual([NEW_MESSAGE_WORDS.remove("Maya Chen")]);
    });
  });
});
