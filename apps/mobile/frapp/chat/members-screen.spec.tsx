import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A channel's members on the phone (#6979), pushed over its details
 * (#7899): web's `MembersPane` (`apps/web/frapp/chat/members-pane.spec.tsx`)
 * as a screen. The grouping itself is `groupChannelMembersByTier`, specified
 * where it lives; these pin what the screen draws from it, in web's words.
 * The details are their own screen now (`channel-details-screen.spec.tsx`).
 */
type Member = {
  user_id: string;
  role_rank: number | null;
  title: string | null;
  tier_id: string | null;
  tier_name: string | null;
  tier_rank: number | null;
};
const state = vi.hoisted(() => ({
  members: [] as Member[] | undefined,
  isError: false,
  refetch: vi.fn(),
  channels: [] as unknown[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const members = await vi.importActual<
    typeof import("@repo/hooks/channel-members")
  >("@repo/hooks/channel-members");
  const groups = await vi.importActual<
    typeof import("@repo/hooks/use-channel-member-groups")
  >("@repo/hooks/use-channel-member-groups");
  const { betweenChaptersHooks } = await import("@/test/between-chapters");
  const people = await import("@repo/hooks/use-members");
  return {
    ...names,
    ...members,
    ...groups,
    useMemberDisplayNames: people.useMemberDisplayNames,
    ...(await betweenChaptersHooks({
      useChannels: () => ({
        data: state.channels,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
      }),
    })),
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useViewerUserId: () => "me",
  };
});
// The shared grouping hook reads these two from their own modules.
vi.mock("@repo/hooks/use-chat", () => ({
  useChannelMembers: () => ({
    data: state.members,
    isError: state.isError,
    isFetching: false,
    error: state.isError ? new Error("down") : null,
    refetch: state.refetch,
  }),
}));
vi.mock("@repo/hooks/use-members", () => ({
  // Only Ana is in the member's own chapter.
  useChapterRoster: () => ({ data: [{ user_id: "ana" }] }),
  useMemberDisplayNames: () => ({
    byId: Object.fromEntries(
      (state.members ?? []).map((m) => [m.user_id, `Name ${m.user_id}`]),
    ),
    avatarFor: () => null,
    avatarTintFor: () => null,
    roleColorFor: (id: string) => (id === "a" ? "#E5484D" : null),
  }),
}));

import { useRouter } from "expo-router";
import {
  CHANNEL_VIEW_WORDS,
  CONVERSATION_MENU_WORDS,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { space } from "@repo/theme/phone";
import { MembersScreen } from "@/frapp/chat/members-screen";
import { otherPersonPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import {
  PRESENCE_NOT_READY,
  setChapterPresence,
} from "@/lib/presence/presence-store";
import { screenText } from "@/test/screen-text";
import { flatStyle } from "@/test/flat-style";
import { peopleAround } from "@/test/between-chapters";
import {
  sharedConversationFixture,
  sharedGroupFixture,
  sharedPersonFixture,
} from "@repo/hooks/shared-conversation-fixtures";

function member(id: string, officer: boolean): Member {
  return officer
    ? {
        user_id: id,
        role_rank: 1,
        title: "President",
        tier_id: "t1",
        tier_name: "Exec board",
        tier_rank: 1,
      }
    : {
        user_id: id,
        role_rank: null,
        title: null,
        tier_id: null,
        tier_name: null,
        tier_rank: null,
      };
}

describe("a channel's members on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.members = [];
    state.isError = false;
    state.channels = [{ id: "c1", name: "general", type: "TEXT" }];
    setChapterPresence(PRESENCE_NOT_READY);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    setChapterPresence(PRESENCE_NOT_READY);
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MembersScreen channelId="c1" />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const labelled = (label: string) =>
    tree!.root.findAll((node) => node.props.accessibilityLabel === label);
  /** How many headings are in each block of the page, the gap between them. */
  const blocks = () => {
    const [page] = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "View" &&
        flatStyle(node.props.style).gap === space[5],
    );
    return page?.children.map(
      (block) =>
        (block as ReactTestInstance).findAll(
          ({ type, props }) =>
            typeof type === "string" &&
            (props.accessibilityRole === "header" ||
              props.testID === "skeleton.heading"),
        ).length,
    );
  };
  const field = () =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        typeof node.props.placeholder === "string",
    );

  it("is titled Members, with the way back to the channel's details (#7899)", async () => {
    state.members = [member("a", true), member("b", false)];
    await draw();
    const lines = screenText(tree!).split("\n");
    expect(lines[0]).toBe(SIDE_PANE_WORDS.members);
    expect(labelled("Back to # general").length).toBeGreaterThan(0);
    // No channel details here: they are their own screen.
    expect(lines).not.toContain(SIDE_PANE_WORDS.notifications);
  });

  it("is titled People for a group of the chapter's own, as its menu says", async () => {
    state.channels = [
      { id: "c1", name: "Formal crew", type: "GROUP_DM", member_ids: ["a"] },
    ];
    state.members = [member("a", false)];
    await draw();
    expect(screenText(tree!).split("\n")[0]).toBe(
      CONVERSATION_MENU_WORDS.people,
    );
  });

  describe("between chapters", () => {
    const between = async (
      channel: Parameters<typeof sharedConversationFixture>[1] = {},
      get = async (): Promise<{ data?: unknown; error?: unknown }> => ({
        data: {
          chapters: [
            { id: "a", name: "Alpha Test", mark_text: "ΑΤ", color: "#1F4E79" },
            { id: "b", name: "Beta Test", mark_text: "ΒΤ", color: "#6C2D7E" },
            { id: "ifc", name: "State IFC", mark_text: null, color: "#1F4E79" },
          ],
          people: [
            sharedPersonFixture("ana", { name: "Ana Reyes", chapter_id: "a" }),
            sharedPersonFixture("kai", { name: "Kai Brooks", chapter_id: "b" }),
            sharedPersonFixture("cal", {
              name: "Cal Dunn",
              chapter_id: "ifc",
              council: true,
              title: "VP Judicial",
            }),
            sharedPersonFixture("lee", { name: "Lee Park", here: false }),
          ],
        },
      }),
    ) => {
      await listed(
        {
          ...sharedConversationFixture("c1", channel),
          council: { id: "ifc", name: "State IFC" },
        },
        get,
      );
    };
    const listed = async (
      row: object,
      get: Parameters<typeof peopleAround>[0],
    ) => {
      state.channels = [row];
      const Around = await peopleAround(get);
      await act(async () => {
        tree = create(
          <Around>
            <FrappUi>
              <MembersScreen channelId="c1" />
            </FrappUi>
          </Around>,
        );
      });
      await act(() => new Promise((answered) => setTimeout(answered)));
    };

    it("lists the council, then the chapters' officers, by chapter mark and name", async () => {
      await between();
      const lines = screenText(tree!).split("\n");
      expect(lines.slice(lines.indexOf("Council"), -1)).toEqual([
        "Council",
        "1",
        "CD",
        "SI",
        "Cal Dunn",
        "VP Judicial",
        "Presidents",
        "2",
        "AR",
        "ΑΤ",
        "Ana Reyes",
        "Alpha Test",
        "KB",
        "ΒΤ",
        "Kai Brooks",
        "Beta Test",
      ]);
      expect(blocks()).toEqual([1, 1]);
    });

    it("opens a member's page, or the card of someone at another chapter", async () => {
      await between();
      const pressed = (name: string) =>
        tree!.root.findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            String(node.props.accessibilityLabel).startsWith(name),
        );
      expect(pressed("Ana Reyes")).toHaveLength(1);
      const { push } = vi.mocked(useRouter)();
      await act(async () => pressed("Ana Reyes")[0]!.props.onPress());
      expect(push).toHaveBeenCalledWith("/member?member=ana");
      act(() => tree!.unmount());
      await between();
      await act(async () => pressed("Kai Brooks")[0]!.props.onPress());
      expect(push).toHaveBeenLastCalledWith(
        otherPersonPath("kai", "b", { openIn: "c1" }),
      );
    });

    it("opens nobody at another chapter from a council's announcements", async () => {
      await between({ type: "COUNCIL_ANNOUNCEMENTS", job: null });
      expect(
        tree!.root.findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            String(node.props.accessibilityLabel).startsWith("Kai Brooks"),
        ),
      ).toEqual([]);
    });

    describe("in a group", () => {
      const ROW = {
        ...sharedGroupFixture("c1"),
        name: "",
        member_ids: ["kai", "reid"],
      };
      const PEOPLE = {
        chapters: ROW.chapters,
        people: [
          sharedPersonFixture("kai", {
            name: "Kai Reyes",
            chapter_id: "delta",
          }),
          sharedPersonFixture("reid", { name: "Reid Miller", title: null }),
          sharedPersonFixture("me", { name: "Sam Rivera", title: "Treasurer" }),
          sharedPersonFixture("lee", { name: "Lee Park", here: false }),
        ],
      };
      const bones = () =>
        tree!.root
          .findAll(
            (node) =>
              typeof node.type === "string" &&
              /^skeleton\.(heading|row)$/.test(String(node.props.testID)),
          )
          .map((node) => String(node.props.testID).split(".")[1]);

      it("lists people by chapter, the member's own first", async () => {
        await listed(ROW, async () => ({ data: PEOPLE }));
        const lines = screenText(tree!).split("\n");
        expect(lines[0]).toBe(CONVERSATION_MENU_WORDS.people);
        expect(
          labelled("Back to Kai Reyes, Reid Miller").length,
        ).toBeGreaterThan(0);
        expect(lines.slice(lines.indexOf("Alpha Test"), -1)).toEqual([
          "Alpha Test",
          "2",
          "RM",
          expect.any(String),
          "Reid Miller",
          "SR",
          expect.any(String),
          "Sam Rivera",
          "Treasurer",
          "Delta Nu Rho",
          "1",
          "KR",
          "ΔΝΡ",
          "Kai Reyes",
          "President",
        ]);
        expect(blocks()).toEqual([1, 1]);
      });

      it("holds a row for each while they are read", async () => {
        await listed(ROW, () => new Promise(() => undefined));
        expect(bones()).toEqual(["heading", "row", "row", "heading", "row"]);
        expect(blocks()).toEqual([1, 1]);
      });

      it("opens the card of someone at another chapter", async () => {
        await listed(ROW, async () => ({ data: PEOPLE }));
        const row = tree!.root.find(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            String(node.props.accessibilityLabel).startsWith("Kai Reyes"),
        );
        await act(async () => row.props.onPress());
        expect(vi.mocked(useRouter)().push).toHaveBeenLastCalledWith(
          otherPersonPath("kai", "delta", { openIn: "c1" }),
        );
      });
    });

    it("says it couldn't load them, with a way to try again", async () => {
      const get = vi.fn(async () => ({ error: { message: "down" } }));
      await between({}, get);
      expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.membersFailed);
    });
  });

  it("draws an officer's title in their role's colour (Paul, 2026-12-17)", async () => {
    state.members = [member("a", true)];
    await draw();
    const title = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.props.children === "President",
    );
    expect(flatStyle(title.props.style).color).toBe("#E5484D");
  });

  it("opens a reader's page from their row", async () => {
    state.members = [member("a", true)];
    await draw();
    const row = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "button" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Name a"),
    );
    await act(async () => row.props.onPress());
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/member?member=a",
    );
  });

  it("opens your own row on your Profile tab (#7546)", async () => {
    state.members = [member("me", true)];
    await draw();
    const row = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "button" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Name me"),
    );
    await act(async () => row.props.onPress());
    expect(vi.mocked(useRouter)().dismissTo).toHaveBeenCalledWith("/profile");
    expect(vi.mocked(useRouter)().push).not.toHaveBeenCalled();
  });

  it("groups readers by tier with their count, and an officer's title under their name", async () => {
    state.members = [member("a", true), member("b", false)];
    await draw();
    const lines = screenText(tree!).split("\n");
    const exec = lines.indexOf("Exec board");
    expect(exec).toBeGreaterThanOrEqual(0);
    expect(lines.slice(exec)).toEqual(
      expect.arrayContaining(["Name a", "President", "Name b"]),
    );
    expect(lines.indexOf("Name a")).toBeLessThan(lines.indexOf("Name b"));
    expect(blocks()).toEqual([1, 1]);
    // Two readers fit on screen: no search field.
    expect(field()).toHaveLength(0);
  });

  it("offers a search past twelve readers, and says when no one matches", async () => {
    state.members = Array.from({ length: 13 }, (_, index) =>
      member(`m${index}`, false),
    );
    await draw();
    const [input] = field();
    expect(input!.props.placeholder).toBe(SIDE_PANE_WORDS.searchMembers(13));
    await act(async () => input!.props.onChangeText("zzz"));
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.noMemberMatch);
  });

  it("fades an away member's face and says the word, never before presence loads", async () => {
    state.members = [member("a", true), member("b", false)];
    await draw();
    // Presence hasn't loaded: nobody is away.
    expect(labelled("Name b")).not.toHaveLength(0);
    expect(labelled("Name b, Idle")).toHaveLength(0);
    act(() =>
      setChapterPresence({
        isReady: true,
        statusOf: (id) => (id === "b" ? "idle" : "online"),
        lineOf: () => null,
      }),
    );
    expect(labelled("Name b, Idle")).not.toHaveLength(0);
    expect(labelled("Name a, Idle")).toHaveLength(0);
  });

  it("draws the list's shape while it loads", async () => {
    state.members = undefined;
    await draw();
    expect(labelled(SIDE_PANE_WORDS.membersLoading)).not.toHaveLength(0);
    expect(blocks()).toEqual([1, 1]);
  });

  it("says the members didn't load, with a way to try again", async () => {
    state.members = undefined;
    state.isError = true;
    await draw();
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.membersFailed);
    expect(screenText(tree!)).not.toContain(CHANNEL_VIEW_WORDS.gone);
  });
});
