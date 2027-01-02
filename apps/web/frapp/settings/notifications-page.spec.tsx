import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inSettings } from "@/tests/in-settings";

type Query<T> = {
  data: T | undefined;
  isError?: boolean;
  error?: unknown;
  refetch?: () => void;
};

const state = vi.hoisted(() => ({
  council: false,
  offline: false,
  chapterId: "ch-1" as string | null,
  permissions: ["*"] as string[],
  settings: {} as Query<Record<string, unknown>>,
  preferences: {} as Query<{ category: string; is_enabled: boolean }[]>,
  level: "every" as string | undefined,
  channelPrefs: [] as {
    channel_id: string;
    level: string;
    set_on_channel?: boolean;
  }[],
  saveSettings: vi.fn(),
  savePreference: vi.fn(),
  saveLevel: vi.fn(),
  pickConversation: vi.fn(),
  refetchSettings: vi.fn(),
  refetchPreferences: vi.fn(),
  levelFailed: false,
  conversationsFailed: false,
  retryConversations: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks/tenant-kind", () => ({
  useIsCouncil: () => state.council,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useUserSettings: () => ({
      ...state.settings,
      refetch: state.refetchSettings,
    }),
    useUpdateUserSettings: () => ({
      mutateAsync: state.saveSettings,
      isPending: false,
    }),
    useActiveChapterId: () => state.chapterId,
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    usePermissionList: () => state.permissions,
    useNotificationPreferences: () => ({
      ...state.preferences,
      refetch: state.refetchPreferences,
    }),
    useUpdateNotificationPreference: () => ({
      mutateAsync: state.savePreference,
    }),
    useChapterChatLevel: () => ({
      data: state.levelFailed ? undefined : state.level,
      isError: state.levelFailed,
      refetch: vi.fn(),
    }),
    useSetChapterChatLevel: () => ({
      mutateAsync: state.saveLevel,
      isPending: false,
    }),
    useChangedConversations: () => ({
      known: !state.conversationsFailed,
      failed: state.conversationsFailed,
      retry: state.retryConversations,
      changed: actual.conversationsYouChanged(
        state.channelPrefs as Parameters<
          typeof actual.conversationsYouChanged
        >[0],
        [
          { id: "a", name: "house", type: "PUBLIC" },
          { id: "b", name: "cabinet", type: "PUBLIC" },
        ],
        (channel) => channel.name,
      ),
    }),
    useNotificationLevel: () => ({
      known: true,
      picked: "off",
      nowLabel: "Muted",
      levels: [
        { value: "follow", label: "Follow my setting" },
        { value: "off", label: "Muted" },
      ],
      pick: state.pickConversation,
    }),
  };
});

import { NotificationsPage } from "./notifications-page";

/** Settings › Notifications in the new look (3F2, #7444; R12You). */
describe("Notifications", () => {
  beforeEach(() => {
    state.offline = false;
    state.council = false;
    state.chapterId = "ch-1";
    state.permissions = ["*"];
    state.settings = {
      data: { quiet_hours_start: "23:00:00", quiet_hours_end: "08:00:00" },
    };
    state.preferences = {
      data: [{ category: "points", is_enabled: false }],
    };
    state.level = "every";
    state.levelFailed = false;
    state.conversationsFailed = false;
    state.channelPrefs = [
      { channel_id: "a", level: "off", set_on_channel: true },
      { channel_id: "b", level: "mentions", set_on_channel: true },
    ];
    for (const fn of [
      state.saveSettings,
      state.savePreference,
      state.saveLevel,
      state.pickConversation,
      state.refetchPreferences,
      state.retryConversations,
      toast,
    ]) {
      fn.mockReset();
    }
    state.saveSettings.mockResolvedValue({});
    state.savePreference.mockResolvedValue({});
    state.saveLevel.mockResolvedValue({});
  });

  it("draws R12You's rows, each showing what it is set to", () => {
    render(<NotificationsPage />);
    expect(
      screen.getByRole("button", { name: /Quiet hours, 11:00 PM to 8:00 AM/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Northfield" })).toBeVisible();
    expect(screen.getByText("1 muted, 1 only @mentions")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Events" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("switch", { name: "Points" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    // Reactions come from chat, so they sit with its settings.
    const chat = screen
      .getByRole("heading", { name: "Chat" })
      .closest("section");
    expect(
      within(chat!).getByRole("switch", { name: "Reactions" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sunday morning")).toBeInTheDocument();
    // No Save: a row saves at once.
    expect(screen.queryByRole("button", { name: /Save/ })).toBeNull();
  });

  it("gives a council only the switches it has (#5933)", () => {
    state.council = true;
    render(<NotificationsPage />);
    expect(
      screen
        .getAllByRole("switch")
        .map((row) => row.getAttribute("aria-label")),
    ).toEqual(["Reactions", "New members"]);
  });

  it("draws no empty group for a council member with no switch of its own", () => {
    state.council = true;
    state.permissions = ["members:view"];
    const { container } = render(<NotificationsPage />);
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(container.querySelector("#chapter-alerts")).toBeNull();
  });

  it("reads Off with no window, and turning on brings 10 PM to 8 AM", async () => {
    state.settings = { data: {} };
    render(<NotificationsPage />);
    await userEvent.click(
      screen.getByRole("button", { name: /Quiet hours, Off/ }),
    );
    await userEvent.click(screen.getByRole("switch", { name: "Quiet hours" }));
    expect(state.saveSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        quiet_hours_start: "22:00",
        quiet_hours_end: "08:00",
      }),
    );
  });

  it("turning quiet hours off clears the window", async () => {
    render(<NotificationsPage />);
    await userEvent.click(screen.getByRole("button", { name: /Quiet hours,/ }));
    await userEvent.click(screen.getByRole("switch", { name: "Quiet hours" }));
    expect(state.saveSettings).toHaveBeenCalledWith({
      quiet_hours_start: null,
      quiet_hours_end: null,
      quiet_hours_tz: null,
    });
  });

  it("saves a category switch at once", async () => {
    render(<NotificationsPage />);
    await userEvent.click(screen.getByRole("switch", { name: "Points" }));
    expect(state.savePreference).toHaveBeenCalledWith({
      chapter_id: "ch-1",
      category: "points",
      is_enabled: true,
    });
  });

  it("says why a switch put itself back", async () => {
    state.savePreference.mockRejectedValue(new Error("nope"));
    render(<NotificationsPage />);
    await userEvent.click(screen.getByRole("switch", { name: "Points" }));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't turn on points notifications.",
      }),
    );
  });

  it("changes nothing offline, and says so", async () => {
    state.offline = true;
    render(<NotificationsPage />);
    await userEvent.click(screen.getByRole("switch", { name: "Points" }));
    expect(state.savePreference).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      line: "You're offline. Reconnect to change this.",
      tone: "error",
    });
  });

  it("leaves out a switch only an officer gets, for a member", () => {
    state.permissions = [];
    render(<NotificationsPage />);
    expect(screen.queryByRole("switch", { name: "New members" })).toBeNull();
  });

  it("offers Retry where the switches didn't load, and retries", async () => {
    state.preferences = { data: undefined, isError: true, error: undefined };
    render(<NotificationsPage />);
    expect(screen.getByText(/didn't load/)).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /Event/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(state.refetchPreferences).toHaveBeenCalled();
  });

  it("saves a new chat level at once, and says why one put itself back", async () => {
    state.saveLevel.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<NotificationsPage />);
    await userEvent.click(
      screen.getByRole("button", { name: /^Messages, Every message/ }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: /Mentions and DMs only/ }),
    );
    expect(state.saveLevel).toHaveBeenCalledWith("mentions");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't change chat messages. No connection.",
        tone: "error",
      }),
    );
  });

  it("says the chat setting didn't load, with no picker to press", () => {
    state.levelFailed = true;
    render(<NotificationsPage />);
    expect(
      screen.getByText("Your chat setting didn't load"),
    ).toBeInTheDocument();
  });

  it("saves a new From time at once", async () => {
    render(<NotificationsPage />);
    await userEvent.click(screen.getByRole("button", { name: /Quiet hours,/ }));
    await userEvent.click(screen.getByRole("button", { name: /^From,/ }));
    await userEvent.click(
      await screen.findByRole("option", { name: "10:30 PM" }),
    );
    expect(state.saveSettings).toHaveBeenCalledWith({
      quiet_hours_start: "22:30",
    });
  });

  it("changes no quiet hours offline", async () => {
    state.offline = true;
    render(<NotificationsPage />);
    await userEvent.click(screen.getByRole("button", { name: /Quiet hours,/ }));
    await userEvent.click(screen.getByRole("switch", { name: "Quiet hours" }));
    expect(state.saveSettings).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      line: "You're offline. Reconnect to change this.",
      tone: "error",
    });
  });

  it("offers Try again where the changed conversations didn't load", async () => {
    state.conversationsFailed = true;
    render(<NotificationsPage view="conversations" />);
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(state.retryConversations).toHaveBeenCalled();
  });

  it("asks for a chapter with none picked", () => {
    state.chapterId = null;
    render(<NotificationsPage />);
    expect(
      screen.getByText("Pick a chapter to set its notifications."),
    ).toBeInTheDocument();
  });

  it("opens Conversations you changed inside the window, and comes back", async () => {
    inSettings("/settings/notifications", (level) => (
      <NotificationsPage {...level} />
    ));
    await userEvent.click(
      screen.getByRole("button", { name: "Conversations you changed" }),
    );
    const rows = screen.getAllByRole("listitem");
    expect(
      rows.map((row) => within(row).getAllByText(/./)[0]!.textContent),
    ).toEqual(["cabinet", "house"]);
    await userEvent.click(
      screen.getByRole("button", { name: "Notifications" }),
    );
    expect(
      await screen.findByRole("button", { name: "Conversations you changed" }),
    ).toBeInTheDocument();
  });

  it("says so when no conversation was changed", async () => {
    state.channelPrefs = [];
    inSettings("/settings/notifications", (level) => (
      <NotificationsPage {...level} />
    ));
    expect(screen.getByText("None")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Conversations you changed" }),
    );
    expect(screen.getByText(/You haven't changed any/)).toBeInTheDocument();
  });
});
