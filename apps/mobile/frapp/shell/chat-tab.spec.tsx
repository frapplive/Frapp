import { beforeEach, describe, it, vi } from "vitest";

/**
 * Chat home drawn whole (#8114): the real `ChatTab`, its real `ChannelList`,
 * unread pills (`useUnreadJump`), the sections above it, launch jump and
 * swipe back, wired as the app wires them, with only the data faked (and a
 * channel's own menu, which reaches the chapter's writes). `shell.spec.tsx` stands the list and the
 * pills in, so it never drew the pair that hung on 2026-12-15: the list named
 * new unread targets each draw, Chat home kept them in state, and each drew
 * the other forever (#8052).
 */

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
    useNowOrNext: () => null,
    useNeedsYou: () => chatList.needsYou,
    useNeedsYouWrites: () => ({
      hide: vi.fn(),
      clear: vi.fn(),
      remind: vi.fn(),
    }),
    useNowDate: () => now,
  };
});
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

import { ChatTab } from "@/frapp/shell/chat-tab";
import { FrappUi } from "@/frapp/ui/provider";
import { chatList, resetChatList } from "@/test/chat-list-fakes";
import { expectSettles } from "@/test/settles";

const home = (
  <FrappUi>
    <ChatTab />
  </FrappUi>
);

describe("Chat home, drawn with its real channel list", () => {
  beforeEach(() => {
    resetChatList();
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

  it("goes quiet once drawn with something in Needs you", async () => {
    chatList.needsYou = {
      rows: [
        {
          kind: "task",
          key: "task:t",
          taskId: "t",
          title: "Book the bus",
          detail: "Due today",
          day: "Today",
          late: false,
        },
      ],
      reminders: [],
    };
    await expectSettles(home);
  });
});
