// @vitest-environment jsdom
import { cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { carryOver } from "@repo/chat-core/carry-over";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";

const state = vi.hoisted(() => ({
  notifications: undefined as unknown,
  unread: [] as unknown,
  channels: [] as unknown,
  prefs: [] as unknown,
  chapterId: "ch-1",
  push: vi.fn(),
  markRead: vi.fn(),
  markManyRead: vi.fn(),
  invalidateLists: vi.fn(),
  invalidateQueries: vi.fn(),
  restartParkedReads: vi.fn(() => Promise.resolve()),
  settings: undefined as unknown,
  updateSettings: vi.fn(),
  chatUp: false,
  noticesUp: false,
  landed: true,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useActiveChapterId: () => state.chapterId,
  invalidateNotificationLists: state.invalidateLists,
  useMarkNotificationsRead: () => ({ mutate: state.markManyRead }),
  useNotifications: () => ({ data: state.notifications }),
  useMarkNotificationRead: () => ({ mutate: state.markRead }),
  useUserSettings: () => ({ data: state.settings }),
  useUpdateUserSettings: () => ({ mutate: state.updateSettings }),
}));
vi.mock("@repo/hooks/shared-conversations", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/shared-conversations")
  >()),
  useAllUnread: () => ({ data: state.unread }),
  useAllChannels: () => ({ data: state.channels }),
  useAllLevels: () => ({ data: state.prefs }),
}));
const sentry = vi.hoisted(() => ({ setTag: vi.fn(), captureMessage: vi.fn() }));
vi.mock("@sentry/nextjs", () => sentry);
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: state.invalidateQueries }),
}));
vi.mock("./parked-reads", () => ({
  restartParkedReads: state.restartParkedReads,
  readsLanded: () => state.landed,
}));
vi.mock("@repo/hooks/chat-feed", () => ({ isChatFeedUp: () => state.chatUp }));
vi.mock("@/lib/realtime/use-realtime-table", () => ({
  isRealtimeTableLive: (table: string, scopeId: string) =>
    table === "notifications" && scopeId === "user-1" && state.noticesUp,
}));
vi.mock("@/lib/auth/use-frapp-user", () => ({
  useFrappUser: () => ({ userId: "user-1" }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
}));

import { DesktopRuntime } from "./desktop-runtime";
import {
  DESKTOP_ASLEEP_MS,
  DESKTOP_QUIET_ROUNDS,
  DESKTOP_REFRESH_MS,
  useDesktopRuntime,
  type OpenNotification,
} from "./use-desktop-runtime";

/** What the app's layout opens a clicked notification by. */
const opens: OpenNotification = ({ id }, _was, go) => go(`/opened/${id}`);

const shown: FakeNotification[] = [];
class FakeNotification {
  onclick: (() => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  close(): void {
    this.closed = true;
  }
  constructor(
    readonly title: string,
    readonly options: NotificationOptions,
  ) {
    shown.push(this);
  }
}

const bridge = {
  openExternal: vi.fn(),
  setBadgeCount: vi.fn(),
  setUnreadMessages: vi.fn(),
  showWindow: vi.fn(),
};
// Server times, deliberately nowhere near this machine's clock.
const at = (minute: number) =>
  `2031-03-01T10:${String(minute).padStart(2, "0")}:00Z`;
const chatRow = (id: string, channelId = "c-1", minute = 5) => ({
  id,
  chapter_id: "ch-1",
  title: "Ryan in #general",
  body: "tonight?",
  read_at: null,
  created_at: at(minute),
  data: { target: { screen: "chat", channelId } },
});

beforeEach(() => {
  (window as { frappDesktop?: unknown }).frappDesktop = bridge;
  vi.stubGlobal("Notification", FakeNotification);
  state.notifications = undefined;
  state.unread = [];
  state.channels = [];
  state.chapterId = "ch-1";
  state.settings = undefined;
  state.chatUp = false;
  state.noticesUp = false;
  state.landed = true;
});

afterEach(() => {
  cleanup();
  delete (window as { frappDesktop?: unknown }).frappDesktop;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  shown.length = 0;
});

describe("useDesktopRuntime", () => {
  it("puts what addresses the member on the icon: other notices, mentions and direct messages", () => {
    state.notifications = [
      { ...chatRow("n-1") },
      { ...chatRow("n-2"), data: { target: { screen: "events" } } },
    ];
    state.channels = [
      { id: "c-1", type: "PUBLIC" },
      { id: "dm-1", type: "DM" },
    ];
    state.unread = [
      { channel_id: "c-1", unread_count: 9, mention_count: 2 },
      { channel_id: "dm-1", unread_count: 3, mention_count: 0 },
    ];
    renderHook(() => useDesktopRuntime(opens));
    expect(bridge.setBadgeCount).toHaveBeenLastCalledWith(1 + 2 + 3);
  });

  it("says when a channel has new messages that address nobody, and stays quiet for a muted channel or a DM", () => {
    state.channels = [
      { id: "c-1", type: "PUBLIC" },
      { id: "c-2", type: "PUBLIC" },
      { id: "dm-1", type: "DM" },
    ];
    state.prefs = [{ channel_id: "c-2", level: "off" }];
    state.unread = [
      { channel_id: "c-2", unread_count: 4, mention_count: 0 },
      { channel_id: "dm-1", unread_count: 3, mention_count: 0 },
    ];
    const { rerender, unmount } = renderHook(() => useDesktopRuntime(opens));
    expect(bridge.setUnreadMessages).toHaveBeenLastCalledWith(false);

    state.unread = [{ channel_id: "c-1", unread_count: 1, mention_count: 0 }];
    rerender();
    expect(bridge.setUnreadMessages).toHaveBeenLastCalledWith(true);

    bridge.setUnreadMessages.mockClear();
    unmount();
    expect(bridge.setUnreadMessages).toHaveBeenLastCalledWith(false);
  });

  // #6471: the rows' rule. With no levels ever known, plain unread lights
  // nothing, and a mention still does.
  it("stays quiet for plain unread while the levels have never loaded", () => {
    state.channels = [{ id: "c-1", type: "PUBLIC" }];
    state.prefs = undefined as never;
    state.unread = [{ channel_id: "c-1", unread_count: 2, mention_count: 0 }];
    const { rerender } = renderHook(() => useDesktopRuntime(opens));
    expect(bridge.setUnreadMessages).toHaveBeenLastCalledWith(false);

    state.prefs = [];
    rerender();
    expect(bridge.setUnreadMessages).toHaveBeenLastCalledWith(true);
  });

  it("raises what landed while a new version loaded, and nothing it had raised", async () => {
    state.notifications = [chatRow("old", "c-1", 1)];
    const { rerender, unmount } = renderHook(() => useDesktopRuntime(opens));
    state.notifications = [
      chatRow("raised", "c-2", 2),
      chatRow("old", "c-1", 1),
    ];
    rerender();
    expect(shown).toHaveLength(1);
    // A click on it is answered by this page, so the reload waits a moment.
    expect(hasUnsavedWork()).toBe(true);
    vi.useFakeTimers({ now: Date.now() + 5 * 60_000 });
    expect(hasUnsavedWork()).toBe(false);

    carryOver();
    vi.resetModules();
    const next = await import("./use-desktop-runtime");
    unmount();
    shown.length = 0;
    state.notifications = [
      chatRow("landed", "c-3", 3),
      chatRow("raised", "c-2", 2),
      chatRow("old", "c-1", 1),
    ];
    renderHook(() => next.useDesktopRuntime(opens));
    expect(shown.map(({ options }) => options.tag)).toHaveLength(1);
    shown[0]!.onclick?.();
    expect(state.push).toHaveBeenCalledWith("/opened/landed");
    vi.useRealTimers();
  });

  it("raises nothing for what was already waiting when the app opened", () => {
    state.notifications = [chatRow("n-1")];
    renderHook(() => useDesktopRuntime(opens));
    expect(shown).toHaveLength(0);
  });

  it("raises a new row, and a click brings the window forward, reads it and opens it", () => {
    state.notifications = [];
    const { rerender } = renderHook(() => useDesktopRuntime(opens));
    state.notifications = [chatRow("n-1")];
    rerender();

    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({
      title: "Ryan in #general",
      options: { body: "tonight?", tag: "chat:c-1" },
    });

    shown[0]!.onclick?.();
    expect(bridge.showWindow).toHaveBeenCalled();
    expect(state.markRead).toHaveBeenCalledWith("n-1");
    expect(state.push).toHaveBeenCalledWith("/opened/n-1");

    // The same list read again raises nothing more.
    state.notifications = [chatRow("n-1")];
    rerender();
    expect(shown).toHaveLength(1);
  });

  it("a click reads every unread row of the conversation in one request (#3948)", () => {
    state.notifications = [chatRow("n-1", "c-1", 1)];
    const { rerender } = renderHook(() => useDesktopRuntime(opens));
    state.notifications = [chatRow("n-1", "c-1", 1), chatRow("n-2", "c-1", 6)];
    rerender();

    shown[0]!.onclick?.();
    expect(state.markManyRead).toHaveBeenCalledWith({ ids: ["n-1", "n-2"] });
    expect(state.markRead).not.toHaveBeenCalled();
    expect(state.push).toHaveBeenCalledWith("/opened/n-2");
  });

  it("opens what the mounting shell opens, and only brings the window forward when that is nothing (#6723)", () => {
    const openRow = vi.fn<OpenNotification>((row, _was, go) => {
      if (row.id === "n-1") go("/chat/c-1");
    });
    state.notifications = [];
    const { rerender } = renderHook(() => useDesktopRuntime(openRow));
    state.notifications = [chatRow("n-1", "c-1", 1), chatRow("n-2", "c-2", 6)];
    rerender();

    shown[0]!.onclick?.();
    expect(state.push).toHaveBeenLastCalledWith("/chat/c-1");

    state.push.mockClear();
    shown[1]!.onclick?.();
    expect(bridge.showWindow).toHaveBeenCalled();
    expect(state.markRead).toHaveBeenLastCalledWith("n-2");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("says whether the window was behind when it was clicked, not after it came forward", () => {
    const openRow = vi.fn<OpenNotification>();
    const shows = vi.spyOn(document, "visibilityState", "get");
    bridge.showWindow.mockImplementation(() =>
      shows.mockReturnValue("visible"),
    );
    state.notifications = [];
    const { rerender } = renderHook(() => useDesktopRuntime(openRow));
    state.notifications = [chatRow("n-1")];
    rerender();

    shows.mockReturnValue("hidden");
    shown[0]!.onclick?.();
    shown[0]!.onclick?.();
    expect(openRow.mock.calls.map(([, was]) => was)).toEqual([
      "behind",
      "open",
    ]);
  });

  it("judges news by the server's times, not this computer's clock", () => {
    // Every row here is years from `Date.now()`; only their order matters.
    state.notifications = [chatRow("n-1", "c-1", 5)];
    const { rerender } = renderHook(() => useDesktopRuntime(opens));
    // An older row scrolling into the page is not news; a newer one is.
    state.notifications = [
      chatRow("n-1", "c-1", 5),
      chatRow("n-0", "c-0", 2),
      chatRow("n-2", "c-2", 7),
    ];
    rerender();
    expect(shown.map((n) => n.options.tag)).toEqual(["chat:c-2"]);
  });

  it("makes no sound for a row its sender marked low priority", () => {
    state.notifications = [];
    const { rerender } = renderHook(() => useDesktopRuntime(opens));
    state.notifications = [
      {
        ...chatRow("n-1"),
        data: { target: { screen: "events" }, priority: "SILENT" },
      },
    ];
    rerender();
    expect(shown[0]?.options.silent).toBe(true);
  });

  it("starts over in another chapter: its waiting rows raise nothing, and the last chapter's notifications come down", () => {
    state.notifications = [];
    const { rerender } = renderHook(() => useDesktopRuntime(opens));
    state.notifications = [chatRow("n-1")];
    rerender();
    expect(shown).toHaveLength(1);

    state.chapterId = "ch-2";
    state.notifications = [{ ...chatRow("m-1", "c-9", 9), chapter_id: "ch-2" }];
    rerender();
    expect(shown).toHaveLength(1);
    expect(shown[0]!.closed).toBe(true);

    state.notifications = [
      { ...chatRow("m-1", "c-9", 9), chapter_id: "ch-2" },
      { ...chatRow("m-2", "c-8", 10), chapter_id: "ch-2" },
    ];
    rerender();
    expect(shown.map((n) => n.options.tag)).toEqual(["chat:c-1", "chat:c-8"]);
  });

  it("a click on a row from another chapter only brings the window forward", () => {
    state.notifications = [];
    const { rerender } = renderHook(() => useDesktopRuntime(opens));
    state.notifications = [{ ...chatRow("n-1"), chapter_id: "ch-other" }];
    rerender();

    shown[0]!.onclick?.();
    expect(bridge.showWindow).toHaveBeenCalled();
    expect(state.markRead).not.toHaveBeenCalled();
    expect(state.push).not.toHaveBeenCalled();
  });

  it("clears the icon and takes its notifications down when the dashboard closes", () => {
    state.notifications = [];
    const { rerender, unmount } = renderHook(() => useDesktopRuntime(opens));
    state.notifications = [chatRow("n-1")];
    rerender();
    bridge.setBadgeCount.mockClear();

    unmount();
    expect(bridge.setBadgeCount).toHaveBeenLastCalledWith(0);
    expect(shown[0]!.closed).toBe(true);
  });

  it("reads the list and the counts again every minute while a live feed is down", async () => {
    vi.useFakeTimers();
    try {
      const { unmount } = renderHook(() => useDesktopRuntime(opens));
      expect(state.invalidateLists).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(DESKTOP_REFRESH_MS);
      expect(state.invalidateLists).toHaveBeenCalledTimes(1);
      // The conversations between chapters carry their own counts.
      expect(state.invalidateQueries).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: SHARED_CONVERSATIONS_KEY }),
      );
      expect(state.invalidateQueries).toHaveBeenCalledWith({
        queryKey: ["channels", "unread"],
      });
      unmount();
      await vi.advanceTimersByTimeAsync(DESKTOP_REFRESH_MS);
      expect(state.invalidateLists).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  describe("while both live feeds are up (#8804)", () => {
    const rounds = (count: number) =>
      vi.advanceTimersByTimeAsync(count * DESKTOP_REFRESH_MS);
    const reads = () => state.invalidateLists.mock.calls.length;

    beforeEach(() => {
      vi.useFakeTimers();
      state.chatUp = true;
      state.noticesUp = true;
    });
    afterEach(() => vi.useRealTimers());

    it("reads once at first, then every five minutes", async () => {
      renderHook(() => useDesktopRuntime(opens));
      await rounds(1);
      expect(reads()).toBe(1);
      await rounds(DESKTOP_QUIET_ROUNDS);
      expect(reads()).toBe(1);
      await rounds(1);
      expect(reads()).toBe(2);
      await rounds(60);
      expect(reads()).toBe(2 + 60 / (DESKTOP_QUIET_ROUNDS + 1));
      // A read that never loaded is still started over every minute.
      expect(state.restartParkedReads).toHaveBeenCalledTimes(66);
    });

    it.each(["chatUp", "noticesUp"] as const)(
      "reads every minute again while %s is false, and once more when it is back",
      async (feed) => {
        renderHook(() => useDesktopRuntime(opens));
        await rounds(2);
        expect(reads()).toBe(1);
        state[feed] = false;
        await rounds(2);
        expect(reads()).toBe(3);
        state[feed] = true;
        await rounds(1);
        expect(reads()).toBe(4);
        await rounds(1);
        expect(reads()).toBe(4);
      },
    );

    it("reads again every minute until a read that failed has landed", async () => {
      renderHook(() => useDesktopRuntime(opens));
      await rounds(2);
      expect(reads()).toBe(1);
      state.landed = false;
      await rounds(2);
      expect(reads()).toBe(3);
      state.landed = true;
      await rounds(1);
      expect(reads()).toBe(3);
    });

    it("reads on the first two rounds after the computer slept", async () => {
      renderHook(() => useDesktopRuntime(opens));
      await rounds(2);
      expect(reads()).toBe(1);
      vi.setSystemTime(Date.now() + DESKTOP_ASLEEP_MS);
      await rounds(1);
      expect(reads()).toBe(2);
      await rounds(1);
      expect(reads()).toBe(3);
      await rounds(1);
      expect(reads()).toBe(3);
    });
  });

  it("first starts over a read that failed while hidden and never loaded, then rereads", async () => {
    vi.useFakeTimers();
    try {
      let restarted: () => void = () => {};
      state.restartParkedReads.mockImplementationOnce(
        () => new Promise<void>((resolve) => (restarted = resolve)),
      );
      const { unmount } = renderHook(() => useDesktopRuntime(opens));
      await vi.advanceTimersByTimeAsync(DESKTOP_REFRESH_MS);
      expect(state.restartParkedReads).toHaveBeenCalledTimes(1);
      expect(state.invalidateLists).not.toHaveBeenCalled();
      restarted();
      await vi.advanceTimersByTimeAsync(0);
      expect(state.invalidateLists).toHaveBeenCalledTimes(1);
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("reporting the shell's failed updates (#6595)", () => {
  const failure = {
    kind: "install",
    runningVersion: "0.1.3000",
    offeredVersion: "0.1.3038",
    message: "code signature invalid",
    at: 0,
  };

  it("asks when it opens and every minute, and sends each failure handed over once", async () => {
    vi.useFakeTimers();
    const takeUpdateProblem = vi
      .fn()
      .mockResolvedValueOnce(failure)
      .mockResolvedValue(null);
    (window as { frappDesktop?: unknown }).frappDesktop = {
      ...bridge,
      takeUpdateProblem,
    };
    renderHook(() => useDesktopRuntime(opens));
    await vi.advanceTimersByTimeAsync(0);
    expect(sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(sentry.captureMessage.mock.calls[0]![0]).toBe(
      "Desktop app update install failed: code signature invalid",
    );
    await vi.advanceTimersByTimeAsync(DESKTOP_REFRESH_MS * 3);
    expect(takeUpdateProblem).toHaveBeenCalledTimes(4);
    expect(sentry.captureMessage).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("sends nothing from a shell that predates it, or for an answer it can't read", async () => {
    renderHook(() => useDesktopRuntime(opens));
    (window as { frappDesktop?: unknown }).frappDesktop = {
      ...bridge,
      // Complete but for its kind, so only the shape check stops it.
      takeUpdateProblem: vi
        .fn()
        .mockResolvedValue({ ...failure, kind: "crash" }),
    };
    renderHook(() => useDesktopRuntime(opens));
    await Promise.resolve();
    await Promise.resolve();
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });
});

describe("recording that the member uses the desktop app (#6491)", () => {
  const inApp = (platform: string) => {
    (window as { frappDesktop?: unknown }).frappDesktop = {
      ...bridge,
      platform,
    };
  };

  it("names the desktop app's version and computer on what the page reports (#6593)", () => {
    (window as { frappDesktop?: unknown }).frappDesktop = {
      ...bridge,
      platform: "win32",
      version: "0.1.3038",
    };
    sentry.setTag.mockClear();
    renderHook(() => useDesktopRuntime(opens));
    expect(sentry.setTag).toHaveBeenCalledWith("desktop.version", "0.1.3038");
    expect(sentry.setTag).toHaveBeenCalledWith("desktop.platform", "win32");
  });

  it("tells the account once on Windows, and not before the settings are read", () => {
    inApp("win32");
    const view = renderHook(() => useDesktopRuntime(opens));
    expect(state.updateSettings).not.toHaveBeenCalled();

    state.settings = { desktop_app_windows: false, desktop_app_mac: false };
    view.rerender();
    view.rerender();
    expect(state.updateSettings).toHaveBeenCalledTimes(1);
    expect(state.updateSettings).toHaveBeenCalledWith({
      desktop_app_windows: true,
    });
  });

  it("reports the copy's version and kind of computer once per load (#6614)", () => {
    (window as { frappDesktop?: unknown }).frappDesktop = {
      ...bridge,
      version: "0.1.0",
    };
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/38",
    });
    const view = renderHook(() => useDesktopRuntime(opens));
    view.rerender();
    expect(state.updateSettings).toHaveBeenCalledTimes(1);
    expect(state.updateSettings).toHaveBeenCalledWith({
      desktop_app_version: "0.1.0",
      desktop_app_platform: "windows",
    });
    vi.unstubAllGlobals();
  });

  it("records the Mac on a Mac", () => {
    inApp("darwin");
    state.settings = { desktop_app_windows: true, desktop_app_mac: false };
    renderHook(() => useDesktopRuntime(opens));
    expect(state.updateSettings).toHaveBeenCalledWith({
      desktop_app_mac: true,
    });
  });

  it("writes nothing when it is already recorded, on Linux, or from an older app that names no platform", () => {
    inApp("win32");
    state.settings = { desktop_app_windows: true, desktop_app_mac: false };
    renderHook(() => useDesktopRuntime(opens)).unmount();
    state.settings = { desktop_app_windows: false, desktop_app_mac: false };
    inApp("linux");
    renderHook(() => useDesktopRuntime(opens)).unmount();
    (window as { frappDesktop?: unknown }).frappDesktop = bridge;
    renderHook(() => useDesktopRuntime(opens)).unmount();
    expect(state.updateSettings).not.toHaveBeenCalled();
  });
});

describe("DesktopRuntime", () => {
  it("runs inside the desktop app", () => {
    state.notifications = [
      { ...chatRow("n-2"), data: { target: { screen: "events" } } },
    ];
    render(<DesktopRuntime openRow={opens} />);
    expect(bridge.setBadgeCount).toHaveBeenLastCalledWith(1);
  });

  it("does nothing in a browser", () => {
    delete (window as { frappDesktop?: unknown }).frappDesktop;
    state.notifications = [];
    const { rerender } = render(<DesktopRuntime openRow={opens} />);
    state.notifications = [chatRow("n-1")];
    rerender(<DesktopRuntime openRow={opens} />);
    expect(shown).toHaveLength(0);
    expect(bridge.setBadgeCount).not.toHaveBeenCalled();
    expect(state.invalidateLists).not.toHaveBeenCalled();
  });
});
