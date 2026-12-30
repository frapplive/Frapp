import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  ordered: [] as { id: string; name: string; type: string }[],
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  unreadOnly: false,
}));

const memberDisplayNames = vi.hoisted(() => () => ({
  nameFor: () => null,
  avatarFor: () => null,
  avatarTintFor: () => null,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const badge = await vi.importActual<
    typeof import("@repo/hooks/channel-badge")
  >("@repo/hooks/channel-badge");
  const sidebar = await vi.importActual<
    typeof import("@repo/hooks/channel-sidebar")
  >("@repo/hooks/channel-sidebar");
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const hide = await vi.importActual<
    typeof import("@repo/hooks/hide-conversation")
  >("@repo/hooks/hide-conversation");
  return {
    ...badge,
    ...hide,
    ...sidebar,
    ...names,
    useChapterAccent: () => null,
    useViewerUserId: () => "me",
    useAllUnread: () => ({ data: state.unread, isError: false }),
    useSidebarPreferences: () => ({
      filters: { unreadOnly: state.unreadOnly, hideMuted: false },
    }),
    useMemberDisplayNames: memberDisplayNames,
  };
});
// What `useConversationFace` reads, mocked where each one lives.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMemberDisplayNames: memberDisplayNames,
}));
// Which conversations there are, their order and a hold's rows are Messages'
// own (`messages-list.spec.tsx`).
vi.mock("./messages-list", () => ({
  useListedConversations: () => ({
    ordered: state.ordered,
    titleOf: (channel: { name: string }) => channel.name,
    previewOf: (channel: { id: string }) => `Last line in ${channel.id}`,
    query: { data: state.ordered },
  }),
  useConversationMenus: () => ({ entriesFor: () => [], node: null }),
}));

import {
  directFixture,
  sharedGroupFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import { screenText } from "@/test/screen-text";
import { Face } from "@repo/ui/phone/face";
import { FrappUi } from "../ui/provider";
import { PeopleStrip } from "./people-strip";

const person = (id: string, name: string) => ({
  id,
  name,
  type: "DM",
  member_ids: ["me", `u-${id}`],
});

describe("the people atop Chat (#9142)", () => {
  let tree: ReactTestRenderer | undefined;
  const onOpen = vi.fn();
  beforeEach(() => {
    onOpen.mockClear();
    state.ordered = [person("a", "Ava Stone"), person("b", "Jordan Ellis")];
    state.unread = [];
    state.unreadOnly = false;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = () =>
    act(() => {
      tree = create(
        <FrappUi>
          <PeopleStrip onOpen={onOpen} />
        </FrappUi>,
      );
    });
  const people = () =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "button",
    );

  it("says each by first name, in Messages' order, and opens one", () => {
    draw();
    expect(people().map((node) => node.props.accessibilityLabel)).toEqual([
      "Ava Stone",
      "Jordan Ellis",
    ]);
    expect(screenText(tree!)).toContain("Jordan");
    expect(screenText(tree!)).not.toContain("Ellis");
    act(() => people()[1]!.props.onPress());
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("draws someone at another chapter by first name, with their letters", () => {
    state.ordered = [{ ...directFixture("sdm"), name: "Kai Reyes" }];
    draw();
    expect(screenText(tree!).split("\n")).toEqual(
      expect.arrayContaining(["Kai", "ΔΝΡ"]),
    );
    expect(people()[0]!.props.accessibilityLabel).toBe(
      "Kai Reyes, Delta Nu Rho",
    );
  });

  it("draws two of a group between chapters, by the names they go by there", () => {
    state.ordered = [{ ...sharedGroupFixture("g1"), name: "Mixer plan" }];
    draw();
    const faces = tree!.root.findAllByType(Face);
    expect(faces.map(({ props }) => props.name)).toEqual([
      "Kai Reyes",
      "Reid Miller",
    ]);
    expect(screenText(tree!)).toContain("Mixer plan");
    expect(people()[0]!.props.accessibilityLabel).toBe("Mixer plan");
  });

  it("lets only the first with something new say it", () => {
    state.unread = ["a", "b"].map((channel_id) => ({
      channel_id,
      unread_count: 1,
      mention_count: 0,
    }));
    draw();
    expect(screenText(tree!)).toContain("Last line in a");
    expect(screenText(tree!)).not.toContain("Last line in b");
    expect(people()[1]!.props.accessibilityLabel).toMatch(/1 unread/);
  });

  it("shows only those with something new while the list does", () => {
    state.unreadOnly = true;
    state.unread = [{ channel_id: "b", unread_count: 1, mention_count: 0 }];
    draw();
    expect(people()).toHaveLength(1);
    expect(people()[0]!.props.accessibilityLabel).toMatch(/^Jordan Ellis/);
  });

  it("isn't there with nobody to show", () => {
    state.ordered = [];
    draw();
    expect(screenText(tree!)).toBe("");
  });
});
