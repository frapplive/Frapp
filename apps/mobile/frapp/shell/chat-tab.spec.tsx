import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Chat home drawn whole (#8114): the real `ChatTab`, its real `ChannelList`,
 * unread pills (`useUnreadJump`), the sections over it and swipe back,
 * wired as the app wires them, with only the data faked (and a
 * channel's own menu, which reaches the chapter's writes). `shell.spec.tsx` stands the list and the
 * pills in, so it never drew the pair that hung on 2026-12-15: the list named
 * new unread targets each draw, Chat home kept them in state, and each drew
 * the other forever (#8052).
 */

vi.mock("@repo/hooks/place-reads", () => ({
  useWarmPlace: () => () => {},
  useWarmRecord: () => () => {},
}));
// A council's notice has its own reads (`../council/chapters-screen.spec.tsx`).
const councilNotice = vi.hoisted(() => ({ drawn: vi.fn() }));
vi.mock("../council/council-notice", () => ({
  CouncilNotice: () => {
    councilNotice.drawn();
    return null;
  },
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async (importOriginal) => {
  const { channelListHooks, chatList } = await import("@/test/chat-list-fakes");
  const { settingsPagesHooks } = await import("@/test/settings-pages-fake");
  const now = new Date("2026-12-15T18:00:00Z");
  // The shared rules real (the pills', the sidebar's, the landing's); the
  // reads faked, each as a fixed answer.
  return {
    ...(await importOriginal<typeof import("@repo/hooks")>()),
    ...(await channelListHooks()),
    ...(await settingsPagesHooks(() => chatList.permissions)),
    useServesChapterFeatures: () => true,
    useCurrentChapter: () => ({
      data: {
        id: "c1",
        name: "Northfield",
        enabled_modules: {},
        kind: "chapter",
      },
    }),
    useMyPermissions: () => ({
      data: { permissions: chatList.permissions },
    }),
    useActiveChapterId: () => "c1",
    useViewerUserId: () => "u1",
    useListChapters: () => ({ data: [] }),
    useNotifications: () => ({ data: [] }),
    useMemberDisplayNames: () => ({ nameFor: () => null, byId: new Map() }),
    useChannelLatestMessages: () => ({ data: [] }),
    useAllLatest: () => ({ data: [] }),
    useNowOrNext: () => null,
    useNowOrNextState: () => "in",
    useNowDate: () => now,
  };
});
vi.mock("@repo/hooks/tenant-kind", () => ({
  useServesChapterFeatures: () => true,
}));
vi.mock("@repo/hooks/shell-look", async (original) => {
  const { shellLook } =
    await original<typeof import("@repo/hooks/shell-look")>();
  const { chatList } = await import("@/test/chat-list-fakes");
  const chapter = { name: "Northfield", enabled_modules: {}, kind: "chapter" };
  return { useShellLook: () => shellLook(chapter, chatList.permissions) };
});
vi.mock("@/lib/launch/kept-shell-provider", () => ({
  useKeepHomeHeights: () => () => {},
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ chapterId: "c1", signOut: vi.fn() }),
}));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => vi.fn(async () => true),
}));
// A channel's own menu reaches the chapter's writes; it has its own spec,
// and builds no state Chat home keeps.
vi.mock("@/frapp/chat/channel-row-menu", () => ({
  useChannelRowMenus: () => ({
    entriesFor: () => [],
    sectionEntriesFor: () => [],
    newChannel: vi.fn(),
    node: null,
  }),
}));

// As is a person's, over the channels.
vi.mock("../chat/conversation-menu", () => ({
  useConversationActions: () => ({
    name: () => {},
    leave: () => {},
    report: () => {},
    node: null,
  }),
}));

// No conversation here is with one person or a group, so none has a face.
vi.mock("@repo/hooks/conversation-face", () => ({
  useConversationFace: () => () => undefined,
  useGroupFaces: () => () => [],
}));

vi.mock("../ask/ask-access", () => ({ useMayAsk: () => "no" }));

const reminder = vi.hoisted(() => ({
  show: false,
  action: "ask" as const,
  isRequesting: false,
  turnOn: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock("@/lib/notifications/use-push-primer", () => ({
  usePushReminder: () => reminder,
}));

import { MESSAGES_PAGE_WORDS } from "@repo/validation";
import { NOTIFICATIONS_CARD_WORDS } from "@/frapp/chat/notifications-card";
import { ChatTab } from "@/frapp/shell/chat-tab";
import { FrappUi } from "@/frapp/ui/provider";
import { chatList, resetChatList } from "@/test/chat-list-fakes";
import { screenText } from "@/test/screen-text";
import { expectSettles } from "@/test/settles";

const home = (
  <FrappUi>
    <ChatTab />
  </FrappUi>
);

describe("Chat home, drawn with its real channel list", () => {
  beforeEach(() => {
    resetChatList();
    reminder.show = false;
  });

  // Opened on the channel they had open last, whatever they came for, until
  // December 2026 (`spec/ui/mobile/navigation.md` § Launch).
  it("stays on the list when Frapp opens, and leaves the last channel to the swipe", async () => {
    vi.mocked(AsyncStorage.getItem).mockImplementation(async (key) =>
      key.startsWith("frapp.chat.last-channel.") ? "a" : null,
    );
    vi.mocked(router.push).mockClear();
    let tree: ReactTestRenderer | undefined;
    await act(async () => {
      tree = create(home);
    });
    expect(router.push).not.toHaveBeenCalled();
    const row = tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .find((node) => node.props.accessibilityLabel === "general")!;
    expect(row.props.accessibilityActions).toContainEqual(
      expect.objectContaining({ label: "Return to #general" }),
    );
    act(() => tree!.unmount());
    vi.mocked(AsyncStorage.getItem).mockResolvedValue(null);
  });

  it("carries a council's approval (#8756)", async () => {
    councilNotice.drawn.mockClear();
    let tree: ReactTestRenderer | undefined;
    await act(async () => {
      tree = create(home);
    });
    expect(councilNotice.drawn).toHaveBeenCalled();
    act(() => tree!.unmount());
  });

  it("opens with the notifications card while push is off, under its name (#8306)", async () => {
    reminder.show = true;
    let tree: ReactTestRenderer | undefined;
    await act(async () => {
      tree = create(home);
    });
    const said = screenText(tree!);
    const order = [
      MESSAGES_PAGE_WORDS.title,
      NOTIFICATIONS_CARD_WORDS.title,
      "general",
    ].map((words) => said.indexOf(words));
    expect(order.every((at) => at > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    act(() => tree!.unmount());
  });

  it("goes quiet once drawn, with unread rows to name for the pills (P0, 2026-12-15)", async () => {
    chatList.unread = [
      { channel_id: "a", unread_count: 3, mention_count: 0 },
      { channel_id: "b", unread_count: 4, mention_count: 1 },
    ];
    await expectSettles(home);
  });

  it("goes quiet once drawn with nothing unread", async () => {
    await expectSettles(home);
  });

  it("goes quiet once drawn with a muted unread channel", async () => {
    chatList.unread = [{ channel_id: "a", unread_count: 3, mention_count: 0 }];
    chatList.levels = [{ channel_id: "a", level: "off" }];
    await expectSettles(home);
  });
});
