import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as expoRouter from "expo-router";

type Row = {
  id: string;
  title: string;
  body?: string | null;
  data?: unknown;
  chat_message_id?: string | null;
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
  toast: vi.fn(),
  modules: { events: true } as Record<string, boolean>,
  permissions: ["members:view"] as string[],
}));

vi.mock("@repo/ui/phone/toast", () => ({
  errorToast: (...args: unknown[]) => state.toast(...args),
  toast: (...args: unknown[]) => state.toast(...args),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/chat/system-avatar", () => ({ systemAvatar: () => 1 }));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({
    data: { id: "c1", kind: "chapter", enabled_modules: state.modules },
  }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-notifications", () => ({
  useNotifications: () => state.read,
  useMarkNotificationRead: () => ({ mutate: state.markRead }),
  useMarkNotificationsRead: () => ({
    mutate: state.markAllRead,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-members", () => ({
  useMemberDisplayNames: () => ({
    byId: { u2: "Jordan Ellis" },
    nameFor: (id: string) => (id === "u2" ? "Jordan Ellis" : null),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import { setRecorder } from "@repo/observability/identified-posthog";
import {
  NOTIFICATIONS_WORDS,
  SHELL_WORDS,
  SYSTEM_SENDER_ID,
  EMPTY_PLACES,
} from "@repo/validation";
import { minutesArrivalRoute } from "@/frapp/resources/open-file";
import { NotificationsScreen } from "@/frapp/shell/notifications-screen";
import { OwnNotifications } from "@/frapp/shell/own-notifications";
import {
  NOTIFICATION_SETTINGS_PATH,
  SCHOOL_AND_COUNCIL_PATH,
  SHELL_PATHS,
} from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";
import { flatStyle } from "@/test/flat-style";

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
  const router = vi.mocked(expoRouter.useRouter)();
  /** Back on the list, from what a row opened. */
  const comeBack = () =>
    act(() => (expoRouter as unknown as { __refocus(): void }).__refocus());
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

  const draw = async (
    rows?: Row[],
    where: React.ReactElement = <NotificationsScreen />,
  ) => {
    state.read.data = rows;
    await act(async () => {
      tree = create(<FrappUi>{where}</FrappUi>);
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

  describe("on your Profile", () => {
    const names = () =>
      pressables()
        .map((node) => node.props.accessibilityLabel as string | undefined)
        .filter(Boolean);

    it("is one row that opens them all with nothing unread", async () => {
      await draw([row("a", { read_at: today(8) })], <OwnNotifications />);
      expect(names()).toEqual([NOTIFICATIONS_WORDS.title]);
      await press(NOTIFICATIONS_WORDS.title);
      expect(vi.mocked(router.push)).toHaveBeenCalledWith(
        SHELL_PATHS.notifications,
      );
    });

    it("shows the two newest unread, how many there are, and the way to the rest", async () => {
      await draw(
        [
          row("a", { title: "Read already", read_at: today(8) }),
          row("b", { title: "Dues are posted" }),
          row("c", { title: "Chapter meeting moved" }),
          row("d", { title: "One too many" }),
        ],
        <OwnNotifications />,
      );
      expect(screenText(tree!)).toContain("3");
      expect(names()).toHaveLength(3);
      expect(rowOf("Dues are posted")).toBeDefined();
      expect(rowOf("Chapter meeting moved")).toBeDefined();
      expect(rowOf("One too many")).toBeUndefined();
      await press(NOTIFICATIONS_WORDS.seeAllLabel);
      expect(vi.mocked(router.push)).toHaveBeenCalledWith(
        SHELL_PATHS.notifications,
      );
    });

    it("reads one, and opens what it is about", async () => {
      await draw(
        [
          row("a", {
            title: "Jordan Ellis joined",
            data: { target: { screen: "members" }, memberUserId: "u2" },
          }),
        ],
        <OwnNotifications />,
      );
      await open("joined");
      expect(state.markRead.mock.calls).toEqual([["a"]]);
      expect(vi.mocked(router.push).mock.calls).toEqual([
        ["/member?member=u2"],
      ]);
    });

    it("opens the list from one that leads nowhere, where it still is", async () => {
      state.modules = { events: false };
      await draw(
        [row("a", { title: "Chapter meeting moved" })],
        <OwnNotifications />,
      );
      await open("Chapter meeting moved");
      expect(state.markRead.mock.calls).toEqual([["a"]]);
      expect(vi.mocked(router.push).mock.calls).toEqual([
        [SHELL_PATHS.notifications],
      ]);
    });

    it("still answers after one that leads to the page you are on", async () => {
      await draw(
        [
          row("a", {
            title: "You earned points",
            data: { target: { screen: "points" } },
          }),
          row("b", { title: "Chapter meeting moved" }),
        ],
        <OwnNotifications />,
      );
      await open("You earned points");
      await open("Chapter meeting moved");
      expect(state.markRead.mock.calls).toEqual([["a"]]);
      vi.setSystemTime(new Date(NOW.getTime() + 1000));
      await open("Chapter meeting moved");
      expect(state.markRead.mock.calls).toEqual([["a"], ["b"]]);
    });
  });

  it("opens its settings beside its views", async () => {
    await draw([row("a")]);
    await press(SHELL_WORDS.settings);
    expect(vi.mocked(router.push)).toHaveBeenCalledWith(
      NOTIFICATION_SETTINGS_PATH,
    );
  });

  it("draws the shape of the list while it loads", async () => {
    await draw(undefined);
    expect(screenText(tree!)).not.toContain(EMPTY_PLACES.notifications.line);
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
    expect(screenText(tree!)).not.toContain(EMPTY_PLACES.notifications.line);
    await press("Try again");
    expect(state.read.refetch).toHaveBeenCalledTimes(1);
  });

  it("shows its empty place, with nothing to mark read", async () => {
    await draw([]);
    const said = screenText(tree!);
    expect(said).toContain(EMPTY_PLACES.notifications.line);
    expect(named(NOTIFICATIONS_WORDS.markAllRead)).toBeUndefined();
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
    await press("Notifications, All");
    expect(named("Unread. 1")).toBeDefined();
    expect(named(NOTIFICATIONS_WORDS.markAllRead)).toBeDefined();
    // Once, whichever of the two is first, and never as the bar's button.
    expect(
      tree!.root.findAll(
        (node) => node.props.main?.label === NOTIFICATIONS_WORDS.markAllRead,
      ),
    ).toEqual([]);
  });

  it("draws Frapp's mark on what Frapp answered, and opens it there (#8869)", async () => {
    await draw([
      row("a", {
        title: "Frapp answered your suggestion",
        data: { target: { screen: "suggestions", suggestionId: "s1" } },
      }),
    ]);
    expect(
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          node.props.accessibilityRole === "image" &&
          node.props.accessibilityLabel === "Frapp",
      ),
    ).toHaveLength(1);
    await open("Frapp answered your suggestion");
    expect(router.push).toHaveBeenCalledWith("/suggestion?id=s1");
  });

  it("marks a notification read and opens the place it belongs to", async () => {
    await draw([row("a", { title: "Chapter meeting moved" })]);
    await open("Chapter meeting moved");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    // Calendar is a tab: reached by going down to the tabs, never pushed.
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/calendar"]]);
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
    expect(vi.mocked(router.push).mock.calls).toEqual([["/member?member=u2"]]);
  });

  it("pushes the Directory for someone who isn't a member yet", async () => {
    await draw([
      row("a", {
        title: "Sam Ortiz asked for a new invite",
        data: { target: { screen: "members" }, memberUserId: "u-stranger" },
      }),
    ]);
    await open("asked for a new invite");
    expect(vi.mocked(router.push).mock.calls).toEqual([["/directory"]]);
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
    comeBack();
    await open("Your hours were approved");
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([
      ["/profile?open=points"],
      ["/profile?open=service"],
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
      ["/settings-page?page=chapter-chat&view=reports"],
    ]);
  });

  it("opens a council's invite on School and council in Settings (#8916)", async () => {
    await draw([
      row("a", {
        title: "Interfraternity Council invited Phi Gamma Delta",
        data: { target: { screen: "council_link" } },
      }),
    ]);
    await open("Interfraternity Council invited Phi Gamma Delta");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    expect(vi.mocked(router.push).mock.calls).toEqual([
      [SCHOOL_AND_COUNCIL_PATH],
    ]);
  });

  it("opens Recruitment's settings at the card channel when its cards stopped (#8526)", async () => {
    await draw([
      row("a", {
        title: "Recruitment cards stopped",
        data: { target: { screen: "rush_settings" } },
      }),
    ]);
    await open("Recruitment cards stopped");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    expect(vi.mocked(router.push).mock.calls).toEqual([
      ["/settings-page?page=recruitment&setting=card-channel"],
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
    const unknown = { target: { screen: "not_built_yet" } };
    await draw([row("a", { title: "Payment received", data: unknown })]);
    await open("Payment received");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();

    act(() => tree?.unmount());
    await draw([
      row("a", {
        title: "Payment received",
        data: unknown,
        read_at: today(10),
      }),
    ]);
    expect(rowOf("Payment received")!.props).toMatchObject({
      disabled: true,
      accessibilityRole: "text",
    });
    expect(screenText(tree!)).toContain("Payment received");
  });

  it("opens Plan and billing from a billing notice (#8877)", async () => {
    await draw([
      row("a", {
        title: "Card declined",
        data: { target: { screen: "billing" } },
      }),
    ]);
    await open("Card declined");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    expect(router.push).toHaveBeenCalledWith("/settings-page?page=billing");
  });

  it("opens the role's page from a new role's notice (#6598)", async () => {
    await draw([
      row("a", {
        title: "You’re now Treasurer",
        body: "Change treasurer@example.com’s password",
        data: { target: { screen: "roles", roleId: "r-1" } },
      }),
    ]);
    expect(tree!.root.findAllByProps({ name: "roles" })).not.toEqual([]);
    await open("You’re now Treasurer");
    expect(state.markRead.mock.calls).toEqual([["a"]]);
    expect(vi.mocked(router.push).mock.calls).toEqual([
      ["/settings-page?page=roles&view=role&item=r-1"],
    ]);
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
      (node) => node.props.testID === "face.badge",
    );
    expect(badges).toHaveLength(1);
    expect(screenText({ root: badges[0] } as ReactTestRenderer)).toBe("@");
    const card = tree!.root.findAllByProps({ name: "billing" })[0]!;
    let tile = card.parent;
    while (tile && tile.props.accessibilityRole !== "image") tile = tile.parent;
    expect(flatStyle(tile!.props.style).borderRadius).toBeGreaterThan(100);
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
        (node) => node.props.testID === "face.badge",
      );
      expect(found).toHaveLength(1);
      return drawnSymbols(found[0]!)[0]?.name;
    };
    expect(badgeGlyph("Jordan DM")).toBe("messages");
    expect(badgeGlyph("Jordan group")).toBe("chat");
    expect(badgeGlyph("Jordan news")).toBe("announcement");
    const tile = rowOf("System news")!;
    expect(tile.findAll((node) => node.props.testID === "face.badge")).toEqual(
      [],
    );
    expect(
      drawnSymbols(tile).filter((symbol) => symbol.name === "notifications"),
    ).toEqual([]);
  });

  it("marks everything read at once", async () => {
    await draw([row("a"), row("b", { data: { target: { screen: "tasks" } } })]);
    await press(NOTIFICATIONS_WORDS.markAllRead);
    expect(state.markAllRead).toHaveBeenCalledWith(undefined, {
      onError: expect.any(Function),
    });
  });

  it("says a failed Mark all read in the error toast, with Try again (#8376)", async () => {
    state.markAllRead.mockImplementationOnce(
      (_vars: unknown, options?: { onError?: (error: unknown) => void }) => {
        options?.onError?.(new TypeError("Failed to fetch"));
      },
    );
    await draw([row("a")]);
    await press(NOTIFICATIONS_WORDS.markAllRead);
    expect(state.toast).toHaveBeenCalledOnce();
    const said = state.toast.mock.calls[0]![0] as {
      line: string;
      retry: () => void;
    };
    expect(said.line).toBe(
      `${NOTIFICATIONS_WORDS.markAllReadFailed} No connection.`,
    );
    const tries = state.markAllRead.mock.calls.length;
    said.retry();
    expect(state.markAllRead).toHaveBeenCalledTimes(tries + 1);
  });

  it("opens chat, DM, thread reply, event, task, and open-task posting rows on the item itself (#8376)", async () => {
    const cases: Array<{
      title: string;
      entry: Row;
      expected: string;
      method: "push" | "dismissTo";
    }> = [
      {
        title: "Jordan mentioned you",
        entry: row("chat-1", {
          title: "Jordan mentioned you",
          chat_message_id: "m7",
          data: {
            target: { screen: "chat", channelId: "c1" },
            senderId: "u2",
            mentioned: true,
          },
        }),
        expected: "/channel?channel=c1&message=m7",
        method: "push",
      },
      {
        title: "Jordan sent a DM",
        entry: row("dm-1", {
          title: "Jordan sent a DM",
          chat_message_id: "m9",
          data: {
            target: { screen: "chat", channelId: "dm-c1" },
            senderId: "u2",
            chatKind: "dm",
          },
        }),
        expected: "/channel?channel=dm-c1&message=m9",
        method: "push",
      },
      {
        title: "Jordan replied in thread",
        entry: row("thread-1", {
          title: "Jordan replied in thread",
          chat_message_id: "reply-3",
          data: {
            target: {
              screen: "chat",
              channelId: "c1",
              threadRootId: "root-1",
            },
            senderId: "u2",
          },
        }),
        expected: "/channel?channel=c1&message=root-1",
        method: "push",
      },
      {
        title: "Chapter meeting reminder",
        entry: row("ev-1", {
          title: "Chapter meeting reminder",
          data: { target: { screen: "events", eventId: "e1" } },
        }),
        expected: "/event?id=e1",
        method: "push",
      },
      {
        title: "Book room due tomorrow",
        entry: row("task-1", {
          title: "Book room due tomorrow",
          data: { target: { screen: "tasks", taskId: "t1" } },
        }),
        expected: "/task?id=t1",
        method: "push",
      },
      {
        title: "New task up for grabs",
        entry: row("post-1", {
          title: "New task up for grabs",
          data: { target: { screen: "tasks", openTaskId: "p1" } },
        }),
        expected: "/tasks?posting=p1",
        method: "push",
      },
    ];

    for (const { title, entry, expected, method } of cases) {
      vi.clearAllMocks();
      await draw([entry]);
      await open(title);
      expect(vi.mocked(router[method]).mock.calls).toEqual([[expected]]);
      act(() => tree?.unmount());
      tree = undefined;
    }
  });

  it("still goes nowhere for an event or task row when Calendar is turned off (#8376)", async () => {
    state.modules = { events: false };
    await draw([
      row("ev-off", {
        title: "Chapter meeting reminder",
        data: { target: { screen: "events", eventId: "e1" } },
      }),
      row("task-off", {
        title: "Book room due tomorrow",
        data: { target: { screen: "tasks", taskId: "t1" } },
      }),
      row("post-off", {
        title: "New task up for grabs",
        data: { target: { screen: "tasks", openTaskId: "p1" } },
      }),
    ]);
    await open("Chapter meeting reminder");
    await open("Book room due tomorrow");
    await open("New task up for grabs");
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it("leads back to everything when nothing is unread", async () => {
    await draw([row("a", { read_at: today(10) })]);
    await press("Notifications, All");
    await press(NOTIFICATIONS_WORDS.unread);
    expect(screenText(tree!)).toContain(NOTIFICATIONS_WORDS.nothingUnread);
    await press(NOTIFICATIONS_WORDS.showAll);
    expect(screenText(tree!)).toContain("Notification a");
  });

  it("opens an approver's logged-hours notice on Waiting for review, not Profile (#7897)", async () => {
    await draw([
      row("a", {
        title: "Jordan Ellis logged 2 service hours",
        data: { target: { screen: "activity", view: "hours" } },
      }),
    ]);
    await open("logged 2 service hours");
    expect(vi.mocked(router.push).mock.calls).toEqual([
      [expect.stringMatching(/page=points-and-hours&view=service-review$/)],
    ]);
  });

  it("opens suggested tasks on their minutes, and last year's on Tasks (#7811)", async () => {
    const suggestions = (target: Record<string, unknown>) => ({
      target: { screen: "ai_suggestions", ...target },
    });
    await draw([
      row("a", {
        title: "3 suggested tasks to review",
        data: suggestions({ sourceType: "meeting", sourceId: "m1" }),
      }),
      row("b", {
        title: "Tasks from last year",
        data: suggestions({ sourceType: "event", sourceId: "e-2025" }),
      }),
    ]);
    await open("3 suggested tasks to review");
    expect(vi.mocked(router.push).mock.calls).toEqual([
      [minutesArrivalRoute("m1")],
    ]);
    comeBack();
    await open("Tasks from last year");
    expect(vi.mocked(router.push).mock.calls.at(-1)).toEqual(["/tasks"]);
  });

  // Web opens both; the phone doesn't yet (#8153).
  it("opens Calendar for minutes that name no event, and nothing for a message Frapp sent", async () => {
    await draw([
      row("a", {
        title: "Recording may have stopped",
        data: { target: { screen: "events", meetingId: "m1" } },
      }),
      row("b", {
        title: "Poll closed",
        data: {
          target: { screen: "chat", channelId: "c1" },
          senderId: SYSTEM_SENDER_ID,
        },
      }),
    ]);
    await open("Recording may have stopped");
    expect(vi.mocked(router.dismissTo).mock.calls).toEqual([["/calendar"]]);
    comeBack();
    await open("Poll closed");
    expect(state.markRead.mock.calls).toEqual([["a"], ["b"]]);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).toHaveBeenCalledTimes(1);
  });

  describe("tells what a press opened (#8969)", () => {
    let recorded: ReturnType<typeof recordRows>;
    const comesUp = (screen: string) => {
      vi.advanceTimersByTime(200);
      recorded.recorder.screenOpened(screen, 250);
      recorded.recorder.screenShown();
    };
    const told = async () => {
      const rows = await recorded.rows();
      expect(recorded.broke).not.toHaveBeenCalled();
      return rows
        .filter((row) => row.name === "notification-opened")
        .map(({ facts, outcome, code, screen }) => [
          facts?.category,
          facts?.was,
          code ?? outcome,
          screen,
        ]);
    };
    const pressed = async (over: Partial<Row>) => {
      await draw([row("a", { title: "Something new", ...over })]);
      await open("Something new");
    };
    beforeEach(() => {
      vi.useFakeTimers({ now: NOW });
      recorded = recordRows();
      recorded.recorder.screenOpened("notifications", 0);
      recorded.recorder.screenShown();
    });
    afterEach(() => setRecorder(null));

    it("the screen it promised, however often it was tapped", async () => {
      await pressed({
        data: {
          category: "events",
          target: { screen: "events", eventId: "e1" },
        },
      });
      await open("Something new");
      comesUp("event/id");
      expect(await told()).toEqual([["events", "open", "ok", "event/id"]]);
    });

    it.each([
      [
        "screen",
        { category: "events", target: { screen: "events", eventId: "e1" } },
        "event/id",
      ],
      [
        "tab",
        { category: "points", target: { screen: "points" } },
        "profile/open",
      ],
    ])(
      "the first of three rows pressed before its %s came up, the one that opened and is read",
      async (_what, data, screen) => {
        await draw([
          row("a", { title: "The first", data }),
          row("b", {
            title: "Book the room",
            data: {
              category: "tasks",
              target: { screen: "tasks", taskId: "t1" },
            },
          }),
          // It opens nothing.
          row("c", {
            title: "Something later",
            data: { category: "billing", target: { screen: "not_built_yet" } },
          }),
        ]);
        await open("The first");
        await open("Book the room");
        await open("Something later");
        const opened = [router.push, router.dismissTo].flatMap(
          (each) => vi.mocked(each).mock.calls,
        );
        expect(opened).toHaveLength(1);
        expect(state.markRead.mock.calls).toEqual([["a"]]);
        comesUp(screen);
        expect(await told()).toEqual([[data.category, "open", "ok", screen]]);
      },
    );

    it("the tab it promised, as one press, when it was tapped twice", async () => {
      await pressed({
        data: { category: "points", target: { screen: "points" } },
      });
      await open("Something new");
      expect(router.dismissTo).toHaveBeenCalledOnce();
      comesUp("profile/open");
      expect(await told()).toEqual([["points", "open", "ok", "profile/open"]]);
    });

    it("another screen than it promised", async () => {
      await pressed({
        data: {
          category: "events",
          target: { screen: "events", eventId: "e1" },
        },
      });
      comesUp("chat");
      expect(await told()).toEqual([
        ["events", "open", "wrong-screen", "chat"],
      ]);
    });

    // The phone's own shortcuts (#8153).
    it.each([
      [
        "Calendar for minutes that name no event",
        "events",
        { target: { screen: "events", meetingId: "m1" } },
        "calendar",
      ],
      [
        "nothing for a message Frapp sent",
        "chat",
        {
          target: { screen: "chat", channelId: "c1" },
          senderId: SYSTEM_SENDER_ID,
        },
        null,
      ],
    ])("%s, which is the wrong screen", async (_name, category, data, up) => {
      await pressed({ data: { category, ...data } });
      if (up) comesUp(up);
      expect(await told()).toEqual([
        [category, "open", "wrong-screen", up ?? "notifications"],
      ]);
    });

    it("the list itself, for one that promises no screen", async () => {
      await pressed({ data: { category: "moderation" } });
      const [row] = (await recorded.rows()).filter(
        ({ name }) => name === "notification-opened",
      );
      // Being muted is a quiet thing: neither who nor where.
      expect(row).toMatchObject({
        outcome: "ok",
        quiet: true,
        screen: undefined,
        facts: undefined,
      });
    });
  });
});
