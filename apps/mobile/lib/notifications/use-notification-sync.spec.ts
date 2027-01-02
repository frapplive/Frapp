/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  viewerId: "user-1" as string | null,
  signedIn: true,
  pathname: "/",
  params: {} as Record<string, string>,
  appState: "active",
  appStateListeners: new Set<() => void>(),
  supabase: { id: "client" } as { id: string } | null,
  attach: vi.fn(),
  detach: vi.fn(),
  invalidate: vi.fn(),
  reports: vi.fn(),
  seen: vi.fn(),
  queryClient: { id: "query-client" },
}));

vi.mock("react-native", () => ({
  AppState: {
    get currentState() {
      return state.appState;
    },
    addEventListener: (_event: string, listener: () => void) => {
      state.appStateListeners.add(listener);
      return { remove: () => state.appStateListeners.delete(listener) };
    },
  },
}));
vi.mock("expo-router", () => ({
  usePathname: () => state.pathname,
  useGlobalSearchParams: () => state.params,
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => state.queryClient,
}));
vi.mock("@repo/hooks", () => ({
  invalidateNotificationLists: (client: unknown, options: unknown) =>
    state.invalidate(client, options),
  useMarkNotificationScreensSeen: (
    screens: unknown,
    options: { enabled?: boolean },
  ) => state.seen(screens, options),
  useReportQueueFollowsNotices: () => state.reports(),
  useViewerUserId: () => state.viewerId,
  useWithItsMinutes: (shown: unknown) => shown,
}));
vi.mock("@repo/chat-core/topic-attach", () => ({
  attachTopicChannel: (...args: unknown[]) => {
    state.attach(...args);
    return state.detach;
  },
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => state.supabase }));
vi.mock("@/lib/use-is-api-authenticated", () => ({
  useIsApiAuthenticated: () => state.signedIn,
}));

const { useNotificationSyncRuntime } = await import("./use-notification-sync");

beforeEach(() => {
  state.viewerId = "user-1";
  state.signedIn = true;
  state.pathname = "/";
  state.params = {};
  state.appState = "active";
  state.appStateListeners.clear();
  state.attach.mockClear();
  state.detach.mockClear();
  state.invalidate.mockClear();
  state.seen.mockClear();
});

it("keeps an open report queue in step with new reports (#9006)", () => {
  renderHook(() => useNotificationSyncRuntime());
  expect(state.reports).toHaveBeenCalled();
});

describe("useNotificationSyncRuntime: the change ping (#3929)", () => {
  it("joins the member's private notif topic and refetches the lists on a ping", () => {
    renderHook(() => useNotificationSyncRuntime());

    expect(state.attach).toHaveBeenCalledTimes(1);
    const [client, topic, configure, options] = state.attach.mock.calls[0]!;
    expect(client).toBe(state.supabase);
    expect(topic).toBe("notif:user-1");
    expect(options).toEqual({ private: true });

    const handlers: Array<() => void> = [];
    const channel = {
      on: vi.fn(
        (kind: string, filter: { event: string }, handler: () => void) => {
          expect(kind).toBe("broadcast");
          expect(filter).toEqual({ event: "change" });
          handlers.push(handler);
          return channel;
        },
      ),
    };
    (configure as (c: typeof channel) => unknown)(channel);
    handlers[0]!();

    expect(state.invalidate).toHaveBeenLastCalledWith(state.queryClient, {
      later: false,
    });

    // Closed, the read waits for the app's return.
    state.appState = "background";
    handlers[0]!();
    expect(state.invalidate).toHaveBeenLastCalledWith(state.queryClient, {
      later: true,
    });
  });

  it("joins nothing until a member is known, and leaves the topic on sign-out", () => {
    state.viewerId = null;
    const { rerender, unmount } = renderHook(() =>
      useNotificationSyncRuntime(),
    );
    expect(state.attach).not.toHaveBeenCalled();

    state.viewerId = "user-1";
    rerender();
    expect(state.attach).toHaveBeenCalledTimes(1);

    state.viewerId = null;
    rerender();
    expect(state.detach).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("moves to the new member's topic on an account swap", () => {
    const { rerender } = renderHook(() => useNotificationSyncRuntime());
    state.viewerId = "user-2";
    rerender();

    expect(state.detach).toHaveBeenCalledTimes(1);
    expect(state.attach.mock.calls.map((call) => call[1])).toEqual([
      "notif:user-1",
      "notif:user-2",
    ]);
  });
});

describe("useNotificationSyncRuntime: seen on screen (#3929)", () => {
  it("reads the notices about the open screen while the app is in front", () => {
    state.pathname = "/task";
    state.params = { id: "t1" };
    renderHook(() => useNotificationSyncRuntime());

    expect(state.seen).toHaveBeenLastCalledWith(
      { to: "task", id: "t1" },
      { enabled: true },
    );
  });

  it("stops while the app is in the background, and resumes in front", () => {
    state.pathname = "/calendar";
    renderHook(() => useNotificationSyncRuntime());

    act(() => {
      state.appState = "background";
      for (const listener of state.appStateListeners) listener();
    });
    expect(state.seen).toHaveBeenLastCalledWith(["events", "tasks"], {
      enabled: false,
    });

    act(() => {
      state.appState = "active";
      for (const listener of state.appStateListeners) listener();
    });
    expect(state.seen).toHaveBeenLastCalledWith(["events", "tasks"], {
      enabled: true,
    });
  });

  it("reads nothing while signed out", () => {
    state.signedIn = false;
    state.pathname = "/calendar";
    renderHook(() => useNotificationSyncRuntime());

    expect(state.seen).toHaveBeenLastCalledWith(["events", "tasks"], {
      enabled: false,
    });
  });
});
