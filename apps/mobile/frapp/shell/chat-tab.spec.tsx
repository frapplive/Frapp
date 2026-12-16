import { beforeEach, describe, it, vi } from "vitest";

/**
 * Chat home drawn whole (#8114): the real `ChatTab`, the real `ChannelList`
 * and the real unread pills' hook (`useUnreadJump`), wired as the app wires
 * them, with only the data faked. `shell.spec.tsx` stands the list and the
 * pills in, so it never drew the pair that hung on 2026-12-15: the list named
 * new unread targets each draw, Chat home kept them in state, and each drew
 * the other forever (#8052).
 */

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const { channelListHooks, chatList } = await import("@/test/chat-list-fakes");
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  // The pills' rule is web's too; only where each row sits is the phone's.
  const jump = await vi.importActual<typeof import("@repo/hooks/unread-jump")>(
    "@repo/hooks/unread-jump",
  );
  return {
    ...(await channelListHooks()),
    ...jump,
    chapterSettingsPages: pages.chapterSettingsPages,
    useSettingsPages: () => {
      const context = {
        permissions: chatList.permissions,
        platform: "phone" as const,
        aiAvailable: true,
        isModuleEnabled: () => true,
      };
      return { pages: pages.settingsPagesFor(context), context, ready: true };
    },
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
    useListChapters: () => ({ data: [] }),
    useNotifications: () => ({ data: [] }),
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ chapterId: "c1", signOut: vi.fn() }),
}));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => vi.fn(async () => true),
}));
// Each of these has its own spec; here they only must not stand in the way.
vi.mock("@/frapp/chat/home-cards", () => ({
  AwayCard: () => null,
  UpNext: () => null,
}));
vi.mock("@/frapp/chat/launch-channel", () => ({
  useNewFrappLaunchChannel: () => false,
}));
vi.mock("@/frapp/chat/swipe-to-last", () => ({
  useSwipeToLast: () => ({
    returnTo: null,
    area: (children: React.ReactNode) => children,
  }),
}));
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
});
