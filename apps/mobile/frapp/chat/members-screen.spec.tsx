import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A channel's members on the phone (#6979), pushed over the channel: web's
 * `MembersPane` (`apps/web/frapp/chat/members-pane.spec.tsx`) as a screen.
 * The grouping itself is `groupChannelMembersByTier`, specified where it
 * lives; these pin what the screen draws from it, in web's words.
 *
 * The channel's details stand at its top (#7038); what they say is
 * `channel-details.spec.tsx`'s, so here they are stood in for.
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
  permissions: [] as string[],
  /** What the details were drawn with. */
  details: [] as {
    channel: { id: string };
    canManage: boolean;
    canLockDisplay?: boolean;
    canSetBackground?: boolean;
  }[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/chat/channel-details", () => ({
  ChannelDetails: (props: {
    channel: { id: string };
    canManage: boolean;
    canLockDisplay?: boolean;
    canSetBackground?: boolean;
  }) => {
    state.details.push(props);
    return "channel details";
  },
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
  // Who may set Always formal and a background: the real rules.
  const chat = await vi.importActual<typeof import("@repo/hooks/use-chat")>(
    "@repo/hooks/use-chat",
  );
  const backgrounds = await vi.importActual<
    typeof import("@repo/hooks/use-chat-background")
  >("@repo/hooks/use-chat-background");
  return {
    ...names,
    ...members,
    ...groups,
    canSetChannelDisplayLock: chat.canSetChannelDisplayLock,
    canSetChannelBackground: backgrounds.canSetChannelBackground,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useViewerUserId: () => "me",
    useChannels: () => ({
      data: [{ id: "c1", name: "general", type: "TEXT" }],
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }),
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
  useMemberDisplayNames: () => ({
    byId: Object.fromEntries(
      (state.members ?? []).map((m) => [m.user_id, `Name ${m.user_id}`]),
    ),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import { useRouter } from "expo-router";
import { CHANNEL_VIEW_WORDS, SIDE_PANE_WORDS } from "@repo/validation";
import { MembersScreen } from "@/frapp/chat/members-screen";
import { FrappUi } from "@/frapp/ui/provider";
import {
  PRESENCE_NOT_READY,
  setChapterPresence,
} from "@/lib/presence/presence-store";
import { screenText } from "@/test/screen-text";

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
    state.permissions = [];
    state.details = [];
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
  const field = () =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        typeof node.props.placeholder === "string",
    );

  it("is titled with its channel, with the way back to it, and Members is a section counting its readers", async () => {
    state.members = [member("a", true), member("b", false)];
    await draw();
    const lines = screenText(tree!).split("\n");
    expect(lines[0]).toBe("# general");
    expect(labelled("Back to # general").length).toBeGreaterThan(0);
    const section = lines.indexOf(SIDE_PANE_WORDS.members);
    expect(section).toBeGreaterThan(0);
    expect(lines[section + 1]).toBe("2");
  });

  it("opens on the channel's details, above its members (#7038)", async () => {
    state.members = [member("a", true)];
    await draw();
    expect(state.details.at(-1)).toMatchObject({
      channel: { id: "c1" },
      canManage: false,
    });
    const drawn = JSON.stringify(tree!.toJSON());
    expect(drawn.indexOf("channel details")).toBeGreaterThan(-1);
    expect(drawn.indexOf("channel details")).toBeLessThan(
      drawn.indexOf("Exec board"),
    );
  });

  it("opens a reader's page from their row (3D3)", async () => {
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
      "/x/member?member=a",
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
    expect(vi.mocked(useRouter)().dismissTo).toHaveBeenCalledWith("/x/profile");
    expect(vi.mocked(useRouter)().push).not.toHaveBeenCalled();
  });

  it("tells the details whether the member manages channels", async () => {
    state.permissions = ["channels:manage"];
    state.members = [member("a", true)];
    await draw();
    expect(state.details.at(-1)?.canManage).toBe(true);
    // And so may set the channel's Always formal and its background (#7590).
    expect(state.details.at(-1)?.canLockDisplay).toBe(true);
    expect(state.details.at(-1)?.canSetBackground).toBe(true);
  });

  it("offers neither Always formal nor Background to a member who doesn't manage channels", async () => {
    state.members = [member("a", true)];
    await draw();
    expect(state.details.at(-1)?.canLockDisplay).toBe(false);
    expect(state.details.at(-1)?.canSetBackground).toBe(false);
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
  });

  it("says the members didn't load, with a way to try again", async () => {
    state.members = undefined;
    state.isError = true;
    await draw();
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.membersFailed);
    expect(screenText(tree!)).not.toContain(CHANNEL_VIEW_WORDS.gone);
  });
});
