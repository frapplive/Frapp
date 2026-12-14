import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A channel's details on their own phone screen (#7899 row 15), pushed from
 * the channel's title, its row's long press and Settings › Chat ›
 * Channels: web's Details pane (`apps/web/frapp/chat/details-pane.tsx`) as
 * a screen. What the details say is `channel-details.spec.tsx`'s, so here
 * they are stood in for.
 */
const state = vi.hoisted(() => ({
  permissions: [] as string[],
  members: [] as { user_id: string }[] | undefined,
  channels: [{ id: "c1", name: "general", type: "TEXT" }] as unknown[],
  nav: vi.fn(),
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
  ChannelDetails: (props: (typeof state.details)[number]) => {
    state.details.push(props);
    return "channel details";
  },
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => state.nav,
}));
vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  return {
    ...actual,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useViewerUserId: () => "me",
    useChannelMembers: () => ({ data: state.members }),
    useChannels: () => ({
      data: state.channels,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    }),
  };
});

import { SIDE_PANE_WORDS } from "@repo/validation";
import { ChannelDetailsScreen } from "@/frapp/chat/channel-details-screen";
import { channelDetailsPath, membersPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

describe("a channel's details screen on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.permissions = [];
    state.members = [{ user_id: "a" }, { user_id: "b" }];
    state.nav = vi.fn();
    state.details = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ChannelDetailsScreen channelId="c1" />
        </FrappUi>,
      );
    });
    return tree!;
  };

  it("has its own address, not Members' (#7899 row 15)", () => {
    expect(channelDetailsPath("c1")).toBe("/x/channel-details?channel=c1");
    expect(channelDetailsPath("c1")).not.toBe(membersPath("c1"));
  });

  it("is titled with its channel, its details first, then a Members row that opens them", async () => {
    await draw();
    const lines = screenText(tree!).split("\n");
    expect(lines[0]).toBe("# general");
    const drawn = JSON.stringify(tree!.toJSON());
    expect(drawn.indexOf("channel details")).toBeGreaterThan(-1);
    expect(drawn.indexOf("channel details")).toBeLessThan(
      drawn.indexOf(SIDE_PANE_WORDS.members),
    );
    expect(lines).toContain("2");
    const row = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "button" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith(SIDE_PANE_WORDS.members),
    );
    await act(async () => row.props.onPress());
    expect(state.nav).toHaveBeenCalledWith(membersPath("c1"));
  });

  it("tells the details whether the member manages channels", async () => {
    state.permissions = ["channels:manage"];
    await draw();
    expect(state.details.at(-1)).toMatchObject({
      channel: { id: "c1" },
      canManage: true,
      canLockDisplay: true,
      canSetBackground: true,
    });
  });

  it("offers neither changes, Always formal nor Background to a member who doesn't manage channels", async () => {
    await draw();
    expect(state.details.at(-1)).toMatchObject({
      canManage: false,
      canLockDisplay: false,
      canSetBackground: false,
    });
  });
});
