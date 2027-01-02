import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A conversation's pinned messages on the phone (#6993): web's
 * `PinnedPane` (`apps/web/frapp/chat/pinned-pane.spec.tsx`) as a pushed
 * screen. Every pin the conversation has, whole, with a way to its message,
 * and Unpin for whoever may pin.
 */
const state = vi.hoisted(() => ({
  pins: undefined as unknown[] | undefined,
  isError: false,
  refetch: vi.fn(),
  files: [] as unknown[],
  permissions: [] as string[],
  channel: { id: "c1", name: "general", type: "TEXT" } as Record<
    string,
    unknown
  >,
  setPinned: vi.fn<(args: object) => Promise<void>>(async () => undefined),
  toasts: [] as string[],
  actions: [] as { label: string; onAction: () => void }[],
  blocks: {
    status: "ready" as string,
    ids: new Set<string>(),
    unblocked: new Set<string>(),
  },
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@tanstack/react-query", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-query")>(
    "@tanstack/react-query",
  );
  const client = new actual.QueryClient();
  return { ...actual, useQueryClient: () => client };
});
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useChapterRoster: () => ({ data: undefined }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => `Person ${id}`,
    // One member goes by a nickname in chat (#8231).
    chatNameFor: (id: string) => (id === "u9" ? "Jordo" : `Person ${id}`),
    avatarFor: () => null,
    avatarTintFor: () => null,
    roleColorFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useMentionRoles: () => ({ data: undefined }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  usePinnedMessages: () => ({
    data: state.pins,
    isError: state.isError,
    isFetching: false,
    error: state.isError ? { status: 503 } : null,
    refetch: state.refetch,
  }),
  useAuthorAvatars: () => ({ data: undefined }),
  useChannels: () => ({ data: [state.channel] }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-safety")>()),
  useBlockedUserIds: () => state.blocks,
}));
vi.mock("@repo/hooks/use-chat-background", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-background")>()),
  useHolidayFlair: () => false,
  useHanukkahCandles: () => 0,
}));
vi.mock("@/frapp/chat/system-avatar", () => ({ systemAvatar: () => 7 }));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
  useAllChannels: () => ({
    data: [state.channel],
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useMessageAttachments: () => ({ data: state.files, isPending: false }),
  useFreshMessageAttachments: () => ({ mutateAsync: vi.fn() }),
  useAutoplayGifs: () => true,
}));
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  )),
  errorToast: (message: {
    line: string;
    action?: { label: string; onAction: () => void };
  }) => {
    state.toasts.push(message.line);
    if (message.action) state.actions.push(message.action);
  },
  toast: (message: {
    line: string;
    action?: { label: string; onAction: () => void };
  }) => {
    state.toasts.push(message.line);
    if (message.action) state.actions.push(message.action);
  },
}));
vi.mock("@repo/hooks/mention-chips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/mention-chips")>()),
  useMentionChips: () => () => false,
}));
vi.mock("@/lib/chat/use-chat-runtime", () => ({
  useChatActionContext: () => ({ ctx: { apiClient: {} } }),
}));
vi.mock("@/lib/chat/use-chat-channel", () => ({
  writePinned: (_ctx: unknown, _client: unknown, args: object) =>
    state.setPinned(args),
}));

import { useRouter } from "expo-router";
import { MemberFacingError } from "@repo/hooks/error-copy";
import {
  MESSAGE_MENU_WORDS,
  moreLabel,
  SIDE_PANE_WORDS,
  EMPTY_PLACES,
} from "@repo/validation";
import { resetJumpRequests, useJumpRequests } from "@/frapp/chat/jump-request";
import { PinnedScreen } from "@/frapp/chat/pinned-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

function pin(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    channel_id: "c1",
    sender_id: "u2",
    content: `pinned ${id}`,
    created_at: "2026-11-22T19:02:00Z",
    is_pinned: true,
    pinned_at: "2026-11-23T08:00:00Z",
    attachment_count: 0,
    ...overrides,
  };
}

const FORWARDED = {
  message_id: "m0",
  channel_id: "c2",
  sender_id: "u5",
  content: "Lot B is full",
  created_at: "2026-11-20T12:00:00Z",
  attachment_count: 0,
  gif: null,
  deleted: false,
};

describe("a conversation's pinned messages on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.pins = [];
    state.isError = false;
    state.permissions = [];
    state.channel = { id: "c1", name: "general", type: "TEXT" };
    state.toasts = [];
    state.actions = [];
    state.blocks = { status: "ready", ids: new Set(), unblocked: new Set() };
    resetJumpRequests();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <PinnedScreen channelId="c1" />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const press = async (label: string) => {
    const node = pressables().find(
      (each) => each.props.accessibilityLabel === label,
    );
    if (!node) throw new Error(`No button "${label}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  const menuRows = () =>
    pressables()
      .filter((node) => node.props.accessibilityRole === "menuitem")
      .map((node) => node.props.accessibilityLabel as string);

  it("draws each pin whole, with who wrote it and when it was pinned", async () => {
    state.pins = [pin("a"), pin("b")];
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(SIDE_PANE_WORDS.pinned);
    expect(text).toContain("Person u2");
    expect(text).toContain("pinned a");
    expect(text).toContain("pinned b");
    expect(text).toContain(SIDE_PANE_WORDS.pinnedOn("November 23"));
  });

  it("draws what a pin with no words is: a forwarded copy, a card's line, its files", async () => {
    state.pins = [
      pin("a", { content: "", forwarded_from: FORWARDED }),
      pin("b", {
        content: "",
        kind: "poll",
        payload: { question: "Which hall?" },
      }),
      pin("c", { content: "", metadata: { attachment_count: 1 } }),
    ];
    state.files = [
      {
        id: "f1",
        filename: "Schedule.pdf",
        content_type: "application/pdf",
        size_bytes: 1200,
        download_url: "https://files.test/f1",
      },
    ];
    await draw();
    const text = screenText(tree!);
    for (const said of ["Forwarded", "Person u5", "Lot B is full"])
      expect(text).toContain(said);
    expect(text).toContain("Poll");
    expect(text).toContain("Schedule.pdf");
  });

  it("names who pinned it, you included, and draws today's line when no one is known (#7220)", async () => {
    state.pins = [
      pin("a", { pinned_by: "u3" }),
      pin("b", { pinned_by: "me" }),
      pin("c", { pinned_by: null }),
    ];
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(
      SIDE_PANE_WORDS.pinnedByOn("Person u3", "November 23"),
    );
    expect(text).toContain(SIDE_PANE_WORDS.pinnedByOn("you", "November 23"));
    expect(text).toContain(SIDE_PANE_WORDS.pinnedOn("November 23"));
  });

  it("names people as the conversation does, by their nickname (#8231)", async () => {
    state.pins = [
      pin("a", {
        sender_id: "u9",
        pinned_by: "u9",
        forwarded_from: { ...FORWARDED, sender_id: "u9" },
      }),
    ];
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(SIDE_PANE_WORDS.pinnedByOn("Jordo", "November 23"));
    expect(text).not.toContain("Person u9");
  });

  it("never names a pinner the viewer blocked", async () => {
    state.pins = [pin("a", { pinned_by: "u3" })];
    state.blocks = {
      status: "ready",
      ids: new Set(["u3"]),
      unblocked: new Set(),
    };
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(SIDE_PANE_WORDS.pinnedOn("November 23"));
    expect(text).not.toContain("Person u3");
  });

  it("goes back to the conversation and its message from a press, with no More for a member (#7899)", async () => {
    state.pins = [pin("a")];
    const jumped: string[] = [];
    function Listener() {
      useJumpRequests("c1", (id) => jumped.push(id), vi.fn(), true);
      return null;
    }
    await draw();
    // A More of Go to message alone would only repeat the press.
    expect(
      pressables().some(
        (node) =>
          node.props.accessibilityLabel ===
          moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")),
      ),
    ).toBe(false);
    const card = pressables().find(
      (node) => node.props.accessibilityHint === SIDE_PANE_WORDS.goToMessage,
    );
    await act(async () => card!.props.onPress());
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    await act(async () => {
      create(<Listener />);
    });
    expect(jumped).toEqual(["a"]);
  });

  it("unpins for someone who can pin, and offers to undo it", async () => {
    state.pins = [pin("a")];
    state.permissions = ["channels:manage"];
    await draw();
    await press(moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")));
    expect(menuRows()).toEqual([
      SIDE_PANE_WORDS.goToMessage,
      MESSAGE_MENU_WORDS.unpin,
    ]);
    await press(SIDE_PANE_WORDS.goToMessage);
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    await press(moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")));
    await press(MESSAGE_MENU_WORDS.unpin);
    expect(state.setPinned).toHaveBeenCalledWith({
      channelId: "c1",
      messageId: "a",
      pinned: false,
    });
    // It leaves the list, so the toast says so with Undo, which pins it again.
    await act(async () => {
      await Promise.resolve();
    });
    expect(state.toasts.at(-1)).toBe(SIDE_PANE_WORDS.unpinned);
    expect(state.actions.at(-1)?.label).toBe("Undo");
    await act(async () => state.actions.at(-1)!.onAction());
    expect(state.setPinned).toHaveBeenLastCalledWith({
      channelId: "c1",
      messageId: "a",
      pinned: true,
    });
    expect(state.toasts.at(-1)).toBe(SIDE_PANE_WORDS.repinned);
  });

  it("offers Unpin in the audit log too, as the shared rule and the server allow", async () => {
    state.pins = [pin("a")];
    state.permissions = ["channels:manage"];
    state.channel = { ...state.channel, is_audit_log: true };
    await draw();
    await press(moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")));
    expect(menuRows()).toEqual([
      SIDE_PANE_WORDS.goToMessage,
      MESSAGE_MENU_WORDS.unpin,
    ]);
  });

  it("says the server's reason when an unpin is refused", async () => {
    state.pins = [pin("a")];
    state.permissions = ["channels:manage"];
    state.setPinned.mockImplementationOnce(async () => {
      throw new MemberFacingError("You can't unpin in this channel.");
    });
    await draw();
    await press(moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")));
    await press(MESSAGE_MENU_WORDS.unpin);
    expect(state.toasts).toEqual([
      `${SIDE_PANE_WORDS.unpinFailed} You can't unpin in this channel.`,
    ]);
  });

  it("leaves out a blocked member's pin and a deleted one, and counts only the first", async () => {
    state.pins = [
      pin("a"),
      pin("b", { sender_blocked: true }),
      pin("c", { is_deleted: true }),
    ];
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("pinned a");
    expect(text).not.toContain("pinned b");
    expect(text).not.toContain("pinned c");
    expect(text).toContain(SIDE_PANE_WORDS.pinsHidden(1));
  });

  it("says nothing is pinned yet in one line", async () => {
    await draw();
    expect(screenText(tree!)).toContain(EMPTY_PLACES.pinned.line);
  });

  it("says when the list didn't load", async () => {
    state.pins = undefined;
    state.isError = true;
    await draw();
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.pinnedFailed);
  });
});
