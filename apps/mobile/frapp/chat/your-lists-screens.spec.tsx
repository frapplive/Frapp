import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MORE_PANE_WORDS } from "@repo/validation";

/**
 * The member's own lists on the phone (#7871), web's `more-panes.tsx`: the
 * rows are `@repo/hooks/chat-lists`', so these pin what the screens draw
 * and where a press goes.
 */
const state = vi.hoisted(() => ({
  bookmarks: undefined as unknown[] | undefined,
  threads: undefined as unknown[] | undefined,
  links: undefined as unknown[] | undefined,
  nav: vi.fn(),
  unsave: vi.fn(),
  markDone: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => state.nav,
}));
vi.mock("@repo/hooks", () => {
  const read = (data: unknown) => ({
    data,
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  });
  return {
    useBookmarks: () => read(state.bookmarks),
    useMemberThreads: () => read(state.threads),
    useChannelLinks: () => read(state.links),
    useChannels: () => read([{ id: "c1", name: "general", type: "TEXT" }]),
    useViewerUserId: () => "me",
    useMemberDisplayNames: () => ({
      nameFor: (id: string) => ({ u2: "Jordan Hale" })[id] ?? null,
      byId: { u2: "Jordan Hale" },
    }),
    useUnbookmarkMessage: () => ({ mutate: state.unsave }),
    useSetActivityLinkState: () => ({ mutate: state.markDone }),
    useClearActivityLinkState: () => ({ mutate: state.clear }),
    useChapterAccent: () => null,
  };
});

import {
  LinksScreen,
  SavedScreen,
  ThreadsScreen,
} from "@/frapp/chat/your-lists-screens";
import { channelPath, threadPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const message = (id: string, content: string, threadRootId: string | null) => ({
  id,
  channel_id: "c1",
  sender_id: "u2",
  content,
  is_deleted: false,
  created_at: "2026-11-20T18:00:00Z",
  edited_at: null,
  thread_root_id: threadRootId,
  attachment_count: 0,
  gif: null,
  forwarded_from: null,
  sender_blocked: false,
  type: "TEXT" as const,
  reply_to_id: null,
  metadata: {},
});

describe("the phone's own chat lists", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.bookmarks = undefined;
    state.threads = undefined;
    state.links = undefined;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (screen: React.ReactElement) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
  };
  const press = async (label: string) => {
    const target = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    )[0];
    if (!target) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => target.props.onPress());
  };

  it("lists Saved, opening a message in its channel or its thread, and unsaves one", async () => {
    state.bookmarks = [
      {
        id: "b1",
        message_id: "m1",
        created_at: "2026-11-21T18:00:00Z",
        message_available: true,
        message: message("m1", "Dues are due Friday", null),
      },
      {
        id: "b2",
        message_id: "m2",
        created_at: "2026-11-21T18:00:00Z",
        message_available: true,
        message: message("m2", "I can drive", "r1"),
      },
      {
        id: "b3",
        message_id: "m3",
        created_at: "2026-11-21T18:00:00Z",
        message_available: false,
        message: message("m3", "gone", null),
      },
    ];
    await draw(<SavedScreen />);
    const text = screenText(tree!);
    expect(text).toContain("Dues are due Friday");
    expect(text).toContain(MORE_PANE_WORDS.unavailable);
    const rows = tree!.root.findAll(
      (node) =>
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Jordan Hale") &&
        typeof node.props.onPress === "function",
    );
    await act(async () => rows[0]!.props.onPress());
    await act(async () => rows[1]!.props.onPress());
    expect(state.nav).toHaveBeenNthCalledWith(1, channelPath("c1", "m1"));
    expect(state.nav).toHaveBeenNthCalledWith(2, threadPath("c1", "r1"));
    // The unavailable one opens nothing.
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === MORE_PANE_WORDS.unavailable &&
          typeof node.props.onPress === "function",
      ),
    ).toEqual([]);
    await press(MORE_PANE_WORDS.removeSaved);
    expect(state.unsave).toHaveBeenCalledWith("m1");
  });

  it("says nothing is saved yet", async () => {
    state.bookmarks = [];
    await draw(<SavedScreen />);
    expect(screenText(tree!)).toContain(MORE_PANE_WORDS.noSaved);
  });

  it("lists Threads by conversation, each opening its thread", async () => {
    state.threads = [
      {
        thread_root_id: "r1",
        state: "following",
        last_read_at: null,
        unread_count: 2,
        channel_id: "c1",
        last_reply_at: "2026-11-21T18:00:00Z",
        reply_count: 3,
        root: message("r1", "Who's driving Saturday?", null),
      },
    ];
    await draw(<ThreadsScreen />);
    const text = screenText(tree!);
    expect(text).toContain("# general · Who's driving Saturday?");
    expect(text).toContain("3 replies · 2 new");
    const [row] = tree!.root.findAll(
      (node) =>
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("# general") &&
        typeof node.props.onPress === "function",
    );
    await act(async () => row!.props.onPress());
    expect(state.nav).toHaveBeenCalledWith(threadPath("c1", "r1"));
  });

  it("lists a channel's Links and marks one done", async () => {
    state.links = [
      {
        id: "l1",
        url: "https://forms.example/rush",
        title: "Rush sign-up",
        host: "forms.example",
        posted_by_name: "Jordan Hale",
        posted_at: "2026-11-21T18:00:00Z",
        state: null,
      },
    ];
    await draw(<LinksScreen channelId="c1" />);
    expect(screenText(tree!)).toContain("Rush sign-up");
    await press(MORE_PANE_WORDS.markDone);
    expect(state.markDone).toHaveBeenCalledWith("l1");
  });
});
