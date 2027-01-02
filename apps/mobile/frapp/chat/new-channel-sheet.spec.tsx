import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * New channel on the phone (#7899 row 12), case for case web's
 * `NewChannelDialog` (`apps/web/frapp/chat/new-channel-dialog.spec.tsx`).
 */
const state = vi.hoisted(() => ({
  create: vi.fn(),
  permissions: [] as string[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(vi.fn()),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => state.permissions,
  useViewerUserId: () => "u-me",
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useCreateChannel: () => ({ mutateAsync: state.create, isPending: false }),
  useChannelAccessOptions: (enabled: boolean) => ({
    data: enabled
      ? [{ entry: "tier:t1", kind: "tier", id: "t1", name: "Actives" }]
      : undefined,
  }),
}));
vi.mock("@repo/hooks/use-class-words", () => ({
  useClassWords: () => ({
    classTerm: "Pledge class",
    orderTerm: "Fraternal order",
  }),
}));
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [],
    memberCount: 0,
    nameOf: () => "",
    loading: false,
    failed: false,
  }),
  useWhoLooks: () => () => undefined,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useMembers: () => ({ data: [], isLoading: false }),
  useMemberDisplayNames: () => ({
    byId: new Map(),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import { CHAPTER_CHANNELS_WORDS as WORDS } from "@repo/hooks";
import { CHANNEL_SETTINGS_COPY } from "@repo/validation";
import { NewChannelSheet } from "@/frapp/chat/new-channel-sheet";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const CATEGORIES = [
  {
    id: "k1",
    name: "Committees",
    display_order: 0,
    who_can_see: ["tier:t1"],
    who_can_post: null,
  },
];

describe("New channel on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.create = vi.fn().mockResolvedValue({ id: "new" });
    state.permissions = ["channels:create"];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <NewChannelSheet
            open
            onClose={vi.fn()}
            categories={CATEGORIES}
            startCategoryId="k1"
          />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const input = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === label,
    );

  it("asks for a description, with no line restating what it does and no Private row", async () => {
    await draw();
    expect(input(CHANNEL_SETTINGS_COPY.description)).toBeTruthy();
    expect(screenText(tree!)).not.toMatch(/copies its category/);
    expect(screenText(tree!)).not.toContain("Private");
  });

  it("asks who can see and post only of whoever may manage channels", async () => {
    await draw();
    expect(screenText(tree!)).not.toContain("Permissions");
    expect(screenText(tree!)).not.toContain(CHANNEL_SETTINGS_COPY.canSee);
  });

  it("shows the category's lists to an officer, and sends them only once changed", async () => {
    state.permissions = ["channels:create", "channels:manage"];
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Permissions\nCan see");
    expect(text).toContain("Can post");
    expect(text).toContain("Actives");
    act(() => input(WORDS.channelName).props.onChangeText("study"));
    act(() =>
      input(CHANNEL_SETTINGS_COPY.description).props.onChangeText("Exam prep"),
    );
    await act(async () => input(WORDS.channelName).props.onSubmitEditing());
    expect(state.create).toHaveBeenCalledWith({
      name: "study",
      description: "Exam prep",
      type: "ROLE_GATED",
      category_id: "k1",
    });
  });
});
