import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  notificationDestination,
  type NotificationDestination,
} from "@repo/hooks/notification-rows";
import type { NotificationRow } from "@repo/hooks/use-notification-list";
import {
  setRecorder,
  type createRecorder,
  type PressedNotification,
} from "@repo/observability/identified-posthog";
import { NOTIFICATIONS_WORDS, EMPTY_PLACES } from "@repo/validation";
import { settingsPageById, settingsPagePath } from "@repo/hooks/settings-pages";

type Row = {
  id: string;
  title: string;
  body?: string | null;
  read_at?: string | null;
  created_at: string;
  data?: Record<string, unknown>;
};
const state = vi.hoisted(() => ({
  rows: undefined as Row[] | undefined,
  isError: false,
  markOne: vi.fn(),
  markAll: vi.fn(),
  toast: vi.fn(),
  names: {} as Record<string, string>,
  modules: { events: true } as Record<string, boolean>,
  permissions: ["members:view"],
}));

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (...args: unknown[]) => state.toast(...args),
  ),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@repo/hooks", () => ({
  useCurrentChapter: () => ({
    data: { id: "c1", kind: "chapter", enabled_modules: state.modules },
  }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-notifications", () => ({
  useNotifications: () => ({
    data: state.rows,
    isError: state.isError,
    error: state.isError ? new TypeError("Failed to fetch") : null,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useMarkNotificationRead: () => ({ mutate: state.markOne }),
  useMarkNotificationsRead: () => ({ mutate: state.markAll, isPending: false }),
}));
vi.mock("@repo/hooks/use-members", () => ({
  useMemberDisplayNames: () => ({
    byId: state.names,
    nameFor: (id: string) => state.names[id] ?? null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { Bell, openEntry } from "./bell";
import { moveScreenFor } from "./move-screen";
import { emojiSources, notoPath } from "@/tests/emoji";

const now = new Date().toISOString();
const row = (id: string, readAt: string | null): Row => ({
  id,
  title: `Reminder ${id}`,
  body: "Chapter meeting at 7",
  read_at: readAt,
  created_at: now,
});

async function openBell(name: RegExp | string = /Notifications/) {
  const user = userEvent.setup();
  render(<Bell onNavigate={vi.fn()} />);
  await user.click(screen.getByRole("button", { name }));
  return {
    user,
    panel: await screen.findByRole("dialog", { name: "Notifications" }),
  };
}

/** The bell and its panel (R10Bell, R15Shell's empty bell), as drawn. */
describe("the bell", () => {
  beforeEach(() => {
    state.rows = [];
    state.isError = false;
    state.markOne.mockReset();
    state.markAll.mockReset();
    state.toast.mockReset();
    state.names = {};
    state.modules = { events: true };
  });

  it("says how many are unread in its name, and nothing when none are", () => {
    state.rows = [row("1", null), row("2", null), row("3", now)];
    const { unmount } = render(<Bell onNavigate={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: "Notifications, 2 unread" }),
    ).toBeInTheDocument();
    unmount();
    state.rows = [row("3", now)];
    render(<Bell onNavigate={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: "Notifications" }),
    ).toBeInTheDocument();
  });

  it("closes on a click outside (#6673)", async () => {
    const { user } = await openBell();
    await user.click(document.body);
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Notifications" }),
      ).toBeNull(),
    );
  });

  it("shows its empty place, with nothing to mark read", async () => {
    const { panel } = await openBell();
    expect(panel).toHaveTextContent(EMPTY_PLACES.notifications.line);
    expect(
      within(panel).getByRole("button", {
        name: NOTIFICATIONS_WORDS.markAllRead,
      }),
    ).toBeDisabled();
  });

  it("draws Frapp's own mark on what Frapp answered (#8869)", async () => {
    state.rows = [
      {
        ...row("1", null),
        title: "Frapp answered your suggestion",
        data: { target: { screen: "suggestions", suggestionId: "s1" } },
      },
    ];
    const { panel } = await openBell();
    // The mark is for the eye only, so it is found as a hidden picture: the
    // row's own words name Frapp.
    expect(
      within(panel).getByRole("img", { name: "Frapp", hidden: true }),
    ).toBeInTheDocument();
    expect(within(panel).getByText("Frapp", { selector: "b" })).toBeVisible();
  });

  it("lists today's under Today, and marks an unread one", async () => {
    state.rows = [row("1", null)];
    const { panel } = await openBell("Notifications, 1 unread");
    const today = within(panel).getByRole("region", {
      name: NOTIFICATIONS_WORDS.today,
    });
    expect(
      within(today).getByRole("button", { name: /^Unread, .*Reminder 1/ }),
    ).toBeInTheDocument();
  });

  it("draws emoji in a row's line as Noto's, keeping the words (#6735)", async () => {
    state.rows = [{ ...row("1", null), body: "Sam: see you there 🎉" }];
    const { panel } = await openBell("Notifications, 1 unread");
    const entry = within(panel).getByRole("button", { name: /Reminder 1/ });
    expect(entry).toHaveTextContent("Sam: see you there 🎉");
    expect(entry.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f389.png",
    );
  });

  it("draws emoji in the name in a row's title as Noto's, keeping the words (#6796)", async () => {
    state.names = { sam: "Sam 🏈" };
    state.rows = [
      {
        ...row("1", null),
        title: "Sam 🏈 in #Social",
        body: null,
        data: { target: { screen: "chat" }, senderId: "sam" },
      },
    ];
    const { panel } = await openBell("Notifications, 1 unread");
    const name = within(panel).getByText(/^Sam/, { selector: "b" });
    expect(name).toHaveTextContent("Sam 🏈");
    expect(emojiSources(name)).toEqual([notoPath("🏈")]);
  });

  it("draws emoji in a title with no name in it as Noto's (#6796)", async () => {
    state.rows = [
      { ...row("1", null), title: "Social 🎉 has a new event", body: null },
    ];
    const { panel } = await openBell("Notifications, 1 unread");
    const entry = within(panel).getByRole("button", { name: /Social/ });
    expect(entry).toHaveTextContent("Social 🎉 has a new event");
    expect(emojiSources(entry)).toEqual([notoPath("🎉")]);
  });

  it("draws emoji around the name in a row's title as Noto's (#6796)", async () => {
    state.names = { sam: "Sam" };
    state.rows = [
      {
        ...row("1", null),
        title: "Sam in #Social 🎉",
        body: null,
        data: { target: { screen: "chat" }, senderId: "sam" },
      },
    ];
    const { panel } = await openBell("Notifications, 1 unread");
    const entry = within(panel).getByRole("button", { name: /Social/ });
    expect(
      within(entry).getByText("Sam", { selector: "b" }),
    ).toBeInTheDocument();
    expect(emojiSources(entry)).toEqual([notoPath("🎉")]);
  });

  it("filters to unread, and offers the way back when nothing is", async () => {
    state.rows = [{ ...row("1", now), data: { target: { screen: "events" } } }];
    const { user, panel } = await openBell();
    await user.click(
      within(panel).getByRole("button", { name: NOTIFICATIONS_WORDS.unread }),
    );
    expect(panel).toHaveTextContent(NOTIFICATIONS_WORDS.nothingUnread);
    await user.click(
      within(panel).getByRole("button", { name: NOTIFICATIONS_WORDS.showAll }),
    );
    expect(
      within(panel).getByRole("button", { name: /Reminder 1/ }),
    ).toBeInTheDocument();
  });

  it("marks everything read in one press", async () => {
    state.rows = [row("1", null), row("2", null)];
    const { user, panel } = await openBell("Notifications, 2 unread");
    await user.click(
      within(panel).getByRole("button", {
        name: NOTIFICATIONS_WORDS.markAllRead,
      }),
    );
    expect(state.markAll).toHaveBeenCalledTimes(1);
  });

  it("shows an error toast when Mark all read fails (#8376)", async () => {
    state.rows = [row("1", null)];
    state.markAll.mockImplementationOnce(
      (_vars: unknown, options?: { onError?: (error: unknown) => void }) => {
        options?.onError?.(new TypeError("Failed to fetch"));
      },
    );
    const { user, panel } = await openBell("Notifications, 1 unread");
    await user.click(
      within(panel).getByRole("button", {
        name: NOTIFICATIONS_WORDS.markAllRead,
      }),
    );
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringContaining(NOTIFICATIONS_WORDS.markAllReadFailed),
      }),
    );
  });

  it("opens a new member's notice on their page when the roster holds them (3D7)", async () => {
    state.names = { "u-new": "Jordan Ellis" };
    state.rows = [
      {
        ...row("1", null),
        title: "Jordan Ellis joined",
        data: { target: { screen: "members" }, memberUserId: "u-new" },
      },
    ];
    const onNavigate = vi.fn();
    const user = userEvent.setup();
    render(<Bell onNavigate={onNavigate} />);
    await user.click(
      screen.getByRole("button", { name: "Notifications, 1 unread" }),
    );
    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    await user.click(within(panel).getByRole("button", { name: /joined/ }));
    expect(onNavigate).toHaveBeenCalledWith("/members?member=u-new");
  });

  it("reads a notice with nowhere to go, staying open, and draws no door once it is read (#6672)", async () => {
    const unknown = { target: { screen: "not_built_yet" } };
    state.rows = [
      { ...row("1", null), title: "Payment received", data: unknown },
    ];
    const onNavigate = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(<Bell onNavigate={onNavigate} />);
    await user.click(
      screen.getByRole("button", { name: "Notifications, 1 unread" }),
    );
    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    await user.click(
      within(panel).getByRole("button", { name: /Payment received/ }),
    );
    expect(state.markOne).toHaveBeenCalledWith("1");
    expect(onNavigate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Notifications" }),
    ).toBeInTheDocument();
    unmount();

    // Read while the panel is open, it stays a button, so a keyboard
    // press doesn't drop focus to the page.
    let rerenderOpen = () => {};
    state.rows = [
      { ...row("1", null), title: "Payment received", data: unknown },
    ];
    const kept = render(<Bell onNavigate={vi.fn()} />);
    rerenderOpen = () => kept.rerender(<Bell onNavigate={vi.fn()} />);
    await user.click(
      screen.getByRole("button", { name: "Notifications, 1 unread" }),
    );
    const press = within(
      await screen.findByRole("dialog", { name: "Notifications" }),
    ).getByRole("button", { name: /Payment received/ });
    press.focus();
    await user.keyboard("{Enter}");
    state.rows = [
      { ...row("1", now), title: "Payment received", data: unknown },
    ];
    rerenderOpen();
    expect(
      within(screen.getByRole("dialog", { name: "Notifications" })).getByRole(
        "button",
        { name: /Payment received/ },
      ),
    ).toHaveFocus();
    kept.unmount();

    state.rows = [
      { ...row("1", now), title: "Payment received", data: unknown },
    ];
    const opened = await openBell();
    expect(
      within(opened.panel).queryByRole("button", { name: /Payment received/ }),
    ).toBeNull();
    expect(opened.panel).toHaveTextContent("Payment received");
  });

  it("opens Plan and billing from a billing notice (#8877)", async () => {
    state.rows = [
      {
        ...row("1", null),
        title: "Card declined",
        data: { target: { screen: "billing" } },
      },
    ];
    const onNavigate = vi.fn();
    const user = userEvent.setup();
    render(<Bell onNavigate={onNavigate} />);
    await user.click(
      screen.getByRole("button", { name: "Notifications, 1 unread" }),
    );
    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    await user.click(
      within(panel).getByRole("button", { name: /Card declined/ }),
    );
    expect(onNavigate).toHaveBeenCalledWith(
      settingsPagePath(settingsPageById("billing")),
    );
  });

  it("opens the role's page from a new role's notice (#6598)", async () => {
    state.rows = [
      {
        ...row("1", null),
        title: "You’re now Treasurer",
        body: "Change treasurer@example.com’s password",
        data: { target: { screen: "roles", roleId: "r-1" } },
      },
    ];
    const onNavigate = vi.fn();
    const user = userEvent.setup();
    render(<Bell onNavigate={onNavigate} />);
    await user.click(
      screen.getByRole("button", { name: "Notifications, 1 unread" }),
    );
    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    expect(panel.querySelector("[data-symbol=roles]")).not.toBeNull();
    await user.click(
      within(panel).getByRole("button", { name: /You’re now Treasurer/ }),
    );
    expect(onNavigate).toHaveBeenCalledWith(
      "/settings/chapter/roles?view=role&item=r-1",
    );
  });

  it("draws a notice's symbol from the shared table, on a round tile (#6672)", async () => {
    state.rows = [
      {
        ...row("1", now),
        title: "Payment received",
        data: { target: { screen: "billing" } },
      },
    ];
    const { panel } = await openBell();
    expect(panel.querySelector("[data-symbol=billing]")).not.toBeNull();
    expect(panel.querySelector("[data-symbol=notifications]")).toBeNull();
    // Round, for a thing no person is behind.
    expect(panel.querySelector('[role="img"]')).toHaveClass("ui-face-frame");
    expect(panel.querySelector(".ui-face-frame--shape-thing")).toBeNull();
  });

  it("puts the kind's badge on a person's face, and says the kind in words (#6672)", async () => {
    state.names = { maya: "Maya Kim" };
    state.rows = [
      {
        ...row("1", null),
        title: "Maya Kim mentioned you in #general",
        body: null,
        data: {
          target: { screen: "chat", channelId: "c1" },
          senderId: "maya",
          mentioned: true,
        },
      },
    ];
    const { panel } = await openBell("Notifications, 1 unread");
    expect(panel.querySelector(".ui-face-badge")).toHaveTextContent("@");
    expect(
      within(panel).getByRole("button", {
        name: /^Unread, Mentioned you, Maya Kim mentioned you in #general, /,
      }),
    ).toBeInTheDocument();
  });

  it("goes nowhere this member's shell doesn't have, as the phone (#6672)", async () => {
    state.modules = { events: false };
    const events = { target: { screen: "events" } };
    state.rows = [
      { ...row("1", now), title: "Chapter is tomorrow", data: events },
    ];
    const { panel } = await openBell();
    expect(
      within(panel).queryByRole("button", { name: /Chapter is tomorrow/ }),
    ).toBeNull();
    expect(panel).toHaveTextContent("Chapter is tomorrow");
  });

  it("draws each badge and notice symbol the shared rule names (#6672)", async () => {
    const chat = (chatKind: string, senderId: string | null = "sam") => ({
      target: { screen: "chat", channelId: `c-${chatKind}-${senderId}` },
      chatKind,
      ...(senderId ? { senderId } : {}),
    });
    state.names = { sam: "Sam" };
    state.rows = [
      { ...row("1", now), title: "Sam", data: chat("dm") },
      { ...row("2", now), title: "Sam in #general", data: chat("group") },
      { ...row("3", now), title: "Sam in #news", data: chat("announcement") },
      { ...row("4", now), title: "Notice", data: chat("announcement", null) },
    ];
    const { panel } = await openBell();
    const badgeOf = (title: string) =>
      within(panel)
        .getByRole("button", { name: new RegExp(`, ${title}, `) })
        .querySelector(".ui-face-badge svg")
        ?.getAttribute("data-symbol");
    expect(badgeOf("Sam")).toBe("messages");
    expect(badgeOf("Sam in #general")).toBe("chat");
    expect(badgeOf("Sam in #news")).toBe("announcement");
    expect(
      panel.querySelectorAll(".ui-face-frame > [data-symbol=announcement]"),
    ).toHaveLength(1);
  });

  it("says plainly when the list didn't load", async () => {
    state.rows = undefined;
    state.isError = true;
    const { panel } = await openBell();
    expect(panel).toHaveTextContent(NOTIFICATIONS_WORDS.failed);
  });
});

/** Where a notice opens (#6450): a chat notice at its message. */
function entryAddress(row: NotificationRow): string | null {
  const go = vi.fn<(address: string) => void>();
  openEntry(row, "open", go);
  return go.mock.lastCall?.[0] ?? null;
}

/** Where it opens from the bell, which knows the places and people there are. */
async function bellAddress(
  data: Record<string, unknown>,
): Promise<string | null> {
  state.rows = [{ ...row("n1", null), data }];
  const go = vi.fn<(address: string) => void>();
  const user = userEvent.setup();
  const { unmount } = render(<Bell onNavigate={go} />);
  await user.click(screen.getByRole("button", { name: /Notifications/ }));
  await user.click(screen.getByRole("button", { name: /Reminder n1/ }));
  unmount();
  return go.mock.lastCall?.[0] ?? null;
}

describe("where a notice opens", () => {
  beforeEach(() => {
    state.names = { "u-1": "Maya Kim" };
  });
  afterEach(() => {
    state.names = {};
    state.modules = { events: true };
    state.permissions = ["members:view"];
  });

  const chat = (data: Record<string, unknown>, column: string | null = null) =>
    entryAddress({
      id: "n1",
      title: "Maya Kim mentioned you",
      created_at: now,
      chat_message_id: column,
      data,
    });

  it("opens a chat notice in its conversation, at the message it is about", () => {
    expect(
      chat(
        { target: { screen: "chat", channelId: "c1" }, mentioned: true },
        "m7",
      ),
    ).toBe("/chat?channel=c1&message=m7");
  });

  it("opens a thread reply's notice in its thread, at the reply (#7194)", () => {
    expect(
      chat(
        { target: { screen: "chat", channelId: "c1", threadRootId: "root" } },
        "reply-3",
      ),
    ).toBe("/chat?channel=c1&thread=root&message=reply-3");
  });

  it("opens the conversation alone for a notice tied to no message", () => {
    expect(chat({ target: { screen: "chat", channelId: "c1" } })).toBe(
      "/chat?channel=c1",
    );
  });

  it("opens the board on the suggestion Frapp answered (#8869)", () => {
    expect(
      entryAddress({
        id: "n-suggestion",
        title: "Frapp answered your suggestion",
        created_at: now,
        data: { target: { screen: "suggestions", suggestionId: "s1" } },
      }),
    ).toBe("/suggestions?suggestion=s1");
  });

  it("opens the page of its kind when a notice names no item", () => {
    expect(
      entryAddress({
        id: "n2",
        title: "Task due",
        created_at: now,
        data: { target: { screen: "tasks" } },
      }),
    ).toBe("/events");
    expect(
      entryAddress({
        id: "n2b",
        title: "Event updated",
        created_at: now,
        data: { target: { screen: "events" } },
      }),
    ).toBe("/events");
  });

  it.each([
    ["an event", { screen: "events", eventId: "e1" }, "/events?event=e1"],
    ["a task", { screen: "tasks", taskId: "t1" }, "/events?task=t1"],
    [
      "an open-task posting",
      { screen: "tasks", openTaskId: "p1" },
      "/events?view=tasks&whose=chapter&posting=p1",
    ],
  ])(
    "opens %s on its own page, and nowhere with Calendar off (#8376)",
    async (_what, target, address) => {
      expect(await bellAddress({ target })).toBe(address);
      state.modules = { events: false };
      expect(await bellAddress({ target })).toBeNull();
    },
  );

  it("opens suggested tasks on their minutes, and last year's on Calendar's Tasks (#7811)", () => {
    const suggestions = (target: Record<string, unknown>) =>
      entryAddress({
        id: "n3",
        title: "3 suggested tasks to review",
        created_at: now,
        data: { target: { screen: "ai_suggestions", ...target } },
      });
    // The minutes' address hands them to their event's page or their own.
    expect(suggestions({ sourceType: "meeting", sourceId: "m1" })).toBe(
      "/meetings/m1",
    );
    expect(suggestions({ sourceType: "event", sourceId: "ev-2025" })).toBe(
      "/events?view=tasks",
    );
    expect(suggestions({})).toBe("/events?view=tasks");
  });

  it("opens who asked to join a council over its members, not Invited (#9332)", async () => {
    expect(
      await bellAddress({ target: { screen: "members", view: "invited" } }),
    ).toBe("/members?asks=actives");
  });

  it("opens a new member's page, and your Points or Hours (3D7, #7439)", async () => {
    const joined = { target: { screen: "members" } };
    expect(await bellAddress({ ...joined, memberUserId: "u-1" })).toBe(
      "/members?member=u-1",
    );
    // A join that names no one, or someone not in the chapter ("asked for
    // a new invite"), opens the Directory.
    expect(await bellAddress(joined)).toBe("/members");
    expect(await bellAddress({ ...joined, memberUserId: "u-stranger" })).toBe(
      "/members",
    );
    // Without the roster (the desktop app's system notices): the Directory.
    expect(
      entryAddress({
        id: "n5",
        title: "Joined",
        created_at: now,
        data: { target: { screen: "members" }, memberUserId: "u-1" },
      }),
    ).toBe("/members");
    expect(await bellAddress({ target: { screen: "service" } })).toBe(
      "/profile?open=service",
    );
    // A member who can't see the Directory: nowhere.
    state.permissions = [];
    expect(await bellAddress({ ...joined, memberUserId: "u-1" })).toBeNull();
    // Your Profile is everyone's.
    expect(await bellAddress({ target: { screen: "points" } })).toBe(
      "/profile?open=points",
    );
  });

  it("opens a minutes notice on the minutes, whether or not it names their event (3B12, #7809)", async () => {
    const minutes = (target: Record<string, unknown>) =>
      bellAddress({ target: { screen: "events", ...target } });
    expect(await minutes({ eventId: "e1", meetingId: "m1" })).toBe(
      "/meetings/m1",
    );
    expect(await minutes({ meetingId: "m1" })).toBe("/meetings/m1");
    // Calendar off: nowhere, as any Calendar notice.
    state.modules = { events: false };
    expect(await minutes({ eventId: "e1", meetingId: "m1" })).toBeNull();
    expect(await minutes({ meetingId: "m1" })).toBeNull();
  });
});

/** What a row opens stands over the page the bell was pressed on. */
describe("where what a notice opens stands", () => {
  beforeEach(() => {
    state.permissions = ["*"];
    state.names = {};
  });
  afterEach(() => {
    state.permissions = ["members:view"];
  });

  const pressOver = async (target: Record<string, unknown>) => {
    state.rows = [{ ...row("n1", null), data: { target } }];
    inShell({
      at: "/photos",
      draw: ({ address }) => <h1>{address}</h1>,
      sidebar: (open) => <Bell onNavigate={open} />,
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    await user.click(screen.getByRole("button", { name: /Reminder n1/ }));
  };

  it.each([
    ["an event", "side", { screen: "events", eventId: "e1" }],
    ["a task", "side", { screen: "tasks", taskId: "t1" }],
    ["a posted job", "side", { screen: "tasks", openTaskId: "p1" }],
    [
      "an event's minutes",
      "middle",
      { screen: "events", eventId: "e1", meetingId: "m1" },
    ],
    ["minutes", "middle", { screen: "events", meetingId: "m1" }],
    ["your points", "side", { screen: "points" }],
    ["a prospect", "side", { screen: "rush", candidateId: "p1" }],
    ["a suggestion", "side", { screen: "suggestions", suggestionId: "s1" }],
  ])("opens %s at the %s, and Back closes it", async (_what, at, target) => {
    await pressOver(target);
    await waitFor(() => expect(screen.getAllByRole("heading")).toHaveLength(2));
    const { address } = shown();
    expect(spotOf(screen.getByText(address))).toBe(at);
    expect(spotOf(screen.getByText("/photos"))).toBe(
      at === "side" ? "middle" : "side",
    );
    await goBack();
    expect(shown()).toMatchObject({ address: "/photos", over: null });
  });

  it.each([
    ["several tasks", { screen: "ai_suggestions" }],
    ["who asked to join", { screen: "members", view: "invited" }],
    ["a council's chapters", { screen: "council_chapters" }],
    ["a place", { screen: "events" }],
  ])("goes to the page of %s, whole", async (_what, target) => {
    await pressOver(target);
    await waitFor(() => expect(shown().address).not.toBe("/photos"));
    expect(shown()).toMatchObject({ size: "middle", over: null });
    await goBack();
    expect(shown().address).toBe("/photos");
  });
});

describe("an approver's logged-hours notice (#7897)", () => {
  it("opens every entry waiting beside the page, not Profile", () => {
    expect(
      entryAddress({
        id: "n6",
        title: "Maya Kim logged 2 service hours",
        created_at: now,
        data: { target: { screen: "activity", view: "hours" } },
      }),
    ).toBe("/service-review");
  });
});

describe("what the recorder is told of a press", () => {
  /** What was said, in order. */
  let said: unknown[];
  let pressed: PressedNotification[];
  beforeEach(() => {
    said = [];
    pressed = [];
    state.names = { "u-1": "Maya Kim" };
    setRecorder({
      uiEvent: vi.fn(),
      notificationPressed: (tell: () => PressedNotification) => {
        pressed.push(tell());
        said.push("pressed");
        return {
          went: () => said.push("went"),
          stayed: () => said.push("stayed"),
        };
      },
    } as unknown as ReturnType<typeof createRecorder>);
  });
  afterEach(() => {
    setRecorder(null);
    window.history.replaceState(null, "", "/");
  });
  const notice = (data: Record<string, unknown>) => ({
    ...row("n1", null),
    data,
  });
  const go = (address: string) => said.push(address);

  it("hears where the member is sent before they are", async () => {
    const chat = { target: { screen: "chat", channelId: "c1" } };
    state.rows = [notice({ category: "chat", ...chat })];
    const user = userEvent.setup();
    render(<Bell onNavigate={go} />);
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    await user.click(screen.getByRole("button", { name: /Reminder n1/ }));
    expect(said).toEqual(["pressed", "went", "/chat?channel=c1"]);
    expect(pressed[0]).toMatchObject({
      category: "chat",
      was: "open",
      promises: ["chat/channel", "messages/channel"],
      quiet: false,
    });
  });

  it("hears that nothing opens for one with nowhere to go", () => {
    openEntry(notice({ target: { screen: "discord_import" } }), "open", go);
    expect(said).toEqual(["pressed", "stayed"]);
  });

  it("hears that one promised nothing when its place is off here", async () => {
    state.modules = { events: false };
    const task = { target: { screen: "tasks", taskId: "t1" } };
    expect(await bellAddress({ category: "tasks", ...task })).toBeNull();
    state.modules = { events: true };
    expect(said).toEqual(["pressed", "stayed"]);
    expect(pressed[0]).toMatchObject({ category: "tasks", promises: null });
  });

  it("hears that nothing opens for what is in front already", () => {
    window.history.replaceState(null, "", "/chat?channel=c1");
    const chat = { target: { screen: "chat", channelId: "c1" } };
    openEntry(notice(chat), "open", go);
    expect(said).toEqual(["pressed", "stayed", "/chat?channel=c1"]);

    said = [];
    const at = { ...notice(chat), chat_message_id: "m1" };
    openEntry(at, "open", go);
    expect(said).toEqual(["pressed", "went", "/chat?channel=c1&message=m1"]);
  });

  it("hears that no page opens for a member, whose card stands over this one", async () => {
    state.names = { "u-1": "Jordan Ellis" };
    await bellAddress({ target: { screen: "members" }, memberUserId: "u-1" });
    expect(said).toEqual(["pressed", "stayed"]);
  });

  it("tells one press from the next, and a window that was behind", () => {
    const task = { target: { screen: "tasks", taskId: "t1" } };
    openEntry(notice(task), "behind", go);
    openEntry(notice(task), "open", go);
    expect(pressed.map(({ was }) => was)).toEqual(["behind", "open"]);
    expect(pressed[0]!.id).not.toBe(pressed[1]!.id);
  });

  // One notice for each thing that opens. Minutes are drawn by
  // Calendar's pages, so where they open is `calendar-record.spec.tsx`'s.
  const target = (screen: string, more = {}) => ({
    target: { screen, ...more },
  });
  const notices: Record<
    Exclude<NotificationDestination["to"], "minutes" | "member">,
    Record<string, unknown>
  > = {
    chat: target("chat", { channelId: "c1", threadRootId: "m1" }),
    "message-request": target("chat", { requestId: "q1" }),
    reports: target("chat_reports"),
    "school-and-council": target("council_link"),
    "council-chapters": target("council_chapters"),
    suggestion: target("suggestions", { suggestionId: "s1" }),
    event: target("events", { eventId: "e1" }),
    task: target("tasks", { taskId: "t1" }),
    posting: target("tasks", { openTaskId: "p1" }),
    tasks: target("ai_suggestions"),
    profile: target("points"),
    "service-review": target("activity", { view: "hours" }),
    "join-requests": target("members", { view: "invited" }),
    billing: target("billing"),
    role: target("roles", { roleId: "r1" }),
    "card-channel": target("rush_settings"),
    "bid-vote": target("bid_vote", { voteId: "v1" }),
    prospect: target("rush", { candidateId: "p1" }),
    bounties: target("rush", { view: "bounties" }),
    place: target("members"),
  };
  it.each(Object.entries(notices))(
    "opens %s on a screen that is it",
    (to, data) => {
      const it = notice(data);
      expect(notificationDestination(it)?.to).toBe(to);
      openEntry(it, "open", go);
      const address = new URL(said.at(-1) as string, window.location.href);
      const { screen } = moveScreenFor(address.pathname, address.search);
      expect(
        pressed[0]!.promises!.filter((each) =>
          `${screen}/`.startsWith(`${each}/`),
        ),
      ).not.toEqual([]);
    },
  );
});
