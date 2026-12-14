import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

type Row = {
  id: string;
  title: string;
  body?: string | null;
  data?: unknown;
  read_at?: string | null;
  created_at: string;
};

const state = vi.hoisted(() => ({
  read: {
    data: undefined as unknown,
    isError: false,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(async () => undefined),
  },
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  modules: { events: true } as Record<string, boolean>,
  permissions: ["members:view"] as string[],
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({
    data: { id: "c1", kind: "chapter", enabled_modules: state.modules },
  }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useNotifications: () => state.read,
  useMarkNotificationRead: () => ({ mutate: state.markRead }),
  useMarkNotificationsRead: () => ({
    mutate: state.markAllRead,
    isPending: false,
  }),
  useMemberDisplayNames: () => ({
    byId: { u2: "Jordan Ellis" },
    nameFor: (id: string) => (id === "u2" ? "Jordan Ellis" : null),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import { NOTIFICATIONS_WORDS } from "@repo/validation";
import { NotificationsScreen } from "@/frapp/shell/notifications-screen";
import { notificationTargetPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const NOW = new Date("2026-12-03T15:00:00");
const today = (hour: number) => new Date(2026, 11, 3, hour, 0, 0).toISOString();
const row = (id: string, over: Partial<Row> = {}): Row => ({
  id,
  title: `Notification ${id}`,
  body: null,
  data: { target: { screen: "events" } },
  read_at: null,
  created_at: today(9),
  ...over,
});

/**
 * Notifications on the phone (#6447; R10Phones, R15Shell): the same rules
 * as web's panel (`@repo/hooks/notification-rows`), on their own screen.
 */
describe("the phone's notifications", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    state.read = {
      data: undefined,
      isError: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(async () => undefined),
    };
    state.modules = { events: true };
    state.permissions = ["members:view"];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  const draw = async (rows?: Row[]) => {
    state.read.data = rows;
    await act(async () => {
      tree = create(
        <FrappUi>
          <NotificationsScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const named = (start: string) =>
    pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.startsWith(start),
    );
  const press = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to press named "${start}"`);
    await act(async () => node.props.onPress());
  };
  /** A notification's row, by its title. */
  const rowOf = (title: string) =>
    pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.includes(title),
    );
  const open = async (title: string) => {
    const node = rowOf(title);
    if (!node) throw new Error(`No row to press for "${title}"`);
    await act(async () => node.props.onPress());
  };
  const sections = () =>
    tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          node.props.accessibilityRole === "header",
      )
      .map((node) => screenText({ root: node } as ReactTestRenderer));

  it("draws the shape of the list while it loads, with a way back", async () => {
    await draw(undefined);
    expect(named("Back to Chat")).toBeDefined();
    expect(screenText(tree!)).not.toContain(NOTIFICATIONS_WORDS.nothingYet);
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === NOTIFICATIONS_WORDS.loading,
      ).length,
    ).toBeGreaterThan(0);
  });

  it("says the list didn't load, never that it is empty, and tries again", async () => {
    state.read.isError = true;
    state.read.error = { statusCode: 503 };
    await draw(undefined);
    expect(screenText(tree!)).toContain(NOTIFICATIONS_WORDS.failed);
    expect(screenText(tree!)).not.toContain(NOTIFICATIONS_WORDS.nothingYet);
    await press("Try again");
    expect(state.read.refetch).toHaveBeenCalledTimes(1);
  });

  it("tells someone new what will land here", async () => {
    await draw([]);
    const said = screenText(tree!);
    expect(said).toContain(NOTIFICATIONS_WORDS.nothingYet);
    expect(said).toContain(NOTIFICATIONS_WORDS.nothingYetLine);
    expect(named(NOTIFICATIONS_WORDS.markAllRead)!.props.disabled).toBe(true);
  });

  it("lists today, then earlier, and says what is unread", async () => {
    await draw([
      row("a", { title: "Chapter meeting moved" }),
      row("b", {
        title: "Dues are posted",
        read_at: today(8),
        created_at: "2026-11-28T10:00:00.000Z",
        data: { target: { screen: "events", eventId: "e2" } },
      }),
    ]);
    expect(sections()).toEqual([
      NOTIFICATIONS_WORDS.today,
      NOTIFICATIONS_WORDS.earlier,
    ]);
    expect(rowOf("Chapter meeting moved")!.props.accessibilityLabel).toMatch(
      /^Unread, /,
    );
    expect(rowOf("Dues are posted")!.props.accessibilityLabel).not.toMatch(
      /^Unread, /,
    );
    // All and Unread are the page's views, and Unread says how many.
    expect(named("Unread, 1")).toBeDefined();
    expect(named(NOTIFICATIONS_WORDS.markAllRead)!.props.disabled).toBe(false);
  });

  it("marks a notification read and opens the place it belongs to", async () => {
    await draw([row("a", { title: "Chapter meeting moved" })]);
    await open("Chapter meeting moved");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    // Calendar is a tab: reached by going down to the tabs, never pushed.
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/x/calendar"]]);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("pushes a new member's page (3D7, #7439)", async () => {
    await draw([
      row("a", {
        title: "Jordan Ellis joined",
        data: { target: { screen: "members" }, memberUserId: "u2" },
      }),
    ]);
    await open("joined");
    expect(vi.mocked(router.push).mock.calls).toEqual([
      ["/x/member?member=u2"],
    ]);
  });

  it("pushes the Directory for someone who isn't a member yet", async () => {
    await draw([
      row("a", {
        title: "Sam Ortiz asked for a new invite",
        data: { target: { screen: "members" }, memberUserId: "u-stranger" },
      }),
    ]);
    await open("asked for a new invite");
    expect(vi.mocked(router.push).mock.calls).toEqual([["/x/directory"]]);
  });

  it("goes down to your Profile on Points or Hours (3D7, #7439)", async () => {
    await draw([
      row("a", {
        title: "You earned 10 points",
        data: { target: { screen: "points" } },
      }),
      row("b", {
        title: "Your hours were approved",
        data: { target: { screen: "service" } },
      }),
    ]);
    await open("You earned 10 points");
    await open("Your hours were approved");
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([
      ["/x/profile?open=points"],
      ["/x/profile?open=service"],
    ]);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("opens a new report's notification on the report queue in Settings", async () => {
    await draw([
      row("a", {
        title: "New report in chat",
        data: { target: { screen: "chat_reports" } },
      }),
    ]);
    await open("New report in chat");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    expect(vi.mocked(router.push).mock.calls).toEqual([
      ["/x/settings-page?page=chapter-chat&view=reports&tab=chat"],
    ]);
  });

  it("goes nowhere this member's shell doesn't have, and still reads it", async () => {
    // The chapter turned Calendar off: its tab isn't drawn, so nothing
    // may open it from here either.
    state.modules = { events: false };
    await draw([row("a", { title: "Chapter meeting moved" })]);
    await open("Chapter meeting moved");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();

    // Someone who can't see the roster isn't sent to the Directory.
    act(() => tree?.unmount());
    state.modules = { events: true };
    state.permissions = [];
    await draw([
      row("b", {
        title: "Jordan Ellis asked to join",
        data: { target: { screen: "members" }, memberUserId: "u2" },
      }),
    ]);
    await open("asked to join");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("reads a notification with nowhere to go, and draws no door once it is read", async () => {
    const billing = { target: { screen: "billing" } };
    await draw([row("a", { title: "Payment received", data: billing })]);
    await open("Payment received");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();

    act(() => tree?.unmount());
    await draw([
      row("a", {
        title: "Payment received",
        data: billing,
        read_at: today(10),
      }),
    ]);
    expect(rowOf("Payment received")).toBeUndefined();
    expect(screenText(tree!)).toContain("Payment received");
  });

  it("puts the kind's badge on a person's face, and draws a notice as a round tile (#6672)", async () => {
    await draw([
      row("a", {
        title: "Jordan Ellis mentioned you",
        data: {
          target: { screen: "chat", channelId: "c1" },
          senderId: "u2",
          mentioned: true,
        },
      }),
      row("b", {
        title: "Payment received",
        data: { target: { screen: "billing" } },
      }),
    ]);
    const badges = tree!.root.findAll(
      (node) => node.props.testID === "face-badge",
    );
    expect(badges).toHaveLength(1);
    expect(screenText({ root: badges[0] } as ReactTestRenderer)).toBe("@");
    const card = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Feather" &&
        node.props.name === "credit-card",
    );
    let tile = card.parent;
    while (tile && tile.props.accessibilityRole !== "image") tile = tile.parent;
    const flat = [tile!.props.style].flat(Infinity).filter(Boolean);
    const radius = Object.assign({}, ...flat).borderRadius;
    expect(radius).toBeGreaterThan(100);
  });

  it("draws each badge glyph and the announcement tile the shared rule names (#6672)", async () => {
    const chat = (chatKind: string, senderId?: string) => ({
      target: { screen: "chat", channelId: `c-${chatKind}-${senderId}` },
      chatKind,
      ...(senderId ? { senderId } : {}),
    });
    await draw([
      row("a", { title: "Jordan DM", data: chat("dm", "u2") }),
      row("b", { title: "Jordan group", data: chat("group", "u2") }),
      row("c", { title: "Jordan news", data: chat("announcement", "u2") }),
      row("d", { title: "System news", data: chat("announcement") }),
    ]);
    const badgeGlyph = (title: string) => {
      const found = rowOf(title)!.findAll(
        (node) => node.props.testID === "face-badge",
      );
      expect(found).toHaveLength(1);
      const feather = found[0]!.findAll(
        (node) => (node.type as unknown) === "Feather",
      );
      return feather[0]?.props.name ?? "drawn";
    };
    expect(badgeGlyph("Jordan DM")).toBe("send");
    expect(badgeGlyph("Jordan group")).toBe("message-circle");
    // The megaphone is drawn, not Feather's.
    expect(badgeGlyph("Jordan news")).toBe("drawn");
    const tile = rowOf("System news")!;
    expect(tile.findAll((node) => node.props.testID === "face-badge")).toEqual(
      [],
    );
    expect(
      tile.findAll(
        (node) =>
          (node.type as unknown) === "Feather" && node.props.name === "bell",
      ),
    ).toEqual([]);
  });

  it("marks everything read at once", async () => {
    await draw([row("a"), row("b", { data: { target: { screen: "tasks" } } })]);
    await press(NOTIFICATIONS_WORDS.markAllRead);
    expect(state.markAllRead.mock.calls).toEqual([[undefined]]);
  });

  it("leads back to everything when nothing is unread", async () => {
    await draw([row("a", { read_at: today(10) })]);
    await press(NOTIFICATIONS_WORDS.unread);
    expect(screenText(tree!)).toContain(NOTIFICATIONS_WORDS.nothingUnread);
    await press(NOTIFICATIONS_WORDS.showAll);
    expect(screenText(tree!)).toContain("Notification a");
  });
});

describe("an approver's logged-hours notice (#7897), as web's", () => {
  it("opens Waiting for review in Settings, not Profile", () => {
    expect(
      notificationTargetPath(
        {
          place: "profile",
          memberUserId: null,
          profileDoor: null,
          reviewQueue: true,
        },
        [],
      ),
    ).toMatch(/page=points-and-hours&view=service-review&tab=service$/);
  });
});
