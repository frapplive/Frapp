import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Chat home drawn whole (#8114): the real `ChatTab`, its real `ChannelList`,
 * unread pills (`useUnreadJump`), the sections above it, launch jump and
 * swipe back, wired as the app wires them, with only the data faked (and a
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
    useNowOrNextState: () => "in",
    useSetupRow: () => null,
    useSetupRowState: () => "in",
    useHideSetup: () => vi.fn(),
    useNeedsYou: () => chatList.needsYou,
    useNeedsYouState: () => "in",
    useCouncilAnswer: () => ({
      asking: null,
      open: vi.fn(),
      close: vi.fn(),
      answer: vi.fn(),
    }),
    useNeedsYouWrites: () => ({
      hide: vi.fn(),
      clear: vi.fn(),
      remind: vi.fn(),
    }),
    useNowDate: () => now,
    useAskThreads: () => ({ startThread: vi.fn(), openThread: vi.fn() }),
    useAskThreadRows: () => ({
      rows: askRows.rows,
      reads: "in",
    }),
  };
});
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

const askRows = vi.hoisted(() => ({
  access: "no" as "yes" | "no",
  rows: [] as { key: string; title: string }[],
}));
vi.mock("../ask/ask-access", () => ({
  useMayAsk: () => askRows.access,
  useMayAskReads: () => "in",
}));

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

import { NOTIFICATIONS_CARD_WORDS } from "@/frapp/chat/notifications-card";
import { ChatTab } from "@/frapp/shell/chat-tab";
import { claimLaunchJump } from "@/lib/chat/last-channel";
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
    askRows.access = "no";
    askRows.rows = [];
  });

  it("draws Frapp Intelligence and its threads last over the channels, under Needs you (#8548)", async () => {
    claimLaunchJump();
    askRows.access = "yes";
    askRows.rows = [
      { key: "t2", title: "formal dates" },
      { key: "t1", title: "the van" },
    ];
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
    let tree: ReactTestRenderer | undefined;
    await act(async () => {
      tree = create(home);
    });
    const said = screenText(tree!);
    const order = ["Book the bus", "Frapp", "formal dates", "general"].map(
      (words) => said.indexOf(words),
    );
    expect(order.every((at) => at > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    act(() => tree!.unmount());
  });

  it("carries a council's approval (#8756)", async () => {
    claimLaunchJump();
    councilNotice.drawn.mockClear();
    let tree: ReactTestRenderer | undefined;
    await act(async () => {
      tree = create(home);
    });
    expect(councilNotice.drawn).toHaveBeenCalled();
    act(() => tree!.unmount());
  });

  it("opens with the notifications card while push is off, above Needs you (#8306)", async () => {
    // The launch jump spent, so the tab draws its cards at once.
    claimLaunchJump();
    reminder.show = true;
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
    let tree: ReactTestRenderer | undefined;
    await act(async () => {
      tree = create(home);
    });
    const words = tree!.root
      .findAll((node) => typeof node.props.children === "string")
      .map((node) => node.props.children as string);
    const card = words.indexOf(NOTIFICATIONS_CARD_WORDS.title);
    expect(card).toBeGreaterThan(-1);
    expect(card).toBeLessThan(words.indexOf("Book the bus"));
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
